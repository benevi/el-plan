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
//   tupper: { activo, dias: [0-6], frecuencia: 'semanal' | 'alterna', ancla?: 'YYYY-Www', toca?: bool },  // cenas en
//                                // tupper (C-NUT-TUPPER-1; tupper.js). Sin el campo (datos de antes), desactivado.
//   lactancia?: bool,            // true: da el pecho; false: dicho expresamente que no (C-NUT-SEG-2, posparto)
//   renal?: true, tca?: true,    // preguntas de seguridad opcionales (C-NUT-SEG)
//   semilla: entero,             // «otro menú» para la misma semana
//   recientes: [idReceta],       // las del menú anterior, para rotar (C-NUT-VAR-3)
//   menu: { semana, creado, semilla, comidas, objetivo: { kcal, proteina, grasa, hidratos },
//           seg: ['embarazo' | 'hipertension' | 'renal'],   // cuidados con que se montó (C-NUT-SEG-5/7/8)
//           tupper?: 1-127,       // noches cuya cena se montó apta para tupper (bit d = día d; C-NUT-TUPPER-3)
//           dias: [7 × { comida: { platos: [{ r, f }], extras: [{ c, k }] } }],
//           avisos?: [{ tipo: 'seguridad' | 'objetivo' | 'frecuencia' | 'variedad', texto }],
//           motivos?: [motivo],   // motivos de C-NUT-SEG-2 con que se montó (pantallas: si cambian, se rehace)
//           fuente?: 'ia',        // lo eligió la IA (parte 3, C-NUT-IA); sin ella, las reglas
//           ia?: { firmas: [7 × 'idReceta,…'], resumen?, dias?: [7 × nota], ajustados? },  // notas de la IA y los platos
//                                  // para los que se escribieron (si el día cambia, su nota ya no se enseña)
//           iaFallo?: { motivo },   // lo hizo la app aunque se pidió a la IA: «… porque {motivo}»
//           juntos?: { h, f: [7 × 'ids de la comida|ids de la cena'], ia?, a? } } | null,   // menú para los dos
//                                  // (C-NUT-JUNTOS-8): huella de los platos comunes con que se montó y cuáles eran
//   compra?: { semana, tachados: [idAlimento] },  // lo tachado en la lista de la compra de esa semana (pantallas)
//   compraExtra?: [{ id, t, hecho?: 'YYYY-Www' }],  // «Otras cosas» apuntadas a mano en la lista (apuntes.js, C-NUT-COMPRA-4)
//   desdeComida?: ['diabetes']    // lo que marcó Comida en Perfil › Salud (para quitarlo si se desmarca aquí)
// }
// Los ids de recetas y complementos se validan solo por forma (^[\w-]+$): si alguno ya no existe en el recetario,
// el motor lo salta al usarlo (recetario.js devuelve null). Así el arranque no carga el recetario entero.

import { ALERGENOS } from '../../datos/constantes.js';
import { normalizarTupper, tupperVacio } from './tupper.js';
import { normalizarApuntes } from './apuntes.js';

export const VERSION_NUTRICION = 1;
const COMIDAS = { 3: ['desayuno', 'comida', 'cena'], 4: ['desayuno', 'comida', 'merienda', 'cena'], 5: ['desayuno', 'mediamanana', 'comida', 'merienda', 'cena'] };
const DIETAS = ['omnivora', 'vegetariana', 'vegana'];
const GUSTOS = ['gusta', 'nogusta', 'rechazo'];
const CUIDADOS = ['embarazo', 'hipertension', 'renal'];
const TIPOS_AVISO = ['seguridad', 'objetivo', 'frecuencia', 'variedad'];
// Motivos de seguridad del objetivo (energia.js, C-NUT-SEG-2), en su orden.
const MOTIVOS_SEG = ['embarazo', 'lactancia', 'diabetes', 'renal', 'tca', 'posparto', 'menor', 'imc'];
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

// Perfil › Salud cambió la diabetes a mano: la marca `desdeComida` (la puso Comida) ya no vale, así que desmarcarla
// en Comida no la quitará de Perfil (sería borrar un dato que la persona puso ella misma).
export function diabetesTocadaEnPerfil(S) {
  if (S && S.nutricion && Array.isArray(S.nutricion.desdeComida)) delete S.nutricion.desdeComida;
}

export function nutricionVacia() {
  return { v: VERSION_NUTRICION, activo: false, comidas: 4, dieta: 'omnivora', sinLactosa: false, alergias: [], evitar: [], gustos: {}, tupper: tupperVacio(), semilla: 0, recientes: [], menu: null };
}

