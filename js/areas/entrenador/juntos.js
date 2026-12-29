// Área ENTRENADOR · entrenar juntos en el móvil (decisión 30 del 09-12-2026, docs/criterio.md § 24).
// Emparejar con un código, dejar la disponibilidad propia (cifrada) en /api/juntos, leer la de la pareja, calcular
// la semana común con la función pura de js/reglas/juntos.js y ajustar el plan a ella.
//
// Lo que vive en este móvil (localStorage «pipos4-juntos», fuera de pipos4 y de las copias, como «pipos4-nube»):
// { v: 1, codigo, k (clave derivada del código), id (aleatorio de este móvil), desde, vistoPareja, escrito (huella de
//   lo último que se subió), sinSesion (esa huella, si se subió sin la sesión juntos por el tope), pedida { semana, dias, lugares, minutos }, ultima { semana, comun, fecha, esq (la parte
//   propia de la sesión juntos, C-JUNTOS-11: esqueleto.js) }, intentoEsq { semana, h { diaSemana: huella } } (los
//   esqueletos ya puestos al rehacer un día), error, salio, viejo,
//   borrar { k, id } (un «dejarlo» que aún no llegó al servidor), tPareja (la marca de tiempo del último documento
//   leído de la pareja), debeSesion (su sesión juntos aún no es la de la semana común de ahora) }
// El código es el secreto de la pareja: de él salen la ruta del servidor (SHA-256), la huella de cada móvil y la
// clave AES-GCM con la que se cifra lo compartido (C-JUNTOS-2). El servidor nunca ve el código ni los datos.
// Solo en la versión completa: la libre no llama a nada (C-JUNTOS-9).
import { estado, cambiar, escuchar, hoyISO } from '../../nucleo/estado.js';
import { llamar, enLinea, ErrorApi, hayCodigo } from '../../nucleo/api.js';
import { semanaISO, diaSemana } from '../../nucleo/modelo.js';
import { esLibre } from '../../modo.js';
import { semanaComun, normalizarDisponibilidad, huella, fijosDe } from '../../reglas/juntos.js';
import { lugaresPosibles, conPareja } from '../../reglas/ayudante.js';
import { LUGARES, DIAS } from '../../datos/constantes.js';
import { planDeLaSemana, estadoDias, diasPorDefecto, diasPiscina, planReglas, fijosValidos, diasPrevios, resumenDias } from './plan.js';
import { lista, minus, conLineaJuntos } from './dia.js';
import { candidatosSesion, comprimir, esqueletoComun, miEsqueleto, normalizarMio, normalizarAnexoSesion } from './esqueleto.js';

export const CLAVE_JUNTOS = `pipos4-juntos`; // (entre comillas invertidas: no es un id de ejercicio)
// 31 símbolos sin los que se confunden (0/O, 1/I/L): 12 símbolos ≈ 59 bits, imposible de adivinar a mano y
// con el freno del servidor. Se enseña como XXXX-XXXX-XXXX.
export const ALFABETO = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const LARGO_CODIGO = 12;

// ── Estado local ──
export function leerJuntos() {
  try { const x = JSON.parse(globalThis.localStorage.getItem(CLAVE_JUNTOS) || 'null'); return x && typeof x === 'object' && x.v === 1 ? x : { v: 1 }; } catch { return { v: 1 }; }
}
function guardarJuntos(x) {
  try { globalThis.localStorage.setItem(CLAVE_JUNTOS, JSON.stringify({ ...x, v: 1 })); } catch { /* sin espacio: se queda como estaba */ }
  oyentes.forEach(f => { try { f(x); } catch { /* nada */ } });
}
const oyentes = new Set();
export function escucharJuntos(f) { oyentes.add(f); return () => oyentes.delete(f); }
const tocar = f => { const x = leerJuntos(); f(x); guardarJuntos(x); return x; };
export const emparejado = () => { if (esLibre()) return false; const J = leerJuntos(); return !!(codigoValido(J.codigo) && J.k && J.id); };

// ── Código ──
export function codigoNuevo() {
  const b = new Uint8Array(LARGO_CODIGO * 2);
  globalThis.crypto.getRandomValues(b);
  let out = '';
  for (const n of b) { if (n < 248) out += ALFABETO[n % 31]; if (out.length === LARGO_CODIGO) break; } // sin sesgo
  return out.length === LARGO_CODIGO ? out : codigoNuevo();
}
// Lo que escribe o pega la persona (con guiones, espacios, minúsculas o el enlace entero) → el código o ''.
// También el mensaje entero que llega al compartir («Código para entrenar juntos: XXXX-XXXX-XXXX», con o sin el
// enlace): se busca el código en él, en grupos de 4 o seguido, y nunca dentro de una palabra del texto.
export function leerCodigo(txt) {
  const t = String(txt || '');
  const m = /#juntos\/([A-Za-z0-9-]+)/.exec(t);
  if (m) { const c = m[1].toUpperCase().replace(/-/g, ''); return codigoValido(c) ? c : ''; }
  const solo = t.toUpperCase().replace(/[\s-]/g, '');
  if (codigoValido(solo)) return solo;
  // En mayúsculas (como lo escribe la app) y con el mismo separador entre los tres grupos: así «para entrenar» no
  // pasa por un código.
  const g = /(?:^|[^A-Za-z0-9])([A-Z0-9]{4})([ -]?)([A-Z0-9]{4})\2([A-Z0-9]{4})(?![A-Za-z0-9])/g;
  let r, hallado = '';
  while ((r = g.exec(t))) { const c = r[1] + r[3] + r[4]; if (codigoValido(c)) hallado = c; }
  return hallado;
}
const codigoValido = c => typeof c === 'string' && c.length === LARGO_CODIGO && [...c].every(x => ALFABETO.includes(x));
export const codigoBonito = c => (c || '').replace(/(.{4})(?=.)/g, '$1-');
export const enlaceDe = c => `${location.origin}${location.pathname}#juntos/${c}`;

