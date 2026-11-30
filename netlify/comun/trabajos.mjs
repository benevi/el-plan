// Entrenador IA en Netlify: la llamada a Claude va en una Background Function y el móvil la sigue en tramos.
//
// Por qué: en Netlify una función normal (también en streaming) corta a los 60 s, y la IA tarda de mediana 33 s y
// hasta unos 112 s (con el corte por inactividad de 150 s y el tope de 285 s que ya tiene en Vercel). Una Background
// Function puede durar 15 minutos, pero responde 202 al momento y no puede hablar con el móvil. Así que:
//   1. /api/entrenador (función normal) pasa la puerta, sanea, valida y gasta el cupo como en Vercel
//      (api/entrenador.js, preparar), guarda el trabajo en Netlify Blobs y lanza /api/entrenador-fondo con una firma
//      (HMAC del id con APP_CODE): el fondo no atiende nada sin ella.
//   2. /api/entrenador-fondo (Background Function) reclama el trabajo, BORRA la entrada (el cuerpo, con datos de
//      salud) nada más leerla, hace la llamada a Claude (ejecutar, la misma que en Vercel) y va dejando en Blobs el
//      progreso y, al final, el resultado o el error.
//   3. /api/entrenador responde al móvil con el mismo SSE de siempre (inicio, progreso, latido cada 10 s, fin o
//      error), leyendo lo que deja el fondo, durante un tramo de TIEMPOS.tramo (muy por debajo de los 60 s). Si aún
//      no ha terminado, cierra con {t:'sigue', trabajo} y el móvil vuelve a pedir {reanudar: trabajo}: otro tramo.
//      Sin «Accept: text/event-stream» (scripts/casos-ia.mjs) espera un tramo y responde el JSON de siempre o 202
//      {trabajo, sigue: true} para que se vuelva a pedir.
// Cancelar: «inicio» lleva el id del trabajo; si la persona cancela, el móvil manda {cancelar: id} y, si la
// plataforma avisa de que el móvil cerró la conexión, se apunta lo mismo. La marca de cancelado se escribe una sola
// vez (onlyIfNew) y nada la deshace. El fondo la mira cada pocos segundos, aborta la llamada a Claude, devuelve el
// cupo y lo borra todo. Si el móvil desaparece sin avisar (sin red, app cerrada), el fondo aborta cuando pasan
// TIEMPOS.abandono sin noticias suyas (cada tramo apunta «visto» al empezar y en cada latido).
// El cupo se devuelve como mucho una vez por trabajo (marca «devuelto», onlyIfNew), lo devuelva quien lo devuelva.
//
// Claves (en el almacén del contexto, netlify/comun/blobs.mjs), con <id> = <ms en base 36>-<uuid>:
//   trabajos/<id>/meta.json      { modo }       sin datos de la persona; dice que el trabajo existe
//   trabajos/<id>/entrada.json   { t }          el trabajo de preparar() (cuerpo saneado): lo borra el fondo al leerlo
//   trabajos/<id>/estado.json    { modo, act, progreso, fin, error }  solo el fondo (el primero lo «reclama»)
//   trabajos/<id>/visto.json     { visto }      lo apunta /api/entrenador mientras el móvil está
//   trabajos/<id>/cancelado.json, devuelto.json  marcas de una sola vez
// El resultado se borra en cuanto se entrega (antes de cerrar la respuesta); si nadie lo recoge, lo borra el propio
// fondo al ver que el móvil ya no está. Lo que aún quedara de un trabajo de hace más de TIEMPOS.caduca lo borra el
// fondo siguiente (limpiarViejos, siempre y esperando a que acabe).
import { randomUUID, createHmac, timingSafeEqual } from 'node:crypto';

export const TIEMPOS = { tramo: 25_000, sondeo: 1_000, latido: 10_000, arranque: 45_000, abandono: 60_000, vigilancia: 3_000, escritura: 1_500, caduca: 900_000, maximo: 330_000 };
export const ID_TRABAJO = /^[0-9a-z]{6,12}-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const clave = (id, k) => `trabajos/${id}/${k}.json`;
export const PERDIDO = 'esa petición a la IA ya no está; vuelve a pedirla';
const NO_RESPONDE = 'la IA no responde ahora, prueba en un rato';
const espera = ms => new Promise(r => { const t = setTimeout(r, ms); if (t.unref) t.unref(); });
const esId = id => typeof id === 'string' && ID_TRABAJO.test(id);
const creadoDe = id => parseInt(id.split('-')[0], 36);
const leer = async (store, id, k) => { try { return await store.get(clave(id, k), { type: 'json' }); } catch { return null; } };

