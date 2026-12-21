// Área NUTRICIÓN · recetario: macros calculados de los ingredientes, etiquetas, alérgenos, dietas y
// cambios de ingrediente (docs/nutricion.md, C-NUT-REC y C-NUT-ALER). Sin estado: funciones puras.
//
// preferencias (las prepara motor.js a partir de S.nutricion y la seguridad):
// { dieta: 'omnivora'|'vegetariana'|'vegana', sinLactosa: bool, alergias: [código], evitar: [idAlimento],
//   embarazo: bool (embarazo, lactancia o posparto: sin curados, ahumados, pescado grande ni quesos de corteza
//   enmohecida, C-NUT-SEG-5), hipertension: bool (sin curados ni salsas de soja, C-NUT-SEG-7) }

import { ALIMENTOS, SUSTITUTOS, ALERGENOS, alimento } from '../../datos/alimentos.js';
import { RECETAS, COMPLEMENTOS } from '../../datos/recetas.js';

export const DIETAS = { omnivora: 'Como de todo', vegetariana: 'Vegetariana', vegana: 'Vegana' };

const RECETA = new Map(RECETAS.map(r => [r.id, r]));
const COMPLEMENTO = new Map(COMPLEMENTOS.map(c => [c.id, c]));
export const receta = id => RECETA.get(id) || null;
export const complemento = id => COMPLEMENTO.get(id) || null;

// ── Macros ──
const r1 = x => Math.round(x * 10) / 10;
// Suma de macros de una lista [[idAlimento, gramos]]: { kcal, p, h, g, f }.
export function macros(lista) {
  const t = { kcal: 0, p: 0, h: 0, g: 0, f: 0 };
  for (const [id, gramos] of lista) {
    const a = ALIMENTOS[id];
    if (!a) continue;
    const k = gramos / 100;
    t.kcal += a.kcal * k; t.p += a.p * k; t.h += a.h * k; t.g += a.g * k; t.f += a.f * k;
  }
  return { kcal: Math.round(t.kcal), p: r1(t.p), h: r1(t.h), g: r1(t.g), f: r1(t.f) };
}
// Fruta y verdura en gramos (para las raciones del día, C-NUT-RAC).
export const frutaVerdura = lista => lista.reduce((s, [id, g]) => s + (['fruta', 'verdura'].includes((ALIMENTOS[id] || {}).gr) ? g : 0), 0);

// Macros de la ración base de cada receta, calculados (nunca escritos a mano).
export const MACROS = Object.freeze(Object.fromEntries(RECETAS.map(r => [r.id, Object.freeze(macros(r.i))])));

// ── Grupos, etiquetas y alérgenos ──
// Un grupo de proteína «cuenta» en una receta si sus ingredientes de ese grupo aportan 8 g de proteína o más a la
// ración base (los taquitos de jamón de unas lentejas no la convierten en carne; C-NUT-FREC-1).
const UMBRAL_GRUPO = 8;
const GRUPOS_PROTEINA = ['legumbre', 'pescado-blanco', 'pescado-azul', 'marisco', 'ave', 'carne-roja', 'procesada', 'huevo', 'queso', 'soja', 'seitan'];
export function gruposDe(lista) {
  const p = {};
  for (const [id, g] of lista) { const a = ALIMENTOS[id]; if (a && GRUPOS_PROTEINA.includes(a.gr)) p[a.gr] = (p[a.gr] || 0) + a.p * g / 100; }
  return Object.keys(p).filter(k => p[k] >= UMBRAL_GRUPO);
}
// Categoría de la receta: el grupo de su proteína principal (o null en primeros y platos sin proteína clara).
export const categoria = rec => (rec.prot && ALIMENTOS[rec.prot] ? ALIMENTOS[rec.prot].gr : null);
// Grupos que cuenta una receta: los de sus ingredientes y el de su proteína principal.
export function gruposReceta(rec, lista = rec.i) {
  const g = new Set(gruposDe(lista));
  const cat = categoria(rec);
  if (cat && GRUPOS_PROTEINA.includes(cat) && lista.some(([id]) => id === rec.prot)) g.add(cat);
  return [...g];
}
// Familia de la proteína principal (pollo, atún, garbanzos…): no se repite en la comida y la cena del mismo día.
export const familia = (rec, lista = rec.i) => {
  if (!rec.prot) return null;
  const a = ALIMENTOS[rec.prot];
  if (lista.some(([id]) => id === rec.prot)) return a.fam;
  return null; // si la proteína principal se cambió por otra cosa, no hay familia que vigilar
};
// ── Cercanía (C-NUT-REC-4 y 5, decisiones de Víctor del 19 y el 20-12-2026) ──
// Cada receta es de casa (española, o italiana sencilla: cualquier día), del mundo (texmex, china, tailandesa, francesa
// o japonesa: solo el fin de semana, C-NUT-REC-5) o «de moda» (lleva tal cual está escrita un ingrediente poco
// habitual en una casa española, `moda` en js/datos/alimentos.js: solo en la dieta vegana, como recurso, C-NUT-REC-4).
export const COCINAS_MUNDO = Object.freeze(['texmex', 'china', 'tailandesa', 'francesa', 'japonesa']);
export const esMundo = rec => !!rec && COCINAS_MUNDO.includes(rec.cocina);
export const esModa = (rec, lista = rec.i) => lista.some(([id]) => !!(ALIMENTOS[id] || {}).moda);
export const cercania = rec => (esModa(rec) ? 'moda' : esMundo(rec) ? 'mundo' : 'casa');
export const CERCANIA = Object.freeze(Object.fromEntries(RECETAS.map(r => [r.id, cercania(r)])));
// Lo «de moda» solo vale en la dieta vegana (para llegar a la proteína: legumbres primero, tofu y seitán de recurso)
// y en la vegetariana que no puede tomar lácteos (sin queso ni yogur, su proteína es la de la vegana).
export const modaVale = p => !!p && (p.dieta === 'vegana' || (p.dieta === 'vegetariana' && Array.isArray(p.alergias) && p.alergias.includes('lacteos')));
export const alergenosDe = lista => [...new Set(lista.flatMap(([id]) => (ALIMENTOS[id] ? ALIMENTOS[id].al : [])))].sort();
const origenes = lista => new Set(lista.map(([id]) => (ALIMENTOS[id] || {}).o));
export function etiquetas(lista) {
  const o = origenes(lista), al = alergenosDe(lista);
  const veget = !['c', 'p', 'm'].some(x => o.has(x));
  return {
    vegetariana: veget, vegana: veget && [...o].every(x => x === 'v'),
    sinGluten: !al.includes('gluten'), sinLactosa: !lista.some(([id]) => (ALIMENTOS[id] || {}).lac),
    alergenos: al,
  };
}

