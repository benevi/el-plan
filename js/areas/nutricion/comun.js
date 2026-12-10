// Área NUTRICIÓN · el menú para los dos (docs/nutricion.md, C-NUT-JUNTOS-*). Funciones PURAS, sin red ni estado:
// la sincronización va en juntos.js y usa el mismo emparejamiento y el mismo documento cifrado que «Entrenar juntos».
//
// Con la pareja emparejada, la COMIDA y la CENA de la semana llevan los mismos platos para los dos (se cocina una
// vez); cada móvil pone sus raciones. El desayuno, la media mañana y la merienda siguen siendo de cada uno.
//
// - Lo que publica cada móvil (C-NUT-JUNTOS-2): los ids de SUS candidatas de comida y cena (ya sin alergias, dieta,
//   «no lo quiero», platos rechazados ni cuidados de salud), en códigos cortos, más la semana, la «vuelta» (otro menú),
//   los platos comunes que su validador ha rechazado y, si su IA eligió, los platos comunes que eligió. Nada de salud,
//   cifras, pesos ni el motivo por el que falta una receta.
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
import { candidatas, restringir, preferencias, montarSemana, clase, FRECUENCIA, PROCESADA_HIPERTENSION } from './motor.js';
import { menuConPropuesta } from './propuesta.js';
import { huella } from '../../reglas/juntos.js';

export const VERSION_MENU_JUNTOS = 1;
const SEMANA = /^\d{4}-W\d{2}$/;
const PRINCIPALES = ['comida', 'cena'];

// ── Códigos cortos de receta ──
// 5 símbolos en base 36 (FNV-1a del id): el documento cifrado tiene un tope de 4096 caracteres y los ids enteros de
// las 134 recetas de comida y cena no caben. Un código que este móvil no conoce (otra versión del recetario) se ignora:
// esa receta no entra en la intersección. Una prueba vigila que no haya dos recetas con el mismo código.
export const LARGO_COD = 5;
export function codigoReceta(id) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 60466176).toString(36).padStart(LARGO_COD, '0');
}
const POR_CODIGO = new Map(RECETAS.map(r => [codigoReceta(r.id), r.id]));
const COD = /^[0-9a-z]+$/;
export const empaquetar = ids => [...new Set(ids)].map(codigoReceta).sort().join('');
export function desempaquetar(t, max = 400) {
  if (typeof t !== 'string' || t.length % LARGO_COD || t.length > max * LARGO_COD || !COD.test(t)) return [];
  const out = new Set();
  for (let i = 0; i < t.length; i += LARGO_COD) { const id = POR_CODIGO.get(t.slice(i, i + LARGO_COD)); if (id) out.add(id); }
  return [...out].sort();
}
// Platos de comida y cena de la semana: 7 × { comida: [ids], cena: [ids] } ↔ 7 textos «códigos de la comida|de la cena».
const codigos = ids => ids.map(codigoReceta).join('');
export const empaquetarPlatos = platos => platos.map(d => `${codigos(d.comida || [])}|${codigos(d.cena || [])}`);
function desempaquetarPlatos(l) {
  if (!Array.isArray(l) || l.length !== 7) return null;
  const leer = t => { if (typeof t !== 'string' || !t || t.length > 3 * LARGO_COD || t.length % LARGO_COD || !COD.test(t)) return null; const ids = []; for (let i = 0; i < t.length; i += LARGO_COD) { const id = POR_CODIGO.get(t.slice(i, i + LARGO_COD)); if (!id) return null; ids.push(id); } return ids; };
  const out = [];
  for (const x of l) {
    if (typeof x !== 'string') return null;
    const [a, b, ...resto] = x.split('|');
    const comida = leer(a), cena = leer(b);
    if (resto.length || !comida || !cena) return null;
    out.push({ comida, cena });
  }
  return out;
}

