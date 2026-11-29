// Netlify: Background Function del entrenador (hasta 15 min; Netlify responde 202 al momento). Hace la llamada a
// Claude con la misma lógica que Vercel (api/entrenador.js, ejecutar) y deja el progreso y el resultado en Blobs
// para /api/entrenador. Solo atiende trabajos que existen y que nadie ha reclamado (netlify/comun/trabajos.mjs):
// el id, al azar y que solo conoce el móvil que lo pidió, es la llave.
import { ejecutar, progresoDe, usoDe, SIN_COSTE, LIMITE_MS } from '../../api/entrenador.js';
import { errorPara, categoria, registrarError, ErrorIA } from '../../api/_comun.js';
import { devolverCupo } from '../../api/_freno.js';
import { prepararEntorno } from '../comun/entorno.mjs';
import { correrTrabajo } from '../comun/trabajos.mjs';

export const DEPS = { ejecutar, progresoDe, usoDe, SIN_COSTE, errorPara, categoria, registrarError, devolverCupo, ErrorIA, limite: LIMITE_MS };

export default async (request, context) => {
  const store = prepararEntorno(context);
  let id;
  try { id = String((await request.json()).id || ''); } catch { return; }
  await correrTrabajo(store, id, DEPS);
};

export const config = { path: '/api/entrenador-fondo', background: true };
