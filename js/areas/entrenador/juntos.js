// Área ENTRENADOR · entrenar juntos en el móvil (decisión 30 del 09-12-2026, docs/criterio.md § 24).
// Emparejar con un código, dejar la disponibilidad propia (cifrada) en /api/juntos, leer la de la pareja, calcular
// la semana común con la función pura de js/reglas/juntos.js y ajustar el plan a ella.
//
// Lo que vive en este móvil (localStorage «pipos4-juntos», fuera de pipos4 y de las copias, como «pipos4-nube»):
// { v: 1, codigo, desde, vistoPareja, escrito (huella de lo último que se subió), pedida { semana, dias, lugares },
//   ultima { semana, comun, fecha }, error, salio }
// El código es el secreto de la pareja: de él salen la ruta del servidor (SHA-256), la huella de cada móvil y la
// clave AES-GCM con la que se cifra lo compartido (C-JUNTOS-2). El servidor nunca ve el código ni los datos.
// Solo en la versión completa: la libre no llama a nada (C-JUNTOS-9).
import { estado, cambiar, escuchar, hoyISO } from '../../nucleo/estado.js';
import { llamar, enLinea, ErrorApi } from '../../nucleo/api.js';
import { semanaISO, diaSemana } from '../../nucleo/modelo.js';
import { esLibre } from '../../modo.js';
import { semanaComun, normalizarDisponibilidad, huella, fijosDe } from '../../reglas/juntos.js';
import { lugaresPosibles, piscinaVetada } from '../../reglas/ayudante.js';
import { LUGARES, DIAS } from '../../datos/constantes.js';
import { planDeLaSemana, estadoDias, diasPorDefecto, diasPiscina, diaEnLugar, fijosValidos } from './plan.js';
import { lista, minus } from './dia.js';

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
export const emparejado = () => !esLibre() && !!codigoValido(leerJuntos().codigo);

// ── Código ──
export function codigoNuevo() {
  const b = new Uint8Array(LARGO_CODIGO * 2);
  globalThis.crypto.getRandomValues(b);
  let out = '';
  for (const n of b) { if (n < 248) out += ALFABETO[n % 31]; if (out.length === LARGO_CODIGO) break; } // sin sesgo
  return out.length === LARGO_CODIGO ? out : codigoNuevo();
}
// Lo que escribe o pega la persona (con guiones, espacios, minúsculas o el enlace entero) → el código o ''.
export function leerCodigo(txt) {
  const t = String(txt || '');
  const m = /#juntos\/([A-Za-z0-9-]+)/.exec(t);
  const c = (m ? m[1] : t).toUpperCase().replace(/[\s-]/g, '');
  return codigoValido(c) ? c : '';
}
const codigoValido = c => typeof c === 'string' && c.length === LARGO_CODIGO && [...c].every(x => ALFABETO.includes(x));
export const codigoBonito = c => (c || '').replace(/(.{4})(?=.)/g, '$1-');
export const enlaceDe = c => `${location.origin}${location.pathname}#juntos/${c}`;

// ── Cifrado (WebCrypto) ──
const txt = s => new TextEncoder().encode(s);
const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const sha = async s => hex(await globalThis.crypto.subtle.digest('SHA-256', txt(s)));
const b64u = u => { let s = ''; u.forEach(b => { s += String.fromCharCode(b); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const deB64u = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
export async function credenciales(codigo, dueño) {
  const base = await globalThis.crypto.subtle.importKey('raw', txt(codigo), 'HKDF', false, ['deriveKey']);
  const clave = await globalThis.crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: txt(`pipos-juntos`), info: txt('clave') }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  return { pareja: await sha('pipos-juntos-id|' + codigo), quien: (await sha(`pipos-juntos-quien|${codigo}|${dueño}`)).slice(0, 32), clave };
}
export async function cifrar(clave, obj) {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await globalThis.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, clave, txt(JSON.stringify(obj))));
  const u = new Uint8Array(12 + ct.length); u.set(iv); u.set(ct, 12);
  return b64u(u);
}
export async function descifrar(clave, d) {
  const u = deB64u(d);
  const pt = await globalThis.crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.slice(0, 12) }, clave, u.slice(12));
  return JSON.parse(new TextDecoder().decode(pt));
}

// ── Mi disponibilidad de la semana (lo único que se comparte, C-JUNTOS-2) ──
// Días: los que pidió al montar la semana (pedida), si no los del plan de esta semana, si no los de siempre; sin
// los de «Hoy no puedo». Lugares: los suyos, sin la piscina si la tiene vetada (C-AYUDA-6 sin decir por qué).
// Fijos: los días ya entrenados, con su lugar (C-JUNTOS-6).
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

