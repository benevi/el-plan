// Área ENTRENADOR · la sesión juntos (C-JUNTOS-11, [propuesta, pendiente de revisión de Víctor]).
// Los días comunes con la pareja (C-JUNTOS-1 a 4) no solo coinciden en día y sitio: los dos hacen la MISMA sesión a la
// vez. Lo común es el «esqueleto» del día: el tipo de día, los huecos en orden (músculo y ejercicio) y el cardio. La
// dosis (series, repeticiones, kilos, margen, descansos y progresión) sigue siendo de cada uno, y la seguridad de cada
// uno manda siempre: cada móvil monta SU sesión con el esqueleto y la pasa por SU validador con SUS datos de hoy.
//
// Lo que cada móvil publica además, cifrado en el mismo documento (clave `sesion`; C-JUNTOS-2 ampliado), solo para los
// días comunes que ya conoce y los lugares de esos días:
// { v: 1, semana, k: huella del catálogo, m: minutos que pide, d: { diaSemana: tipo de día que le tocaría },
//   l: { lugar: { c: [cardio], músculo: [ejercicios] } } }   // como mucho 4 por músculo: los que le valen, en su orden
// Cada ejercicio va como su número en la lista ordenada de ids del catálogo (cabe junto al menú en el documento, que
// tiene un tope de tamaño en el servidor); con otro catálogo (otra versión) la huella `k` no casa y no hay esqueleto.
// Nada de salud, lesiones, dolor, pesos, nombres ni sesiones hechas, y nunca el motivo de lo que falta. Una versión
// anterior de la app ignora la clave: entonces el día común es solo día y sitio, como antes.
//
// esqueletoComun(a, b, comun) es una función PURA y simétrica (como semanaComun, C-JUNTOS-3): las mismas entradas
// en cualquier orden dan lo mismo, con desempates fijos. Cada móvil saca de ella su parte (miEsqueleto).
import { ex, PARA_ZONA, EJERCICIOS } from '../../reglas/catalogo.js';
import { ORDEN_LUGARES, huella, fijosDe } from '../../reglas/juntos.js';
import { conPareja } from '../../reglas/ayudante.js';
import { contextoDia, aptosHueco, aptosCardio, huecosDia, minutosSesion } from './dia.js';
import { tiposDeLaSemana } from './plan.js';

const SEMANA = /^\d{4}-W\d{2}$/;
const QUIEN = /^[0-9a-f]{32}$/;
const ID = /^[a-z0-9-]{1,40}$/;
export const TIPOS = ['fullA', 'fullB', 'fullC', 'salud', 'torso', 'pierna', 'empuje', 'tiron', 'suave', 'piscina'];
export const MINUTOS = [30, 45, 60, 75, 90];
// Los músculos de los huecos de las plantillas (dia.js): en seco y en el agua.
export const MUSC_SECO = ['cuadriceps', 'espalda', 'pecho', 'isquios', 'hombro', 'core', 'gluteo', 'biceps', 'triceps', 'gemelo'];
export const MUSC_AGUA = ['natacion', 'gluteo', 'core'];
const MAX_IDS = 4;
const IDS = EJERCICIOS.map(e => e.id).sort();
const POS = new Map(IDS.map((id, i) => [id, i]));
export const CLAVE_CATALOGO = huella(IDS);
// De la forma con ids (la de dentro) a la que viaja (números) y al revés.
export function comprimir(x) {
  const l = Object.fromEntries(Object.entries(x.l || {}).map(([lugar, y]) => [lugar, Object.fromEntries(Object.entries(y).map(([m, ids]) => [m, (Array.isArray(ids) ? ids : []).map(id => POS.get(id)).filter(n => n != null)]))]));
  return { ...x, k: CLAVE_CATALOGO, l };
}
const clase = t => (t === 'piscina' ? 'piscina' : t === 'suave' ? 'suave' : 'fuerza');
// Del más general al más concreto: si los dos tienen un día de fuerza distinto, gana el más general (un cuerpo
// completo vale para cualquier reparto; un torso no vale para quien ese día tocaba cuerpo completo).
const FAMILIA = { fullA: 0, fullB: 0, fullC: 0, salud: 1, torso: 2, pierna: 2, empuje: 3, tiron: 3 };

