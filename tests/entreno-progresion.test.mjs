// Tanda 2b de la revisión del entrenador: doble progresión con lo pedido ese día, rango estable en el bloque,
// series marcadas sin número, cardio que crece con la constancia e intervalos fijos en el plan, volumen de pierna y
// pecho con la rodilla o el hombro tocados (C-VOL-4) y huecos del catálogo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fijarFecha, modulo } from './ayuda/comun.mjs';
import { prog, nuevoS, hecha, cat, ent } from './ayuda/node.mjs';

const dia = await import(modulo('js/areas/entrenador/dia.js'));
const plan = await import(modulo('js/areas/entrenador/plan.js'));
const { sugerir, objetivoReps, rangoDelBloque, semanasConstantes } = prog;
const lesion = (zona, dolor) => ({ id: 'l-' + zona, zona, dolor, activa: true, desde: '2026-10-01', tipo: 'lesion' });
const tres = (kg, reps) => [[kg, reps], [kg, reps], [kg, reps]];

// ── C-PROG-2: se compara con lo que se pidió ese día ──

test('C-PROG-2: tope del rango de ESE día en todas sus series sube, aunque hoy toquen más series o otro rango', () => {
  const S = nuevoS({ nivel: 2 });
  hecha(S, 3, [{ id: 'press-pecho-maquina', reps: '8-12', sets: tres(30, 12) }]);
  const s = sugerir(S, 'press-pecho-maquina', { series: 4, reps: '6-10' }, {});
  assert.equal(s.tipo, 'sube', s.motivo);
  assert.equal(s.kg, 32.5);
  assert.match(s.motivo, /llegaste a 10 en todas/, 'hoy el rango es más bajo: su tope ya está superado');
  // Rango de hoy más alto, solapado: cuenta el tope de ese día (12).
  assert.equal(sugerir(S, 'press-pecho-maquina', { series: 3, reps: '10-15' }, {}).tipo, 'sube');
  // Rango de hoy más alto entero: hay que llegar al de hoy.
  assert.notEqual(sugerir(S, 'press-pecho-maquina', { series: 3, reps: '15-20' }, {}).tipo, 'sube');
});

test('C-PROG-2: 8 repeticiones en un 8-12 no son el tope de ese día, pero sí el de un 6-8 de hoy', () => {
  const S = nuevoS({ nivel: 1, objetivos: ['fuerza'] });
  hecha(S, 3, [{ id: 'prensa-piernas', reps: '8-12', sets: tres(100, 8) }]);
  assert.notEqual(sugerir(S, 'prensa-piernas', { series: 3, reps: '8-12' }, {}).tipo, 'sube');
  assert.equal(sugerir(S, 'prensa-piernas', { series: 3, reps: '6-8' }, {}).tipo, 'sube');
});

test('C-PROG-2: si quedó una serie prevista sin hacer, no se sube', () => {
  const S = nuevoS({ nivel: 2 });
  hecha(S, 3, [{ id: 'press-pecho-maquina', reps: '8-12', sets: [[30, 12], [30, 12], [30, '', false]] }]);
  const s = sugerir(S, 'press-pecho-maquina', { series: 3, reps: '8-12' }, {});
  assert.notEqual(s.tipo, 'sube', s.motivo);
});

test('C-PROG-4: con un paso de más del 10 % siguen haciendo falta dos sesiones al tope (o tope + 2)', () => {
  const S = nuevoS({ nivel: 2 });
  hecha(S, 3, [{ id: 'curl-mancuernas', reps: '8-12', sets: tres(8, 12) }]);
  assert.notEqual(sugerir(S, 'curl-mancuernas', { series: 3, reps: '8-12' }, {}).tipo, 'sube');
  hecha(S, 1, [{ id: 'curl-mancuernas', reps: '8-12', sets: tres(8, 12) }]);
  assert.equal(sugerir(S, 'curl-mancuernas', { series: 3, reps: '8-12' }, {}).tipo, 'sube');
});