// ── Cifrado (WebCrypto) ──
// Del código sale, UNA vez al emparejar, una clave k con PBKDF2 (600 000 iteraciones): así la huella de la pareja
// que ve el servidor no permite probar códigos a toda velocidad. De k salen la ruta de la pareja, la huella de
// este móvil (con un identificador aleatorio suyo, no con el nombre) y la clave AES-GCM. Cada documento va atado
// con AAD a su pareja y a su móvil: no se puede copiar el de uno en el hueco del otro.
export const ITERACIONES = 600000;
const txt = s => new TextEncoder().encode(s);
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const sha = async s => hex(await globalThis.crypto.subtle.digest('SHA-256', txt(s)));
const b64u = u => { let s = ''; u.forEach(b => { s += String.fromCharCode(b); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const deB64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
export async function derivar(codigo) {
  const base = await globalThis.crypto.subtle.importKey('raw', txt(codigo), 'PBKDF2', false, ['deriveBits']);
  return b64u(new Uint8Array(await globalThis.crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: txt(`pipos-juntos-v1`), iterations: ITERACIONES }, base, 256)));
}
export const idNuevo = () => hex(globalThis.crypto.getRandomValues(new Uint8Array(16)));
// { k, id } (lo que se guarda al emparejar) → { pareja, quien, clave }.
export async function credenciales({ k, id }) {
  const base = await globalThis.crypto.subtle.importKey('raw', deB64u(k), 'HKDF', false, ['deriveKey']);
  const clave = await globalThis.crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: txt(`pipos-juntos`), info: txt('clave') }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  return { pareja: await sha('pipos-juntos-id|' + k), quien: (await sha(`pipos-juntos-quien|${k}|${id}`)).slice(0, 32), clave };
}
export const aadDe = (pareja, quien) => `${pareja}|${quien}`;
export async function cifrar(clave, obj, aad) {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: txt(aad) }, clave, txt(JSON.stringify(obj))));
  const u = new Uint8Array(12 + ct.length); u.set(iv); u.set(ct, 12);
  return b64u(u);
}
export async function descifrar(clave, d, aad) {
  const u = deB64u(d);
  const pt = await globalThis.crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12), additionalData: txt(aad) }, clave, u.slice(12));
  return JSON.parse(new TextDecoder().decode(pt));
}

// ── Mi disponibilidad de la semana (lo único que se comparte, C-JUNTOS-2) ──
// Días: los que pidió al montar la semana (pedida), si no los del plan de esta semana, si no los de siempre; sin
// los de «Hoy no puedo». Lugares: los suyos, sin la piscina si la tiene vetada (C-AYUDA-6 sin decir por qué).
// Fijos: los días ya entrenados con su lugar y la sesión de hoy si ya está preparada o empezada (C-JUNTOS-6).
// La sesión de hoy sin terminar (ni un ejercicio suelto): esa manda sobre el plan de hoy.
export const sesionHoyAbierta = S => Object.values(S.sesiones || {}).find(s => s && s.fecha === hoyISO() && s.estado !== 'hecha' && !(s.origen && s.origen.tipo === 'suelto')) || null;
export function miDisponibilidad(S, J = leerJuntos(), semana = semanaISO()) {
  const p = planDeLaSemana(S);
  const est = estadoDias(S);
  const pedida = J.pedida && J.pedida.semana === semana ? J.pedida : null;
  const lugares = lugaresPosibles(S, pedida && pedida.lugares && pedida.lugares.length ? pedida.lugares : S.perfil.lugares);
  const fijos = {};
  est.filter(d => d.estado === 'hecho').forEach(d => {
    const s = d.sesion && S.sesiones[d.sesion];
    fijos[d.diaSemana] = (s && LUGARES[s.lugar] && s.lugar) || d.lugar;
  });
  const abierta = sesionHoyAbierta(S);
  if (abierta && LUGARES[abierta.lugar] && !fijos[diaSemana()]) fijos[diaSemana()] = abierta.lugar;
  const noPuedo = new Set(est.filter(d => d.estado === 'noPuedo').map(d => d.diaSemana));
  let dias = pedida ? pedida.dias.slice() : p ? p.dias.map(d => d.diaSemana) : diasPorDefecto(S);
  dias = [...new Set([...dias.filter(d => !noPuedo.has(d)), ...Object.keys(fijos).map(Number)])].sort((a, b) => a - b);
  const porDia = {};
  dias.forEach(d => { porDia[d] = fijos[d] ? [fijos[d]] : lugares.slice(); });
  const baseDias = diasPorDefecto(S);
  return normalizarDisponibilidad({
    v: 1, semana, dias, lugares: porDia, fijos,
    piscina: lugares.includes('piscina') ? diasPiscina(S, dias.length, lugares) : 0,
    base: { dias: baseDias, lugares, piscina: lugares.includes('piscina') ? diasPiscina(S, baseDias.length, lugares) : 0 },
  });
}

// ── Anexos: lo que otras áreas añaden al mismo documento cifrado ──
// Comida (el menú para los dos, docs/nutricion.md C-NUT-JUNTOS) publica sus candidatas de comida y cena con su clave
// y lee las de la pareja. publicar(S, semana) → valor (o undefined: nada); recibir(valor | null) tras cada lectura.
// La disponibilidad no cambia: una versión anterior de la app ignora las claves que no conoce. pendiente(S) (opcional)
// → true si lo de esa área aún no cuadra con la pareja: el seguimiento (más abajo) sigue mientras tanto.
const anexos = new Map();
export function anexoJuntos(clave, a) { if (clave && !['v', 'semana', 'quien', 'sesion'].includes(clave)) anexos.set(clave, a); }
// El tope del texto cifrado en el servidor (LIMITE_DOC de api/juntos.js, que la app no importa; una prueba vigila que
// sean el mismo) y lo que ocupa cifrado un documento: AES-GCM con 12 bytes de iv y 16 de etiqueta, en base64url.
export const LIMITE_DOC = 4096;
export const largoCifrado = obj => Math.ceil((new TextEncoder().encode(JSON.stringify(obj)).length + 28) * 4 / 3);
// De más a menos: cuántos ejercicios por hueco y si van todos los músculos del lugar o solo los de sus tipos de día.
const TALLAS = [{ n: 6, todos: true }, { n: 5, todos: true }, { n: 4, todos: true }, { n: 3, todos: true }, { n: 3, todos: false }, { n: 2, todos: false }];
export function miDocumento(S, J, semana, quien) {
  const doc = { ...miDisponibilidad(S, J, semana), quien };
  for (const [k, a] of anexos) { try { const v = a.publicar(S, semana); if (v !== undefined && !(k in doc)) doc[k] = v; } catch { /* sin él */ } }
  // La sesión juntos (C-JUNTOS-11, propuesta): con la semana común ya sabida, lo que le toca y lo que le vale esos
  // días (esqueleto.js). Va con su clave: una versión anterior la ignora y se queda en día y sitio. Lo demás (la
  // disponibilidad y el menú) va antes: la sesión ocupa lo que quede hasta el tope, con menos ejercicios por hueco
  // si hace falta, y si ni así cabe, no va (el resto sigue funcionando).
  try {
    const pedida = J.pedida && J.pedida.semana === semana ? J.pedida : null;
    const c = candidatosSesion(S, { semana, comun: comunActual(J, semana), dias: doc.dias, lugares: doc.base.lugares, minutos: pedida && pedida.minutos });
    if (c) {
      // Los días en que ya probó el esqueleto y sus límites no lo dejaron (la línea no la diría solo uno): intentoEsq de
      // esta semana y el día del plan, que sigue por hacer, sin su huella.
      const p = planDeLaSemana(S), est = estadoDias(S);
      const intento = J.intentoEsq && J.intentoEsq.semana === semana ? J.intentoEsq.h || {} : {};
      c.n = Object.keys(intento).map(Number).filter(d => { const x = p && p.dias.find(y => y.diaSemana === d); const e = est.find(y => y.diaSemana === d); return x && x.juntos && !x.juntosH && !(e && e.estado === 'hecho') && c.d[d]; });
      for (const t of TALLAS) {
        const ses = comprimir(c, t);
        if (largoCifrado({ ...doc, sesion: ses }) <= LIMITE_DOC) { doc.sesion = ses; break; }
      }
    }
  } catch { /* sin ella: día y sitio */ }
  return doc;
}
const darAnexos = crudo => anexos.forEach((a, k) => { try { a.recibir(crudo && typeof crudo === 'object' ? crudo[k] : null); } catch { /* nada */ } });

