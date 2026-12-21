// Área NUTRICIÓN · cenas en tupper (docs/nutricion.md, C-NUT-TUPPER-*; decisión de Víctor del 20-12-2026: «cuando ceno
// fuera me llevo la cena en tupper»). Funciones puras y ligeras (sin el recetario): las usa también el guardado.
//
// S.nutricion.tupper = { activo, dias: [0 = lunes … 6 = domingo], frecuencia: 'semanal' | 'alterna', ancla?, toca? }
// - `dias`: las noches en que puede cenar fuera (por defecto, de lunes a viernes).
// - `frecuencia`: todas las semanas o semanas alternas (por defecto, alternas).
// - Con semanas alternas, la persona dice si ESTA semana toca; se guarda esa semana (`ancla`, ISO 'YYYY-Www') y lo que
//   dijo (`toca`), y la app sigue la alternancia sola contando las semanas que han pasado desde el ancla (nunca la
//   paridad del número de semana: un año de 53 semanas la rompería).
// La máscara de una semana (bit d = la cena del día d va en tupper) es lo que usan el motor, la IA, el menú para los
// dos y la pantalla.

export const FRECUENCIAS = Object.freeze(['semanal', 'alterna']);
export const DIAS_TUPPER = Object.freeze([0, 1, 2, 3, 4]); // de lunes a viernes
export const tupperVacio = () => ({ activo: false, dias: [...DIAS_TUPPER], frecuencia: 'alterna' });
const SEMANA = /^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$/;
export const semanaValida = s => typeof s === 'string' && SEMANA.test(s);

// El lunes (en milisegundos UTC) de una semana ISO.
function lunesUTC(semana) {
  const [a, w] = semana.split('-W').map(Number);
  const j4 = Date.UTC(a, 0, 4);
  return j4 - ((new Date(j4).getUTCDay() + 6) % 7) * 864e5 + (w - 1) * 7 * 864e5;
}
// Semanas que van de `a` a `b` (negativo si `b` es anterior).
export const semanasEntre = (a, b) => Math.round((lunesUTC(b) - lunesUTC(a)) / (7 * 864e5));

export function normalizarTupper(x) {
  const out = tupperVacio();
  if (!x || typeof x !== 'object' || Array.isArray(x)) return out;
  out.activo = x.activo === true;
  if (Array.isArray(x.dias)) out.dias = [...new Set(x.dias.slice(0, 7).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b);
  if (FRECUENCIAS.includes(x.frecuencia)) out.frecuencia = x.frecuencia;
  if (semanaValida(x.ancla)) { out.ancla = x.ancla; out.toca = x.toca !== false; }
  return out;
}

// ¿Toca cenar fuera con tupper la semana `semana`? Con semanas alternas y sin ancla (aún no ha dicho nada), sí.
export function tocaTupper(t, semana) {
  if (!t || t.activo !== true || !semanaValida(semana)) return false;
  if (t.frecuencia !== 'alterna' || !semanaValida(t.ancla)) return true;
  const par = semanasEntre(t.ancla, semana) % 2 === 0;
  return par ? t.toca !== false : t.toca === false;
}
// La máscara de 7 bits de la semana (bit d: la cena del día d va en tupper). `nut`: S.nutricion o parecido.
export function mascaraTupper(nut, semana) {
  const t = nut && nut.tupper;
  if (!tocaTupper(t, semana)) return 0;
  return (Array.isArray(t.dias) ? t.dias : []).reduce((m, d) => (Number.isInteger(d) && d >= 0 && d <= 6 ? m | (1 << d) : m), 0);
}
export const enTupper = (mascara, d) => ((mascara | 0) >> d & 1) === 1;
export const diasDeMascara = m => [0, 1, 2, 3, 4, 5, 6].filter(d => enTupper(m, d));
