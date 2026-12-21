// Área NUTRICIÓN · el menú para los dos (docs/nutricion.md, C-NUT-JUNTOS-*). Funciones PURAS, sin red ni estado:
// la sincronización va en juntos.js y usa el mismo emparejamiento y el mismo documento cifrado que «Entrenar juntos».
//
// Con la pareja emparejada, la COMIDA y la CENA de la semana llevan los mismos platos para los dos (se cocina una
// vez); cada móvil pone sus raciones. El desayuno, la media mañana y la merienda siguen siendo de cada uno.
//
// - Lo que publica cada móvil (C-NUT-JUNTOS-2): los ids de SUS candidatas de comida y cena (ya sin alergias, dieta,
//   «no lo quiero», platos rechazados ni cuidados de salud), en códigos cortos, más la semana, la «vuelta» (otro menú),
//   los platos comunes que su validador ha rechazado, la huella del menú común que sirve, el tamaño de sus raciones de
//   los platos comunes (C-NUT-JUNTOS-11: solo el factor de ración, para la lista de la compra de los dos; con riñón o
//   relación difícil con la comida, el que pondría alguien sin ese cuidado) y, si su IA eligió, los platos comunes que
//   eligió. Nada de salud, calorías, objetivos, pesos ni el motivo por el que falta una receta. Sus candidatas ya
//   vienen sin lo «de moda» donde no vale (C-NUT-REC-4).
// - La cocina del mundo, solo el fin de semana (C-NUT-REC-5): cumpleComun lo comprueba en los platos comunes.
// - Las cenas en tupper (C-NUT-JUNTOS-12, C-NUT-TUPPER-5): cada móvil publica solo qué cenas de la semana deben ser
//   aptas para tupper (`t`, 7 cifras 0/1; nunca el motivo, los días elegibles ni la frecuencia). La cena común de una
//   noche marcada por cualquiera de los dos se elige apta para tupper (el otro la cena en casa; se cocina una vez).
// - Los platos comunes (C-NUT-JUNTOS-3) salen de la intersección de las dos listas con una función simétrica y
//   determinista (resolverComun): los dos móviles llegan a lo mismo sin coordinarse, con una semilla que sale del
//   código de la pareja y la semana. Por reglas: montarSemana con un objetivo neutro, restringida a la intersección,
//   con los máximos más estrictos (procesada como mucho 1, como con la tensión alta) y comprobada con las
//   frecuencias de AESAN (C-NUT-FREC-1) y sin repetir (C-NUT-VAR-1).
// - Con la IA (C-NUT-JUNTOS-4): la elección publicada por un móvil para esa misma intersección y vuelta manda sobre la
//   de reglas; si hay dos, la de huella menor (las dos apps eligen la misma).
// - Cada móvil pasa los platos comunes por SU validador (menuDeComun → menuConPropuesta con `fijos`): si no valen para
//   él, los rechaza (los publica como rechazados) y los dos pasan a la siguiente opción o a su menú propio
//   (C-NUT-JUNTOS-5). Nunca se sirve a nadie algo que su validador rechace.

import { RECETAS } from '../../datos/recetas.js';
import { ALIMENTOS, SUSTITUTOS } from '../../datos/alimentos.js';
import { candidatas, restringir, preferencias, montarSemana, mascaraUtil, racionarSemana, rangoPlato, clase, FRECUENCIA, PROCESADA_HIPERTENSION, prefsDeCtx, resumenDia, desvio, limitesDuros, mundoCabe } from './motor.js';
import { adaptar, vale } from './recetario.js';
import { menuConPropuesta } from './propuesta.js';
import { huella } from '../../reglas/juntos.js';
import { enTupper } from './tupper.js';

// 2: con la versión para los dos (C-NUT-JUNTOS-10). Un documento de otra versión no se mezcla: «tenéis versiones
// distintas de la app» (la 1 no publicaba sus cambios de ingrediente y cocinar una vez podría no ser seguro).
export const VERSION_MENU_JUNTOS = 2;
const SEMANA = /^\d{4}-W\d{2}$/;
const PRINCIPALES = ['comida', 'cena'];

// ── Códigos cortos de receta y de alimento ──
// 5 símbolos en base 36 (FNV-1a del id): el documento cifrado tiene un tope de 4096 caracteres y los ids enteros de
// las 134 recetas de comida y cena no caben. Un código de receta que este móvil no conoce (otra versión del
// recetario) se ignora: esa receta no entra en la intersección. Un código de alimento que no conoce invalida el
// documento (no se puede saber qué cambio de seguridad era). Una prueba vigila que no haya dos con el mismo código.
export const LARGO_COD = 5;
export function codigoReceta(id) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 60466176).toString(36).padStart(LARGO_COD, '0');
}
export const codigoAlimento = codigoReceta;
const POR_CODIGO = new Map(RECETAS.map(r => [codigoReceta(r.id), r.id]));
const ALIM_POR_CODIGO = new Map(Object.keys(ALIMENTOS).map(id => [codigoAlimento(id), id]));
const QUITAR = '_____'; // «se quita» en un cambio de ingrediente
const COD = /^[0-9a-z]+$/;
// Relleno (C-NUT-JUNTOS-2): cada campo va a un largo fijo, así el servidor (que solo ve el tamaño del texto cifrado)
// no sabe cuántas recetas valen a cada uno ni cuántos cambios hay.
const PRINCIPALES_TODAS = RECETAS.filter(r => r.c.some(c => PRINCIPALES.includes(c))).length;
export const LARGO_IDS = PRINCIPALES_TODAS * LARGO_COD;
export const MAX_AD = Object.keys(SUSTITUTOS).length;
export const LARGO_AD = MAX_AD * 2 * LARGO_COD;
export const MAX_GU = 30;
export const LARGO_GU = MAX_GU * LARGO_COD;
const LARGO_H = 16;
export const MAX_NO = 12;
// Un día de la elección de la IA: hasta 3 códigos en la comida, «|» y hasta 3 en la cena.
const LARGO_DIA = 6 * LARGO_COD + 1;
const rellenar = (t, n) => t + '-'.repeat(Math.max(0, n - t.length));
const sinRelleno = t => (typeof t === 'string' ? t.replace(/-+$/, '') : t);

