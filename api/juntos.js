// Entrenar juntos (decisión 30 del 09-12-2026, docs/criterio.md § 24, C-JUNTOS-2 y C-JUNTOS-9).
// El buzón de una pareja: cada móvil deja aquí su disponibilidad de la semana, CIFRADA en el propio móvil con una
// clave que sale del código de pareja (que el servidor nunca ve), y lee la del otro. La semana común la calcula
// cada móvil con la misma función pura (js/reglas/juntos.js); aquí no se decide nada.
//
// POST /api/juntos, siempre con la cabecera x-app-code (la misma puerta que el entrenador y las copias), cuerpo
// JSON { accion: 'leer' | 'escribir' | 'borrar', pareja, quien, d? }:
// - pareja: 64 hex, SHA-256 del código de pareja (el código en sí no sale del móvil). Sin conocer el código no se
//   puede adivinar la ruta de otra pareja.
// - quien: 32 hex, la huella de este móvil dentro de la pareja (sin nombres).
// - d (escribir): el texto cifrado (base64url, como mucho LIMITE_DOC caracteres).
// Rutas: juntos/<pareja>/<quien>.json = { d, t } (preview/juntos/… fuera de producción, ver _almacen.js). Un
// archivo por móvil: si los dos escriben a la vez, ninguno pisa al otro. Como mucho DOS móviles por pareja: un
// tercero recibe 409, salvo que uno no haya escrito ni esta semana ni la anterior (un móvil reinstalado, con la
// copia restaurada o perdido): se libera el hueco más viejo de esos, solo uno. Cada móvil en uso escribe al menos
// una vez por semana (su disponibilidad lleva la semana), así que un móvil que se usa nunca pierde el suyo. leer devuelve los documentos de la pareja { docs: [{ q, d, t }] }; borrar quita el propio.
// Sin almacén responde 503 y la app sigue sola (nunca bloquea el entreno).
import { puerta, tipoDe, largoAdmitido, leerJSON } from './_comun.js';
import * as blobReal from '@vercel/blob';
import { almacenDelEntorno, hayAlmacenDelEntorno, prefijoDelEntorno, AlmacenNoActivado, AlmacenSaturado } from './_almacen.js';
import { conTope } from './_freno.js';

export const LIMITE_DOC = 4096; // caracteres del texto cifrado (una disponibilidad ocupa unos 400)
export const LIMITE_PETICION = 8 * 1024; // bytes del cuerpo
export const MAX_MOVILES = 2;
export const LLENO = 'ese código ya lo usan dos móviles: crea un código nuevo y ponlo en los dos móviles';
// Desde cuándo un hueco sin escribir se puede ocupar: el lunes (UTC) de la semana anterior, con un día más de margen
// por la hora local del móvil. Un hueco escrito antes no se ha usado ni esta semana ni la anterior.
export function limiteHueco(ahora) {
  const d = new Date(ahora);
  const lunes = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return lunes - 8 * 864e5;
}
const ACCIONES = ['leer', 'escribir', 'borrar'];
const PAREJA = /^[0-9a-f]{64}$/, QUIEN = /^[0-9a-f]{32}$/, CIFRADO = /^[A-Za-z0-9_-]{24,}$/;
const NO_ACTIVADO = 'entrenar juntos necesita el almacén de la nube, que aún no está activado';

// ── Almacén y reloj (las pruebas los sustituyen) ──
let almacen = null;
export function ponerAlmacen(a) { almacen = a; }
let reloj = () => Date.now();
export function ponerReloj(f) { reloj = typeof f === 'function' ? f : () => Date.now(); }
const blob = () => almacen || almacenDelEntorno();
const hayCredenciales = () => !!almacen || hayAlmacenDelEntorno();
const carpeta = pareja => `${prefijoDelEntorno()}juntos/${pareja}/`;

// ── Ritmo: freno en memoria por pareja (un móvil en bucle), como en las copias ──
export const RITMO = { ventana: 10 * 60e3, max: 60 };
const historial = new Map();
export function reiniciar() { historial.clear(); }
function ritmoLleno(pareja, ahora = reloj()) {
  const l = (historial.get(pareja) || []).filter(t => ahora - t < RITMO.ventana);
  if (l.length >= RITMO.max) { historial.set(pareja, l); return true; }
  l.push(ahora); historial.set(pareja, l);
  return false;
}

async function aTexto(stream, limite) {
  const lector = stream.getReader(); const trozos = []; let n = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    n += value.length;
    if (n > limite) { try { await lector.cancel(); } catch { /* nada */ } return null; }
    trozos.push(Buffer.from(value));
  }
  return Buffer.concat(trozos).toString('utf8');
}
async function listar(pareja) {
  const r = await conTope(blob().list({ prefix: carpeta(pareja), limit: 20 }), 4000);
  const re = new RegExp(`^${carpeta(pareja).replace(/[/]/g, '\\/')}([0-9a-f]{32})\\.json$`);
  return (r.blobs || []).map(b => { const m = re.exec(b.pathname); return m ? { q: m[1], ruta: b.pathname } : null; }).filter(Boolean);
}
async function leerDoc(ruta) {
  const r = await conTope(blob().get(ruta, { access: 'private', useCache: false }), 4000);
  if (!r || r.statusCode !== 200 || !r.stream) return null;
  const t = await aTexto(r.stream, LIMITE_DOC + 512);
  try { const x = JSON.parse(t); return x && typeof x.d === 'string' && CIFRADO.test(x.d) && x.d.length <= LIMITE_DOC ? { d: x.d, t: +x.t || 0 } : null; } catch { return null; }
}

