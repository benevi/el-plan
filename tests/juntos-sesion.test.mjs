// La sesión juntos (C-JUNTOS-11, [propuesta, pendiente de revisión de Víctor]): los días comunes, los dos hacen la
// misma sesión a la vez. Función pura del esqueleto (simetría, determinismo, intersección y variantes por hueco) y
// dos «móviles» de punta a punta contra la función real api/juntos.js con un Blob simulado, como
// juntos-sincronizar.test.mjs: uno sano y otro con la rodilla a 5. También una versión anterior en un móvil, el dolor
// que sube hoy, la IA que se salta el esqueleto, techos y tiempo, el check-in sin «Hoy voy con mi pareja» y la
// pantalla. C-JUNTOS-2, C-JUNTOS-3, C-JUNTOS-8, C-JUNTOS-11, C-DOLOR-1, C-TIEMPO-1, C-VOL-1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fijarFecha, modulo } from './ayuda/comun.mjs';
import { est, ent, ponerRed, AlmacenMemoria, cat } from './ayuda/node.mjs';
import { Respuesta, Peticion } from './api/_simulado.mjs';
import { BlobSimulado } from './api/_blob-simulado.mjs';

fijarFecha('2026-12-07T09:00'); // lunes
const handler = (await import(modulo('api/juntos.js'))).default;
const { ponerAlmacen, reiniciar } = await import(modulo('api/juntos.js'));
const JM = await import(modulo('js/areas/entrenador/juntos.js'));
const ES = await import(modulo('js/areas/entrenador/esqueleto.js'));
const DIA = await import(modulo('js/areas/entrenador/dia.js'));
const VOL = await import(modulo('js/areas/entrenador/volumen.js'));
const { topeMinutos } = await import(modulo('js/areas/entrenador/validar.js'));
const { LINEA_JUNTOS } = DIA;

