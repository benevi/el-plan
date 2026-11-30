// La app (js/nucleo/api.js, llamarEnVivo) con un servidor que responde en tramos, como Netlify
// (netlify/comun/trabajos.mjs): con {t:'sigue', trabajo} vuelve a pedir {reanudar: trabajo} con el mismo código y
// sigue leyendo; un 202 {trabajo, sigue} en JSON también; los errores de un tramo cuentan igual; hay un tope de
// tramos; y con Vercel (sin «sigue») no cambia nada.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { fijarFecha, modulo } from '../ayuda/comun.mjs';
import { nuevoS, ponerRed } from '../ayuda/node.mjs';

fijarFecha('2026-11-18T10:00');
const { llamarEnVivo, ErrorApi, MAX_TRAMOS } = await import(modulo('js/nucleo/api.js'));
const sse = (...evs) => new Response(evs.map(o => 'data: ' + JSON.stringify(o) + '\n\n').join(''), { headers: { 'content-type': 'text/event-stream; charset=utf-8' } });
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });
let peticiones;
const red = respuestas => { peticiones = []; ponerRed(true, async (url, o) => { peticiones.push({ url, o, cuerpo: JSON.parse(o.body) }); return respuestas.shift()(o.signal); }); };
beforeEach(() => { const S = nuevoS(); S.ajustes.codigo = 'secreto'; });

test('«sigue» → reanudar con el mismo código y Accept; el progreso de todos los tramos llega a la pantalla', async () => {
  const sesion = { nombre: 'Torso' };
  red([
    () => sse({ t: 'inicio' }, { t: 'progreso', fase: 'pensando', ejercicios: 0 }, { t: 'sigue', trabajo: 'abc123-x' }),
    () => sse({ t: 'latido' }, { t: 'progreso', fase: 'escribiendo', ejercicios: 3 }, { t: 'sigue', trabajo: 'abc123-x' }),
    () => sse({ t: 'fin', sesion }),
  ]);
  const vistos = [];
  const r = await llamarEnVivo('entrenador', { modo: 'sesion' }, { alProgreso: p => vistos.push(p.fase) });
  assert.deepEqual(r, { sesion });
  assert.deepEqual(vistos, ['pensando', 'escribiendo']);
  assert.equal(peticiones.length, 3);
  assert.deepEqual(peticiones[0].cuerpo, { modo: 'sesion' });
  for (const p of peticiones.slice(1)) {
    assert.deepEqual(p.cuerpo, { reanudar: 'abc123-x' });
    assert.equal(p.url, '/api/entrenador');
    assert.equal(p.o.headers['x-app-code'], 'secreto');
    assert.equal(p.o.headers.Accept, 'text/event-stream');
  }
});

test('un 202 { trabajo, sigue } en JSON también se reanuda; un error en un tramo es el error de siempre', async () => {
  red([() => json({ trabajo: 't1', sigue: true }, 202), () => sse({ t: 'error', status: 529, error: 'la IA está saturada ahora mismo, prueba en unos minutos' })]);
  await assert.rejects(llamarEnVivo('entrenador', {}), e => e instanceof ErrorApi && e.tipo === 'sobrecarga');
  assert.deepEqual(peticiones[1].cuerpo, { reanudar: 't1' });
  red([() => sse({ t: 'sigue', trabajo: 't2' }), () => json({ error: 'esa petición a la IA ya no está; vuelve a pedirla' }, 404)]);
  await assert.rejects(llamarEnVivo('entrenador', {}), e => e instanceof ErrorApi && e.status === 404);
});

test('tope de tramos: si el servidor dijera «sigue» sin fin, se para con «la IA ha tardado demasiado»', async () => {
  red(Array.from({ length: MAX_TRAMOS + 2 }, () => () => sse({ t: 'sigue', trabajo: 't' })));
  await assert.rejects(llamarEnVivo('entrenador', {}), e => e instanceof ErrorApi && e.tipo === 'tiempo');
  assert.equal(peticiones.length, MAX_TRAMOS + 1);
});

test('cancelar entre tramos corta sin pedir más', async () => {
  const ctrl = new AbortController();
  red([() => { queueMicrotask(() => ctrl.abort()); return sse({ t: 'sigue', trabajo: 't' }); }, () => sse({ t: 'fin', sesion: {} })]);
  await assert.rejects(llamarEnVivo('entrenador', {}, { signal: ctrl.signal }), e => e.tipo === 'cancelada');
});

test('al cancelar con el id del trabajo (llega en «inicio»), avisa al servidor con {cancelar: id}', async () => {
  const ctrl = new AbortController();
  // Como fetch: al abortar, el cuerpo falla con AbortError.
  red([signal => new Response(new ReadableStream({ start(c) {
    c.enqueue(new TextEncoder().encode('data: ' + JSON.stringify({ t: 'inicio', modo: 'sesion', trabajo: 'mx-1' }) + '\n\n'));
    signal.addEventListener('abort', () => c.error(Object.assign(new Error('aborted'), { name: 'AbortError' })));
    setTimeout(() => ctrl.abort(), 20);
  } }), { headers: { 'content-type': 'text/event-stream' } }),
    () => json({ ok: true })]);
  await assert.rejects(llamarEnVivo('entrenador', {}, { signal: ctrl.signal }), e => e.tipo === 'cancelada');
  assert.deepEqual(peticiones[1].cuerpo, { cancelar: 'mx-1' });
  assert.equal(peticiones[1].o.headers['x-app-code'], 'secreto');
  assert.equal(peticiones[1].o.keepalive, true);
});