export const empaquetar = ids => [...new Set(ids)].map(codigoReceta).sort().join('');
export function desempaquetar(t, max = 400) {
  t = sinRelleno(t);
  if (typeof t !== 'string' || t.length % LARGO_COD || t.length > max * LARGO_COD || (t && !COD.test(t))) return [];
  const out = new Set();
  for (let i = 0; i < t.length; i += LARGO_COD) { const id = POR_CODIGO.get(t.slice(i, i + LARGO_COD)); if (id) out.add(id); }
  return [...out].sort();
}
// Platos de comida y cena de la semana: 7 × { comida: [ids], cena: [ids] } ↔ 7 textos «códigos de la comida|de la cena».
// Aquí un código desconocido invalida todo (son platos que hay que servir tal cual).
const codigos = ids => ids.map(codigoReceta).join('');
export const empaquetarPlatos = platos => platos.map(d => `${codigos(d.comida || [])}|${codigos(d.cena || [])}`);
export function desempaquetarPlatos(l) {
  if (!Array.isArray(l) || l.length !== 7) return null;
  const leer = t => { if (typeof t !== 'string' || !t || t.length > 3 * LARGO_COD || t.length % LARGO_COD || !COD.test(t)) return null; const ids = []; for (let i = 0; i < t.length; i += LARGO_COD) { const id = POR_CODIGO.get(t.slice(i, i + LARGO_COD)); if (!id) return null; ids.push(id); } return ids; };
  const out = [];
  for (const x of l) {
    if (typeof x !== 'string') return null;
    const [a, b, ...resto] = sinRelleno(x).split('|');
    const comida = leer(a), cena = leer(b);
    if (resto.length || !comida || !cena) return null;
    out.push({ comida, cena });
  }
  return out;
}
// Cambios de ingrediente { alimento: sustituto | '' (se quita) } ↔ pares de códigos. null si hay algo que no se entiende
// o un cambio que el recetario no hace nunca (solo valen los de SUSTITUTOS: un documento manipulado no puede servir
// «chocolate en vez de merluza»).
export const cambioPosible = (de, a) => Array.isArray(SUSTITUTOS[de]) && SUSTITUTOS[de].includes(a === '' ? null : a);
export function empaquetarAd(ad) {
  return Object.keys(ad).map(de => codigoAlimento(de) + (ad[de] ? codigoAlimento(ad[de]) : QUITAR)).sort().join('');
}
export function desempaquetarAd(t) {
  t = sinRelleno(t);
  if (typeof t !== 'string' || t.length % (2 * LARGO_COD) || t.length > LARGO_AD || (t && !/^[0-9a-z_]+$/.test(t))) return null;
  const out = {};
  for (let i = 0; i < t.length; i += 2 * LARGO_COD) {
    const de = ALIM_POR_CODIGO.get(t.slice(i, i + LARGO_COD)), ca = t.slice(i + LARGO_COD, i + 2 * LARGO_COD);
    const a = ca === QUITAR ? '' : ALIM_POR_CODIGO.get(ca);
    if (!de || a === undefined || Object.prototype.hasOwnProperty.call(out, de) || !cambioPosible(de, a)) return null;
    out[de] = a;
  }
  return out;
}

