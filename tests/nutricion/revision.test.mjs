// Nutrición · reproducciones de la revisión del PR 68 (docs/nutricion.md). Cada prueba fallaba antes del arreglo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modulo } from '../ayuda/comun.mjs';

const E = await import(modulo('js/areas/nutricion/energia.js'));
const M = await import(modulo('js/areas/nutricion/motor.js'));
const RC = await import(modulo('js/areas/nutricion/recetario.js'));
const F = await import(modulo('js/areas/nutricion/forma.js'));
const { ALIMENTOS } = await import(modulo('js/datos/alimentos.js'));
const { RECETAS } = await import(modulo('js/datos/recetas.js'));

const HOY = new Date('2026-12-09');
// Estado mínimo de la app con perfil, una medida y la nutrición.
const estado = (salud = {}, nutricion = {}, datos = {}) => ({
  dueño: 'x',
  perfil: { objetivos: ['perder'], nivel: 1, disponibilidad: { dias: 3 }, datos: { sexo: 'm', altura: 165, nacimiento: '1992', ...datos }, salud },
  medidas: [{ fecha: '2026-12-01', peso: 70 }],
  nutricion: { v: 1, comidas: 4, ...nutricion },
});
const platos = menu => menu.dias.flatMap((d, i) => Object.entries(d).flatMap(([c, cm]) => cm.platos.map((x, j) => ({ dia: i, c, j, ...x }))));
const idsDetalle = (x, ...a) => (M.detallePlato(x, ...a) || { ingredientes: [] }).ingredientes.map(g => g.id);
const idsCompra = lista => lista.secciones.flatMap(s => s.items.map(i => i.id));
const conRiesgo = ids => ids.filter(id => ALIMENTOS[id] && ALIMENTOS[id].noEmb);

test('1 · embarazo: detalle, compra, alternativas y cambio no dependen de pasar el objetivo (C-NUT-SEG-5)', () => {
  const S = estado({ embarazo: 20 });
  const r = M.menuDesdeEstado(S, { semana: '2026-W50', semilla: 0, hoy: HOY });
  assert.ok(r.ok);
  assert.deepEqual(r.menu.seg, ['embarazo']);
  S.nutricion.menu = r.menu;
  // Platos con jamón serrano o salmón ahumado en la receta original: con embarazo se cambian siempre.
  const riesgo = RECETAS.filter(x => x.i.some(([id]) => ALIMENTOS[id].noEmb)).slice(0, 12).map(x => ({ r: x.id, f: 1 }));
  assert.ok(riesgo.length >= 5);
  for (const x of [...platos(r.menu), ...riesgo]) {
    // Desde el estado, desde S.nutricion (con el menú guardado) o con el menú aparte: nunca vuelve el jamón.
    assert.deepEqual(conRiesgo(idsDetalle(x, S)), [], `${x.r} (estado)`);
    assert.deepEqual(conRiesgo(idsDetalle(x, S.nutricion)), [], `${x.r} (S.nutricion)`);
    assert.deepEqual(conRiesgo(idsDetalle(x, {}, r.menu)), [], `${x.r} (menu.seg)`);
  }
  assert.deepEqual(conRiesgo(idsCompra(M.listaCompra(r.menu, {}))), []);
  assert.deepEqual(conRiesgo(idsCompra(M.listaCompra(r.menu, S))), []);
  for (const x of platos(r.menu).slice(0, 10)) {
    for (const a of M.alternativas(r.menu, x.dia, x.c, x.j, {})) assert.deepEqual(conRiesgo(RC.plato(a, M.preferencias({}, r.menu)).i.map(([id]) => id)), [], a.r);
    const c = M.cambiarPlato(r.menu, x.dia, x.c, x.j, {});
    if (c) assert.deepEqual(c.menu.seg, ['embarazo']);
  }
  // La marca sobrevive al normalizador (copias, espejo, carga).
  assert.deepEqual(F.normalizarMenu(JSON.parse(JSON.stringify(r.menu))).seg, ['embarazo']);
});