// ── Sincronizar (C-JUNTOS-9) ──
// Escribe la propia si ha cambiado, lee la de la pareja, calcula la semana común, la guarda y ajusta el plan.
// Nunca lanza: un fallo deja la última semana común sabida y un aviso discreto.
export const VIEJO_MS = 21 * 864e5; // la pareja sin abrir la app en 3 semanas: como si no hubiera pareja
let enCurso = null, vuelta = null, siguiente = null, ajustarPend = false, releida = false;
// El emparejamiento de ahora: cambia al emparejar y al dejarlo. Una sincronización que empezó con otro no toca nada
// al volver de cada llamada (ni lo guardado, ni el plan, ni el servidor): si no, tras «dejarlo» o con un código nuevo
// volvería a escribir el documento borrado o a poner las marcas del emparejamiento de antes.
let generacion = 0;
class Cancelada extends Error {}
const enNavegador = () => typeof window !== 'undefined' && typeof document !== 'undefined';
// Una vuelta más al acabar la de en marcha (una sola para todas las que lleguen mientras), con `ajustar` si alguna de
// ellas lo quería.
function encolar(ajustar) {
  ajustarPend = ajustarPend || ajustar;
  if (!siguiente) siguiente = enCurso.catch(() => null).then(() => { siguiente = null; const a = ajustarPend; ajustarPend = false; return sincronizar({ ajustar: a }); });
  return siguiente;
}
// La sincronización en marcha (o la encolada), o null: para las pruebas y para no pedir otra encima.
export const sincronizando = () => siguiente || enCurso;
export function sincronizar(op = {}) {
  if (!emparejado()) { reintentarBorrado(); return Promise.resolve(null); }
  apuntarId(leerJuntos().id); // emparejados antes de que el identificador fuera en pipos4
  const ajustar = op.ajustar !== false;
  if (enCurso) {
    // Pedida con otra en marcha. Si esa aún no ha leído el documento de la pareja, lo leerá después de esta petición:
    // vale su resultado (y ajusta el plan si esta lo pide). Si ya lo leyó, pudo ser antes de lo que motiva esta
    // petición: otra vuelta al acabar. (Antes se devolvía siempre la de en marcha y lo nuevo de la pareja esperaba a
    // la relectura de los 30 s.) Lo propio que cambie mientras lo recoge `otraVez`.
    // La de en marcha es de otro emparejamiento (se acaba de dejar o de emparejar): esta va detrás, nunca se une.
    if (!vuelta.leida && vuelta.gen === generacion) { vuelta.ajustar = vuelta.ajustar || ajustar; return enCurso; }
    return encolar(ajustar);
  }
  vuelta = { ajustar, leida: false, gen: generacion };
  enCurso = hacerSincronizar(vuelta).finally(() => { enCurso = null; });
  return enCurso.then(r => {
    try { trasSincronizar(r); } catch { /* el seguimiento nunca rompe la sincronización */ }
    // Cambios a la vez: si lo propio cambió durante la llamada, otra vuelta (la ya encolada, si la hay); si la pareja
    // acaba de escribir, una relectura a los 30 s por si estaba a mitad de montar su semana.
    if (r && r.otraVez) { if (siguiente) ajustarPend = true; else setTimeout(() => sincronizar(), 0); }
    else if (r && r.reciente && !releida && enNavegador()) { releida = true; setTimeout(() => { releida = false; sincronizar(); }, 30000); }
    return r;
  });
}
class Ilegible extends Error {}
class Version extends Error {}
const MOTIVO = e => {
  if (e instanceof Version) return 'tu pareja tiene una versión más nueva de la app: actualiza la app';
  if (e instanceof Ilegible) return 'no puedo leer sus datos (¿el mismo código en los dos?)';
  if (!(e instanceof ErrorApi)) return 'algo ha fallado';
  if (e.sinRed) return 'no hay conexión';
  return { 409: 'ese código ya lo usan dos móviles: crea un código nuevo y ponlo en los dos', 503: 'la nube aún no está activada', 401: hayCodigo() ? 'el código de acceso no es correcto (Perfil › Ajustes)' : 'falta el código de acceso (Perfil › Ajustes)', 429: 'demasiadas comprobaciones, prueba en un rato' }[e.status] || 'el servidor no responde';
};
// Sube el documento propio. Red de seguridad del tope del servidor (LIMITE_DOC): si aun así no cabe, va sin la sesión
// juntos (esos días quedan en día y sitio) antes que dejar sin sincronizar lo demás.
async function subir(mia, h, { pareja, quien, clave }, sigue = () => {}) {
  let d = await cifrar(clave, mia, aadDe(pareja, quien));
  const sin = d.length > LIMITE_DOC && !!mia.sesion;
  if (sin) { delete mia.sesion; d = await cifrar(clave, mia, aadDe(pareja, quien)); }
  sigue();
  apuntarLlamada();
  await llamar('juntos', { accion: 'escribir', pareja, quien, d }, { espera: 15000 });
  sigue();
  tocar(x => { x.escrito = h; if (sin) x.sinSesion = h; else delete x.sinSesion; });
}
// Llamadas al servidor hechas por las sincronizaciones (para los topes del seguimiento) y cuándo (las de los últimos
// 10 minutos, para el tope por ventana).
let llamadas = 0;
let marcas = [];
const VENTANA_LLAMADAS = 10 * 60e3;
function apuntarLlamada() { llamadas++; const t = Date.now(); marcas = [...marcas.filter(x => t - x < VENTANA_LLAMADAS), t]; }
export const llamadasRecientes = () => { const t = Date.now(); return marcas.filter(x => t - x < VENTANA_LLAMADAS).length; };
async function hacerSincronizar(v = { ajustar: true, leida: false, gen: generacion }) {
  const gen = v.gen;
  // Tras cada llamada: si el emparejamiento ya no es el de esta vuelta, se sale sin tocar nada.
  const sigue = () => { if (gen !== generacion || !emparejado()) throw new Cancelada(); };
  const J = leerJuntos(), S = estado();
  const semana = semanaISO();
  const antes = llamadas;
  // Lo que había antes de esta vuelta: para saber si trae novedad (el seguimiento cuenta las vueltas sin ella).
  const previa = J.ultima && J.ultima.semana === semana ? J.ultima : null;
  const hPrevia = huella([previa ? previa.comun : null, (previa && previa.esq) || {}]);
  try {
    if (!enLinea()) throw new ErrorApi('sin conexión', { sinRed: true });
    // Un «dejarlo» pendiente (de este código o de otro) va antes de escribir.
    sigue();
    if (J.borrar) { await reintentarBorrado(); sigue(); }
    const { pareja, quien, clave } = await credenciales(J);
    sigue();
    const mia = miDocumento(S, J, semana, quien);
    const hMia = huella(mia);
    const mia0 = { ...mia };
    let subio = J.escrito !== hMia;
    if (subio) await subir(mia, hMia, { pareja, quien, clave }, sigue);
    else if (J.sinSesion === hMia) delete mia.sesion; // lo subido iba sin ella: el esqueleto tampoco la usa
    v.leida = true; // desde aquí, lo que la pareja escriba puede no verse en esta vuelta
    apuntarLlamada();
    const r = await llamar('juntos', { accion: 'leer', pareja, quien }, { espera: 15000 });
    sigue();
    const docs = ((r && r.docs) || []).filter(Boolean);
    // El mío no está (el servidor liberó el hueco tras no usarlo en dos semanas): la próxima vez se vuelve a escribir.
    if (!docs.some(d => d.q === quien)) tocar(x => { delete x.escrito; });
    const otros = docs.filter(d => d.q !== quien);
    // Un documento que el servidor ve pero no puede leer no es «se ha ido»: es un fallo (se reintenta).
    if (otros.some(d => d.roto || typeof d.d !== 'string')) throw new ErrorApi('servidor', { status: 502 });
    const doc = otros.sort((a, b) => (+b.t || 0) - (+a.t || 0))[0];
    const viejo = !!doc && Date.now() - (+doc.t || 0) > VIEJO_MS;
    if (!doc || viejo) {
      const salio = !viejo && !!leerJuntos().vistoPareja;
      tocar(x => { x.ultima = { semana, comun: null, fecha: new Date().toISOString() }; x.error = ''; x.salio = salio; x.viejo = viejo; delete x.debeSesion; });
      if (v.ajustar) ajustarPlanJuntos(null);
      darAnexos(null);
      const novedad = subio || hPrevia !== huella([null, {}]);
      return { estado: viejo ? 'viejo' : salio ? 'salio' : 'esperando', novedad, llamadas: llamadas - antes };
    }
    let crudo;
    try { crudo = await descifrar(clave, doc.d, aadDe(pareja, doc.q)); } catch { throw new Ilegible(); }
    sigue();
    if (crudo && +crudo.v > 1) throw new Version();
    const suya = normalizarDisponibilidad(crudo);
    // Que sea de verdad el otro móvil: su huella dentro del cifrado es la de su hueco, y no es la mía.
    if (!suya || suya.quien !== doc.q || doc.q === quien) throw new Ilegible();
    const comun = semanaComun(mia, suya, semana);
    // La parte propia de la sesión juntos (C-JUNTOS-11): del esqueleto común con lo que publican los dos. Sin lo de
    // la pareja (versión anterior), nada: día y sitio, como antes.
    let esq = {};
    try { esq = miEsqueleto(esqueletoComun({ quien, sesion: mia.sesion }, { quien: doc.q, sesion: crudo.sesion }, comun), quien); } catch { esq = {}; }
    // El móvil de la pareja ha cambiado (otro identificador en su hueco) después de haberlo visto: se avisa una
    // vez por cambio, hasta que se cierra (C-JUNTOS-9).
    // ¿Novedad? Un documento nuevo de la pareja (otra marca de tiempo) o una semana común o un esqueleto distintos.
    const tDoc = +doc.t || 0;
    const nuevoSuyo = tDoc !== (+J.tPareja || 0) || doc.q !== J.qPareja;
    const cambioComun = huella([comun, esq]) !== hPrevia;
    // ¿Le falta a la pareja publicar su sesión juntos para esta semana común? (la publica en cuanto la sabe: su
    // documento aún es de antes). Solo si este móvil publica la suya: sin ella tampoco hay esqueleto.
    const debeSesion = sesionPendiente(comun, semana, mia.sesion, crudo.sesion);
    tocar(x => { if (x.vistoPareja && x.qPareja && x.qPareja !== doc.q) x.cambioPareja = doc.q; x.qPareja = doc.q; x.tPareja = tDoc; if (debeSesion) x.debeSesion = true; else delete x.debeSesion; });
    tocar(x => { x.vistoPareja = true; x.salio = false; x.viejo = false; x.error = ''; x.ultima = { semana, comun, fecha: new Date().toISOString(), ...(Object.keys(esq).length ? { esq } : {}) }; });
    sigue(); // (sin llamadas desde la última comprobación: el plan solo se ajusta con el emparejamiento de esta vuelta)
    const cambio = v.ajustar ? ajustarPlanJuntos(comun) : '';
    darAnexos(crudo);
    // Con la semana común nueva (o el plan ya ajustado) cambia lo que se publica de la sesión juntos (C-JUNTOS-11):
    // si es lo único que cambia, se sube ya, en esta misma vuelta, sin otra lectura (antes, cada cambio de la semana
    // común traía una vuelta entera de más). Lo propio que cambie durante la llamada sigue yendo en otra vuelta.
    const ahora = miDocumento(estado(), leerJuntos(), semana, quien);
    let hAhora = huella(ahora);
    const sinSes = x => { const { sesion: _s, ...r } = x; return huella(r); };
    if (hAhora !== hMia && sinSes(ahora) === sinSes(mia0)) { await subir(ahora, hAhora, { pareja, quien, clave }, sigue); hAhora = hMia; subio = true; }
    const otraVez = hAhora !== hMia && !cambio;
    const novedad = subio || nuevoSuyo || cambioComun || !!cambio;
    return { estado: 'ok', comun, cambio, otraVez, reciente: Date.now() - (+doc.t || 0) < 60000, novedad, cambioComun, llamadas: llamadas - antes };
  } catch (e) {
    // De un emparejamiento que ya no es el de ahora: nada que guardar ni que decir.
    if (e instanceof Cancelada || gen !== generacion) return null;
    const motivo = MOTIVO(e);
    tocar(x => { x.error = motivo; x.errorT = Date.now(); });
    return { estado: 'error', motivo, llamadas: llamadas - antes };
  }
}