// ── Sincronizar (C-JUNTOS-9) ──
// Escribe la propia si ha cambiado, lee la de la pareja, calcula la semana común, la guarda y ajusta el plan.
// Nunca lanza: un fallo deja la última semana común sabida y un aviso discreto.
let enCurso = null;
export function sincronizar(op = {}) {
  if (!emparejado()) return Promise.resolve(null);
  if (enCurso) return enCurso;
  enCurso = hacerSincronizar(op).finally(() => { enCurso = null; });
  return enCurso;
}
async function hacerSincronizar({ ajustar = true } = {}) {
  const J = leerJuntos(), S = estado();
  const semana = semanaISO();
  try {
    if (!enLinea()) throw new ErrorApi('sin conexión', { sinRed: true });
    const { pareja, quien, clave } = await credenciales(J.codigo, S.dueño || '');
    const mia = { ...miDisponibilidad(S, J, semana), quien };
    const hMia = huella(mia);
    if (J.escrito !== hMia) {
      await llamar('juntos', { accion: 'escribir', pareja, quien, d: await cifrar(clave, mia) }, { espera: 15000 });
      tocar(x => { x.escrito = hMia; });
    }
    const r = await llamar('juntos', { accion: 'leer', pareja, quien }, { espera: 15000 });
    const otros = ((r && r.docs) || []).filter(d => d && d.q !== quien);
    if (!otros.length) {
      const antes = leerJuntos();
      const salio = !!antes.vistoPareja;
      tocar(x => { x.ultima = { semana, comun: null, fecha: new Date().toISOString() }; x.error = ''; x.salio = salio; });
      if (ajustar) ajustarPlanJuntos(null);
      return { estado: salio ? 'salio' : 'esperando' };
    }
    const doc = otros.sort((a, b) => (+b.t || 0) - (+a.t || 0))[0];
    let suya;
    try { suya = normalizarDisponibilidad(await descifrar(clave, doc.d)); } catch { suya = null; }
    if (!suya) throw new Error('ilegible');
    const comun = semanaComun(mia, suya, semana);
    tocar(x => { x.vistoPareja = true; x.salio = false; x.error = ''; x.ultima = { semana, comun, fecha: new Date().toISOString() }; });
    const cambio = ajustar ? ajustarPlanJuntos(comun) : '';
    return { estado: 'ok', comun, cambio };
  } catch (e) {
    const motivo = e instanceof ErrorApi ? (e.sinRed ? 'no hay conexión' : e.status === 409 ? 'ese código ya lo usan dos móviles' : e.status === 503 ? 'la nube aún no está activada' : e.status === 401 ? 'el código de acceso no es correcto' : 'el servidor no responde') : e && e.message === 'ilegible' ? 'no puedo leer sus datos (¿el mismo código en los dos?)' : 'algo ha fallado';
    tocar(x => { x.error = motivo; x.errorT = Date.now(); });
    return { estado: 'error', motivo };
  }
}

// La semana común que vale ahora (la última sabida, si es de esta semana).
export function comunActual(J = leerJuntos(), semana = semanaISO()) {
  return J.ultima && J.ultima.semana === semana && J.ultima.comun ? J.ultima.comun : null;
}
// Los días comunes para montar un plan con esos días (C-JUNTOS-4): { diaSemana: lugar }.
export const fijosJuntos = (dias = null) => (emparejado() ? fijosDe(comunActual(), dias) : {});