// ── Lo que se publica ──
// S: los datos de este móvil. comun: la última semana común sabida. dias: los días de su disponibilidad.
// lugares: sus lugares posibles. minutos: los que pide para la semana. Sin días comunes, nada (undefined).
export function anexoSesion(S, { semana, comun, dias = [], lugares = [], minutos }) {
  if (!comun || comun.semana !== semana || !Array.isArray(comun.dias)) return undefined;
  const mios = new Set(dias);
  const comunes = comun.dias.filter(d => mios.has(d.diaSemana) && ORDEN_LUGARES.includes(d.lugar));
  if (!comunes.length) return undefined;
  const tipos = tiposDeLaSemana(S, { dias, lugares, fijos: fijosDe(comun) });
  const d = {};
  comunes.forEach(c => { if (TIPOS.includes(tipos[c.diaSemana])) d[c.diaSemana] = tipos[c.diaSemana]; });
  // Los días comunes cuentan como acompañado para la barra (C-JUNTOS-8): como en el plan (generar, plan.js).
  const Sp = conPareja(S);
  const l = {};
  [...new Set(comunes.map(c => c.lugar))].forEach(lugar => {
    const ctx = contextoDia(Sp, { lugar, futuro: true });
    // Solo los músculos de los huecos de sus días comunes en ese lugar (lo justo, C-JUNTOS-2).
    const musc = new Set(comunes.filter(c => c.lugar === lugar).flatMap(c => huecosDia(d[c.diaSemana], semana)));
    const out = {};
    const c = aptosCardio(Sp, ctx).slice(0, MAX_IDS).map(e => e.id);
    if (c.length) out.c = c;
    // Sin las variantes pensadas para una zona (PARA_ZONA: la extensión terminal de rodilla…): delatarían la lesión.
    // Si a alguien solo le valen esas, en ese hueco hace su variante sin que la pareja sepa cuál (miEsqueleto: id nulo).
    (lugar === 'piscina' ? MUSC_AGUA : MUSC_SECO).filter(m => musc.has(m)).forEach(m => { const ids = aptosHueco(Sp, ctx, m, MAX_IDS + 4).filter(id => !PARA_ZONA[id]).slice(0, MAX_IDS); if (ids.length) out[m] = ids; });
    l[lugar] = out;
  });
  return comprimir({ v: 1, semana, m: minutosSesion(minutos || S.perfil.disponibilidad.minutos), d, l });
}

// ── Lo que llega del otro móvil: datos no fiables, forma estricta, tamaños acotados ──
const esObjeto = x => !!x && typeof x === 'object' && !Array.isArray(x);
const ids = (l, max = MAX_IDS) => (Array.isArray(l) ? [...new Set(l.slice(0, 16).filter(n => Number.isInteger(n) && n >= 0 && n < IDS.length).map(n => IDS[n]))].filter(id => ID.test(id) && ex(id)).slice(0, max) : []);
// Devuelve la forma de dentro (con ids) o null.
export function normalizarAnexoSesion(x) {
  if (!esObjeto(x) || x.v !== 1 || x.k !== CLAVE_CATALOGO || typeof x.semana !== 'string' || !SEMANA.test(x.semana) || !MINUTOS.includes(x.m)) return null;
  const d = {};
  if (esObjeto(x.d)) for (let n = 1; n <= 7; n++) { const t = x.d[n]; if (typeof t === 'string' && TIPOS.includes(t)) d[n] = t; }
  const l = {};
  if (esObjeto(x.l)) {
    ORDEN_LUGARES.forEach(lugar => {
      const y = x.l[lugar];
      if (!esObjeto(y)) return;
      const out = {};
      const c = ids(y.c); if (c.length) out.c = c;
      (lugar === 'piscina' ? MUSC_AGUA : MUSC_SECO).forEach(m => { const v = ids(y[m]); if (v.length) out[m] = v; });
      l[lugar] = out;
    });
  }
  return { v: 1, semana: x.semana, m: x.m, d, l };
}