// La sesión juntos que publica la pareja no es aún la de esta semana común (C-JUNTOS-11): sin ella, de otra semana o
// sin alguno de los días comunes. Solo cuenta si hay días comunes y este móvil publica la suya.
function sesionPendiente(comun, semana, mia, suya) {
  if (!comun || !Array.isArray(comun.dias) || !comun.dias.length || !mia) return false;
  const s = normalizarAnexoSesion(suya);
  if (!s || s.semana !== semana) return true;
  return comun.dias.some(d => !s.d[d.diaSemana]);
}

// La semana común que vale ahora (la última sabida, si es de esta semana).
export function comunActual(J = leerJuntos(), semana = semanaISO()) {
  return J.ultima && J.ultima.semana === semana && J.ultima.comun ? J.ultima.comun : null;
}
// Los días comunes para montar un plan con esos días (C-JUNTOS-4): { diaSemana: lugar }.
export const fijosJuntos = (dias = null) => (emparejado() ? fijosDe(comunActual(), dias) : {});
// La parte propia de la sesión juntos de esta semana (C-JUNTOS-11): { diaSemana: { lugar, tipo, minutos, huecos,
// cardio, h } }, solo de días comunes. Lo guardado se normaliza otra vez (localStorage).
export function esqueletoJuntos(J = leerJuntos(), semana = semanaISO()) {
  if (!emparejado() || !comunActual(J, semana)) return {};
  const esq = normalizarMio(J.ultima.esq);
  const fijos = fijosDe(J.ultima.comun);
  return Object.fromEntries(Object.entries(esq).filter(([d, x]) => fijos[d] === x.lugar));
}