function errorBlob(e) {
  const B = blobReal;
  if (e instanceof AlmacenNoActivado) return [503, NO_ACTIVADO];
  if (e instanceof AlmacenSaturado || e instanceof B.BlobServiceRateLimited) return [429, 'demasiadas peticiones a la nube, prueba en un rato'];
  if (e instanceof B.BlobStoreNotFoundError || e instanceof B.BlobStoreSuspendedError || e instanceof B.BlobAccessError) return [503, NO_ACTIVADO];
  return [502, 'la nube no responde ahora, prueba en un rato'];
}
const tipoError = e => (e && e.constructor && e.constructor.name) || 'desconocido';

export default async function handler(req, res) {
  const inicio = Date.now();
  const registro = {};
  const fin = (status, cuerpo) => {
    registro.resultado = status; registro.ms = Date.now() - inicio;
    console.log(JSON.stringify({ juntos: registro })); // sin códigos, huellas ni contenido
    if (cuerpo !== undefined) res.status(status).json(cuerpo);
  };
  if (!await puerta(req, res)) return; // 405, 500, 429 o 401
  if (tipoDe(req) !== 'application/json') return fin(415, { error: 'tipo de petición no admitido' });
  if (!largoAdmitido(req, res, LIMITE_PETICION)) return fin('rechazada');
  const c = leerJSON(req, res, LIMITE_PETICION);
  if (!c) return fin('rechazada');
  const accion = String(c.accion || ''), pareja = String(c.pareja || ''), quien = String(c.quien || '');
  registro.accion = ACCIONES.includes(accion) ? accion : 'otra';
  if (!ACCIONES.includes(accion)) return fin(400, { error: 'acción desconocida' });
  if (!PAREJA.test(pareja) || !QUIEN.test(quien)) return fin(400, { error: 'petición mal formada' });
  if (accion === 'escribir' && (typeof c.d !== 'string' || c.d.length > LIMITE_DOC)) return fin(c.d && c.d.length > LIMITE_DOC ? 413 : 400, { error: c.d && c.d.length > LIMITE_DOC ? 'los datos son demasiado grandes' : 'faltan los datos' });
  if (accion === 'escribir' && !CIFRADO.test(c.d)) return fin(400, { error: 'los datos tienen que ir cifrados' });
  if (!hayCredenciales()) { console.error('juntos: faltan las credenciales del almacén'); return fin(503, { error: NO_ACTIVADO, activada: false }); }
  if (ritmoLleno(pareja)) { res.setHeader('Retry-After', String(RITMO.ventana / 1000)); return fin(429, { error: 'demasiadas peticiones seguidas, prueba en unos minutos' }); }
  try {
    const hay = await listar(pareja);
    if (accion === 'escribir') {
      if (!hay.some(x => x.q === quien) && hay.length >= MAX_MOVILES) {
        // Un hueco sin escribir ni esta semana ni la anterior (limiteHueco) se libera: solo el más viejo, lo justo
        // para entrar. Si no hay ninguno, 409.
        const limite = limiteHueco(reloj()), viejos = [];
        for (const x of hay) { const d = await leerDoc(x.ruta); if (d && d.t < limite) viejos.push({ ruta: x.ruta, t: d.t }); }
        const sobran = hay.length - MAX_MOVILES + 1;
        if (viejos.length < sobran) return fin(409, { error: LLENO, lleno: true });
        const liberar = viejos.sort((a, b) => a.t - b.t).slice(0, sobran).map(x => x.ruta);
        await conTope(blob().del(liberar), 4000);
        registro.liberados = liberar.length;
      }
      await conTope(blob().put(`${carpeta(pareja)}${quien}.json`, JSON.stringify({ d: c.d, t: reloj() }),
        { access: 'private', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: true, cacheControlMaxAge: 60 }), 4000);
      return fin(200, { ok: true, moviles: hay.some(x => x.q === quien) ? hay.length : hay.length + 1 });
    }
    if (accion === 'borrar') {
      const mio = hay.find(x => x.q === quien);
      if (mio) await conTope(blob().del([mio.ruta]), 4000);
      return fin(200, { ok: true });
    }
    // leer: los de la pareja (como mucho dos), el propio incluido para que el móvil sepa si sigue dentro.
    const docs = [];
    // Uno que está pero no se puede leer va marcado como roto: el móvil no debe tomarlo por «se ha ido».
    for (const x of hay.slice(0, MAX_MOVILES + 1)) { const d = await leerDoc(x.ruta); docs.push(d ? { q: x.q, ...d } : { q: x.q, roto: true }); }
    registro.n = docs.length;
    return fin(200, { docs });
  } catch (e) {
    const [status, error] = errorBlob(e);
    console.error('juntos: error del almacén', JSON.stringify({ accion: registro.accion, tipo: tipoError(e) }));
    return fin(status, status === 503 ? { error, activada: false } : { error });
  }
}
