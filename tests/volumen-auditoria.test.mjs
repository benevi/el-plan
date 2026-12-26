// Auditoría del entrenador del 25-12-2026 (tanda 2a): volumen y descarga también en lo que propone la IA
// (C-VOL-1, C-VOL-2, C-DESCARGA-1, C-IA-3, C-PRIN-3), cuerpo completo de 30 minutos sin perder la pierna
// (C-TIEMPO-2, C-TIEMPO-3, C-REP-4), check-in que respeta los techos (C-VOL-1, C-VOL-2) y reparto equilibrado
// en los planes de reglas (C-VOL-1, C-REP-4).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { fijarFecha, modulo } from './ayuda/comun.mjs';
import { nuevoS, ent, cat, ponerRed, hecha, prog } from './ayuda/node.mjs';

const V = await import(modulo('js/areas/entrenador/volumen.js'));
fijarFecha('2026-11-18T10:00'); // miércoles

let respuesta = null;
beforeEach(() => {
  fijarFecha('2026-11-18T10:00');
  ponerRed(true, async (url, o) => {
    const cuerpo = JSON.parse(o.body);
    const r = typeof respuesta === 'function' ? respuesta(cuerpo) : respuesta;
    return { ok: true, status: 200, json: async () => r };
  });
});

const T = (n, d = '3 min') => ({ id: '', nombre: n, detalle: '', duracion: d });
const E = (id, rol = 'principal', o = {}) => ({ id, rol, series: 4, reps: '8-12', descanso: 90, kg: null, nota: 'Nota de técnica suficientemente larga para no ser genérica.', ...o });
// Lo que la auditoría encontró: un día «de pecho» con 5 ejercicios de pecho a 4 series (20 series de pecho).
const diaPecho = ds => ({
  diaSemana: ds, lugar: 'gym', nombre: 'Pecho', foco: 'pecho', explicacion: ['Pecho a tope.'], calentamiento: [T('Bici', '4 min'), T('Movilidad de hombros')],
  ejercicios: [E('press-pecho-maquina'), E('press-banca-mancuernas'), E('press-inclinado-maquina'), E('aperturas-maquina', 'principal', { reps: '12-15', descanso: 60 }), E('cruces-polea', 'principal', { reps: '12-15', descanso: 60 }), E('bici-estatica', 'cardio', { series: 1, reps: '10 min', descanso: 0 })],
  vueltaCalma: [T('Estirar pecho', '2 min'), T('Respirar', '2 min')],
});
const principales = d => d.ejercicios.filter(x => x.rol === 'principal' && cat.ex(x.id));
const PATRONES = ['empuje', 'tiron', 'rodilla', 'cadera'];
const patrones = d => new Set(principales(d).map(x => V.patron(cat.ex(x.id))));
// 5 semanas constantes antes de esta (lunes 16-11-2026): esta toca descarga (C-DESCARGA-1).
function conDescarga(S) {
  for (let w = 5; w >= 1; w--) for (const d of [0, 2, 4]) hecha(S, 0, [{ id: 'remo-sentado-polea', sets: [[40, 10], [40, 10]] }], { cuando: new Date(new Date('2026-11-16T18:00').getTime() - w * 7 * 864e5 + d * 864e5) });
  assert.equal(prog.semanaDescarga(S).toca, true);
}

test('C-VOL-1 · C-IA-3: una sesión de la IA con 20 series de pecho se queda en el máximo por sesión, y lo dice', async () => {
  nuevoS({ objetivos: ['musculo'], nivel: 2 });
  respuesta = { sesion: { ...diaPecho(3), cambios: [] } };
  const { sesion } = await ent.crearSesionHoy({ lugar: 'gym', minutos: 75, energia: 3, dolorHoy: {}, peticion: '', forzarIA: true });
  assert.equal(sesion.fuente, 'ia');
  assert.ok(V.directas(sesion.ejercicios, 'pecho') <= 8, `pecho ${V.directas(sesion.ejercicios, 'pecho')}`);
  assert.ok(sesion.explicacion.some(t => /Ajustado por la app: .*como mucho 8 series de pecho en una sesión/.test(t)), sesion.explicacion.join(' | '));
});