// ¿Hoy cuenta como acompañado para la barra? (C-JUNTOS-8) Solo un día común de verdad: emparejados, sin un fallo
// de sincronización pendiente, en el lugar común y con «Hoy voy con mi pareja» marcado en el check-in.
export function conParejaHoy(dia, ci = {}) {
  if (!dia || !dia.juntos || !emparejado() || leerJuntos().error) return false;
  return (!ci.lugar || ci.lugar === dia.lugar) && ci.conPareja !== false;
}
export const paraDiaJuntos = (S, dia, ci) => (conParejaHoy(dia, ci) ? conPareja(S) : S);
// ¿Merece la pena preguntar «Hoy voy con mi pareja»? Solo si puede cambiar la sesión: un día común con fuerza. No
// basta con mirar si el plan ya trae barra libre: la sesión de hoy (de la IA o de las reglas con el check-in) puede
// ponerla, con la dosis acompañada, aunque el plan no la tuviera.
export const preguntarPareja = (dia, ci = {}) => !!(dia && dia.juntos && emparejado() && !leerJuntos().error && (!ci.lugar || ci.lugar === dia.lugar) && dia.lugar !== 'piscina' && (dia.ejercicios || []).some(x => x.rol === 'principal'));

// ── Ajustar el plan ya hecho a la semana común (C-JUNTOS-6) ──
// Si un día que queda tiene que ir a otro lugar, se rehacen TODOS los días que quedan con las reglas de siempre y
// esos días fijos (como «Hacerla con la app»): así el reparto, la piscina (C-REP-6), C-REP-1, el techo semanal
// (C-VOL-2) y los días de fuerza del principiante (C-REP-2) se cumplen como en un plan nuevo. Sin IA. Lo hecho no se
// toca, ni el día de hoy si su sesión ya está preparada o empezada. La marca «juntos» va solo en los días que quedan
// y que están de verdad en el lugar común. Devuelve el texto del cambio ('' si nada cambia).
export function ajustarPlanJuntos(comun, esq = comun ? esqueletoJuntos() : {}) {
  const S = estado(), p = planDeLaSemana(S);
  if (!p) return '';
  const hoy = diaSemana();
  const est = estadoDias(S);
  const estado_ = Object.fromEntries(est.map(d => [d.diaSemana, d.estado]));
  const abiertos = est.filter(d => d.diaSemana >= hoy && (d.estado === 'pendiente' || d.estado === 'hoy')).map(d => d.diaSemana);
  const rehacibles = abiertos.filter(d => !(d === hoy && sesionHoyAbierta(S)));
  const puede = new Set(lugaresPosibles(S, S.perfil.lugares));
  const fijos = {};
  if (comun) Object.entries(fijosValidos(S, fijosDe(comun, abiertos), abiertos)).forEach(([d, l]) => { if (puede.has(l)) fijos[d] = l; });
  const porDia = Object.fromEntries(p.dias.map(d => [d.diaSemana, d]));
  const mover = rehacibles.filter(d => fijos[d] && porDia[d].lugar !== fijos[d]);
  // Sesión juntos (C-JUNTOS-11): un día común que sigue en su sitio pero cuyo esqueleto ha cambiado (o ya no lo hay)
  // se rehace él solo, con el resto de la semana como previo (reparto, C-REP-1 y techo semanal, C-VOL-2).
  const esqDe = d => (fijos[d] && esq[d] && esq[d].lugar === fijos[d] ? esq[d] : null);
  // Un esqueleto que ya se intentó y no se pudo poner (otro tipo de día por C-REP-2, p. ej.) no se reintenta en cada
  // sincronización: solo cuando cambie.
  const J0 = leerJuntos();
  const intento = J0.intentoEsq && J0.intentoEsq.semana === semanaISO() ? J0.intentoEsq.h || {} : {};
  const reesq = mover.length ? [] : rehacibles.filter(d => fijos[d] && porDia[d].lugar === fijos[d] && ((esqDe(d) || {}).h || '') !== (porDia[d].juntosH || '')
    && !(esqDe(d) && intento[d] === esqDe(d).h));
  let dias = p.dias, nuevo = null;
  if (mover.length || reesq.length) {
    const J = leerJuntos();
    const pedida = J.pedida && J.pedida.semana === semanaISO() ? J.pedida : null;
    const lugares = [...new Set([...lugaresPosibles(S, pedida && pedida.lugares && pedida.lugares.length ? pedida.lugares : S.perfil.lugares), ...Object.values(fijos)])];
    const cuales = mover.length ? rehacibles : reesq;
    // Los minutos de la semana (no los de un día común, que pueden ser los de la pareja).
    const minutos = (pedida && pedida.minutos) || +((p.dias.find(d => !d.juntos) || porDia[cuales[0]]).minutos) || S.perfil.disponibilidad.minutos;
    const fr = Object.fromEntries(Object.entries(fijos).filter(([d]) => cuales.includes(+d)));
    const juntos = Object.fromEntries(cuales.map(d => [d, esqDe(d)]).filter(([, x]) => x));
    // Lo hecho y la sesión de hoy ya abierta cuentan para el reparto, C-REP-1 y el techo semanal (C-JUNTOS-6). Al
    // rehacer solo días de la sesión juntos, también los demás días que quedan del plan.
    const abierta = rehacibles.includes(hoy) ? null : sesionHoyAbierta(S);
    const otros = mover.length ? [] : p.dias.filter(d => !cuales.includes(d.diaSemana) && estado_[d.diaSemana] !== 'hecho' && !(abierta && d.diaSemana === hoy));
    const previos = diasPrevios(S, est, [...(abierta ? [{ diaSemana: hoy, lugar: abierta.lugar, ejercicios: abierta.ejercicios }] : []), ...otros]);
    nuevo = planReglas(S, { dias: cuales, minutos, lugares, fijos: fr, juntos }, { hechas: est.filter(d => d.estado === 'hecho'), previos });
    if (Object.keys(juntos).length) tocar(x => { x.intentoEsq = { semana: semanaISO(), h: { ...(x.intentoEsq && x.intentoEsq.semana === semanaISO() ? x.intentoEsq.h : {}), ...Object.fromEntries(Object.entries(juntos).map(([d, j]) => [d, j.h])) } }; });
    dias = [...p.dias.filter(d => !cuales.includes(d.diaSemana)), ...nuevo.dias].sort((a, b) => a.diaSemana - b.diaSemana);
  }
  dias = dias.map(d => {
    if (estado_[d.diaSemana] === 'hecho') return d;
    const quiere = !!(fijos[d.diaSemana] && abiertos.includes(d.diaSemana) && d.lugar === fijos[d.diaSemana]);
    if (quiere === !!d.juntos) return d;
    if (quiere) return { ...d, juntos: true };
    // Ya no es común: tampoco sesión juntos (ni su línea).
    const { juntos: _j, juntosH: _h, ...resto } = d;
    return d.juntosH ? { ...resto, explicacion: conLineaJuntos(resto.explicacion, false) } : resto;
  });
  const quitados = abiertos.filter(n => porDia[n] && porDia[n].juntos && !dias.some(d => d.diaSemana === n && d.juntos));
  if (JSON.stringify(dias) === JSON.stringify(p.dias)) return '';
  const partes = [];
  if (mover.length) partes.push(`Con tu pareja: ${lista(mover.map(d => `el ${minus(DIAS[d])} en ${minus(LUGARES[fijos[d]])}`))}. Rehago lo que queda de semana con la app para que encaje.`);
  const conEsq = reesq.filter(d => dias.some(x => x.diaSemana === d && x.juntosH));
  if (conEsq.length) partes.push(`${lista(conEsq.map((d, i) => `${i ? 'el' : 'El'} ${minus(DIAS[d])}`))} hacéis la misma sesión con tu pareja: rehago ${conEsq.length > 1 ? 'esos días' : 'ese día'} con la app con los mismos ejercicios y en el mismo orden; tus series y tus kilos.`);
  const sinEsq = reesq.filter(d => porDia[d].juntosH && !dias.some(x => x.diaSemana === d && x.juntosH));
  if (sinEsq.length) partes.push(`${lista(sinEsq.map((d, i) => `${i ? 'el' : 'El'} ${minus(DIAS[d])}`))} seguís juntos en el mismo sitio, pero cada uno con su sesión: rehago ${sinEsq.length > 1 ? 'esos días' : 'ese día'} con la app.`);
  if (quitados.length) partes.push(`${lista(quitados.map((d, i) => `${i ? 'el' : 'El'} ${minus(DIAS[d])}`))} ya no coincide con tu pareja: entrenas por tu cuenta.`);
  const texto = partes.join(' ');
  cambiar(S2 => {
    const pl = S2.plan; if (!pl) return;
    pl.dias = dias;
    // Rehecha por la app: lo dice (no «entrenador IA») y los textos de la semana hablan de los días de ahora.
    if (nuevo) {
      pl.fuente = 'reglas';
      pl.resumen = `${resumenDias(dias)} ${texto} Cada día se ajusta a tu check-in.`;
      pl.criterios = nuevo.criterios;
      delete pl.iaFallo;
    }
    if (texto) pl.cambios = [...(pl.cambios || []), { fecha: new Date().toISOString(), texto }];
  }, 'plan');
  return texto;
}

