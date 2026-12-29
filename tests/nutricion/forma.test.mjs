// Nutrición · forma de S.nutricion, normalizador, guardado, copias y modo libre (docs/nutricion.md, C-NUT-DATOS).
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { modulo, ruta, estadoBase } from '../ayuda/comun.mjs';
import { est, cargarCon } from '../ayuda/node.mjs';

const F = await import(modulo('js/areas/nutricion/forma.js'));
const M = await import(modulo('js/areas/nutricion/motor.js'));
const E = await import(modulo('js/areas/nutricion/energia.js'));
const { normalizarEstado } = await import(modulo('js/nucleo/normalizar.js'));
const modo = await import(modulo('js/modo.js'));
afterEach(() => modo.usarModo('completo'));

const objetivo = E.objetivosDiarios({ sexo: 'm', peso: 62, altura: 165, edad: 38, dias: 3, objetivos: ['musculo'], nivel: 1, falta: [] });
const menu = M.montarSemana({ objetivo, nutricion: { comidas: 5 }, semana: '2026-W50', semilla: 1 });
const nutricion = () => ({
  v: 1, activo: true, comidas: 5, dieta: 'omnivora', sinLactosa: false, alergias: ['sesamo'], evitar: ['champinon'],
  gustos: { 'gazpacho': 'gusta', 'potaje-bacalao': 'rechazo' }, tupper: { activo: false, dias: [0, 1, 2, 3, 4], frecuencia: 'alterna' }, lactancia: true, semilla: 1, recientes: ['pisto'], menu: JSON.parse(JSON.stringify(menu)),
});

test('C-NUT-DATOS-2: lo bueno pasa entero por el normalizador', () => {
  const n = nutricion();
  assert.deepEqual(F.normalizarNutricion(n), n);
  assert.deepEqual(F.normalizarNutricion(F.nutricionVacia()), F.nutricionVacia());
});

test('C-NUT-DATOS-2: lo que no vale se quita o se arregla', () => {
  assert.equal(F.normalizarNutricion({ x: 1 }), null, 'sin v: 1 (restos de versiones anteriores)');
  assert.equal(F.normalizarNutricion({ ...nutricion(), v: 2 }), null);
  assert.equal(F.normalizarNutricion(null), null);
  const n = F.normalizarNutricion({
    v: 1, activo: 'sí', comidas: 7, dieta: 'carnivora', sinLactosa: 1, alergias: ['gluten', 'kiwi', 'gluten', '__proto__'], evitar: ['ok-1', 'mal id', '<b>'],
    gustos: { ok: 'gusta', 'mal id': 'gusta', otro: 'odio', __proto__: { x: 1 } }, tca: 'true', renal: true, semilla: -5, recientes: 'pisto', extra: 'fuera',
    menu: { ...JSON.parse(JSON.stringify(menu)), dias: menu.dias.slice(0, 6) },
  });
  assert.deepEqual(n, { v: 1, activo: false, comidas: 4, dieta: 'omnivora', sinLactosa: false, alergias: ['gluten'], evitar: ['ok-1'], gustos: { ok: 'gusta' }, tupper: { activo: false, dias: [0, 1, 2, 3, 4], frecuencia: 'alterna' }, semilla: 0, recientes: [], menu: null, renal: true });
  // Menú: factores acotados, ids raros fuera, comidas que no son del menú fuera.
  const raro = JSON.parse(JSON.stringify(menu));
  raro.dias[0].desayuno.platos = [{ r: 'tostada-jamon-tomate', f: 9 }, { r: '<script>', f: 1 }];
  raro.dias[0].desayuno.extras = [{ c: 'cafe-con-leche', k: 50 }];
  raro.dias[0].cena.inventada = 1;
  raro.dias[1].postre = { platos: [{ r: 'gazpacho', f: 1 }], extras: [] };
  const m = F.normalizarMenu(raro);
  assert.deepEqual(m.dias[0].desayuno, { platos: [{ r: 'tostada-jamon-tomate', f: 1.8 }], extras: [{ c: 'cafe-con-leche', k: 3 }] });
  assert.equal(m.dias[1].postre, undefined);
  assert.equal(F.normalizarMenu({ ...raro, comidas: ['desayuno', 'cena'] }), null);
  assert.equal(F.normalizarMenu({ ...raro, semana: '2026-50' }), null);
});

test('lista de la compra (parte 2): lo tachado y su semana pasan; lo raro se quita', () => {
  const n = F.normalizarNutricion({ ...nutricion(), compra: { semana: '2026-W50', tachados: ['tomate', 'ajo', 'tomate', 'mal id', '__proto__'] } });
  assert.deepEqual(n.compra, { semana: '2026-W50', tachados: ['ajo', 'tomate'] });
  assert.equal(F.normalizarNutricion({ ...nutricion(), compra: { semana: '2026-50', tachados: ['ajo'] } }).compra, undefined);
  assert.equal(F.normalizarNutricion({ ...nutricion(), compra: 'ajo' }).compra, undefined);
  assert.equal('compra' in F.normalizarNutricion(nutricion()), false, 'sin lista no aparece');
});

