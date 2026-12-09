// Netlify: el entrenador IA con la llamada a Claude en una Background Function y el móvil siguiéndola en tramos
// (netlify/functions/entrenador.mjs, entrenador-fondo.mjs y netlify/comun/trabajos.mjs), con Netlify Blobs y Claude
// simulados y tiempos cortos. Comprueba que el móvil recibe el mismo SSE que en Vercel (inicio, progreso, latido,
// fin o error con su estado) más «sigue» entre tramos, el mismo resultado, la puerta y el cupo de siempre, la
// cancelación y el abandono (abortan la llamada a Claude y devuelven el cupo), el modo JSON (202 y reanudar) y,
// de extremo a extremo, que llamarEnVivo() de la app junta los tramos sola.
import { test, beforeEach, afterEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { StoreSimulado, peticionWeb, contexto, eventosSSE } from './_store-simulado.mjs';
import { mensaje, clienteSimulado, clienteEnVivo, espera, delta, Respuesta, peticion } from '../api/_simulado.mjs';
import { manejador } from '../../netlify/functions/entrenador.mjs';
import fondo, { DEPS } from '../../netlify/functions/entrenador-fondo.mjs';
import { ponerStorePruebas, prepararEntorno } from '../../netlify/comun/entorno.mjs';
import { aWeb, LIMITE_LECTURA } from '../../netlify/comun/web.mjs';
import { correrTrabajo, crearTrabajo, limpiarViejos, firmaFondo, TIEMPOS, ID_TRABAJO } from '../../netlify/comun/trabajos.mjs';
import vercel from '../../api/entrenador.js';
import { ponerClienteIA, Anthropic } from '../../api/_comun.js';
import { reiniciarFrenos } from '../../api/_freno.js';
import { usarAlmacen } from '../../api/_almacen.js';
import { SEGURIDAD } from '../../api/_cabeceras.js';

const RAPIDO = { ...TIEMPOS, tramo: 150, sondeo: 5, latido: 40, arranque: 300, abandono: 250, vigilancia: 10, escritura: 5, maximo: 5000 };
const cuerpoMinimo = { modo: 'sesion', catalogo: [{ id: 'remo', m: ['espalda'], l: ['gym'], niv: 1, t: 'reps' }], perfil: { notas: 'nada' } };
const sesionIA = { nombre: 'Torso', foco: 'Espalda', cambios: [], explicacion: ['Hoy torso.'], calentamiento: [], vueltaCalma: [], ejercicios: [
  { id: 'remo', rol: 'principal', series: 3, reps: '8-10', descanso: 90, kg: 30, nota: 'Remo para tu espalda.' },
  { id: 'inventado', rol: 'principal', series: 3, reps: '8-10', descanso: 90, kg: 30, nota: 'No existe.' },
] };
const VIVO = { accept: 'text/event-stream' };
const vivo = setInterval(() => {}, 1000);
after(() => clearInterval(vivo));

let store, fondos, registros, logAntes, errorAntes;
beforeEach(() => {
  reiniciarFrenos();
  process.env.APP_CODE = 'secreto'; process.env.ANTHROPIC_API_KEY = 'clave-de-prueba';
  delete process.env.CUPO_IA_SESIONES; delete process.env.VERCEL_ENV;
  store = new StoreSimulado(); ponerStorePruebas(store); prepararEntorno(contexto());
  fondos = []; registros = [];
  logAntes = console.log; errorAntes = console.error;
  console.log = (...a) => registros.push(a.join(' ')); console.error = () => {};
});
afterEach(() => { console.log = logAntes; console.error = errorAntes; ponerClienteIA(null); ponerStorePruebas(null); usarAlmacen(null); });
const registro = () => registros.map(l => { try { return JSON.parse(l).entrenador; } catch (e) { return null; } }).filter(Boolean);

// El fondo, en el mismo proceso (en Netlify lo lanza un fetch a /api/entrenador-fondo).
const lanzarAqui = (deps = DEPS) => id => { fondos.push(correrTrabajo(store, id, deps, { tiempos: RAPIDO })); };
const h = (opciones = {}) => manejador({ store, lanzar: lanzarAqui(), tiempos: RAPIDO, ...opciones });
const pedir = (cuerpo = cuerpoMinimo, { cabeceras = VIVO, codigo = 'secreto', signal, manejo = h(), ctx = contexto() } = {}) =>
  aWeb(manejo, peticionWeb({ cuerpo, cabeceras, codigo, signal }), ctx);
const escribe = (texto, pausa = 5) => async emitir => {
  emitir({ type: 'message_start', message: {} });
  emitir({ type: 'content_block_start', index: 0, content_block: { type: 'thinking' } });
  await espera(pausa);
  emitir({ type: 'content_block_start', index: 1, content_block: { type: 'text' } });
  for (let i = 0; i < texto.length; i += 60) { emitir(delta(texto.slice(i, i + 60))); await espera(pausa); }
  return mensaje(texto);
};
// Sigue los tramos como el móvil: devuelve todos los eventos y cuántas peticiones hicieron falta.
async function seguir(r, opciones) {
  const todos = [];
  let n = 1;
  for (;;) {
    const ev = await eventosSSE(r);
    todos.push(...ev);
    const u = ev.at(-1);
    if (!u || u.t !== 'sigue') return { todos, peticiones: n };
    n++;
    r = await pedir({ reanudar: u.trabajo }, opciones);
  }
}

test('SSE en tramos: inicio, progreso, latidos, «sigue» y por fin «fin» con el mismo objeto que en Vercel', async () => {
  ponerClienteIA(clienteEnVivo(escribe(JSON.stringify(sesionIA), 40), Anthropic.APIUserAbortError));
  const r = await pedir();
  assert.equal(r.status, 200);
  assert.match(r.headers.get('content-type'), /^text\/event-stream/);
  assert.equal(r.headers.get('cache-control'), 'no-store');
  for (const [k, v] of Object.entries(SEGURIDAD)) assert.equal(r.headers.get(k), v, k);
  const { todos, peticiones } = await seguir(r);
  assert.ok(peticiones >= 2, `hizo falta más de un tramo (${peticiones})`);
  assert.equal(todos[0].t, 'inicio');
  assert.equal(todos[0].modo, 'sesion');
  assert.match(todos[0].trabajo, ID_TRABAJO, '«inicio» lleva el id para poder cancelar');
  assert.equal(todos.filter(e => e.t === 'inicio').length, 1, '«inicio» solo en el primer tramo');
  const sigue = todos.filter(e => e.t === 'sigue');
  assert.ok(sigue.every(e => ID_TRABAJO.test(e.trabajo)));
  assert.ok(todos.some(e => e.t === 'latido'));
  const prog = todos.filter(e => e.t === 'progreso');
  assert.equal(prog.at(-1).fase, 'escribiendo');
  assert.equal(prog.at(-1).ejercicios, 2);
  const fin = todos.at(-1);
  assert.equal(fin.t, 'fin');
  // Lo mismo que Vercel en JSON con la misma respuesta de la IA.
  ponerClienteIA(clienteSimulado(() => mensaje(sesionIA)));
  const json = new Respuesta();
  await vercel(peticion({ cuerpo: cuerpoMinimo }), json);
  assert.deepEqual({ sesion: fin.sesion }, json.cuerpo);
  await Promise.all(fondos);
  assert.deepEqual([...store.datos.keys()].filter(k => k.startsWith('trabajos/')), [], 'el tramo que entrega el final lo borra todo');
  const reg = registro().find(x => x.netlify);
  assert.equal(reg.resultado, 'ok');
  assert.equal(reg.enVivo, true);
  assert.equal(reg.descartados, 1);
});

test('de extremo a extremo con la app: llamarEnVivo() junta los tramos y devuelve { sesion }', async () => {
  const { fijarFecha, modulo } = await import('../ayuda/comun.mjs');
  fijarFecha('2026-11-18T10:00');
  const { nuevoS, ponerRed } = await import('../ayuda/node.mjs');
  const { llamarEnVivo } = await import(modulo('js/nucleo/api.js'));
  const S = nuevoS(); S.ajustes.codigo = 'secreto';
  const urls = [];
  ponerRed(true, (url, o) => { urls.push(JSON.parse(o.body)); return aWeb(h(), new Request('https://pipos.test' + url, { ...o, headers: o.headers }), contexto()); });
  ponerClienteIA(clienteEnVivo(escribe(JSON.stringify(sesionIA), 40), Anthropic.APIUserAbortError));
  const vistos = [];
  const r = await llamarEnVivo('entrenador', cuerpoMinimo, { alProgreso: p => vistos.push(p.fase) });
  assert.equal(r.sesion.nombre, 'Torso');
  assert.deepEqual(r.sesion.ejercicios.map(e => e.id), ['remo']);
  assert.ok(urls.length >= 2 && urls.slice(1).every(u => ID_TRABAJO.test(u.reanudar)), 'los tramos siguientes solo piden {reanudar}');
  assert.ok(vistos.includes('escribiendo'));
  await Promise.all(fondos);
});

test('errores de la IA: evento «error» con el estado y el mensaje fijo; saturada no gasta cupo', async () => {
  process.env.CUPO_IA_SESIONES = '1';
  ponerClienteIA(clienteSimulado(() => { throw Object.assign(new Anthropic.APIError(529, { type: 'error', error: { type: 'overloaded_error' } }, 'TEXTO-CRUDO', new Headers()), { status: 529 }); }));
  const { todos } = await seguir(await pedir());
  assert.deepEqual(todos.at(-1), { t: 'error', status: 529, error: 'la IA está saturada ahora mismo, prueba en unos minutos' });
  assert.doesNotMatch(JSON.stringify(todos), /TEXTO-CRUDO/);
  await Promise.all(fondos);
  await espera(20);
  ponerClienteIA(clienteSimulado(() => mensaje(sesionIA)));
  const { todos: otra } = await seguir(await pedir());
  assert.equal(otra.at(-1).t, 'fin', 'el cupo se devolvió');
  await Promise.all(fondos);
});

test('puerta y datos como en Vercel: 401, 405, 415, 400 sin catálogo, 429 con el cupo agotado (sin lanzar el fondo)', async () => {
  let r = await pedir(cuerpoMinimo, { codigo: 'otro' });
  assert.equal(r.status, 401);
  assert.deepEqual(await r.json(), { error: 'código de acceso incorrecto' });
  r = await aWeb(h(), peticionWeb({ metodo: 'GET', cuerpo: undefined }), contexto());
  assert.equal(r.status, 405);
  r = await aWeb(h(), peticionWeb({ tipo: 'text/plain', cuerpo: 'hola' }), contexto());
  assert.equal(r.status, 415);
  r = await pedir({ modo: 'sesion', catalogo: [] });
  assert.equal(r.status, 400);
  process.env.CUPO_IA_SESIONES = '0';
  r = await pedir();
  assert.equal(r.status, 429);
  const d = await r.json();
  assert.match(d.error, /tope diario/);
  assert.ok(d.vuelve);
  assert.equal(fondos.length, 0);
});

test('reanudar un trabajo que no existe (o con un id raro) → 404 con un mensaje claro', async () => {
  for (const reanudar of ['mib1x2y3-00000000-0000-0000-0000-000000000000', 'x/../../etiquetas/victor']) {
    const r = await pedir({ reanudar });
    assert.equal(r.status, 404, String(reanudar));
    assert.match((await r.json()).error, /ya no está/);
  }
});

test('el móvil cancela (cierra la conexión): el fondo aborta la llamada a Claude y devuelve el cupo', async () => {
  process.env.CUPO_IA_SESIONES = '1';
  let señalClaude = null;
  ponerClienteIA(clienteEnVivo(async (emitir, s) => { señalClaude = s; await new Promise(() => {}); }, Anthropic.APIUserAbortError));
  const ctrl = new AbortController();
  const r = await pedir(cuerpoMinimo, { signal: ctrl.signal });
  const lector = r.body.getReader();
  await lector.read(); // «inicio»
  ctrl.abort();
  assert.equal(await fondos[0], 'cancelada');
  assert.equal(señalClaude.aborted, true);
  assert.equal(registro().find(x => x.netlify).resultado, 'cancelada');
  ponerClienteIA(clienteSimulado(() => mensaje(sesionIA)));
  assert.equal((await seguir(await pedir())).todos.at(-1).t, 'fin', 'el cupo se devolvió');
  await Promise.all(fondos);
});

test('cancelar explícito ({cancelar: id}, por si la plataforma no avisa del cierre): el fondo aborta; id desconocido → 404', async () => {
  let señalClaude = null;
  ponerClienteIA(clienteEnVivo(async (emitir, s) => { señalClaude = s; await new Promise(() => {}); }, Anthropic.APIUserAbortError));
  const r = await pedir();
  const lector = r.body.getReader();
  const { value } = await lector.read();
  const inicio = JSON.parse(new TextDecoder().decode(value).replace(/^data: /, ''));
  const c = await pedir({ cancelar: inicio.trabajo });
  assert.equal(c.status, 200);
  assert.equal(await fondos[0], 'cancelada');
  assert.equal(señalClaude.aborted, true);
  lector.cancel().catch(() => {});
  assert.equal((await pedir({ cancelar: 'mib1x2y3-00000000-0000-0000-0000-000000000000' })).status, 404);
  assert.equal((await pedir({ cancelar: 'x' }, { codigo: 'malo' })).status, 401, 'cancelar también pasa la puerta');
});

test('el móvil desaparece sin cerrar (no vuelve tras «sigue»): el fondo aborta tras el abandono', async () => {
  let señalClaude = null;
  ponerClienteIA(clienteEnVivo(async (emitir, s) => { señalClaude = s; await new Promise(() => {}); }, Anthropic.APIUserAbortError));
  const ev = await eventosSSE(await pedir());
  assert.equal(ev.at(-1).t, 'sigue');
  assert.equal(await fondos[0], 'abandonada');
  assert.equal(señalClaude.aborted, true);
});

test('modo JSON (sin Accept: text/event-stream): 202 { trabajo, sigue } y luego el JSON de siempre', async () => {
  ponerClienteIA(clienteEnVivo(escribe(JSON.stringify(sesionIA), 40), Anthropic.APIUserAbortError));
  let r = await pedir(cuerpoMinimo, { cabeceras: {} });
  assert.equal(r.status, 202);
  let d = await r.json();
  assert.equal(d.sigue, true);
  while (r.status === 202) { r = await pedir({ reanudar: d.trabajo }, { cabeceras: {} }); d = await r.json(); }
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(d), ['sesion']);
  await Promise.all(fondos);
});