test('C-VOL-2 · C-IA-3: la sesión de la IA no pasa el techo semanal contando lo ya hecho esta semana', async () => {
  const S = nuevoS({ objetivos: ['musculo'], nivel: 2 });
  // Lunes y martes: 14 series de pecho. El techo (intermedio, músculo) es 18: hoy caben 4.
  hecha(S, 2, [{ id: 'press-pecho-maquina', sets: [[30, 10], [30, 10], [30, 10], [30, 10]] }, { id: 'press-banca-mancuernas', sets: [[14, 10], [14, 10], [14, 10], [14, 10]] }]);
  hecha(S, 1, [{ id: 'press-inclinado-maquina', sets: [[30, 10], [30, 10], [30, 10]] }, { id: 'aperturas-maquina', sets: [[20, 12], [20, 12], [20, 12]] }]);
  respuesta = { sesion: { ...diaPecho(3), cambios: [] } };
  const { sesion } = await ent.crearSesionHoy({ lugar: 'gym', minutos: 75, energia: 3, dolorHoy: {}, peticion: '', forzarIA: true });
  assert.ok(14 + V.directas(sesion.ejercicios, 'pecho') <= 18, `pecho hoy ${V.directas(sesion.ejercicios, 'pecho')}`);
  assert.ok(sesion.explicacion.some(t => /con lo que ya llevas esta semana, pecho pasaría de 18 series/i.test(t)), sesion.explicacion.join(' | '));
});

test('C-VOL-2 · C-DESCARGA-1 · C-REP-4 · C-IA-3: el plan de la IA con 3 días solo de pecho en semana de descarga', async () => {
  const S = nuevoS({ objetivos: ['musculo'], nivel: 2 });
  conDescarga(S);
  respuesta = c => (c.modo === 'plan' ? { plan: { resumen: 'Pecho', criterios: 'x', progresion: 'x', dias: [diaPecho(1), diaPecho(3), diaPecho(5)] } } : { sesion: diaPecho(3) });
  fijarFecha('2026-11-16T08:00');
  const { plan } = await ent.crearPlanSemana({ dias: [1, 3, 5], minutos: 60, lugares: ['gym'] });
  assert.equal(plan.fuente, 'ia');
  const obj = V.volumenObjetivo(S);
  const vol = V.volumenSemana(plan.dias);
  for (const m of [...V.GRANDES, ...V.PEQUEÑOS]) if (obj.musculos[m]) assert.ok((vol[m] || 0) <= obj.musculos[m].techo, `${m} ${vol[m]} > ${obj.musculos[m].techo}`);
  for (const d of plan.dias) {
    assert.ok(V.directas(d, 'pecho') <= obj.sesion, `día ${d.diaSemana}: pecho ${V.directas(d, 'pecho')}`);
    // Cuerpo completo (lo que pone el reparto para 3 días): empuje, tirón, rodilla y cadera.
    assert.deepEqual(PATRONES.filter(p => !patrones(d).has(p)), [], `día ${d.diaSemana}: ${principales(d).map(x => x.id).join(', ')}`);
    // Descarga: la mitad de series (con 4 de tope: 2) y margen 4 en todo, también en lo que añade la app.
    for (const x of principales(d)) {
      assert.ok(x.series <= prog.seriesDescarga(cat.ex(x.id), 4), `${x.id} ${x.series}`);
      assert.match(x.nota, /4 repeticiones de margen/, x.id);
    }
    const aj = d.explicacion.find(t => /^Ajustado por la app/.test(t)) || '';
    assert.match(aj, /semana de descarga, la mitad de series/);
    assert.match(aj, /cuerpo completo lleva empuje, tirón, rodilla y cadera: .*añado/);
  }
  assert.ok(plan.dias.some(d => /en la semana, pecho pasaría de 18 series/.test(d.explicacion.join(' '))), 'dice el techo semanal');
  const et = V.empujeTiron(plan.dias);
  assert.ok(Math.abs(et.empuje - et.tiron) <= 2, JSON.stringify(et));
});

