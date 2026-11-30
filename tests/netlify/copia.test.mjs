// Netlify: /api/copia (netlify/functions/copia.mjs) con la Request/Response de Functions v2 y Netlify Blobs simulado.
// La lógica es la de api/copia.js (sus pruebas están en tests/api/copia.test.mjs); aquí, que el adaptador y el
// almacén de Netlify la dejan igual: puerta (405, 500, 401, 429), 413, etiquetas por persona, subir/listar/bajar
// con tamaño y fecha, retención, tope diario, errores del almacén (503, 429, 502) y cabeceras de seguridad.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { StoreSimulado, peticionWeb, contexto } from './_store-simulado.mjs';
import copia from '../../netlify/functions/copia.mjs';
import { ponerStorePruebas } from '../../netlify/comun/entorno.mjs';
import { reiniciarRitmo, ponerReloj, SUBIDAS_DIA, LIMITE_COPIA } from '../../api/copia.js';
import { SEGURIDAD } from '../../api/_cabeceras.js';
import { usarAlmacen } from '../../api/_almacen.js';
import { nombreAlmacen, apiVercelSobre, traducir } from '../../netlify/comun/blobs.mjs';

let store, logAntes, errorAntes, errores;
beforeEach(() => {
  process.env.APP_CODE = 'secreto';
  delete process.env.VERCEL_ENV; delete process.env.BLOB_READ_WRITE_TOKEN; delete process.env.BLOB_STORE_ID;
  store = new StoreSimulado(); ponerStorePruebas(store); reiniciarRitmo(); ponerReloj(null);
  errores = []; logAntes = console.log; errorAntes = console.error;
  console.log = () => {}; console.error = (...a) => errores.push(a.join(' '));
});
afterEach(() => { console.log = logAntes; console.error = errorAntes; ponerStorePruebas(null); usarAlmacen(null); ponerReloj(null); });

function cifrado(n = 300) { const b = randomBytes(n); b.write('PIPC', 0, 'latin1'); b[4] = 1; return b; }
const META = randomBytes(55).toString('base64url');
const ETIQUETA = randomBytes(32).toString('base64url');
const salDe = b => b.subarray(11, 27).toString('base64url');
const llamar = (op, ctx = contexto()) => copia(peticionWeb({ ruta: '/api/copia', ...op }), ctx);
const subir = (bytes = cifrado(), { persona = 'victor', etiqueta = ETIQUETA, codigo = 'secreto', ctx } = {}) => llamar({
  codigo, tipo: 'application/octet-stream', cuerpo: bytes,
  cabeceras: { 'x-copia-accion': 'subir', 'x-copia-persona': persona, 'x-copia-sal': salDe(bytes), 'x-copia-meta': META, 'x-copia-etiqueta': etiqueta },
}, ctx);
const json = (cuerpo, codigo = 'secreto', ctx) => llamar({ cuerpo, codigo }, ctx);

test('puerta igual que en Vercel: GET 405, sin APP_CODE 500, código malo 401; siempre no-store y cabeceras de seguridad', async () => {
  const r405 = await llamar({ metodo: 'GET', cuerpo: undefined });
  assert.equal(r405.status, 405);
  assert.equal(r405.headers.get('allow'), 'POST');
  for (const [k, v] of Object.entries(SEGURIDAD)) assert.equal(r405.headers.get(k), v, k);
  const r401 = await json({ accion: 'listar', persona: 'victor' }, 'otro');
  assert.equal(r401.status, 401);
  assert.deepEqual(await r401.json(), { error: 'código de acceso incorrecto' });
  assert.equal(r401.headers.get('cache-control'), 'no-store');
  delete process.env.APP_CODE;
  const r500 = await json({ accion: 'listar', persona: 'victor' });
  assert.equal(r500.status, 500);
  assert.deepEqual(store.llamadas, [], 'sin código bueno no se toca el almacén');
});

test('JSON mal formado → 400; tipo desconocido → 415; persona rara → 400', async () => {
  assert.equal((await llamar({ cuerpo: '{malo' })).status, 400);
  assert.equal((await llamar({ cuerpo: 'x', tipo: 'text/plain' })).status, 415);
  assert.equal((await json({ accion: 'listar', persona: 'otra' })).status, 400);
});

test('subir, listar (con tamaño y fecha aunque Netlify no los da al listar) y bajar los mismos bytes', async () => {
  const bytes = cifrado(500);
  const r = await subir(bytes);
  assert.equal(r.status, 200);
  const { copia: c } = await r.json();
  assert.match(c.nombre, /^copias\/victor\/\d{4}-\d{2}-\d{2}T/, 'sin «preview/»: cada contexto tiene su almacén');
  assert.ok(store.datos.has(c.nombre));
  assert.ok(store.datos.has('etiquetas/victor.json'), 'la primera subida registra la etiqueta');
  assert.ok(store.datos.has(`cuentas/victor/${new Date().toISOString().slice(0, 10)}.json`));
  const lista = await (await json({ accion: 'listar', persona: 'victor' })).json();
  assert.equal(lista.copias.length, 1);
  assert.equal(lista.copias[0].bytes, 500);
  assert.equal(lista.copias[0].fecha, c.fecha);
  const b = await json({ accion: 'bajar', persona: 'victor', nombre: c.nombre });
  assert.equal(b.status, 200);
  assert.equal(b.headers.get('content-type'), 'application/octet-stream');
  assert.ok(Buffer.from(await b.arrayBuffer()).equals(bytes));
  assert.equal((await json({ accion: 'bajar', persona: 'victor', nombre: c.nombre.replace(/\.bin$/, 'x.bin') })).status, 404);
  assert.equal((await json({ accion: 'bajar', persona: 'virginia', nombre: c.nombre })).status, 400, 'la de otra persona no');
});

