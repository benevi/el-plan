// Entrenador IA en Netlify: la llamada a Claude va en una Background Function y el móvil la sigue en tramos.
//
// Por qué: en Netlify una función normal (también en streaming) corta a los 60 s, y la IA tarda de mediana 33 s y
// hasta unos 112 s (con el corte por inactividad de 150 s y el tope de 285 s que ya tiene en Vercel). Una Background
// Function puede durar 15 minutos, pero responde 202 al momento y no puede hablar con el móvil. Así que:
//   1. /api/entrenador (función normal) pasa la puerta, sanea, valida y gasta el cupo como en Vercel
//      (api/entrenador.js, preparar), guarda el trabajo en Netlify Blobs y lanza /api/entrenador-fondo.
//   2. /api/entrenador-fondo (Background Function) hace la llamada a Claude (ejecutar, la misma que en Vercel) y va
//      dejando en Blobs el progreso y, al final, el resultado o el error.
//   3. /api/entrenador responde al móvil con el mismo SSE de siempre (inicio, progreso, latido cada 10 s, fin o
//      error), leyendo lo que deja el fondo, durante un tramo de TRAMO_MS (muy por debajo de los 60 s). Si aún no
//      ha terminado, cierra con {t:'sigue', trabajo} y el móvil vuelve a pedir {reanudar: trabajo}: otro tramo.
//      Sin «Accept: text/event-stream» (scripts/casos-ia.mjs) espera un tramo y responde el JSON de siempre o 202
//      {trabajo, sigue: true} para que se vuelva a pedir.
// Cancelar: el primer evento («inicio») lleva el id del trabajo; si la persona cancela, el móvil manda {cancelar: id}
// y, además, si la plataforma avisa de que el móvil cerró la conexión, se apunta lo mismo. El fondo lo mira cada
// pocos segundos, aborta la llamada a Claude y devuelve el cupo. Si el móvil desaparece sin avisar (sin red, app
// cerrada), el fondo aborta cuando pasan TIEMPOS.abandono sin ningún tramo nuevo (un móvil que sigue ahí pide uno
// cada TIEMPOS.tramo). Así no se paga una respuesta que nadie va a leer.
//
// Claves (en el almacén del contexto, netlify/comun/blobs.mjs), con <id> = <ms en base 36>-<uuid>:
//   trabajos/<id>/entrada.json  { t } el trabajo de preparar() (el cuerpo ya saneado, ≤ 150 KB)
//   trabajos/<id>/estado.json   { act, progreso, fin, error } lo escribe solo el fondo (el primero lo «reclama»)
//   trabajos/<id>/movil.json    { visto, cancelado } lo escribe /api/entrenador en cada tramo
// El tramo que entrega el final borra las tres; lo que quede (cancelados, abandonados) se borra pasada una hora.
import { randomUUID } from 'node:crypto';

export const TIEMPOS = { tramo: 25_000, sondeo: 1_000, latido: 10_000, arranque: 45_000, abandono: 45_000, vigilancia: 3_000, escritura: 1_500, caduca: 3_600_000, maximo: 330_000 };
export const ID_TRABAJO = /^[0-9a-z]{6,12}-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const clave = (id, k) => `trabajos/${id}/${k}.json`;
export const PERDIDO = 'esa petición a la IA ya no está; vuelve a pedirla';
const espera = ms => new Promise(r => { const t = setTimeout(r, ms); if (t.unref) t.unref(); });
// El estado final se intenta escribir hasta 3 veces: si no llega, el móvil esperaría hasta `maximo`.
async function escribirFinal(store, id, estado) {
  for (let i = 0; i < 3; i++) {
    try { await store.setJSON(clave(id, 'estado'), estado); return true; } catch { await espera(300 * (i + 1)); }
  }
  return false;
}

export async function crearTrabajo(store, t, { reloj = Date.now } = {}) {
  const id = `${reloj().toString(36)}-${randomUUID()}`;
  await store.setJSON(clave(id, 'entrada'), { t });
  await store.setJSON(clave(id, 'movil'), { visto: reloj(), cancelado: false });
  return id;
}

export async function borrarTrabajo(store, id) {
  for (const k of ['entrada', 'estado', 'movil']) { try { await store.delete(clave(id, k)); } catch { /* se borra al caducar */ } }
}

