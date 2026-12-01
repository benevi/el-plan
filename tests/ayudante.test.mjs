// «Entreno con alguien que puede ayudarme» (perfil.acompañado): decisión de Víctor del 01-12-2026, docs/criterio.md
// C-AYUDA-1 a C-AYUDA-6. Barra libre que pide ayudante (margen, nota y alternativa segura en series pesadas), sus
// reglas con epilepsia y anticoagulantes, y la piscina con epilepsia: en las reglas, el validador, la IA simulada
// (sesión y plan), «Mis sesiones», el ejercicio suelto, «Cambiar por otro» y lo que se manda a la IA.
// Fecha fija: miércoles 18-nov-2026.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { fijarFecha, modulo } from './ayuda/comun.mjs';
import { nuevoS, ent, est, cat, ctx, ponerRed } from './ayuda/node.mjs';

fijarFecha('2026-11-18T10:00');
const ay = await import(modulo('js/reglas/ayudante.js'));
const { SISTEMA } = await import(modulo('api/entrenador.js'));
const { ex, EJERCICIOS } = cat;

const SIN = 'Sin ayudante: deja 2 repeticiones de margen y usa los topes de seguridad del rack.';
const SIN_FRANCES = 'Sin ayudante: deja 2 repeticiones de margen y, si una no sale, baja la barra hacia el pecho, nunca hacia la cara.';
const CON = 'Pide a tu compañero que te ayude en las últimas repeticiones.';
const E = (id, o = {}) => ({ id, rol: 'principal', series: 4, reps: '4-6', descanso: 150, nota: 'Nota suficientemente larga para no ser genérica, con 30 kg.', ...o });
const T = (n, d = '5 min') => ({ id: '', nombre: n, detalle: '', duracion: d });
const fuerte = (o = {}) => nuevoS({ objetivos: ['fuerza'], nivel: 3, lugares: ['gym'], ...o });
const conSalud = (salud, o = {}) => fuerte({ salud, ...o });
const principales = s => s.ejercicios.filter(x => x.rol === 'principal');
const de = (s, id) => s.ejercicios.find(x => x.id === id);
const IA_PESADA = { ejercicios: [E('press-banca-barra'), E('sentadilla-barra'), E('remo-barra', { reps: '8-10', descanso: 90 }), E('press-frances', { series: 3, reps: '10-12', descanso: 75 })] };
const validar = (S, s, o = {}) => ent.validarSesion(S, JSON.parse(JSON.stringify(s)), { lugar: 'gym', minutos: 90, origen: 'ia', ...o });

let respuesta = null, peticiones = [];
beforeEach(() => {
  peticiones = [];
  ponerRed(false);
});
const conIA = () => ponerRed(true, async (url, o) => {
  const cuerpo = JSON.parse(o.body);
  peticiones.push({ url, cuerpo });
  return { ok: true, status: 200, json: async () => (typeof respuesta === 'function' ? respuesta(cuerpo) : respuesta) };
});

// ── C-AYUDA-1 · Qué ejercicios ──
test('C-AYUDA-1: la barra libre que pide ayudante son press de banca, sentadilla y press francés con barra, y sus alternativas son seguras', () => {
  assert.deepEqual(Object.keys(ay.BARRA_CON_AYUDANTE).sort(), ['press-banca-barra', 'press-frances', 'sentadilla-barra']);
  Object.entries(ay.BARRA_CON_AYUDANTE).forEach(([id, b]) => {
    const e = ex(id);
    assert.ok(e, `${id} existe`);
    assert.ok(e.mat.includes('barra') && !e.mat.includes('maquina'), `${id} es de barra libre`);
    assert.ok(b.alternativas.length >= 2);
    b.alternativas.forEach(a => {
      const x = ex(a);
      assert.ok(x, `${a} existe`);
      assert.equal(x.m[0], e.m[0], `${a} trabaja lo mismo que ${id}`);
      assert.ok(!ay.pideAyudante(a), `${a} no pide ayudante`);
      assert.ok(x.l.includes('gym'));
    });
  });
  // Barra en la que fallar no atrapa: no piden ayudante.
  ['remo-barra', 'curl-barra', 'hip-thrust', 'buenos-dias', 'sentadilla-smith', 'press-pecho-maquina', 'press-banca-mancuernas'].forEach(id => assert.ok(ex(id) && !ay.pideAyudante(id), id));
});

