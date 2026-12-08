// De quién es el móvil, en los dos modos de la app (js/modo.js).
// - Completo: `S.dueño` es 'victor' o 'virginia' (PERSONAS), como siempre; `S.persona` no existe.
// - Libre: `S.dueño` es siempre 'libre' y `S.persona` = { nombre, color } (opcional en la forma de pipos4: solo
//   la versión libre lo escribe). El nombre es un texto libre de la persona: se pinta SIEMPRE con h().
// Las copias de un modo no se cargan en el otro (normalizar.js): así no se mezclan las de Víctor y Virginia con
// las de la versión libre, y «es de otra persona» sigue funcionando en cada una.

import { esLibre } from '../modo.js';
import { PERSONAS } from '../datos/constantes.js';

export const DUEÑO_LIBRE = 'libre';
export const LARGO_NOMBRE = 30;
// Colores para elegir (tokens --p-<color>-300 de css/tokens.css, con contraste AA sobre todas las superficies y
// con el texto oscuro encima; tests/libre/persona.test.mjs lo mide). El primero es el de partida.
export const COLORES = { lima: 'Lima', rosa: 'Rosa', agua: 'Agua', lavanda: 'Lavanda', melocoton: 'Melocotón' };
export const COLOR_INICIAL = 'lima';

// ¿Vale este dueño en el modo de esta app?
export const dueñoValido = d => (esLibre() ? d === DUEÑO_LIBRE : typeof d === 'string' && Object.prototype.hasOwnProperty.call(PERSONAS, d) && d !== DUEÑO_LIBRE);

// Nombre: sin caracteres de control ni espacios de más, hasta LARGO_NOMBRE caracteres que se ven (no unidades UTF-16). El
// zero-width joiner (U+200D) se conserva: une los emojis compuestos.
export function limpiarNombre(t) {
  // eslint-disable-next-line no-control-regex
  const limpio = String(t == null ? '' : t).replace(/[\u0000-\u001f\u007f-\u009f\u200b\u200c\u200e\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, ' ').replace(/\s+/g, ' ').trim();
  // Por caracteres que se ven (grafemas): no parte un emoji ni una letra con tilde compuesta.
  const partes = typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
    ? [...new Intl.Segmenter('es', { granularity: 'grapheme' }).segment(limpio)].map(x => x.segment) : Array.from(limpio);
  return partes.slice(0, LARGO_NOMBRE).join('').trim();
}
export const colorValido = c => typeof c === 'string' && Object.prototype.hasOwnProperty.call(COLORES, c);

// { nombre, color } normalizado, o null si no hay nombre.
export function normalizarPersona(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return null;
  const nombre = limpiarNombre(p.nombre);
  if (!nombre) return null;
  return { nombre, color: colorValido(p.color) ? p.color : COLOR_INICIAL };
}

// Nombre para enseñar (sin escapar: quien lo pinte usa h()).
export function nombreDe(S) {
  if (!S) return '';
  if (esLibre()) return (S.persona && S.persona.nombre) || '';
  return PERSONAS[S.dueño] ? PERSONAS[S.dueño].nombre : '';
}
// ¿Ya se sabe de quién es el móvil? (si no, la bienvenida)
export const tieneDueño = S => !!(S && S.dueño && (!esLibre() || (S.dueño === DUEÑO_LIBRE && S.persona && S.persona.nombre)));
// Para comparar dos nombres («Ana» y « ana » son la misma persona).
export const mismoNombre = (a, b) => limpiarNombre(a).toLocaleLowerCase('es') === limpiarNombre(b).toLocaleLowerCase('es');

// Nota de la versión libre (bienvenida y Perfil › Ajustes): breve, sin tono alarmista.
export const AVISO_LIBRE = [
  'Pipos Fitness no sustituye a un profesional sanitario: ante una lesión, un dolor que no se va o un problema de salud, consulta.',
  'Tus datos se guardan solo en este móvil (y en las copias que tú guardes desde Perfil › Copias).',
];