// Borra los trabajos de hace más de `caduca` ms (la hora va en el id: no hace falta leer nada más).
export async function limpiarViejos(store, { reloj = Date.now, caduca = TIEMPOS.caduca } = {}) {
  const { blobs = [] } = await store.list({ prefix: 'trabajos/' });
  const viejos = new Set(blobs.map(b => b.key.split('/')[1]).filter(id => ID_TRABAJO.test(id) && reloj() - parseInt(id.split('-')[0], 36) > caduca));
  for (const id of viejos) await borrarTrabajo(store, id);
  return viejos.size;
}

// ── El fondo ──
// deps: { ejecutar(t, {signal, alEvento}), progresoDe(t, enviar), usoDe(registro, inicio), errorPara(e),
//         categoria(e), registrarError(e, quien), devolverCupo(modo), SIN_COSTE, ErrorIA, limite }
export async function correrTrabajo(store, id, deps, { tiempos = TIEMPOS, reloj = Date.now } = {}) {
  if (!ID_TRABAJO.test(String(id || ''))) return 'id';
  const entrada = await store.get(clave(id, 'entrada'), { type: 'json' });
  if (!entrada || !entrada.t) return 'desconocido';
  // Reclamar: solo el primero (Netlify reintenta una Background Function que falla al arrancar).
  const reclamo = await store.setJSON(clave(id, 'estado'), { act: reloj(), progreso: null, fin: null, error: null }, { onlyIfNew: true });
  if (reclamo && reclamo.modified === false) return 'repetido';
  const t = entrada.t;
  const { registro } = t;
  registro.netlify = true;
  const inicio = t.inicio || reloj();
  const ctrl = new AbortController();
  let cortadoPor = '';
  const cortar = q => { if (!ctrl.signal.aborted) { cortadoPor = q; ctrl.abort(); } };
  // Vigilante: el móvil canceló o ya no está.
  let vigilando = true;
  const vigilar = (async () => {
    while (vigilando) {
      await espera(tiempos.vigilancia);
      if (!vigilando) break;
      try {
        const m = await store.get(clave(id, 'movil'), { type: 'json' });
        if (!m || m.cancelado || reloj() - (+m.visto || 0) > tiempos.abandono) cortar(m && m.cancelado ? 'cancelada' : 'abandono');
      } catch { /* un fallo al leer no corta la llamada */ }
    }
  })();
  const tope = setTimeout(() => { registro.limite = true; cortar('limite'); }, deps.limite);
  if (tope.unref) tope.unref();
  // Escritura del progreso: como mucho una cada `escritura` ms, en orden, y la última siempre.
  let progreso = null, programada = null, cerrado = false, cadena = Promise.resolve(), ultima = 0;
  const escribir = () => {
    cadena = cadena.then(() => (cerrado ? null : store.setJSON(clave(id, 'estado'), { act: reloj(), progreso, fin: null, error: null }))).catch(() => {});
  };
  const alEvento = deps.progresoDe(t, ev => {
    progreso = ev;
    if (programada || cerrado) return;
    programada = setTimeout(() => { programada = null; ultima = reloj(); escribir(); }, Math.max(0, tiempos.escritura - (reloj() - ultima)));
  });
  // Antes de escribir el final: nada de progreso detrás.
  const cerrar = async () => { cerrado = true; clearTimeout(programada); await cadena; };
  let resultado;
  try {
    const { clave: k, valor } = await deps.ejecutar(t, { signal: ctrl.signal, alEvento });
    const fuera = t.pruebas && t.pruebas.activa ? { [k]: valor, uso: deps.usoDe(registro, inicio) } : { [k]: valor };
    await cerrar();
    await escribirFinal(store, id, { act: reloj(), progreso, fin: fuera, error: null });
    resultado = 'ok';
  } catch (e0) {
    const delMovil = cortadoPor === 'cancelada' || cortadoPor === 'abandono';
    // El tope se cuenta como inactividad (504), como en Vercel.
    const e = registro.limite && !delMovil ? new deps.ErrorIA('inactividad', 'tope de la función') : e0;
    if (delMovil || deps.SIN_COSTE.has(deps.categoria(e))) deps.devolverCupo(t.modo).catch(() => {});
    deps.registrarError(e, 'entrenador');
    await cerrar();
    if (delMovil) {
      registro.resultado = cortadoPor === 'abandono' ? 'abandonada' : 'cancelada';
      await escribirFinal(store, id, { act: reloj(), progreso, fin: null, error: { status: 499, error: 'cancelada', cancelada: true } });
    } else {
      const { cat, status, error } = deps.errorPara(e);
      registro.resultado = cat;
      await escribirFinal(store, id, { act: reloj(), progreso, fin: null, error: { status, error } });
    }
    resultado = registro.resultado;
  } finally {
    vigilando = false;
    clearTimeout(tope);
    registro.ms = reloj() - inicio;
    console.log(JSON.stringify({ entrenador: registro }));
  }
  await vigilar.catch(() => {});
  if (Math.random() < 0.2) limpiarViejos(store, { reloj }).catch(() => {});
  return resultado;
}

