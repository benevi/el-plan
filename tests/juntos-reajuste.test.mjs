// Entrenar juntos · el reajuste del plan ya hecho (ajustarPlanJuntos), lo que se publica (miDisponibilidad), cuándo
// un día común cuenta como acompañado (C-JUNTOS-8) y las marcas huérfanas. Sin servidor: la semana común se da a mano.
// docs/criterio.md § 24, C-JUNTOS-4, C-JUNTOS-6, C-JUNTOS-8; C-REP-1, C-REP-2, C-VOL-2.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { fijarFecha, modulo } from './ayuda/comun.mjs';
import { nuevoS, ent, est, AlmacenMemoria, hecha } from './ayuda/node.mjs';

fijarFecha('2026-12-07T09:00'); // lunes
const JM = await import(modulo('js/areas/entrenador/juntos.js'));
const P = await import(modulo('js/areas/entrenador/plan.js'));
const J = await import(modulo('js/reglas/juntos.js'));
const SEM = '2026-W50';
const comun = (pares, extra = {}) => ({ semana: SEM, dias: pares.map(([d, l]) => ({ diaSemana: d, lugar: l })), avisos: [], supuesta: false, ...extra });
const emparejar = (extra = {}) => { globalThis.localStorage.setItem('pipos4-juntos', JSON.stringify({ v: 1, codigo: 'ABCD2345EFGH', k: 'a'.repeat(43), id: 'b'.repeat(32), ...extra })); };
beforeEach(() => { globalThis.localStorage = new AlmacenMemoria(); });
const montar = async (perfil, dias, lugares, fijos) => {
  nuevoS(perfil);
  await ent.crearPlanSemana({ dias, minutos: 60, lugares, ...(fijos ? { fijos } : {}) }, { conIA: false });
  return est.estado().plan;
};
const GRANDES = ['pecho', 'espalda', 'cuadriceps', 'gluteo', 'isquios', 'hombro'];
const fuerza = d => d.lugar !== 'piscina' && d.ejercicios.some(x => x.rol === 'principal');
function comprobar(S, p, que) {
  assert.deepEqual(P.choquesSeguidos(p.dias), [], `C-REP-1 ${que}`);
  const obj = P.volumenObjetivo(S), vol = P.volumenSemana(p.dias);
  for (const m of GRANDES) if (obj.musculos[m]) assert.ok((vol[m] || 0) <= obj.musculos[m].techo + 1e-9, `C-VOL-2 ${que}: ${m} ${vol[m]} > ${obj.musculos[m].techo}`);
  if (+S.perfil.nivel === 1) assert.ok(p.dias.filter(fuerza).length <= 4, `C-REP-2 ${que}`);
  for (const d of p.dias) assert.ok(d.calentamiento.length && d.vuelta.length && d.ejercicios.some(x => x.rol === 'cardio'), `sesión completa ${que} ${d.diaSemana}`);
}

test('A1: el escenario de la revisión: él monta CC-A, piscina y CC-B; ella solo gimnasio: rehace lo que queda sin choques', async () => {
  const p0 = await montar({ objetivos: ['musculo', 'salud'], nivel: 2, lugares: ['gym', 'piscina'] }, [1, 2, 3], ['gym', 'piscina']);
  assert.deepEqual(p0.dias.map(d => d.lugar), ['gym', 'piscina', 'gym']);
  const t = JM.ajustarPlanJuntos(comun([[1, 'gym'], [2, 'gym'], [3, 'gym']]));
  const p = est.estado().plan;
  assert.match(t, /^Con tu pareja: el martes en gimnasio\. Rehago lo que queda de semana/);
  assert.deepEqual(p.dias.map(d => [d.diaSemana, d.lugar, !!d.juntos]), [[1, 'gym', true], [2, 'gym', true], [3, 'gym', true]]);
  comprobar(est.estado(), p, 'escenario');
  assert.equal(JM.ajustarPlanJuntos(comun([[1, 'gym'], [2, 'gym'], [3, 'gym']])), '', 'una segunda vez no cambia nada');
});

