// Versión libre en Netlify (LEEME.md, «Versión libre»): el build con PIPOS_MODO=libre publica la misma lista de
// archivos con js/modo.js en 'libre' y VERSION/HUELLAS recalculadas para esa carpeta (la precarga del service worker
// cuadra), no publica funciones (vacía netlify/functions solo en Netlify) y, por si acaso, cada función responde 404.
// Sin la variable, todo sigue exactamente igual que antes (el sitio de Víctor y Virginia).
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ruta, RAIZ } from '../ayuda/comun.mjs';
import { archivosPublicos, publicar, modoDe, hacerLibre, vaciarFunciones, destinoSeguro, cspMeta, MARCA } from '../../scripts/netlify-publicar.mjs';
import { comprobar, leerEscrito } from '../../scripts/version.mjs';
import { peticionWeb, StoreSimulado } from '../netlify/_store-simulado.mjs';
import { ponerStorePruebas } from '../../netlify/comun/entorno.mjs';
import copia from '../../netlify/functions/copia.mjs';
import entrenador from '../../netlify/functions/entrenador.mjs';
import fondo from '../../netlify/functions/entrenador-fondo.mjs';
import { SEGURIDAD } from '../../api/_cabeceras.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'pipos-libre-'));
afterEach(() => { delete process.env.PIPOS_MODO; });

test('PIPOS_MODO: vacío o «completo» → completo; «libre» → libre; cualquier otra cosa para el build', () => {
  for (const v of [undefined, '', 'completo', ' Completo ']) assert.equal(modoDe(v), 'completo');
  for (const v of ['libre', 'LIBRE', ' libre ']) assert.equal(modoDe(v), 'libre');
  for (const v of ['Libr', 'free', '1']) assert.throws(() => modoDe(v), /PIPOS_MODO no válido/);
});