test('2 · posparto con «perder grasa»: sin déficit mientras la lactancia no sea un «no» expreso (C-NUT-SEG-2)', () => {
  const o = s => E.objetivosDiarios(E.datosNutricion(s, HOY));
  const pp = o(estado({ posparto: 4 }));
  assert.equal(pp.ajuste, 0);
  assert.ok(pp.seguridad.motivos.includes('posparto'));
  assert.deepEqual(pp.cuidados, ['embarazo']);
  assert.ok(o(estado({ posparto: 52 })).seguridad.motivos.includes('posparto'));
  // Con «no doy el pecho» expreso, o pasado el año, vuelve el objetivo normal.
  assert.ok(o(estado({ posparto: 4 }, { lactancia: false })).ajuste < 0);
  assert.ok(o(estado({ posparto: 60 })).ajuste < 0);
  // La lactancia expresa es su propio motivo (con energía extra, C-NUT-ENER-5).
  assert.ok(o(estado({ posparto: 4 }, { lactancia: true })).seguridad.motivos.includes('lactancia'));
  // El «no» expreso a la lactancia se guarda (el normalizador no lo pierde).
  assert.equal(F.normalizarNutricion({ v: 1, lactancia: false }).lactancia, false);
});

test('3 · embarazo y lactancia: energía extra de EFSA 2013 (C-NUT-ENER-5)', () => {
  const o = (salud, nut = {}) => E.objetivosDiarios(E.datosNutricion(estado(salud, nut), HOY));
  const base = o({});
  for (const [semanas, extra] of [[8, 70], [13, 70], [14, 260], [27, 260], [28, 500], [38, 500]]) {
    const x = o({ embarazo: semanas });
    assert.equal(x.extra, extra, `semana ${semanas}`);
    assert.ok(Math.abs(x.kcal - (x.mantenimiento + extra)) <= 5, `semana ${semanas}: ${x.kcal}`);
    assert.equal(x.ajuste, 0);
    assert.ok(x.kcal > base.kcal);
  }
  const l = o({}, { lactancia: true });
  assert.equal(l.extra, 500);
  assert.ok(Math.abs(l.kcal - (l.mantenimiento + 500)) <= 5);
  assert.match(l.seguridad.texto, /energía extra/);
  assert.equal(base.extra, 0);
});

test('4 · procesada ≤ 3 por ingrediente, también en complementos; ≤ 1 con tensión alta (C-NUT-FREC-1, C-NUT-SEG-7)', () => {
  const contar = (menu, p) => menu.dias.reduce((s, d) => s + Object.values(d).reduce((t, cm) =>
    t + cm.platos.filter(x => RC.plato(x, p).i.some(([id]) => ALIMENTOS[id].gr === 'procesada')).length
      + cm.extras.filter(x => RC.extra(x, p).i.some(([id]) => ALIMENTOS[id].gr === 'procesada')).reduce((u, x) => u + x.k, 0), 0), 0);
  for (let s = 0; s < 16; s++) {
    for (const hipertension of [false, true]) {
      const salud = hipertension ? { hipertension: 'controlada' } : {};
      const S = estado(salud, { comidas: [3, 4, 5][s % 3] }, { sexo: s % 2 ? 'h' : 'm' });
      const r = M.menuDesdeEstado(S, { semana: `2026-W${10 + s}`, semilla: s, hoy: HOY });
      const p = M.preferencias(S, r.menu);
      const n = contar(r.menu, p);
      assert.ok(n <= (hipertension ? 1 : 3), `semilla ${s} ${hipertension ? 'tensión' : ''}: ${n}`);
      assert.equal(M.resumenSemana(r.menu, p).frecuencias.procesada, n, 'el resumen cuenta lo mismo');
      if (hipertension) {
        const todos = r.menu.dias.flatMap(d => Object.values(d).flatMap(cm => [...cm.platos.flatMap(x => RC.plato(x, p).i), ...cm.extras.flatMap(x => RC.extra(x, p).i)]));
        assert.deepEqual(todos.filter(([id]) => ALIMENTOS[id].sal).map(([id]) => id), [], 'sin curados ni salsa de soja');
        assert.ok(r.menu.avisos.some(a => a.tipo === 'seguridad' && /tensión alta/.test(a.texto)));
      }
    }
  }
});