// ── Firma del fondo ──
// /api/entrenador-fondo es una URL pública: solo atiende un id firmado con un secreto que sale de APP_CODE.
export function firmaFondo(id, codigo = process.env.APP_CODE) {
  if (!codigo || !esId(id)) return '';
  return createHmac('sha256', 'pipos-fondo|' + codigo).update(id).digest('hex');
}
export function firmaValida(id, firma, codigo = process.env.APP_CODE) {
  const buena = firmaFondo(id, codigo);
  if (!buena || typeof firma !== 'string' || firma.length !== buena.length) return false;
  return timingSafeEqual(Buffer.from(firma), Buffer.from(buena));
}

export async function crearTrabajo(store, t, { reloj = Date.now } = {}) {
  const id = `${reloj().toString(36)}-${randomUUID()}`;
  await store.setJSON(clave(id, 'meta'), { modo: t.modo });
  await store.setJSON(clave(id, 'visto'), { visto: reloj() });
  await store.setJSON(clave(id, 'entrada'), { t });
  return id;
}

// Borra lo del trabajo (con `todo`, también las marcas de una sola vez).
export async function borrarTrabajo(store, id, { todo = false } = {}) {
  const claves = ['entrada', 'estado', 'visto', 'meta', ...(todo ? ['cancelado', 'devuelto'] : [])];
  for (const k of claves) { try { await store.delete(clave(id, k)); } catch { /* lo borra limpiarViejos */ } }
}

// Borra los trabajos de hace más de `caduca` ms (la hora va en el id: no hace falta leer nada más).
export async function limpiarViejos(store, { reloj = Date.now, caduca = TIEMPOS.caduca } = {}) {
  const { blobs = [] } = await store.list({ prefix: 'trabajos/' });
  const viejos = new Set(blobs.map(b => b.key.split('/')[1]).filter(id => esId(id) && reloj() - creadoDe(id) > caduca));
  for (const id of viejos) await borrarTrabajo(store, id, { todo: true });
  return viejos.size;
}

export const existeTrabajo = async (store, id) => esId(id) && !!(await leer(store, id, 'meta'));

// La marca de cancelado: una sola vez y nada la deshace (un «reanudar» tardío no la pisa).
async function marcarCancelado(store, id, reloj) {
  try { await store.setJSON(clave(id, 'cancelado'), { t: reloj() }, { onlyIfNew: true }); } catch { /* el abandono lo para igual */ }
}
// El móvil cancela de forma explícita ({cancelar: id}): por si la plataforma no avisa de que cerró la conexión.
export async function cancelarTrabajo(store, id, { reloj = Date.now } = {}) {
  if (!await existeTrabajo(store, id)) return false;
  await marcarCancelado(store, id, reloj);
  return true;
}

// Devuelve el cupo de este trabajo una sola vez. `modo` si se sabe; si no, el de meta.
export async function devolverUnaVez(store, id, devolverCupo, { modo, reloj = Date.now } = {}) {
  let r = null;
  try { r = await store.setJSON(clave(id, 'devuelto'), { t: reloj() }, { onlyIfNew: true }); } catch { /* sin marca: se devuelve igual */ }
  if (r && r.modified === false) return false;
  const m = modo || ((await leer(store, id, 'meta')) || {}).modo || 'sesion';
  try { await devolverCupo(m); } catch { /* el cupo es aproximado */ }
  return true;
}

// El estado final se intenta escribir hasta 3 veces: si no llega, el móvil esperaría hasta `maximo`.
async function escribirFinal(store, id, estado) {
  for (let i = 0; i < 3; i++) {
    try { await store.setJSON(clave(id, 'estado'), estado); return true; } catch { await espera(300 * (i + 1)); }
  }
  return false;
}

