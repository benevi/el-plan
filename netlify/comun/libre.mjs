// Versión libre (LEEME.md, «Versión libre»): el sitio de Netlify con PIPOS_MODO=libre no tiene servidor. Su build
// (scripts/netlify-publicar.mjs) ya vacía netlify/functions para no publicar ninguna función; esto es la segunda
// barrera, por si la variable llega a las funciones pero el vaciado no se hiciera: cada función responde 404 sin
// abrir Netlify Blobs ni leer la petición. En el sitio de Víctor y Virginia (sin la variable) no cambia nada.
import { SEGURIDAD } from '../../api/_cabeceras.js';

const leer = nombre => {
  try { const v = globalThis.Netlify && globalThis.Netlify.env && globalThis.Netlify.env.get(nombre); if (v != null) return v; } catch { /* sin Netlify.env */ }
  return process.env[nombre];
};
export const sitioLibre = () => String(leer('PIPOS_MODO') || '').trim().toLowerCase() === 'libre';
export const noExiste = () => new Response(JSON.stringify({ error: 'no existe' }), {
  status: 404, headers: { ...SEGURIDAD, 'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8' },
});