test('5 · reparto AESAN 2022: carne ≤ 3 (roja ≤ 1), legumbres ≥ 4, pescado 3-4 con azul, huevo 3-4 (C-NUT-FREC-1/2)', () => {
  const objetivo = E.objetivosDiarios({ sexo: 'h', peso: 84, altura: 178, edad: 41, dias: 4, objetivos: ['perder', 'fuerza'], nivel: 2, falta: [] });
  for (let s = 0; s < 16; s++) {
    const nutricion = { comidas: [3, 4, 5][s % 3] };
    const menu = M.montarSemana({ objetivo, nutricion, semana: `2026-W${10 + s}`, semilla: s });
    const f = M.resumenSemana(menu, M.preferencias(nutricion, objetivo)).frecuencias;
    assert.ok(f.carne <= 3 && f.carneRoja <= 1, `carne ${f.carne}, roja ${f.carneRoja}`);
    assert.ok(f.legumbre >= 4, `legumbre ${f.legumbre}`);
    assert.ok(f.pescado >= 3 && f.pescado <= 4 && f.azul >= 1 && f.azul <= 2, `pescado ${f.pescado}, azul ${f.azul}`);
    assert.ok(f.huevo <= 4, `huevo ${f.huevo}`);
  }
});

test('6 · rendimiento: el peor caso conocido se monta rápido (C-NUT-MENU-5)', () => {
  // En un PC tarda menos de 150 ms; el tope de la prueba deja margen para máquinas de CI lentas.
  const casos = [
    [{ sexo: 'h', peso: 84, altura: 178, edad: 30, dias: 4, objetivos: ['musculo'], nivel: 2, falta: [] }, { dieta: 'vegana', comidas: 5, alergias: ['soja'] }],
    [{ sexo: 'h', peso: 110, altura: 178, edad: 30, dias: 6, objetivos: ['musculo'], nivel: 2, falta: [] }, { dieta: 'vegana', comidas: 3, alergias: ['soja', 'gluten'] }],
    [{ sexo: 'h', peso: 62, altura: 178, edad: 30, dias: 6, objetivos: ['resistencia'], nivel: 3, falta: [], renal: true }, { dieta: 'omnivora', comidas: 5 }],
    [{ sexo: 'h', peso: 50, altura: 178, edad: 30, dias: 6, objetivos: ['resistencia'], nivel: 3, falta: [], renal: true }, { dieta: 'vegetariana', comidas: 5 }],
  ];
  const tiempos = [];
  for (const [pf, nutricion] of casos) {
    const objetivo = E.objetivosDiarios(pf);
    M.montarSemana({ objetivo, nutricion, semana: '2026-W01', semilla: 99 }); // en caliente
    for (let s = 0; s < 3; s++) {
      const t = performance.now();
      M.montarSemana({ objetivo, nutricion, semana: `2026-W1${s}`, semilla: s });
      tiempos.push(performance.now() - t);
    }
  }
  const peor = Math.max(...tiempos);
  assert.ok(peor < 600, `peor ${Math.round(peor)} ms`);
});

