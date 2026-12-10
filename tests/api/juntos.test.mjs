// api/juntos.js con un Blob simulado (C-JUNTOS-2, C-JUNTOS-9): puerta, forma de la petición, tamaño, solo datos
// cifrados, dos móviles como mucho, una pareja no lee la de otra, borrar el propio, ritmo y almacén caído.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { Respuesta, peticion } from './_simulado.mjs';
import { BlobSimulado } from './_blob-simulado.mjs';
import handler, { ponerAlmacen, ponerReloj, reiniciar, LIMITE_DOC, RITMO, LLENO, limiteHueco } from '../../api/juntos.js';

let blob, logAntes, errorAntes, registros;
beforeEach(() => {
  process.env.APP_CODE = 'secreto';
  process.env.VERCEL_ENV = 'production';
  delete process.env.BLOB_READ_WRITE_TOKEN; delete process.env.BLOB_STORE_ID;
  blob = new BlobSimulado(); ponerAlmacen(blob); reiniciar();
  registros = [];
  logAntes = console.log; errorAntes = console.error;
  console.log = (...a) => registros.push(a.join(' ')); console.error = (...a) => registros.push(a.join(' '));
});
afterEach(() => { console.log = logAntes; console.error = errorAntes; ponerAlmacen(null); });

const hex = n => randomBytes(n).toString('hex');
const PAREJA = hex(32), A = hex(16), B = hex(16), C = hex(16), D0 = hex(16);
const D = () => randomBytes(200).toString('base64url');
async function llamar(cuerpo, op = {}) { const res = new Respuesta(); await handler(peticion({ cuerpo, ...op }), res); return res; }
const escribir = (quien, d = D(), pareja = PAREJA) => llamar({ accion: 'escribir', pareja, quien, d });
const leer = (quien, pareja = PAREJA) => llamar({ accion: 'leer', pareja, quien });

test('código de acceso incorrecto o sin él → 401 y no toca el almacén', async () => {
  for (const codigo of ['otro', null]) {
    const r = await llamar({ accion: 'leer', pareja: PAREJA, quien: A }, { codigo });
    assert.equal(r.codigo, 401);
  }
  assert.deepEqual(blob.llamadas, []);
});

test('petición mal formada: acción, pareja, quién, tipo y datos sin cifrar → 4xx', async () => {
  assert.equal((await llamar({ accion: 'otra', pareja: PAREJA, quien: A })).codigo, 400);
  assert.equal((await llamar({ accion: 'leer', pareja: 'ABC', quien: A })).codigo, 400);
  assert.equal((await llamar({ accion: 'leer', pareja: PAREJA, quien: 'victor' })).codigo, 400);
  assert.equal((await llamar({ accion: 'escribir', pareja: PAREJA, quien: A, d: '{"dias":[1,3]}' })).codigo, 400, 'en claro no');
  assert.equal((await llamar('x', { tipo: 'text/plain' })).codigo, 415);
  assert.deepEqual(blob.llamadas, []);
});

test('tamaño: datos de más de LIMITE_DOC → 413; cuerpo grande → 413', async () => {
  assert.equal((await escribir(A, 'a'.repeat(LIMITE_DOC + 1))).codigo, 413);
  assert.equal((await llamar({ accion: 'leer', pareja: PAREJA, quien: A, x: 'a'.repeat(9000) })).codigo, 413);
  assert.equal(blob.blobs.size, 0);
});

test('escribir y leer: cada móvil su archivo privado; leer da los dos', async () => {
  const da = D(), db = D();
  assert.equal((await escribir(A, da)).codigo, 200);
  assert.equal((await escribir(B, db)).codigo, 200);
  const r = await leer(A);
  assert.equal(r.codigo, 200);
  assert.deepEqual(r.cuerpo.docs.map(x => [x.q, x.d]).sort(), [[A, da], [B, db]].sort());
  for (const [k, v] of blob.blobs) { assert.match(k, new RegExp(`^juntos/${PAREJA}/[0-9a-f]{32}\\.json$`)); assert.equal(v.opciones.access, 'private'); }
  // Reescribir el propio no cuenta como un móvil más.
  assert.equal((await escribir(A)).codigo, 200);
});