test('si el fondo no arranca, el móvil recibe un error claro (502) a los pocos segundos, no una espera infinita', async () => {
  const { todos } = await seguir(await pedir(cuerpoMinimo, { manejo: h({ lanzar: () => {} }) }), { manejo: h({ lanzar: () => {} }) });
  assert.deepEqual(todos.at(-1), { t: 'error', status: 502, error: 'la IA no responde ahora, prueba en un rato' });
});

test('si no se puede lanzar el fondo: 502 al momento y el cupo se devuelve', async () => {
  process.env.CUPO_IA_SESIONES = '1';
  const r = await pedir(cuerpoMinimo, { manejo: h({ lanzar: async () => { throw new Error('red'); } }) });
  assert.equal(r.status, 502);
  await espera(10);
  ponerClienteIA(clienteSimulado(() => mensaje(sesionIA)));
  assert.equal((await seguir(await pedir())).todos.at(-1).t, 'fin');
  await Promise.all(fondos);
});

test('el fondo solo atiende ids firmados (401 sin firma) de trabajos que existen, una sola vez (Netlify reintenta)', async () => {
  let llamadas = 0;
  ponerClienteIA(clienteSimulado(async () => { llamadas++; await espera(30); return mensaje(sesionIA); }));
  assert.equal(await correrTrabajo(store, '../etiquetas', DEPS, { tiempos: RAPIDO }), 'id');
  assert.equal(await correrTrabajo(store, 'mib1x2y3-00000000-0000-0000-0000-000000000000', DEPS, { tiempos: RAPIDO }), 'desconocido');
  const t = { inicio: Date.now(), modo: 'sesion', body: { ...cuerpoMinimo }, ids: ['remo'], idsTarea: [], pruebas: { activa: false }, registro: { modo: 'sesion' } };
  const id = await crearTrabajo(store, t);
  const llamarFondo = firma => fondo(new Request('https://pipos.test/api/entrenador-fondo', { method: 'POST', body: JSON.stringify({ id }), headers: firma ? { 'x-pipos-firma': firma } : {} }), contexto());
  assert.equal((await llamarFondo()).status, 401);
  assert.equal((await llamarFondo(firmaFondo(id, 'otro-codigo'))).status, 401, 'firmado con otro APP_CODE');
  assert.equal((await llamarFondo('0'.repeat(64))).status, 401);
  assert.equal(llamadas, 0);
  assert.ok(store.datos.has(`trabajos/${id}/entrada.json`), 'sin firma no se toca nada');
  // Dos a la vez (un reintento de Netlify): solo uno llama a Claude.
  const [, b, c] = await Promise.all([llamarFondo(firmaFondo(id)), correrTrabajo(store, id, DEPS, { tiempos: RAPIDO }), correrTrabajo(store, id, DEPS, { tiempos: RAPIDO })]);
  assert.ok([b, c].includes('repetido') || [b, c].includes('desconocido'), `${b} ${c}`);
  assert.equal(llamadas, 1);
  assert.deepEqual([...store.datos.keys()].filter(k => /entrada|estado/.test(k)), [], 'nadie lo recogió: el fondo lo borra al ver que el móvil no está');
});

