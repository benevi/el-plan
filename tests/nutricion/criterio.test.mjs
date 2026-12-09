// Nutrición · el criterio escrito (docs/nutricion.md) y el código citan lo mismo, y la decisión 29 está apuntada.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { RAIZ, ruta } from '../ayuda/comun.mjs';

const doc = fs.readFileSync(ruta('docs/nutricion.md'), 'utf8');
const criterio = fs.readFileSync(ruta('docs/criterio.md'), 'utf8');
const codigo = ['js/areas/nutricion', 'js/datos'].flatMap(d => fs.readdirSync(path.join(RAIZ, d)).filter(f => f.endsWith('.js')).map(f => fs.readFileSync(path.join(RAIZ, d, f), 'utf8'))).join('\n');

test('todo identificador C-NUT citado en el código está definido en docs/nutricion.md', () => {
  const citados = [...new Set(codigo.match(/C-NUT-[A-Z]+(-\d+)?/g))];
  assert.ok(citados.length >= 15);
  assert.deepEqual(citados.filter(id => !doc.includes(id)), []);
});

test('decisión 29 en criterio.md § 20: revoca la 26 para la nutrición y la mantiene fuera', () => {
  const d29 = criterio.slice(criterio.indexOf('29. **Nutrición en la app**'));
  assert.ok(criterio.includes('**Decidida por Víctor el 09-12-2026:**'));
  assert.match(d29, /revoca la decisión 26 para la nutrición/);
  assert.match(d29, /Se mantiene de la 26/);
  assert.match(criterio, /26\. \*\*Nada de comida en la app\*\*[^\n]*Revocada para la nutrición por la decisión 29/);
  assert.ok(criterio.indexOf('29. **Nutrición') < criterio.indexOf('## 21.'), 'dentro de la sección 20');
});

test('los números clave del criterio están en el documento', () => {
  for (const t of ['Mifflin-St Jeor', '1,375', '1,55', '1,725', '−20 %', '−15 %', '500 kcal', '+10 %', '+5 %', '1500 kcal en hombres y 1200 kcal en mujeres',
    '1,6-2,2', '1,0-1,2', 'ISSN', 'ACSM', '30 %', '25 %', '14 g por cada 1000 kcal', 'factor de 0,5 a 1,8', '±10 % de la energía', '±15 % de la proteína',
    'embarazo', 'lactancia', 'diabetes con medicación', 'enfermedad renal', 'trastorno de la conducta alimentaria', 'menores de 18', 'IMC menor de 18,5',
    'gluten, crustáceos, huevo, pescado, cacahuete, soja, leche y lácteos, frutos de cáscara, apio, mostaza, sésamo, sulfitos, altramuces y moluscos']) {
    assert.ok(doc.includes(t), t);
  }
});
