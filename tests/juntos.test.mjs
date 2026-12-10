// Entrenar juntos · la función pura de la semana común (js/reglas/juntos.js) y el plan con días comunes
// (js/areas/entrenador/plan.js, ia.js, validar.js). docs/criterio.md § 24, C-JUNTOS-1 a C-JUNTOS-9.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fijarFecha, modulo } from './ayuda/comun.mjs';
import { nuevoS, ent } from './ayuda/node.mjs';

fijarFecha('2026-12-07T10:00'); // lunes, semana 2026-W50
const J = await import(modulo('js/reglas/juntos.js'));
const P = await import(modulo('js/areas/entrenador/plan.js'));
const V = await import(modulo('js/areas/entrenador/validar.js'));
const AY = await import(modulo('js/reglas/ayudante.js'));
const SEM = '2026-W50';
const disp = (dias, lugares = ['gym', 'piscina'], extra = {}) => ({
  v: 1, semana: SEM, dias, lugares: Object.fromEntries(dias.map(d => [d, lugares.slice()])), piscina: 1, fijos: {},
  base: { dias, lugares, piscina: 1 }, ...extra,
});
const par = c => c.dias.map(d => [d.diaSemana, d.lugar]);

test('C-JUNTOS-4: el ejemplo de Víctor: 3 días los dos, gimnasio, piscina y gimnasio a los dos', () => {
  const v = disp([1, 3, 5]), g = disp([1, 3, 5]);
  assert.deepEqual(par(J.semanaComun(v, g, SEM)), [[1, 'gym'], [3, 'piscina'], [5, 'gym']]);
});

test('C-JUNTOS-3: simétrica y determinista (da igual quién calcule)', () => {
  const casos = [
    [disp([1, 2, 4, 6]), disp([2, 4, 5, 6], ['gym', 'piscina', 'casa'], { piscina: 2 })],
    [disp([1, 3, 5], ['gym']), disp([1, 3, 5, 7], ['gym', 'piscina'], { piscina: 2 })],
    [disp([2, 3]), disp([3], ['casa', 'piscina'])],
  ];
  for (const [a, b] of casos) {
    const x = J.semanaComun(a, b, SEM), y = J.semanaComun(b, a, SEM);
    assert.deepEqual(x, y);
    assert.equal(x.huella, J.semanaComun(a, b, SEM).huella);
  }
});

test('C-JUNTOS-1: días que no coinciden: solo los comunes van juntos; los de más, cada uno por su cuenta', () => {
  const c = J.semanaComun(disp([1, 3, 5, 6]), disp([1, 2, 5]), SEM);
  assert.deepEqual(c.dias.map(d => d.diaSemana), [1, 5]);
  assert.deepEqual(J.fijosDe(c), { 1: 'gym', 5: 'piscina' }, 'con 2 días comunes, 1 de piscina (el último a igual distancia)');
  assert.deepEqual(J.semanaComun(disp([1, 3]), disp([2, 4]), SEM).dias, []);
});

test('C-JUNTOS-5: sin un lugar que valga a los dos ese día: no es común y se avisa', () => {
  const c = J.semanaComun(disp([1, 3], ['gym']), disp([1, 3], ['casa']), SEM);
  assert.deepEqual(c.dias, []);
  assert.deepEqual(c.avisos, [{ diaSemana: 1, motivo: 'sinLugar' }, { diaSemana: 3, motivo: 'sinLugar' }]);
});

test('C-JUNTOS-4 y C-AYUDA-6: piscina vetada para uno (no la publica): los dos al gimnasio', () => {
  const c = J.semanaComun(disp([1, 3, 5], ['gym']), disp([1, 3, 5], ['gym', 'piscina'], { piscina: 2 }), SEM);
  assert.deepEqual(par(c), [[1, 'gym'], [3, 'gym'], [5, 'gym']]);
  // Si para uno la piscina es lo único, ese día no es común.
  const d = J.semanaComun(disp([2], ['piscina']), disp([2], ['gym']), SEM);
  assert.deepEqual(d.avisos, [{ diaSemana: 2, motivo: 'sinLugar' }]);
});

test('C-JUNTOS-4: distinto número de días y de piscina: como mucho la mitad de los comunes en la piscina', () => {
  const c = J.semanaComun(disp([1, 2, 3, 4, 5, 6], ['gym', 'piscina'], { piscina: 3 }), disp([1, 3, 5, 6], ['gym', 'piscina'], { piscina: 0 }), SEM);
  assert.equal(c.dias.length, 4);
  assert.equal(c.dias.filter(d => d.lugar === 'piscina').length, 2);
});

test('C-JUNTOS-6: un día ya entrenado manda donde se hizo; si los dos entrenaron en sitios distintos, deja de ser común', () => {
  const a = disp([1, 3, 5], ['gym', 'piscina'], { fijos: { 1: 'piscina' } });
  a.lugares[1] = ['piscina'];
  const c = J.semanaComun(a, disp([1, 3, 5]), SEM);
  assert.equal(J.fijosDe(c)[1], 'piscina');
  assert.equal(c.dias.filter(d => d.lugar === 'piscina').length, 1, 'la piscina de la semana ya está hecha');
  const b = disp([1, 3, 5], ['gym', 'piscina'], { fijos: { 1: 'gym' } });
  b.lugares[1] = ['gym'];
  const d = J.semanaComun(a, b, SEM);
  assert.ok(!d.dias.some(x => x.diaSemana === 1));
  assert.deepEqual(d.avisos.filter(x => x.diaSemana === 1), [{ diaSemana: 1, motivo: 'hecho' }]);
});

