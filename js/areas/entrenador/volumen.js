// Área ENTRENADOR · volumen semanal y por sesión (C-VOL-1 a C-VOL-4) y patrones de movimiento (C-REP-4).
// Lo usan el plan de la semana (plan.js), el validador único (validar.js), el plan de la IA (ia.js) y el check-in
// (checkin.js): así las reglas, la IA y el check-in miden el volumen igual. No importa dia.js ni validar.js.

import { ex } from '../../reglas/catalogo.js';
import { lesionNueva, sesionesHechas } from '../../reglas/progresion.js';
import { semanaISO } from '../../nucleo/modelo.js';

export const GRANDES = ['pecho', 'espalda', 'cuadriceps', 'gluteo', 'isquios', 'hombro'];
export const PEQUEÑOS = ['biceps', 'triceps', 'gemelo', 'core'];

// ── C-VOL-1 · Series semanales por músculo grande, por nivel ──
// banda, techo y máximo por sesión y músculo (series directas).
const VOLUMEN = { 1: { banda: [6, 10], techo: 12, sesion: 6 }, 2: { banda: [10, 14], techo: 16, sesion: 8 }, 3: { banda: [12, 18], techo: 20, sesion: 10 } };
// C-VOL-4 · Mapa zona → músculos (lumbar, dorsal y cervical: se cambia el tipo de ejercicio, no el volumen).
const MUSCULOS_ZONA = { cadera_lateral: ['gluteo'], rodilla: ['cuadriceps'], tobillo_pie: ['gemelo'], hombro: ['hombro', 'pecho'], codo: ['biceps', 'triceps'], 'muñeca': ['biceps', 'triceps'] };
const objetivos = S => (S.perfil.objetivos.length ? S.perfil.objetivos : ['salud']);

// Volumen objetivo de la semana: { m: { min, techo } } para cada músculo con límites.
export function volumenObjetivo(S) {
  const nivel = Math.min(3, Math.max(1, +S.perfil.nivel || 1));
  const v = VOLUMEN[nivel], [lo, hi] = v.banda;
  const prin = objetivos(S)[0];
  // Dentro de la banda: músculo, mitad alta; fuerza y perder grasa, mitad; salud, resistencia y nadar mejor, mitad baja.
  const min = prin === 'musculo' ? Math.round(lo + (hi - lo) * 0.75) : prin === 'fuerza' || prin === 'perder' ? Math.round((lo + hi) / 2) : lo;
  const techo = nivel === 2 && prin === 'musculo' ? 18 : v.techo;
  const out = {};
  GRANDES.forEach(m => { out[m] = { min, techo }; });
  // C-VOL-3 · Bíceps, tríceps y gemelo: directas 0-6 (principiante) y 4-10 (resto). Core: 4-10.
  ['biceps', 'triceps', 'gemelo'].forEach(m => { out[m] = { min: 0, techo: nivel === 1 ? 6 : 10 }; });
  out.core = { min: 0, techo: 10 };
  // C-VOL-4 y C-DOLOR-1 · Banda de cada zona con el dolor de ficha, como mucho B2 (C-DOLOR-0); en lesión
  // nueva, dolor 2-3 cuenta como B2 (C-LES-2).
  (S.perfil.lesiones || []).filter(l => l.activa).forEach(l => {
    const d = +l.dolor || 0, nueva = lesionNueva(S, l.zona);
    const banda = d >= 4 || (nueva && d >= 2) ? 2 : d >= 1 ? 1 : 0;
    (MUSCULOS_ZONA[l.zona] || []).forEach(m => {
      if (banda === 1) out[m].techo = Math.min(out[m].techo, nivel === 1 ? 8 : VOLUMEN[nivel - 1].techo);
      if (banda === 2) { // −50 % de la banda
        const [bl, bh] = GRANDES.includes(m) ? v.banda : [0, out[m].techo];
        out[m].techo = Math.min(out[m].techo, Math.floor(bh / 2)); out[m].min = Math.floor(bl / 2);
      }
      out[m].min = Math.min(out[m].min, out[m].techo);
    });
  });
  return { nivel, banda: v.banda, sesion: v.sesion, musculos: out };
}