// ── El esqueleto común (función pura y simétrica) ──
// El tipo de un día común: el mismo si coincide; si no, de la misma clase (fuerza, suave, piscina) el más general
// (FAMILIA) y, a igualdad, el de la huella de móvil menor (fijo y el mismo en los dos). De distinta clase, ninguno:
// ese día cada uno hace su sesión (solo día y sitio), para no cambiar el reparto de nadie (C-REP-2).
export function tipoComun(tp, tq, lugar) {
  if (!tp || !tq) return null;
  if (lugar === 'piscina') return tp === 'piscina' && tq === 'piscina' ? 'piscina' : null;
  if (tp === 'piscina' || tq === 'piscina') return null;
  if (tp === tq) return tp;
  if (clase(tp) !== clase(tq) || clase(tp) !== 'fuerza') return null;
  return FAMILIA[tp] <= FAMILIA[tq] ? tp : tq;
}
// Un hueco: el ejercicio de los dos si hay alguno que valga a los dos (el de menos puesto sumado en sus dos listas,
// y menos repetido en la semana); si no, el preferido de cada uno (su variante en el mismo hueco). Nunca dos veces el
// mismo ejercicio en un día. Desempate por id.
function elegir(cp, cq, enDia, usos) {
  const lp = cp.filter(id => !enDia.p.has(id)), lq = cq.filter(id => !enDia.q.has(id));
  const inter = lp.filter(id => lq.includes(id));
  const orden = f => (x, y) => f(x) - f(y) || x.localeCompare(y);
  const comun = inter.length ? inter.slice().sort(orden(id => cp.indexOf(id) + cq.indexOf(id) + 3 * ((usos.p[id] || 0) + (usos.q[id] || 0))))[0] : null;
  const p = comun || lp.slice().sort(orden(id => cp.indexOf(id) + 3 * (usos.p[id] || 0)))[0] || null;
  const q = comun || lq.slice().sort(orden(id => cq.indexOf(id) + 3 * (usos.q[id] || 0)))[0] || null;
  if (p) { enDia.p.add(p); usos.p[p] = (usos.p[p] || 0) + 1; }
  if (q) { enDia.q.add(q); usos.q[q] = (usos.q[q] || 0) + 1; }
  return { p, q };
}
// a, b: { quien (huella del móvil, 32 hex), sesion (su anexo) }, en cualquier orden. comun: la semana común
// (semanaComun). Devuelve { semana, quien: [menor, mayor], dias: [{ diaSemana, lugar, tipo, minutos,
// huecos: [{ m, ids: { quien: id | null } }], cardio: { quien: id | null } }], huella } o null si falta algo (p. ej.
// una versión anterior en el otro móvil: entonces el día común es solo día y sitio).
export function esqueletoComun(a, b, comun) {
  if (!comun || typeof comun.semana !== 'string' || !Array.isArray(comun.dias)) return null;
  const qa = a && typeof a.quien === 'string' && QUIEN.test(a.quien) ? a.quien : '';
  const qb = b && typeof b.quien === 'string' && QUIEN.test(b.quien) ? b.quien : '';
  if (!qa || !qb || qa === qb) return null;
  const A = normalizarAnexoSesion(a.sesion), B = normalizarAnexoSesion(b.sesion);
  if (!A || !B || A.semana !== comun.semana || B.semana !== comun.semana) return null;
  const [P, Q] = qa < qb ? [{ q: qa, x: A }, { q: qb, x: B }] : [{ q: qb, x: B }, { q: qa, x: A }];
  // La misma duración para los dos: la menor de las dos (nadie hace más de lo que pidió, C-TIEMPO-1).
  const minutos = Math.min(P.x.m, Q.x.m);
  const usos = { p: {}, q: {} };
  const dias = [];
  const ordenados = comun.dias.filter(d => d && Number.isInteger(d.diaSemana) && ORDEN_LUGARES.includes(d.lugar)).slice().sort((x, y) => x.diaSemana - y.diaSemana);
  for (const { diaSemana, lugar } of ordenados) {
    const tipo = tipoComun(P.x.d[diaSemana], Q.x.d[diaSemana], lugar);
    if (!tipo) continue;
    const lp = P.x.l[lugar] || {}, lq = Q.x.l[lugar] || {};
    const enDia = { p: new Set(), q: new Set() };
    // Los huecos de su plantilla, en su orden, con el core al final (como elegirPrincipales).
    const hs = huecosDia(tipo, comun.semana);
    const orden = [...hs.filter(m => m !== 'core'), ...hs.filter(m => m === 'core')];
    const huecos = [];
    for (const m of orden) {
      const { p, q } = elegir(lp[m] || [], lq[m] || [], enDia, usos);
      if (p || q) huecos.push({ m, ids: { [P.q]: p, [Q.q]: q } });
    }
    const c = elegir(lp.c || [], lq.c || [], { p: new Set(), q: new Set() }, { p: {}, q: {} });
    dias.push({ diaSemana, lugar, tipo, minutos, huecos, cardio: { [P.q]: c.p, [Q.q]: c.q } });
  }
  const out = { semana: comun.semana, quien: [P.q, Q.q], dias };
  return { ...out, huella: huella(out) };
}

