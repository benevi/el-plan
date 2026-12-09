// Nutrición · objetivos del día (docs/nutricion.md, C-NUT-ENER, C-NUT-PROT, C-NUT-MACRO y C-NUT-SEG).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modulo } from '../ayuda/comun.mjs';

const E = await import(modulo('js/areas/nutricion/energia.js'));
const base = (x = {}) => ({ sexo: 'h', peso: 80, altura: 180, edad: 30, dias: 4, objetivos: ['salud'], nivel: 1, falta: [], ...x });
const cerca = (a, b, tol = 1) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b} (±${tol})`);

test('C-NUT-ENER-1: Mifflin-St Jeor con casos de libro', () => {
  // 10·80 + 6,25·180 − 5·30 + 5 = 1780; mujer 60 kg, 165 cm, 30 años: 600 + 1031,25 − 150 − 161 = 1320,25
  assert.equal(E.tmb({ sexo: 'h', peso: 80, altura: 180, edad: 30 }), 1780);
  assert.equal(E.tmb({ sexo: 'm', peso: 60, altura: 165, edad: 30 }), 1320.25);
  // Víctor: 84 kg, 178 cm, 41 años → 840 + 1112,5 − 205 + 5 = 1752,5
  assert.equal(E.tmb({ sexo: 'h', peso: 84, altura: 178, edad: 41 }), 1752.5);
});

test('C-NUT-ENER-2: factor de actividad por días de entreno (tabla documentada)', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7].map(E.factorActividad), [1.2, 1.375, 1.375, 1.375, 1.55, 1.55, 1.725, 1.725]);
  const o = E.objetivosDiarios(base());
  assert.equal(o.mantenimiento, Math.round(1780 * 1.55));
});

test('C-NUT-ENER-3: ajuste por objetivo', () => {
  const mant = 1780 * 1.55; // 2759
  const kcal = x => E.objetivosDiarios(base(x)).kcal;
  cerca(kcal({ objetivos: ['salud'] }), mant, 5);
  cerca(kcal({ objetivos: ['perder'] }), mant - Math.min(500, mant * 0.2), 5); // aquí el 20 % pasa de 500: manda el tope
  const pequeño = E.objetivosDiarios({ sexo: 'm', peso: 60, altura: 165, edad: 30, dias: 4, objetivos: ['perder'], nivel: 1, falta: [] });
  cerca(pequeño.kcal, 1320.25 * 1.55 * 0.8, 5);
  cerca(kcal({ objetivos: ['perder', 'fuerza'] }), mant * 0.85, 5);
  cerca(kcal({ objetivos: ['perder', 'musculo'] }), mant * 0.85, 5);
  cerca(kcal({ objetivos: ['musculo'], nivel: 1 }), mant * 1.10, 5);
  cerca(kcal({ objetivos: ['musculo'], nivel: 2 }), mant * 1.05, 5);
  cerca(kcal({ objetivos: ['fuerza'], dias: 4 }), mant * 1.05, 5);
  cerca(kcal({ objetivos: ['fuerza'], dias: 2 }), 1780 * 1.375, 5);
  cerca(kcal({ objetivos: ['resistencia'] }), mant, 5);
  assert.equal(kcal({}) % 10, 0, 'redondeado a 10 kcal');
});

test('C-NUT-ENER-3: nunca más de 500 kcal de déficit', () => {
  const o = E.objetivosDiarios(base({ peso: 120, altura: 190, dias: 6, objetivos: ['perder'] }));
  assert.ok(o.mantenimiento * 0.2 > 500, 'el caso tiene que probar el tope');
  cerca(o.mantenimiento - o.kcal, 500, 6);
});

test('C-NUT-ENER-4: con varios objetivos manda perder grasa, después músculo, después fuerza', () => {
  assert.equal(E.objetivosDiarios(base({ objetivos: ['salud', 'musculo', 'perder'] })).meta, 'perder');
  assert.equal(E.objetivosDiarios(base({ objetivos: ['fuerza', 'musculo'] })).meta, 'musculo');
  assert.equal(E.objetivosDiarios(base({ objetivos: ['natacion', 'fuerza'] })).meta, 'fuerza');
  assert.equal(E.objetivosDiarios(base({ objetivos: [] })).meta, 'mantener');
});

test('C-NUT-PROT-1/2: proteína por kg según el objetivo', () => {
  const p = x => E.objetivosDiarios(base(x));
  assert.equal(p({ objetivos: ['perder'] }).proteina, Math.round(1.8 * 80));
  assert.equal(p({ objetivos: ['perder', 'fuerza'] }).proteina, 160);
  assert.equal(p({ objetivos: ['musculo'] }).proteina, 144);
  assert.equal(p({ objetivos: ['fuerza'] }).proteina, 136);
  assert.equal(p({ objetivos: ['resistencia'] }).proteina, 112);
  assert.equal(p({ objetivos: ['salud'] }).proteina, 96);
  for (const [k, r] of Object.entries(E.PROTEINA)) assert.ok(r.gkg >= r.min && r.gkg <= r.max, k);
  assert.deepEqual([E.PROTEINA.perder.min, E.PROTEINA.perder.max, E.PROTEINA.salud.min, E.PROTEINA.salud.max], [1.6, 2.2, 1.0, 1.2]);
});

test('C-NUT-PROT-3: con IMC ≥ 30, sobre el peso ajustado', () => {
  const o = E.objetivosDiarios(base({ peso: 130, altura: 175, objetivos: ['perder'] }));
  const ideal = 25 * 1.75 * 1.75; // 76,6
  cerca(o.pesoRef, ideal + 0.4 * (130 - ideal), 0.1);
  assert.equal(o.proteina, Math.round(1.8 * (ideal + 0.4 * (130 - ideal))));
});

test('C-NUT-MACRO: grasa 30 % (25 % si faltarían hidratos), hidratos el resto, fibra 14 g/1000 kcal', () => {
  const o = E.objetivosDiarios(base({ objetivos: ['musculo'] }));
  cerca(o.grasa * 9 / o.kcal, 0.30, 0.01);
  cerca(o.proteina * 4 + o.grasa * 9 + o.hidratos * 4, o.kcal, 6);
  assert.equal(o.fibra, Math.max(25, Math.round(o.kcal / 1000 * 14)));
  const justo = E.objetivosDiarios({ sexo: 'm', peso: 75, altura: 160, edad: 45, dias: 1, objetivos: ['perder', 'fuerza'], nivel: 1, falta: [] });
  assert.ok(justo.hidratos >= 100);
  cerca(justo.grasa * 9 / justo.kcal, 0.25, 0.01);
  assert.equal(E.objetivosDiarios(base({ sexo: 'h' })).agua, 2.0);
  assert.equal(E.objetivosDiarios(base({ sexo: 'm' })).agua, 1.6);
});

test('C-NUT-SEG-1: suelo de 1500/1200 kcal y nunca por debajo de la TMB', () => {
  const m = E.objetivosDiarios({ sexo: 'm', peso: 48, altura: 152, edad: 60, dias: 0, objetivos: ['perder'], nivel: 1, falta: [] });
  assert.equal(m.kcal, Math.round(m.suelo / 10) * 10);
  assert.ok(m.kcal >= 1200 && m.kcal >= m.tmb - 5);
  assert.ok(m.avisos.some(t => /mínimo seguro/.test(t)));
  const h = E.objetivosDiarios({ sexo: 'h', peso: 58, altura: 165, edad: 65, dias: 0, objetivos: ['perder'], nivel: 1, falta: [] });
  assert.ok(h.kcal >= 1500);
  // Barrido: ningún perfil baja del suelo.
  for (const sexo of ['h', 'm']) for (const peso of [45, 55, 70, 90, 130]) for (const dias of [0, 2, 4, 6]) for (const edad of [18, 40, 75]) {
    const o = E.objetivosDiarios({ sexo, peso, altura: sexo === 'h' ? 170 : 158, edad, dias, objetivos: ['perder'], nivel: 1, falta: [] });
    assert.ok(o.kcal >= E.SUELO[sexo] && o.kcal >= o.tmb - 5, `${sexo} ${peso} ${dias} ${edad}: ${o.kcal}`);
    assert.ok(o.mantenimiento - o.kcal <= 505);
  }
});

test('C-NUT-SEG-2/3: casos sin déficit, mantenimiento orientativo y consulta', () => {
  const casos = [
    [{ sexo: 'm', embarazo: true, objetivos: ['perder'] }, 'embarazo'],
    [{ sexo: 'm', lactancia: true, objetivos: ['perder'] }, 'lactancia'],
    [{ diabetesMedicacion: true, objetivos: ['perder'] }, 'diabetes'],
    [{ renal: true, objetivos: ['musculo'] }, 'renal'],
    [{ tca: true, objetivos: ['perder'] }, 'tca'],
    [{ edad: 16, objetivos: ['perder'] }, 'menor'],
    [{ peso: 52, altura: 180, objetivos: ['musculo'] }, 'imc'],
  ];
  for (const [x, motivo] of casos) {
    const o = E.objetivosDiarios(base(x));
    assert.ok(o.seguridad && o.seguridad.motivos.includes(motivo), motivo);
    // Sin déficit: mantenimiento (o el suelo) más la energía extra del embarazo o la lactancia (C-NUT-ENER-5).
    cerca(o.kcal, Math.max(o.mantenimiento, o.suelo) + o.extra, 6);
    assert.equal(o.extra, motivo === 'lactancia' ? 500 : 0, motivo);
    assert.equal(o.tolerancia.energia, 'suelo', motivo);
    assert.equal(o.ajuste, 0, motivo);
    assert.match(o.seguridad.texto, /dietista-nutricionista(,| o) .*tu médico/);
    assert.equal(o.meta, 'mantener');
  }
  assert.equal(E.objetivosDiarios(base({ renal: true, objetivos: ['musculo'] })).gkg, 0.8);
  assert.equal(E.objetivosDiarios(base({ sexo: 'm', embarazo: true })).gkg, 1.1);
  // C-NUT-SEG-4: con TCA, sin cifras en pantalla.
  assert.equal(E.objetivosDiarios(base({ tca: true })).ocultarCifras, true);
  assert.equal(E.objetivosDiarios(base()).ocultarCifras, false);
  // Diabetes sin medicación para el azúcar: el objetivo se respeta.
  assert.equal(E.objetivosDiarios(base({ objetivos: ['perder'] })).seguridad, null);
  // Siempre el aviso general de orientativo.
  for (const x of [{}, { objetivos: ['perder'] }, { embarazo: true, sexo: 'm' }]) assert.ok(E.objetivosDiarios(base(x)).avisos.includes(E.AVISO_GENERAL));
});

test('datosNutricion: lo saca del estado (último peso, edad por año, salud y preguntas de nutrición)', () => {
  const S = {
    perfil: { objetivos: ['perder', 'fuerza'], nivel: 2, disponibilidad: { dias: 4 }, datos: { sexo: 'h', altura: 178, nacimiento: '1985' }, salud: { diabetes: true, medicacion: ['azucar'], embarazo: 0 } },
    medidas: [{ fecha: '2026-12-01', peso: 84 }, { fecha: '2026-11-01', peso: 86 }, { fecha: '2026-12-05', cintura: 90 }],
    nutricion: { v: 1, lactancia: false, renal: true, tca: false },
  };
  const d = E.datosNutricion(S, new Date('2026-12-09'));
  assert.deepEqual([d.sexo, d.peso, d.altura, d.edad, d.dias, d.nivel], ['h', 84, 178, 41, 4, 2]);
  assert.equal(d.diabetesMedicacion, true);
  assert.equal(d.renal, true);
  assert.deepEqual(d.falta, []);
  const vacio = E.datosNutricion({ perfil: { datos: {} }, medidas: [] });
  assert.deepEqual(vacio.falta, ['sexo', 'peso', 'altura', 'edad']);
  assert.deepEqual(E.objetivosDiarios(vacio), { ok: false, falta: ['sexo', 'peso', 'altura', 'edad'] });
});

test('C-NUT-REP-1: el reparto suma 100 % con 3, 4 y 5 comidas', () => {
  for (const [n, r] of Object.entries(E.REPARTO)) {
    assert.equal(Object.keys(r).length, +n);
    cerca(Object.values(r).reduce((s, x) => s + x, 0), 1, 1e-9);
  }
  assert.deepEqual(E.REPARTO[4], { desayuno: 0.25, comida: 0.35, merienda: 0.15, cena: 0.25 });
});