function comidaMenu(cm) {
  if (!esObjeto(cm)) return { platos: [], extras: [] };
  return {
    platos: lista(cm.platos, 3).filter(x => esObjeto(x) && idValido(x.r)).map(x => ({ r: x.r, f: Math.round(num(x.f, 0.3, 1.8, 1) * 100) / 100 /* FACTOR_MIN_RENAL (motor.js) y FACTOR_MAX */ })),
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
    seg: [...new Set(lista(m.seg, 5).filter(c => CUIDADOS.includes(c)))].sort(),
    dias: m.dias.map(d => Object.fromEntries(comidas.map(c => [c, comidaMenu(esObjeto(d) ? d[c] : null)]))),
  };
  // Avisos con tipo; un texto suelto (menús guardados antes de los tipos) pasa como aviso de objetivo.
  const avisos = lista(m.avisos, 6)
    .map(a => (typeof a === 'string' ? { tipo: 'objetivo', texto: a } : a))
    .filter(a => esObjeto(a) && TIPOS_AVISO.includes(a.tipo))
    .map(a => ({ tipo: a.tipo, texto: texto(a.texto, 400) }))
    .filter(a => a.texto);
  if (avisos.length) out.avisos = avisos;
  // Cenas en tupper (C-NUT-TUPPER-3): la máscara con que se montó; sin ella, ninguna.
  if (Number.isInteger(m.tupper) && m.tupper > 0 && m.tupper < 128) out.tupper = m.tupper;
  if (Array.isArray(m.motivos)) out.motivos = MOTIVOS_SEG.filter(k => m.motivos.includes(k));
  // La IA (parte 3): quién lo hizo, sus notas con los platos para los que se escribieron, o por qué lo hizo la app.
  if (m.fuente === 'ia') out.fuente = 'ia';
  if (esObjeto(m.ia) && Array.isArray(m.ia.firmas) && m.ia.firmas.length === 7) {
    const ia = { firmas: m.ia.firmas.map(f => (typeof f === 'string' && f.length <= 600 && /^[\w,-]*$/.test(f) ? f : '')) };
    const resumen = texto(m.ia.resumen, 400);
    if (resumen) ia.resumen = resumen;
    if (Array.isArray(m.ia.dias) && m.ia.dias.length === 7) { const dias = m.ia.dias.map(t => texto(t, 300)); if (dias.some(Boolean)) ia.dias = dias; }
    const aj = num(m.ia.ajustados, 0, 40, 0, true);
    if (aj) ia.ajustados = aj;
    out.ia = ia;
  }
  if (esObjeto(m.iaFallo)) { const motivo = texto(m.iaFallo.motivo, 200); if (motivo) out.iaFallo = { motivo }; }
  // Menú para los dos (C-NUT-JUNTOS-8): la huella de los platos comunes con que se montó y sus ids por día (comida|cena).
  if (esObjeto(m.juntos) && typeof m.juntos.h === 'string' && /^[0-9a-z]{1,16}$/.test(m.juntos.h) && Array.isArray(m.juntos.f) && m.juntos.f.length === 7
    && m.juntos.f.every(f => typeof f === 'string' && f.length <= 400 && /^[\w,-]*\|[\w,-]*$/.test(f))) {
    // `a`: la versión para los dos (C-NUT-JUNTOS-10), { alimento: sustituto | '' }. Solo la forma: un id que no
    // existe deja el plato sin receta válida (plato() da null) y el menú se rehace.
    const ID = /^[a-z0-9-]{1,40}$/;
    const a = esObjeto(m.juntos.a) ? Object.entries(m.juntos.a).filter(([de, x]) => ID.test(de) && typeof x === 'string' && (x === '' || ID.test(x))).slice(0, 60) : [];
    out.juntos = { h: m.juntos.h, f: [...m.juntos.f], ...(m.juntos.ia === true ? { ia: true } : {}), ...(a.length ? { a: Object.fromEntries(a) } : {}) };
  }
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
    // Cenas en tupper (C-NUT-TUPPER-1): siempre presente; sin el campo (datos de antes), desactivado.
    tupper: normalizarTupper(x.tupper),
    semilla: num(x.semilla, 0, 1e6, 0, true),
    recientes: [...new Set(lista(x.recientes, 80).filter(idValido))],
    menu: normalizarMenu(x.menu),
  };
  if (typeof x.lactancia === 'boolean') out.lactancia = x.lactancia;
  for (const k of ['renal', 'tca']) if (x[k] === true) out[k] = true;
  // Lista de la compra: lo tachado y de qué semana (las pantallas solo lo usan si es la de ahora).
  if (esObjeto(x.compra) && typeof x.compra.semana === 'string' && /^\d{4}-W\d{2}$/.test(x.compra.semana)) {
    out.compra = { semana: x.compra.semana, tachados: [...new Set(lista(x.compra.tachados, 300).filter(idValido))].sort() };
  }
  // «Otras cosas» de la lista (C-NUT-COMPRA-4): solo si hay alguna.
  const apuntes = normalizarApuntes(x.compraExtra, out.menu ? out.menu.semana : null);
  if (apuntes.length) out.compraExtra = apuntes;
  if (Array.isArray(x.desdeComida) && x.desdeComida.includes('diabetes')) out.desdeComida = ['diabetes'];
  return out;
}