// ── Reglas ──
test('C-AYUDA-3, reglas: sin acompañante, las series pesadas no van con barra libre si hay alternativa; acompañado, sí, con la nota del compañero', () => {
  const gustos = { 'press-banca-barra': 'gusta', 'sentadilla-barra': 'gusta', 'press-pecho-maquina': 'rechazo', 'prensa-piernas': 'rechazo' };
  const solo = fuerte({ gustos });
  const d1 = ent.montarDia(solo, { lugar: 'gym', minutos: 90, tipo: 'fullA' });
  assert.ok(!d1.ejercicios.some(x => ay.pideAyudante(x.id)), d1.ejercicios.map(x => x.id).join());
  assert.ok(principales(d1).some(x => x.id === 'press-banca-mancuernas'), 'pecho con mancuernas');
  assert.ok(!d1.explicacion.some(t => /sin nadie que te ayude/.test(t)), 'las reglas ya lo eligen así: no hay nada que corregir');
  assert.deepEqual(ent.problemasSesion(solo, d1, { lugar: 'gym', minutos: 90 }), []);
  const juntos = fuerte({ gustos, acompañado: true });
  const d2 = ent.montarDia(juntos, { lugar: 'gym', minutos: 90, tipo: 'fullA' });
  const banca = de(d2, 'press-banca-barra'), sent = de(d2, 'sentadilla-barra');
  assert.ok(banca && sent, d2.ejercicios.map(x => x.id).join());
  assert.match(banca.reps, /^[3-6]-/, 'dosis normal de fuerza: pesada');
  assert.ok(banca.nota.startsWith(CON) && sent.nota.startsWith(CON));
  assert.deepEqual(ent.problemasSesion(juntos, d2, { lugar: 'gym', minutos: 90 }), []);
});

test('C-AYUDA-2, reglas: sin acompañante y en series no pesadas, la barra libre se queda con 2 de margen y los topes del rack', () => {
  const S = nuevoS({ objetivos: ['perder'], nivel: 2, lugares: ['gym'], gustos: { 'press-banca-barra': 'gusta', 'press-pecho-maquina': 'rechazo', 'press-banca-mancuernas': 'rechazo' } });
  const d = ent.montarDia(S, { lugar: 'gym', minutos: 75, tipo: 'torso' });
  const b = de(d, 'press-banca-barra');
  assert.ok(b, d.ejercicios.map(x => x.id).join());
  assert.ok(!ay.esPesada(+b.reps.split('-')[0]));
  assert.ok(b.nota.startsWith(SIN), b.nota);
  assert.ok(!b.nota.includes(CON));
});

// ── Validador único (IA) ──
test('C-AYUDA-2/3, validador: la IA pone barra libre pesada sin acompañante → alternativa segura, nota y «Ajustado por la app»', () => {
  const S = fuerte();
  assert.ok(ent.problemasSesion(S, { ...IA_PESADA, lugar: 'gym', minutos: 90 }, { lugar: 'gym', minutos: 90 }).some(p => /press-banca-barra: series pesadas sin ayudante/.test(p)));
  assert.ok(ent.problemasSesion(S, { ...IA_PESADA, lugar: 'gym', minutos: 90 }, { lugar: 'gym', minutos: 90 }).some(p => /press-frances: sin la nota del ayudante/.test(p)));
  const v = validar(S, IA_PESADA);
  assert.ok(v.valida, ent.problemasSesion(S, v.sesion, { lugar: 'gym', minutos: 90 }).join());
  const ids = v.sesion.ejercicios.map(x => x.id);
  assert.ok(!ids.includes('press-banca-barra') && !ids.includes('sentadilla-barra'), ids.join());
  assert.ok(ids.includes('press-banca-mancuernas') && ids.includes('sentadilla-smith'), ids.join());
  assert.match(de(v.sesion, 'press-banca-mancuernas').nota, /^Hoy en lugar de press de banca con barra: series pesadas sin nadie que te ayude\./);
  assert.ok(v.cambios.some(c => /cambio press de banca con barra por press de banca con mancuernas: son series pesadas \(4-6\) y entrenas sin nadie que te ayude/.test(c)));
  // El press francés (aislamiento, nunca pesado) se queda, con su nota propia; el remo con barra no pide ayudante.
  assert.ok(de(v.sesion, 'press-frances').nota.startsWith(SIN_FRANCES));
  assert.ok(!String(de(v.sesion, 'remo-barra').nota || '').includes('Sin ayudante'));
  // Validar otra vez no cambia nada ni repite la nota.
  const v2 = validar(S, v.sesion);
  assert.deepEqual(v2.sesion.ejercicios.map(x => [x.id, x.nota]), v.sesion.ejercicios.map(x => [x.id, x.nota]));
  assert.equal(v2.sesion.ejercicios.filter(x => (x.nota || '').split('Sin ayudante').length > 2).length, 0);
});

test('C-AYUDA-4, validador: acompañado, la misma sesión de la IA se queda tal cual con la nota del compañero (y sin la de «sin ayudante»)', () => {
  const S = fuerte({ acompañado: true });
  const ia = JSON.parse(JSON.stringify(IA_PESADA));
  ia.ejercicios[0].nota = `${SIN} Básico del día.`; // la IA puso la nota contraria
  const v = validar(S, ia);
  assert.ok(v.valida);
  ['press-banca-barra', 'sentadilla-barra', 'press-frances'].forEach(id => {
    const x = de(v.sesion, id);
    assert.ok(x, id);
    assert.ok(x.nota.startsWith(CON), x.nota);
    assert.ok(!x.nota.includes('Sin ayudante'), x.nota);
  });
  assert.equal(de(v.sesion, 'press-banca-barra').reps, '4-6');
  assert.ok(!v.cambios.some(c => /sin nadie que te ayude/.test(c)));
});

