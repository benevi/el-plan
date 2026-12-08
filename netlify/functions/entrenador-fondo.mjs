// Netlify: Background Function del entrenador (hasta 15 min; Netlify responde 202 al momento). Hace la llamada a
// Claude con la misma lógica que Vercel (api/entrenador.js, ejecutar) y deja el progreso y el resultado en Blobs
// para /api/entrenador. Solo atiende ids firmados por /api/entrenador (x-pipos-firma: HMAC del id con un secreto que
// sale de APP_CODE; 401 si no) de trabajos que existen y que nadie ha reclamado (netlify/comun/trabajos.mjs).
import { ejecutar, progresoDe, usoDe, SIN_COSTE, LIMITE_MS } from '../../api/entrenador.js';
import { errorPara, categoria, registrarError, ErrorIA } from '../../api/_comun.js';
import { devolverCupo } from '../../api/_freno.js';
import { prepararEntorno } from '../comun/entorno.mjs';
import { correrTrabajo, firmaValida } from '../comun/trabajos.mjs';
import { sitioLibre, noExiste } from '../comun/libre.mjs';

export const DEPS = { ejecutar, progresoDe, usoDe, SIN_COSTE, errorPara, categoria, registrarError, devolverCupo, ErrorIA, limite: LIMITE_MS };

export default async (request, context) => {
  if (sitioLibre(context)) return noExiste(); // versión libre: sin servidor (netlify/comun/libre.mjs)
  const store = prepararEntorno(context);
  let id;
  try { id = String((await request.json()).id || ''); } catch { return new Response(null, { status: 400 }); }
  if (!firmaValida(id, request.headers.get('x-pipos-firma'))) return new Response(null, { status: 401 });
  await correrTrabajo(store, id, DEPS);
};

export const config = { path: '/api/entrenador-fondo', background: true };
