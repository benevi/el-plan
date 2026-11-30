// Prepara el entorno de api/ en Netlify al recibir cada petición: el almacén del contexto (producción o pruebas)
// con la interfaz de api/_almacen.js. Es el mismo en toda la vida de la instancia (cada despliegue tiene las
// suyas), pero se fija en cada petición por si acaso. Las pruebas pasan su `store` simulado.
import { usarAlmacen } from '../../api/_almacen.js';
import { abrirAlmacen, apiVercelSobre } from './blobs.mjs';

let storePruebas = null;
export function ponerStorePruebas(s) { storePruebas = s || null; }

export function prepararEntorno(context, { store } = {}) {
  const s = abrirAlmacen(context, { store: store || storePruebas });
  usarAlmacen({ api: apiVercelSobre(s), prefijo: '' });
  return s;
}