test('C-AYUDA-3: sin alternativa segura hoy (rechazadas), la barra libre pesada se queda con 2 de margen y la nota', () => {
  const S = fuerte({ gustos: { 'press-banca-mancuernas': 'rechazo', 'press-pecho-maquina': 'rechazo' } });
  const v = validar(S, { ejercicios: [E('press-banca-barra'), E('jalon-pecho', { reps: '8-12', descanso: 90 }), E('prensa-piernas', { reps: '8-12', descanso: 90 })] });
  const b = de(v.sesion, 'press-banca-barra');
  assert.ok(b && b.nota.startsWith(SIN));
  assert.equal(b.reps, '4-6');
  assert.ok(v.valida, ent.problemasSesion(S, v.sesion, { lugar: 'gym', minutos: 90 }).join());
});

test('C-AYUDA, IA simulada: crearSesionHoy corrige la barra libre pesada sin acompañante y lo dice', async () => {
  fuerte();
  conIA();
  respuesta = { sesion: { nombre: 'Fuerza', foco: 'x', cambios: [], explicacion: ['Fuerza hoy.'], calentamiento: [T('Bici'), T('Movilidad')], ejercicios: [E('press-banca-barra'), E('sentadilla-barra'), E('jalon-pecho', { reps: '8-12', descanso: 90 })], vueltaCalma: [T('Estirar pecho', '1 min'), T('Estiramiento de cuádriceps', '1 min')] } };
  const { sesion } = await ent.crearSesionHoy({ lugar: 'gym', minutos: 90, energia: 3, dolorHoy: {}, peticion: '', forzarIA: true });
  assert.equal(sesion.fuente, 'ia');
  assert.equal(peticiones[0].cuerpo.perfil.entrenaAcompañado, false);
  assert.ok(!sesion.ejercicios.some(x => ['press-banca-barra', 'sentadilla-barra'].includes(x.id)));
  assert.ok(sesion.explicacion.some(t => /^Ajustado por la app: .*sin nadie que te ayude/.test(t)), sesion.explicacion.join(' | '));
});

// ── Epilepsia y anticoagulantes (C-AYUDA-5) ──
for (const [nombre, salud, txt] of [['epilepsia', { epilepsia: true }, /tu epilepsia/], ['anticoagulantes', { medicacion: ['anticoagulantes'] }, /los anticoagulantes/]]) {
  test(`C-AYUDA-5, ${nombre}: sin acompañante la barra libre pesada queda fuera (reglas, validador, IA y suelto); acompañado, vale con su nota`, async () => {
    const S = conSalud(salud);
    const r = ent.restriccionesSalud(S);
    Object.keys(ay.BARRA_CON_AYUDANTE).forEach(id => { assert.ok(r.excluir.has(id), id); assert.match(r.porQue[id], txt); });
    conIA(); respuesta = { sesion: null };
    await ent.crearSesionHoy({ lugar: 'gym', minutos: 60, energia: 3, dolorHoy: {}, peticion: '', forzarIA: true });
    assert.ok(!peticiones[0].cuerpo.catalogo.some(e => ay.pideAyudante(e.id)), 'la IA ni los ve');
    ponerRed(false);
    const d = ent.montarDia(S, { lugar: 'gym', minutos: 90, tipo: 'fullA' });
    assert.ok(!d.ejercicios.some(x => ay.pideAyudante(x.id)), 'ni las reglas');
    // Aunque no sean series pesadas, se cambian, con el motivo.
    const v = validar(S, { ejercicios: [E('press-banca-barra', { reps: '8-12', descanso: 90 }), E('sentadilla-barra', { reps: '8-12', descanso: 90 }), E('jalon-pecho', { reps: '8-12', descanso: 90 })] });
    assert.ok(v.valida);
    assert.ok(!v.sesion.ejercicios.some(x => ay.pideAyudante(x.id)));
    assert.ok(v.cambios.some(c => /^cambio press de banca con barra por .*: con .*la barra libre pesada solo si entrenas con alguien que te ayude/.test(c)), v.cambios.join(' | '));
    const b = ent.evaluarSuelto(S, 'press-banca-barra').bloqueo;
    assert.equal(b.motivo, 'salud');
    assert.match(b.texto, txt);
    assert.match(b.texto, /Perfil › Mi entreno/);
    // Acompañado: se permite, con la nota del compañero.
    const S2 = conSalud(salud, { acompañado: true });
    assert.ok(!ent.restriccionesSalud(S2).excluir.has('press-banca-barra'));
    const v2 = validar(S2, { ejercicios: [E('press-banca-barra'), E('jalon-pecho', { reps: '8-12', descanso: 90 }), E('prensa-piernas', { reps: '8-12', descanso: 90 })] });
    assert.ok(v2.valida);
    assert.ok(de(v2.sesion, 'press-banca-barra').nota.startsWith(CON));
    assert.equal(ent.evaluarSuelto(S2, 'press-banca-barra').bloqueo, null);
    conIA(); respuesta = { sesion: null }; peticiones = [];
    await ent.crearSesionHoy({ lugar: 'gym', minutos: 60, energia: 3, dolorHoy: {}, peticion: '', forzarIA: true });
    assert.ok(peticiones[0].cuerpo.catalogo.some(e => e.id === 'press-banca-barra'), 'acompañado, la IA lo puede usar');
  });
}