test('A1: barrido: tras el reajuste se cumplen C-REP-1, C-VOL-2 y C-REP-2', async () => {
  const perfiles = [];
  for (const nivel of [1, 2, 3]) for (const objetivos of [['musculo'], ['musculo', 'salud'], ['fuerza'], ['perder', 'salud'], ['resistencia']]) perfiles.push({ nivel, objetivos });
  const semanas = [[1, 2, 3], [1, 3, 5], [1, 2, 3, 4], [1, 2, 4, 5, 6], [1, 2, 3, 4, 5, 6], [2, 3]];
  let n = 0;
  for (const pf of perfiles) for (const dias of semanas) for (const lugares of [['gym', 'piscina'], ['gym']]) {
    await montar({ ...pf, lugares }, dias, lugares);
    // La pareja: todos sus días comunes al gimnasio, o alternando gimnasio y piscina.
    for (const patron of [d => 'gym', (d, i) => (i % 2 && lugares.includes('piscina') ? 'piscina' : 'gym')]) {
      JM.ajustarPlanJuntos(comun(dias.map((d, i) => [d, patron(d, i)])));
      comprobar(est.estado(), est.estado().plan, `${pf.nivel} ${pf.objetivos} ${dias} ${lugares}`);
      n++;
    }
  }
  assert.ok(n >= 300);
});

test('M1: con la sesión de hoy preparada, hoy no se rehace ni se marca si no está en el lugar común; y se publica como fija', async () => {
  await montar({ objetivos: ['musculo'], nivel: 1, lugares: ['gym', 'piscina'] }, [1, 3, 5], ['gym', 'piscina']);
  const lunes = est.estado().plan.dias[0];
  assert.equal(lunes.lugar, 'gym');
  est.cambiar(S => { S.sesiones.h = { id: 'h', fecha: '2026-12-07', estado: 'pendiente', lugar: 'gym', ejercicios: [], calentamiento: [], vuelta: [], creada: new Date().toISOString() }; });
  JM.ajustarPlanJuntos(comun([[1, 'piscina'], [3, 'gym']]));
  const p = est.estado().plan;
  assert.deepEqual([p.dias[0].lugar, !!p.dias[0].juntos], ['gym', false]);
  assert.equal(JM.miDisponibilidad(est.estado(), {}, SEM).fijos[1], 'gym');
  assert.deepEqual(JM.miDisponibilidad(est.estado(), {}, SEM).lugares[1], ['gym']);
});

test('C-JUNTOS-6: lo hecho y los días pasados no se rehacen; los pasados pierden la marca; «Hoy no puedo» no se publica', async () => {
  // El plan, montado el lunes con lunes y martes comunes; ahora es miércoles, el lunes está hecho y el martes, saltado.
  await montar({ objetivos: ['musculo'], nivel: 1, lugares: ['gym', 'casa'], materialCasa: ['mancuernas'] }, [1, 2, 3, 5], ['gym', 'casa'], { 1: 'gym', 2: 'gym' });
  fijarFecha('2026-12-09T09:00'); // miércoles
  const S = est.estado();
  hecha(S, 2, [{ id: 'press-pecho-maquina', sets: [[30, 10]] }], { cuando: new Date('2026-12-07T18:00') });
  est.cambiar(() => {});
  const antes = est.estado().plan.dias.find(d => d.diaSemana === 1);
  JM.ajustarPlanJuntos(comun([[1, 'casa'], [2, 'casa'], [3, 'casa'], [5, 'casa']]));
  const p = est.estado().plan, de = n => p.dias.find(d => d.diaSemana === n);
  assert.deepEqual(de(1), antes, 'lo hecho, intacto (con su marca)');
  assert.equal(!!de(2).juntos, false, 'el martes pasado pierde la marca');
  assert.equal(de(2).lugar, 'gym', 'y no se rehace');
  assert.deepEqual([de(3).lugar, !!de(3).juntos, de(5).lugar, !!de(5).juntos], ['casa', true, 'casa', true]);
  // «Hoy no puedo» el miércoles sin otro día: no se publica como disponible.
  est.cambiar(S2 => { S2.plan.noPuedo = [3]; });
  assert.ok(!JM.miDisponibilidad(est.estado(), {}, SEM).dias.includes(3));
  fijarFecha('2026-12-07T09:00');
});

