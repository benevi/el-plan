// Un almacén de Netlify Blobs simulado (en memoria) con la parte de la API de @netlify/blobs que usamos:
// get (text, json, stream, arrayBuffer), set y setJSON (con onlyIfNew y metadatos), getMetadata, list por prefijo
// (solo { key, etag }, como el de verdad: sin tamaño ni fecha) y delete. `fallo` hace que todo lance.
export class StoreSimulado {
  constructor(nombre = 'simulado') { this.nombre = nombre; this.datos = new Map(); this.llamadas = []; this.fallo = null; }
  _f(op, k) { this.llamadas.push(op + (k ? ' ' + k : '')); if (this.fallo) { const e = this.fallo; throw typeof e === 'function' ? e(op, k) : e; } }
  async set(key, data, { metadata = {}, onlyIfNew = false } = {}) {
    this._f('set', key);
    if (onlyIfNew && this.datos.has(key)) return { modified: false };
    let bytes;
    if (typeof data === 'string') bytes = Buffer.from(data, 'utf8');
    else if (data instanceof ArrayBuffer) bytes = Buffer.from(new Uint8Array(data));
    else throw new TypeError('set: tipo no admitido');
    this.datos.set(key, { bytes, metadata: JSON.parse(JSON.stringify(metadata)) });
    return { modified: true, etag: '"e"' };
  }
  async setJSON(key, valor, opciones = {}) { return this.set(key, JSON.stringify(valor), opciones); }
  async get(key, { type = 'text' } = {}) {
    this._f('get', key);
    const x = this.datos.get(key);
    if (!x) return null;
    const b = x.bytes;
    if (type === 'json') return JSON.parse(b.toString('utf8'));
    if (type === 'arrayBuffer') return new Uint8Array(b).buffer;
    if (type === 'stream') { const u = new Uint8Array(b); return new ReadableStream({ start(c) { c.enqueue(u.slice(0, 5)); c.enqueue(u.slice(5)); c.close(); } }); }
    return b.toString('utf8');
  }
  async getMetadata(key) { this._f('getMetadata', key); const x = this.datos.get(key); return x ? { etag: '"e"', metadata: x.metadata } : null; }
  async list({ prefix = '' } = {}) {
    this._f('list', prefix);
    return { blobs: [...this.datos.keys()].filter(k => k.startsWith(prefix)).sort().map(key => ({ key, etag: '"e"' })), directories: [] };
  }
  async delete(key) { this._f('delete', key); this.datos.delete(key); }
  json(key) { const x = this.datos.get(key); return x ? JSON.parse(x.bytes.toString('utf8')) : null; }
}

// Una petición web como la que recibe una función de Netlify (Functions v2).
export function peticionWeb({ ruta = '/api/entrenador', metodo = 'POST', codigo = 'secreto', tipo = 'application/json', cuerpo = {}, cabeceras = {}, signal } = {}) {
  const h = new Headers(cabeceras);
  if (tipo) h.set('content-type', tipo);
  if (codigo != null) h.set('x-app-code', codigo);
  const body = metodo === 'GET' || metodo === 'HEAD' || cuerpo === undefined ? undefined : (Buffer.isBuffer(cuerpo) || typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo));
  return new Request('https://pipos.test' + ruta, { method: metodo, headers: h, body, signal, ...(body && typeof body !== 'string' ? { duplex: 'half' } : {}) });
}
export const contexto = (deploy = 'production', ip = '203.0.113.7') => ({ ip, deploy: { context: deploy }, site: {}, params: {} });

// Lee un stream SSE entero (o hasta `hasta` eventos) y devuelve los eventos.
export async function eventosSSE(respuesta) {
  const texto = await respuesta.text();
  return texto.split('\n\n').filter(Boolean).map(b => JSON.parse(b.replace(/^data: /, '')));
}