test('«1:30» apuntado en un ejercicio de repeticiones no cuenta como serie al tope', () => {
  const S = nuevoS({ nivel: 2 });
  hecha(S, 3, [{ id: 'press-pecho-maquina', reps: '8-12', sets: [[30, 12], [30, '1:30'], [30, 12]] }]);
  assert.notEqual(sugerir(S, 'press-pecho-maquina', { series: 3, reps: '8-12' }, {}).tipo, 'sube');
});

// ── Rango estable dentro del bloque ──

test('C-PROG-2: el rango de un ejercicio se mantiene en el bloque (6 semanas) y la dosis lo respeta', () => {
  const S = nuevoS({ nivel: 2, objetivos: ['musculo'] });
  hecha(S, 3, [{ id: 'hip-thrust', reps: '6-10', sets: tres(40, 8) }]);
  assert.equal(rangoDelBloque(S, 'hip-thrust'), '6-10');
  // Sea cual sea su hueco hoy (el primero, el segundo o un accesorio), si uno de los rangos posibles es el del
  // bloque, se usa ese.
  for (const i of [0, 1, 2, 3]) assert.equal(dia.dosis(S, cat.ex('hip-thrust'), i).reps, '6-10', `hueco ${i}`);
  const T = nuevoS({ nivel: 2 });
  hecha(T, 50, [{ id: 'hip-thrust', reps: '6-10', sets: tres(40, 8) }]);
  assert.equal(rangoDelBloque(T, 'hip-thrust'), null, 'más de 6 semanas: bloque nuevo');
});

// ── Serie marcada sin número ──

test('serie marcada sin número: cuenta lo que tocaba hoy (lo de la última vez + 1, hasta el tope), no el mínimo', () => {
  const S = nuevoS({ nivel: 2 });
  assert.equal(objetivoReps(S, 'press-pecho-maquina', '8-12', 30), 8, 'la primera vez, el mínimo');
  hecha(S, 3, [{ id: 'press-pecho-maquina', reps: '8-12', sets: [[30, 10], [30, 10], [30, 9]] }]);
  assert.equal(objetivoReps(S, 'press-pecho-maquina', '8-12', 30), 11);
  assert.equal(objetivoReps(S, 'press-pecho-maquina', '8-12', 32.5), 8, 'con otro peso, el mínimo');
  hecha(S, 1, [{ id: 'press-pecho-maquina', reps: '8-12', sets: tres(30, 12) }]);
  assert.equal(objetivoReps(S, 'press-pecho-maquina', '8-12', 30), 12, 'nunca por encima del tope');
  // Marcar siempre sin tocar nada acaba llegando al tope y subiendo (antes se quedaba en 8 para siempre).
  const T = nuevoS({ nivel: 2 });
  let kg = 30, subidas = 0;
  for (let i = 0; i < 8; i++) {
    const s = sugerir(T, 'press-pecho-maquina', { series: 3, reps: '8-12' }, {});
    if (s.tipo === 'sube') { subidas++; kg = s.kg; }
    const v = objetivoReps(T, 'press-pecho-maquina', '8-12', kg);
    hecha(T, 20 - i * 2, [{ id: 'press-pecho-maquina', reps: '8-12', sets: tres(kg, v) }]);
  }
  assert.ok(subidas >= 1, 'marcando sin número también se progresa');
});

// ── Cardio: zona 2 que crece e intervalos fijos (C-CARDIO-3, C-CARDIO-4) ──