test('reorganizar: un día común que cambia de día pierde la marca; el que se queda en su día la conserva', async () => {
  fijarFecha('2026-12-08T09:00'); // martes
  await montar({ objetivos: ['musculo'], nivel: 1, lugares: ['gym'] }, [2, 4, 6], ['gym'], { 2: 'gym', 4: 'gym', 6: 'gym' });
  assert.ok(est.estado().plan.dias.every(d => d.juntos));
  ent.reorganizar([2, 5, 6]);
  const p = est.estado().plan;
  assert.deepEqual(p.dias.map(d => [d.diaSemana, !!d.juntos]), [[2, true], [5, false], [6, true]]);
  fijarFecha('2026-12-07T09:00');
});

test('C-AYUDA-6 en lo que se publica: con epilepsia, la piscina no sale en sus lugares (sin decir por qué)', () => {
  const S = nuevoS({ objetivos: ['salud'], lugares: ['gym', 'piscina'], salud: { epilepsia: true } });
  const d = JM.miDisponibilidad(S, {}, SEM);
  assert.ok(Object.values(d.lugares).every(l => !l.includes('piscina')));
  assert.equal(d.piscina, 0);
  assert.ok(!JSON.stringify(d).includes('epilepsia'));
  S.perfil.acompañado = true;
  assert.ok(Object.values(JM.miDisponibilidad(S, {}, SEM).lugares).some(l => l.includes('piscina')));
});

// ── C-JUNTOS-8 · ¿cuenta como acompañado? ──
async function diaConBarra() {
  await montar({ objetivos: ['musculo'], nivel: 2, lugares: ['gym'], gustos: { 'press-banca-barra': 'gusta' } }, [1, 3, 5], ['gym'], { 1: 'gym' });
  const d = est.estado().plan.dias[0];
  assert.ok(d.juntos && d.ejercicios.some(x => x.id === 'press-banca-barra' && /^Pide a tu compañero/.test(x.nota)), 'el plan pone la barra con dosis acompañada el día común (conPareja en plan.js)');
  return d;
}
const barraAcompañada = r => r.datos.ejercicios.some(x => x.id === 'press-banca-barra' && /^Pide a tu compañero/.test(x.nota));
const ci = (extra = {}) => ({ diaPlan: 1, lugar: 'gym', minutos: 60, energia: 3, dolorHoy: {}, peticion: '', ...extra });

test('C-JUNTOS-8: emparejados, en su lugar y con «Hoy voy con mi pareja»: la barra acompañada; si no, sin ayudante', async () => {
  const d = await diaConBarra();
  assert.equal(barraAcompañada(ent.previaCheckin(ci())), false, 'sin emparejar (marca huérfana) no cuenta');
  emparejar();
  assert.equal(JM.preguntarPareja(d, ci()), true);
  assert.equal(barraAcompañada(ent.previaCheckin(ci())), true);
  assert.equal(barraAcompañada(ent.previaCheckin(ci({ conPareja: false }))), false, '«Hoy voy con mi pareja» desmarcado');
  assert.equal(JM.conParejaHoy(d, ci({ lugar: 'casa' })), false, 'en otro lugar no');
  assert.equal(barraAcompañada(ent.previaCheckin(ci({ lugar: 'casa' }))), false);
  emparejar({ error: 'no hay conexión' });
  assert.equal(barraAcompañada(ent.previaCheckin(ci())), false, 'con un fallo de sincronización pendiente no');
  assert.equal(JM.preguntarPareja(d, ci()), false);
});

