// Revisión del PR #83 (volumen del entrenador): el relleno de los planes mide el tiempo de verdad (C-TIEMPO-1), los días
// que se tocan después de validarlos vuelven al validador (C-PRIN-3, C-AYUDA-2, C-TIEMPO-2), un día partido sin nada de
// su plantilla pasa a cuerpo completo (C-PRIN-3), «1 ejercicio principal» en singular, y un día que el techo semanal
// deja sin fuerza es un día suave con el porqué real (C-VOL-2, C-REP-2).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { fijarFecha, modulo } from './ayuda/comun.mjs';
import { nuevoS, ent, cat, ponerRed, hecha } from './ayuda/node.mjs';

const V = await import(modulo('js/areas/entrenador/volumen.js'));
const VAL = await import(modulo('js/areas/entrenador/validar.js'));
const DIA = await import(modulo('js/areas/entrenador/dia.js'));
const PLAN = await import(modulo('js/areas/entrenador/plan.js'));
const AY = await import(modulo('js/reglas/ayudante.js'));

beforeEach(() => { fijarFecha('2026-11-16T08:00'); ponerRed(false); });

const lesion = (zona, dolor) => ({ id: 'l' + zona, zona, dolor, desde: '2026-01-01', activa: true, nota: '' });
const T = (n, du = '3 min') => ({ id: '', nombre: n, detalle: '', duracion: du });
const E = (id, rol = 'principal', o = {}) => ({ id, rol, series: 4, reps: '8-12', descanso: 90, kg: null, nota: 'Nota de técnica suficientemente larga para no ser genérica.', ...o });
// El día «de pecho» que la IA adversaria de la revisión manda para todos los días.
const diaIA = (ds, lugar) => ({
  diaSemana: ds, lugar, nombre: 'Cuerpo completo', foco: 'pecho', explicacion: ['Pecho a tope.'], calentamiento: [T('Bici', '4 min'), T('Movilidad de hombros')],
  ejercicios: lugar === 'casa' ? [E('flexiones'), E('flexiones-inclinadas'), E('fondos-banco'), E('plancha', 'principal', { reps: '30 s' }), E('marcha-rapida', 'cardio', { series: 1, reps: '10 min', descanso: 0 })]
    : [E('press-pecho-maquina'), E('press-banca-mancuernas'), E('press-inclinado-maquina'), E('aperturas-maquina', 'principal', { reps: '12-15', descanso: 60 }), E('bici-estatica', 'cardio', { series: 1, reps: '10 min', descanso: 0 })],
  vueltaCalma: [T('Estirar pecho', '2 min'), T('Respirar', '2 min')],
});
const problemas = (S, d) => VAL.problemasSesion(AY.paraDia(S, d), d, { lugar: d.lugar, minutos: d.minutos, futuro: true }).filter(p => !/kilos sin historial/.test(p));
const principales = d => d.ejercicios.filter(x => x.rol === 'principal' && cat.ex(x.id));
const resumen = d => `${d.diaSemana} ${d.nombre} [${principales(d).map(x => `${x.id}×${x.series}`)}] ${DIA.tiempoSesionExacto(d).toFixed(1)} min`;

async function planIA(perfil, { dias, minutos, lugares }) {
  const S = nuevoS({ ...perfil, lugares });
  ponerRed(true, async (url, o) => {
    const c = JSON.parse(o.body);
    const lug = lugares.includes('gym') ? 'gym' : 'casa';
    const r = c.modo === 'plan' ? { plan: { resumen: 'x', criterios: 'x', progresion: 'x', dias: dias.map(ds => diaIA(ds, lug)) } } : { sesion: diaIA(1, lug) };
    return { ok: true, status: 200, json: async () => r };
  });
  const { plan } = await ent.crearPlanSemana({ dias, minutos, lugares });
  ponerRed(false);
  assert.equal(plan.fuente, 'ia');
  return { S, plan };
}

