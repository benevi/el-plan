// netlify.toml frente a vercel.json: mismas cabeceras de seguridad (CSP estricta idéntica, HSTS, Permissions-Policy,
// COOP, X-Frame-Options…), mismo Cache-Control de sw.js y /api, package.json y package-lock.json redirigidos, sin
// nada secreto, y que solo se publica lo que sirve hoy Vercel (APP de sw.js, sw.js y la licencia de la letra).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ruta } from '../ayuda/comun.mjs';
import { SEGURIDAD } from '../../api/_cabeceras.js';
import { archivosPublicos, publicar } from '../../scripts/netlify-publicar.mjs';
import { leerToml } from './_toml.mjs';

const vercel = JSON.parse(fs.readFileSync(ruta('vercel.json'), 'utf8'));
const toml = leerToml(fs.readFileSync(ruta('netlify.toml'), 'utf8'));
const minus = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k.toLowerCase(), v]));
const deVercel = fuente => minus(Object.fromEntries((vercel.headers.find(h => h.source === fuente) || { headers: [] }).headers.map(h => [h.key, h.value])));
const deNetlify = para => minus((toml.headers.find(h => h.for === para) || {}).values || {});

test('las cabeceras de todo el sitio son las mismas en vercel.json, netlify.toml y api/_cabeceras.js', () => {
  const v = deVercel('/(.*)');
  assert.ok(Object.keys(v).length >= 8);
  assert.deepEqual(deNetlify('/*'), v);
  assert.deepEqual(minus(SEGURIDAD), v);
  assert.match(v['content-security-policy'], /script-src 'self';.*frame-ancestors 'none'/);
});

test('mismo Cache-Control para sw.js y /api', () => {
  assert.deepEqual(deNetlify('/sw.js'), deVercel('/sw.js'));
  assert.deepEqual(deNetlify('/api/*'), deVercel('/api/(.*)'));
});

test('package.json y package-lock.json se redirigen a / (302: Netlify no admite 307) antes que los archivos', () => {
  for (const f of ['/package.json', '/package-lock.json']) {
    const r = toml.redirects.find(x => x.from === f);
    assert.ok(r, f);
    assert.equal(r.to, '/');
    assert.equal(r.status, 302);
    assert.equal(r.force, true);
    assert.ok(vercel.redirects.some(x => x.source === f && x.destination === '/' && x.permanent === false));
  }
});

test('build sin compilar: publica _publicar con el script, Node 24 y las funciones en netlify/functions', () => {
  assert.equal(toml.build.publish, '_publicar');
  assert.equal(toml.build.command, 'node scripts/netlify-publicar.mjs');
  assert.equal(toml.build.environment.NODE_VERSION, '24');
  assert.equal(toml.functions.directory, 'netlify/functions');
  const texto = fs.readFileSync(ruta('netlify.toml'), 'utf8');
  assert.doesNotMatch(texto, /ANTHROPIC_API_KEY\s*=|APP_CODE\s*=|sk-ant-/, 'nada secreto en netlify.toml');
});

test('se publica lo mismo que sirve Vercel y nada más (ni api/, netlify/, tests/, docs/, package.json ni netlify.toml)', () => {
  const lista = archivosPublicos();
  assert.ok(lista.includes('index.html') && lista.includes('sw.js') && lista.includes('js/main.js') && lista.includes('fonts/OFL-instrument-sans.txt'));
  const prohibidos = lista.filter(f => /^(api|netlify|tests|docs|scripts|\.github|node_modules)\//.test(f) || /^(package(-lock)?\.json|netlify\.toml|vercel\.json|LEEME\.md|CLAUDE\.md|\.env.*)$/.test(f));
  assert.deepEqual(prohibidos, []);
  // Y la copia de verdad: todos los archivos, iguales byte a byte.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pipos-publicar-'));
  try {
    publicar(dir);
    for (const f of lista) assert.ok(fs.readFileSync(path.join(dir, f)).equals(fs.readFileSync(ruta(f))), f);
    const todo = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? todo(path.join(d, e.name)) : [path.relative(dir, path.join(d, e.name)).split(path.sep).join('/')]);
    assert.deepEqual(todo(dir).filter(f => f !== '.pipos-publicar').sort(), lista); // la marca del script (B3/N2)
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('Vercel no publica lo de Netlify (.vercelignore) y git no guarda .netlify ni _publicar', () => {
  const ign = fs.readFileSync(ruta('.vercelignore'), 'utf8').split('\n').map(l => l.trim());
  for (const x of ['netlify', 'netlify.toml', '_publicar']) assert.ok(ign.includes(x), x);
  const git = fs.readFileSync(ruta('.gitignore'), 'utf8').split('\n').map(l => l.trim());
  for (const x of ['.netlify', '_publicar']) assert.ok(git.includes(x), x);
});

test('cada función de Netlify declara su ruta /api (Functions v2) y el fondo es Background Function', async () => {
  const dir = ruta('netlify/functions');
  const rutas = {};
  for (const f of fs.readdirSync(dir).filter(f => f.endsWith('.mjs'))) {
    const src = fs.readFileSync(path.join(dir, f), 'utf8');
    assert.match(src, /export default async \(request, context\)/, f);
    const m = /export const config = \{ path: '([^']+)'(, background: true)? \};/.exec(src);
    assert.ok(m, f);
    rutas[f] = { path: m[1], fondo: !!m[2] };
  }
  assert.deepEqual(rutas, {
    'copia.mjs': { path: '/api/copia', fondo: false },
    'entrenador.mjs': { path: '/api/entrenador', fondo: false },
    'entrenador-fondo.mjs': { path: '/api/entrenador-fondo', fondo: true },
    'juntos.mjs': { path: '/api/juntos', fondo: false },
  });
});

test('el servidor de las e2e da las mismas cabeceras con netlify.toml (E2E_PLATAFORMA=netlify) que con vercel.json', async () => {
  const { cabecerasDe } = await import('../e2e/servidor.mjs');
  const rutas = ['/', '/index.html', '/sw.js', '/js/main.js', '/api/entrenador', '/icons/icon.svg'];
  const conVercel = rutas.map(r => cabecerasDe(r));
  process.env.E2E_PLATAFORMA = 'netlify';
  try { assert.deepEqual(rutas.map(r => cabecerasDe(r)), conVercel); } finally { delete process.env.E2E_PLATAFORMA; }
  assert.equal(conVercel[2]['cache-control'], 'no-cache');
  assert.equal(conVercel[4]['cache-control'], 'no-store');
});
