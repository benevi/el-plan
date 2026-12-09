// Nutrición · ingredientes y recetario (docs/nutricion.md, C-NUT-REC, C-NUT-ALER y C-NUT-DATOS).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { modulo, RAIZ } from '../ayuda/comun.mjs';

const { ALIMENTOS, ALERGENOS, SECCIONES, SUSTITUTOS } = await import(modulo('js/datos/alimentos.js'));
const { RECETAS, COMPLEMENTOS } = await import(modulo('js/datos/recetas.js'));
const RC = await import(modulo('js/areas/nutricion/recetario.js'));

const LOS_14 = ['gluten', 'crustaceos', 'huevo', 'pescado', 'cacahuete', 'soja', 'lacteos', 'frutos-cascara', 'apio', 'mostaza', 'sesamo', 'sulfitos', 'altramuces', 'moluscos'];

test('los 14 alérgenos de la UE, ni uno más ni uno menos', () => {
  assert.deepEqual(Object.keys(ALERGENOS).sort(), [...LOS_14].sort());
});

test('C-NUT-REC-3: ingredientes con datos completos y coherentes', () => {
  const lista = Object.values(ALIMENTOS);
  assert.ok(lista.length >= 150 && lista.length <= 250, `${lista.length} ingredientes`);
  for (const a of lista) {
    assert.match(a.id, /^[a-z0-9-]+$/);
    assert.ok(a.n && typeof a.n === 'string', a.id);
    for (const k of ['kcal', 'p', 'h', 'g', 'f']) assert.ok(Number.isFinite(a[k]) && a[k] >= 0, `${a.id}.${k}`);
    assert.ok(a.kcal <= 900 && a.p <= 100 && a.h <= 100 && a.g <= 100, a.id);
    assert.ok(a.p + a.h + a.g + a.f <= 101, `${a.id}: más de 100 g por 100 g`);
    assert.ok(Object.prototype.hasOwnProperty.call(SECCIONES, a.sec), a.id);
    assert.ok(['ud', 'paq', 'g', 'ml', 'bas'].includes(a.compra.tipo), a.id);
    if (a.compra.tipo !== 'bas') assert.ok(a.compra.tam > 0, a.id);
    assert.ok(a.al.every(x => LOS_14.includes(x)), a.id);
    assert.ok(['v', 'l', 'h', 'c', 'p', 'm', 'a'].includes(a.o), a.id);
    // Atwater con margen (atrapa erratas); los básicos (especias) van aparte.
    if (a.compra.tipo !== 'bas' && a.kcal >= 20) {
      const k = 4 * a.p + 4 * a.h + 9 * a.g + 2 * a.f;
      assert.ok(Math.abs(k - a.kcal) / a.kcal <= 0.1, `${a.id}: ${a.kcal} kcal frente a ${k.toFixed(0)} de sus macros`);
    }
  }
  // Coherencia de origen y alérgenos.
  for (const a of lista) {
    if (a.o === 'p') assert.ok(a.al.includes('pescado'), a.id);
    if (a.o === 'm') assert.ok(a.al.includes('crustaceos') || a.al.includes('moluscos'), a.id);
    if (a.o === 'h') assert.ok(a.al.includes('huevo'), a.id);
    if (a.o === 'l') assert.ok(a.al.includes('lacteos'), a.id);
    if (a.lac) assert.equal(a.o, 'l', a.id);
  }
  assert.ok(ALIMENTOS['pan-integral'].al.includes('gluten') && !ALIMENTOS['pan-sin-gluten'].al.includes('gluten'));
  assert.ok(ALIMENTOS['copos-avena'].al.includes('gluten'), 'la avena está en la lista de cereales con gluten de la UE');
});

test('C-NUT-ALER-2: los sustitutos existen y no son el mismo ingrediente', () => {
  for (const [id, alts] of Object.entries(SUSTITUTOS)) {
    assert.ok(ALIMENTOS[id], id);
    for (const x of alts) { if (x !== null) { assert.ok(ALIMENTOS[x], `${id} → ${x}`); assert.notEqual(x, id); } }
  }
});

