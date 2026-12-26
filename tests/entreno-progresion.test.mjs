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

test('serie marcada sin número: lo mismo que la última vez con ese peso (hasta el tope), nunca una más', () => {
  const S = nuevoS({ nivel: 2 });
  assert.equal(objetivoReps(S, 'press-pecho-maquina', '8-12', 30), 8, 'la primera vez, el mínimo');
  hecha(S, 3, [{ id: 'press-pecho-maquina', reps: '8-12', sets: [[30, 10], [30, 10], [30, 9]] }]);
  assert.equal(objetivoReps(S, 'press-pecho-maquina', '8-12', 30), 9, 'su serie más baja de la última vez');
  assert.equal(objetivoReps(S, 'press-pecho-maquina', '8-12', 32.5), 8, 'con otro peso, el mínimo');
  hecha(S, 1, [{ id: 'press-pecho-maquina', reps: '8-12', sets: tres(30, 14) }]);
  assert.equal(objetivoReps(S, 'press-pecho-maquina', '8-12', 30), 12, 'nunca por encima del tope');
});

test('revisión del PR #84 (M1): marcar sin tocar el selector no sube los kilos solo', () => {
  // Escenario del revisor: 30 sesiones cada 3 días marcando todas las series sin apuntar nada.
  for (const [id, kg0] of [['press-pecho-maquina', 30], ['curl-mancuernas', 10], ['dominadas-asistidas-maquina', 30]]) {
    const reps = cat.ex(id).d[1];
    const S = nuevoS({ nivel: 2 });
    let kg = kg0;
    const vistos = new Set();
    for (let k = 0; k < 30; k++) {
      const dias = 90 - k * 3;
      const v = objetivoReps(S, id, reps, kg);
      hecha(S, dias, [{ id, reps, sets: tres(kg, v) }]);
      // La propuesta que vería al día siguiente: la fecha de hoy es la de la sesión + 1 día.
      const reloj = fijarFecha(new Date(Date.now() - (dias - 1) * 864e5).toISOString());
      const s = sugerir(S, id, { series: 3, reps }, {});
      reloj.restaurar();
      if (s.kg) kg = s.kg;
      vistos.add(kg);
    }
    assert.deepEqual([...vistos], [kg0], `${id}: sin datos reales los kilos no cambian`);
  }
});

test('revisión del PR #84 (M2, C-PARON-1, C-REC-3): tras un parón o con un freno, el mínimo del rango', () => {
  const S = nuevoS({ nivel: 2 });
  hecha(S, 64, [{ id: 'flexiones', reps: '8-15', sets: [[null, 14], [null, 14], [null, 13]] }]);
  assert.equal(objetivoReps(S, 'flexiones', '8-15', null), 8, 'hace 9 semanas: parte baja del rango');
  const T = nuevoS({ nivel: 2 });
  hecha(T, 3, [{ id: 'press-pecho-maquina', reps: '8-12', sets: tres(30, 11) }]);
  assert.equal(objetivoReps(T, 'press-pecho-maquina', '8-12', 30), 11);
  assert.equal(objetivoReps(T, 'press-pecho-maquina', '8-12', 30, { energia: 2 }), 8, 'con poca energía, el mínimo');
  const U = nuevoS({ nivel: 2 });
  hecha(U, 3, [{ id: 'press-pecho-maquina', reps: '8-12', sets: tres(30, 11) }], { cierre: { esfuerzo: 5, dolor: {} } });
  assert.equal(objetivoReps(U, 'press-pecho-maquina', '8-12', 30), 8, 'la última fue al límite');
});

test('revisión del PR #84 (B1): «1:30» no cuenta como repeticiones para el valor por defecto', () => {
  const S = nuevoS({ nivel: 2 });
  hecha(S, 3, [{ id: 'press-pecho-maquina', reps: '8-12', sets: [[30, '1:30'], [30, '1:30'], [30, '1:30']] }]);
  assert.equal(objetivoReps(S, 'press-pecho-maquina', '8-12', 30), 8);
  hecha(S, 1, [{ id: 'press-pecho-maquina', reps: '8-12', sets: [[30, '1:30'], [30, 10], [30, 10]] }]);
  assert.equal(objetivoReps(S, 'press-pecho-maquina', '8-12', 30), 10);
});

test('revisión del PR #84 (M3, C-PROG-2): cambiado a mitad, cuenta con las series que se pidieron', () => {
  const S = nuevoS({ nivel: 2 });
  const sid = hecha(S, 3, [{ id: 'press-pecho-maquina', reps: '8-12', sets: tres(30, 12) }]);
  // Lo que deja sesion.cambiarPor: solo las 2 hechas, con las previstas guardadas.
  const x = S.sesiones[sid].ejercicios[0];
  x.previstas = 3; x.sets = x.sets.slice(0, 2); x.series = 2;
  const s = sugerir(S, 'press-pecho-maquina', { series: 3, reps: '8-12' }, {});
  assert.notEqual(s.tipo, 'sube', s.motivo);
  // Datos de antes (sin «previstas»): como siempre.
  delete x.previstas;
  assert.equal(sugerir(S, 'press-pecho-maquina', { series: 3, reps: '8-12' }, {}).tipo, 'sube');
});