// ── Piscina con epilepsia (C-AYUDA-6) ──
test('C-AYUDA-6: con epilepsia y sin acompañante no hay piscina en el plan por reglas ni en lo que ve la IA; acompañado, sí, con la nota del socorrista', () => {
  const S = nuevoS({ objetivos: ['natacion', 'salud'], nivel: 2, lugares: ['gym', 'piscina'], nadar25: true, salud: { epilepsia: true } });
  const plan = ent.planReglas(S, { dias: [1, 3, 5], minutos: 60, lugares: ['gym', 'piscina'] });
  assert.deepEqual(plan.dias.map(d => d.lugar), ['gym', 'gym', 'gym']);
  assert.ok(!plan.dias.some(d => d.ejercicios.some(x => ex(x.id).l.every(l => l === 'piscina'))));
  assert.deepEqual(ctx.perfilParaIA(S).lugares, ['gym']);
  const r = ent.restriccionesSalud(S);
  assert.ok(r.sinPiscina);
  assert.ok(['crol', 'aquajogging', 'caminar-agua', 'nado-continuo'].every(id => r.excluir.has(id)));
  assert.ok(r.notas.some(n => /no te programa piscina/.test(n)));
  // Solo piscina en el perfil: el gimnasio del centro.
  const S1 = nuevoS({ objetivos: ['natacion'], lugares: ['piscina'], nadar25: true, salud: { epilepsia: true } });
  assert.deepEqual(ent.planReglas(S1, { dias: [2, 4], minutos: 45, lugares: ['piscina'] }).dias.map(d => d.lugar), ['gym', 'gym']);
  // Acompañado: la piscina vuelve, con la nota.
  const S2 = nuevoS({ objetivos: ['natacion', 'salud'], nivel: 2, lugares: ['gym', 'piscina'], nadar25: true, salud: { epilepsia: true }, acompañado: true });
  const plan2 = ent.planReglas(S2, { dias: [1, 3, 5], minutos: 60, lugares: ['gym', 'piscina'] });
  const pisc = plan2.dias.find(d => d.lugar === 'piscina');
  assert.ok(pisc, plan2.dias.map(d => d.lugar).join());
  assert.ok(pisc.explicacion.some(t => /socorrista/.test(t)), pisc.explicacion.join(' | '));
  assert.equal(ent.restriccionesSalud(S2).sinPiscina, null);
});

test('C-AYUDA-6, validador y check-in: una sesión de piscina con epilepsia y sin acompañante pasa al gimnasio y lo dice', async () => {
  const S = nuevoS({ objetivos: ['salud'], nivel: 2, lugares: ['gym', 'piscina'], nadar25: true, salud: { epilepsia: true } });
  const pisc = { lugar: 'piscina', minutos: 45, tipo: 'piscina', ejercicios: [E('crol', { reps: '25 m', series: 4, descanso: 30 }), E('aquajogging', { rol: 'cardio', reps: '15 min', series: 1, descanso: 0 })] };
  assert.ok(ent.problemasSesion(S, pisc, { lugar: 'piscina', minutos: 45 }).includes('piscina con epilepsia y sin acompañante'));
  const v = ent.validarSesion(S, pisc, { lugar: 'piscina', minutos: 45, origen: 'ia' });
  assert.equal(v.sesion.lugar, 'gym');
  assert.ok(v.valida);
  assert.ok(!v.sesion.ejercicios.some(x => ex(x.id).l.every(l => l === 'piscina')));
  assert.match(v.cambios[0], /^hoy en el gimnasio en vez de la piscina: con epilepsia, la piscina solo si entrenas con alguien/);
  // Check-in sin red pidiendo piscina.
  const { sesion } = await ent.crearSesionHoy({ lugar: 'piscina', minutos: 45, energia: 3, dolorHoy: {}, peticion: '' });
  assert.equal(sesion.lugar, 'gym');
  assert.ok(sesion.explicacion.some(t => /y no en la piscina: con epilepsia, la piscina solo si entrenas con alguien/.test(t)), sesion.explicacion.join(' | '));
  assert.ok(!sesion.ejercicios.some(x => ex(x.id).l.every(l => l === 'piscina')));
  assert.ok(S);
});