test('7 · tolerancias asimétricas: riñón → la proteína es techo; IMC < 18,5 → la energía es suelo (C-NUT-MENU-5)', () => {
  const renal = E.objetivosDiarios({ sexo: 'm', peso: 62, altura: 163, edad: 50, dias: 2, objetivos: ['salud'], nivel: 1, falta: [], renal: true });
  assert.deepEqual(renal.tolerancia, { energia: 'suelo', proteina: 'techo' });
  const delgado = E.objetivosDiarios({ sexo: 'h', peso: 50, altura: 178, edad: 30, dias: 4, objetivos: ['perder'], nivel: 2, falta: [] });
  assert.equal(delgado.tolerancia.energia, 'suelo');
  assert.equal(E.objetivosDiarios({ sexo: 'h', peso: 84, altura: 178, edad: 30, dias: 4, objetivos: ['perder'], nivel: 2, falta: [] }).tolerancia.energia, 'banda');
  // IMC bajo: ningún día por debajo de la energía.
  for (let s = 0; s < 4; s++) {
    const nutricion = { comidas: [3, 4, 5][s % 3] };
    const menu = M.montarSemana({ objetivo: delgado, nutricion, semana: `2026-W2${s}`, semilla: s });
    for (const d of M.resumenSemana(menu, M.preferencias(nutricion, delgado)).dias) assert.ok(M.desvio(d, delgado).k >= -0.005, JSON.stringify(M.desvio(d, delgado)));
  }
  // Riñón: la semana queda por debajo de la referencia de proteína. Con 0,8 g/kg y la energía de mantenimiento
  // (menos del 12 % de la energía en proteína) algún día puede pasarse un poco con este recetario: el menú lo avisa.
  for (let s = 0; s < 6; s++) {
    const nutricion = { comidas: [3, 4, 5][s % 3] };
    const menu = M.montarSemana({ objetivo: renal, nutricion, semana: `2026-W2${s}`, semilla: s });
    const v = M.resumenSemana(menu, M.preferencias(nutricion, renal)).dias.map(d => M.desvio(d, renal));
    assert.ok(v.reduce((t, x) => t + x.p, 0) / 7 <= 0.01, `media ${JSON.stringify(v)}`);
    assert.ok(v.every(x => x.p <= 0.30 && x.k >= -0.10), JSON.stringify(v));
    if (v.some(x => x.p > 0.005)) assert.ok(menu.avisos.some(a => a.tipo === 'objetivo'));
  }
});

test('8 · alergia a crustáceos y moluscos: el marisco pasa a otro pescado y la semana sigue con 3-4 (C-NUT-FREC-3)', () => {
  const objetivo = E.objetivosDiarios({ sexo: 'm', peso: 62, altura: 165, edad: 35, dias: 3, objetivos: ['salud'], nivel: 1, falta: [] });
  for (let s = 0; s < 20; s++) {
    const nutricion = { comidas: [3, 4, 5][s % 3], alergias: ['crustaceos', 'moluscos'] };
    const menu = M.montarSemana({ objetivo, nutricion, semana: `2026-W${10 + s}`, semilla: s });
    const f = M.resumenSemana(menu, M.preferencias(nutricion, objetivo)).frecuencias;
    assert.ok(f.pescado >= 3 && f.pescado <= 4, `semilla ${s}: pescado ${f.pescado}`);
    assert.ok(!(menu.avisos || []).some(a => a.tipo === 'frecuencia'));
  }
  // Sin ningún pescado permitido no se pide pescado ni se avisa de él; las legumbres siguen.
  const nutricion = { alergias: ['pescado', 'crustaceos', 'moluscos'] };
  const menu = M.montarSemana({ objetivo, nutricion, semana: '2026-W30', semilla: 1 });
  assert.equal(M.resumenSemana(menu, M.preferencias(nutricion, objetivo)).frecuencias.pescado, 0);
  assert.ok(!(menu.avisos || []).some(a => /pescado/.test(a.texto)));
});