test('C-JUNTOS-8: la sesión de hoy (crearSesionHoy) sigue la misma regla', async () => {
  await diaConBarra();
  emparejar();
  const con = await ent.crearSesionHoy(ci());
  assert.ok(con.sesion.ejercicios.some(x => x.id === 'press-banca-barra' && /^Pide a tu compañero/.test(x.nota)));
  est.cambiar(S => { delete S.sesiones[con.sesion.id]; });
  const sin = await ent.crearSesionHoy(ci({ conPareja: false }));
  assert.ok(!sin.sesion.ejercicios.some(x => /^Pide a tu compañero/.test(x.nota || '')));
});

test('M2: al arrancar sin emparejamiento, fuera las marcas huérfanas', async () => {
  await diaConBarra();
  assert.equal(JM.limpiarHuerfanas(), true);
  assert.ok(!est.estado().plan.dias.some(d => d.juntos));
  assert.equal(JM.limpiarHuerfanas(), false);
});

test('C-JUNTOS-6: un día ya entrenado en un sitio al que el otro no puede ir deja de ser común', () => {
  const a = { v: 1, semana: SEM, dias: [1, 3], lugares: { 1: ['piscina'], 3: ['gym', 'piscina'] }, piscina: 1, fijos: { 1: 'piscina' } };
  const b = { v: 1, semana: SEM, dias: [1, 3], lugares: { 1: ['gym'], 3: ['gym'] }, piscina: 0, fijos: {} };
  const c = J.semanaComun(a, b, SEM);
  assert.deepEqual(c.avisos, [{ diaSemana: 1, motivo: 'hecho' }]);
  assert.deepEqual(J.fijosDe(c), { 3: 'gym' });
  // Los dos entrenaron ese día en sitios distintos, aunque uno pudiera ir al del otro: deja de ser común.
  const a2 = { ...a, fijos: { 1: 'gym' }, lugares: { 1: ['gym'], 3: ['gym'] } };
  const b2 = { ...b, fijos: { 1: 'piscina' }, lugares: { 1: ['gym', 'piscina'], 3: ['gym'] } };
  assert.deepEqual(J.semanaComun(a2, b2, SEM).avisos, [{ diaSemana: 1, motivo: 'hecho' }]);
  // Claves de días raras fuera.
  assert.deepEqual(J.normalizarDisponibilidad({ ...a, fijos: { '1.0': 'gym', '01': 'gym', 3: 'gym' } }).fijos, { 3: 'gym' });
});

test('BAJA 1: a la IA, «entrenaAcompañado» de un día común no pasa por encima de la epilepsia ni de los anticoagulantes', async () => {
  const { ctx } = await import('./ayuda/node.mjs');
  const AY = await import(modulo('js/reglas/ayudante.js'));
  assert.equal(ctx.perfilParaIA(AY.conPareja(nuevoS({ objetivos: ['musculo'] }))).entrenaAcompañado, true);
  assert.equal(ctx.perfilParaIA(AY.conPareja(nuevoS({ objetivos: ['musculo'], salud: { epilepsia: true } }))).entrenaAcompañado, false);
  assert.equal(ctx.perfilParaIA(AY.conPareja(nuevoS({ objetivos: ['musculo'], salud: { medicacion: ['anticoagulantes'] } }))).entrenaAcompañado, false);
  assert.equal(ctx.perfilParaIA(AY.conPareja(nuevoS({ objetivos: ['musculo'], acompañado: true, salud: { epilepsia: true } }))).entrenaAcompañado, true);
});

// ── A1 (2.ª revisión) · Reajuste a mitad de semana: lo hecho y la sesión de hoy cuentan (C-REP-1, C-VOL-2) ──
const fechaDe = n => `2026-12-${String(6 + n).padStart(2, '0')}`;
// Marca el día n del plan como hecho con sus mismos ejercicios (enlazado en `hechos`), o la deja abierta hoy.
function hacer(n, { abierta = false } = {}) {
  est.cambiar(S => {
    const d = S.plan.dias.find(x => x.diaSemana === n);
    const id = `${abierta ? 'abierta' : 'hecha'}${n}`;
    const cuando = new Date(`${fechaDe(n)}T08:00`).toISOString();
    S.sesiones[id] = {
      id, fecha: fechaDe(n), creada: cuando, fuente: 'plan', nombre: d.nombre, lugar: d.lugar, estado: abierta ? 'pendiente' : 'hecha', ...(abierta ? {} : { terminada: cuando }),
      calentamiento: [], vuelta: [], ejercicios: d.ejercicios.map(x => ({ ...x, sets: Array.from({ length: x.series }, () => ({ kg: null, valor: '10', hecha: !abierta })) })),
    };
    if (!abierta) S.plan.hechos = { ...(S.plan.hechos || {}), [n]: id };
  });
}