test('el tope del fondo se cuenta como inactividad (504), como en Vercel', async () => {
  ponerClienteIA(clienteEnVivo(async () => { await new Promise(() => {}); }, Anthropic.APIUserAbortError));
  const { todos } = await seguir(await pedir(cuerpoMinimo, { manejo: h({ lanzar: lanzarAqui({ ...DEPS, limite: 60 }) }) }), { manejo: h() });
  assert.deepEqual(todos.at(-1), { t: 'error', status: 504, error: 'la IA ha dejado de responder' });
});

test('los trabajos de hace más de una hora se borran', async () => {
  const viejo = `${(Date.now() - 2 * 3600e3).toString(36)}-00000000-0000-0000-0000-000000000000`;
  await store.setJSON(`trabajos/${viejo}/entrada.json`, { t: {} });
  const nuevo = await crearTrabajo(store, { modo: 'sesion' });
  assert.equal(await limpiarViejos(store), 1);
  assert.ok(!store.datos.has(`trabajos/${viejo}/entrada.json`));
  assert.ok(store.datos.has(`trabajos/${nuevo}/entrada.json`));
});

test('adaptador: la IP es la de Netlify (context.ip), no la que mande el móvil; el freno de códigos no se esquiva', async () => {
  for (let i = 0; i < 10; i++) {
    const r = await pedir(cuerpoMinimo, { codigo: 'malo-' + i, cabeceras: { ...VIVO, 'x-forwarded-for': `198.51.100.${i}`, 'x-vercel-forwarded-for': `198.51.100.${i}`, 'x-real-ip': `198.51.100.${i}` } });
    assert.equal(r.status, 401);
  }
  const r = await pedir(cuerpoMinimo);
  assert.equal(r.status, 429, 'bloqueada también con el código bueno');
  assert.equal(r.headers.get('retry-after'), '900');
  assert.equal((await pedir(cuerpoMinimo, { codigo: 'otro-mas', ctx: contexto('production', '192.0.2.1') })).status, 401, 'otra IP sigue con su 401');
});