test('9 · embarazo: yema poco hecha con nota y queso de corteza enmohecida fuera (C-NUT-SEG-5)', () => {
  const emb = M.preferencias({}, { seg: ['embarazo'] }), normal = M.preferencias({});
  const conYema = RECETAS.filter(r => r.yema);
  assert.ok(conYema.length >= 5);
  for (const r of conYema) {
    assert.ok(RC.plato({ r: r.id, f: 1 }, emb).notas.some(n => /yema/.test(n)), r.id);
    assert.ok(!RC.plato({ r: r.id, f: 1 }, normal).notas.some(n => /yema/.test(n)), r.id);
  }
  assert.equal(ALIMENTOS['queso-cabra'].noEmb, true);
  for (const r of RECETAS.filter(x => x.i.some(([id]) => id === 'queso-cabra'))) {
    const pl = RC.plato({ r: r.id, f: 1 }, emb);
    if (pl) assert.ok(!pl.i.some(([id]) => id === 'queso-cabra'), r.id);
  }
});

test('10 · productos comerciales: alérgenos prudentes y nota de revisar la etiqueta (C-NUT-ALER-4)', () => {
  assert.deepEqual(ALIMENTOS.seitan.al, ['gluten', 'soja']);
  assert.deepEqual(ALIMENTOS.gambas.al, ['crustaceos', 'sulfitos']);
  assert.ok(ALIMENTOS['jamon-cocido'].al.includes('lacteos'));
  assert.ok(ALIMENTOS['pavo-fiambre'].al.includes('lacteos'));
  for (const id of ['seitan', 'gambas', 'jamon-cocido', 'pavo-fiambre']) assert.equal(ALIMENTOS[id].revisar, true, id);
  const p = M.preferencias({});
  const conSeitan = RECETAS.find(r => r.i.some(([id]) => id === 'seitan'));
  assert.ok(RC.plato({ r: conSeitan.id, f: 1 }, p).notas.some(n => /Revisa la etiqueta/.test(n) && /seitán/i.test(n) && /gluten o soja/.test(n)));
  // Con alergia a la soja, el seitán no sale; con alergia a los sulfitos, las gambas tampoco.
  assert.ok(!RC.vale('seitan', M.preferencias({ alergias: ['soja'] })));
  assert.ok(!RC.vale('gambas', M.preferencias({ alergias: ['sulfitos'] })));
});

test('11 · datos revisados con BEDCA y USDA', () => {
  const a = ALIMENTOS;
  assert.ok(a.mejillones.kcal >= 160 && a.mejillones.kcal <= 180 && a.mejillones.p >= 22 && a.mejillones.p <= 25);
  assert.ok(a['salmon-ahumado'].kcal >= 180 && a['salmon-ahumado'].kcal <= 200 && a['salmon-ahumado'].g >= 10 && a['salmon-ahumado'].g <= 12);
  assert.ok(a.puerro.kcal >= 26 && a.puerro.kcal <= 31);
});

test('12 · edad por año: 18 cuenta como posible menor y no recibe déficit (C-NUT-SEG-2)', () => {
  const S = estado({}, {}, { sexo: 'h', nacimiento: '2008' });
  const o = E.objetivosDiarios(E.datosNutricion(S, new Date('2026-01-02')));
  assert.ok(o.seguridad.motivos.includes('menor'));
  assert.equal(o.ajuste, 0);
  assert.ok(E.objetivosDiarios(E.datosNutricion({ ...S, perfil: { ...S.perfil, datos: { ...S.perfil.datos, nacimiento: '2007' } } }, new Date('2026-01-02'))).ajuste < 0);
});

