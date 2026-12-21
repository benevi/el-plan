// Área NUTRICIÓN · el puente con la IA para el menú de la semana (parte 3; docs/nutricion.md, C-NUT-IA-*).
// Solo en la versión completa: en la libre (js/modo.js) nunca se llama a /api y el menú es siempre el de reglas.
//
// menuSemana(S, op) monta el menú de la semana: pide a /api/entrenador (modo 'menu', en vivo como el entrenador:
// SSE, tramos de Netlify, cancelar) la propuesta de la IA, la pasa por el validador único (propuesta.js) y, si la IA
// no está, falla, se cancela o su propuesta no vale, devuelve el menú de reglas con `iaFallo` { motivo } para la nota
// «Menú hecho por la app porque…» (los textos salen de textoError(), nunca del mensaje crudo de una excepción).

import { llamarEnVivo, enLinea, textoError } from '../../nucleo/api.js';
import { esLibre } from '../../modo.js';
import { ex } from '../../reglas/catalogo.js';
import { datosNutricion, objetivosDiarios } from './energia.js';
import { montarSemana, prefsDeCtx } from './motor.js';
import { cuerpoMenu, menuConPropuesta } from './propuesta.js';
import { mascaraTupper } from './tupper.js';

export const iaMenuPosible = () => !esLibre();

// Lo mismo que menuDesdeEstado: el contexto del motor para esta semana (sin el menú viejo, para que sus cuidados no
// pasen al nuevo). `comunes`: con el menú para los dos, los platos que valen a los dos en comida y cena (C-NUT-JUNTOS);
// `ad`, los cambios de ingrediente de su versión para los dos (C-NUT-JUNTOS-10). Las noches de tupper de esta semana
// (C-NUT-TUPPER-1) salen del estado; `tupperComun`, las de la pareja en la cena común (C-NUT-JUNTOS-12), se suman.
export function contextoMenu(S, { semana, semilla = 0, comunes = null, ad = null, tupperComun = 0 }) {
  const objetivo = objetivosDiarios(datosNutricion(S));
  if (!objetivo.ok) return null;
  const nut = (S && S.nutricion) || {};
  const persona = S && S.persona && S.persona.nombre ? S.persona.nombre : (S && S.dueño) || '';
  const propio = mascaraTupper(nut, semana);
  const tupper = propio | (comunes ? tupperComun & 127 : 0);
  return { ...(tupper ? { tupper } : {}), ...(tupper !== propio ? { tupperPropio: propio } : {}), objetivo, nutricion: { ...nut, menu: null }, semana, semilla, anteriores: Array.isArray(nut.recientes) ? nut.recientes : [], persona, ...(comunes ? { comunes } : {}), ...(comunes && ad && Object.keys(ad).length ? { adJuntos: { s: ad, r: comunes } } : {}) };
}

// Qué tipo de día de entreno es cada uno de la semana, si hay plan de esta semana: solo el tipo (fuerza, suave,
// piscina o descanso) y la zona (pierna, torso o completo), nada de textos ni de salud.
const PIERNA = new Set(['cuadriceps', 'gluteo', 'isquios', 'gemelo']);
const TORSO = new Set(['pecho', 'espalda', 'hombro', 'biceps', 'triceps', 'antebrazo']);
export function entrenoDeLaSemana(S, semana) {
  const plan = S && S.plan;
  if (!plan || plan.semana !== semana || !Array.isArray(plan.dias)) return null;
  return [1, 2, 3, 4, 5, 6, 7].map(n => {
    const d = plan.dias.find(x => x && x.diaSemana === n);
    if (!d) return { tipo: 'descanso' };
    if (d.tipo === 'suave') return { tipo: 'suave' };
    if (d.lugar === 'piscina') return { tipo: 'piscina' };
    const m = (Array.isArray(d.ejercicios) ? d.ejercicios : []).filter(x => x && x.rol === 'principal').map(x => ex(x.id)).filter(Boolean).map(e => e.m[0]);
    const p = m.some(x => PIERNA.has(x)), t = m.some(x => TORSO.has(x));
    return { tipo: 'fuerza', ...(p || t ? { zona: p && t ? 'completo' : p ? 'pierna' : 'torso' } : {}) };
  });
}

