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
// Se quitan los identificadores fuera de las cadenas; dentro de una cadena solo se acepta la ruta de un módulo de la
// sección o la clave tal cual («nutricion», «nutricion-silencio»): un texto visible con «nutrición» o
// «nutricionista» sigue contando.
const IDENTIFICADOR = /\b\w*[Nn]utricion\w*\b/g;
const CADENA_PERMITIDA = /^(?:(?:\.{1,2}\/)*(?:[\w/.-]*areas\/)?nutricion\/[\w.-]+|nutricion(?:-\w+)?)$/;
function sinIdentificadores(linea) {
  let out = '', i = 0;
  while (i < linea.length) {
    const q = linea[i];
    if (q === "'" || q === '"' || q === '`') {
      let j = i + 1;
      while (j < linea.length && linea[j] !== q) j += linea[j] === '\\' ? 2 : 1;
      const dentro = linea.slice(i + 1, j);
      out += q + (CADENA_PERMITIDA.test(dentro) ? '' : dentro) + q;
      i = j + 1;
    } else {
      let j = i;
      while (j < linea.length && !"'\"`".includes(linea[j])) j++;
      out += linea.slice(i, j).replace(IDENTIFICADOR, '');
      i = j;
    }
  }
  return out;
}

// Quita los comentarios // de línea y /* */ (aproximado, suficiente para este código).
const sinComentarios = src => src.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map(l => l.replace(/(^|[^:'"`\\])\/\/.*$/, '$1')).join('\n');

test('ningún texto de js/ habla de comida ni dietas', () => {
  const archivos = fs.readdirSync(path.join(RAIZ, 'js'), { recursive: true }).filter(f => f.endsWith('.js')).map(f => path.join('js', f)).filter(f => !FUERA.has(f) && !f.startsWith(SECCION_NUTRICION));
  assert.ok(archivos.length > 30);
  const malos = [];
  for (const f of archivos) {
    sinComentarios(fs.readFileSync(path.join(RAIZ, f), 'utf8')).split('\n').forEach((l, i) => { if (COMIDA.test(sinIdentificadores(l))) malos.push(`${f}:${i + 1}: ${l.trim().slice(0, 120)}`); });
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
  assert.ok(COMIDA.test(sinIdentificadores("aviso('Come más proteína', nutricion)")));
  // Los textos visibles con «nutricion» o «nutricionista» también cuentan (no se tapan como identificadores).
  assert.ok(COMIDA.test(sinIdentificadores("toast('Pregunta a tu nutricionista')")));
  assert.ok(COMIDA.test(sinIdentificadores('titulo: "Plan de nutricion"')));
  assert.ok(COMIDA.test(sinIdentificadores('const t = `Tu nutricion ${x}`;')));
  assert.ok(!COMIDA.test(sinIdentificadores('const nut = normalizarNutricion(x.nutricion);')));
  assert.ok(!COMIDA.test(sinIdentificadores("import { normalizarNutricion } from '../areas/nutricion/forma.js';")));
  assert.ok(!COMIDA.test(sinIdentificadores("if (motivo === 'nutricion') guardar();")));
  // Y la sección existe donde se dice (si se mueve, esta prueba tiene que moverse con ella).
  assert.ok(fs.existsSync(path.join(RAIZ, SECCION_NUTRICION, 'motor.js')));
});

// Nutrición, parte 3 (C-NUT-IA-4): el menú tiene su propio prompt en api/_menu.js; el del entrenador no cambia ni lo
// incluye, y la sesión y el plan siguen sin hablar de comida aunque la función sea la misma.
test('el prompt del menú vive aparte (api/_menu.js) y no entra en el del entrenador', async () => {
  const { SISTEMA, SISTEMA_SESION, SISTEMA_PLAN } = await import(path.join(RAIZ, 'api', 'entrenador.js'));
  const { SISTEMA_MENU, SISTEMA_MENU_SIN_CIFRAS } = await import(path.join(RAIZ, 'api', '_menu.js'));
  for (const s of [SISTEMA, SISTEMA_SESION, SISTEMA_PLAN]) {
    assert.ok(!s.includes('planificador de menús'));
    assert.ok(!SISTEMA_MENU.includes(s.slice(0, 80)) && !SISTEMA_MENU_SIN_CIFRAS.includes(s.slice(0, 80)));
  }
  assert.match(SISTEMA_MENU, /^Eres el planificador de menús/);
});