test('C-AYUDA-6, IA simulada: con epilepsia y sin acompañante la IA recibe el gimnasio y un catálogo sin agua; acompañado, la piscina', async () => {
  nuevoS({ objetivos: ['salud'], nivel: 2, lugares: ['gym', 'piscina'], nadar25: true, salud: { epilepsia: true } });
  conIA();
  respuesta = { sesion: { nombre: 'Piscina', foco: 'x', cambios: [], explicacion: ['Agua.'], calentamiento: [T('Caminar en el agua')], ejercicios: [E('crol', { reps: '25 m', series: 4, descanso: 30 })], vueltaCalma: [] } };
  const { sesion } = await ent.crearSesionHoy({ lugar: 'piscina', minutos: 45, energia: 3, dolorHoy: {}, peticion: '', forzarIA: true });
  const c = peticiones[0].cuerpo;
  assert.equal(c.checkin.lugar, 'gym');
  assert.ok(!c.catalogo.some(e => e.l.includes('piscina')));
  assert.deepEqual(c.perfil.lugares, ['gym']);
  assert.ok(c.perfil.salud.includes('epilepsia'));
  assert.equal(sesion.lugar, 'gym');
  assert.ok(!sesion.ejercicios.some(x => ex(x.id).l.every(l => l === 'piscina')));
  // Plan de la IA con un día de piscina: no se pide la piscina y el día va al gimnasio.
  const dia = (ds, lugar, ejs) => ({ diaSemana: ds, lugar, nombre: 'D' + ds, foco: '', minutos: 60, explicacion: ['x'], calentamiento: [T('a'), T('b')], ejercicios: ejs, vueltaCalma: [T('Estirar'), T('Respirar')] });
  respuesta = { plan: { resumen: 'r', criterios: 'c', progresion: 'p', dias: [dia(3, 'piscina', [E('crol', { reps: '25 m' }), E('aquajogging', { rol: 'cardio', reps: '15 min' })]), dia(5, 'gym', [E('press-pecho-maquina', { reps: '8-12' }), E('jalon-pecho', { reps: '8-12' }), E('prensa-piernas', { reps: '8-12' })])] } };
  await ent.crearPlanSemana({ dias: [3, 5], minutos: 60, lugares: ['gym', 'piscina'] });
  const pp = peticiones[1].cuerpo;
  assert.deepEqual(pp.semana.lugares.map(l => l.id), ['gym']);
  assert.deepEqual(Object.keys(pp.semana.pautas), ['gym']);
  assert.deepEqual(est.estado().plan.dias.map(d => d.lugar), ['gym', 'gym']);
  // Acompañado: la piscina se manda y se usa.
  nuevoS({ objetivos: ['salud'], nivel: 2, lugares: ['gym', 'piscina'], nadar25: true, salud: { epilepsia: true }, acompañado: true });
  peticiones = [];
  respuesta = { sesion: { nombre: 'Piscina', foco: 'x', cambios: [], explicacion: ['Agua.'], calentamiento: [], ejercicios: [E('crol', { reps: '25 m', series: 4, descanso: 30 })], vueltaCalma: [] } };
  const r2 = await ent.crearSesionHoy({ lugar: 'piscina', minutos: 45, energia: 3, dolorHoy: {}, peticion: '', forzarIA: true });
  assert.equal(peticiones[0].cuerpo.checkin.lugar, 'piscina');
  assert.equal(peticiones[0].cuerpo.perfil.entrenaAcompañado, true);
  assert.equal(r2.sesion.lugar, 'piscina');
  assert.ok(r2.sesion.explicacion.some(t => /socorrista/.test(t)), r2.sesion.explicacion.join(' | '));
});

// ── Ejercicio suelto ──
test('C-AYUDA, suelto: la barra libre que eligió la persona se queda (también pesada) con su nota; con epilepsia, la natación solo acompañado', () => {
  const S = fuerte();
  const p = ent.propuestaSuelto(S, 'press-banca-barra');
  assert.equal(p.id, 'press-banca-barra');
  assert.ok(p.nota.startsWith(SIN), p.nota);
  const r = ent.empezarSuelto('press-banca-barra');
  assert.ok(r.sesion.ejercicios[0].nota.startsWith(SIN));
  const S2 = fuerte({ acompañado: true });
  assert.ok(ent.propuestaSuelto(S2, 'sentadilla-barra').nota.startsWith(CON));
  assert.ok(!String(ent.propuestaSuelto(S2, 'press-pecho-maquina').nota || '').includes(CON));
  // Natación con epilepsia.
  const S3 = nuevoS({ lugares: ['gym', 'piscina'], nadar25: true, salud: { epilepsia: true } });
  ['crol', 'aquajogging', 'caminar-agua'].forEach(id => {
    const b = ent.evaluarSuelto(S3, id).bloqueo;
    assert.equal(b && b.motivo, 'salud', id);
    assert.match(b.texto, /^Con epilepsia, la piscina solo si entrenas con alguien\. Si entrenas con alguien, márcalo en Perfil › Mi entreno/);
  });
  const S4 = nuevoS({ lugares: ['gym', 'piscina'], nadar25: true, salud: { epilepsia: true }, acompañado: true });
  assert.equal(ent.evaluarSuelto(S4, 'crol').bloqueo, null);
});