// ── Emparejar y desemparejar ──
export async function emparejar(codigo) {
  const c = leerCodigo(codigo);
  if (!c || esLibre()) return false;
  const k = await derivar(c);
  const J = leerJuntos();
  // Con un «dejarlo» pendiente, este móvil entra con un identificador nuevo: el borrado (que puede estar en vuelo)
  // es del documento viejo y nunca borra el que se escriba ahora, aunque sea el mismo código. El borrado sigue
  // pendiente y se hace antes de escribir (si no, el hueco viejo ocuparía el sitio de este móvil).
  // El identificador del móvil va en pipos4 (S.ajustes.idJuntos) y viaja con las copias: al restaurar una copia
  // (reinstalar, móvil nuevo) y volver a emparejar, el móvil recupera su hueco del servidor (C-JUNTOS-2).
  const deCopia = idValido((estado().ajustes || {}).idJuntos), local = idValido(J.id);
  const candidato = deCopia || local;
  const id = candidato && !(J.borrar && J.borrar.id === candidato) ? candidato : idNuevo();
  generacion++; // lo que esté en vuelo del emparejamiento de antes ya no toca nada
  guardarJuntos({ v: 1, codigo: c, k, id, desde: new Date().toISOString(), ...(J.borrar ? { borrar: J.borrar } : {}) });
  apuntarId(id);
  segs.delete(id); // un emparejamiento nuevo empieza sin las pausas del seguimiento de antes
  return true;
}
const idValido = v => (typeof v === 'string' && /^[0-9a-f]{32}$/.test(v) ? v : '');
// Guarda en pipos4 el identificador con el que está emparejado este móvil (solo si cambia).
function apuntarId(id) {
  const S = estado();
  if (!idValido(id) || !S.ajustes || S.ajustes.idJuntos === id) return;
  cambiar(S2 => { S2.ajustes.idJuntos = id; }, 'ajustes');
}
// Borra el propio documento del servidor y olvida el código; quita las marcas del plan. Si el borrado no llega
// (sin red), queda pendiente y se reintenta al abrir la app y con red (sin él, la pareja seguiría alineada con
// alguien que ya no está; en todo caso su móvil lo ignora a las 3 semanas, VIEJO_MS).
export async function desemparejar() {
  const J = leerJuntos();
  const pendiente = J.k && J.id ? { k: J.k, id: J.id } : null;
  generacion++; // la sincronización en vuelo ya no guarda, ni ajusta el plan, ni vuelve a escribir
  guardarJuntos({ v: 1, ...(J.id ? { id: J.id } : {}), ...(J.borrar ? { borrar: J.borrar } : {}), ...(pendiente ? { borrar: pendiente } : {}) });
  ajustarPlanJuntos(null);
  pararSeguimiento();
  // El borrado va siempre detrás de la última escritura: si hay una sincronización en vuelo (su escritura puede estar
  // llegando al servidor), se espera a que acabe y a un borrado ya en marcha. La pantalla no espera: con una en vuelo,
  // esto vuelve ya y el borrado sigue solo.
  const enVuelo = sincronizando();
  if (!enVuelo) { await reintentarBorrado(); return; }
  enVuelo.catch(() => null).then(() => borrando).catch(() => null).then(() => reintentarBorrado());
}
// Uno a la vez; solo quita de pendientes el borrado que ha hecho (no otro que se haya apuntado mientras).
let borrando = null;
export function reintentarBorrado() {
  if (!borrando) borrando = hacerBorrado().finally(() => { borrando = null; });
  return borrando;
}
async function hacerBorrado() {
  const b = leerJuntos().borrar;
  if (!b || esLibre()) return false;
  try {
    const { pareja, quien } = await credenciales(b);
    await llamar('juntos', { accion: 'borrar', pareja, quien }, { espera: 10000 });
    tocar(x => { if (x.borrar && x.borrar.k === b.k && x.borrar.id === b.id) delete x.borrar; });
    return true;
  } catch { return false; }
}
// Al montar la semana: lo que pide (para compartirlo antes de crear el plan).
export function apuntarPedida(dias, lugares, minutos) {
  if (!emparejado()) return;
  tocar(x => { x.pedida = { semana: semanaISO(), dias: dias.slice(), lugares: (lugares || []).slice(), ...(+minutos > 0 ? { minutos: +minutos } : {}) }; });
}

