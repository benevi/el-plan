// Build de Netlify (netlify.toml, [build] command): copia a _publicar/ solo lo que sirve el sitio, lo mismo que
// sirve hoy Vercel: los archivos de APP de sw.js, el propio sw.js y la licencia de la letra. Así no se publican
// api/, netlify/, tests/, docs/, scripts/, package.json, netlify.toml ni nada más del repo (Netlify sirve todo lo
// que hay en la carpeta publicada). En el modo completo no transforma nada: los archivos salen tal cual, con las
// huellas de sw.js.
//
// Versión libre (LEEME.md, «Versión libre»; decisión de Víctor del 08-12-2026): el mismo repositorio y la misma
// rama publican un segundo sitio de Netlify con la variable PIPOS_MODO=libre. Entonces:
// - en la copia publicada, js/modo.js dice 'libre' (una sola línea cambia; el repo sigue en 'completo');
// - VERSION y HUELLAS de _publicar/sw.js (y la meta de _publicar/index.html) se recalculan con esos archivos
//   (scripts/version.mjs sobre _publicar), así la precarga del service worker cuadra con lo que sirve ese sitio;
// - en Netlify (NETLIFY=true) se vacía netlify/functions de la copia de trabajo del build, que es desechable:
//   Netlify empaqueta las funciones DESPUÉS del comando de build, así que el sitio libre no publica ninguna.
//   Fuera de Netlify no se borra nada del repo. Las funciones, además, responden 404 con PIPOS_MODO=libre
//   (netlify/comun/libre.mjs).
// Cualquier otro valor de PIPOS_MODO que no sea vacío, «completo» o «libre» para el build (mejor fallar que
// publicar el modo que no es).
// Uso: node scripts/netlify-publicar.mjs [carpeta]   (por defecto _publicar; el modo sale de PIPOS_MODO)
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { escribirVersion } from './version.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const LINEA_MODO = "let modo = 'completo';";
// El proyecto de Netlify de Víctor y Virginia: nunca se publica en modo libre (se le quitaría la IA y las copias).
export const SITIOS_COMPLETOS = ['plan-app-pipos'];
// CSP de la versión libre en <meta> para servidores que no ponen cabeceras (GitHub Pages): la misma de netlify.toml
// y vercel.json sin frame-ancestors (no vale en <meta>; ver LEEME, «Versión libre»).
export function cspMeta(csp) {
  return csp.split(';').map(x => x.trim()).filter(x => x && !/^(frame-ancestors|report-uri|report-to|sandbox)\b/.test(x)).join('; ');
}