// ── Preferencias y cambios de ingrediente ──
export function prefsNormales(p = {}) {
  return {
    dieta: Object.prototype.hasOwnProperty.call(DIETAS, p.dieta) ? p.dieta : 'omnivora',
    sinLactosa: p.sinLactosa === true,
    alergias: [...new Set(Array.isArray(p.alergias) ? p.alergias : [])].sort(),
    evitar: [...new Set(Array.isArray(p.evitar) ? p.evitar : [])].sort(),
    embarazo: p.embarazo === true,
    hipertension: p.hipertension === true,
    renal: p.renal === true,
  };
}
// Memorizada para las preferencias congeladas (las de motor.preferencias), que no pueden cambiar.
const clavesPrefs = new WeakMap();
export function clavePrefs(p) {
  if (clavesPrefs.has(p)) return clavesPrefs.get(p);
  const k = JSON.stringify([p.dieta, p.sinLactosa, p.alergias, p.evitar, p.embarazo, p.hipertension, p.renal, p.juntos ? p.juntos.k : 0]);
  if (Object.isFrozen(p)) clavesPrefs.set(p, k);
  return k;
}
// «No lo quiero» quita el alimento y sus variantes (misma familia: pasta, pasta integral y sin gluten…; C-NUT-VAR-5).
const famEvitadas = p => new Set(p.evitar.map(id => (ALIMENTOS[id] ? ALIMENTOS[id].fam : id)));

// ¿Vale este alimento con estas preferencias?
export function vale(id, p) {
  const a = alimento(id);
  if (!a) return false;
  if (a.al.some(x => p.alergias.includes(x))) return false;
  if (p.evitar.includes(id) || (p.evitar.length && famEvitadas(p).has(a.fam))) return false;
  if (p.dieta === 'vegetariana' && ['c', 'p', 'm'].includes(a.o)) return false;
  if (p.dieta === 'vegana' && a.o !== 'v') return false;
  if (p.sinLactosa && a.lac) return false;
  if (p.embarazo && a.noEmb) return false;
  if (p.hipertension && a.sal) return false;
  if (p.renal && a.potasio) return false; // C-NUT-SEG-8: fuera lo muy rico en potasio que solo hace de relleno
  return true;
}