// ── Avisos para la tarjeta de la semana (una línea, nunca bloquea) ──
const mayus = t => t.charAt(0).toUpperCase() + t.slice(1);
// «El móvil de tu pareja ha cambiado»: aparte de avisoJuntos porque se cierra (y no vuelve por el mismo cambio).
export const AVISO_CAMBIO = 'El móvil de tu pareja ha cambiado; si no ha sido ella o él, crea un código nuevo.';
export const avisoCambioPareja = () => (emparejado() && leerJuntos().cambioPareja ? AVISO_CAMBIO : '');
export function cerrarCambioPareja() { tocar(x => { delete x.cambioPareja; }); }
export function avisoJuntos() {
  if (!emparejado()) return '';
  const J = leerJuntos(), c = comunActual(J);
  if (J.error) return `No he podido hablar con el móvil de tu pareja: ${J.error}. Sigues con tu plan${c ? ' y la última semana común que sé' : ''}.`;
  if (J.viejo) return 'Tu pareja no abre la app desde hace más de tres semanas: entrenas por tu cuenta.';
  if (J.salio) return 'Tu pareja ha dejado de entrenar juntos: entrenas por tu cuenta.';
  if (!J.vistoPareja) return 'Entrenar juntos: esperando a que tu pareja abra la app con el mismo código.';
  if (c && c.avisos && c.avisos.some(a => a.motivo === 'sinLugar')) return `${mayus(lista(c.avisos.filter(a => a.motivo === 'sinLugar').map(a => minus(DIAS[a.diaSemana]))))}: no hay un sitio que os valga a los dos, así que cada uno va donde le toca.`;
  if (c && c.supuesta) return 'Tu pareja aún no ha preparado esta semana: cuento con sus días de siempre hasta que lo haga.';
  return '';
}