// ── Lo que publica un móvil (C-NUT-JUNTOS-2) ──
// Sus candidatas de comida y cena: las mismas que el motor le dejaría usar (alergias, dieta, sin lactosa o gluten, «no
// lo quiero», platos rechazados, embarazo, tensión alta y riñón). `p`: preferencias del motor (preferencias(S)).
const seguridad = p => ({ ...p, evitar: [] }); // lo que no es de gusto: todo menos «No lo quiero»
function principalesDe(p) {
  const cand = candidatas(p);
  const m = new Map();
  for (const c of PRINCIPALES) for (const x of cand[c]) m.set(x.rec.id, x.rec);
  return [...m.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
}
// C-NUT-JUNTOS-10: sus cambios de ingrediente que NO son de gusto (alergias, sin gluten o lactosa, dieta, embarazo,
// tensión alta, riñón) en sus recetas de comida y cena. El mismo alimento se cambia siempre por lo mismo (recetario.adaptar).
export function adaptacionesDe(p) {
  const ps = seguridad(p), ad = {};
  for (const rec of principalesDe(p)) { const x = adaptar(rec.i, ps); if (x) for (const c of x.cambios) ad[c.de] = c.a || ''; }
  return ad;
}
// Las recetas en que tiene además un cambio de gusto («No lo quiero»): a la pareja solo le llega que es otra variante.
export function variantesDe(p) {
  const ps = seguridad(p);
  return principalesDe(p).filter(rec => { const a = adaptar(rec.i, p), b = adaptar(rec.i, ps); return a && b && a.cambios.length !== b.cambios.length; }).map(r => r.id);
}
// Los cambios de los dos, mezclados (simétrico): si los dos cambian un alimento por cosas distintas, las recetas con
// ese alimento no pueden ser comunes (`choque`).
// Un cambio que el recetario no haría (no debería llegar: normalizarMenuJuntos ya lo rechaza) también choca.
export function mezclarAd(a = {}, b = {}) {
  const s = {}, choque = new Set();
  for (const de of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
    const x = Object.prototype.hasOwnProperty.call(a, de) ? a[de] : undefined;
    const y = Object.prototype.hasOwnProperty.call(b, de) ? b[de] : undefined;
    if ((x !== undefined && !cambioPosible(de, x)) || (y !== undefined && !cambioPosible(de, y))) { choque.add(de); continue; }
    if (x !== undefined && y !== undefined && x !== y) { choque.add(de); continue; }
    s[de] = x !== undefined ? x : y;
  }
  return { s, choque };
}
// La versión para los dos de una receta (los cambios mezclados aplicados) o null si choca.
export function versionComun(rec, { s, choque }) {
  const i = [];
  for (const [id, g] of rec.i) {
    if (choque.has(id)) return null;
    if (!Object.prototype.hasOwnProperty.call(s, id)) { i.push([id, g]); continue; }
    if (s[id]) i.push([s[id], g]);
  }
  return i;
}
// Sus candidatas de comida y cena que siguen valiéndole en la versión para los dos (`adPareja`: los cambios que publicó
// la pareja). Así, un plato cuyo cambio de seguridad no vale al otro (p. ej. la versión sin gluten lleva algo a lo que
// es alérgico) no entra en la intersección.
export function idsPublicables(p, adPareja = null) {
  const recs = principalesDe(p);
  if (!adPareja) return recs.map(r => r.id);
  const mez = mezclarAd(adaptacionesDe(p), adPareja), ps = seguridad(p);
  return recs.filter(rec => {
    const i = versionComun(rec, mez);
    return !!i && i.every(([id]) => vale(id, ps)) && !!adaptar(i, p);
  }).map(r => r.id);
}
// Lo que llega del otro móvil es un dato no fiable: forma estricta, sin claves desconocidas.
// { v: 2, semana, ids: 'códigos', ad: 'pares de códigos', gu: 'códigos', vuelta, no: [huellas rechazadas], h: huella
//   del menú común que sirve, ia?: { base, p: [7 × 'códigos|códigos'] }, t?: '0010100' (las cenas que deben ser aptas
//   para tupper, C-NUT-JUNTOS-12) }. null si no vale (o es de otra versión).
export const MAX_VUELTA = 1000;
// La vuelta va con 4 cifras (B-d: largo fijo): '0007'. Se lee con parseInt (un número suelto también vale).
const LARGO_VUELTA = 4;
function leerVuelta(t) {
  const n = typeof t === 'string' && /^\d{1,4}$/.test(t) ? parseInt(t, 10) : Number.isInteger(t) ? t : 0;
  return n >= 0 ? Math.min(n, MAX_VUELTA) : 0;
}
export function normalizarMenuJuntos(x) {
  if (!x || typeof x !== 'object' || Array.isArray(x) || x.v !== VERSION_MENU_JUNTOS || typeof x.semana !== 'string' || !SEMANA.test(x.semana)) return null;
  const ad = desempaquetarAd(x.ad);
  if (!ad) return null;
  const h = sinRelleno(x.h);
  const out = {
    v: VERSION_MENU_JUNTOS, semana: x.semana, ids: desempaquetar(x.ids), ad, gu: desempaquetar(x.gu, MAX_GU),
    vuelta: leerVuelta(x.vuelta),
    no: [...new Set((Array.isArray(x.no) ? x.no : []).map(sinRelleno).filter(h => typeof h === 'string' && /^[0-9a-z]{1,16}$/.test(h)))].slice(0, MAX_NO),
    h: typeof h === 'string' && /^[0-9a-z]{1,16}$/.test(h) ? h : '',
  };
  const base = x.ia && typeof x.ia === 'object' ? sinRelleno(x.ia.base) : null;
  if (typeof base === 'string' && /^[0-9a-z]{1,16}$/.test(base)) {
    const platos = desempaquetarPlatos(x.ia.p);
    if (platos) out.ia = { base, platos };
  }
  const r = leerRaciones(x.r);
  if (r) out.r = r;
  // C-NUT-JUNTOS-12: las cenas en tupper, una cifra 0/1 por día (lunes primero). Sin el campo (una app de antes del
  // 20-12-2026), null: no se sabe. Con algo que no es eso, el documento entero no vale (como un cambio imposible).
  if (x.t === undefined) out.t = null;
  else if (typeof x.t === 'string' && /^[01]{7}$/.test(x.t)) out.t = [...x.t].reduce((m, b, d) => (b === '1' ? m | (1 << d) : m), 0);
  else return null;
  return out;
}
// Las cenas en tupper ↔ 7 cifras (siempre las 7: el largo no dice nada).
export const escribirTupper = m => [0, 1, 2, 3, 4, 5, 6].map(d => (enTupper(m, d) ? '1' : '0')).join('');
// ¿Es un documento de menú de otra versión de la app? (para decirlo en vez de «esperando»)
export const otraVersion = x => !!x && typeof x === 'object' && Number.isInteger(x.v) && x.v !== VERSION_MENU_JUNTOS;
// La forma que se publica (lo contrario de normalizarMenuJuntos), con cada campo a su largo fijo (B3: también los
// rechazos, siempre MAX_NO, y la elección de la IA, siempre presente: vacía si no la hay).
const rellenarNo = no => { const l = no.slice(-MAX_NO).map(h => rellenar(h, LARGO_H)); while (l.length < MAX_NO) l.push(rellenar('', LARGO_H)); return l; };
export function publicacion({ semana, ids, ad = {}, gu = [], vuelta = 0, no = [], h = '', ia = null, r = null, t = 0 }) {
  return {
    r: escribirRaciones(r), t: escribirTupper(t),
    v: VERSION_MENU_JUNTOS, semana, ids: rellenar(empaquetar(ids), LARGO_IDS), ad: rellenar(empaquetarAd(ad), LARGO_AD),
    gu: rellenar(empaquetar(gu).slice(0, LARGO_GU), LARGO_GU), vuelta: String(Math.min(Math.max(0, vuelta | 0), MAX_VUELTA)).padStart(LARGO_VUELTA, '0'), no: rellenarNo(no), h: rellenar(h || '', LARGO_H),
    ia: ia ? { base: rellenar(ia.base, LARGO_H), p: empaquetarPlatos(ia.platos).map(d => rellenar(d, LARGO_DIA)) } : { base: rellenar('', LARGO_H), p: Array(7).fill(rellenar('', LARGO_DIA)) },
  };
}

// ── Las raciones de los platos comunes (C-NUT-JUNTOS-11, lista de la compra conjunta) ──
// Para que la lista de la compra de la comida y la cena comunes sea para los dos, cada móvil publica el tamaño de SUS
// raciones de esos platos: solo el factor de cada plato común, redondeado a 0,1 (nada de energía, objetivos ni salud).
// Va en su propio campo con su versión: el documento sigue siendo la versión 2 (un móvil con la app anterior lo lee
// igual e ignora este campo; uno nuevo que no lo encuentra hace la lista solo con lo suyo).
// { v: 1, h: huella del menú común que sirve (la de `h`), f: 28 huecos (7 días × comida y cena × hasta 2 platos),
//   cada uno «código de la receta» + «factor × 10 en base 36» (3 a i, de 0,3 a 1,8) o «------» }. Largo fijo siempre.
export const VERSION_RACIONES = 1;
export const HUECOS_RACIONES = 7 * PRINCIPALES.length * 2;
const LARGO_HUECO = LARGO_COD + 1;
const VACIO = '-'.repeat(LARGO_HUECO);
// El mínimo es el de cualquiera (FACTOR_MIN): el 0,3 del riñón nunca se publica (delataría el riñón).
export const RACION_MIN = 0.4, RACION_MAX = 1.8;
const hueco = (d, c, i) => (d * PRINCIPALES.length + PRINCIPALES.indexOf(c)) * 2 + i;
// r: { h, platos: [{ d, c, i, r (id de receta), f }] } | null → la forma publicada (siempre del mismo largo).
export function escribirRaciones(r) {
  const f = Array(HUECOS_RACIONES).fill(VACIO);
  const h = r && typeof r.h === 'string' && /^[0-9a-z]{1,16}$/.test(r.h) ? r.h : '';
  if (h) {
    for (const x of r.platos || []) {
      if (!x || !PRINCIPALES.includes(x.c) || !(x.d >= 0 && x.d < 7) || !(x.i === 0 || x.i === 1) || !POR_CODIGO.has(codigoReceta(String(x.r)))) continue;
      const n = Math.round(Math.min(RACION_MAX, Math.max(RACION_MIN, +x.f || 0)) * 10);
      f[hueco(x.d, x.c, x.i)] = codigoReceta(x.r) + n.toString(36);
    }
  }
  return { v: VERSION_RACIONES, h: rellenar(h, LARGO_H), f: f.join('') };
}
// Lo que llega: forma estricta. null (se ignora entero, como si no lo hubiera) si algo no se entiende: otra versión,
// un largo distinto, un código que este recetario no conoce o un factor fuera de 0,3-1,8.
export function leerRaciones(x) {
  if (!x || typeof x !== 'object' || Array.isArray(x) || x.v !== VERSION_RACIONES || typeof x.f !== 'string' || x.f.length !== HUECOS_RACIONES * LARGO_HUECO) return null;
  const h = sinRelleno(x.h);
  if (typeof h !== 'string' || !/^[0-9a-z]{0,16}$/.test(h)) return null;
  const platos = [];
  for (let k = 0; k < HUECOS_RACIONES; k++) {
    const t = x.f.slice(k * LARGO_HUECO, (k + 1) * LARGO_HUECO);
    if (t === VACIO) continue;
    if (!/^[0-9a-z]{6}$/.test(t) || !h) return null;
    const id = POR_CODIGO.get(t.slice(0, LARGO_COD)), n = parseInt(t.slice(LARGO_COD), 36);
    if (!id || !(n >= RACION_MIN * 10 && n <= RACION_MAX * 10)) return null;
    const i = k % 2, ci = Math.floor(k / 2) % PRINCIPALES.length, d = Math.floor(k / 2 / PRINCIPALES.length);
    platos.push({ d, c: PRINCIPALES[ci], i, r: id, f: n / 10 });
  }
  return { h, platos };
}
// Las raciones de los platos comunes que sirve este móvil (lo que publica): solo los huecos que siguen siendo comunes.
// Cada factor, dentro del margen normal del plato (rangoPlato sin cuidados, y nunca por debajo de 0,4).
export function racionesDe(menu) {
  if (!menu || !menu.juntos || !Array.isArray(menu.dias)) return null;
  const platos = [];
  menu.dias.forEach((dd, d) => PRINCIPALES.forEach(c => {
    if (!esComun(menu, d, c)) return;
    dd[c].platos.slice(0, 2).forEach((x, i) => {
      const [, hi] = rangoPlato(x.r, c);
      platos.push({ d, c, i, r: x.r, f: Math.max(RACION_MIN, Math.min(hi, +x.f || 1)) });
    });
  }));
  return { h: menu.juntos.h, platos };
}
// Con el riñón o la relación difícil con la comida (C-NUT-JUNTOS-11) no se publica nada calculado con ese cuidado:
// los factores salen de racionar los mismos platos como lo haría una persona sin él (`ctxBase`: su objetivo y sus
// preferencias sin el riñón ni la relación difícil con la comida). Así lo publicado se reparte como el de cualquiera
// y la lista de la pareja es una aproximación razonable. Si no se puede racionar así (o falta `ctxBase`), cada plato
// va en el centro de su margen normal (rangoPlato sin cuidados, redondeado a 0,05): la misma forma que la de
// cualquiera (huella y huecos), sin nada del cuidado, y nunca una forma que solo tendría quien lo tiene.
const centroPlato = (id, c) => { const [lo, hi] = rangoPlato(id, c); return Math.round((lo + hi) / 2 * 20) / 20; };
export function racionesSinCuidado(menu, ctxBase) {
  if (!menu || !menu.juntos || !Array.isArray(menu.dias)) return null;
  const ids = menu.dias.map(dd => Object.fromEntries(Object.entries(dd).map(([c, cm]) => [c, cm.platos.map(x => x.r)])));
  let otro = null;
  try { if (ctxBase) otro = racionarSemana(ctxBase, ids); } catch { otro = null; }
  const f = (d, c, i, x) => (otro ? otro.dias[d][c].platos[i].f : centroPlato(x.r, c));
  const dias = menu.dias.map((dd, d) => Object.fromEntries(Object.entries(dd).map(([c, cm]) => [c, { ...cm, platos: cm.platos.map((x, i) => ({ ...x, f: f(d, c, i, x) })) }])));
  return racionesDe({ ...menu, dias });
}
// Las raciones de la pareja que valen para la lista de este menú: las de su mismo menú común (misma huella) y solo en
// huecos que aquí también son comunes y con el mismo plato. Si algo no cuadra (otro menú, un plato distinto), null:
// la lista va solo con lo suyo. [] si no hay nada común que sumar.
export function racionesPareja(menu, r) {
  if (!menu || !menu.juntos || !r || r.h !== menu.juntos.h) return null;
  const out = [];
  for (const x of r.platos) {
    if (!esComun(menu, x.d, x.c)) continue; // lo ha cambiado a mano aquí: ya no es para los dos
    const mio = menu.dias[x.d][x.c].platos[x.i];
    if (!mio || mio.r !== x.r) return null;
    out.push(x);
  }
  return out;
}

// ── Los platos comunes (C-NUT-JUNTOS-3) ──
// Objetivo neutro para ELEGIR los platos comunes (las raciones las pone después cada móvil con el suyo): así la
// elección no depende de la energía ni de la proteína de nadie y las dos apps sacan lo mismo. Con la tensión alta
// como cuidado, para que la procesada no pase de 1 a la semana (el máximo más estricto, C-NUT-SEG-7).
export const NEUTRO = Object.freeze({ ok: true, kcal: 2000, proteina: 90, grasa: 67, hidratos: 250, cuidados: Object.freeze(['hipertension']), tolerancia: Object.freeze({ energia: 'banda', proteina: 'banda' }) });
const PREFS_NEUTRAS = preferencias({ comidas: 3 }, NEUTRO);
const esPescado = g => g.includes('pescado-blanco') || g.includes('pescado-azul') || g.includes('marisco');
const esCarne = g => g.includes('ave') || g.includes('carne-roja');
const catPrincipal = xs => { const s = xs.find(x => x.rec.pl !== 'primero') || xs[0]; return s ? s.cat : null; };
// El contexto del motor con la versión para los dos de los platos comunes (C-NUT-JUNTOS-10).
const conAd = (comunes, s) => (s && Object.keys(s).length ? { adJuntos: { s, r: comunes } } : {});

const memoInfo = new Map();
function infoNeutra(comunes, s = null) {
  const k = JSON.stringify([comunes, s || {}]);
  if (memoInfo.has(k)) return memoInfo.get(k);
  const p = s && Object.keys(s).length ? preferencias({ comidas: 3 }, NEUTRO, conAd(comunes, s)) : PREFS_NEUTRAS;
  // La intersección ya viene filtrada por cada móvil (también lo «de moda», C-NUT-REC-4): aquí no se vuelve a filtrar.
  const cand = restringir(candidatas(p, { todas: true }), comunes);
  const out = Object.fromEntries(PRINCIPALES.map(c => [c, new Map(cand[c].map(x => [x.rec.id, x]))]));
  if (memoInfo.size > 8) memoInfo.clear();
  memoInfo.set(k, out);
  return out;
}

// ¿Valen estos platos comunes para la semana de los dos? Solo ids de la intersección y de su comida; plato único o
// primero y segundo; sin repetir en la semana; como mucho un plato con huevo al día; comida y cena sin la misma clase
// ni familia; y las frecuencias de C-NUT-FREC-1 con los máximos más estrictos (procesada ≤ 1). El pescado y el azul
// solo se exigen si la intersección los tiene. Se mira la versión para los dos (`s`). Devuelve '' si valen o el
// primer motivo por el que no.
// ¿Da la intersección para que la comida y la cena no repitan clase los 7 días? Hace falta al menos un plato principal
// distinto por día fuera de la clase que más hay (o sin clase). Si no (p. ej. vegana y «como de todo»: lo común es casi
// todo legumbre, porque el tofu y el seitán no valen para quien come de todo, C-NUT-REC-4), no se exige, como hace
// el validador con `mismaClase` (C-NUT-IA-3); sin repetir plato ni familia sí.
const memoClase = new WeakMap();
function claseEvitable(info) {
  if (memoClase.has(info)) return memoClase.get(info);
  const porClase = new Map(), vistos = new Set();
  let sinClase = 0;
  for (const c of PRINCIPALES) for (const x of info[c].values()) {
    if (x.rec.pl === 'primero' || vistos.has(x.rec.id)) continue;
    vistos.add(x.rec.id);
    const k = clase(x.cat);
    if (k) porClase.set(k, (porClase.get(k) || 0) + 1); else sinClase++;
  }
  const n = [...porClase.values()];
  const ok = n.reduce((a, b) => a + b, 0) + sinClase - Math.max(0, ...n) >= 7;
  memoClase.set(info, ok);
  return ok;
}
// `tupper` (C-NUT-JUNTOS-12): las noches cuya cena común debe ser apta para tupper (si la intersección tiene alguna).
export function motivoNoComun(platos, comunes, s = null, tupper = 0) {
  if (!Array.isArray(platos) || platos.length !== 7) return 'forma';
  const info = infoNeutra(comunes, s);
  const evitarClase = claseEvitable(info);
  const tup = tupperUtil(info, tupper);
  const usadas = new Set();
  const f = { legumbre: 0, pescado: 0, azul: 0, carne: 0, carneRoja: 0, procesada: 0, huevo: 0 };
  let mundo = 0;
  for (let n = 0; n < 7; n++) {
    const d = platos[n];
    const xsDe = {};
    for (const c of PRINCIPALES) {
      const ids = d && d[c];
      if (!Array.isArray(ids) || !ids.length || ids.length > 2) return 'forma';
      const xs = ids.map(id => info[c].get(id));
      if (xs.some(x => !x)) return 'no-comun';
      if (xs.length === 1 ? xs[0].rec.pl !== 'unico' : !(xs[0].rec.pl === 'primero' && xs[1].rec.pl === 'segundo')) return 'forma';
      for (const x of xs) { if (usadas.has(x.rec.id)) return 'repetido'; usadas.add(x.rec.id); }
      xsDe[c] = xs;
    }
    const todos = [...xsDe.comida, ...xsDe.cena];
    if (todos.filter(x => x.huevo).length > 1) return 'huevo-dia';
    if (enTupper(tup, n) && xsDe.cena.some(x => !x.tupper)) return 'tupper'; // C-NUT-JUNTOS-12
    // C-NUT-REC-5: la cocina del mundo, solo el fin de semana (uno al día, dos a la semana).
    const delMundo = todos.filter(y => y.mundo).length;
    for (let hoy = 0; hoy < delMundo; hoy++, mundo++) if (!mundoCabe(n, hoy, mundo)) return 'mundo';
    const a = catPrincipal(xsDe.comida), b = catPrincipal(xsDe.cena);
    if (evitarClase && a && b && clase(a) === clase(b)) return 'clase';
    const fams = new Set(xsDe.comida.map(x => x.fam).filter(Boolean));
    if (xsDe.cena.some(x => x.fam && fams.has(x.fam))) return 'familia';
    for (const x of todos) {
      const g = x.grupos;
      if (g.includes('legumbre')) f.legumbre++;
      if (esPescado(g)) f.pescado++;
      if (g.includes('pescado-azul')) f.azul++;
      if (esCarne(g)) f.carne++;
      if (g.includes('carne-roja')) f.carneRoja++;
      if (x.procesada) f.procesada++;
      if (x.huevo) f.huevo++;
    }
  }
  const hay = k => PRINCIPALES.some(c => [...info[c].values()].some(x => x.grupos.includes(k)));
  if (f.legumbre < FRECUENCIA.legumbre[0]) return 'legumbre';
  if ((hay('pescado-blanco') || hay('pescado-azul') || hay('marisco')) && f.pescado < FRECUENCIA.pescado[0]) return 'pescado';
  if (hay('pescado-azul') && f.azul < FRECUENCIA.azul[0]) return 'azul';
  if (f.pescado > FRECUENCIA.pescado[1] || f.azul > FRECUENCIA.azul[1]) return 'pescado-max';
  if (f.carne > FRECUENCIA.carne[1] || f.carneRoja > FRECUENCIA.carneRoja[1]) return 'carne';
  if (f.procesada > PROCESADA_HIPERTENSION) return 'procesada';
  if (f.huevo > FRECUENCIA.huevo[1]) return 'huevo';
  return '';
}
export const cumpleComun = (platos, comunes, s = null, tupper = 0) => !motivoNoComun(platos, comunes, s, tupper);
// Las noches de tupper que la intersección puede cumplir (como mascaraUtil del motor): sin ninguna cena común que se
// lleve bien, ninguna (cada móvil rechazará entonces lo que no le valga y tendrá su menú).
function tupperUtil(info, tupper) {
  return tupper ? mascaraUtil({ tupper }, { cena: [...info.cena.values()] }) : 0;
}

// La elección por reglas: el motor de siempre con el objetivo neutro, 3 comidas y solo la intersección en comida y
// cena. El reparto de la semana (C-NUT-FREC-2) es el de la dieta que admite la intersección: se prueba con todo, luego
// vegetariana y luego vegana (sin carne ni pescado en la intersección, el de «con todo» lo llenaría de legumbre), y se
// queda la primera que cumple. Con menos platos que de costumbre el motor no siempre llega a todo a la primera (avisa,
// C-NUT-MENU-6): se prueban hasta INTENTOS semillas derivadas, siempre en el mismo orden. Determinista (misma
// intersección, versión, semana y semilla → mismos platos). null si no se puede.
export const INTENTOS = 10;
const memoReglas = new Map();
export function eleccionReglas(comunes, semana, semilla, s = null, tupper = 0) {
  const k = `${semana}|${semilla}|${tupper}|${comunes.join(',')}|${JSON.stringify(s || {})}`;
  if (memoReglas.has(k)) return memoReglas.get(k);
  let platos = null;
  const info = infoNeutra(comunes, s);
  const conCarneOPescado = PRINCIPALES.some(c => [...info[c].values()].some(x => esCarne(x.grupos) || esPescado(x.grupos)));
  const dietas = conCarneOPescado ? ['omnivora', 'vegetariana', 'vegana'] : ['vegetariana', 'vegana'];
  fuera: for (const dieta of dietas) {
    for (let i = 0; i < INTENTOS; i++) {
      try {
        const m = montarSemana({ objetivo: NEUTRO, nutricion: { comidas: 3, dieta }, semana, semilla: (semilla + i * 7919) % 1e9, anteriores: [], comunes, ...conAd(comunes, s), ...(tupper ? { tupper } : {}) });
        const x = m.dias.map(d => ({ comida: d.comida.platos.map(y => y.r), cena: d.cena.platos.map(y => y.r) }));
        if (cumpleComun(x, comunes, s, tupper)) { platos = x; break fuera; }
      } catch { break; /* con esta dieta no hay platos: la siguiente */ }
    }
  }
  if (memoReglas.size > 20) memoReglas.clear();
  memoReglas.set(k, platos);
  return platos;
}

// Huella de una base (la intersección con su versión para los dos, la semana y la vuelta) y de unos platos sobre ella.
// Con cenas en tupper, también su máscara (sin ellas, la huella es la de siempre: una app de antes llega a lo mismo).
export const huellaBase = (semana, vuelta, comunes, s = {}, tupper = 0) => huella(tupper ? ['menu', semana, vuelta, comunes, s, tupper] : ['menu', semana, vuelta, comunes, s]);
export const huellaPlatos = (base, platos) => huella([base, platos.map(d => [d.comida, d.cena])]);

// Lo de un móvil que vale para esta semana: de esta semana, todo; de otra (aún no ha abierto Comida esta semana, o
// va con otra hora), sus candidatas y sus cambios, como supuestas (sin vuelta, rechazos, menú servido ni elección de la IA).
function deLaSemana(x, semana) {
  const n = normalizarMenuJuntos(x);
  if (!n) return null;
  // Las cenas en tupper de otra semana no dicen nada de esta (con semanas alternas, serían al revés): ninguna.
  return n.semana === semana ? { ...n, supuesta: false } : { ...n, vuelta: 0, no: [], h: '', ia: undefined, t: n.t === null ? null : 0, supuesta: true };
}

// ── La resolución (simétrica: f(a, b) = f(b, a)) ──
// a, b: lo publicado por cada móvil (en la forma de publicacion()). semilla: la de la pareja (sale del código).
// Devuelve { estado: 'ok', comun: { huella, platos, fuente: 'ia' | 'reglas' }, comunes, s, base, vuelta, supuesta }
// o { estado: 'esperando' | 'pocos' | 'nocuadra' | 'rechazado', … } (cada uno con su menú). 'pocos': menos de
// MIN_COMUNES platos en común; 'nocuadra': los hay, pero no sale una semana que cumpla C-NUT-JUNTOS-3; 'rechazado':
// salía, pero el validador de alguno la rechazó (también las siguientes semillas que se prueban).
export const MIN_COMUNES = 14;
export const OTRAS_SEMILLAS = 3;
export function resolverComun(a, b, semana, semilla = 0) {
  const A = deLaSemana(a, semana), B = deLaSemana(b, semana);
  if (!A || !B) return { estado: 'esperando' };
  const enB = new Set(B.ids);
  const mez = mezclarAd(A.ad, B.ad);
  const porId = new Map(RECETAS.map(r => [r.id, r]));
  // La intersección, sin las recetas cuya versión para los dos choca (cada móvil quita además las que no le valen).
  const comunes = A.ids.filter(id => enB.has(id) && porId.has(id) && versionComun(porId.get(id), mez));
  // Los cambios que tocan a algún plato común (el resto no hace falta para nada).
  const enComunes = new Set(comunes.flatMap(id => porId.get(id).i.map(([x]) => x)));
  const s = Object.fromEntries(Object.entries(mez.s).filter(([de]) => enComunes.has(de)));
  const vuelta = Math.max(A.vuelta, B.vuelta);
  // C-NUT-JUNTOS-12: las cenas que deben ser aptas para tupper, las de cualquiera de los dos. Si uno las tiene y el
  // otro usa una app de antes (no las publica ni las respetaría), no hay menú común: «versiones distintas».
  const tupper = (A.t || 0) | (B.t || 0);
  if (tupper && (A.t === null || B.t === null)) return { estado: 'version' };
  const base = huellaBase(semana, vuelta, comunes, s, tupper);
  const fuera = { comunes, s, base, vuelta, supuesta: A.supuesta || B.supuesta, ...(tupper ? { tupper } : {}) };
  if (comunes.length < MIN_COMUNES) return { estado: 'pocos', ...fuera };
  const no = new Set([...A.no, ...B.no]);
  // Primero lo que eligió una IA para esta misma base (si hay dos, la de huella menor); después, las reglas.
  const deIA = [A.ia, B.ia].filter(x => x && x.base === base).map(x => ({ platos: x.platos, fuente: 'ia', huella: huellaPlatos(base, x.platos) }))
    .sort((x, y) => (x.huella < y.huella ? -1 : x.huella > y.huella ? 1 : 0));
  let rechazado = false;
  const probar = op => {
    if (!op || !op.platos) return null;
    if (no.has(op.huella)) { rechazado = true; return null; }
    return cumpleComun(op.platos, comunes, s, tupper) ? op : null;
  };
  for (const op of deIA) { const ok = probar(op); if (ok) return { estado: 'ok', comun: ok, ...fuera }; }
  // Las reglas, y si alguien rechazó esa semana, la de la semilla siguiente (hasta OTRAS_SEMILLAS más).
  for (let j = 0; j <= OTRAS_SEMILLAS; j++) {
    const platos = eleccionReglas(comunes, semana, (semilla + vuelta + j * 104729) % 1e9, s, tupper);
    if (!platos) break;
    const ok = probar({ platos, fuente: 'reglas', huella: huellaPlatos(base, platos) });
    if (ok) return { estado: 'ok', comun: ok, ...fuera };
    if (!rechazado) break;
  }
  return { estado: rechazado ? 'rechazado' : 'nocuadra', ...fuera };
}

// ── El menú de cada uno con los platos comunes (C-NUT-JUNTOS-5) ──
// ctx: el de montarSemana para ESTA persona (con `comunes` y `adJuntos`). comun: el de resolverComun. propuesta: lo
// que propuso su IA para el resto de comidas (o null: las reglas). Pasa por su validador con la comida y la cena fijas
// y pone sus raciones (racionarSemana). Devuelve { ok: true, menu } o { ok: false, motivo } (esta persona rechaza esos
// platos). La nota de un día de la IA solo se queda si la comida y la cena de ese día son las que ella eligió (si no,
// hablaría de otros platos); el resumen, solo si lo son todas.
const mismos = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && [...a].sort().join(',') === [...b].sort().join(',');
export function menuDeComun(ctx, comun, propuesta = null, { sinCifras = false, s = null } = {}) {
  const deIA = propuesta && Array.isArray(propuesta.dias) ? propuesta.dias : [];
  let todosIguales = true;
  const dias = comun.platos.map((d, i) => {
    const suyo = deIA.find(x => x && x.dia === i + 1);
    const comidas = suyo && Array.isArray(suyo.comidas) ? suyo.comidas : [];
    const resto = comidas.filter(x => x && !PRINCIPALES.includes(x.comida));
    const deEl = c => { const x = comidas.find(y => y && y.comida === c); return x ? x.platos : null; };
    const igual = mismos(deEl('comida'), d.comida) && mismos(deEl('cena'), d.cena);
    if (!igual) todosIguales = false;
    return { dia: i + 1, nota: suyo && igual ? suyo.nota : '', comidas: [...resto, { comida: 'comida', platos: d.comida }, { comida: 'cena', platos: d.cena }] };
  });
  const v = menuConPropuesta(ctx, { resumen: propuesta && todosIguales ? propuesta.resumen : '', dias }, { sinCifras, fijos: PRINCIPALES });
  if (v.fuente !== 'ia') return { ok: false, motivo: v.motivo };
  const menu = v.menu;
  if (peorEnLimitesDuros(menu, ctx)) return { ok: false, motivo: 'los límites de seguridad quedaban peor que con su menú' };
  if (!propuesta) { delete menu.fuente; delete menu.ia; }
  // La versión para los dos se guarda con el menú (solo los cambios de sus platos comunes): así la ven igual las
  // pantallas, la lista de la compra y las raciones (motor.preferencias).
  const enF = new Set(comun.platos.flatMap(d => [...d.comida, ...d.cena]));
  const usados = new Set(RECETAS.filter(r => enF.has(r.id)).flatMap(r => r.i.map(([x]) => x)));
  const a = Object.fromEntries(Object.entries(s || {}).filter(([de]) => usados.has(de)));
  menu.juntos = {
    h: comun.huella, f: comun.platos.map(d => `${d.comida.join(',')}|${d.cena.join(',')}`),
    ...(comun.fuente === 'ia' ? { ia: true } : {}), ...(Object.keys(a).length ? { a } : {}),
  };
  return { ok: true, menu };
}
// C-NUT-SEG-8 con el menú para los dos (C-NUT-JUNTOS-5): los límites duros (el suelo de energía y el techo de proteína,
// p. ej. con el riñón) nunca quedan peor que con su menú propio de reglas (sin limitarse a los platos de los dos): ni
// más días fuera, ni un día más por debajo del suelo, ni uno más por encima del techo. Los límites blandos, como siempre.
const H = 0.0005;
export function excesoDuro(menu, ctx, p = prefsDeCtx(ctx)) {
  const { sueloK, techoP } = limitesDuros(ctx.objetivo);
  const out = { dias: 0, k: 0, p: 0 };
  for (const dd of menu.dias) {
    const d = desvio(resumenDia(dd, p), ctx.objetivo);
    const k = Math.max(0, sueloK - d.k), q = Math.max(0, d.p - techoP);
    if (k > 0.005 || q > 0.005) out.dias++;
    out.k = Math.max(out.k, k); out.p = Math.max(out.p, q);
  }
  return out;
}
// B-e: el exceso del menú propio, memorizado por contexto (no se rehace en cada intento con otros platos comunes).
const memoPropio = new Map();
export function excesoPropio(ctx) {
  const { comunes: _c, adJuntos: _a, ...propio } = ctx;
  const k = JSON.stringify(propio);
  if (memoPropio.has(k)) return memoPropio.get(k);
  const v = excesoDuro(montarSemana(propio), propio);
  if (memoPropio.size > 20) memoPropio.clear();
  memoPropio.set(k, v);
  return v;
}
export function peorEnLimitesDuros(menu, ctx) {
  const { sueloK, techoP } = limitesDuros(ctx.objetivo);
  if (sueloK === -Infinity && techoP === Infinity) return false;
  const a = excesoDuro(menu, ctx), b = excesoPropio(ctx);
  return a.dias > b.dias || a.k > b.k + H || a.p > b.p + H;
}
// Los platos de comida y cena de un menú (para publicar la elección de la IA).
export const platosPrincipales = menu => menu.dias.map(d => ({ comida: d.comida.platos.map(x => x.r), cena: d.cena.platos.map(x => x.r) }));
// ¿Es común este hueco del menú? (la marca de la pantalla; si la persona lo cambió a mano, ya no lo es).
export function esComun(menu, d, c) {
  if (!menu || !menu.juntos || !PRINCIPALES.includes(c) || !menu.dias[d] || !menu.dias[d][c]) return false;
  const [a, b] = String(menu.juntos.f[d] || '').split('|');
  return menu.dias[d][c].platos.map(x => x.r).join(',') === (c === 'comida' ? a : b);
}