// Series de la semana por músculo: directas (músculo en `m`) × 1 e indirectas (en `s`) × 0,5. Solo ejercicios
// principales: no cuentan rehabilitación, cardio ni calentamiento.
export function volumenSemana(dias) {
  const vol = {};
  dias.forEach(d => (d.ejercicios || []).filter(x => x.rol === 'principal').forEach(x => {
    const e = ex(x.id); if (!e) return;
    e.m.forEach(m => { vol[m] = (vol[m] || 0) + (+x.series || 0); });
    (e.s || []).forEach(m => { vol[m] = (vol[m] || 0) + (+x.series || 0) / 2; });
  }));
  return vol;
}
// Series directas de un músculo en un día (o en una lista de ejercicios).
export const directas = (d, m) => (Array.isArray(d) ? d : d.ejercicios || []).filter(x => x.rol === 'principal' && ex(x.id) && ex(x.id).m.includes(m)).reduce((t, x) => t + (+x.series || 0), 0);

// Las sesiones ya hechas esta semana (lunes a domingo), como días para volumenSemana: cuentan para el techo semanal
// de la sesión de hoy (C-VOL-2). Sin los ejercicios sueltos (C-SUELTO-1: no son sesiones).
export function hechasEstaSemana(S, ahora = new Date()) {
  const sem = semanaISO(ahora);
  return sesionesHechas(S).filter(s => s.fecha && semanaISO(new Date(s.fecha + 'T12:00')) === sem)
    .map(s => ({ diaSemana: null, ejercicios: (s.ejercicios || []).map(x => ({ id: x.id, rol: x.rol, series: +x.series || 0 })) }));
}

// ── C-REP-4 · Patrones: empuje, tirón, dominante de rodilla y de cadera ──
// Por el músculo principal del ejercicio; en el hombro, lo que tira hacia atrás (face pull, pájaros, rotación externa)
// es tirón. Bíceps y tríceps cuentan en su lado para el equilibrio empuje / tirón de la semana.
const TIRON_HOMBRO = /face-pull|pajaros|rotacion-externa|ytw|separacion/;
export function patron(e) {
  if (!e) return null;
  const m = e.m[0];
  if (m === 'pecho' || m === 'triceps') return 'empuje';
  if (m === 'hombro') return TIRON_HOMBRO.test(e.id) ? 'tiron' : 'empuje';
  if (m === 'espalda' || m === 'biceps') return 'tiron';
  if (m === 'cuadriceps') return 'rodilla';
  if (m === 'gluteo' || m === 'isquios') return 'cadera';
  return null;
}
// Músculos con los que se cubre un patrón que falta (el primero, el que más lo representa).
export const MUSCULOS_PATRON = { empuje: ['pecho', 'hombro'], tiron: ['espalda'], rodilla: ['cuadriceps'], cadera: ['gluteo', 'isquios'] };
export const PATRONES = ['empuje', 'tiron', 'rodilla', 'cadera'];
// Series de empuje y de tirón en unos días (C-REP-4: ≤ 2 de diferencia en la semana).
export function empujeTiron(dias) {
  const out = { empuje: 0, tiron: 0 };
  dias.forEach(d => (d.ejercicios || []).forEach(x => {
    if (x.rol !== 'principal') return;
    const p = patron(ex(x.id));
    if (p === 'empuje' || p === 'tiron') out[p] += +x.series || 0;
  }));
  return out;
}

// ¿Caben `series` más de e en la sesión `ejs` sin pasar el máximo por sesión de un músculo grande ni, con `semana`
// (otros días de esta semana), el techo semanal? (C-VOL-1, C-VOL-2)
export function cabeVolumen(obj, ejs, e, series, semana = null) {
  if (e.m.some(m => GRANDES.includes(m) && directas(ejs, m) + series > obj.sesion)) return false;
  if (!semana) return true;
  const v = volumenSemana([...semana, { ejercicios: ejs }]);
  return ![...e.m, ...(e.s || [])].some(m => obj.musculos[m] && (v[m] || 0) + series * (e.m.includes(m) ? 1 : 0.5) > obj.musculos[m].techo + 1e-9);
}

// «1 ejercicio principal», «3 ejercicios principales» (concordancia en los textos del día).
export const nPrincipalesTxt = n => (n === 1 ? '1 ejercicio principal' : `${n} ejercicios principales`);