test('C-TIEMPO-1 · C-PRIN-3: lo que el repaso del plan de la IA añade cabe en los minutos (también el descanso del que iba último)', async () => {
  for (const [perfil, op] of [
    [{ nivel: 2, objetivos: ['musculo'] }, { dias: [1, 3, 5], minutos: 30, lugares: ['gym'] }],
    [{ nivel: 2, objetivos: ['musculo'] }, { dias: [1, 2, 3, 4, 5, 6], minutos: 30, lugares: ['gym'] }],
    [{ nivel: 2, objetivos: ['musculo'] }, { dias: [1, 3, 5], minutos: 45, lugares: ['casa'] }],
  ]) {
    const { S, plan } = await planIA(perfil, op);
    plan.dias.forEach(d => {
      assert.ok(DIA.tiempoSesionExacto(d) <= VAL.topeMinutos(op.minutos) + 0.01, `${op.minutos} min: ${resumen(d)}`);
      assert.deepEqual(problemas(S, d), [], resumen(d));
    });
  }
});

test('C-AYUDA-2 · C-TIEMPO-2 · C-PRIN-3: un día del plan de la IA que el repaso cambia vuelve al validador', async () => {
  // Lumbar 8: el repaso pone una barra (press de banca) y deja días con 2 principales; antes iba sin la nota del
  // ayudante y sin el aviso de último recurso.
  for (const minutos of [30, 45]) {
    const { S, plan } = await planIA({ nivel: 2, objetivos: ['fuerza'], lesiones: [lesion('lumbar', 8)] }, { dias: [1, 2, 3, 4, 5, 6], minutos, lugares: ['gym'] });
    plan.dias.forEach(d => assert.deepEqual(problemas(S, d), [], resumen(d)));
  }
  // Casa sin material a 30 minutos: los días con 2 principales llegan a 3 (con su superserie) o llevan el aviso.
  const { S, plan } = await planIA({ nivel: 2, objetivos: ['musculo'] }, { dias: [1, 2, 4, 5], minutos: 30, lugares: ['casa'] });
  plan.dias.forEach(d => {
    assert.deepEqual(problemas(S, d), [], resumen(d));
    if (principales(d).length < 3) assert.ok(d.explicacion.some(VAL.esUltimoRecurso), resumen(d));
  });
});

test('C-TIEMPO-1: equilibrar empuje y tirón con una serie más mide el tiempo de verdad (planes de reglas a 30 minutos)', () => {
  for (const [perfil, lugares, dias] of [
    [{ nivel: 3, objetivos: ['musculo', 'fuerza'], lesiones: [lesion('hombro', 5)] }, ['gym'], [1, 2, 3, 4, 5, 6]],
    [{ nivel: 1, objetivos: ['salud'], datos: { sexo: 'h', altura: 175, nacimiento: '1960-01-01' } }, ['casa'], [1, 2, 4, 5]],
    [{ nivel: 2, objetivos: ['musculo'], lesiones: [lesion('lumbar', 5)] }, ['casa'], [1, 2, 4, 5]],
  ]) {
    const S = nuevoS({ ...perfil, lugares, materialCasa: [] });
    const p = ent.planReglas(S, { dias, minutos: 30, lugares });
    p.dias.forEach(d => {
      assert.ok(DIA.tiempoSesionExacto(d) <= VAL.topeMinutos(30) + 0.01, resumen(d));
      assert.deepEqual(problemas(S, d), [], resumen(d));
    });
  }
});