// Huella de lo que decide el menú: preferencias (alergias, dieta, «no lo quiero», gustos, comidas), cuidados,
// objetivo, TCA y semana. Si cambia mientras la IA piensa (Perfil › Salud, una copia importada, otra pestaña…), lo
// que llegue se vuelve a validar con los datos de ahora antes de guardarlo (revalidar).
export function huellaMenu(S, semana) {
  const ctx = contextoMenu(S, { semana });
  if (!ctx) return '';
  const o = ctx.objetivo;
  return JSON.stringify({ semana, t: ctx.tupper || 0, p: prefsDeCtx(ctx), tca: ctx.nutricion.tca === true, o: [o.kcal, o.proteina, o.tolerancia || null, !!o.ocultarCifras, o.cuidados || null] });
}

// El menú final a partir de la respuesta de la IA (o null si no llegó) con el contexto de ahora.
function armar(ctx, propuesta, motivoFallo, huella) {
  const sinCifras = !!(ctx.objetivo && ctx.objetivo.ocultarCifras) || ctx.nutricion.tca === true;
  const base = { ok: true, objetivo: ctx.objetivo, propuesta: propuesta || null, huella };
  const reglas = motivo => {
    const menu = montarSemana(ctx);
    if (motivo && !esLibre()) menu.iaFallo = { motivo };
    return { ...base, menu, motivo };
  };
  if (!propuesta) return reglas(motivoFallo);
  const v = menuConPropuesta(ctx, propuesta, { sinCifras });
  if (v.fuente !== 'ia') return { ...base, menu: { ...v.menu, iaFallo: { motivo: v.motivo } }, motivo: v.motivo };
  return { ...base, menu: v.menu, motivo: '' };
}

// Vuelve a montar lo que devolvió menuSemana con los datos de ahora (la misma propuesta de la IA o, si no la hubo,
// las reglas con el mismo motivo).
export function revalidar(S, { semana, semilla = 0, comunes = null, ad = null, tupperComun = 0 }, r) {
  const ctx = contextoMenu(S, { semana, semilla, comunes, ad, tupperComun });
  if (!ctx) return { ok: false };
  return armar(ctx, r && r.propuesta, (r && r.motivo) || '', huellaMenu(S, semana));
}

// Devuelve { ok: false } (faltan datos) o { ok: true, menu, objetivo, motivo } con el menú listo para guardar
// (fuente 'ia' y sus notas, o el de reglas con iaFallo). op: { semana, semilla, signal, alProgreso, conIA, comunes }
// (con `comunes`, la IA elige la comida y la cena solo entre los platos que valen a los dos; C-NUT-JUNTOS-4).
export async function menuSemana(S, { semana, semilla = 0, signal, alProgreso, conIA = true, comunes = null, ad = null, tupperComun = 0 } = {}) {
  const ctx = contextoMenu(S, { semana, semilla, comunes, ad, tupperComun });
  if (!ctx) return { ok: false };
  // La huella, de cuando se pide: el estado puede cambiar (en el mismo objeto) mientras la IA piensa.
  const huella = huellaMenu(S, semana);
  if (!conIA || esLibre()) return armar(ctx, null, '', huella);
  if (!(S.ajustes && S.ajustes.codigo)) return armar(ctx, null, 'no has puesto el código de acceso', huella);
  if (!enLinea()) return armar(ctx, null, 'no hay conexión con el servidor', huella);
  const cuerpo = cuerpoMenu(ctx, { entreno: entrenoDeLaSemana(S, semana) });
  let r;
  try {
    r = await llamarEnVivo('entrenador', cuerpo, { signal, alProgreso });
  } catch (e) {
    return armar(ctx, null, textoError(e), huella);
  }
  if (!r || !r.menu || typeof r.menu !== 'object') return armar(ctx, null, 'la IA no propuso un menú válido', huella);
  return armar(ctx, r.menu, '', huella);
}
