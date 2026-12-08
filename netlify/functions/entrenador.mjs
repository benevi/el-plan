// Netlify: /api/entrenador. Misma puerta, saneado, validación y cupo que en Vercel (api/entrenador.js, preparar);
// la llamada a Claude va en /api/entrenador-fondo (Background Function, hasta 15 min) y aquí se le sigue en tramos
// de menos de 60 s (el tope de una función normal en Netlify). Ver netlify/comun/trabajos.mjs.
import { comprobar, cancelarAlCerrar } from '../../api/_comun.js';
import { devolverCupo } from '../../api/_freno.js';
import { preparar } from '../../api/entrenador.js';
import { aWeb } from '../comun/web.mjs';
import { prepararEntorno } from '../comun/entorno.mjs';
import { crearTrabajo, tramo, existeTrabajo, cancelarTrabajo, devolverUnaVez, borrarTrabajo, firmaFondo, PERDIDO, TIEMPOS } from '../comun/trabajos.mjs';
import { sitioLibre, noExiste } from '../comun/libre.mjs';

export const RUTA_FONDO = '/api/entrenador-fondo';

// Lanza el fondo: una Background Function responde 202 en cuanto Netlify la ha puesto en marcha. Si en 10 s no
// hay 202 (p. ej. el plan no tuviera Background Functions y corriera como una normal), 502 y la app sigue con reglas.
// Lleva la firma del id (HMAC con un secreto que sale de APP_CODE): el fondo no atiende ids sin firmar.
export const ESPERA_LANZAR_MS = 10_000;
async function lanzarPorRed(origen, id) {
  const r = await fetch(new URL(RUTA_FONDO, origen), { method: 'POST', headers: { 'content-type': 'application/json', 'x-pipos-firma': firmaFondo(id) }, body: JSON.stringify({ id }), signal: AbortSignal.timeout(ESPERA_LANZAR_MS) });
  if (r.status !== 202) throw new Error('el fondo no arrancó: ' + r.status);
}

// store, lanzar(id) y tiempos se pueden sustituir en las pruebas.
export function manejador({ store, lanzar, tiempos = TIEMPOS }) {
  return async function entrenadorNetlify(req, res) {
    const inicio = Date.now();
    const crudo = await comprobar(req, res); if (!crudo) return;
    const enVivo = /\btext\/event-stream\b/i.test(String(req.headers.accept || ''));
    const corte = cancelarAlCerrar(req, res);
    try {
      // La persona canceló la espera: el fondo aborta la llamada a Claude.
      if (crudo.cancelar !== undefined) {
        if (typeof crudo.cancelar !== 'string') return res.status(400).json({ error: 'petición mal formada' });
        const ok = await cancelarTrabajo(store, crudo.cancelar);
        return res.status(ok ? 200 : 404).json(ok ? { ok: true } : { error: PERDIDO });
      }
      // Un tramo más de un trabajo ya lanzado.
      if (crudo.reanudar !== undefined) {
        if (typeof crudo.reanudar !== 'string') return res.status(400).json({ error: 'petición mal formada' });
        if (!await existeTrabajo(store, crudo.reanudar)) return res.status(404).json({ error: PERDIDO });
        return await tramo(store, crudo.reanudar, res, { enVivo, corte: corte.signal, devolverCupo, tiempos });
      }
      const t = await preparar(req, res, crudo, inicio); if (!t) return;
      t.registro.enVivo = enVivo;
      let id;
      try {
        id = await crearTrabajo(store, t);
        await lanzar(id);
      } catch (e) {
        console.error('entrenador: no se pudo lanzar el fondo', (e && e.name) || 'error');
        // El fondo pudo arrancar igualmente (un 202 que llega tarde): se cancela para que no llame a Claude (o lo
        // aborte), el cupo se devuelve una sola vez (lo devuelva quien lo devuelva) y no queda nada en Blobs.
        if (id) {
          await cancelarTrabajo(store, id).catch(() => {});
          await devolverUnaVez(store, id, devolverCupo, { modo: t.modo });
          await borrarTrabajo(store, id);
        } else devolverCupo(t.modo).catch(() => {});
        return res.status(502).json({ error: 'la IA no responde ahora, prueba en un rato' });
      }
      return await tramo(store, id, res, { enVivo, primera: true, modo: t.modo, corte: corte.signal, devolverCupo, tiempos });
    } finally {
      corte.soltar();
    }
  };
}

export default async (request, context) => {
  if (sitioLibre(context)) return noExiste(); // versión libre: sin servidor (netlify/comun/libre.mjs)
  const store = prepararEntorno(context);
  return aWeb(manejador({ store, lanzar: id => lanzarPorRed(request.url, id) }), request, context);
};

export const config = { path: '/api/entrenador' };