// ── Cuándo se sincroniza (C-JUNTOS-9) ──
// Al abrir la app, al volver a ella (como mucho cada 10 minutos), con red de nuevo y cuando cambia lo que se
// comparte (días, lugares, un día entrenado): esto último solo si su huella cambia, así que ajustar el plan no
// vuelve a disparar nada. Antes de montar la semana, montarPlan espera como mucho ESPERA_PLAN.
export const ESPERA_PLAN = 6000;
export function sincronizarAntesDePlan() {
  return Promise.race([sincronizar({ ajustar: false }), new Promise(r => setTimeout(() => r(null), ESPERA_PLAN))]);
}
// Al arrancar sin emparejamiento (copia restaurada, datos del navegador borrados), fuera las marcas que queden: si
// no, seguirían contando para la barra (C-JUNTOS-8).
export function limpiarHuerfanas() {
  if (emparejado()) return false;
  const p = planDeLaSemana(estado());
  if (!p || !p.dias.some(d => d.juntos)) return false;
  ajustarPlanJuntos(null);
  return true;
}
// ── Seguimiento: cuadrar con la pareja en segundos (C-JUNTOS-9, ampliación; propuesta pendiente de revisión) ──
// Cuadrar el menú común o la sesión juntos pide varias vueltas entre los dos móviles (uno publica, el otro lo lee,
// calcula y publica lo que sirve, y el primero lo ve). Sin esto, cada vuelta esperaba a abrir o volver a la app (como
// mucho cada 10 minutos). Mientras la app está a la vista y algo está pendiente de cuadrar (pendienteJuntos), se
// sincroniza sola a los 5, 10, 20 y 30 s y luego cada 30 s, como mucho 5 minutos y MAX_LLAMADAS_SEGUIMIENTO llamadas
// al servidor. Se para en cuanto todo cuadra (dos vueltas seguidas sin novedad ni nada pendiente), al ocultar la app
// (sigue al volver, dentro de los 5 minutos), sin red, con un fallo del servidor, al dejarlo y en la versión libre
// (emparejado() es false: nunca llama). Una sola sincronización en vuelo: cada paso se programa al acabar la anterior
// y pasa por la cola de sincronizar. Tras agotar los 5 minutos, no vuelve a empezar solo mientras ni el documento de la
// pareja ni el propio cambien. Y nunca da un paso si este móvil lleva ya MAX_LLAMADAS_VENTANA llamadas en los últimos
// 10 minutos (contando todas las sincronizaciones): con los dos móviles, por debajo del freno del servidor (60 cada 10
// minutos por pareja, api/juntos.js).
export const PASOS_SEGUIMIENTO = [5000, 10000, 20000, 30000]; // el último se repite
export const TOPE_SEGUIMIENTO = 5 * 60e3;
export const MAX_LLAMADAS_SEGUIMIENTO = 24;
export const AL_DIA_PARA_PARAR = 2;
export const MAX_LLAMADAS_VENTANA = 28; // por móvil en 10 minutos; la pareja, 56 como mucho
export const RECIEN_EMPAREJADO = 5 * 60e3; // recién emparejado y sin haber visto aún a la pareja: también se sigue
const PAUSA_TRAS_ERROR = 2 * 60e3;
// Lo que había al agotar el tope: el documento propio y el último leído de la pareja.
const huellaDocs = (J = leerJuntos()) => `${J.escrito || ''}|${+J.tPareja || 0}`;
// Hay sitio para un paso más (una lectura y hasta dos escrituras) sin pasar del tope por ventana.
const caben = () => llamadasRecientes() + 3 <= MAX_LLAMADAS_VENTANA;
// ¿Puede empezar otro seguimiento? No tras un fallo reciente, ni tras agotar el tope si nada ha cambiado desde entonces.
const puedeEmpezar = x => !(x && x.fin && ((x.motivo === 'error' && Date.now() - x.fin < PAUSA_TRAS_ERROR) || (x.motivo === 'tope' && x.h === huellaDocs())));
// Las pruebas cambian el reloj y la visibilidad; en la app, setTimeout y document.visibilityState.
const cfg = { activo: null, visible: null, poner: null, quitar: null };
export function ajustarSeguimiento(op = {}) { Object.assign(cfg, op); }
const segActivo = () => (cfg.activo == null ? enNavegador() : !!cfg.activo);
const aLaVista = () => (cfg.visible ? !!cfg.visible() : typeof document !== 'undefined' && document.visibilityState === 'visible' && !document.hidden);
const poner = (f, ms) => (cfg.poner ? cfg.poner(f, ms) : setTimeout(f, ms));
const quitar = t => { if (t == null) return; if (cfg.quitar) cfg.quitar(t); else clearTimeout(t); };
// Por móvil (su identificador): { desde, pasos, llamadas, alDia, t, pausa } mientras sigue; { fin, motivo } al parar.
const segs = new Map();
const idMovil = () => leerJuntos().id || '';
export const seguimiento = (id = idMovil()) => { const x = segs.get(id); return x ? { ...x } : null; };
// ¿Queda algo por cuadrar con la pareja? Recién emparejado sin haberla visto aún; su sesión juntos sin publicar para
// esta semana común; o lo que diga cada anexo (el menú común: actualizando, preparando o esperando su menú).
export function pendienteJuntos(S = estado(), J = leerJuntos()) {
  if (!emparejado() || J.error) return false;
  if (!J.vistoPareja) return Date.now() - (Date.parse(J.desde || '') || 0) < RECIEN_EMPAREJADO;
  if (J.salio || J.viejo) return false;
  if (J.debeSesion) return true;
  for (const a of anexos.values()) { try { if (a.pendiente && a.pendiente(S)) return true; } catch { /* nada */ } }
  return false;
}
export function pararSeguimiento(motivo = 'parado', id = idMovil()) {
  const x = segs.get(id);
  if (x && x.t != null) quitar(x.t);
  if (x && !x.fin) segs.set(id, { fin: Date.now(), motivo, ...(motivo === 'tope' ? { h: huellaDocs() } : {}) });
}
function programar(id, x) {
  quitar(x.t);
  const ms = PASOS_SEGUIMIENTO[Math.min(x.pasos, PASOS_SEGUIMIENTO.length - 1)];
  x.t = poner(() => dar(id), ms);
}
// El paso del seguimiento: si sigue a la vista, con red y emparejado, una sincronización (o se une a la que esté en
// marcha); trasSincronizar programa el siguiente.
function dar(id) {
  const x = segs.get(id);
  if (!x || x.fin) return null;
  x.t = null;
  if (!emparejado() || idMovil() !== id) { pararSeguimiento('desemparejado', id); return null; }
  if (!aLaVista()) { x.pausa = true; return null; }
  if (!enLinea()) { pararSeguimiento('sinRed', id); return null; }
  return sincronizar();
}
// Tras cada sincronización (la del seguimiento o cualquier otra): sigue, empieza o para.
function trasSincronizar(r) {
  if (!segActivo()) return;
  const id = idMovil(), x = segs.get(id);
  const sigue = x && !x.fin;
  // null: sin emparejar, o una vuelta de un emparejamiento que ya no es el de ahora (no dice nada del nuevo).
  if (!r || !emparejado()) { if (sigue && !emparejado()) pararSeguimiento('desemparejado', id); return; }
  if (r.estado === 'error') { pararSeguimiento('error', id); if (!sigue) segs.set(id, { fin: Date.now(), motivo: 'error' }); return; }
  const pend = pendienteJuntos();
  if (!sigue) {
    // Empieza si hay algo por cuadrar (o la semana común acaba de cambiar: la pareja publicará lo suyo), a la vista
    // y sin una pausa reciente por tope o por fallo.
    if (!(pend || r.cambioComun) || !aLaVista() || !enLinea() || !puedeEmpezar(x) || !caben()) return;
    const n = { desde: Date.now(), pasos: 0, llamadas: 0, alDia: 0, t: null, pausa: false };
    segs.set(id, n);
    programar(id, n);
    return;
  }
  x.pasos++;
  x.llamadas += +r.llamadas || 0;
  x.alDia = !r.novedad && !pend ? x.alDia + 1 : 0;
  if (x.alDia >= AL_DIA_PARA_PARAR) return pararSeguimiento('cuadrado', id);
  // El tope de llamadas, contando con lo más que puede hacer el paso siguiente (una lectura y dos escrituras).
  if (Date.now() - x.desde >= TOPE_SEGUIMIENTO || x.llamadas + 3 > MAX_LLAMADAS_SEGUIMIENTO) return pararSeguimiento('tope', id);
  if (!caben()) return pararSeguimiento('ritmo', id);
  if (!aLaVista()) { quitar(x.t); x.t = null; x.pausa = true; return; }
  x.pausa = false;
  programar(id, x);
}
// La app se oculta: el seguimiento espera (sin temporizador). Vuelve (o vuelve la red): si seguía y no ha pasado el
// tope, una sincronización ya; si no, y hay algo por cuadrar, también (sin esperar los 10 minutos), como mucho cada 15 s.
let ultimaVuelta = 0;
export function cambioVisibilidad() {
  const id = idMovil(), x = segs.get(id);
  if (!aLaVista()) { if (x && !x.fin) { quitar(x.t); x.t = null; x.pausa = true; } return false; }
  if (!segActivo() || !emparejado() || !enLinea()) return false;
  if (x && !x.fin) {
    if (Date.now() - x.desde >= TOPE_SEGUIMIENTO) { pararSeguimiento('tope', id); return false; }
    if (!caben()) { pararSeguimiento('ritmo', id); return false; }
    if (x.pausa || x.t == null) { x.pausa = false; quitar(x.t); x.t = null; sincronizar(); return true; }
    return false;
  }
  if (Date.now() - ultimaVuelta < 15000 || !pendienteJuntos() || !puedeEmpezar(x) || !caben()) return false;
  ultimaVuelta = Date.now();
  sincronizar();
  return true;
}

let ultimaVez = 0, temporizador = null;
const deVez = () => { if (Date.now() - ultimaVez < 10 * 60e3) return; ultimaVez = Date.now(); sincronizar(); };
if (typeof window !== 'undefined') {
  window.addEventListener('pipos:arrancado', () => { ultimaVez = Date.now(); try { limpiarHuerfanas(); } catch { /* nada */ } sincronizar(); });
  window.addEventListener('online', () => { reintentarBorrado(); if (!cambioVisibilidad()) deVez(); });
  window.addEventListener('offline', () => pararSeguimiento('sinRed'));
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (!cambioVisibilidad() && aLaVista()) deVez(); });
  escuchar(() => {
    if (!emparejado()) return;
    clearTimeout(temporizador);
    temporizador = setTimeout(async () => {
      try {
        const J = leerJuntos(), S = estado();
        if (J.error && Date.now() - (+J.errorT || 0) < 2 * 60e3) return; // tras un fallo, no se insiste enseguida
        const { quien } = await credenciales(J);
        if (huella(miDocumento(S, J, semanaISO(), quien)) !== J.escrito) sincronizar();
      } catch { /* nada: la próxima vez */ }
    }, 4000);
  });
}