// Ingredientes efectivos de una lista con estas preferencias: cada ingrediente que no vale se cambia por el primer
// sustituto que valga (o se quita si el sustituto es null). Devuelve { i, cambios: [{ de, a }] } o null si alguno
// no tiene arreglo (la receta no se propone: C-NUT-ALER-2).
const cache = new Map();
export function adaptar(lista, p, clave = null) {
  const ck = clave ? clave + '|' + clavePrefs(p) : null;
  if (ck && cache.has(ck)) return cache.get(ck);
  const i = [], cambios = [];
  let ok = true;
  for (const [id, g] of lista) {
    if (vale(id, p)) { i.push([id, g]); continue; }
    const opciones = SUSTITUTOS[id] || [];
    const otro = opciones.find(x => x === null || vale(x, p));
    if (otro === undefined) { ok = false; break; }
    cambios.push({ de: id, a: otro });
    if (otro !== null) i.push([otro, g]);
  }
  const out = ok ? { i, cambios } : null;
  if (ck) cache.set(ck, out);
  return out;
}
// C-NUT-JUNTOS-10: en un plato común (p.juntos.r), primero los cambios de los dos (los de seguridad de cada uno,
// mezclados en p.juntos.s: { alimento: sustituto | '' (se quita) }), así se cocina una vez lo que vale a los dos, y
// después los de esta persona (solo de gusto: «No lo quiero»). Los de los dos van marcados con `pareja`.
const cacheJuntos = new Map();
export function adaptarReceta(rec, p) {
  const j = p.juntos;
  if (!j || !j.r.has(rec.id)) return adaptar(rec.i, p, 'r:' + rec.id);
  const ck = rec.id + '|' + clavePrefs(p);
  if (cacheJuntos.has(ck)) return cacheJuntos.get(ck);
  const base = [], deLosDos = [];
  for (const [id, g] of rec.i) {
    if (!Object.prototype.hasOwnProperty.call(j.s, id)) { base.push([id, g]); continue; }
    const a = j.s[id] || null;
    deLosDos.push({ de: id, a, pareja: true });
    if (a) base.push([a, g]);
  }
  const ad = adaptar(base, p);
  const out = ad ? { i: ad.i, cambios: [...deLosDos, ...ad.cambios] } : null;
  if (cacheJuntos.size > 5000) cacheJuntos.clear();
  cacheJuntos.set(ck, out);
  return out;
}
export const adaptarComplemento = (c, p) => adaptar(c.i, p, 'c:' + c.id);

// ── Raciones con valores de cocina (C-NUT-MENU-3) ──
// Factor de ración acotado y gramos redondeados como se miden en casa: los huevos y las tortillas en unidades
// enteras; menos de 10 g al gramo; hasta 50 g de 5 en 5; hasta 200 g de 10 en 10; más, de 25 en 25.
export const FACTOR_MIN = 0.4, FACTOR_MAX = 1.8;
export const acotarFactor = f => Math.min(FACTOR_MAX, Math.max(FACTOR_MIN, Math.round(f * 20) / 20));
export function gramosCocina(id, g) {
  const a = ALIMENTOS[id];
  if (!a || g <= 0) return 0;
  if (a.compra.tipo === 'bas') return Math.max(0.1, Math.round(g * 10) / 10);
  if (a.ent) return Math.max(1, Math.round(g / a.ent)) * a.ent;
  if (g < 10) return Math.max(1, Math.round(g));
  if (g < 50) return Math.round(g / 5) * 5;
  if (g < 200) return Math.round(g / 10) * 10;
  return Math.round(g / 25) * 25;
}
export const escalar = (lista, f) => lista.map(([id, g]) => [id, gramosCocina(id, g * f)]);

// Notas de seguridad y etiquetado de un plato con estas preferencias (C-NUT-SEG-5, C-NUT-ALER-4).
function notasDe(rec, lista, p) {
  const n = [];
  if (p.embarazo && rec.yema) n.push('En el embarazo y la lactancia, el huevo bien cuajado: sin yema líquida ni revuelto jugoso.');
  for (const [id] of lista) {
    const a = ALIMENTOS[id];
    if (a && a.revisar) {
      const al = a.al.map(x => ALERGENOS[x].toLowerCase());
      n.push(`Revisa la etiqueta de «${a.n.toLowerCase()}»: según la marca puede llevar ${al.length > 1 ? al.slice(0, -1).join(', ') + ' o ' + al[al.length - 1] : al[0]}.`);
    }
  }
  return n;
}
const congelar = o => { Object.values(o).forEach(v => { if (v && typeof v === 'object' && !Object.isFrozen(v)) congelar(v); }); return Object.freeze(o); };
// Un plato del menú ({ r, f }) con estas preferencias: { receta, i (gramos ya redondeados), macros, cambios, notas }
// o null. Congelado: lo comparten todas las llamadas (caché), así que nadie puede cambiarlo por error.
const cachePlato = new Map();
export function plato(x, p) {
  const ck = x.r + '|' + x.f + '|' + clavePrefs(p);
  if (cachePlato.has(ck)) return cachePlato.get(ck);
  const rec = receta(x.r);
  const ad = rec && adaptarReceta(rec, p);
  let out = null;
  if (ad) {
    const i = escalar(ad.i, x.f);
    out = { receta: rec, i: i.map(([id, g]) => [id, g]), cambios: ad.cambios.map(c => ({ ...c })), macros: macros(i), notas: notasDe(rec, i, p) };
    congelar({ i: out.i, cambios: out.cambios, macros: out.macros, notas: out.notas });
    Object.freeze(out);
  }
  if (cachePlato.size > 20000) cachePlato.clear();
  cachePlato.set(ck, out);
  return out;
}
// Un complemento del menú ({ c, k }): unidades enteras de su ración.
export function extra(x, p) {
  const c = complemento(x.c);
  const ad = c && adaptarComplemento(c, p);
  if (!ad) return null;
  const i = ad.i.map(([id, g]) => [id, g * x.k]);
  return { complemento: c, i, macros: macros(i), cambios: ad.cambios };
}
