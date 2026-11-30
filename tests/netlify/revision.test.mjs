// Revisión del PR #58 (R1-R5 y M1, M2, B1-B6): reproducciones de los fallos del entrenador en Netlify, ya como
// pruebas de lo que tiene que pasar. Tiempos en la misma proporción que los reales (1 s = 6 ms).
import { test, beforeEach, afterEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { StoreSimulado, peticionWeb, contexto, eventosSSE } from './_store-simulado.mjs';
import { mensaje, clienteSimulado, clienteEnVivo, espera } from '../api/_simulado.mjs';
import { manejador } from '../../netlify/functions/entrenador.mjs';
import { DEPS } from '../../netlify/functions/entrenador-fondo.mjs';
import { ponerStorePruebas, prepararEntorno } from '../../netlify/comun/entorno.mjs';
import { aWeb } from '../../netlify/comun/web.mjs';
import { correrTrabajo, crearTrabajo, TIEMPOS } from '../../netlify/comun/trabajos.mjs';
import { ponerClienteIA, Anthropic } from '../../api/_comun.js';
import { reiniciarFrenos } from '../../api/_freno.js';
import { usarAlmacen } from '../../api/_almacen.js';

const E = 6;
const T = { ...TIEMPOS, tramo: 25 * E, sondeo: 1 * E, latido: 10 * E, arranque: 45 * E, abandono: TIEMPOS.abandono / 1000 * E, vigilancia: 3 * E, escritura: 1.5 * E, maximo: 330 * E };
const cuerpo = { modo: 'sesion', catalogo: [{ id: 'remo', m: ['espalda'], l: ['gym'], niv: 1, t: 'reps' }], perfil: { notas: 'me duele la rodilla' } };
const sesionIA = { nombre: 'Torso', foco: 'Espalda', cambios: [], explicacion: ['Hoy torso.'], calentamiento: [], vueltaCalma: [], ejercicios: [{ id: 'remo', rol: 'principal', series: 3, reps: '8-10', descanso: 90, kg: 30, nota: 'Remo.' }] };
const VIVO = { accept: 'text/event-stream' };
const vivo = setInterval(() => {}, 1000); after(() => clearInterval(vivo));
let store, fondos, señal, llamadasClaude, logAntes, errorAntes;
const colgada = () => clienteEnVivo(async (emitir, s) => { llamadasClaude++; señal = s; await new Promise(() => {}); }, Anthropic.APIUserAbortError);
beforeEach(() => {
  reiniciarFrenos(); process.env.APP_CODE = 'secreto'; process.env.ANTHROPIC_API_KEY = 'x'; process.env.CUPO_IA_SESIONES = '5';
  store = new StoreSimulado(); ponerStorePruebas(store); prepararEntorno(contexto()); fondos = []; señal = null; llamadasClaude = 0;
  logAntes = console.log; errorAntes = console.error; console.error = () => {}; console.log = () => {};
  ponerClienteIA(colgada());
});
afterEach(() => { console.log = logAntes; console.error = errorAntes; ponerClienteIA(null); ponerStorePruebas(null); usarAlmacen(null); delete process.env.CUPO_IA_SESIONES; });
const lanzarAqui = (deps = DEPS) => id => { fondos.push(correrTrabajo(store, id, deps, { tiempos: T })); };
const pedir = (c, { manejo = manejador({ store, lanzar: lanzarAqui(), tiempos: T }), cabeceras = VIVO } = {}) => aWeb(manejo, peticionWeb({ cuerpo: c, cabeceras }), contexto());
const cupoGastado = () => { const x = store.json(`frenos/ia/${new Date().toISOString().slice(0, 10)}.json`); return x ? x.sesion : 0; };
const delTrabajo = id => [...store.datos.keys()].filter(k => k.startsWith(`trabajos/${id}/`) && !/cancelado|devuelto/.test(k));
const conDatos = () => [...store.datos.keys()].filter(k => /^trabajos\/.*\/(entrada|estado)\.json$/.test(k));

test('R1/B1: un «reanudar» tardío no deshace la cancelación: el fondo aborta y el tramo tardío recibe un error', async () => {
  const ev = await eventosSSE(await pedir(cuerpo));
  const id = ev.at(-1).trabajo; assert.equal(ev.at(-1).t, 'sigue');
  assert.equal((await pedir({ cancelar: id })).status, 200);
  const tardio = pedir({ reanudar: id });
  assert.equal(await fondos[0], 'cancelada');
  assert.equal(señal.aborted, true);
  assert.ok(store.datos.has(`trabajos/${id}/cancelado.json`), 'la marca sigue ahí');
  const ev2 = await eventosSSE(await tardio);
  assert.equal(ev2.at(-1).t, 'error');
  assert.equal(cupoGastado(), 0, 'cupo devuelto');
  assert.deepEqual(delTrabajo(id), []);
});

test('R2/M2: con mala cobertura (22 s entre tramos) el fondo NO aborta: «visto» se apunta en cada latido', async () => {
  const ev = await eventosSSE(await pedir(cuerpo));
  const id = ev.at(-1).trabajo;
  await espera(22 * E);
  const ev2 = await eventosSSE(await pedir({ reanudar: id }));
  assert.equal(ev2.at(-1).t, 'sigue');
  assert.equal(señal.aborted, false, 'Claude sigue');
  await pedir({ cancelar: id });
  assert.equal(await fondos[0], 'cancelada');
});

test('R3/B2: si el 202 del fondo llega tarde: 502, el trabajo se cancela (Claude no sigue) y el cupo se devuelve UNA vez', async () => {
  const lento = async id => { lanzarAqui()(id); await espera(2 * E); throw new Error('el fondo no arrancó: timeout'); };
  const r = await pedir(cuerpo, { manejo: manejador({ store, lanzar: lento, tiempos: T }) });
  assert.equal(r.status, 502);
  const fin = await fondos[0];
  assert.ok(['cancelada', 'desconocido'].includes(fin), fin);
  assert.ok(!señal || señal.aborted, 'Claude no se queda generando');
  assert.ok(llamadasClaude <= 1);
  await espera(5 * E);
  assert.equal(cupoGastado(), 0, 'una llamada gastada y devuelta una sola vez');
  assert.deepEqual(conDatos(), []);
  // Con otra llamada gastada, el cupo sigue en 1 (no se devolvió dos veces).
  ponerClienteIA(clienteSimulado(() => mensaje(sesionIA)));
  const ok = await eventosSSE(await pedir(cuerpo));
  assert.equal(ok.at(-1).t, 'fin');
  assert.equal(cupoGastado(), 1);
  await Promise.all(fondos);
});

test('R4/M1: el cuerpo (datos de salud) sale de Blobs en cuanto el fondo lo lee; al cancelar no queda nada', async () => {
  const r = await pedir(cuerpo);
  const lector = r.body.getReader();
  const ini = JSON.parse(new TextDecoder().decode((await lector.read()).value).replace(/^data: /, ''));
  await espera(4 * E);
  assert.ok(señal, 'el fondo ya llama a Claude');
  assert.ok(!store.datos.has(`trabajos/${ini.trabajo}/entrada.json`), 'la entrada ya no está');
  assert.doesNotMatch(JSON.stringify([...store.datos.values()].map(x => x.bytes.toString())), /rodilla/);
  await pedir({ cancelar: ini.trabajo });
  await fondos[0];
  lector.cancel().catch(() => {});
  await espera(2 * E);
  assert.deepEqual(delTrabajo(ini.trabajo), []);
});

test('M1: el resultado se borra antes de cerrar la respuesta que lo entrega', async () => {
  ponerClienteIA(clienteSimulado(() => mensaje(sesionIA)));
  const ev = await eventosSSE(await pedir(cuerpo));
  assert.equal(ev.at(-1).t, 'fin');
  assert.deepEqual(conDatos(), [], 'ni entrada ni estado con la sesión');
  await Promise.all(fondos);
  assert.deepEqual([...store.datos.keys()].filter(k => k.startsWith('trabajos/') && !/cancelado|devuelto/.test(k)), []);
});

test('R5/B5: reanudar o cancelar con algo que no es un texto → 400 (no 500)', async () => {
  const ev = await eventosSSE(await pedir(cuerpo));
  const id = ev.at(-1).trabajo;
  for (const c of [{ reanudar: [id] }, { cancelar: [id] }, { reanudar: { id } }, { cancelar: 5 }]) {
    const r = await pedir(c);
    assert.equal(r.status, 400, JSON.stringify(c));
  }
  await pedir({ cancelar: id }); await fondos[0];
});

test('B3: si el fondo no arranca, el cupo se devuelve', async () => {
  const r = await pedir(cuerpo, { manejo: manejador({ store, lanzar: () => {}, tiempos: T }) });
  let ev = await eventosSSE(r);
  while (ev.at(-1).t === 'sigue') ev = await eventosSSE(await pedir({ reanudar: ev.at(-1).trabajo }, { manejo: manejador({ store, lanzar: () => {}, tiempos: T }) }));
  assert.equal(ev.at(-1).status, 502);
  assert.equal(cupoGastado(), 0);
  assert.deepEqual(conDatos(), [], 'tampoco queda la entrada');
});

test('B3: un trabajo caducado (pasado el máximo) devuelve el cupo, una vez, y para al fondo', async () => {
  const corto = { ...T, maximo: 40 * E };
  const manejo = manejador({ store, lanzar: id => { fondos.push(correrTrabajo(store, id, { ...DEPS, limite: 10_000 }, { tiempos: T })); }, tiempos: corto });
  let ev = await eventosSSE(await pedir(cuerpo, { manejo }));
  while (ev.at(-1).t === 'sigue') ev = await eventosSSE(await pedir({ reanudar: ev.at(-1).trabajo }, { manejo }));
  assert.deepEqual(ev.at(-1), { t: 'error', status: 504, error: 'la IA ha dejado de responder' });
  assert.equal(await fondos[0], 'cancelada');
  assert.equal(señal.aborted, true);
  assert.equal(cupoGastado(), 0);
});

test('B4: el tope del fondo cuenta desde que llegó la petición (t.inicio), no desde que arrancó', async () => {
  const limite = 200;
  const t = { inicio: Date.now() - (limite - 20), modo: 'sesion', body: { ...cuerpo }, ids: ['remo'], idsTarea: [], pruebas: { activa: false }, registro: { modo: 'sesion' } };
  const id = await crearTrabajo(store, t);
  const fin = correrTrabajo(store, id, { ...DEPS, limite }, { tiempos: T });
  await espera(80); // muy por debajo de los 200 ms que tardaría contando desde el arranque
  assert.equal(señal && señal.aborted, true, 'ya ha cortado');
  assert.equal(await fin, 'inactividad');
});

test('B6: el 500 de respaldo del adaptador también lleva Cache-Control: no-store', async () => {
  for (const h of [() => { throw new Error('x'); }, async () => {}]) {
    const r = await aWeb(h, peticionWeb({ cuerpo: {} }), contexto());
    assert.equal(r.status, 500);
    assert.equal(r.headers.get('cache-control'), 'no-store');
  }
});