test('A1 (2.ª revisión): con el lunes hecho (cuerpo completo A), el martes reajustado no repite A ni choca', async () => {
  await montar({ objetivos: ['musculo', 'salud'], nivel: 2, lugares: ['gym', 'piscina'] }, [1, 2, 3], ['gym', 'piscina']);
  const lunes = est.estado().plan.dias[0];
  assert.equal(lunes.tipo, 'fullA');
  hacer(1);
  fijarFecha('2026-12-08T09:00'); // martes
  try {
    const t = JM.ajustarPlanJuntos(comun([[2, 'gym'], [3, 'gym']]));
    assert.match(t, /el martes en gimnasio/);
    const p = est.estado().plan, de = n => p.dias.find(d => d.diaSemana === n);
    assert.deepEqual(de(1), lunes, 'lo hecho, intacto');
    assert.equal(de(2).lugar, 'gym');
    assert.notEqual(de(2).tipo, 'fullA', 'el reparto sigue desde lo hecho: tras A no vuelve A');
    assert.deepEqual(P.choquesSeguidos(p.dias), [], 'C-REP-1 con el lunes hecho');
    comprobar(est.estado(), p, 'lunes hecho');
  } finally { fijarFecha('2026-12-07T09:00'); }
});

test('A1 (2.ª revisión): planReglas con previos no repite el músculo de un día hecho (torso el lunes, martes sin pecho cargado)', () => {
  const S = nuevoS({ objetivos: ['musculo'], nivel: 3, lugares: ['gym'] });
  const semana = P.planReglas(S, { dias: [1, 2, 4, 5], minutos: 60, lugares: ['gym'] });
  const torso = semana.dias[0];
  assert.equal(torso.tipo, 'torso');
  // Sin previos, el martes rehecho sale como una semana nueva (torso) y choca; con previos, no.
  const solo = P.planReglas(S, { dias: [2, 4, 5], minutos: 60, lugares: ['gym'] });
  assert.ok(P.choquesSeguidos([torso, ...solo.dias]).length > 0, 'el fallo de antes: rehecho sin contar lo hecho');
  const bien = P.planReglas(S, { dias: [2, 4, 5], minutos: 60, lugares: ['gym'] }, { previos: [torso] });
  assert.deepEqual(bien.dias.map(d => d.diaSemana), [2, 4, 5]);
  assert.deepEqual(P.choquesSeguidos([torso, ...bien.dias]), []);
  assert.equal(bien.dias[0].tipo, 'pierna');
  const obj = P.volumenObjetivo(S), vol = P.volumenSemana([torso, ...bien.dias]);
  for (const m of GRANDES) assert.ok((vol[m] || 0) <= obj.musculos[m].techo + 1e-9, `C-VOL-2 con lo hecho: ${m}`);
  assert.equal(JSON.stringify(torso), JSON.stringify(semana.dias[0]), 'el día previo no se toca');
});