// La parte de este móvil: { diaSemana: { lugar, tipo, minutos, huecos: [{ m, id, comun }], cardio, h } }. `h` es la
// huella de lo que le toca a él (si solo cambia lo de la pareja, su día no se rehace).
export function miEsqueleto(esq, quien) {
  if (!esq || !Array.isArray(esq.dias) || !Array.isArray(esq.quien) || !esq.quien.includes(quien)) return {};
  const otro = esq.quien.find(q => q !== quien);
  const out = {};
  esq.dias.forEach(d => {
    const huecos = d.huecos.map(x => ({ m: x.m, id: x.ids[quien] || null, comun: !!x.ids[quien] && x.ids[quien] === x.ids[otro] }));
    if (!huecos.some(x => x.comun)) return; // sin un solo ejercicio en común no es sesión juntos: solo día y sitio
    const cardio = (d.cardio && d.cardio[quien]) || null;
    const base = { lugar: d.lugar, tipo: d.tipo, minutos: d.minutos, huecos, cardio };
    out[d.diaSemana] = { ...base, h: huella(base) };
  });
  return out;
}
// Lo que se guarda en el móvil (localStorage, fuera de pipos4) de la parte propia: forma estricta, por si viene de una
// versión rara o se ha estropeado.
export function normalizarMio(x) {
  if (!esObjeto(x)) return {};
  const out = {};
  for (let n = 1; n <= 7; n++) {
    const d = x[n];
    if (!esObjeto(d) || !ORDEN_LUGARES.includes(d.lugar) || !TIPOS.includes(d.tipo) || !MINUTOS.includes(d.minutos) || typeof d.h !== 'string' || !/^[0-9a-z]{1,16}$/.test(d.h)) continue;
    const huecos = (Array.isArray(d.huecos) ? d.huecos : []).slice(0, 12).filter(y => esObjeto(y) && typeof y.m === 'string' && [...MUSC_SECO, ...MUSC_AGUA].includes(y.m))
      .map(y => ({ m: y.m, id: typeof y.id === 'string' && ID.test(y.id) && ex(y.id) ? y.id : null, comun: y.comun === true }));
    out[n] = { lugar: d.lugar, tipo: d.tipo, minutos: d.minutos, huecos, cardio: typeof d.cardio === 'string' && ID.test(d.cardio) && ex(d.cardio) ? d.cardio : null, h: d.h };
  }
  return out;
}

// ── La IA en un día con sesión juntos ──
// Lo que manda la app en ese día: sus principales en su orden y su cardio (base: los ejercicios de la sesión de la app
// para ese día). De lo que propone la IA se queda su dosis para los mismos ejercicios y su rehabilitación; lo demás,
// lo de la app. El validador lo vuelve a mirar todo después (seguridad primero). { ejercicios, cambiado }.
export const TEXTO_IA_JUNTOS = 'este día entrenas con tu pareja: mismos ejercicios y en el mismo orden que ella o él (tus series y tus kilos)';
export function conEsqueleto(ejsIA, base) {
  const lista0 = Array.isArray(ejsIA) ? ejsIA.filter(x => x && typeof x === 'object') : [];
  const prinB = (base || []).filter(x => x.rol === 'principal'), cardioB = (base || []).find(x => x.rol === 'cardio');
  if (!prinB.length) return { ejercicios: lista0, cambiado: false };
  const prinIA = lista0.filter(x => x.rol !== 'rehab' && x.rol !== 'cardio');
  const cardioIA = lista0.find(x => x.rol === 'cardio');
  const mismos = prinIA.map(x => x.id).join() === prinB.map(x => x.id).join() && (!cardioB || (cardioIA && cardioIA.id === cardioB.id));
  if (mismos) return { ejercicios: lista0, cambiado: false };
  const deIA = id => prinIA.find(x => x.id === id);
  const prin = prinB.map(b => { const a = deIA(b.id); const { superserie: _s, ...x } = a ? { ...b, ...a, id: b.id, rol: 'principal' } : { ...b }; return x; });
  const cardio = cardioB ? (cardioIA && cardioIA.id === cardioB.id ? cardioIA : { ...cardioB }) : cardioIA;
  return { ejercicios: [...lista0.filter(x => x.rol === 'rehab'), ...prin, ...(cardio ? [cardio] : [])], cambiado: true };
}
