// Netlify: /api/juntos, el buzón cifrado de entrenar juntos. La lógica es la de Vercel (api/juntos.js) sin tocar; aquí
// solo se adapta la petición (netlify/comun/web.mjs) y se elige Netlify Blobs como almacén (netlify/comun/entorno.mjs).
import juntos from '../../api/juntos.js';
import { aWeb } from '../comun/web.mjs';
import { prepararEntorno } from '../comun/entorno.mjs';
import { sitioLibre, noExiste } from '../comun/libre.mjs';

export default async (request, context) => {
  if (sitioLibre(context)) return noExiste(); // versión libre: sin servidor (netlify/comun/libre.mjs)
  prepararEntorno(context);
  return aWeb(juntos, request, context);
};

export const config = { path: '/api/juntos' };
