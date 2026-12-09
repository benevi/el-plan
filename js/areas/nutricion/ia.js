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
import { montarSemana } from './motor.js';
import { cuerpoMenu, menuConPropuesta } from './propuesta.js';

export const iaMenuPosible = () => !esLibre();

// Lo mismo que menuDesdeEstado: el contexto del motor para esta semana (sin el menú viejo, para que sus cuidados no
// pasen al nuevo).
export function contextoMenu(S, { semana, semilla = 0 }) {
  const objetivo = objetivosDiarios(datosNutricion(S));
  if (!objetivo.ok) return null;
  const nut = (S && S.nutricion) || {};
  const persona = S && S.persona && S.persona.nombre ? S.persona.nombre : (S && S.dueño) || '';
  return { objetivo, nutricion: { ...nut, menu: null }, semana, semilla, anteriores: Array.isArray(nut.recientes) ? nut.recientes : [], persona };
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

// Devuelve { ok: false } (faltan datos) o { ok: true, menu, objetivo, motivo } con el menú listo para guardar
// (fuente 'ia' y sus notas, o el de reglas con iaFallo). op: { semana, semilla, signal, alProgreso, conIA }.
export async function menuSemana(S, { semana, semilla = 0, signal, alProgreso, conIA = true } = {}) {
  const ctx = contextoMenu(S, { semana, semilla });
  if (!ctx) return { ok: false };
  const reglas = motivo => {
    const menu = montarSemana(ctx);
    if (motivo && !esLibre()) menu.iaFallo = { motivo };
    return { ok: true, menu, objetivo: ctx.objetivo, motivo };
  };
  if (!conIA || esLibre()) return reglas('');
  if (!(S.ajustes && S.ajustes.codigo)) return reglas('no has puesto el código de acceso');
  if (!enLinea()) return reglas('no hay conexión con el servidor');
  const cuerpo = cuerpoMenu(ctx, { entreno: entrenoDeLaSemana(S, semana) });
  let r;
  try {
    r = await llamarEnVivo('entrenador', cuerpo, { signal, alProgreso });
  } catch (e) {
    return reglas(textoError(e));
  }
  if (!r || !r.menu || typeof r.menu !== 'object') return reglas('la IA no propuso un menú válido');
  const v = menuConPropuesta(ctx, r.menu, { sinCifras: cuerpo.menu.sinCifras });
  if (v.fuente !== 'ia') return { ok: true, menu: { ...v.menu, iaFallo: { motivo: v.motivo } }, objetivo: ctx.objetivo, motivo: v.motivo };
  return { ok: true, menu: v.menu, objetivo: ctx.objetivo, motivo: '' };
}