// ── Mis sesiones (C-MIA-1) ──
test('C-AYUDA y C-MIA-1: una de «Mis sesiones» con barra libre pesada se respeta (con 2 de margen y la nota); con epilepsia sin acompañante, se cambia', async () => {
  const mia = { id: 'm1', nombre: 'Pesada', lugar: 'gym', minutos: 60, creada: '2026-11-01T10:00:00.000Z', ejercicios: [{ id: 'press-banca-barra', rol: 'principal', series: 4, reps: '4-6', descanso: 150 }, { id: 'sentadilla-barra', rol: 'principal', series: 4, reps: '4-6', descanso: 150 }] };
  const S = fuerte({});
  est.cambiar(X => { X.misSesiones = [mia]; }, 'perfil');
  const { sesion } = await ent.crearSesionHoy({ lugar: 'gym', minutos: 60, energia: 3, dolorHoy: {}, peticion: '', mia: 'm1' });
  assert.deepEqual(principales(sesion).map(x => [x.id, x.reps]), [['press-banca-barra', '4-6'], ['sentadilla-barra', '4-6']]);
  principales(sesion).forEach(x => assert.ok(x.nota.startsWith(SIN), x.nota));
  assert.deepEqual(ent.problemasSesion(est.estado(), sesion, { lugar: 'gym', minutos: 60, mia: 'm1' }).filter(p => /ayudante/.test(p)), []);
  assert.ok(S);
  // Acompañado: la nota del compañero.
  fuerte({ acompañado: true });
  est.cambiar(X => { X.misSesiones = [mia]; }, 'perfil');
  const r2 = await ent.crearSesionHoy({ lugar: 'gym', minutos: 60, energia: 3, dolorHoy: {}, peticion: '', mia: 'm1' });
  principales(r2.sesion).forEach(x => assert.ok(x.nota.startsWith(CON), x.nota));
  // Epilepsia sin acompañante: es un dato de salud, así que se cambia (C-MIA-1 lo permite).
  conSalud({ epilepsia: true });
  est.cambiar(X => { X.misSesiones = [mia]; }, 'perfil');
  const r3 = await ent.crearSesionHoy({ lugar: 'gym', minutos: 60, energia: 3, dolorHoy: {}, peticion: '', mia: 'm1' });
  assert.ok(!r3.sesion.ejercicios.some(x => ay.pideAyudante(x.id)), r3.sesion.ejercicios.map(x => x.id).join());
  assert.ok(r3.sesion.explicacion.some(t => /tu epilepsia, la barra libre pesada solo si entrenas con alguien/.test(t)), r3.sesion.explicacion.join(' | '));
});

// ── «Cambiar por otro» ──
test('C-AYUDA, «Cambiar por otro»: sin acompañante no ofrece la barra libre para series pesadas; lo que ofrece lleva su nota', () => {
  const S = fuerte();
  const s = validar(S, { ejercicios: [E('press-pecho-maquina'), E('jalon-pecho', { reps: '8-12', descanso: 90 }), E('prensa-piernas', { reps: '8-12', descanso: 90 })] }).sesion;
  const op = { lugar: 'gym', rol: 'principal', excluir: s.ejercicios.map(y => y.id), sesion: s, indice: s.ejercicios.findIndex(x => x.id === 'press-pecho-maquina'), minutos: 90 };
  const alt = ent.alternativasHoy(S, ex('press-pecho-maquina'), op).map(e => e.id);
  assert.ok(alt.length);
  assert.ok(!alt.includes('press-banca-barra'), alt.join());
  const S2 = fuerte({ acompañado: true });
  assert.ok(ent.alternativasHoy(S2, ex('press-pecho-maquina'), op).some(e => e.id === 'press-banca-barra'));
  const d = ent.ejercicioCambiado(S2, s.ejercicios[op.indice], ex('press-banca-barra'), ent.contextoDia(S2, { lugar: 'gym' }));
  assert.ok(d.nota.startsWith(CON));
});