export function archivosPublicos(raiz = RAIZ) {
  const sw = fs.readFileSync(path.join(raiz, 'sw.js'), 'utf8');
  const APP = [...vm.runInNewContext(sw.match(/const APP = (\[[\s\S]*?\]);/)[1])].map(x => x.replace(/^\.\//, ''));
  const licencias = fs.readdirSync(path.join(raiz, 'fonts')).filter(f => /^OFL-[\w-]+\.txt$/.test(f)).map(f => 'fonts/' + f);
  return [...new Set([...APP.filter(Boolean), 'sw.js', ...licencias])].sort();
}

// El modo que pide el entorno: 'completo' (sin variable) o 'libre'. Lanza con cualquier otro valor.
export function modoDe(valor) {
  const v = String(valor == null ? '' : valor).trim().toLowerCase();
  if (v === '' || v === 'completo') return 'completo';
  if (v === 'libre') return 'libre';
  throw new Error(`PIPOS_MODO no válido: «${valor}» (vale «libre» o nada)`);
}

// Convierte una copia ya publicada en la versión libre: js/modo.js y VERSION/HUELLAS de su sw.js.
// Además pone la CSP en un <meta> de index.html (justo tras el charset), para GitHub Pages, que no da cabeceras.
export function hacerLibre(destino, raiz = RAIZ) {
  const f = path.join(destino, 'js', 'modo.js');
  const txt = fs.readFileSync(f, 'utf8');
  if (txt.split(LINEA_MODO).length !== 2) throw new Error(`js/modo.js no tiene exactamente una línea «${LINEA_MODO}»`);
  fs.writeFileSync(f, txt.replace(LINEA_MODO, "let modo = 'libre';"));
  const vercel = JSON.parse(fs.readFileSync(path.join(raiz, 'vercel.json'), 'utf8'));
  const csp = (vercel.headers.find(x => x.source === '/(.*)').headers.find(x => x.key.toLowerCase() === 'content-security-policy') || {}).value;
  if (!csp) throw new Error('vercel.json sin Content-Security-Policy');
  const fi = path.join(destino, 'index.html');
  const html = fs.readFileSync(fi, 'utf8');
  const charset = '<meta charset="utf-8">';
  if (html.split(charset).length !== 2 || html.includes('http-equiv="Content-Security-Policy"')) throw new Error('index.html: no se puede poner la CSP en <meta>');
  fs.writeFileSync(fi, html.replace(charset, `${charset}\n  <meta http-equiv="Content-Security-Policy" content="${cspMeta(csp).replace(/"/g, '&quot;')}">`));
  return escribirVersion(destino);
}

// Dónde se puede publicar: publicar() borra el destino entero antes de copiar, así que nunca la raíz del repo,
// algo que la contenga ni otra carpeta del repo que no sea _publicar. Fuera del repo, solo una carpeta que no
// exista, esté vacía o lleve la marca MARCA de un build anterior de este script (nunca una carpeta cualquiera).
export const MARCA = '.pipos-publicar';
export function destinoSeguro(destino, raiz = RAIZ) {
  const d = path.resolve(destino), r = path.resolve(raiz);
  const dentro = (hijo, padre) => hijo === padre || hijo.startsWith(padre + path.sep);
  if (dentro(r, d)) throw new Error(`destino no válido (es o contiene el repositorio): ${d}`);
  if (dentro(d, r)) {
    if (!dentro(d, path.join(r, '_publicar'))) throw new Error(`destino no válido (dentro del repositorio solo _publicar): ${d}`);
    return d;
  }
  if (!fs.existsSync(d)) return d;
  if (!fs.statSync(d).isDirectory()) throw new Error(`destino no válido (no es una carpeta): ${d}`);
  const hay = fs.readdirSync(d);
  if (hay.length && !hay.includes(MARCA)) throw new Error(`destino no válido (carpeta con archivos que no son de un build anterior; falta ${MARCA}): ${d}`);
  return d;
}

export function publicar(destino, raiz = RAIZ, { modo = 'completo' } = {}) {
  destino = destinoSeguro(destino, raiz);
  fs.rmSync(destino, { recursive: true, force: true });
  const lista = archivosPublicos(raiz);
  for (const f of lista) {
    const origen = path.join(raiz, f);
    if (!fs.existsSync(origen)) throw new Error('falta ' + f + ' (está en APP de sw.js)');
    fs.mkdirSync(path.dirname(path.join(destino, f)), { recursive: true });
    fs.copyFileSync(origen, path.join(destino, f));
  }
  if (modo === 'libre') hacerLibre(destino, raiz);
  // Marca de este script: la próxima vez se puede volver a publicar aquí (y borrar lo de antes). No es de la app.
  fs.writeFileSync(path.join(destino, MARCA), 'Carpeta publicada por scripts/netlify-publicar.mjs: se borra entera en cada build.\n');
  return lista;
}

// Solo en el build de Netlify: deja netlify/functions vacía (la carpeta se queda) para que no se publique ninguna.
export function vaciarFunciones(raiz = RAIZ) {
  const dir = path.join(raiz, 'netlify', 'functions');
  if (!fs.existsSync(dir)) return [];
  const quitadas = fs.readdirSync(dir);
  for (const f of quitadas) fs.rmSync(path.join(dir, f), { recursive: true, force: true });
  return quitadas;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const destino = path.resolve(RAIZ, process.argv[2] || '_publicar');
  const modo = modoDe(process.env.PIPOS_MODO);
  // Guarda: el sitio de Víctor y Virginia nunca se publica en modo libre, aunque alguien le ponga la variable.
  if (modo === 'libre' && SITIOS_COMPLETOS.includes(String(process.env.SITE_NAME || '').trim().toLowerCase())) {
    throw new Error(`PIPOS_MODO=libre en el sitio ${process.env.SITE_NAME}, que es la versión completa de Víctor y Virginia: quita la variable de ese proyecto`);
  }
  const lista = publicar(destino, RAIZ, { modo });
  console.log(`netlify-publicar: ${lista.length} archivos en ${path.relative(RAIZ, destino) || '.'} (modo ${modo})`);
  if (modo === 'libre') {
    if (process.env.NETLIFY === 'true') {
      const q = vaciarFunciones();
      console.log(`netlify-publicar: versión libre, sin funciones (quitadas de la copia del build: ${q.join(', ') || 'ninguna'})`);
    } else console.log('netlify-publicar: versión libre (fuera de Netlify no se toca netlify/functions)');
  }
}