// ── Lo que publica un móvil (C-NUT-JUNTOS-2) ──
// Sus candidatas de comida y cena: las mismas que el motor le dejaría usar (alergias, dieta, sin lactosa o gluten, «no
// lo quiero», platos rechazados, embarazo, tensión alta y riñón). `p`: preferencias del motor (preferencias(S)).
export function idsPublicables(p) {
  const cand = candidatas(p);
  return [...new Set(PRINCIPALES.flatMap(c => cand[c].map(x => x.rec.id)))].sort();
}
// Lo que llega del otro móvil es un dato no fiable: forma estricta, sin claves desconocidas.
// { v: 1, semana, ids: 'códigos', vuelta, no: [huellas rechazadas], ia?: { base, p: [7 × 'códigos|códigos'] } }
export function normalizarMenuJuntos(x) {
  if (!x || typeof x !== 'object' || Array.isArray(x) || x.v !== VERSION_MENU_JUNTOS || typeof x.semana !== 'string' || !SEMANA.test(x.semana)) return null;
  const ids = desempaquetar(x.ids);
  const out = {
    v: VERSION_MENU_JUNTOS, semana: x.semana, ids,
    vuelta: Number.isInteger(x.vuelta) && x.vuelta >= 0 && x.vuelta <= 1000 ? x.vuelta : 0,
    no: [...new Set((Array.isArray(x.no) ? x.no : []).filter(h => typeof h === 'string' && /^[0-9a-z]{1,16}$/.test(h)))].slice(0, 12),
  };
  if (x.ia && typeof x.ia === 'object' && typeof x.ia.base === 'string' && /^[0-9a-z]{1,16}$/.test(x.ia.base)) {
    const platos = desempaquetarPlatos(x.ia.p);
    if (platos) out.ia = { base: x.ia.base, platos };
  }
  return out;
}
// La forma que se publica (lo contrario de normalizarMenuJuntos).
export function publicacion({ semana, ids, vuelta = 0, no = [], ia = null }) {
  return { v: VERSION_MENU_JUNTOS, semana, ids: empaquetar(ids), vuelta, no: no.slice(-12), ...(ia ? { ia: { base: ia.base, p: empaquetarPlatos(ia.platos) } } : {}) };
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

let candNeutras = null;
function infoNeutra(comunes) {
  if (!candNeutras) candNeutras = candidatas(PREFS_NEUTRAS);
  const cand = restringir(candNeutras, comunes);
  return Object.fromEntries(PRINCIPALES.map(c => [c, new Map(cand[c].map(x => [x.rec.id, x]))]));
}

// ¿Valen estos platos comunes para la semana de los dos? Solo ids de la intersección y de su comida; plato único o
// primero y segundo; sin repetir en la semana; como mucho un plato con huevo al día; comida y cena sin la misma clase
// ni familia; y las frecuencias de C-NUT-FREC-1 con los máximos más estrictos (procesada ≤ 1). El pescado y el azul
// solo se exigen si la intersección los tiene.
export function cumpleComun(platos, comunes) {
  if (!Array.isArray(platos) || platos.length !== 7) return false;
  const info = infoNeutra(comunes);
  const usadas = new Set();
  const f = { legumbre: 0, pescado: 0, azul: 0, carne: 0, carneRoja: 0, procesada: 0, huevo: 0 };
  for (const d of platos) {
    const xsDe = {};
    for (const c of PRINCIPALES) {
      const ids = d && d[c];
      if (!Array.isArray(ids) || !ids.length || ids.length > 2) return false;
      const xs = ids.map(id => info[c].get(id));
      if (xs.some(x => !x)) return false;
      if (xs.length === 1 ? xs[0].rec.pl !== 'unico' : !(xs[0].rec.pl === 'primero' && xs[1].rec.pl === 'segundo')) return false;
      for (const x of xs) { if (usadas.has(x.rec.id)) return false; usadas.add(x.rec.id); }
      xsDe[c] = xs;
    }
    const todos = [...xsDe.comida, ...xsDe.cena];
    if (todos.filter(x => x.huevo).length > 1) return false;
    const a = catPrincipal(xsDe.comida), b = catPrincipal(xsDe.cena);
    if (a && b && clase(a) === clase(b)) return false;
    const fams = new Set(xsDe.comida.map(x => x.fam).filter(Boolean));
    if (xsDe.cena.some(x => x.fam && fams.has(x.fam))) return false;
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
  if (f.legumbre < FRECUENCIA.legumbre[0]) return false;
  if ((hay('pescado-blanco') || hay('pescado-azul') || hay('marisco')) && f.pescado < FRECUENCIA.pescado[0]) return false;
  if (hay('pescado-azul') && f.azul < FRECUENCIA.azul[0]) return false;
  return f.pescado <= FRECUENCIA.pescado[1] && f.azul <= FRECUENCIA.azul[1] && f.carne <= FRECUENCIA.carne[1]
    && f.carneRoja <= FRECUENCIA.carneRoja[1] && f.procesada <= PROCESADA_HIPERTENSION && f.huevo <= FRECUENCIA.huevo[1];
}

// La elección por reglas: el motor de siempre con el objetivo neutro, 3 comidas y solo la intersección en comida y
// cena. El reparto de la semana (C-NUT-FREC-2) es el de la dieta que admite la intersección: se prueba con todo, luego
// vegetariana y luego vegana (sin carne ni pescado en la intersección, el de «con todo» lo llenaría de legumbre), y se
// queda la primera que cumple. Con menos platos que de costumbre el motor no siempre llega a todo a la primera (avisa,
// C-NUT-MENU-6): se prueban hasta INTENTOS semillas derivadas, siempre en el mismo orden. Determinista (misma
// intersección, semana y semilla → mismos platos). null si no se puede.
export const INTENTOS = 10;
const memoReglas = new Map();
export function eleccionReglas(comunes, semana, semilla) {
  const k = `${semana}|${semilla}|${comunes.join(',')}`;
  if (memoReglas.has(k)) return memoReglas.get(k);
  let platos = null;
  const info = infoNeutra(comunes);
  const conCarneOPescado = PRINCIPALES.some(c => [...info[c].values()].some(x => esCarne(x.grupos) || esPescado(x.grupos)));
  const dietas = conCarneOPescado ? ['omnivora', 'vegetariana', 'vegana'] : ['vegetariana', 'vegana'];
  fuera: for (const dieta of dietas) {
    for (let i = 0; i < INTENTOS; i++) {
      try {
        const m = montarSemana({ objetivo: NEUTRO, nutricion: { comidas: 3, dieta }, semana, semilla: (semilla + i * 7919) % 1e9, anteriores: [], comunes });
        const x = m.dias.map(d => ({ comida: d.comida.platos.map(y => y.r), cena: d.cena.platos.map(y => y.r) }));
        if (cumpleComun(x, comunes)) { platos = x; break fuera; }
      } catch { break; /* con esta dieta no hay platos: la siguiente */ }
    }
  }
  if (memoReglas.size > 20) memoReglas.clear();
  memoReglas.set(k, platos);
  return platos;
}

// Huella de una base (la intersección, la semana y la vuelta) y de unos platos comunes sobre ella.
export const huellaBase = (semana, vuelta, comunes) => huella(['menu', semana, vuelta, comunes]);
export const huellaPlatos = (base, platos) => huella([base, platos.map(d => [d.comida, d.cena])]);

// Lo de un móvil que vale para esta semana: de esta semana, todo; de otra (aún no ha abierto Comida esta semana, o
// va con otra hora), solo sus candidatas, como supuestas (sin vuelta, rechazos ni elección de la IA).
function deLaSemana(x, semana) {
  const n = normalizarMenuJuntos(x);
  if (!n) return null;
  return n.semana === semana ? { ...n, supuesta: false } : { ...n, vuelta: 0, no: [], ia: undefined, supuesta: true };
}

// ── La resolución (simétrica: f(a, b) = f(b, a)) ──
// a, b: lo publicado por cada móvil (en la forma de publicacion()). semilla: la de la pareja (sale del código).
// Devuelve { estado: 'ok', comun: { huella, platos, fuente: 'ia' | 'reglas' }, comunes, base, vuelta, supuesta }
// o { estado: 'esperando' | 'pocos' | 'rechazado', … } (cada uno con su menú).
export const MIN_COMUNES = 14;
export function resolverComun(a, b, semana, semilla = 0) {
  const A = deLaSemana(a, semana), B = deLaSemana(b, semana);
  if (!A || !B) return { estado: 'esperando' };
  const enB = new Set(B.ids);
  const comunes = A.ids.filter(id => enB.has(id));
  const vuelta = Math.max(A.vuelta, B.vuelta);
  const base = huellaBase(semana, vuelta, comunes);
  const fuera = { comunes, base, vuelta, supuesta: A.supuesta || B.supuesta };
  if (comunes.length < MIN_COMUNES) return { estado: 'pocos', ...fuera };
  const no = new Set([...A.no, ...B.no]);
  // Primero lo que eligió una IA para esta misma base (si hay dos, la de huella menor); después, las reglas.
  const deIA = [A.ia, B.ia].filter(x => x && x.base === base).map(x => ({ platos: x.platos, fuente: 'ia', huella: huellaPlatos(base, x.platos) }))
    .sort((x, y) => (x.huella < y.huella ? -1 : x.huella > y.huella ? 1 : 0));
  let rechazado = false;
  const probar = op => {
    if (!op || !op.platos) return null;
    if (no.has(op.huella)) { rechazado = true; return null; }
    return cumpleComun(op.platos, comunes) ? op : null;
  };
  for (const op of deIA) { const ok = probar(op); if (ok) return { estado: 'ok', comun: ok, ...fuera }; }
  const platos = eleccionReglas(comunes, semana, (semilla + vuelta) % 1e9);
  const ok = probar(platos && { platos, fuente: 'reglas', huella: huellaPlatos(base, platos) });
  if (ok) return { estado: 'ok', comun: ok, ...fuera };
  return { estado: rechazado ? 'rechazado' : 'pocos', ...fuera };
}

// ── El menú de cada uno con los platos comunes (C-NUT-JUNTOS-5) ──
// ctx: el de montarSemana para ESTA persona (con `comunes`). comun: el de resolverComun. propuesta: lo que propuso su
// IA para el resto de comidas (o null: las reglas). Pasa por su validador con la comida y la cena fijas y pone sus
// raciones (racionarSemana). Devuelve { ok: true, menu } o { ok: false, motivo } (esta persona rechaza esos platos).
export function menuDeComun(ctx, comun, propuesta = null, { sinCifras = false } = {}) {
  const deIA = propuesta && Array.isArray(propuesta.dias) ? propuesta.dias : [];
  const dias = comun.platos.map((d, i) => {
    const suyo = deIA.find(x => x && x.dia === i + 1);
    const resto = (suyo && Array.isArray(suyo.comidas) ? suyo.comidas : []).filter(x => x && !PRINCIPALES.includes(x.comida));
    return { dia: i + 1, nota: suyo ? suyo.nota : '', comidas: [...resto, { comida: 'comida', platos: d.comida }, { comida: 'cena', platos: d.cena }] };
  });
  const v = menuConPropuesta(ctx, { resumen: propuesta ? propuesta.resumen : '', dias }, { sinCifras, fijos: PRINCIPALES });
  if (v.fuente !== 'ia') return { ok: false, motivo: v.motivo };
  const menu = v.menu;
  if (!propuesta) { delete menu.fuente; delete menu.ia; }
  menu.juntos = { h: comun.huella, f: comun.platos.map(d => `${d.comida.join(',')}|${d.cena.join(',')}`), ...(comun.fuente === 'ia' ? { ia: true } : {}) };
  return { ok: true, menu };
}
// Los platos de comida y cena de un menú (para publicar la elección de la IA).
export const platosPrincipales = menu => menu.dias.map(d => ({ comida: d.comida.platos.map(x => x.r), cena: d.cena.platos.map(x => x.r) }));
// ¿Es común este hueco del menú? (la marca de la pantalla; si la persona lo cambió a mano, ya no lo es).
export function esComun(menu, d, c) {
  if (!menu || !menu.juntos || !PRINCIPALES.includes(c) || !menu.dias[d] || !menu.dias[d][c]) return false;
  const [a, b] = String(menu.juntos.f[d] || '').split('|');
  return menu.dias[d][c].platos.map(x => x.r).join(',') === (c === 'comida' ? a : b);
}