test('C-CARDIO-4: el cardio suave sube 2 min por semana constante, dentro del rango del objetivo', () => {
  const reloj = fijarFecha('2026-11-19T10:00'); // jueves
  try {
    const S = nuevoS({ nivel: 1, objetivos: ['perder'], disponibilidad: { dias: 3, minutos: 60, diasSemana: [1, 3, 5] } });
    assert.equal(semanasConstantes(S), 0);
    const r0 = dia.reglaCardio(S, 'gym', { minutos: 60 });
    assert.equal(r0.progreso, r0.minutos);
    for (const d of [6, 8, 10, 13, 15, 17]) hecha(S, d, [{ id: 'press-pecho-maquina', sets: tres(20, 10) }]);
    assert.equal(semanasConstantes(S), 2);
    const r = dia.reglaCardio(S, 'gym', { minutos: 60 });
    assert.equal(r.progreso, Math.min(r.max, r.minutos + 4));
    assert.equal(dia.reglaCardio(S, 'gym', { minutos: 60, energia: 2 }).progreso, r.minutos, 'con energía baja, el mínimo');
    // Una semana sin entrenar vuelve a empezar.
    const T = nuevoS({ nivel: 1, objetivos: ['perder'], disponibilidad: { dias: 3, minutos: 60 } });
    for (const d of [13, 15, 17]) hecha(T, d, [{ id: 'press-pecho-maquina', sets: tres(20, 10) }]);
    assert.equal(semanasConstantes(T), 0);
  } finally { reloj.restaurar(); }
});

test('C-CARDIO-4: el plan fija como mucho 2 días de intervalos, nunca seguidos; la nota diaria ya no repite el aviso', () => {
  const S = nuevoS({ nivel: 2, objetivos: ['perder'], datos: { sexo: 'h', nacimiento: '1985' }, disponibilidad: { dias: 5, minutos: 60 } });
  const p = ent.planReglas(S, { dias: [1, 2, 4, 5, 6], minutos: 60, lugares: ['gym'] }, { hechas: [] });
  const cardio = d => (d.ejercicios || []).find(x => x.rol === 'cardio');
  const con = p.dias.filter(d => cardio(d) && dia.RE_INTERVALOS.test(cardio(d).nota || '')).map(d => d.diaSemana);
  assert.ok(con.length >= 1 && con.length <= 2, JSON.stringify(con));
  for (let i = 1; i < con.length; i++) assert.notEqual(con[i] - con[i - 1], 1, 'no seguidos');
  for (const d of p.dias) if (cardio(d)) assert.doesNotMatch(cardio(d).nota || '', /Si te ves bien/);
  for (const d of con) assert.ok(dia.CARDIO_INTERVALOS.includes(cardio(p.dias.find(x => x.diaSemana === d)).id));
  // Principiante: sin intervalos (C-CARDIO-4).
  const T = nuevoS({ nivel: 1, objetivos: ['perder'] });
  const q = ent.planReglas(T, { dias: [1, 3, 5], minutos: 60, lugares: ['gym'] }, { hechas: [] });
  assert.ok(q.dias.every(d => !cardio(d) || !dia.RE_INTERVALOS.test(cardio(d).nota || '')));
});

test('C-CARDIO-4: un día de intervalos con la rodilla en B2 hoy vuelve a ritmo cómodo', () => {
  const S = nuevoS({ nivel: 2, objetivos: ['perder'] });
  const c = { id: 'bici-estatica', rol: 'cardio', series: 1, reps: '20 min', nota: dia.notaIntervalos(20) };
  S.perfil.lesiones = [lesion('rodilla', 5)];
  const x = dia.cardioDeHoy(S, c, { lugar: 'gym', minutos: 60, energia: 3, dolorHoy: { rodilla: 5 } });
  assert.doesNotMatch(x.nota, dia.RE_INTERVALOS);
});

// ── C-VOL-4: con la zona en B2 el volumen de sus músculos baja a la mitad, no a 0 ──

