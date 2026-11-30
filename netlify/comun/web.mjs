// Adaptador fino: ejecuta una función de api/ escrita para Vercel (handler(req, res) al estilo Node) con la
// Request de Netlify Functions v2 y devuelve una Response. Así la lógica (puerta, frenos, saneado, copias,
// entrenador) es la misma en las dos plataformas y no se reescribe.
// - req: método, cabeceras en minúsculas y `body` como en Vercel (getter que parsea JSON y lanza si está mal;
//   Buffer para application/octet-stream). La IP es la que da Netlify (context.ip): las cabeceras de IP que
//   mande el móvil se quitan, para que nadie esquive el freno de códigos poniendo otra (api/_freno.js, ipDe).
// - res: status, setHeader, json, write, end y flushHeaders. La Response sale en cuanto hay cabeceras
//   (primer write, json o end) y su cuerpo sigue en streaming mientras la función escriba (SSE).
// - Si el móvil cierra la conexión (request.signal), res emite «close» y req «aborted», como en Node: así
//   cancelarAlCerrar() de api/_comun.js corta la llamada a Claude.
// - Cada respuesta lleva las cabeceras de seguridad (api/_cabeceras.js): las de netlify.toml no llegan a las funciones.
import { EventEmitter } from 'node:events';
import { SEGURIDAD } from '../../api/_cabeceras.js';

export const LIMITE_LECTURA = 6 * 1024 * 1024; // lo que Netlify deja pasar en una petición a una función
const CABECERAS_IP = ['x-vercel-forwarded-for', 'x-real-ip', 'x-forwarded-for', 'x-nf-client-connection-ip', 'client-ip'];

async function leerCuerpo(request, limite) {
  if (!request.body) return Buffer.alloc(0);
  const lector = request.body.getReader();
  const trozos = []; let n = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    n += value.length;
    if (n > limite) { try { await lector.cancel(); } catch { /* nada */ } return null; }
    trozos.push(Buffer.from(value));
  }
  return Buffer.concat(trozos);
}

export async function peticionNode(request, context = {}) {
  const headers = {};
  request.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });
  for (const k of CABECERAS_IP) delete headers[k];
  if (context.ip) headers['x-real-ip'] = String(context.ip);
  const req = new EventEmitter();
  req.method = request.method;
  req.url = new URL(request.url).pathname + new URL(request.url).search;
  req.headers = headers;
  req.complete = true;
  req.socket = { destroyed: false, remoteAddress: context.ip || '' };
  const crudo = ['GET', 'HEAD'].includes(request.method) ? Buffer.alloc(0) : await leerCuerpo(request, LIMITE_LECTURA);
  if (crudo === null) return { req, demasiado: true };
  const tipo = String(headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  let parseado, hecho = false;
  Object.defineProperty(req, 'body', {
    enumerable: true,
    get() {
      // Como Vercel: JSON parseado (lanza si está mal formado), Buffer para lo binario y texto para lo demás.
      if (tipo === 'application/json') {
        if (!hecho) { hecho = true; parseado = crudo.length ? JSON.parse(crudo.toString('utf8')) : undefined; }
        return parseado;
      }
      if (tipo === 'application/octet-stream') return crudo;
      return crudo.length ? crudo.toString('utf8') : undefined;
    },
  });
  return { req, crudo };
}

export function respuestaNode(signal) {
  const res = new EventEmitter();
  const cabeceras = new Headers(SEGURIDAD);
  let status = 200, controlador = null, terminado = false;
  let resolver;
  const respuesta = new Promise(r => { resolver = r; });
  const cuerpo = new ReadableStream({
    start(c) { controlador = c; },
    cancel() { cerrar(); },
  });
  const enviarCabeceras = () => {
    if (res.headersSent) return;
    res.headersSent = true;
    resolver(new Response(status === 204 || status === 304 ? null : cuerpo, { status, headers: cabeceras }));
  };
  const cerrar = () => {
    if (res.destroyed || terminado) return;
    res.destroyed = true;
    res.emit('close');
  };
  Object.assign(res, {
    headersSent: false, writableEnded: false, writableFinished: false, destroyed: false,
    get statusCode() { return status; },
    set statusCode(v) { status = v; },
    status(c) { status = c; return res; },
    setHeader(k, v) { cabeceras.set(k, String(v)); return res; },
    getHeader(k) { return cabeceras.get(k) ?? undefined; },
    removeHeader(k) { cabeceras.delete(k); },
    flushHeaders() { enviarCabeceras(); },
    write(trozo) {
      if (res.writableEnded || res.destroyed) return false;
      enviarCabeceras();
      try { controlador.enqueue(typeof trozo === 'string' ? new TextEncoder().encode(trozo) : new Uint8Array(trozo)); } catch { cerrar(); return false; }
      return true;
    },
    end(trozo) {
      if (res.writableEnded) return res;
      if (trozo != null && !res.destroyed) res.write(trozo);
      res.writableEnded = true;
      enviarCabeceras();
      terminado = true;
      try { controlador.close(); } catch { /* ya cerrado */ }
      res.writableFinished = true;
      res.emit('finish'); res.emit('close');
      return res;
    },
    json(o) {
      if (!cabeceras.has('content-type')) cabeceras.set('content-type', 'application/json; charset=utf-8');
      return res.end(JSON.stringify(o));
    },
  });
  if (signal) {
    if (signal.aborted) queueMicrotask(cerrar);
    else signal.addEventListener('abort', cerrar, { once: true });
  }
  return { res, respuesta };
}

// Ejecuta handler(req, res) y resuelve la Response en cuanto hay cabeceras. El handler puede seguir escribiendo
// después (streaming); si termina sin responder, 500.
export async function aWeb(handler, request, context = {}) {
  const { req, demasiado } = await peticionNode(request, context);
  const { res, respuesta } = respuestaNode(request.signal);
  if (demasiado) { res.status(413).setHeader('Cache-Control', 'no-store'); res.json({ error: 'la petición es demasiado grande' }); return respuesta; }
  res.on('close', () => { if (!res.writableFinished) { req.socket.destroyed = true; req.emit('aborted'); } });
  Promise.resolve()
    .then(() => handler(req, res))
    .catch(e => { console.error('netlify: error sin atrapar', (e && e.name) || 'error'); if (!res.headersSent) res.status(500).setHeader('Cache-Control', 'no-store').json({ error: 'error del servidor' }); })
    .finally(() => { if (!res.headersSent) res.status(500).setHeader('Cache-Control', 'no-store').json({ error: 'error del servidor' }); else if (!res.writableEnded && !res.destroyed) res.end(); });
  return respuesta;
}
