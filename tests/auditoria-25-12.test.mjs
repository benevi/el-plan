// Auditoría del 25-12-2026 (tanda 1): textos y cifras que no decían la verdad. Fecha fija: viernes 20-nov-2026.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fijarFecha, modulo } from './ayuda/comun.mjs';
import { nuevoS, ent, ctx, prog, hecha, ponerRed } from './ayuda/node.mjs';

fijarFecha('2026-11-20T10:00'); // viernes (diaSemana 5)
ponerRed(false);
const api = await import(modulo('js/nucleo/api.js'));

test('Constancia: las sesiones hechas antes de montar la semana a mitad de semana cuentan (no «1 de 2» con 3 hechas)', () => {
  const S = nuevoS();
  hecha(S, 4, [{ id: 'press-pecho-maquina', sets: [[20, 10], [20, 10]] }]); // lunes
  hecha(S, 2, [{ id: 'press-pecho-maquina', sets: [[20, 10], [20, 10]] }]); // miércoles
  S.plan = ent.planReglas(S, { dias: [5, 6], minutos: 60, lugares: ['gym'] }, { hechas: [] });
  hecha(S, 0, [{ id: 'press-pecho-maquina', sets: [[20, 10], [20, 10]] }]); // hoy, viernes (día del plan)
  assert.deepEqual(ent.resumenSemana(S), { planificados: 4, hechosPlan: 3, fuera: 2 });
  assert.deepEqual(ent.resumenSemana(nuevoS()), {}, 'sin plan no hay resumen');
  // Una sesión extra después de montar el plan no sube la meta (revisión del PR #82).
  const T = nuevoS();
  T.plan = ent.planReglas(T, { dias: [1, 3, 5], minutos: 60, lugares: ['gym'] }, { hechas: [] });
  T.plan.creado = new Date(Date.now() - 5 * 864e5).toISOString(); // el domingo
  hecha(T, 4, [{ id: 'press-pecho-maquina', sets: [[20, 10], [20, 10]] }]); // lunes, del plan
  hecha(T, 3, [{ id: 'press-pecho-maquina', sets: [[20, 10], [20, 10]] }]); // martes, extra
  assert.deepEqual(ent.resumenSemana(T), { planificados: 3, hechosPlan: 1, fuera: 0 });
});

test('C-CARDIO-1 · Con un objetivo secundario que sube el cardio, el máximo nunca queda por debajo del mínimo', () => {
  const S = nuevoS({ objetivos: ['musculo', 'perder'] });
  for (const minutos of [30, 45, 60, 90]) {
    const c = ent.reglaCardio(S, 'gym', { minutos });
    assert.ok(c.max >= c.minutos, `${minutos} min: ${c.minutos}-${c.max}`);
  }
});

test('C-PROG-8 · El cardio a minutos fijos no «se estanca» (no sale «Cambio bici estática por variantes»)', () => {
  const S = nuevoS();
  for (let d = 30; d >= 1; d -= 2) hecha(S, d, [{ id: 'remo-sentado-polea', sets: [[30, 12], [30, 12], [30, 12]] }]);
  [21, 14, 7, 1].forEach(d => hecha(S, d, [{ id: 'bici-estatica', reps: '10 min', sets: [[0, '10 min']] }]));
  const a = ctx.analizarEjercicios(S)['bici-estatica'];
  assert.equal(a.estancado, false);
  assert.notEqual(a.estado, 'estancado');
});

test('Validador: con energía normal, quitar principales de más no dice «hoy tienes poca energía»', () => {
  const S = nuevoS();
  const ids = ['press-pecho-maquina', 'jalon-pecho', 'prensa-piernas', 'remo-sentado-polea', 'press-hombro-maquina', 'aperturas-maquina', 'curl-mancuernas', 'extension-triceps-polea', 'elevaciones-laterales-maquina', 'face-pull', 'remo-maquina', 'curl-polea'];
  const sesion = { nombre: 'x', foco: 'x', explicacion: [], calentamiento: [], vuelta: [], ejercicios: ids.map(id => ({ id, rol: 'principal', series: 2, reps: '10-12', descanso: 60, kg: 0, nota: '' })) };
  const v = ent.validarSesion(S, sesion, { lugar: 'gym', minutos: 180, energia: 3, origen: 'ia' });
  const quitados = v.cambios.filter(c => /^quito .*: (hoy tienes poca energía|como mucho 9)/.test(c));
  assert.ok(quitados.length, v.cambios.join(' | '));
  assert.ok(quitados.every(c => !/poca energía/.test(c)), quitados.join(' | '));
});

test('Progreso: los kilos de un ejercicio se dicen con sus centésimas (24,75 kg, no 24,8)', () => {
  const S = nuevoS();
  hecha(S, 7, [{ id: 'press-pecho-maquina', sets: [[24.75, 12], [24.75, 12], [24.75, 12]] }]);
  const r = prog.sugerir(S, 'press-pecho-maquina', { series: 3, reps: '8-12' });
  assert.doesNotMatch(r.motivo || '', /24,8/);
});

test('IA: un error del servidor se dice sin cifras técnicas («error (503)»)', () => {
  for (const status of [500, 503]) assert.doesNotMatch(api.textoError(new api.ErrorApi('x', { status })), /\d{3}/);
});

test('Check-in: sin código de acceso la previa no anuncia la IA (revisión del PR #82)', () => {
  const S = nuevoS({ usoIA: 'siempre' });
  S.ajustes.codigo = '';
  ponerRed(true);
  const m = ent.motivoIA(S, { lugar: 'gym', minutos: 60, energia: 3, dolorHoy: {}, peticion: '', forzarIA: true }, null);
  assert.equal(m.usar, false);
  assert.equal(m.por, 'codigo');
  S.ajustes.codigo = 'secreto';
  assert.equal(ent.motivoIA(S, { lugar: 'gym', minutos: 60, energia: 3, dolorHoy: {}, peticion: '', forzarIA: true }, null).usar, true);
  ponerRed(false);
});