test('A1 (2.ª revisión): barrido a mitad de semana (1-2 días hechos y hoy abierto): 0 choques, techo y reparto', async () => {
  const perfiles = [];
  for (const nivel of [1, 2, 3]) for (const objetivos of [['musculo'], ['musculo', 'salud'], ['fuerza'], ['perder', 'salud']]) perfiles.push({ nivel, objetivos });
  const semanas = [[1, 2, 3], [1, 2, 3, 4], [1, 2, 4, 5], [1, 2, 3, 4, 5], [1, 2, 3, 4, 5, 6], [1, 3, 5, 6]];
  let n = 0, rehechos = 0;
  try {
    for (const pf of perfiles) for (const dias of semanas) for (const lugares of [['gym', 'piscina'], ['gym']]) for (const nHechos of [1, 2]) for (const abierta of [false, true]) {
      fijarFecha('2026-12-07T09:00');
      await montar({ ...pf, lugares }, dias, lugares);
      dias.slice(0, nHechos).forEach(d => hacer(d));
      const hoy = dias[nHechos];
      fijarFecha(`${fechaDe(hoy)}T09:00`);
      if (abierta) hacer(hoy, { abierta: true });
      const antes = JSON.stringify(est.estado().plan.dias);
      // La pareja: todo lo que queda en el gimnasio (obliga a mover la piscina) o alternando.
      const quedan = dias.slice(nHechos);
      for (const patron of [() => 'gym', (d, i) => (i % 2 && lugares.includes('piscina') ? 'piscina' : 'gym')]) {
        JM.ajustarPlanJuntos(comun(quedan.map((d, i) => [d, patron(d, i)])));
        comprobar(est.estado(), est.estado().plan, `${pf.nivel} ${pf.objetivos} ${dias} ${lugares} hechos ${nHechos}${abierta ? ' + hoy abierto' : ''}`);
        n++;
      }
      if (JSON.stringify(est.estado().plan.dias.map(d => d.ejercicios)) !== JSON.stringify(JSON.parse(antes).map(d => d.ejercicios))) rehechos++;
      // Rehacer la semana a mano a mitad de semana (crearPlanSemana sin IA): lo mismo.
      await ent.crearPlanSemana({ dias, minutos: 60, lugares }, { conIA: false });
      comprobar(est.estado(), est.estado().plan, `a mano ${pf.nivel} ${pf.objetivos} ${dias} ${lugares} hechos ${nHechos}`);
      n++;
    }
  } finally { fijarFecha('2026-12-07T09:00'); }
  assert.ok(n >= 500, `${n} casos`);
  assert.ok(rehechos >= 50, `el barrido rehace días de verdad (${rehechos})`);
});

test('BAJA 1: «Hoy voy con mi pareja» se pregunta en todo día común con fuerza, aunque el plan no traiga barra libre', async () => {
  await montar({ objetivos: ['musculo'], nivel: 1, lugares: ['gym'] }, [1, 3, 5], ['gym'], { 1: 'gym' });
  emparejar();
  const d = est.estado().plan.dias[0];
  assert.ok(d.juntos && !d.ejercicios.some(x => /barra/.test(x.id) && x.rol === 'principal' && /^Pide a tu compañero/.test(x.nota || '')));
  assert.equal(JM.preguntarPareja(d, ci()), true, 'la sesión de hoy puede poner la barra con la dosis acompañada');
  assert.equal(JM.preguntarPareja({ ...d, ejercicios: d.ejercicios.filter(x => x.rol !== 'principal') }, ci()), false, 'sin fuerza no cambia nada');
  assert.equal(JM.preguntarPareja({ ...d, lugar: 'piscina' }, ci({ lugar: 'piscina' })), false, 'en la piscina tampoco');
  assert.equal(JM.preguntarPareja({ ...d, juntos: false }, ci()), false);
});

test('BAJA 3: si la app rehace días de una semana de la IA, deja de decir «entrenador IA» y los textos hablan de los días de ahora', async () => {
  await montar({ objetivos: ['musculo', 'salud'], nivel: 2, lugares: ['gym', 'piscina'] }, [1, 2, 3], ['gym', 'piscina']);
  est.cambiar(S => { S.plan.fuente = 'ia'; S.plan.resumen = 'Lunes, martes en la piscina y miércoles.'; S.plan.criterios = 'De la IA.'; });
  const t = JM.ajustarPlanJuntos(comun([[1, 'gym'], [2, 'gym'], [3, 'gym']]));
  const p = est.estado().plan;
  assert.equal(p.fuente, 'reglas');
  assert.ok(p.resumen.startsWith('3 días: ') && p.resumen.includes(t), p.resumen);
  assert.ok(!/piscina/.test(p.resumen) && p.criterios !== 'De la IA.');
  // Solo marcas (sin rehacer días): la semana sigue siendo de la IA.
  est.cambiar(S => { S.plan.fuente = 'ia'; });
  JM.ajustarPlanJuntos(null);
  assert.equal(est.estado().plan.fuente, 'ia');
});