test('etiquetas por persona: otra clave para la misma persona → 403; la otra persona registra la suya', async () => {
  assert.equal((await subir(cifrado())).status, 200);
  const r = await subir(cifrado(), { etiqueta: randomBytes(32).toString('base64url') });
  assert.equal(r.status, 403);
  assert.equal((await r.json()).etiqueta, true);
  assert.equal((await subir(cifrado(), { persona: 'virginia', etiqueta: randomBytes(32).toString('base64url') })).status, 200);
});

test('no se sube lo que no es una copia cifrada (400) ni lo de más de 4 MiB (413)', async () => {
  const claro = Buffer.from(JSON.stringify({ perfil: 'en claro' }).padEnd(300, ' '));
  assert.equal((await llamar({ tipo: 'application/octet-stream', cuerpo: claro, cabeceras: { 'x-copia-accion': 'subir', 'x-copia-persona': 'victor', 'x-copia-sal': salDe(cifrado()), 'x-copia-meta': META } })).status, 400);
  const grande = cifrado(LIMITE_COPIA + 10);
  const r = await subir(grande);
  assert.equal(r.status, 413);
  assert.equal([...store.datos.keys()].filter(k => k.startsWith('copias/')).length, 0);
});

test('tope diario por persona: pasado, 429 con Retry-After', async () => {
  // El contador vive en el almacén (cuentas/<persona>/<día>.json): se pone al tope directamente.
  await subir(cifrado());
  const dia = new Date().toISOString().slice(0, 10);
  await store.setJSON(`cuentas/victor/${dia}.json`, { n: SUBIDAS_DIA });
  const r = await subir(cifrado());
  assert.equal(r.status, 429);
  assert.ok(+r.headers.get('retry-after') > 0);
});

test('retención con las fechas guardadas como metadatos: de un mismo día y hora se queda la más nueva', async () => {
  let ahora = Date.parse('2026-11-20T10:00:00Z');
  ponerReloj(() => ahora);
  for (let i = 0; i < 4; i++) { assert.equal((await subir(cifrado())).status, 200); ahora += 60e3; }
  const quedan = [...store.datos.keys()].filter(k => k.startsWith('copias/victor/'));
  assert.equal(quedan.length, 1, 'misma hora: solo la última');
  ahora += 3600e3;
  assert.equal((await subir(cifrado())).status, 200);
  assert.equal([...store.datos.keys()].filter(k => k.startsWith('copias/victor/')).length, 2);
});

test('almacén: producción y pruebas van separados por nombre; cada contexto ve solo lo suyo', async () => {
  assert.equal(nombreAlmacen('production'), 'pipos-produccion');
  for (const c of ['deploy-preview', 'branch-deploy', 'dev', undefined]) assert.equal(nombreAlmacen(c), 'pipos-pruebas');
});

test('errores del almacén: sin entorno de Blobs → 503 «no activadas»; 429 de Blobs → 429; otro → 502 sin texto crudo', async () => {
  store.fallo = Object.assign(new Error('The environment has not been configured to use Netlify Blobs: siteID token'), { name: 'MissingBlobsEnvironmentError' });
  let r = await json({ accion: 'listar', persona: 'victor' });
  assert.equal(r.status, 503);
  assert.equal((await r.json()).activada, false);
  store.fallo = Object.assign(new Error('Netlify Blobs has generated an internal error (429 status code)'), { name: 'BlobsInternalError', status: 429 });
  r = await json({ accion: 'listar', persona: 'victor' });
  assert.equal(r.status, 429);
  store.fallo = Object.assign(new Error('TEXTO-CRUDO token-secreto'), { name: 'BlobsInternalError', status: 500 });
  r = await json({ accion: 'listar', persona: 'victor' });
  assert.equal(r.status, 502);
  const t = await r.text();
  assert.doesNotMatch(t + errores.join(' '), /TEXTO-CRUDO|token-secreto/);
  assert.equal(traducir(new Error('x')).message, 'x');
});

test('put sin allowOverwrite no pisa (como Vercel); get de lo que no existe → null; del de una lista', async () => {
  const api = apiVercelSobre(new StoreSimulado());
  await api.put('a/b.json', '{"x":1}', { allowOverwrite: false });
  await assert.rejects(api.put('a/b.json', '{"x":2}', { allowOverwrite: false }));
  await api.put('a/b.json', '{"x":3}', { allowOverwrite: true });
  const r = await api.get('a/b.json');
  assert.equal(r.statusCode, 200);
  assert.equal(await new Response(r.stream).text(), '{"x":3}');
  assert.equal(await api.get('nada'), null);
  const l = await api.list({ prefix: 'a/' });
  assert.equal(l.blobs[0].pathname, 'a/b.json');
  assert.equal(l.blobs[0].size, 7);
  assert.ok(l.blobs[0].uploadedAt instanceof Date);
  await api.del(['a/b.json']);
  assert.equal((await api.list({ prefix: 'a/' })).blobs.length, 0);
});