test('C-VOL-2 · C-REP-4: el mismo plan de la IA fuera de la descarga, con techo, cuatro patrones y empuje ≈ tirón', async () => {
  nuevoS({ objetivos: ['musculo'], nivel: 2 });
  respuesta = c => (c.modo === 'plan' ? { plan: { resumen: 'Pecho', criterios: 'x', progresion: 'x', dias: [diaPecho(1), diaPecho(3), diaPecho(5)] } } : { sesion: diaPecho(3) });
  fijarFecha('2026-11-16T08:00');
  const { plan } = await ent.crearPlanSemana({ dias: [1, 3, 5], minutos: 60, lugares: ['gym'] });
  assert.equal(plan.fuente, 'ia');
  const vol = V.volumenSemana(plan.dias);
  assert.ok(vol.pecho <= 18, `pecho ${vol.pecho}`);
  for (const m of ['espalda', 'cuadriceps', 'gluteo']) assert.ok(vol[m] > 0, `${m} ${vol[m]}`);
  for (const d of plan.dias) {
    assert.deepEqual(PATRONES.filter(p => !patrones(d).has(p)), [], `día ${d.diaSemana}`);
    assert.ok(ent.tiempoSesion(d) <= 60 + 5, `día ${d.diaSemana}: ${ent.tiempoSesion(d)} min`);
  }
  const et = V.empujeTiron(plan.dias);
  assert.ok(Math.abs(et.empuje - et.tiron) <= 2, JSON.stringify(et));
});

test('C-TIEMPO-2 · C-TIEMPO-3 · C-REP-4: con 30 minutos, el cuerpo completo conserva pierna y tren superior', () => {
  const S = nuevoS({ objetivos: ['musculo'], nivel: 2 });
  const p = ent.planReglas(S, { dias: [1, 3, 5], minutos: 30, lugares: ['gym'] });
  const vol = V.volumenSemana(p.dias);
  assert.ok(vol.cuadriceps + vol.gluteo + vol.isquios >= 6, JSON.stringify(vol));
  for (const d of p.dias) {
    const ps = patrones(d);
    assert.ok(ps.has('rodilla') || ps.has('cadera'), `día ${d.diaSemana} sin pierna: ${principales(d).map(x => x.id).join(', ')}`);
    assert.ok(ps.has('empuje') || ps.has('tiron'), `día ${d.diaSemana} sin tren superior`);
    assert.equal(principales(d).length, 3);
    assert.ok(ent.tiempoSesion(d) <= 30 + 2, `${ent.tiempoSesion(d)} min`);
    // La explicación dice lo que hay: 3 principales, la pierna nombrada y ningún «último recurso».
    const txt = d.explicacion.join(' ');
    assert.doesNotMatch(txt, /último recurso|2 ejercicios principales/);
    assert.match(txt, /3 ejercicios principales/);
    assert.match(d.explicacion[0], /cuádriceps|glúteo|isquios/);
    assert.match(txt, /van en superserie/);
  }
});