// ── Lo que se manda a la IA y su prompt ──
test('C-AYUDA, IA: entrenaAcompañado va en el perfil y el prompt explica qué cambia y que la app lo corrige', () => {
  assert.equal(ctx.perfilParaIA(fuerte()).entrenaAcompañado, false);
  assert.equal(ctx.perfilParaIA(fuerte({ acompañado: true })).entrenaAcompañado, true);
  assert.match(SISTEMA, /"entrenaAcompañado"/);
  assert.match(SISTEMA, /C-AYUDA-1 a C-AYUDA-6/);
  [...Object.keys(ay.BARRA_CON_AYUDANTE), ...Object.values(ay.BARRA_CON_AYUDANTE).flatMap(b => b.alternativas), SIN, SIN_FRANCES, CON].forEach(t => assert.ok(SISTEMA.includes(t), t));
  assert.match(SISTEMA, /piscina/);
  assert.match(SISTEMA, /la app lo corrige/);
  // Todos los ids que cita el prompt existen.
  Object.values(ay.BARRA_CON_AYUDANTE).flatMap(b => b.alternativas).forEach(id => assert.ok(EJERCICIOS.some(e => e.id === id), id));
});

test('C-AYUDA: la clave del perfil sigue siendo `acompañado` (forma de pipos4) y lugaresPosibles no toca nada sin epilepsia', () => {
  const S = fuerte({ acompañado: true });
  assert.equal(est.estado().perfil.acompañado, true);
  assert.ok(!('entrenaConAlguien' in S.perfil));
  assert.deepEqual(ay.lugaresPosibles(nuevoS({ lugares: ['gym', 'piscina'] }), ['gym', 'piscina']), ['gym', 'piscina']);
  assert.deepEqual(ay.lugaresPosibles(nuevoS({ lugares: ['piscina'], salud: { epilepsia: true } }), ['piscina']), ['gym']);
  assert.deepEqual(ay.lugaresPosibles(nuevoS({ lugares: ['casa', 'piscina'], salud: { epilepsia: true } }), ['casa', 'piscina']), ['casa']);
  assert.equal(ay.esPesada(6), true); assert.equal(ay.esPesada(7), false); assert.equal(ay.esPesada(0), false);
});

// ── Revisión del PR #62 ──
const nombres = s => s.ejercicios.map(x => ex(x.id).n.toLowerCase());
test('revisión #62, 1: el cambio por la alternativa va antes del calentamiento y del tiempo; validar dos veces no cambia nada', () => {
  for (const minutos of [30, 60, 90]) {
    const S = fuerte();
    const ia = { ejercicios: [E('remo-barra', { reps: '6-8' }), E('press-banca-barra'), E('sentadilla-barra')], calentamiento: [], vuelta: [] };
    const v = validar(S, ia, { minutos });
    assert.ok(v.valida, `${minutos}: ${ent.problemasSesion(S, v.sesion, { lugar: 'gym', minutos }).join()}`);
    const presentes = nombres(v.sesion);
    // Ni la aproximación ni la superserie nombran un ejercicio que ya no está.
    const textos = [...v.sesion.calentamiento.map(t => `${t.nombre} ${t.detalle}`), ...v.sesion.ejercicios.map(x => x.nota || '')].join(' ').toLowerCase();
    assert.ok(!/press de banca con barra|sentadilla con barra/.test(textos.replace(/hoy en lugar de (press de banca|sentadilla) con barra/g, '')), `${minutos}: ${textos}`);
    v.sesion.ejercicios.forEach(x => { const m = /En superserie con ([^:]+):/.exec(x.nota || ''); if (m) assert.ok(presentes.includes(m[1]), m[1]); });
    // La segunda vez, como la valida la app (de la IA no se fía el texto del último recurso, IA-2).
    const v2 = validar(S, v.sesion, { minutos, origen: 'plan' });
    assert.deepEqual(v2.sesion.ejercicios, v.sesion.ejercicios, `${minutos} min`);
    assert.deepEqual(v2.sesion.calentamiento, v.sesion.calentamiento, `${minutos} min`);
    assert.ok(!v2.cambios.some(c => /cambio|ayud/.test(c)), v2.cambios.join(' | '));
  }
});