process.env.APP_CODE = 'secreto';
const blob = new BlobSimulado(); ponerAlmacen(blob); reiniciar();
let respuestaIA = null; const peticionesIA = [];
ponerRed(true, async (url, init) => {
  if (/\/api\/entrenador$/.test(String(url))) {
    peticionesIA.push(JSON.parse(init.body));
    return { ok: true, status: 200, json: async () => respuestaIA };
  }
  const h = Object.fromEntries(Object.entries(init.headers || {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
  const bytes = Buffer.from(init.body || '');
  h['content-length'] = String(bytes.length);
  const res = new Respuesta();
  await handler(new Peticion(init.method, h, bytes), res);
  return new Response(JSON.stringify(res.cuerpo ?? null), { status: res.codigo, headers: { 'content-type': 'application/json' } });
});

// ── La función pura (C-JUNTOS-3, C-JUNTOS-11) ──
const QA = 'a'.repeat(32), QB = 'b'.repeat(32);
const COMUN = { semana: '2026-W50', dias: [{ diaSemana: 1, lugar: 'gym' }, { diaSemana: 3, lugar: 'gym' }] };
const anexoIds = (o = {}) => ({ v: 1, semana: '2026-W50', m: 60, d: { 1: 'fullA', 3: 'fullB' }, l: { gym: { c: ['bici-estatica', 'eliptica'], cuadriceps: ['sentadilla-barra', 'prensa-piernas', 'sentadilla-goblet'], espalda: ['jalon-pecho', 'remo-sentado-polea'], pecho: ['press-pecho-maquina', 'press-banca-mancuernas'], isquios: ['peso-muerto-rumano'], hombro: ['press-hombro-maquina'], gluteo: ['hip-thrust'], core: ['plancha', 'dead-bug'] } }, ...o });
// Lo que viaja: cada ejercicio como su número en el catálogo (comprimir).
const anexo = (o = {}) => ES.comprimir(anexoIds(o));
const conRodilla = () => { const x = anexoIds({ m: 45 }); x.l.gym.cuadriceps = ['step-bajo', 'extension-cuadriceps']; x.l.gym.c = ['bici-estatica']; return ES.comprimir(x); };

test('C-JUNTOS-3/11: el esqueleto es el mismo en los dos móviles, en cualquier orden, y siempre el mismo', () => {
  const a = { quien: QA, sesion: anexo() }, b = { quien: QB, sesion: conRodilla() };
  const x = ES.esqueletoComun(a, b, COMUN), y = ES.esqueletoComun(b, a, COMUN);
  assert.deepEqual(x, y);
  assert.deepEqual(ES.esqueletoComun(structuredClone(a), structuredClone(b), structuredClone(COMUN)), x);
  assert.match(x.huella, /^[0-9a-z]+$/);
  assert.deepEqual(x.quien, [QA, QB]);
  assert.deepEqual(x.dias.map(d => [d.diaSemana, d.tipo, d.minutos]), [[1, 'fullA', 45], [3, 'fullB', 45]], 'mismo tipo y la menor duración de las dos (C-TIEMPO-1)');
});

test('C-JUNTOS-11: en cada hueco, el ejercicio que vale a los dos; si no hay, la variante de cada uno en ese hueco', () => {
  const x = ES.esqueletoComun({ quien: QB, sesion: conRodilla() }, { quien: QA, sesion: anexo() }, COMUN);
  const d1 = x.dias[0];
  assert.deepEqual(d1.huecos.map(h => h.m), ['cuadriceps', 'espalda', 'pecho', 'isquios', 'hombro', 'gluteo', 'core'], 'los huecos de su plantilla en su orden, con el core al final');
  const cuad = d1.huecos[0];
  assert.equal(cuad.ids[QA], 'sentadilla-barra');
  assert.equal(cuad.ids[QB], 'step-bajo', 'sin intersección: la variante de quien no puede, en el mismo hueco');
  assert.equal(d1.huecos[1].ids[QA], 'jalon-pecho');
  assert.equal(d1.huecos[1].ids[QB], 'jalon-pecho');
  assert.equal(d1.cardio[QA], 'bici-estatica');
  assert.equal(d1.cardio[QB], 'bici-estatica', 'el cardio que vale a los dos');
  // Lo que ve cada móvil.
  const mia = ES.miEsqueleto(x, QB);
  assert.deepEqual(mia[1].huecos[0], { m: 'cuadriceps', id: 'step-bajo', comun: false });
  assert.deepEqual(mia[1].huecos[1], { m: 'espalda', id: 'jalon-pecho', comun: true });
  assert.notEqual(ES.miEsqueleto(x, QA)[1].h, mia[1].h);
  // El segundo día no repite el primero si puede (menos usado de la semana), y en un día nunca dos veces lo mismo.
  const d3 = x.dias[1];
  assert.equal(d3.huecos.find(h => h.m === 'espalda').ids[QA], 'remo-sentado-polea');
  for (const d of x.dias) for (const q of [QA, QB]) { const ids = d.huecos.map(h => h.ids[q]).filter(Boolean); assert.equal(new Set(ids).size, ids.length); }
});

test('C-JUNTOS-11: tipo común: el mismo; de fuerza distinto, el más general; de otra clase o piscina distinta, ninguno', () => {
  assert.equal(ES.tipoComun('fullB', 'fullB', 'gym'), 'fullB');
  assert.equal(ES.tipoComun('torso', 'fullA', 'gym'), 'fullA');
  assert.equal(ES.tipoComun('fullA', 'torso', 'gym'), 'fullA');
  assert.equal(ES.tipoComun('empuje', 'pierna', 'gym'), 'pierna');
  assert.equal(ES.tipoComun('suave', 'fullA', 'gym'), null, 'un día suave no pasa a ser de fuerza (C-REP-2)');
  assert.equal(ES.tipoComun('piscina', 'piscina', 'piscina'), 'piscina');
  assert.equal(ES.tipoComun('fullA', 'piscina', 'gym'), null);
  const x = ES.esqueletoComun({ quien: QA, sesion: anexo({ d: { 1: 'suave', 3: 'fullB' } }) }, { quien: QB, sesion: anexo() }, COMUN);
  assert.deepEqual(x.dias.map(d => d.diaSemana), [3], 'el día de distinta clase queda en día y sitio');
});

test('C-JUNTOS-11: una versión anterior (sin `sesion`), otra semana o datos raros: no hay esqueleto', () => {
  assert.equal(ES.esqueletoComun({ quien: QA, sesion: anexo() }, { quien: QB }, COMUN), null);
  assert.equal(ES.esqueletoComun({ quien: QA, sesion: anexo() }, { quien: QB, sesion: anexo({ semana: '2026-W49' }) }, COMUN), null);
  assert.equal(ES.esqueletoComun({ quien: QA, sesion: anexo() }, { quien: QA, sesion: anexo() }, COMUN), null);
  assert.equal(ES.esqueletoComun({ quien: QA, sesion: anexo() }, { quien: QB, sesion: anexo({ v: 2 }) }, COMUN), null);
  assert.equal(ES.normalizarAnexoSesion({ ...anexo(), m: 61 }), null);
  assert.equal(ES.esqueletoComun({ quien: QA, sesion: anexo() }, { quien: QB, sesion: { ...anexo(), k: 'otrocatalogo' } }, COMUN), null, 'otro catálogo (otra versión): no se mezclan números');
});

test('C-JUNTOS-2/11: lo que llega del otro móvil se normaliza: forma estricta y tamaños acotados', () => {
  const raro = anexoIds({
    d: { 1: 'fullA', 2: 'inventado', 9: 'fullB', 3: { x: 1 } },
    l: { gym: { cuadriceps: ['prensa-piernas', 'prensa-piernas', 'no-existe', '<b>', 'sentadilla-goblet', 'sentadilla-barra', 'zancadas', 'prensa-piernas'], lesion: ['rodilla'], c: 'bici' }, luna: { core: ['plancha'] }, piscina: { natacion: ['crol-suave'], pecho: ['press-pecho-maquina'] } },
    salud: { epilepsia: true }, extra: 'x'.repeat(5000),
  });
  const enviado = ES.comprimir(raro);
  enviado.l.gym.cuadriceps.splice(2, 0, -1, 99999, 1.5, 'prensa-piernas'); // números fuera del catálogo y un texto
  const n = ES.normalizarAnexoSesion(enviado);
  assert.deepEqual(Object.keys(n).sort(), ['d', 'l', 'm', 'semana', 'v']);
  assert.equal(n.k, undefined);
  assert.deepEqual(n.d, { 1: 'fullA' });
  assert.deepEqual(Object.keys(n.l).sort(), ['gym', 'piscina']);
  assert.deepEqual(n.l.gym, { cuadriceps: ['prensa-piernas', 'sentadilla-goblet', 'sentadilla-barra', 'zancadas'] }, 'solo ids del catálogo, sin repetir y como mucho 4');
  assert.ok(!('pecho' in n.l.piscina), 'en el agua, solo los huecos del agua');
  assert.equal(ES.normalizarAnexoSesion('x'), null);
  assert.equal(ES.normalizarAnexoSesion([anexo()]), null);
});

test('C-JUNTOS-11: la IA que cambia los ejercicios de un día juntos: vuelven los de la app, con su dosis si coinciden', () => {
  const base = [{ id: 'prensa-piernas', rol: 'principal', series: 3, reps: '8-12', descanso: 90 }, { id: 'jalon-pecho', rol: 'principal', series: 3, reps: '8-12', descanso: 90 }, { id: 'bici-estatica', rol: 'cardio', series: 1, reps: '10 min', descanso: 0 }];
  const ia = [{ id: 'jalon-pecho', rol: 'principal', series: 4, reps: '6-8', descanso: 120, superserie: true }, { id: 'curl-polea', rol: 'principal', series: 3, reps: '10-12', descanso: 60 }, { id: 'eliptica', rol: 'cardio', series: 1, reps: '12 min' }, { id: 'extension-terminal-rodilla-banda', rol: 'rehab', series: 2, reps: '15' }];
  const r = ES.conEsqueleto(ia, base);
  assert.equal(r.cambiado, true);
  assert.deepEqual(r.ejercicios.map(x => [x.id, x.rol]), [['extension-terminal-rodilla-banda', 'rehab'], ['prensa-piernas', 'principal'], ['jalon-pecho', 'principal'], ['bici-estatica', 'cardio']]);
  assert.equal(r.ejercicios[2].series, 4, 'la dosis de la IA para el mismo ejercicio se queda');
  assert.ok(!r.ejercicios[2].superserie);
  assert.equal(ES.conEsqueleto(base, base).cambiado, false);
});

// ── Dos móviles de punta a punta ──
function movil(dueño, perfil) {
  est.guardarYa();
  const pipos = new AlmacenMemoria(), local = new AlmacenMemoria();
  est.usarAlmacen(pipos); const S = est.cargar();
  S.dueño = dueño; S.ajustes.codigo = 'secreto';
  Object.assign(S.perfil, { objetivos: ['musculo', 'salud'], nivel: 2, lugares: ['gym'] }, perfil);
  est.guardarYa();
  return { pipos, local };
}
function usar(m) { est.guardarYa(); est.usarAlmacen(m.pipos); est.cargar(); globalThis.localStorage = m.local; }
const RODILLA = [{ id: 'r1', zona: 'rodilla', dolor: 5, activa: true, desde: '2026-11-01', tipo: 'cronica' }];
const victor = movil('victor', { disponibilidad: { dias: 3, minutos: 60, diasSemana: [1, 3, 5] } });
const virginia = movil('virginia', { lesiones: RODILLA, disponibilidad: { dias: 3, minutos: 45, diasSemana: [1, 3, 5] } });
const dia = n => est.estado().plan.dias.find(d => d.diaSemana === n);
const prin = d => d.ejercicios.filter(x => x.rol === 'principal').map(x => x.id);
const cardio = d => (d.ejercicios.find(x => x.rol === 'cardio') || {}).id;
const musc = id => cat.ex(id).m[0];
const CODIGO = 'ABCD2345EFGH';
const sincronizarLosDos = async (veces = 3) => { for (let i = 0; i < veces; i++) for (const m of [victor, virginia]) { usar(m); await JM.sincronizar({ ajustar: false }); } };
const planes = {};

test('C-JUNTOS-11: emparejados, cada móvil monta su plan con el esqueleto común: mismos huecos, mismo orden', async () => {
  usar(victor); await JM.emparejar(CODIGO);
  usar(virginia); await JM.emparejar(CODIGO);
  await sincronizarLosDos();
  for (const [m, min, k] of [[victor, 60, 'v'], [virginia, 45, 'g']]) {
    usar(m);
    assert.deepEqual(Object.keys(JM.esqueletoJuntos()), ['1', '3', '5']);
    await ent.crearPlanSemana({ dias: [1, 3, 5], minutos: min, lugares: ['gym'] }, { conIA: false });
    planes[k] = structuredClone(est.estado().plan);
  }
  for (const n of [1, 3, 5]) {
    const v = planes.v.dias.find(d => d.diaSemana === n), g = planes.g.dias.find(d => d.diaSemana === n);
    assert.equal(v.tipo, g.tipo, 'el mismo tipo de día');
    assert.equal(v.minutos, 45); assert.equal(g.minutos, 45);
    assert.ok(v.juntos && v.juntosH && g.juntos && g.juntosH);
    assert.equal(v.explicacion[1], LINEA_JUNTOS); assert.equal(g.explicacion[1], LINEA_JUNTOS);
    const pv = prin(v), pg = prin(g);
    assert.deepEqual(pv.map(musc), pg.map(musc), `el ${n}: los mismos huecos en el mismo orden`);
    assert.ok(pv.filter((id, i) => id === pg[i]).length >= 2, `el ${n}: la mayoría, el mismo ejercicio`);
    assert.equal(cardio(v), cardio(g), `el ${n}: el mismo cardio`);
    // Calentamiento compartido: la misma máquina de cardio suave al empezar.
    assert.equal(v.calentamiento[0].nombre, g.calentamiento[0].nombre);
  }
});

test('C-JUNTOS-11 y C-DOLOR-1: lo común nunca le pone a ella lo que le carga la rodilla; su variante va en el mismo hueco', () => {
  usar(virginia);
  const S = est.estado();
  const ctx = DIA.contextoDia(S, { lugar: 'gym', futuro: true });
  for (const d of planes.g.dias) for (const id of prin(d)) assert.notEqual(DIA.riesgoHoy(cat.ex(id), ctx.niveles, ctx.bandas), 'evitar', `${id} el ${d.diaSemana}`);
  const v1 = planes.v.dias.find(d => d.diaSemana === 1), g1 = planes.g.dias.find(d => d.diaSemana === 1);
  const i = prin(v1).findIndex((id, k) => id !== prin(g1)[k]);
  assert.ok(i >= 0, 'en algún hueco hacen cosas distintas');
  assert.equal(musc(prin(v1)[i]), musc(prin(g1)[i]), 'la variante es del mismo músculo, en el mismo sitio');
  assert.ok(g1.ejercicios.some(x => x.rol === 'rehab'), 'y su rehabilitación sigue');
});

test('C-JUNTOS-11, C-TIEMPO-1 y C-VOL-1: lo común no pasa del tiempo de nadie ni del máximo por sesión', () => {
  for (const [m, p] of [[victor, planes.v], [virginia, planes.g]]) {
    usar(m);
    const S = est.estado();
    const max = VOL.volumenObjetivo(S).sesion;
    for (const d of p.dias) {
      assert.ok(DIA.tiempoSesion(d) <= topeMinutos(d.minutos), `el ${d.diaSemana} cabe en ${d.minutos} min`);
      const series = {};
      d.ejercicios.filter(x => x.rol === 'principal').forEach(x => cat.ex(x.id).m.forEach(mm => { series[mm] = (series[mm] || 0) + x.series; }));
      VOL.GRANDES.forEach(mm => assert.ok((series[mm] || 0) <= max, `${mm} el ${d.diaSemana}`));
    }
  }
});

test('C-JUNTOS-2/11: en el documento cifrado solo va lo necesario, nunca la lesión, el dolor, pesos ni nombres', async () => {
  for (const m of [victor, virginia]) {
    usar(m);
    const J = JM.leerJuntos();
    const { quien } = await JM.credenciales(J);
    const doc = JM.miDocumento(est.estado(), J, '2026-W50', quien);
    assert.ok(doc.sesion);
    assert.deepEqual(Object.keys(doc.sesion).sort(), ['d', 'k', 'l', 'm', 'semana', 'v']);
    assert.ok(JSON.stringify(doc.sesion).length < 700, 'corto: cabe junto al menú en el documento');
    assert.deepEqual(Object.keys(doc.sesion.l), ['gym'], 'solo los lugares de los días comunes');
    Object.values(doc.sesion.l.gym).forEach(ids => assert.ok(ids.length <= 4));
    const t = JSON.stringify(doc.sesion);
    for (const no of ['"rodilla"', 'dolor', 'lesion', '"kg"', 'victor', 'virginia', 'epilepsia', 'riesgo']) assert.ok(!t.toLowerCase().includes(no), `sin «${no}»`);
    // Tampoco las variantes pensadas para una zona: delatarían la lesión (C-JUNTOS-2).
    const dentro = ES.normalizarAnexoSesion(doc.sesion);
    Object.keys(cat.PARA_ZONA).forEach(id => assert.ok(!JSON.stringify(dentro).includes(`"${id}"`), id));
  }
});

test('C-JUNTOS-11: el día común de hoy pasa por el check-in de cada uno; si hoy le sube el dolor, cambia a la variante', async () => {
  usar(victor);
  const d1 = dia(1);
  ponerRed(false); // sin red: la hace la app (con red, un dolor nuevo iría a la IA)
  const r = await ent.crearSesionHoy({ lugar: 'gym', minutos: 45, energia: 3, dolorHoy: { rodilla: 6 }, peticion: '', diaPlan: 1 });
  ponerRed(true);
  const s = r.sesion;
  const antes = prin(d1), ahora = prin(s);
  const ctx = DIA.contextoDia(est.estado(), { lugar: 'gym', dolorHoy: { rodilla: 6 } });
  ahora.forEach(id => assert.notEqual(DIA.riesgoHoy(cat.ex(id), ctx.niveles, ctx.bandas), 'evitar', id));
  const cambiados = antes.filter((id, i) => ahora[i] !== id);
  assert.ok(cambiados.length >= 1, 'algo de lo común le carga hoy la rodilla');
  cambiados.forEach(id => { const i = antes.indexOf(id); if (ahora[i]) assert.equal(musc(ahora[i]), musc(id), 'variante en el mismo hueco'); });
  assert.ok(s.explicacion.some(t => /^Por tu check-in: Cambio .+ por .+: carga la zona que hoy te duele/.test(t)));
  assert.equal(s.explicacion[1], LINEA_JUNTOS);
  // Se borra para el siguiente caso.
  est.cambiar(S => { delete S.sesiones[s.id]; delete S.plan.hechos[1]; }, 'sesion');
});

test('C-JUNTOS-8: sin «Hoy voy con mi pareja» sigue siendo la sesión común, sin la dosis acompañada', async () => {
  usar(virginia);
  const d1 = dia(1);
  const r = await ent.crearSesionHoy({ lugar: 'gym', minutos: 45, energia: 3, dolorHoy: {}, peticion: '', diaPlan: 1, conPareja: false });
  assert.deepEqual(prin(r.sesion).slice(0, 3).map(musc), prin(d1).slice(0, 3).map(musc));
  assert.ok(r.sesion.explicacion.includes(LINEA_JUNTOS));
  est.cambiar(S => { delete S.sesiones[r.sesion.id]; delete S.plan.hechos[1]; }, 'sesion');
});

test('C-JUNTOS-11: la IA recibe el esqueleto fijo; si se lo salta, la app vuelve a poner los ejercicios comunes', async () => {
  usar(victor);
  const d1 = dia(1);
  const T = (n, d = '5 min') => ({ id: '', nombre: n, detalle: '', duracion: d });
  const E = (id, rol = 'principal') => ({ id, rol, series: 3, reps: '8-12', descanso: 90, kg: 0, nota: 'Nota suficientemente larga para no ser genérica, con buena técnica.' });
  respuestaIA = { sesion: { nombre: 'Otra cosa', foco: 'x', cambios: [], explicacion: ['Hoy torso.'], calentamiento: [T('Bici'), T('Movilidad')], ejercicios: [E('curl-polea'), E('elevaciones-laterales'), E('press-banca-mancuernas'), E('eliptica', 'cardio')], vueltaCalma: [T('Estirar pecho', '1 min'), T('Estiramiento de cuádriceps', '1 min')] } };
  peticionesIA.length = 0;
  const r = await ent.crearSesionHoy({ lugar: 'gym', minutos: 45, energia: 3, dolorHoy: {}, peticion: '', diaPlan: 1, forzarIA: true });
  assert.equal(peticionesIA.length, 1);
  const fijo = peticionesIA[0].planDeHoy.juntos;
  assert.deepEqual(fijo.ejercicios.filter(x => x.rol === 'principal').map(x => x.id), prin(d1).slice(0, fijo.ejercicios.filter(x => x.rol === 'principal').length));
  assert.equal(r.sesion.fuente, 'ia');
  assert.deepEqual(prin(r.sesion), fijo.ejercicios.filter(x => x.rol === 'principal').map(x => x.id));
  assert.equal(cardio(r.sesion), fijo.ejercicios.find(x => x.rol === 'cardio').id);
  assert.ok(r.sesion.explicacion.some(t => /^Ajustado por la app: .*este día entrenas con tu pareja: mismos ejercicios y en el mismo orden/.test(t)));
  assert.equal(r.sesion.explicacion[1], LINEA_JUNTOS);
  est.cambiar(S => { delete S.sesiones[r.sesion.id]; delete S.plan.hechos[1]; }, 'sesion');
});

test('C-JUNTOS-11: una respuesta vacía de la IA no pasa a ser «de la IA» con los ejercicios de la app', async () => {
  usar(victor);
  respuestaIA = { sesion: { nombre: 'Nada', ejercicios: [], calentamiento: [], vueltaCalma: [], explicacion: [] } };
  const r = await ent.crearSesionHoy({ lugar: 'gym', minutos: 45, energia: 3, dolorHoy: {}, peticion: '', diaPlan: 1, forzarIA: true });
  assert.notEqual(r.sesion.fuente, 'ia');
  assert.match(r.aviso, /La IA no propuso ejercicios válidos/);
  assert.ok(r.sesion.explicacion.includes(LINEA_JUNTOS));
  est.cambiar(S => { delete S.sesiones[r.sesion.id]; delete S.plan.hechos[1]; }, 'sesion');
});

test('C-JUNTOS-11: el plan de la IA también: el día juntos vuelve a sus ejercicios y su tipo', async () => {
  usar(virginia);
  const antes = structuredClone(dia(3));
  const T = (n, d = '5 min') => ({ id: '', nombre: n, detalle: '', duracion: d });
  const E = (id, rol = 'principal') => ({ id, rol, series: 2, reps: '10-12', descanso: 60, nota: 'Nota suficientemente larga para no ser genérica, con buena técnica.' });
  const diaIA = ds => ({ diaSemana: ds, lugar: 'gym', nombre: 'Torso IA', foco: '', explicacion: ['Torso.'], calentamiento: [T('Bici'), T('Movilidad')], ejercicios: [E('curl-polea'), E('remo-sentado-polea'), E('press-hombro-maquina'), E('bici-estatica', 'cardio')], vueltaCalma: [T('Estirar pecho', '1 min'), T('Respirar', '1 min')] });
  respuestaIA = { plan: { resumen: 'Semana.', criterios: 'x', progresion: 'y', dias: [diaIA(1), diaIA(3), diaIA(5)] } };
  peticionesIA.length = 0;
  await ent.crearPlanSemana({ dias: [1, 3, 5], minutos: 45, lugares: ['gym'] }, { conIA: true });
  assert.equal(peticionesIA.length, 1);
  const j3 = peticionesIA[0].semana.juntos.find(d => d.diaSemana === 3);
  assert.ok(j3.ejercicios && j3.ejercicios.some(x => x.rol === 'principal'));
  const d3 = dia(3);
  assert.equal(est.estado().plan.fuente, 'ia');
  assert.equal(d3.tipo, antes.tipo);
  assert.equal(d3.juntosH, antes.juntosH);
  assert.deepEqual(prin(d3).map(musc), j3.ejercicios.filter(x => x.rol === 'principal').map(x => musc(x.id)));
  assert.ok(d3.explicacion.some(t => /este día entrenas con tu pareja/.test(t)));
  assert.equal(d3.explicacion[1], LINEA_JUNTOS);
  // Vuelve el plan de las reglas para lo que sigue.
  await ent.crearPlanSemana({ dias: [1, 3, 5], minutos: 45, lugares: ['gym'] }, { conIA: false });
});

test('C-JUNTOS-11: con una versión anterior en un móvil (sin `sesion`), solo día y sitio, como antes', async () => {
  // Virginia «vuelve» a una versión anterior: su documento sin la clave nueva.
  usar(virginia);
  const J = JM.leerJuntos();
  const { pareja, quien, clave } = await JM.credenciales(J);
  const { sesion: _s, ...viejo } = JM.miDocumento(est.estado(), J, '2026-W50', quien);
  const { llamar } = await import(modulo('js/nucleo/api.js'));
  await llamar('juntos', { accion: 'escribir', pareja, quien, d: await JM.cifrar(clave, viejo, JM.aadDe(pareja, quien)) });
  usar(victor);
  const r = await JM.sincronizar();
  assert.equal(r.estado, 'ok');
  assert.deepEqual(JM.esqueletoJuntos(), {});
  assert.match(r.cambio, /seguís juntos en el mismo sitio, pero cada uno con su sesión/);
  for (const n of [1, 3, 5]) { const d = dia(n); assert.ok(d.juntos, 'sigue siendo día común'); assert.ok(!d.juntosH && !d.explicacion.includes(LINEA_JUNTOS)); }
  // Ella actualiza: vuelve la sesión juntos y él la recoloca sola.
  usar(virginia); JM.leerJuntos(); await JM.sincronizar({ ajustar: false });
  globalThis.localStorage.setItem(JM.CLAVE_JUNTOS, JSON.stringify({ ...JM.leerJuntos(), escrito: 'x' }));
  await JM.sincronizar({ ajustar: false });
  usar(victor);
  const r2 = await JM.sincronizar();
  assert.match(r2.cambio, /hacéis la misma sesión con tu pareja/);
  for (const n of [1, 3, 5]) assert.ok(dia(n).juntosH);
});

test('C-JUNTOS-11: dejar de entrenar juntos quita la marca, la huella y la línea', async () => {
  usar(victor);
  await JM.desemparejar();
  for (const d of est.estado().plan.dias) { assert.ok(!d.juntos && !d.juntosH); assert.ok(!d.explicacion.includes(LINEA_JUNTOS)); }
});