test('C-VOL-1 · C-VOL-2: el check-in con minutos de sobra no pasa el techo semanal ni el máximo por sesión', () => {
  const S = nuevoS({ objetivos: ['musculo'], nivel: 2 });
  // Lunes y martes, 15 series de glúteo; hoy (miércoles) un día de pierna con 90 minutos.
  hecha(S, 2, [{ id: 'hip-thrust', sets: [[60, 10], [60, 10], [60, 10], [60, 10]] }, { id: 'sentadilla-goblet', sets: [[20, 10], [20, 10], [20, 10], [20, 10]] }]);
  hecha(S, 1, [{ id: 'puente-gluteo', sets: [[0, 15], [0, 15], [0, 15], [0, 15]] }, { id: 'peso-muerto-rumano', sets: [[20, 10], [20, 10], [20, 10]] }]);
  const obj = V.volumenObjetivo(S);
  const previo = V.volumenSemana(V.hechasEstaSemana(S));
  assert.equal(previo.gluteo, 15);
  const dia = ent.montarDia(S, { lugar: 'gym', minutos: 45, tipo: 'pierna' });
  const r = ent.ajustarAlCheckin(S, { ...dia, diaSemana: 3, lugar: 'gym', minutos: 45, tipo: 'pierna' }, { lugar: 'gym', minutos: 90, energia: 5, dolorHoy: {} });
  const ejs = r.datos.ejercicios;
  const v = V.volumenSemana([...V.hechasEstaSemana(S), { ejercicios: ejs }]);
  for (const m of V.GRANDES) {
    assert.ok((v[m] || 0) <= obj.musculos[m].techo, `${m}: ${v[m]} > ${obj.musculos[m].techo}`);
    assert.ok(V.directas(ejs, m) <= obj.sesion, `${m} hoy ${V.directas(ejs, m)}`);
  }
});

test('C-DESCARGA-1: en descarga el check-in no añade ejercicios ni series por energía', () => {
  const S = nuevoS({ objetivos: ['musculo'], nivel: 2 });
  conDescarga(S);
  const p = ent.planReglas(S, { dias: [1, 3, 5], minutos: 45, lugares: ['gym'] });
  const d = p.dias.find(x => x.diaSemana === 3);
  const r = ent.ajustarAlCheckin(S, d, { lugar: 'gym', minutos: 90, energia: 5, dolorHoy: {} });
  assert.ok(!r.cambios.some(t => /Energía a tope|Tienes 90 minutos: añado/.test(t)), r.cambios.join(' | '));
  for (const x of principales(r.datos)) assert.ok(x.series <= prog.seriesDescarga(cat.ex(x.id), 4), `${x.id} ${x.series}`);
});

// Los perfiles de la simulación de la auditoría: antes, hipertrofia con glúteo 18 y cuádriceps 8, empuje 20 y
// tirón 12; intermedio con pecho y cuádriceps 8 y glúteo 16; principiante de salud con pecho 2-6.
const PERFILES = {
  hiper: [{ objetivos: ['musculo'], nivel: 2 }, [1, 2, 4, 5, 6], 75],
  inter: [{ objetivos: ['fuerza', 'musculo'], nivel: 2 }, [1, 2, 4, 5], 75],
  princ: [{ objetivos: ['salud'], nivel: 1 }, [1, 3, 5], 60],
};
for (const [nombre, [perfil, dias, minutos]] of Object.entries(PERFILES)) {
  test(`C-VOL-1 · C-REP-4: reparto de reglas equilibrado (${nombre})`, () => {
    const S = nuevoS({ ...perfil, lugares: ['gym'] });
    const p = ent.planReglas(S, { dias, minutos, lugares: ['gym'] });
    const obj = V.volumenObjetivo(S);
    const vol = V.volumenSemana(p.dias);
    for (const m of V.GRANDES) {
      assert.ok(vol[m] >= obj.musculos[m].min, `${m} ${vol[m]} < ${obj.musculos[m].min}`);
      assert.ok(vol[m] <= obj.musculos[m].techo, `${m} ${vol[m]} > ${obj.musculos[m].techo}`);
    }
    // Ningún grande a más del doble que otro del mismo tren (el glúteo, directo en sentadillas, prensa y peso muerto,
    // no se come el cuádriceps).
    assert.ok(vol.gluteo - vol.cuadriceps <= 6, `glúteo ${vol.gluteo} / cuádriceps ${vol.cuadriceps}`);
    const et = V.empujeTiron(p.dias);
    assert.ok(Math.abs(et.empuje - et.tiron) <= 2, JSON.stringify(et));
  });
}
