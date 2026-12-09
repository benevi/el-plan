// La decisión 26 (01-12-2026) sigue vigente fuera de la nutrición: la decisión 29 (09-12-2026, docs/criterio.md § 20)
// trae la nutrición a la app, pero solo en su sección (js/areas/nutricion/, js/datos/alimentos.js y recetas.js).
// Ningún otro texto de js/ (fuera de los comentarios) habla de comida, dietas, calorías, alimentos ni nutrición, y el
// prompt de la IA le pide expresamente no hacerlo. Las notas del plan (C-ANA-6) se prueban en criterio-progresion.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { RAIZ } from './ayuda/comun.mjs';

const COMIDA = /comid|\bcomer\b|\bcome\b|\bcomas\b|dieta|calor[ií]a|aliment|nutric|suplement/i;
// Lista de palabras para la frase de las copias (no se enseña como consejo) y la sección de nutrición (decisión 29).
const FUERA = new Set([path.join('js', 'datos', 'palabras.js'), path.join('js', 'datos', 'alimentos.js'), path.join('js', 'datos', 'recetas.js')]);
const SECCION_NUTRICION = path.join('js', 'areas', 'nutricion') + path.sep;
// Fuera de la sección, el núcleo solo nombra la clave del estado y el módulo de su forma (identificadores, no textos).
const IDENTIFICADORES = /\b\w*[Nn]utricion\w*\b|areas\/nutricion\/[\w.]+/g;

// Quita los comentarios // de línea y /* */ (aproximado, suficiente para este código).
const sinComentarios = src => src.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map(l => l.replace(/(^|[^:'"`\\])\/\/.*$/, '$1')).join('\n');

test('ningún texto de js/ habla de comida ni dietas', () => {
  const archivos = fs.readdirSync(path.join(RAIZ, 'js'), { recursive: true }).filter(f => f.endsWith('.js')).map(f => path.join('js', f)).filter(f => !FUERA.has(f) && !f.startsWith(SECCION_NUTRICION));
  assert.ok(archivos.length > 30);
  const malos = [];
  for (const f of archivos) {
    sinComentarios(fs.readFileSync(path.join(RAIZ, f), 'utf8')).split('\n').forEach((l, i) => { if (COMIDA.test(l.replace(IDENTIFICADORES, ''))) malos.push(`${f}:${i + 1}: ${l.trim().slice(0, 120)}`); });
  }
  assert.deepEqual(malos, []);
});

test('el prompt de la IA pide no dar consejos de comida y no habla de comida en ningún otro sitio', async () => {
  const { SISTEMA, SISTEMA_SESION, SISTEMA_PLAN } = await import(path.join(RAIZ, 'api', 'entrenador.js'));
  const prohibe = 'No das consejos de comida, dieta, calorías ni suplementos (la nutrición va en otra app): hablas de entrenamiento, ritmo y medidas.';
  assert.ok(SISTEMA.includes(prohibe));
  assert.doesNotMatch([SISTEMA.replace(prohibe, ''), SISTEMA_SESION, SISTEMA_PLAN].join('\n'), COMIDA);
});

test('la excepción de la nutrición es estrecha: solo su sección y los identificadores del núcleo', () => {
  // Un texto de comida fuera de la sección sigue fallando aunque lleve la palabra «nutricion» al lado.
  assert.ok(COMIDA.test("aviso('Come más proteína', nutricion)".replace(IDENTIFICADORES, '')));
  assert.ok(!COMIDA.test('const nut = normalizarNutricion(x.nutricion);'.replace(IDENTIFICADORES, '')));
  assert.ok(!COMIDA.test("import { normalizarNutricion } from '../areas/nutricion/forma.js';".replace(IDENTIFICADORES, '')));
  // Y la sección existe donde se dice (si se mueve, esta prueba tiene que moverse con ella).
  assert.ok(fs.existsSync(path.join(RAIZ, SECCION_NUTRICION, 'motor.js')));
});