for (const [zona, musculo] of [['rodilla', 'cuadriceps'], ['hombro', 'pecho']]) {
  test(`C-VOL-4: ${zona} a 5 (B2): el plan mantiene ${musculo} (sin nada con riesgo en la zona)`, () => {
    const S = nuevoS({ nivel: 2, objetivos: ['musculo'] });
    S.perfil.lesiones = [lesion(zona, 5)];
    const p = ent.planReglas(S, { dias: [1, 3, 5], minutos: 60, lugares: ['gym'] }, { hechas: [] });
    const vol = plan.volumenSemana(p.dias);
    assert.ok((vol[musculo] || 0) >= 2, `${musculo}: ${vol[musculo]}`);
    for (const d of p.dias) for (const x of d.ejercicios || []) if (x.rol === 'principal') assert.ok(!(cat.ex(x.id).r || {})[zona], `${x.id} con riesgo en ${zona}`);
  });
}

// ── Catálogo nuevo ──

test('C-CAT: los ejercicios nuevos tienen ficha completa y su riesgo por zona', () => {
  const nuevos = { 'extension-cuadriceps-corta': { rodilla: 1 }, 'extension-terminal-rodilla-banda': {}, 'sentadilla-pared-carga': { rodilla: 1 },
    'sentadilla-espanola': { rodilla: 1, cadera_lateral: 1 }, 'press-suelo-mancuernas': { muñeca: 1 }, 'press-neutro-mancuernas': { hombro: 1 },
    'peso-muerto-barra': { lumbar: 2, cadera_lateral: 2, dorsal: 1 }, 'peso-muerto-hexagonal': { lumbar: 2, cadera_lateral: 2, rodilla: 1, dorsal: 1 },
    braza: { rodilla: 2, cadera_lateral: 1, lumbar: 1, cervical: 1, hombro: 1 }, mariposa: { hombro: 2, lumbar: 2, cervical: 1, dorsal: 1 }, 'curl-femoral-deslizante-bajada': {} };
  for (const [id, r] of Object.entries(nuevos)) {
    const e = cat.ex(id);
    assert.ok(e, id);
    assert.deepEqual(e.r, r, id);
    assert.ok(e.p.length >= 3 && e.e.length >= 2 && e.c, `${id}: ficha`);
    assert.equal(e.v, undefined, `${id}: sin vídeo inventado`);
  }
  assert.equal(cat.ex('mariposa').niv, 3, 'mariposa solo para avanzados');
  assert.equal(cat.ex('curl-femoral-deslizante-bajada').siguiente, 'curl-femoral-deslizante');
  assert.match(cat.ex('peso-muerto-rumano').p.join(' '), /por debajo de la rodilla/);
  assert.doesNotMatch(cat.ex('peso-muerto-rumano').p.join(' '), /media tibia/);
});

test('C-PISC: la mariposa no sale con el hombro o la zona lumbar tocados, ni a quien no es avanzado', () => {
  const vale = S => { const c = dia.contextoDia(S, { lugar: 'piscina', minutos: 45, energia: 3 }); return dia.permitidoBase(S, cat.ex('mariposa'), c) && dia.valePrincipal(S, cat.ex('mariposa'), c); };
  const S = nuevoS({ nivel: 3, objetivos: ['natacion'], lugares: ['piscina'], nadar25: true });
  assert.ok(vale(S));
  for (const z of ['hombro', 'lumbar']) { S.perfil.lesiones = [lesion(z, 2)]; assert.ok(!vale(S), z); }
  assert.ok(!vale(nuevoS({ nivel: 2, objetivos: ['natacion'], lugares: ['piscina'], nadar25: true })));
});

// ── Piscina: el volumen sigue creciendo después de pasar a 50 m ──

test('C-PISC: ya en 50 m por serie, una serie más hasta el tope del nivel (no vuelve a la mitad)', () => {
  const S = nuevoS({ nivel: 1, objetivos: ['natacion'], lugares: ['piscina'], nadar25: true });
  hecha(S, 3, [{ id: 'crol', reps: '50 m', sets: [[null, 50], [null, 50], [null, 50]] }]);
  const s = sugerir(S, 'crol', { series: 4, reps: '25 m' }, {});
  assert.equal(s.reps, '50 m');
  assert.equal(s.series, 4);
});