test('pantallas (revisión): la seguridad con que se montó el menú y la diabetes que marcó Comida pasan; lo raro se quita', () => {
  const n = F.normalizarNutricion({ ...nutricion(), menu: { ...menu, motivos: ['imc', 'tca', 'otra', 'tca'] }, desdeComida: ['diabetes', 'x'] });
  assert.deepEqual(n.menu.motivos, ['tca', 'imc'], 'en el orden de energia.js, sin repetir ni inventar');
  assert.deepEqual(n.desdeComida, ['diabetes']);
  assert.deepEqual(F.normalizarNutricion({ ...nutricion(), menu: { ...menu, motivos: [] } }).menu.motivos, []);
  assert.deepEqual(F.normalizarNutricion({ ...nutricion(), menu: { ...menu, motivos: ['posparto', 'menor'] } }).menu.motivos, ['posparto', 'menor'], 'también el posparto (si se perdiera, el menú se rehará sin fin)');
  assert.equal('motivos' in F.normalizarNutricion({ ...nutricion(), menu }).menu, false, 'sin motivos no aparece');
  assert.equal('desdeComida' in F.normalizarNutricion({ ...nutricion(), desdeComida: 'diabetes' }), false);
});

test('una receta que ya no existe en el recetario no rompe nada: el motor la salta', () => {
  const m = JSON.parse(JSON.stringify(menu));
  m.dias[0].comida.platos[0] = { r: 'receta-que-ya-no-existe', f: 1 };
  const p = M.preferencias({ comidas: 5 }, objetivo);
  assert.doesNotThrow(() => M.resumenSemana(m, p));
  assert.doesNotThrow(() => M.listaCompra(m, { perfil: {}, medidas: [], nutricion: { comidas: 5 } }));
  assert.ok(M.resumenDia(m.dias[0], p).kcal > 0);
});

test('C-NUT-DATOS-1: se guarda en pipos4 sin cambiar su forma, y lo viejo sin forma se quita', () => {
  const S = cargarCon({ pipos4: estadoBase({ nutricion: nutricion() }) });
  assert.deepEqual(S.nutricion, nutricion());
  const sinNada = cargarCon({ pipos4: estadoBase() });
  assert.equal(sinNada.nutricion, undefined, 'opcional: no se crea sola');
  const viejo = cargarCon({ pipos4: estadoBase({ nutricion: { comidas: [{ x: 1 }], objetivoKcal: 2000 } }) });
  assert.equal(viejo.nutricion, undefined);
  // La forma de siempre sigue igual.
  assert.deepEqual(Object.keys(est.nuevo()).sort(), ['ajustes', 'dolor', 'dueño', 'medidas', 'migracion', 'perfil', 'plan', 'sesiones', 'version']);
});

test('copias: exportar la lleva, importar la normaliza (y la de otra forma no entra)', () => {
  cargarCon({ pipos4: estadoBase({ nutricion: nutricion() }) });
  const copia = JSON.parse(est.exportar());
  assert.deepEqual(copia.nutricion, nutricion());
  const n = normalizarEstado(copia);
  assert.deepEqual(n.estado.nutricion, nutricion());
  assert.equal(normalizarEstado({ ...copia, nutricion: { v: 9 } }).estado.nutricion, undefined);
  // Cargar una copia con nutrición en un móvil sin ella.
  cargarCon({ pipos4: estadoBase() });
  est.importar(JSON.stringify(copia));
  assert.deepEqual(est.estado().nutricion, nutricion());
});

test('copia en la nube: un cambio de nutrición dispara la copia como los del perfil', () => {
  const src = fs.readFileSync(ruta('js/nucleo/copia.js'), 'utf8');
  const re = new RegExp(src.match(/const CAMBIOS = \/(.+)\/;/)[1]);
  assert.ok(re.test('nutricion') && re.test('nutricion-silencio') && re.test('perfil'));
});

test('versión libre: la nutrición viaja igual en sus copias', () => {
  modo.usarModo('libre');
  const x = { ...estadoBase({ nutricion: nutricion() }), dueño: 'libre', persona: { nombre: 'Ana', color: 'lima' } };
  assert.deepEqual(normalizarEstado(x).estado.nutricion, nutricion());
});

test('«Otras cosas» (C-NUT-COMPRA-4): lo tachado otra semana que la del menú se borra al normalizar', () => {
  const n = F.normalizarNutricion({ ...nutricion(), compraExtra: [{ id: 'a1', t: 'Detergente', hecho: '2026-W49' }, { id: 'a2', t: 'Pilas', hecho: '2026-W50' }, { id: 'a3', t: 'Leche' }] });
  assert.deepEqual(n.compraExtra, [{ id: 'a2', t: 'Pilas', hecho: '2026-W50' }, { id: 'a3', t: 'Leche' }]);
});