test('revisión del PR #84 (B2): las cachés de la constancia y del rango no se quedan viejas', () => {
  const reloj = fijarFecha('2026-11-19T10:00');
  const S = nuevoS({ nivel: 2, disponibilidad: { dias: 3 } });
  for (const d of [8, 9, 10]) hecha(S, d, [{ id: 'press-pecho-maquina', reps: '8-12', sets: tres(30, 10) }]);
  const antes = semanasConstantes(S);
  assert.equal(rangoDelBloque(S, 'press-pecho-maquina'), '8-12');
  for (const d of [15, 16, 17]) hecha(S, d, [{ id: 'press-pecho-maquina', reps: '8-12', sets: tres(30, 10) }]);
  assert.equal(semanasConstantes(S), antes + 1, 'una sesión nueva cuenta al momento');
  hecha(S, 2, [{ id: 'press-pecho-maquina', reps: '6-8', sets: tres(35, 8) }]);
  assert.equal(rangoDelBloque(S, 'press-pecho-maquina'), '6-8');
  reloj.restaurar();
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

test('revisión del PR #84 (B3, C-DESCARGA-1): si la descarga empieza con los intervalos ya programados, hoy sin intervalos', () => {
  const reloj = fijarFecha('2026-11-18T10:00'); // miércoles
  try {
    const S = nuevoS({ nivel: 2, objetivos: ['perder'], disponibilidad: { dias: 3 } });
    // 5 semanas constantes antes de esta (lunes 16-11-2026): esta toca descarga.
    for (let w = 5; w >= 1; w--) for (const d of [0, 2, 4]) hecha(S, 0, [{ id: 'remo-sentado-polea', sets: [[40, 10], [40, 10]] }], { cuando: new Date(new Date('2026-11-16T18:00').getTime() - w * 7 * 864e5 + d * 864e5) });
    assert.equal(prog.semanaDescarga(S).toca, true);
    const c = { id: 'bici-estatica', rol: 'cardio', series: 1, reps: '20 min', nota: dia.notaIntervalos(20) };
    assert.doesNotMatch(dia.cardioDeHoy(S, c, { lugar: 'gym', minutos: 60, energia: 3 }).nota, dia.RE_INTERVALOS);
    const sesion = { nombre: 'x', foco: 'x', explicacion: [], calentamiento: [], vuelta: [], ejercicios: [{ id: 'press-pecho-maquina', rol: 'principal', series: 2, reps: '8-12', descanso: 60, kg: 0, nota: '' }, { ...c }] };
    const v = ent.validarSesion(S, sesion, { lugar: 'gym', minutos: 60, energia: 3, origen: 'ia' });
    const cv = v.sesion.ejercicios.find(x => x.rol === 'cardio');
    assert.doesNotMatch(cv.nota, /interval/i, cv.nota);
  } finally { reloj.restaurar(); }
});

// ── Revisión del PR #84 (A1): las variantes «para la zona» frenan con el dolor de esa zona (C-DOLOR-1/2/7, C-PROG-7) ──

for (const [id, zona] of [['press-suelo-mancuernas', 'hombro'], ['press-neutro-mancuernas', 'hombro'], ['extension-terminal-rodilla-banda', 'rodilla'],
  ['extension-cuadriceps-corta', 'rodilla'], ['sentadilla-pared-carga', 'rodilla'], ['sentadilla-espanola', 'rodilla']]) {
  test(`A1: ${id} no sube si el dolor de ${zona} subió en la última sesión ni con ${zona} a 5 hoy`, () => {
    const e = cat.ex(id);
    const reps = e.d[1];
    const r = prog.rango(reps);
    const S = nuevoS({ nivel: 2, lesiones: [lesion(zona, 5)] });
    // 30 kg al tope (el paso no es grande) o la banda sin kilos: sin dolor tocaría subir.
    const kg = e.mat.includes('banda') ? null : 30;
    hecha(S, 3, [{ id, reps, sets: tres(kg, r.hi) }], { checkin: { energia: 3, dolor: { [zona]: 5 } }, cierre: { esfuerzo: 3, dolor: { [zona]: 7 } } });
    const s = sugerir(S, id, { series: 3, reps }, { dolorHoy: { [zona]: 5 }, niveles: cat.nivelesZona(S.perfil, { [zona]: 5 }) });
    assert.notEqual(s.tipo, 'sube', s.motivo);
    // Con la zona a 2 hoy, pero con la subida de dolor de la última vez: tampoco (C-DOLOR-7).
    const s2 = sugerir(S, id, { series: 3, reps }, { dolorHoy: { [zona]: 2 }, niveles: cat.nivelesZona(S.perfil, { [zona]: 2 }) });
    assert.notEqual(s2.tipo, 'sube', s2.motivo);
    assert.ok(cat.zonasImplicadas(e).includes(zona));
    // Y sin la zona tocada, sí sube (la prueba mira el freno, no otra cosa).
    const T = nuevoS({ nivel: 2 });
    hecha(T, 3, [{ id, reps, sets: tres(kg, r.hi) }]);
    assert.equal(sugerir(T, id, { series: 3, reps }, {}).tipo, 'sube');
  });
}

test('A1: implicar la zona no cambia la selección: el riesgo (r) sigue siendo el mismo', () => {
  assert.deepEqual(cat.ex('extension-terminal-rodilla-banda').r, {});
  assert.deepEqual(cat.ex('press-suelo-mancuernas').r, { muñeca: 1 });
  assert.deepEqual(cat.zonasImplicadas(cat.ex('press-suelo-mancuernas')).sort(), ['hombro', 'muñeca']);
  assert.deepEqual(cat.zonasImplicadas(cat.ex('press-pecho-maquina')), Object.keys(cat.ex('press-pecho-maquina').r));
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