// ── Ajustar el plan ya hecho a la semana común (C-JUNTOS-6) ──
// Solo los días que quedan (ni hechos ni pasados): un día común en otro lugar se rehace allí con las reglas y el
// validador (sin IA: no se gasta una llamada por esto); un día que deja de ser común pierde la marca. Lo hecho no se
// toca nunca. Devuelve el texto del cambio ('' si nada cambia).
export function ajustarPlanJuntos(comun) {
  const S = estado(), p = planDeLaSemana(S);
  if (!p) return '';
  const hoy = diaSemana();
  const est = estadoDias(S);
  const abiertos = est.filter(d => d.diaSemana >= hoy && (d.estado === 'pendiente' || d.estado === 'hoy')).map(d => d.diaSemana);
  // Con una sesión de hoy ya preparada o empezada, el día de hoy no se rehace (su sesión manda, C-JUNTOS-6).
  const hoySesion = Object.values(S.sesiones || {}).some(s => s.fecha === hoyISO() && s.estado !== 'hecha');
  const fijos = comun ? fijosValidos(S, fijosDe(comun, abiertos), abiertos) : {};
  const puede = new Set(lugaresPosibles(S, S.perfil.lugares));
  const nuevos = {}, movidos = [], quitados = [];
  // Sin semana común (se ha desemparejado o la pareja lo ha dejado), fuera la marca de todo lo no hecho.
  const sinHacer = est.filter(d => d.estado !== 'hecho').map(d => d.diaSemana);
  p.dias.forEach((d, k) => {
    if (!comun && d.juntos && sinHacer.includes(d.diaSemana) && !abiertos.includes(d.diaSemana)) { const { juntos: _j, ...resto } = d; nuevos[d.diaSemana] = resto; return; }
    if (!abiertos.includes(d.diaSemana)) return;
    const l = fijos[d.diaSemana];
    if (l && (!puede.has(l) || (l === 'piscina' && piscinaVetada(S)))) return;
    if (l && d.lugar !== l && !(hoySesion && d.diaSemana === hoy)) { nuevos[d.diaSemana] = diaEnLugar(S, d, l, { k, juntos: true }); movidos.push(d.diaSemana); } else if (l && !d.juntos) nuevos[d.diaSemana] = { ...d, juntos: true };
    else if (!l && d.juntos) { const { juntos: _j, ...resto } = d; nuevos[d.diaSemana] = resto; quitados.push(d.diaSemana); }
  });
  if (!Object.keys(nuevos).length) return '';
  const partes = [];
  if (movidos.length) partes.push(`Con tu pareja: ${lista(movidos.map(d => `el ${minus(DIAS[d])} en ${minus(LUGARES[fijos[d]])}`))}.`);
  if (quitados.length) partes.push(`${lista(quitados.map(d => `El ${minus(DIAS[d])}`))} ya no coincide con tu pareja: entrenas por tu cuenta.`);
  const texto = partes.join(' ');
  cambiar(S2 => {
    const pl = S2.plan; if (!pl) return;
    pl.dias = pl.dias.map(d => nuevos[d.diaSemana] || d);
    if (texto) pl.cambios = [...(pl.cambios || []), { fecha: new Date().toISOString(), texto }];
  }, 'plan');
  return texto;
}

// ── Emparejar y desemparejar ──
export function emparejar(codigo) {
  const c = leerCodigo(codigo);
  if (!c || esLibre()) return false;
  guardarJuntos({ v: 1, codigo: c, desde: new Date().toISOString() });
  return true;
}
// Borra el propio documento del servidor (si se puede) y olvida el código; quita las marcas del plan.
export async function desemparejar() {
  const J = leerJuntos();
  if (J.codigo && !esLibre()) {
    try { const { pareja, quien } = await credenciales(J.codigo, estado().dueño || ''); await llamar('juntos', { accion: 'borrar', pareja, quien }, { espera: 10000 }); } catch { /* el otro móvil lo verá como «sin datos nuevos» */ }
  }
  guardarJuntos({ v: 1 });
  ajustarPlanJuntos(null);
}
// Al montar la semana: lo que pide (para compartirlo antes de crear el plan).
export function apuntarPedida(dias, lugares) {
  if (!emparejado()) return;
  tocar(x => { x.pedida = { semana: semanaISO(), dias: dias.slice(), lugares: (lugares || []).slice() }; });
}

// ── Avisos para la tarjeta de la semana (una línea, nunca bloquea) ──
export function avisoJuntos() {
  if (!emparejado()) return '';
  const J = leerJuntos(), c = comunActual(J);
  if (J.error) return `No he podido hablar con el móvil de tu pareja: ${J.error}. Sigues con tu plan${c ? ' y la última semana común que sé' : ''}.`;
  if (J.salio) return 'Tu pareja ha dejado de entrenar juntos: entrenas por tu cuenta.';
  if (!J.vistoPareja) return 'Entrenar juntos: esperando a que tu pareja abra la app con el mismo código.';
  if (c && c.avisos && c.avisos.some(a => a.motivo === 'sinLugar')) return `${lista(c.avisos.filter(a => a.motivo === 'sinLugar').map(a => minus(DIAS[a.diaSemana])))}: no hay un sitio que os valga a los dos, así que cada uno va donde le toca.`;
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
let ultimaVez = 0, temporizador = null;
const deVez = () => { if (Date.now() - ultimaVez < 10 * 60e3) return; ultimaVez = Date.now(); sincronizar(); };
if (typeof window !== 'undefined') {
  window.addEventListener('pipos:arrancado', () => { ultimaVez = Date.now(); sincronizar(); });
  window.addEventListener('online', deVez);
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') deVez(); });
  escuchar(() => {
    if (!emparejado()) return;
    clearTimeout(temporizador);
    temporizador = setTimeout(async () => {
      try {
        const J = leerJuntos(), S = estado();
        if (J.error && Date.now() - (+J.errorT || 0) < 2 * 60e3) return; // tras un fallo, no se insiste enseguida
        const { quien } = await credenciales(J.codigo, S.dueño || '');
        if (huella({ ...miDisponibilidad(S, J), quien }) !== J.escrito) sincronizar();
      } catch { /* nada: la próxima vez */ }
    }, 4000);
  });
}