// ── Un tramo para el móvil ──
// Escribe en `res` (al estilo Node, ver web.mjs) el SSE o el JSON. `primera`: el tramo que lo ha creado (manda «inicio»).
// `corte`: la señal de cancelarAlCerrar (el móvil se ha ido).
export async function tramo(store, id, res, { enVivo, primera = false, modo, corte, tiempos = TIEMPOS, reloj = Date.now } = {}) {
  const fin0 = reloj() + tiempos.tramo;
  const enviar = o => { if (!res.writableEnded && !res.destroyed) res.write('data: ' + JSON.stringify(o) + '\n\n'); };
  const creado = parseInt(id.split('-')[0], 36);
  try { await store.setJSON(clave(id, 'movil'), { visto: reloj(), cancelado: false }); } catch { /* el fondo lo verá en el siguiente */ }
  const alIrse = () => { store.setJSON(clave(id, 'movil'), { visto: reloj(), cancelado: true }).catch(() => {}); };
  if (corte) corte.addEventListener('abort', alIrse, { once: true });
  if (enVivo) {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();
    if (primera) enviar({ t: 'inicio', modo, trabajo: id }); // con el id, el móvil puede cancelar aunque la conexión no avise
  }
  let ultimoLatido = reloj(), ultimoProgreso = '';
  const acabar = async (status, cuerpo, ev) => {
    if (corte) corte.removeEventListener('abort', alIrse);
    if (enVivo) { enviar(ev); res.end(); } else res.status(status).json(cuerpo);
  };
  try {
    for (;;) {
      if (corte && corte.aborted) return 'cancelada';
      let estado = null;
      try { estado = await store.get(clave(id, 'estado'), { type: 'json' }); } catch { /* se vuelve a mirar */ }
      if (estado && estado.progreso && enVivo) {
        const p = JSON.stringify(estado.progreso);
        if (p !== ultimoProgreso) { ultimoProgreso = p; enviar(estado.progreso); }
      }
      if (estado && estado.fin) {
        await acabar(200, estado.fin, { t: 'fin', ...estado.fin });
        await borrarTrabajo(store, id);
        return 'fin';
      }
      if (estado && estado.error) {
        const { status, error } = estado.error.cancelada ? { status: 502, error: 'la IA no responde ahora, prueba en un rato' } : estado.error;
        await acabar(status, { error }, { t: 'error', status, error });
        await borrarTrabajo(store, id);
        return 'error';
      }
      // El fondo no ha empezado: Netlify no lo arrancó (o se cayó antes de reclamarlo).
      if (!estado && reloj() - creado > tiempos.arranque) {
        const error = 'la IA no responde ahora, prueba en un rato';
        await acabar(502, { error }, { t: 'error', status: 502, error });
        await borrarTrabajo(store, id);
        return 'sinFondo';
      }
      // Pasado el tope del fondo (285 s) y un margen, ya no va a llegar nada.
      if (reloj() - creado > tiempos.maximo) {
        const error = 'la IA ha dejado de responder';
        await acabar(504, { error }, { t: 'error', status: 504, error });
        await borrarTrabajo(store, id);
        return 'caducado';
      }
      if (reloj() >= fin0) {
        await acabar(202, { trabajo: id, sigue: true }, { t: 'sigue', trabajo: id });
        return 'sigue';
      }
      if (enVivo && reloj() - ultimoLatido >= tiempos.latido) { ultimoLatido = reloj(); enviar({ t: 'latido' }); }
      await espera(tiempos.sondeo);
    }
  } finally {
    if (corte) corte.removeEventListener('abort', alIrse);
  }
}

// El móvil cancela de forma explícita ({cancelar: id}): por si la plataforma no avisa de que cerró la conexión.
export async function cancelarTrabajo(store, id, { reloj = Date.now } = {}) {
  if (!await existeTrabajo(store, id)) return false;
  await store.setJSON(clave(id, 'movil'), { visto: reloj(), cancelado: true });
  return true;
}

export const existeTrabajo = async (store, id) => ID_TRABAJO.test(String(id || '')) && !!(await store.get(clave(id, 'entrada'), { type: 'json' }));