test('un tercer móvil con el mismo código → 409 «ya lo usan dos móviles»', async () => {
  await escribir(A); await escribir(B);
  const r = await escribir(C);
  assert.equal(r.codigo, 409);
  assert.equal(r.cuerpo.error, LLENO);
  assert.match(r.cuerpo.error, /crea un código nuevo y ponlo en los dos móviles/);
  assert.equal(blob.blobs.size, 2);
});

test('una pareja no ve los datos de otra', async () => {
  await escribir(A); await escribir(B);
  const otra = hex(32);
  const r = await leer(C, otra);
  assert.deepEqual(r.cuerpo, { docs: [] });
});

test('borrar quita solo el propio', async () => {
  await escribir(A); await escribir(B);
  assert.equal((await llamar({ accion: 'borrar', pareja: PAREJA, quien: A })).codigo, 200);
  assert.deepEqual((await leer(B)).cuerpo.docs.map(x => x.q), [B]);
});

test('ritmo: un móvil en bucle → 429 con Retry-After', async () => {
  let r;
  for (let i = 0; i <= RITMO.max; i++) r = await leer(A);
  assert.equal(r.codigo, 429);
  assert.ok(r.cabeceras['retry-after']);
});

test('almacén caído → 502; sin almacén → 503 (la app sigue sola)', async () => {
  blob.fallo = new Error('red');
  assert.equal((await leer(A)).codigo, 502);
  ponerAlmacen(null);
  const r = await leer(A);
  assert.equal(r.codigo, 503);
  assert.equal(r.cuerpo.activada, false);
});

test('el registro no lleva la pareja, quién ni los datos', async () => {
  const d = D();
  await escribir(A, d);
  const t = registros.join('\n');
  assert.ok(!t.includes(PAREJA) && !t.includes(A) && !t.includes(d));
});

test('en las vistas previas, bajo preview/', async () => {
  process.env.VERCEL_ENV = 'preview';
  await escribir(A);
  assert.ok([...blob.blobs.keys()][0].startsWith(`preview/juntos/${PAREJA}/`));
});

test('reinstalar: un hueco sin escribir ni esta semana ni la anterior se libera (solo uno); uno de la semana pasada, no', async () => {
  const jueves = Date.UTC(2026, 11, 10, 12); // jueves 10-12-2026; el lunes anterior es el 30-11
  assert.equal(new Date(limiteHueco(jueves)).toISOString(), '2026-11-29T00:00:00.000Z');
  ponerReloj(() => Date.UTC(2026, 10, 28, 20)); // sábado de hace dos semanas: el móvil de antes de reinstalar
  await escribir(A);
  ponerReloj(() => Date.UTC(2026, 11, 1, 9)); // martes de la semana pasada
  await escribir(B);
  ponerReloj(() => jueves);
  const r = await escribir(C);
  assert.equal(r.codigo, 200, 'el móvil reinstalado entra');
  assert.deepEqual((await leer(B)).cuerpo.docs.map(x => x.q).sort(), [B, C].sort(), 'se va el hueco viejo; el de la semana pasada sigue');
  const r2 = await escribir(D0);
  assert.equal(r2.codigo, 409, 'con los dos en uso, nadie más entra');
  assert.equal(r2.cuerpo.error, LLENO);
  ponerReloj(null);
});

test('reinstalar: con dos huecos viejos se libera solo el más viejo', async () => {
  ponerReloj(() => Date.UTC(2026, 10, 20, 9)); await escribir(A);
  ponerReloj(() => Date.UTC(2026, 10, 25, 9)); await escribir(B);
  ponerReloj(() => Date.UTC(2026, 11, 10, 12));
  assert.equal((await escribir(C)).codigo, 200);
  assert.deepEqual((await leer(C)).cuerpo.docs.map(x => x.q).sort(), [B, C].sort());
  ponerReloj(null);
});

test('un documento que está pero no se puede leer va como roto (no como que no está)', async () => {
  await escribir(A); await escribir(B);
  blob.blobs.get(`juntos/${PAREJA}/${B}.json`).bytes = Buffer.from('{mal');
  const r = await leer(A);
  assert.deepEqual(r.cuerpo.docs.find(x => x.q === B), { q: B, roto: true });
});