test('C-NUT-REC-1: al menos 150 recetas, repartidas entre las comidas', () => {
  assert.ok(RECETAS.length >= 150, `${RECETAS.length} recetas`);
  const por = c => RECETAS.filter(r => r.c.includes(c));
  assert.ok(por('desayuno').length >= 30, 'desayunos');
  assert.ok(por('comida').length >= 50, 'comidas');
  assert.ok(por('merienda').length >= 15, 'meriendas y tentempiés');
  assert.ok(por('cena').length >= 50, 'cenas');
  assert.equal(new Set(RECETAS.map(r => r.id)).size, RECETAS.length, 'ids únicos');
});

test('C-NUT-REC-2: cada receta es válida (ingredientes que existen, gramos, pasos, tiempo, tipo)', () => {
  const COMIDAS = ['desayuno', 'comida', 'merienda', 'cena'];
  const ESTACIONES = ['invierno', 'primavera', 'verano', 'otono'];
  for (const r of RECETAS) {
    assert.match(r.id, /^[a-z0-9-]+$/);
    assert.ok(r.n.length >= 5 && r.n.length <= 70, r.id);
    assert.ok(r.c.length && r.c.every(c => COMIDAS.includes(c)), r.id);
    assert.ok(['unico', 'primero', 'segundo'].includes(r.pl), r.id);
    if (r.pl !== 'unico') assert.ok(r.c.every(c => c === 'comida' || c === 'cena'), `${r.id}: primeros y segundos solo en comida y cena`);
    assert.ok(r.i.length >= 2, r.id);
    for (const [id, g] of r.i) {
      assert.ok(ALIMENTOS[id], `${r.id}: no existe el ingrediente ${id}`);
      assert.ok(g > 0 && g <= 400, `${r.id}: ${id} ${g} g`);
    }
    assert.equal(new Set(r.i.map(([id]) => id)).size, r.i.length, `${r.id}: ingrediente repetido`);
    if (r.prot) assert.ok(r.i.some(([id]) => id === r.prot), `${r.id}: la proteína principal no está en los ingredientes`);
    if (r.pl === 'segundo') assert.ok(r.prot, `${r.id}: un segundo lleva proteína principal`);
    assert.ok(r.pasos.length >= 3 && r.pasos.length <= 6, `${r.id}: ${r.pasos.length} pasos`);
    for (const p of r.pasos) assert.ok(typeof p === 'string' && p.length >= 8 && /[.!]$/.test(p), `${r.id}: «${p}»`);
    assert.ok(Number.isInteger(r.t) && r.t >= 1 && r.t <= 120, r.id);
    assert.ok([1, 2, 3].includes(r.dif), r.id);
    assert.ok(r.temp.every(e => ESTACIONES.includes(e)), r.id);
  }
});

test('C-NUT-REC-2: los macros se calculan de los ingredientes y son razonables para su comida', () => {
  for (const r of RECETAS) {
    const m = RC.MACROS[r.id];
    assert.deepEqual(m, RC.macros(r.i), r.id);
    const k = r.i.reduce((s, [id, g]) => s + ALIMENTOS[id].kcal * g / 100, 0);
    assert.equal(m.kcal, Math.round(k), r.id);
    const [min, max] = r.c.includes('merienda') ? [60, 400] : r.pl === 'primero' ? [80, 450] : r.c.includes('desayuno') ? [180, 600] : [180, 800];
    assert.ok(m.kcal >= min && m.kcal <= max, `${r.id}: ${m.kcal} kcal`);
    if (r.pl === 'segundo' || (r.pl === 'unico' && (r.c.includes('comida') || r.c.includes('cena')))) assert.ok(m.p >= 12, `${r.id}: ${m.p} g de proteína para un plato principal`);
  }
  for (const c of COMPLEMENTOS) { assert.ok(c.i.every(([id]) => ALIMENTOS[id]), c.id); assert.ok(Number.isInteger(c.max) && c.max >= 1, c.id); }
});