// ── El fondo ──
// deps: { ejecutar(t, {signal, alEvento}), progresoDe(t, enviar), usoDe(registro, inicio), errorPara(e),
//         categoria(e), registrarError(e, quien), devolverCupo(modo), SIN_COSTE, ErrorIA, limite }
export async function correrTrabajo(store, id, deps, { tiempos = TIEMPOS, reloj = Date.now } = {}) {
  if (!esId(id)) return 'id';
  const entrada = await store.get(clave(id, 'entrada'), { type: 'json' });
  if (!entrada || !entrada.t) return 'desconocido';
  const t = entrada.t;
  const modo = t.modo;
  // Reclamar: solo el primero (Netlify reintenta una Background Function que falla al arrancar).
  const reclamo = await store.setJSON(clave(id, 'estado'), { modo, act: reloj(), progreso: null, fin: null, error: null }, { onlyIfNew: true });
  if (reclamo && reclamo.modified === false) return 'repetido';
  // El cuerpo (con datos de salud) no se queda en Blobs: ya está en memoria.
  try { await store.delete(clave(id, 'entrada')); } catch { /* lo borra limpiarViejos */ }
  try { await limpiarViejos(store, { reloj, caduca: tiempos.caduca }); } catch { /* la próxima vez */ }
  const { registro } = t;
  registro.netlify = true;
  const inicio = t.inicio || reloj();
  const devolver = () => devolverUnaVez(store, id, deps.devolverCupo, { modo, reloj });
  const sigueAhi = async () => {
    if (await leer(store, id, 'cancelado')) return 'cancelada';
    const v = await leer(store, id, 'visto');
    if (!v || reloj() - (+v.visto || 0) > tiempos.abandono) return 'abandono';
    return '';
  };
  // Cancelado antes de empezar (p. ej. la entrada no pudo esperar al 202): ni se llama a Claude.
  const antes = await sigueAhi();
  if (antes) {
    await devolver();
    await borrarTrabajo(store, id);
    registro.resultado = antes === 'abandono' ? 'abandonada' : 'cancelada';
    registro.ms = reloj() - inicio;
    console.log(JSON.stringify({ entrenador: registro }));
    return registro.resultado;
  }
  const ctrl = new AbortController();
  let cortadoPor = '';
  const cortar = q => { if (!ctrl.signal.aborted) { cortadoPor = q; ctrl.abort(); } };
  // Vigilante: el móvil canceló o ya no está.
  let vigilando = true;
  const vigilar = (async () => {
    while (vigilando) {
      await espera(tiempos.vigilancia);
      if (!vigilando) break;
      const q = await sigueAhi();
      if (q) cortar(q);
    }
  })();
  // El tope (285 s) cuenta desde que llegó la petición, no desde que arrancó el fondo.
  const tope = setTimeout(() => { registro.limite = true; cortar('limite'); }, Math.max(0, deps.limite - (reloj() - inicio)));
  if (tope.unref) tope.unref();
  // Escritura del progreso: como mucho una cada `escritura` ms, en orden, y la última siempre.
  let progreso = null, programada = null, cerrado = false, cadena = Promise.resolve(), ultima = 0;
  const escribir = () => {
    cadena = cadena.then(() => (cerrado ? null : store.setJSON(clave(id, 'estado'), { modo, act: reloj(), progreso, fin: null, error: null }))).catch(() => {});
  };
  const alEvento = deps.progresoDe(t, ev => {
    progreso = ev;
    if (programada || cerrado) return;
    programada = setTimeout(() => { programada = null; ultima = reloj(); escribir(); }, Math.max(0, tiempos.escritura - (reloj() - ultima)));
  });
  // Antes de escribir el final: nada de progreso detrás.
  const cerrar = async () => { cerrado = true; clearTimeout(programada); await cadena; };
  let resultado, entregar = false;
  try {
    const { clave: k, valor } = await deps.ejecutar(t, { signal: ctrl.signal, alEvento });
    const fuera = t.pruebas && t.pruebas.activa ? { [k]: valor, uso: deps.usoDe(registro, inicio) } : { [k]: valor };
    await cerrar();
    entregar = await escribirFinal(store, id, { modo, act: reloj(), progreso, fin: fuera, error: null });
    resultado = 'ok';
  } catch (e0) {
    const delMovil = cortadoPor === 'cancelada' || cortadoPor === 'abandono';
    // El tope se cuenta como inactividad (504), como en Vercel.
    const e = registro.limite && !delMovil ? new deps.ErrorIA('inactividad', 'tope de la función') : e0;
    if (delMovil || deps.SIN_COSTE.has(deps.categoria(e))) await devolver();
    deps.registrarError(e, 'entrenador');
    await cerrar();
    if (delMovil) registro.resultado = cortadoPor === 'abandono' ? 'abandonada' : 'cancelada';
    else {
      const { cat, status, error } = deps.errorPara(e);
      registro.resultado = cat;
      entregar = await escribirFinal(store, id, { modo, act: reloj(), progreso, fin: null, error: { status, error } });
    }
    resultado = registro.resultado;
  } finally {
    vigilando = false;
    clearTimeout(tope);
    registro.ms = reloj() - inicio;
    console.log(JSON.stringify({ entrenador: registro }));
  }
  await vigilar.catch(() => {});
  // Esperar a que el móvil recoja el final (el tramo lo borra al entregarlo); si ya no está, se borra aquí.
  while (entregar && await leer(store, id, 'estado')) {
    if (await sigueAhi()) break;
    await espera(tiempos.vigilancia);
  }
  await borrarTrabajo(store, id);
  return resultado;
}

