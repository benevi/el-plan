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
import { archivosPublicos, publicar, modoDe, hacerLibre, vaciarFunciones } from '../../scripts/netlify-publicar.mjs';
import { comprobar, leerEscrito } from '../../scripts/version.mjs';
import { peticionWeb } from '../netlify/_store-simulado.mjs';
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
    assert.match(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'), new RegExp(`<meta name="pipos-version" content="${vLibre}">`));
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
    assert.deepEqual(q.sort(), ['copia.mjs', 'entrenador-fondo.mjs', 'entrenador.mjs']);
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
