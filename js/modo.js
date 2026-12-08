// Modo de la app (decisión de Víctor del 08-12-2026, docs/criterio.md § 20 y «Versión libre» en LEEME.md):
// - 'completo': la app de Víctor y Virginia, con el entrenador IA y las copias en la nube (la de siempre).
// - 'libre': la versión para otras personas, en otro sitio de Netlify: sin IA ni servidor (el entrenador usa
//   siempre las reglas y la app nunca llama a /api), un usuario genérico (nombre y color) y copias solo a archivo.
// En el repositorio vale SIEMPRE 'completo'. scripts/netlify-publicar.mjs, con PIPOS_MODO=libre, cambia esta línea
// en la copia que publica (_publicar/js/modo.js) y recalcula VERSION y HUELLAS de su sw.js. No la cambies a mano.
let modo = 'completo';

export const esLibre = () => modo === 'libre';
export const modoApp = () => modo;
// Solo para las pruebas (las de pantalla la llaman antes de cargar la app).
export function usarModo(m) { modo = m === 'libre' ? 'libre' : 'completo'; }