test('C-PRIN-3: un empuje sin nada de su plantilla (hombro a 5, casa sin material) pasa a cuerpo completo con 3 principales y lo que dice es verdad', () => {
  for (const minutos of [30, 45, 75]) {
    const S = nuevoS({ nivel: 3, objetivos: ['musculo', 'fuerza'], lesiones: [lesion('hombro', 5)], lugares: ['casa'], materialCasa: [] });
    const p = ent.planReglas(S, { dias: [1, 2, 3, 4, 5, 6], minutos, lugares: ['casa'] });
    p.dias.forEach(d => {
      const n = principales(d).length, txt = d.explicacion.join(' | ');
      assert.deepEqual(problemas(S, d), [], resumen(d));
      assert.ok(n >= 3 || d.explicacion.some(VAL.esUltimoRecurso), `${minutos}: ${resumen(d)}`);
      assert.doesNotMatch(txt, /\b1 ejercicios principales/, txt);
      if (n < 3) assert.doesNotMatch(txt, /añado [^|]*: toda sesión lleva al menos 3 ejercicios principales/, txt);
      // El nombre dice lo que es: si lleva músculos de fuera de su plantilla, ya no es «Empuje».
      const fuera = principales(d).some(x => !PLAN.cabeEnTipo(d.tipo, cat.ex(x.id).m[0]));
      if (fuera) { assert.equal(d.nombre, 'Cuerpo completo', resumen(d)); assert.match(d.explicacion[0], /^Cuerpo completo \(/); }
      else assert.doesNotMatch(txt, /^Cuerpo completo en/m);
    });
  }
});

test('IA-5: «1 ejercicio principal» en singular en la línea de la plantilla', () => {
  assert.equal(V.nPrincipalesTxt(1), '1 ejercicio principal');
  assert.equal(V.nPrincipalesTxt(3), '3 ejercicios principales');
  const d = { explicacion: ['Empuje (core) porque sí.', 'Empuje en casa para unos 45 minutos: 3 ejercicios principales y cardio al final.'], ejercicios: [{ id: 'crunch', rol: 'principal', series: 2 }, { id: 'marcha-estatica', rol: 'cardio', series: 1, reps: '8 min' }] };
  PLAN.textosAlDia(d);
  assert.equal(d.explicacion[1], 'Empuje en casa para unos 45 minutos: 1 ejercicio principal y cardio al final.');
});

test('C-VOL-2 · C-REP-2: si el techo semanal deja el día sin fuerza, es un día suave y dice el porqué real', async () => {
  fijarFecha('2026-11-21T10:00', { quieto: true }); // sábado
  const S = nuevoS({ nivel: 1, objetivos: ['salud'], lugares: ['gym'] });
  const s4 = id => ({ id, sets: [[10, 10], [10, 10], [10, 10], [10, 10]] });
  for (let d = 5; d >= 1; d--) hecha(S, d, [s4('press-pecho-maquina'), s4('remo-sentado-polea'), s4('prensa-piernas'), s4('peso-muerto-rumano'), s4('hip-thrust'), s4('press-militar-mancuernas'), s4('curl-biceps-mancuernas'), s4('extension-triceps-polea'), s4('plancha')]);
  const { sesion: s } = await ent.crearSesionHoy({ lugar: 'gym', minutos: 60, energia: 3, dolorHoy: {}, peticion: '' });
  const txt = s.explicacion.join(' | ');
  assert.equal(principales(s).length, 0);
  assert.equal(s.nombre, 'Día suave');
  assert.equal(s.tipo, 'suave');
  assert.doesNotMatch(s.foco || '', /pecho|cuádriceps|espalda/i);
  assert.doesNotMatch(txt, /0 ejercicios principales|respeten tu dolor y tu material|Cuerpo completo/, txt);
  assert.match(s.explicacion[0], /^Día suave: esta semana ya llevas las series de fuerza que te tocan/);
  const cardio = s.ejercicios.find(x => x.rol === 'cardio');
  assert.ok(parseInt(cardio.reps, 10) >= 30, cardio.reps); // cardio cómodo de día suave, no los 10 min de un día de fuerza
  assert.ok(ent.tiempoSesion(s) <= 60 + 2, String(ent.tiempoSesion(s)));
  assert.ok(s.vuelta.some(t => t.id && cat.ex(t.id) && cat.ex(t.id).m[0] === 'movilidad'), s.vuelta.map(t => t.nombre).join(', '));
  assert.deepEqual(VAL.problemasSesion(S, s, { lugar: 'gym', minutos: 60 }).filter(p => !/kilos sin historial/.test(p)), []);
});