test('variedad real del recetario: categorías, cocinas, temporada y opciones vegetarianas y veganas en cada comida', () => {
  const cats = new Set(RECETAS.map(RC.categoria));
  for (const c of ['legumbre', 'pescado-blanco', 'pescado-azul', 'marisco', 'ave', 'carne-roja', 'huevo', 'soja', 'seitan', 'queso']) assert.ok(cats.has(c), c);
  const fams = new Set(RECETAS.map(r => RC.familia(r)).filter(Boolean));
  for (const f of ['lentejas', 'garbanzos', 'alubias', 'merluza', 'bacalao', 'salmon', 'sardina', 'caballa', 'atun', 'pollo', 'pavo', 'cerdo', 'ternera', 'huevo', 'tofu', 'tempeh', 'seitan', 'gamba', 'calamar']) assert.ok(fams.has(f), f);
  assert.ok(RECETAS.filter(r => /arroz/i.test(r.n)).length >= 4, 'arroces');
  assert.ok(RECETAS.filter(r => r.i.some(([id]) => /^pasta|fideos/.test(id))).length >= 6, 'pastas');
  assert.ok(RECETAS.filter(r => /^Crema/.test(r.n)).length >= 5, 'cremas');
  assert.ok(RECETAS.filter(r => r.cocina).length >= 10 && new Set(RECETAS.map(r => r.cocina).filter(Boolean)).size >= 5, 'otras cocinas');
  for (const e of ['invierno', 'primavera', 'verano', 'otono']) assert.ok(RECETAS.filter(r => r.temp.includes(e)).length >= 10, e);
  for (const c of ['desayuno', 'comida', 'merienda', 'cena']) {
    const de = RECETAS.filter(r => r.c.includes(c)).map(r => RC.etiquetas(r.i));
    assert.ok(de.filter(e => e.vegetariana).length >= 10, `${c}: vegetarianas`);
    assert.ok(de.filter(e => e.vegana).length >= 7, `${c}: veganas`);
  }
  // Platos principales veganos de comida y cena (sin contar primeros) para una semana sin repetir.
  for (const c of ['comida', 'cena']) assert.ok(RECETAS.filter(r => r.c.includes(c) && r.pl !== 'primero' && RC.etiquetas(r.i).vegana).length >= 10, c);
});

test('C-NUT-ALER-3: las etiquetas se calculan de los ingredientes', () => {
  const e = id => RC.etiquetas(RECETAS.find(r => r.id === id).i);
  assert.deepEqual(e('lentejas-verduras'), { vegetariana: true, vegana: true, sinGluten: true, sinLactosa: true, alergenos: [] });
  assert.equal(e('lentejas-jamon').vegetariana, false);
  assert.equal(e('tostada-burgos-tomate').vegana, false);
  assert.equal(e('tostada-burgos-tomate').vegetariana, true);
  assert.equal(e('tostada-requeson-miel').vegana, false, 'la miel no es vegana');
  assert.deepEqual(e('arroz-marisco').alergenos, ['apio', 'crustaceos', 'moluscos', 'pescado', 'sulfitos'], 'las gambas, prudentes: crustáceos y sulfitos');
  assert.equal(e('espaguetis-bolonesa').sinGluten, false);
});

test('C-NUT-MENU-3: raciones con valores de cocina', () => {
  assert.equal(RC.gramosCocina('huevo', 80), 55);
  assert.equal(RC.gramosCocina('huevo', 140), 165);
  assert.equal(RC.gramosCocina('huevo', 10), 55, 'al menos un huevo');
  assert.equal(RC.gramosCocina('aceite-oliva', 7.4), 7);
  assert.equal(RC.gramosCocina('pan-integral', 47), 45);
  assert.equal(RC.gramosCocina('pechuga-pollo', 163), 160);
  assert.equal(RC.gramosCocina('patata', 263), 275);
  assert.equal(RC.gramosCocina('tortilla-trigo', 100), 120);
  assert.equal(RC.acotarFactor(3), 1.8);
  assert.equal(RC.acotarFactor(0.1), 0.4);
  assert.equal(RC.acotarFactor(1.23), 1.25);
});

test('privacidad: el recetario es propio y no hay material de terceros en el repositorio', () => {
  // Ni PDF ni imágenes de menús en el repo, y las fuentes citadas son tablas públicas.
  const todo = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => (['.git', 'node_modules'].includes(e.name) ? [] : e.isDirectory() ? todo(path.join(d, e.name)) : [path.join(d, e.name)]));
  assert.deepEqual(todo(RAIZ).filter(f => /\.pdf$/i.test(f)), []);
  const src = fs.readFileSync(path.join(RAIZ, 'js/datos/recetas.js'), 'utf8');
  assert.doesNotMatch(src, /https?:\/\//, 'sin enlaces a webs de recetas');
  assert.doesNotMatch(src, /Adaptada de|Menú creado para/i);
});
