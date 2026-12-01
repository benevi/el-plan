// Nada de comida en la app (CLAUDE.md: la nutrición va en otra app; decisión 26 de Víctor, 01-12-2026).
// Ningún texto de js/ (fuera de los comentarios) habla de comida, dietas, calorías, alimentos ni nutrición, y el
// prompt de la IA le pide expresamente no hacerlo. Las notas del plan (C-ANA-6) se prueban en criterio-progresion.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { RAIZ } from './ayuda/comun.mjs';

const COMIDA = /comid|\bcomer\b|\bcome\b|\bcomas\b|dieta|calor[ií]a|aliment|nutric|suplement/i;
// Lista de palabras para la frase de las copias (no se enseña como consejo).
const FUERA = new Set([path.join('js', 'datos', 'palabras.js')]);

// Quita los comentarios // de línea y /* */ (aproximado, suficiente para este código).
const sinComentarios = src => src.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map(l => l.replace(/(^|[^:'"`\\])\/\/.*$/, '$1')).join('\n');

test('ningún texto de js/ habla de comida ni dietas', () => {
  const archivos = fs.readdirSync(path.join(RAIZ, 'js'), { recursive: true }).filter(f => f.endsWith('.js')).map(f => path.join('js', f)).filter(f => !FUERA.has(f));
  assert.ok(archivos.length > 30);
  const malos = [];
  for (const f of archivos) {
    sinComentarios(fs.readFileSync(path.join(RAIZ, f), 'utf8')).split('\n').forEach((l, i) => { if (COMIDA.test(l) && !/delete r\.nutricion/.test(l)) malos.push(`${f}:${i + 1}: ${l.trim().slice(0, 120)}`); });
  }
  assert.deepEqual(malos, []);
});

test('el prompt de la IA pide no dar consejos de comida y no habla de comida en ningún otro sitio', async () => {
  const { SISTEMA, SISTEMA_SESION, SISTEMA_PLAN } = await import(path.join(RAIZ, 'api', 'entrenador.js'));
  const prohibe = 'No das consejos de comida, dieta, calorías ni suplementos (la nutrición va en otra app): hablas de entrenamiento, ritmo y medidas.';
  assert.ok(SISTEMA.includes(prohibe));
  assert.doesNotMatch([SISTEMA.replace(prohibe, ''), SISTEMA_SESION, SISTEMA_PLAN].join('\n'), COMIDA);
});