// ── Detalles (3.ª revisión) · Rehacer la semana a mano con la sesión de hoy abierta ──
// La semana de verdad: los días del plan, con hoy cambiado por la sesión abierta (lo que se va a entrenar).
function semanaReal(S) {
  const ab = JM.sesionHoyAbierta(S);
  const hoy = new Date().getDay() || 7;
  return { ...S.plan, dias: S.plan.dias.map(d => (ab && d.diaSemana === hoy ? { ...d, ejercicios: ab.ejercicios } : d)) };
}

test('detalles 1: rehacer la semana a mano con la sesión de hoy abierta no rehace hoy y la cuenta (lunes, salud nivel 1, días 1-4)', async () => {
  try {
    await montar({ objetivos: ['salud'], nivel: 1, lugares: ['gym'] }, [1, 2, 3, 4], ['gym']);
    const lunes = est.estado().plan.dias[0];
    hacer(1, { abierta: true });
    await ent.crearPlanSemana({ dias: [1, 2, 3, 4], minutos: 60, lugares: ['gym'] }, { conIA: false });
    const p = est.estado().plan;
    assert.deepEqual(p.dias[0], lunes, 'hoy, con su sesión preparada, no se rehace');
    comprobar(est.estado(), semanaReal(est.estado()), 'lunes abierto');
  } finally { fijarFecha('2026-12-07T09:00'); }
});

test('detalles 1: barrido rehaciendo a mano con hoy abierto (0 a 2 días hechos, otros días y lugares): 0 choques y 0 excesos', async () => {
  const perfiles = [];
  for (const nivel of [1, 2, 3]) for (const objetivos of [['salud'], ['musculo'], ['musculo', 'salud'], ['fuerza'], ['perder', 'salud'], ['resistencia']]) perfiles.push({ nivel, objetivos });
  const semanas = [[1, 2, 3], [1, 2, 3, 4], [1, 2, 4, 5], [1, 2, 3, 4, 5], [1, 2, 3, 4, 5, 6], [1, 3, 4, 5]];
  let n = 0;
  try {
    for (const pf of perfiles) for (const dias of semanas) for (const lugares of [['gym', 'piscina'], ['gym']]) for (const nHechos of [0, 1, 2]) {
      const hoy = dias[nHechos];
      // Lo que pide al rehacer: lo mismo, un día más al final, o solo el gimnasio.
      for (const pide of [{ dias, lugares }, { dias: [...new Set([...dias, 6])].sort(), lugares }, { dias, lugares: ['gym'] }]) {
        fijarFecha('2026-12-07T09:00');
        await montar({ ...pf, lugares }, dias, lugares);
        dias.slice(0, nHechos).forEach(d => hacer(d));
        fijarFecha(`${fechaDe(hoy)}T09:00`);
        hacer(hoy, { abierta: true });
        const deHoy = est.estado().plan.dias.find(d => d.diaSemana === hoy);
        await ent.crearPlanSemana({ ...pide, minutos: 60 }, { conIA: false });
        const S = est.estado();
        assert.deepEqual(S.plan.dias.find(d => d.diaSemana === hoy), deHoy, 'hoy no se rehace');
        comprobar(S, semanaReal(S), `${pf.nivel} ${pf.objetivos} ${dias} ${lugares} hechos ${nHechos} pide ${pide.dias} ${pide.lugares}`);
        n++;
      }
    }
  } finally { fijarFecha('2026-12-07T09:00'); }
  assert.ok(n >= 600, `${n} casos`);
});