test('revisión #62, 2: una de «Mis sesiones» de piscina con epilepsia y sin acompañante no se hace; se prepara otra en el gimnasio y se dice', async () => {
  const S = nuevoS({ objetivos: ['natacion'], nivel: 2, lugares: ['gym', 'piscina'], nadar25: true, salud: { epilepsia: true } });
  const mia = { id: 'm1', nombre: 'Agua', lugar: 'piscina', minutos: 45, creada: '2026-11-01T10:00:00.000Z', ejercicios: [{ id: 'crol', rol: 'principal', series: 6, reps: '25 m', descanso: 30 }, { id: 'aquajogging', rol: 'cardio', series: 1, reps: '15 min', descanso: 0 }] };
  est.cambiar(X => { X.misSesiones = [mia]; }, 'perfil');
  assert.equal(ay.miaVetada(est.estado(), mia), true);
  assert.equal(ay.motivoMiaVetada(mia), '«Agua» es en la piscina: con epilepsia, solo si entrenas con alguien.');
  const { sesion } = await ent.crearSesionHoy({ lugar: 'piscina', minutos: 45, energia: 3, dolorHoy: {}, peticion: '', mia: 'm1' });
  assert.equal(sesion.lugar, 'gym');
  assert.ok(!sesion.origen || sesion.origen.tipo !== 'mia');
  assert.ok(principales(sesion).length >= 3, 'no se queda casi vacía');
  assert.ok(sesion.explicacion.some(t => /Hoy no haces «Agua»: es en la piscina, y con epilepsia la piscina solo si entrenas con alguien\. Te preparo una sesión en el gimnasio\./.test(t)), sesion.explicacion.join(' | '));
  assert.equal(sesion.explicacion.filter(t => /piscina/.test(t) && /check-in/.test(t)).length, 1, 'el motivo, una vez');
  // Acompañado, sí se hace.
  nuevoS({ objetivos: ['natacion'], nivel: 2, lugares: ['gym', 'piscina'], nadar25: true, salud: { epilepsia: true }, acompañado: true });
  est.cambiar(X => { X.misSesiones = [mia]; }, 'perfil');
  const r2 = await ent.crearSesionHoy({ lugar: 'piscina', minutos: 45, energia: 3, dolorHoy: {}, peticion: '', mia: 'm1' });
  assert.equal(r2.sesion.lugar, 'piscina');
  assert.deepEqual(r2.sesion.origen, { tipo: 'mia', id: 'm1' });
  assert.ok(S);
});

test('revisión #62, 3: las reglas solo quitan la barra libre pesada si una de sus alternativas vale ese día; si no, se queda con la nota', () => {
  const S = fuerte({ gustos: { 'press-banca-barra': 'gusta', 'press-banca-mancuernas': 'rechazo', 'press-pecho-maquina': 'rechazo' } });
  const d = ent.montarDia(S, { lugar: 'gym', minutos: 90, tipo: 'torso' });
  const b = de(d, 'press-banca-barra');
  assert.ok(b, d.ejercicios.map(x => x.id).join());
  assert.ok(b.nota.startsWith(SIN), b.nota);
  assert.deepEqual(ent.problemasSesion(S, d, { lugar: 'gym', minutos: 90 }), []);
});

test('revisión #62, 4: con otra nota de más margen (precaución, recuperación, descarga), sin el «deja 2»; los textos del lugar llevan artículo', async () => {
  const S = fuerte({ lesiones: [{ id: 'l1', zona: 'muñeca', dolor: 2, activa: true, desde: '2026-01-10', tipo: 'recurrente' }] });
  const v = validar(S, { ejercicios: [E('press-banca-barra', { reps: '8-10' }), E('jalon-pecho', { reps: '8-12' }), E('prensa-piernas', { reps: '8-12' })] }, { dolorHoy: { 'muñeca': 2 } });
  const b = de(v.sesion, 'press-banca-barra');
  assert.ok(b, v.sesion.ejercicios.map(x => x.id).join());
  assert.match(b.nota, /3 repeticiones de margen/);
  assert.ok(b.nota.startsWith('Sin ayudante: usa los topes de seguridad del rack.'), b.nota);
  assert.doesNotMatch(b.nota, /deja 2/);
  assert.ok(v.valida);
  assert.equal(ay.notaAyudante(fuerte(), 'press-frances', 'Semana de descarga: deja 4 repeticiones de margen.'), 'Sin ayudante: si una no sale, baja la barra hacia el pecho, nunca hacia la cara.');
  assert.equal(ay.notaAyudante(fuerte(), 'press-frances', 'Básico.'), SIN_FRANCES);
  // Cambio de lugar con artículo y una sola vez.
  nuevoS({ objetivos: ['salud'], nivel: 2, lugares: ['gym', 'piscina'], nadar25: true, salud: { epilepsia: true } });
  const plan = { semana: '2026-W47', creado: new Date().toISOString(), fuente: 'reglas', dias: [{ diaSemana: 3, nombre: 'Piscina', foco: '', lugar: 'piscina', minutos: 45, tipo: 'piscina', explicacion: ['x'], calentamiento: [], ejercicios: [E('crol', { reps: '25 m' })], vuelta: [] }], hechos: {} };
  const { datos } = ent.ajustarAlCheckin(est.estado(), plan.dias[0], { lugar: 'piscina', minutos: 45, energia: 3, dolorHoy: {}, peticion: '' });
  const sobreLugar = datos.explicacion.filter(t => /piscina/.test(t) && /^Por tu check-in/.test(t));
  assert.deepEqual(sobreLugar, ['Por tu check-in: Hoy en el gimnasio y no en la piscina: con epilepsia, la piscina solo si entrenas con alguien (Perfil › Mi entreno).']);
});
