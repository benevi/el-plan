// Netlify Blobs con la interfaz pequeña de api/_almacen.js (la parte de @vercel/blob que usan copia.js y _freno.js).
// Un almacén por contexto (Netlify no aísla los almacenes del sitio entre contextos: se separan por nombre):
//   producción          → «pipos-produccion»
//   vistas previas, ramas y `netlify dev` → «pipos-pruebas»
// Consistencia fuerte: las etiquetas, los contadores y los trabajos del entrenador se leen justo después de
// escribirlos (con la eventual, un cambio tarda hasta 60 s en verse en todas partes).
// Netlify Blobs no da el tamaño ni la fecha al listar: se guardan como metadatos al escribir (tam, subido) y
// list() los lee con getMetadata (unas decenas por persona con la retención de las copias).
import { getStore } from '@netlify/blobs';
import { AlmacenNoActivado, AlmacenSaturado } from '../../api/_almacen.js';

export const ALMACENES = { produccion: 'pipos-produccion', pruebas: 'pipos-pruebas' };
export const nombreAlmacen = contexto => (contexto === 'production' ? ALMACENES.produccion : ALMACENES.pruebas);
// El contexto del despliegue: context.deploy.context en la función (production, deploy-preview, branch-deploy, dev).
export const contextoDe = context => (context && context.deploy && context.deploy.context) || 'dev';

export function abrirAlmacen(context, { store } = {}) {
  return store || getStore({ name: nombreAlmacen(contextoDe(context)), consistency: 'strong' });
}

// Traduce los errores de Netlify Blobs a los de api/_almacen.js (503 «no activadas», 429) o los deja pasar (502).
export function traducir(e) {
  if (e && e.name === 'MissingBlobsEnvironmentError') return new AlmacenNoActivado();
  if (e && e.name === 'BlobsInternalError' && (e.status === 401 || e.status === 403)) return new AlmacenNoActivado();
  if (e && e.name === 'BlobsInternalError' && e.status === 429) return new AlmacenSaturado();
  return e;
}
const conTraduccion = f => async (...a) => { try { return await f(...a); } catch (e) { throw traducir(e); } };

const aArrayBuffer = d => {
  if (typeof d === 'string') return d;
  const u = d instanceof Uint8Array ? d : new Uint8Array(d);
  return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength);
};
const tamDe = d => (typeof d === 'string' ? Buffer.byteLength(d) : d.byteLength);

// Muchos getMetadata a la vez, pero no todos de golpe.
async function enParalelo(lista, n, f) {
  const out = new Array(lista.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, lista.length) }, async () => { while (i < lista.length) { const k = i++; out[k] = await f(lista[k]); } }));
  return out;
}

export function apiVercelSobre(store, { reloj = () => Date.now() } = {}) {
  return {
    put: conTraduccion(async (ruta, datos, opciones = {}) => {
      const r = await store.set(ruta, aArrayBuffer(datos), {
        metadata: { tam: tamDe(datos), subido: new Date(reloj()).toISOString(), tipo: opciones.contentType || '' },
        ...(opciones.allowOverwrite ? {} : { onlyIfNew: true }),
      });
      if (r && r.modified === false) throw new Error('ya existe');
      return { pathname: ruta };
    }),
    get: conTraduccion(async ruta => {
      const stream = await store.get(ruta, { type: 'stream' });
      return stream ? { statusCode: 200, stream } : null;
    }),
    list: conTraduccion(async ({ prefix = '', limit = 1000 } = {}) => {
      const { blobs = [] } = await store.list({ prefix });
      const claves = blobs.map(b => b.key).sort().slice(0, limit);
      const metas = await enParalelo(claves, 8, async k => { try { return await store.getMetadata(k); } catch { return null; } });
      return {
        blobs: claves.map((k, i) => {
          const m = (metas[i] && metas[i].metadata) || {};
          return { pathname: k, size: Number(m.tam) || 0, uploadedAt: m.subido ? new Date(m.subido) : undefined };
        }),
        hasMore: false, cursor: undefined,
      };
    }),
    del: conTraduccion(async rutas => { for (const r of [].concat(rutas)) await store.delete(r); }),
  };
}