// ── Un tramo para el móvil ──
// Escribe en `res` (al estilo Node, ver web.mjs) el SSE o el JSON. `primera`: el tramo que lo ha creado (manda «inicio»).
// `corte`: la señal de cancelarAlCerrar (el móvil se ha ido). `devolverCupo`: para los trabajos que nunca acabarán.
export async function tramo(store, id, res, { enVivo, primera = false, modo, corte, devolverCupo = async () => {}, tiempos = TIEMPOS, reloj = Date.now } = {}) {
  const fin0 = reloj() + tiempos.tramo;
  const enviar = o => { if (!res.writableEnded && !res.destroyed) res.write('data: ' + JSON.stringify(o) + '\n\n'); };
  const creado = creadoDe(id);
  const apuntarVisto = () => store.setJSON(clave(id, 'visto'), { visto: reloj() }).catch(() => {});
  await apuntarVisto();
  const alIrse = () => { marcarCancelado(store, id, reloj); };
  if (corte) corte.addEventListener('abort', alIrse, { once: true });
  if (enVivo) {
    res.status(200);
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();
    if (primera) enviar({ t: 'inicio', modo, trabajo: id }); // con el id, el móvil puede cancelar aunque la conexión no avise
  }
  let ultimoLatido = reloj(), ultimoProgreso = '';
  // Lo último: se borra lo que haga falta ANTES de cerrar la respuesta (tras cerrarla, la función puede congelarse).
  const acabar = async (status, cuerpo, ev, { borrar = false } = {}) => {
    if (corte) corte.removeEventListener('abort', alIrse);
    if (enVivo) enviar(ev);
    if (borrar) await borrarTrabajo(store, id);
    if (enVivo) res.end(); else res.status(status).json(cuerpo);
  };
  // Un trabajo que ya no va a acabar: que el fondo (si arranca tarde) no llame a Claude, cupo devuelto y nada en Blobs.
  const abandonar = async () => { await marcarCancelado(store, id, reloj); await devolverUnaVez(store, id, devolverCupo, { reloj }); };
  try {
    for (;;) {
      if (corte && corte.aborted) return 'cancelada';
      const estado = await leer(store, id, 'estado');
      if (estado && estado.progreso && enVivo) {
        const p = JSON.stringify(estado.progreso);
        if (p !== ultimoProgreso) { ultimoProgreso = p; enviar(estado.progreso); }
      }
      if (estado && estado.fin) {
        await acabar(200, estado.fin, { t: 'fin', ...estado.fin }, { borrar: true });
        return 'fin';
      }
      if (estado && estado.error) {
        const { status, error } = estado.error;
        await acabar(status, { error }, { t: 'error', status, error }, { borrar: true });
        return 'error';
      }
      if (!estado) {
        // Cancelado (o abandonado) y ya borrado por el fondo.
        if (await leer(store, id, 'cancelado')) {
          await acabar(502, { error: NO_RESPONDE }, { t: 'error', status: 502, error: NO_RESPONDE }, { borrar: true });
          return 'cancelada';
        }
        // El fondo no ha empezado: Netlify no lo arrancó (o se cayó antes de reclamarlo).
        if (reloj() - creado > tiempos.arranque) {
          await abandonar();
          await acabar(502, { error: NO_RESPONDE }, { t: 'error', status: 502, error: NO_RESPONDE }, { borrar: true });
          return 'sinFondo';
        }
      }
      // Pasado el tope del fondo (285 s) y un margen, ya no va a llegar nada.
      if (reloj() - creado > tiempos.maximo) {
        const error = 'la IA ha dejado de responder';
        await abandonar();
        await acabar(504, { error }, { t: 'error', status: 504, error }, { borrar: true });
        return 'caducado';
      }
      if (reloj() >= fin0) {
        await apuntarVisto();
        await acabar(202, { trabajo: id, sigue: true }, { t: 'sigue', trabajo: id });
        return 'sigue';
      }
      if (enVivo && reloj() - ultimoLatido >= tiempos.latido) { ultimoLatido = reloj(); enviar({ t: 'latido' }); await apuntarVisto(); }
      else if (!enVivo && reloj() - ultimoLatido >= tiempos.latido) { ultimoLatido = reloj(); await apuntarVisto(); }
      await espera(tiempos.sondeo);
    }
  } finally {
    if (corte) corte.removeEventListener('abort', alIrse);
  }
}