test('C-JUNTOS-7: cambio de semana: si la pareja aún no ha hecho la suya, vale su semana de siempre, marcada como supuesta', () => {
  const vieja = { ...disp([1, 3, 5]), semana: '2026-W49', fijos: { 1: 'gym' } };
  const c = J.semanaComun(disp([1, 3, 5]), vieja, SEM);
  assert.equal(c.supuesta, true);
  assert.deepEqual(par(c), [[1, 'gym'], [3, 'piscina'], [5, 'gym']], 'sin los días fijos de la semana pasada');
  assert.deepEqual(J.semanaComun(disp([1]), { ...vieja, base: undefined }, SEM).dias, []);
});

test('C-JUNTOS-2: lo que llega de la pareja se normaliza: fuera claves desconocidas y valores raros', () => {
  const x = J.normalizarDisponibilidad({ v: 1, semana: SEM, dias: [1, 1, 9, 'x', 3], lugares: { 1: ['gym', 'luna'], 3: 'gym' }, piscina: 99, fijos: { 3: 'luna', 1: 'gym' }, salud: { epilepsia: true }, nombre: 'Víctor' });
  assert.deepEqual(x, { v: 1, semana: SEM, dias: [1, 3], lugares: { 1: ['gym'], 3: [] }, piscina: 0, fijos: { 1: 'gym' } });
  assert.equal(J.normalizarDisponibilidad({ v: 2, semana: SEM }), null);
  assert.equal(J.normalizarDisponibilidad(null), null);
});

test('C-JUNTOS-4: el plan por reglas pone los días comunes en su día y lugar, marcados como juntos', () => {
  const S = nuevoS({ objetivos: ['musculo', 'salud'], nivel: 1, lugares: ['gym', 'piscina'] });
  const p = ent.planReglas(S, { dias: [1, 2, 3, 5], minutos: 60, lugares: ['gym', 'piscina'], fijos: { 1: 'gym', 3: 'piscina', 5: 'gym' } });
  assert.deepEqual(p.dias.map(d => [d.diaSemana, d.lugar, !!d.juntos]), [[1, 'gym', true], [2, 'gym', false], [3, 'piscina', true], [5, 'gym', true]]);
  assert.match(p.criterios, /Con tu pareja: lunes y viernes en el gimnasio, miércoles en la piscina\./);
  // Toda sesión pasa por el validador: calentamiento, cardio y vuelta a la calma en cada día.
  for (const d of p.dias) { assert.ok(d.calentamiento.length && d.vuelta.length); assert.ok(d.ejercicios.some(x => x.rol === 'cardio'), `cardio el ${d.diaSemana}`); }
});

test('C-JUNTOS-8: la piscina vetada por C-AYUDA-6 no la levanta un día común', () => {
  const S = nuevoS({ objetivos: ['salud'], nivel: 1, lugares: ['gym', 'piscina'], salud: { epilepsia: true } });
  assert.equal(AY.piscinaVetada(S), true);
  assert.equal(AY.piscinaVetada(AY.conPareja(S)), true, 'entrenar juntos no es «acompañado» para la salud');
  assert.equal(AY.acompañado(AY.conPareja(S)), true, 'pero sí para la dosis de la barra');
  const p = ent.planReglas(S, { dias: [1, 3], minutos: 60, lugares: ['gym', 'piscina'], fijos: { 1: 'piscina', 3: 'gym' } });
  assert.ok(!p.dias.some(d => d.lugar === 'piscina'));
  assert.deepEqual(p.dias.map(d => !!d.juntos), [false, true]);
});

test('C-JUNTOS-4: el validador impone el lugar de un día común aunque la IA diga otro, y lo dice', () => {
  assert.deepEqual(V.lugarJuntos(3, 'casa', { 3: 'gym' }), { lugar: 'gym', cambio: 'Ajustado por la app: este día entrenas con tu pareja en el gimnasio.' });
  assert.deepEqual(V.lugarJuntos(3, 'gym', { 3: 'gym' }), { lugar: 'gym', cambio: '' });
  assert.deepEqual(V.lugarJuntos(2, 'casa', { 3: 'gym' }), { lugar: 'casa', cambio: '' });
});

test('C-JUNTOS-4: un día común en seco que tenía la piscina y no puede cederla a ningún día libre pasa a suave (no a fuerza de más)', () => {
  const S = nuevoS({ objetivos: ['musculo', 'salud'], nivel: 2, lugares: ['gym', 'piscina'] });
  const sin = P.planReglas(S, { dias: [1, 2, 3], minutos: 60, lugares: ['gym', 'piscina'] });
  assert.equal(sin.dias.filter(d => d.lugar === 'piscina').length, 1, 'el reparto pone un día de piscina');
  const p = P.planReglas(S, { dias: [1, 2, 3], minutos: 60, lugares: ['gym', 'piscina'], fijos: { 1: 'gym', 2: 'gym', 3: 'gym' } });
  assert.deepEqual(p.dias.map(d => d.lugar), ['gym', 'gym', 'gym']);
  const dePisc = sin.dias.find(d => d.lugar === 'piscina').diaSemana;
  const ese = p.dias.find(d => d.diaSemana === dePisc);
  assert.equal(ese.tipo, 'suave', 'el día que era de piscina es suave');
  assert.ok(!ese.ejercicios.some(x => x.rol === 'principal'));
  assert.equal(p.dias.filter(d => d.ejercicios.some(x => x.rol === 'principal')).length, 2, 'los mismos días de fuerza que el reparto');
});