test('modo libre: mismos archivos, solo cambia js/modo.js (y sw.js e index.html con su VERSION); precarga al día', () => {
  const dir = tmp();
  try {
    const lista = publicar(dir, RAIZ, { modo: 'libre' });
    assert.deepEqual(lista, archivosPublicos());
    assert.match(fs.readFileSync(path.join(dir, 'js/modo.js'), 'utf8'), /^let modo = 'libre';$/m);
    assert.deepEqual(comprobar(dir), [], 'VERSION y HUELLAS de la carpeta publicada al día');
    const distintos = lista.filter(f => !fs.readFileSync(path.join(dir, f)).equals(fs.readFileSync(ruta(f))));
    assert.deepEqual(distintos.sort(), ['index.html', 'js/modo.js', 'sw.js']);
    const vLibre = leerEscrito(fs.readFileSync(path.join(dir, 'sw.js'), 'utf8')).version;
    const vRepo = leerEscrito(fs.readFileSync(ruta('sw.js'), 'utf8')).version;
    assert.notEqual(vLibre, vRepo, 'cada sitio con su propia caché');
    const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
    assert.match(html, new RegExp(`<meta name="pipos-version" content="${vLibre}">`));
    // La CSP en <meta> (GitHub Pages no pone cabeceras): la de vercel.json sin frame-ancestors, justo tras el charset.
    const m = html.match(/<meta charset="utf-8">\n {2}<meta http-equiv="Content-Security-Policy" content="([^"]+)">/);
    assert.ok(m, 'sin CSP en <meta> al principio del <head>');
    assert.equal(m[1], cspMeta(SEGURIDAD['Content-Security-Policy']));
    assert.doesNotMatch(m[1], /frame-ancestors/);
    assert.match(m[1], /^default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' https:\/\/i\.ytimg\.com;.*connect-src 'self'; media-src 'self' blob:; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'$/);
    assert.throws(() => hacerLibre(dir), /exactamente una línea/, 'no se convierte dos veces');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('modo completo: byte a byte lo del repo (el sitio de Víctor y Virginia no cambia)', () => {
  const dir = tmp();
  try {
    for (const f of publicar(dir)) assert.ok(fs.readFileSync(path.join(dir, f)).equals(fs.readFileSync(ruta(f))), f);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('el script con PIPOS_MODO=libre: publica la versión libre; fuera de Netlify no toca netlify/functions', () => {
  const dir = tmp();
  try {
    const antes = fs.readdirSync(ruta('netlify/functions')).sort();
    const salida = execFileSync(process.execPath, [ruta('scripts/netlify-publicar.mjs'), path.join(dir, 'pub')], { env: { ...process.env, PIPOS_MODO: 'libre', NETLIFY: '' }, encoding: 'utf8' });
    assert.match(salida, /modo libre/);
    assert.match(fs.readFileSync(path.join(dir, 'pub/js/modo.js'), 'utf8'), /let modo = 'libre';/);
    assert.deepEqual(fs.readdirSync(ruta('netlify/functions')).sort(), antes);
    assert.throws(() => execFileSync(process.execPath, [ruta('scripts/netlify-publicar.mjs'), path.join(dir, 'otra')], { env: { ...process.env, PIPOS_MODO: 'libr' }, stdio: 'pipe' }));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('en el build de Netlify, vaciarFunciones deja netlify/functions vacía (sobre una copia, no el repo)', () => {
  const dir = tmp();
  try {
    fs.cpSync(ruta('netlify'), path.join(dir, 'netlify'), { recursive: true });
    const q = vaciarFunciones(dir);
    assert.deepEqual(q.sort(), ['copia.mjs', 'entrenador-fondo.mjs', 'entrenador.mjs', 'juntos.mjs']);
    assert.deepEqual(fs.readdirSync(path.join(dir, 'netlify/functions')), []);
    assert.ok(fs.existsSync(path.join(dir, 'netlify/comun/web.mjs')));
    assert.deepEqual(vaciarFunciones(path.join(dir, 'no-existe')), []);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('con PIPOS_MODO=libre las funciones responden 404 sin tocar nada (y no-store con las cabeceras de seguridad)', async () => {
  process.env.PIPOS_MODO = 'libre';
  for (const [f, r] of [[copia, '/api/copia'], [entrenador, '/api/entrenador'], [fondo, '/api/entrenador-fondo']]) {
    const res = await f(peticionWeb({ ruta: r }), {});
    assert.equal(res.status, 404, r);
    assert.equal(res.headers.get('cache-control'), 'no-store');
    assert.equal(res.headers.get('content-security-policy'), SEGURIDAD['Content-Security-Policy']);
  }
});

test('B3 · publicar nunca borra el repo ni otra carpeta suya: solo _publicar o fuera del repo', () => {
  for (const mal of [RAIZ, path.dirname(RAIZ), path.join(RAIZ, 'js'), path.join(RAIZ, 'docs/x'), path.join(RAIZ, '_publicarx')]) {
    assert.throws(() => destinoSeguro(mal), /destino no válido/, mal);
    assert.throws(() => publicar(mal), /destino no válido/, mal);
  }
  assert.ok(fs.existsSync(ruta('js/main.js')));
  assert.equal(destinoSeguro(path.join(RAIZ, '_publicar')), path.join(RAIZ, '_publicar'));
  assert.equal(destinoSeguro(path.join(os.tmpdir(), 'pipos-no-existe-' + process.pid)), path.join(os.tmpdir(), 'pipos-no-existe-' + process.pid));
});

test('M1 · el build falla con PIPOS_MODO=libre en el proyecto de Víctor y Virginia (SITE_NAME plan-app-pipos)', () => {
  const dir = tmp();
  try {
    assert.throws(() => execFileSync(process.execPath, [ruta('scripts/netlify-publicar.mjs'), path.join(dir, 'p')], { env: { ...process.env, PIPOS_MODO: 'libre', SITE_NAME: 'plan-app-pipos', NETLIFY: '' }, stdio: 'pipe' }),
      e => /versión completa de Víctor y Virginia/.test(String(e.stderr)));
    assert.equal(fs.existsSync(path.join(dir, 'p')), false, 'no publica nada');
    execFileSync(process.execPath, [ruta('scripts/netlify-publicar.mjs'), path.join(dir, 'p')], { env: { ...process.env, PIPOS_MODO: '', SITE_NAME: 'plan-app-pipos', NETLIFY: '' }, stdio: 'pipe' });
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('M1 · en el sitio de Víctor y Virginia (context.site.name) las funciones no se apagan aunque llegue PIPOS_MODO=libre', async () => {
  process.env.PIPOS_MODO = 'libre';
  const { sitioLibre } = await import('../../netlify/comun/libre.mjs');
  assert.equal(sitioLibre({ site: { name: 'plan-app-pipos' } }), false);
  assert.equal(sitioLibre({ site: { name: 'pipos-libre' } }), true);
  assert.equal(sitioLibre({}), true);
  ponerStorePruebas(new StoreSimulado());
  try {
    const res = await copia(peticionWeb({ ruta: '/api/copia', metodo: 'GET' }), { site: { name: 'plan-app-pipos' } });
    assert.equal(res.status, 405, 'atiende como siempre (GET → 405)');
  } finally { ponerStorePruebas(null); }
});

test('GitHub Pages: el flujo publica la versión libre en cada push a main, con acciones fijadas y sin tocar la CI', () => {
  const y = fs.readFileSync(ruta('.github/workflows/pages.yml'), 'utf8');
  assert.match(y, /on:\n {2}push:\n {4}branches: \[main\]\n {2}workflow_dispatch:/);
  assert.match(y, /pages: write/); assert.match(y, /id-token: write/); assert.match(y, /concurrency:/);
  assert.match(y, /PIPOS_MODO: libre/);
  assert.match(y, /node scripts\/netlify-publicar\.mjs _publicar/);
  assert.match(y, /path: _publicar/);
  const usos = [...y.matchAll(/uses: (\S+)/g)].map(m => m[1]);
  assert.deepEqual(usos.map(u => u.split('@')[0]), ['actions/checkout', 'actions/setup-node', 'actions/configure-pages', 'actions/upload-pages-artifact', 'actions/deploy-pages']);
  for (const u of usos) assert.match(u, /@[0-9a-f]{40}$/, 'acción sin fijar a un commit: ' + u);
  assert.doesNotMatch(y, /secrets\.|ANTHROPIC|APP_CODE/);
  assert.doesNotMatch(fs.readFileSync(ruta('.github/workflows/ci.yml'), 'utf8'), /pages/i);
});

test('sw.js solo borra sus propias cachés (pipos-app-* y las de main), nunca las de otras apps del origen', () => {
  const sw = fs.readFileSync(ruta('sw.js'), 'utf8');
  assert.match(sw, /const esNuestra = k => k\.startsWith\(PREFIJO\) \|\| DE_MAIN\.includes\(k\) \|\| \/\^pipos-\\d\/\.test\(k\);/);
  assert.match(sw, /if \(k !== VERSION && esNuestra\(k\)\) await caches\.delete\(k\);/);
  assert.match(sw, /const DE_MAIN = \['elplan-v3\.3\.0', 'elplan-v3\.3\.0-ext'\];/);
  const arranque = fs.readFileSync(ruta('js/arranque.js'), 'utf8');
  assert.match(arranque, /rs\.filter\(function \(r\) \{ return r\.scope === ambito; \}\)/, 'el vigilante solo da de baja su service worker');
});

test('N2 · fuera del repo solo publica en una carpeta nueva, vacía o de un build anterior (con su marca)', () => {
  const dir = tmp();
  try {
    publicar(path.join(dir, 'nueva'));
    assert.ok(fs.existsSync(path.join(dir, 'nueva', MARCA)), 'deja su marca');
    publicar(path.join(dir, 'nueva'), RAIZ, { modo: 'libre' }); // encima de un build anterior, sí
    fs.mkdirSync(path.join(dir, 'vacia')); publicar(path.join(dir, 'vacia'));
    fs.mkdirSync(path.join(dir, 'ajena')); fs.writeFileSync(path.join(dir, 'ajena', 'importante.txt'), 'no borrar');
    assert.throws(() => publicar(path.join(dir, 'ajena')), /no son de un build anterior/);
    assert.equal(fs.readFileSync(path.join(dir, 'ajena', 'importante.txt'), 'utf8'), 'no borrar');
    fs.writeFileSync(path.join(dir, 'archivo'), 'x');
    assert.throws(() => destinoSeguro(path.join(dir, 'archivo')), /no es una carpeta/);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('N1 · sw.js borra también las cachés antiguas de esta app (pipos-5.x.y) y ninguna otra', async () => {
  const sw = fs.readFileSync(ruta('sw.js'), 'utf8');
  const def = sw.match(/const DE_MAIN = [^\n]+\n(?:\/\/[^\n]*\n)*const esNuestra = [^\n]+/)[0];
  const esNuestra = new Function(`const PREFIJO = 'pipos-app-'; ${def}; return esNuestra;`)();
  for (const k of ['pipos-app-abc123', 'pipos-5.0.0', 'pipos-5.12.3', 'elplan-v3.3.0', 'elplan-v3.3.0-ext']) assert.equal(esNuestra(k), true, k);
  for (const k of ['otra-app-v1', 'pipos', 'pipos-otra', 'elplan-v3.4.0', 'workbox-precache-v2']) assert.equal(esNuestra(k), false, k);
});