test('adaptador: un cuerpo de más de 6 MB → 413 sin llegar a la función', async () => {
  const r = await aWeb(() => { throw new Error('no debería llegar'); }, peticionWeb({ tipo: 'application/octet-stream', cuerpo: Buffer.alloc(LIMITE_LECTURA + 1) }), contexto());
  assert.equal(r.status, 413);
});

// Nutrición, parte 3 (C-NUT-IA-4): el modo 'menu' va por el mismo camino en Netlify (fondo, tramos y cupo propio).
test('menú de la semana en tramos: progreso de días y «fin» con el mismo menú que en Vercel; con el cupo agotado, 429', async () => {
  const cands = ['desayuno', 'comida', 'merienda', 'cena'].map(c => ({ id: 'plato-' + c, n: 'Plato', c: [c], pl: 'unico', cat: null }));
  const cuerpo = { modo: 'menu', menu: { comidas: ['desayuno', 'comida', 'merienda', 'cena'], sinCifras: true, estacion: 'invierno', recientes: [], candidatos: cands } };
  const menu = { resumen: 'Semana sencilla.', dias: [1, 2, 3, 4, 5, 6, 7].map(dia => ({ dia, nota: '', comidas: cands.map(x => ({ comida: x.c[0], platos: [x.id, 'inventado'] })) })) };
  ponerClienteIA(clienteEnVivo(escribe(JSON.stringify(menu), 10), Anthropic.APIUserAbortError));
  const { todos } = await seguir(await pedir(cuerpo));
  assert.equal(todos[0].modo, 'menu');
  const prog = todos.filter(e => e.t === 'progreso');
  assert.equal(prog.at(-1).dias, 7);
  assert.equal(prog.at(-1).de, 7);
  const fin = todos.at(-1);
  assert.equal(fin.t, 'fin');
  ponerClienteIA(clienteSimulado(() => mensaje(menu)));
  const json = new Respuesta();
  await vercel(peticion({ cuerpo }), json);
  assert.deepEqual({ menu: fin.menu }, json.cuerpo);
  assert.ok(!JSON.stringify(fin).includes('inventado'));
  await Promise.all(fondos);
  process.env.CUPO_IA_MENUS = '2';
  const r = await pedir(cuerpo, { cabeceras: {} });
  assert.equal(r.status, 429);
  delete process.env.CUPO_IA_MENUS;
});
