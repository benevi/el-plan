// Área NUTRICIÓN · forma de S.nutricion y su normalizador (docs/nutricion.md, C-NUT-DATOS-2).
// Es opcional: si no está, la persona aún no ha configurado la nutrición. La forma de pipos4 no cambia.
//
// S.nutricion = {
//   v: 1,                        // versión de esta forma (lo que no la lleve, p. ej. restos de la app anterior, se descarta)
//   activo: bool,                // la persona usa la nutrición
//   comidas: 3 | 4 | 5,          // desayuno, comida y cena (+ merienda) (+ media mañana)
//   dieta: 'omnivora' | 'vegetariana' | 'vegana', sinLactosa: bool,
//   alergias: [código de ALERGENOS], evitar: [idAlimento],   // «no lo quiero» por ingrediente
//   gustos: { idReceta: 'gusta' | 'nogusta' | 'rechazo' },
//   lactancia?: true, renal?: true, tca?: true,               // preguntas de seguridad opcionales (C-NUT-SEG)
//   semilla: entero,             // «otro menú» para la misma semana
//   recientes: [idReceta],       // las del menú anterior, para rotar (C-NUT-VAR-3)
//   menu: { semana, creado, semilla, comidas, objetivo: { kcal, proteina, grasa, hidratos },
//           dias: [7 × { comida: { platos: [{ r, f }], extras: [{ c, k }] } }], avisos?,
//           seg?: [motivo] } | null,         // motivos de seguridad con que se montó (si cambian, se rehace)
//   compra?: { semana, tachados: [idAlimento] },  // lo tachado en la lista de la compra de esa semana (pantallas)
//   desdeComida?: ['diabetes']    // lo que marcó Comida en Perfil › Salud (para quitarlo si se desmarca aquí)
// }
// Los ids de recetas y complementos se validan solo por forma (^[\w-]+$): si alguno ya no existe en el recetario,
// el motor lo salta al usarlo (recetario.js devuelve null). Así el arranque no carga el recetario entero.

import { ALERGENOS } from '../../datos/alimentos.js';

export const VERSION_NUTRICION = 1;
const COMIDAS = { 3: ['desayuno', 'comida', 'cena'], 4: ['desayuno', 'comida', 'merienda', 'cena'], 5: ['desayuno', 'mediamanana', 'comida', 'merienda', 'cena'] };
const DIETAS = ['omnivora', 'vegetariana', 'vegana'];
const GUSTOS = ['gusta', 'nogusta', 'rechazo'];
const MOTIVOS_SEG = ['embarazo', 'lactancia', 'diabetes', 'renal', 'tca', 'menor', 'imc']; // los de energia.js
const PROHIBIDAS = new Set(['__proto__', 'constructor', 'prototype']);
const esObjeto = x => !!x && typeof x === 'object' && !Array.isArray(x);
const idValido = v => typeof v === 'string' && v.length > 0 && v.length <= 80 && /^[\w-]+$/.test(v) && !PROHIBIDAS.has(v);
const num = (v, min, max, def, entero = false) => {
  if (typeof v !== 'number' || !Number.isFinite(v)) return def;
  if (entero) v = Math.round(v);
  return Math.min(max, Math.max(min, v));
};
const lista = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);
const fechaISO = v => (typeof v === 'string' && v.length <= 40 && /^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null);
// eslint-disable-next-line no-control-regex
const texto = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim().slice(0, max) : '');

export function nutricionVacia() {
  return { v: VERSION_NUTRICION, activo: false, comidas: 4, dieta: 'omnivora', sinLactosa: false, alergias: [], evitar: [], gustos: {}, semilla: 0, recientes: [], menu: null };
}

function comidaMenu(cm) {
  if (!esObjeto(cm)) return { platos: [], extras: [] };
  return {
    platos: lista(cm.platos, 3).filter(x => esObjeto(x) && idValido(x.r)).map(x => ({ r: x.r, f: Math.round(num(x.f, 0.5, 1.8, 1) * 100) / 100 })),
    extras: lista(cm.extras, 8).filter(x => esObjeto(x) && idValido(x.c)).map(x => ({ c: x.c, k: num(x.k, 1, 3, 1, true) })),
  };
}
export function normalizarMenu(m) {
  if (!esObjeto(m) || typeof m.semana !== 'string' || !/^\d{4}-W\d{2}$/.test(m.semana)) return null;
  const n = Array.isArray(m.comidas) ? m.comidas.length : 0;
  const comidas = COMIDAS[n] && COMIDAS[n].every((c, i) => m.comidas[i] === c) ? COMIDAS[n] : null;
  if (!comidas || !Array.isArray(m.dias) || m.dias.length !== 7) return null;
  const o = esObjeto(m.objetivo) ? m.objetivo : {};
  const out = {
    semana: m.semana, creado: fechaISO(m.creado) || new Date().toISOString(), semilla: num(m.semilla, 0, 1e6, 0, true), comidas: [...comidas],
    objetivo: { kcal: num(o.kcal, 0, 9000, 0, true), proteina: num(o.proteina, 0, 600, 0, true), grasa: num(o.grasa, 0, 600, 0, true), hidratos: num(o.hidratos, 0, 1500, 0, true) },
    dias: m.dias.map(d => Object.fromEntries(comidas.map(c => [c, comidaMenu(esObjeto(d) ? d[c] : null)]))),
  };
  const avisos = lista(m.avisos, 5).map(t => texto(t, 400)).filter(Boolean);
  if (avisos.length) out.avisos = avisos;
  if (Array.isArray(m.seg)) out.seg = MOTIVOS_SEG.filter(k => m.seg.includes(k));
  return out;
}

// Devuelve la nutrición normalizada o null (si no es de esta forma: se descarta entera).
export function normalizarNutricion(x) {
  if (!esObjeto(x) || x.v !== VERSION_NUTRICION) return null;
  const gustos = {};
  if (esObjeto(x.gustos)) for (const [k, g] of Object.entries(x.gustos).slice(0, 500)) if (idValido(k) && GUSTOS.includes(g)) gustos[k] = g;
  const out = {
    v: VERSION_NUTRICION,
    activo: x.activo === true,
    comidas: [3, 4, 5].includes(x.comidas) ? x.comidas : 4,
    dieta: DIETAS.includes(x.dieta) ? x.dieta : 'omnivora',
    sinLactosa: x.sinLactosa === true,
    alergias: [...new Set(lista(x.alergias, 20).filter(a => typeof a === 'string' && Object.prototype.hasOwnProperty.call(ALERGENOS, a)))].sort(),
    evitar: [...new Set(lista(x.evitar, 100).filter(idValido))].sort(),
    gustos,
    semilla: num(x.semilla, 0, 1e6, 0, true),
    recientes: [...new Set(lista(x.recientes, 80).filter(idValido))],
    menu: normalizarMenu(x.menu),
  };
  for (const k of ['lactancia', 'renal', 'tca']) if (x[k] === true) out[k] = true;
  // Lista de la compra: lo tachado y de qué semana (las pantallas solo lo usan si es la de ahora).
  if (esObjeto(x.compra) && typeof x.compra.semana === 'string' && /^\d{4}-W\d{2}$/.test(x.compra.semana)) {
    out.compra = { semana: x.compra.semana, tachados: [...new Set(lista(x.compra.tachados, 300).filter(idValido))].sort() };
  }
  if (Array.isArray(x.desdeComida) && x.desdeComida.includes('diabetes')) out.desdeComida = ['diabetes'];
  return out;
}
