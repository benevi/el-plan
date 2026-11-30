// Almacén de las funciones del servidor: copias en la nube (api/copia.js) y frenos (api/_freno.js).
// Una interfaz pequeña, la parte de @vercel/blob que usamos, para que el mismo código sirva en Vercel y en Netlify:
//   put(ruta, datos, { contentType, allowOverwrite })  → escribe (sin allowOverwrite, falla si ya existe)
//   get(ruta, { access: 'private' })                   → null o { statusCode: 200, stream } (ReadableStream)
//   list({ prefix, limit, cursor })                    → { blobs: [{ pathname, size, uploadedAt }], hasMore, cursor }
//   del(rutas)                                         → borra una ruta o una lista
// En Vercel es el propio @vercel/blob (credenciales BLOB_READ_WRITE_TOKEN o BLOB_STORE_ID al conectar el almacén).
// En Netlify lo elige la función al arrancar (netlify/comun/blobs.mjs, sobre Netlify Blobs) con usarAlmacen():
// allí cada contexto (producción y vistas previas) tiene su propio almacén, así que no hace falta «preview/».
// Las pruebas siguen poniendo el suyo con ponerAlmacen() (copia.js) y ponerAlmacenFreno() (_freno.js).
import * as blobVercel from '@vercel/blob';

let elegido = null; // { api, prefijo } en Netlify; null en Vercel
export function usarAlmacen(a) { elegido = a ? { api: a.api, prefijo: a.prefijo || '' } : null; }
export const almacenDelEntorno = () => (elegido ? elegido.api : blobVercel);
export const hayAlmacenDelEntorno = () => !!elegido || !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
// Fuera de producción todo va bajo «preview/» en Vercel (las vistas previas pueden compartir almacén con producción).
export const prefijoDelEntorno = () => (elegido ? elegido.prefijo : process.env.VERCEL_ENV === 'production' ? '' : 'preview/');

// Errores que el almacén de Netlify traduce (los de Vercel se reconocen por sus clases en copia.js).
export class AlmacenNoActivado extends Error { constructor(m = 'almacén no activado') { super(m); this.name = 'AlmacenNoActivado'; } }
export class AlmacenSaturado extends Error { constructor(m = 'almacén saturado') { super(m); this.name = 'AlmacenSaturado'; } }