test('14 · avisos con tipo; con TCA ningún texto habla de energía, proteína ni objetivos (C-NUT-MENU-6, C-NUT-SEG-4)', () => {
  const tca = E.objetivosDiarios({ sexo: 'h', peso: 84, altura: 178, edad: 30, dias: 4, objetivos: ['musculo'], nivel: 2, falta: [], tca: true });
  assert.equal(tca.ocultarCifras, true);
  const nutricion = { dieta: 'vegana', comidas: 5, alergias: ['soja', 'gluten'] };
  const menu = M.montarSemana({ objetivo: tca, nutricion, semana: '2026-W40', semilla: 3 });
  assert.ok(menu.avisos.length >= 2);
  for (const a of menu.avisos) {
    assert.ok(['seguridad', 'objetivo', 'frecuencia', 'variedad'].includes(a.tipo), a.tipo);
    assert.doesNotMatch(a.texto, /energ[ií]a|prote[ií]na|objetivo|kcal|calor[ií]a/i, a.texto);
  }
  assert.ok(menu.avisos.some(a => a.tipo === 'seguridad'));
  // Sin TCA, el de objetivo sí lo dice (y es otro tipo que el de seguridad).
  const normal = E.objetivosDiarios({ sexo: 'h', peso: 84, altura: 178, edad: 30, dias: 4, objetivos: ['musculo'], nivel: 2, falta: [] });
  const m2 = M.montarSemana({ objetivo: normal, nutricion, semana: '2026-W40', semilla: 3 });
  assert.ok(m2.avisos.some(a => a.tipo === 'objetivo' && /energía o de proteína/.test(a.texto)));
  assert.ok(!m2.avisos.some(a => a.tipo === 'seguridad'));
  // Los avisos viejos (texto suelto) pasan por el normalizador como avisos de objetivo.
  const viejo = F.normalizarMenu({ ...JSON.parse(JSON.stringify(m2)), avisos: ['Un texto'] });
  assert.deepEqual(viejo.avisos, [{ tipo: 'objetivo', texto: 'Un texto' }]);
});

test('15 · «No lo quiero» quita también las variantes del alimento (C-NUT-VAR-5)', () => {
  const p = M.preferencias({ evitar: ['pasta'] });
  for (const id of ['pasta', 'pasta-integral', 'pasta-sin-gluten']) assert.ok(!RC.vale(id, p), id);
  const objetivo = E.objetivosDiarios({ sexo: 'h', peso: 84, altura: 178, edad: 30, dias: 4, objetivos: ['salud'], nivel: 2, falta: [] });
  for (let s = 0; s < 4; s++) {
    const nutricion = { evitar: ['pasta'], alergias: s % 2 ? ['gluten'] : [] };
    const menu = M.montarSemana({ objetivo, nutricion, semana: `2026-W1${s}`, semilla: s });
    const pp = M.preferencias(nutricion, objetivo);
    const ids = menu.dias.flatMap(d => Object.values(d).flatMap(cm => cm.platos.flatMap(x => RC.plato(x, pp).i.map(([id]) => id))));
    assert.ok(!ids.some(id => ALIMENTOS[id].fam === 'pasta'), ids.filter(id => ALIMENTOS[id].fam === 'pasta').join());
  }
});

test('17 · plato() no se puede estropear desde fuera; sin ingredientes de sobra y pasos que citan lo que llevan', () => {
  const p = M.preferencias({});
  const a = RC.plato({ r: 'lentejas-verduras', f: 1 }, p);
  assert.ok(Object.isFrozen(a) && Object.isFrozen(a.i) && Object.isFrozen(a.macros));
  assert.throws(() => { 'use strict'; a.i.push(['sal', 1]); });
  assert.deepEqual(RC.plato({ r: 'lentejas-verduras', f: 1 }, p).i, a.i);
  // Ningún alimento sin usar en el recetario ni en los complementos (p. ej. la mantequilla).
  assert.equal(ALIMENTOS.mantequilla, undefined);
  const pasos = id => RECETAS.find(r => r.id === id).pasos.join(' ').toLowerCase();
  assert.match(pasos('batido-verde'), /avena/);
  assert.match(pasos('batido-verde'), /plátano/);
  assert.doesNotMatch(pasos('menestra'), /limón/);
  for (const [id, palabra] of [['arroz-tofu-verduras', /verdura|pimiento|calabac|brócoli|zanahoria/], ['cuscus-pollo', /verdura|calabac|pimiento|zanahoria/], ['pollo-curry-ligero', /verdura|pimiento|calabac|cebolla|espinaca/]]) assert.match(pasos(id), palabra, id);
});
