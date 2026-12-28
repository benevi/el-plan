// Área ENTRENADOR · la sesión juntos (C-JUNTOS-11, [propuesta, pendiente de revisión de Víctor]).
// Los días comunes con la pareja (C-JUNTOS-1 a 4) no solo coinciden en día y sitio: los dos hacen la MISMA sesión a la
// vez. Lo común es el «esqueleto» del día: el tipo de día, los huecos en orden (músculo y ejercicio) y el cardio. La
// dosis (series, repeticiones, kilos, margen, descansos y progresión) sigue siendo de cada uno, y la seguridad de cada
// uno manda siempre: cada móvil monta SU sesión con el esqueleto y la pasa por SU validador con SUS datos de hoy.
//
// Lo que cada móvil publica además, cifrado en el mismo documento (clave `sesion`; C-JUNTOS-2 ampliado), solo para los
// días comunes que ya conoce y los lugares de esos días, en una forma compacta (el documento tiene un tope de tamaño
// en el servidor y lleva también el menú):
// { v: 1, semana, k: huella del catálogo, m: minutos que pide, n?: días en que ya no pudo mantenerla (sus límites),
//   d: 7 letras, una por día de la semana: el tipo de día que le toca ese día común ('-' si no es común),
//   l: { lugar: 'cardio.músculo1.músculo2…' } }   // cada ejercicio, 2 caracteres (su número en el catálogo ordenado)
// Qué ejercicios: de los que le valen, solo los que publicaría también alguien sano de su nivel, con su material y en
// ese lugar (los primeros por el orden del catálogo de cada hueco, `notaNeutra`: sin sus gustos), y en el orden del
// catálogo. Así una lesión, un embarazo o lo que no le gusta solo se notan como algo que falta, nunca como algo que
// aparece (una rotación externa de hombro delataría el hombro), ni se ve qué prefiere. Fuera siempre las variantes
// pensadas para una zona (PARA_ZONA). Con otro catálogo (otra versión) la huella `k` no casa y no hay esqueleto.
// Nada de salud, lesiones, dolor, pesos, nombres ni sesiones hechas, y nunca el motivo de lo que falta. Una versión
// anterior de la app ignora la clave: entonces el día común es solo día y sitio, como antes.
//
// esqueletoComun(a, b, comun) es una función PURA y simétrica (como semanaComun, C-JUNTOS-3): las mismas entradas
// en cualquier orden dan lo mismo, con desempates fijos (por el catálogo, nunca por los gustos de nadie). Cada móvil
// saca de ella su parte (miEsqueleto) y en los huecos sin ejercicio común elige su variante con sus gustos.
import { ex, PARA_ZONA, EJERCICIOS } from '../../reglas/catalogo.js';
import { ORDEN_LUGARES, huella, fijosDe } from '../../reglas/juntos.js';
import { conPareja } from '../../reglas/ayudante.js';
import { contextoDia, aptosHueco, aptosCardio, huecosDia, minutosSesion, notaNeutra, CARDIO_LUGAR } from './dia.js';
import { tiposDeLaSemana, planDeLaSemana } from './plan.js';

const SEMANA = /^\d{4}-W\d{2}$/;
const QUIEN = /^[0-9a-f]{32}$/;
const ID = /^[a-z0-9-]{1,40}$/;
export const TIPOS = ['fullA', 'fullB', 'fullC', 'salud', 'torso', 'pierna', 'empuje', 'tiron', 'suave', 'piscina'];
const LETRA = 'abcdefghij'; // la letra de cada tipo en `d`
export const MINUTOS = [30, 45, 60, 75, 90];
// Los músculos de los huecos de las plantillas (dia.js): en seco y en el agua. Su orden es el de los tramos de `l`.
export const MUSC_SECO = ['cuadriceps', 'espalda', 'pecho', 'isquios', 'hombro', 'core', 'gluteo', 'biceps', 'triceps', 'gemelo'];
export const MUSC_AGUA = ['natacion', 'gluteo', 'core'];
const tramos = lugar => ['c', ...(lugar === 'piscina' ? MUSC_AGUA : MUSC_SECO)];
// Cuántos por hueco como mucho: los que se publican (lo ajusta el tamaño del documento, juntos.js) y los que se leen.
export const MAX_IDS = 6;
const MAX_LEER = 8;
const IDS = EJERCICIOS.map(e => e.id).sort();
const POS = new Map(IDS.map((id, i) => [id, i]));
export const CLAVE_CATALOGO = huella(IDS);
const B36 = '0123456789abcdefghijklmnopqrstuvwxyz';
const codigo = n => B36[Math.floor(n / 36)] + B36[n % 36];
const canonico = l => l.filter(id => POS.has(id)).sort((a, b) => POS.get(a) - POS.get(b));
const clase = t => (t === 'piscina' ? 'piscina' : t === 'suave' ? 'suave' : 'fuerza');
// Del más general al más concreto: si los dos tienen un día de fuerza distinto, gana el más general (un cuerpo
// completo vale para cualquier reparto; un torso no vale para quien ese día tocaba cuerpo completo).
const FAMILIA = { fullA: 0, fullB: 0, fullC: 0, salud: 1, torso: 2, pierna: 2, empuje: 3, tiron: 3 };
// Los músculos de un tipo de día (los de su plantilla, las dos variantes de C en seco).
const musculosTipo = (tipo, lugar) => (lugar === 'piscina' ? MUSC_AGUA : [...new Set([...huecosDia(tipo, '2026-W01'), ...huecosDia(tipo, '2026-W02')])]);

// De la forma de dentro (con ids, cada lista de más a menos adecuada) a la que viaja. n: cuántos por hueco; todos:
// todos los músculos del lugar (si los dos no tienen el mismo tipo de día, el común puede usar otros) o solo los de
// sus tipos de esos días.
export function comprimir(x, { n = MAX_IDS, todos = true } = {}) {
  let d = '';
  for (let k = 1; k <= 7; k++) { const i = TIPOS.indexOf((x.d || {})[k]); d += i < 0 ? '-' : LETRA[i]; }
  const l = {};
  Object.entries(x.l || {}).forEach(([lugar, y]) => {
    if (!ORDEN_LUGARES.includes(lugar) || !y) return;
    const suyos = new Set(Object.entries(x.d || {}).filter(([k]) => (x.lugarDe || {})[k] === lugar || !x.lugarDe).flatMap(([, t]) => musculosTipo(t, lugar)));
    l[lugar] = tramos(lugar).map(m => (m === 'c' || todos || suyos.has(m) ? canonico((Array.isArray(y[m]) ? y[m] : []).slice(0, n).filter(Boolean)).map(id => codigo(POS.get(id))).join('') : '')).join('.').replace(/\.+$/, '');
  });
  const no = [...new Set((x.n || []).filter(k => Number.isInteger(k) && k >= 1 && k <= 7))].sort().join('');
  return { v: 1, semana: x.semana, k: CLAVE_CATALOGO, m: x.m, d, l, ...(no ? { n: no } : {}) };
}

// Una copia de los datos sin nada de salud, lesiones, gustos ni sesiones: la referencia de «alguien sano de su nivel,
// con su material» para lo que se publica.
const sano = S => ({ ...S, perfil: { ...S.perfil, lesiones: [], salud: {}, gustos: {}, notas: '' }, sesiones: {}, checkins: [] });

// ── Lo que se publica ──
// S: los datos de este móvil. comun: la última semana común sabida. dias: los días de su disponibilidad.
// lugares: sus lugares posibles. minutos: los que pide para la semana. Devuelve la forma de dentro (con ids) o
// undefined sin días comunes. El tipo de cada día común es el que de verdad tendrá: el de su plan de esta semana si
// ya lo tiene en ese lugar, si no el del reparto de siempre (tiposDeLaSemana, la misma cuenta que planReglas).
export function candidatosSesion(S, { semana, comun, dias = [], lugares = [], minutos }) {
  if (!comun || comun.semana !== semana || !Array.isArray(comun.dias)) return undefined;
  const mios = new Set(dias);
  const comunes = comun.dias.filter(d => mios.has(d.diaSemana) && ORDEN_LUGARES.includes(d.lugar));
  if (!comunes.length) return undefined;
  const min = minutosSesion(minutos || S.perfil.disponibilidad.minutos);
  const plan = planDeLaSemana(S);
  const delPlan = d => plan && plan.semana === semana && (plan.dias || []).find(x => x.diaSemana === d.diaSemana && x.lugar === d.lugar);
  const reparto = comunes.some(d => !delPlan(d)) ? tiposDeLaSemana(S, { dias, lugares, fijos: fijosDe(comun), minutos: min }) : {};
  const d = {}, lugarDe = {};
  comunes.forEach(c => { const t = (delPlan(c) || {}).tipo || reparto[c.diaSemana]; if (TIPOS.includes(t)) { d[c.diaSemana] = t; lugarDe[c.diaSemana] = c.lugar; } });
  // Los días comunes cuentan como acompañado para la barra (C-JUNTOS-8): como en el plan (generar, plan.js).
  const Sp = conPareja(S), Sr = conPareja(sano(S));
  const l = {};
  [...new Set(comunes.map(c => c.lugar))].forEach(lugar => {
    const ctx = contextoDia(Sp, { lugar, futuro: true }), ref = contextoDia(Sr, { lugar, futuro: true });
    const out = {};
    const vale = new Set(aptosCardio(Sp, ctx).map(e => e.id));
    // En el orden de la referencia, con un hueco (null) donde a esta persona no le vale: al publicar menos por hueco no
    // entra el siguiente de la lista (eso sí delataría algo).
    const c = aptosCardio(Sr, ref).map(e => e.id).slice(0, 4).map(id => (vale.has(id) ? id : null));
    if (c.some(Boolean)) out.c = c;
    (lugar === 'piscina' ? MUSC_AGUA : MUSC_SECO).forEach(m => {
      const suyos = new Set(aptosHueco(Sp, ctx, m, 99, { neutro: true }).filter(id => !PARA_ZONA[id]));
      const v = aptosHueco(Sr, ref, m, MAX_IDS, { neutro: true }).map(id => (suyos.has(id) ? id : null));
      if (v.some(Boolean)) out[m] = v;
    });
    l[lugar] = out;
  });
  return { v: 1, semana, m: min, d, l, lugarDe };
}
export function anexoSesion(S, op = {}) {
  const x = candidatosSesion(S, op);
  return x ? comprimir(x, { n: op.n || 4, todos: op.todos !== false }) : undefined;
}

// ── Lo que llega del otro móvil: datos no fiables, forma estricta, tamaños acotados ──
const esObjeto = x => !!x && typeof x === 'object' && !Array.isArray(x);
const leerTramo = t => {
  if (typeof t !== 'string' || t.length > MAX_LEER * 2 || t.length % 2 || !/^[0-9a-z]*$/.test(t)) return [];
  const out = [];
  for (let i = 0; i < t.length; i += 2) {
    const n = B36.indexOf(t[i]) * 36 + B36.indexOf(t[i + 1]);
    const id = IDS[n];
    if (id && ID.test(id) && ex(id) && !out.includes(id)) out.push(id);
  }
  return out;
};
// Devuelve la forma de dentro ({ v, semana, m, d: { diaSemana: tipo }, l: { lugar: { c, músculo: [ids] } } }) o null.
export function normalizarAnexoSesion(x) {
  if (!esObjeto(x) || x.v !== 1 || x.k !== CLAVE_CATALOGO || typeof x.semana !== 'string' || !SEMANA.test(x.semana) || !MINUTOS.includes(x.m)) return null;
  if (typeof x.d !== 'string' || !/^[a-j-]{7}$/.test(x.d)) return null;
  const d = {};
  for (let k = 1; k <= 7; k++) { const i = LETRA.indexOf(x.d[k - 1]); if (i >= 0) d[k] = TIPOS[i]; }
  const l = {};
  if (esObjeto(x.l)) {
    ORDEN_LUGARES.forEach(lugar => {
      const y = x.l[lugar];
      if (typeof y !== 'string' || y.length > 200) return;
      const partes = y.split('.');
      const out = {};
      tramos(lugar).forEach((m, i) => { const v = leerTramo(partes[i]); if (v.length) out[m] = v; });
      l[lugar] = out;
    });
  }
  // n: los días comunes en que este móvil ya probó el esqueleto y no pudo mantenerlo (sus límites quitaron los comunes):
  // ese día no hay sesión juntos para ninguno de los dos, así la línea no la dice solo uno.
  const n = typeof x.n === 'string' && /^[1-7]{1,7}$/.test(x.n) ? [...new Set(x.n.split('').map(Number))] : [];
  return { v: 1, semana: x.semana, m: x.m, d, l, ...(n.length ? { n } : {}) };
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
// Un hueco: el ejercicio de los dos si hay alguno que valga a los dos (el menos repetido en la semana y, a igualdad, el
// mejor por el catálogo: notaNeutra o el orden del cardio del lugar; luego el id). Si no hay ninguno, el hueco queda
// sin ejercicio común y cada móvil pone su variante (con sus gustos). Nunca dos veces el mismo ejercicio en un día.
function elegir(cp, cq, m, enDia, usos, lugar) {
  const inter = cp.filter(id => cq.includes(id) && !enDia.has(id));
  const valor = id => (m === 'c' ? -((CARDIO_LUGAR[lugar] || []).indexOf(id) + 1 || 99) : notaNeutra(m, id));
  const id = inter.sort((x, y) => (usos[x] || 0) - (usos[y] || 0) || valor(y) - valor(x) || x.localeCompare(y))[0] || null;
  if (id) { enDia.add(id); usos[id] = (usos[id] || 0) + 1; }
  return id;
}
// a, b: { quien (huella del móvil, 32 hex), sesion (su anexo) }, en cualquier orden. comun: la semana común
// (semanaComun). Devuelve { semana, quien: [menor, mayor], dias: [{ diaSemana, lugar, tipo, minutos,
// huecos: [{ m, id: común | null }], cardio: común | null }], huella } o null si falta algo (p. ej.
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
  const usos = {};
  const dias = [];
  const ordenados = comun.dias.filter(d => d && Number.isInteger(d.diaSemana) && ORDEN_LUGARES.includes(d.lugar)).slice().sort((x, y) => x.diaSemana - y.diaSemana);
  for (const { diaSemana, lugar } of ordenados) {
    const tipo = tipoComun(P.x.d[diaSemana], Q.x.d[diaSemana], lugar);
    if (!tipo || (P.x.n || []).includes(diaSemana) || (Q.x.n || []).includes(diaSemana)) continue;
    const lp = P.x.l[lugar] || {}, lq = Q.x.l[lugar] || {};
    const enDia = new Set();
    // Los huecos de su plantilla, en su orden, con el core al final (como elegirPrincipales).
    const hs = huecosDia(tipo, comun.semana);
    const orden = [...hs.filter(m => m !== 'core'), ...hs.filter(m => m === 'core')];
    const huecos = orden.map(m => ({ m, id: elegir(lp[m] || [], lq[m] || [], m, enDia, usos, lugar) }));
    const cardio = elegir(lp.c || [], lq.c || [], 'c', new Set(), {}, lugar);
    dias.push({ diaSemana, lugar, tipo, minutos, huecos, cardio });
  }
  const out = { semana: comun.semana, quien: [P.q, Q.q], dias };
  return { ...out, huella: huella(out) };
}

// La parte de este móvil: { diaSemana: { lugar, tipo, minutos, huecos: [{ m, id, comun }], cardio, h } }. `h` es la
// huella de lo que le toca a él (si solo cambia lo de la pareja, su día no se rehace).
export function miEsqueleto(esq, quien) {
  if (!esq || !Array.isArray(esq.dias) || !Array.isArray(esq.quien) || !esq.quien.includes(quien)) return {};
  const out = {};
  esq.dias.forEach(d => {
    const huecos = d.huecos.map(x => ({ m: x.m, id: x.id || null, comun: !!x.id }));
    // Con menos de 2 ejercicios en común no es sesión juntos: solo día y sitio (lo mismo en los dos móviles).
    if (huecos.filter(x => x.comun).length < MIN_COMUNES) return;
    const base = { lugar: d.lugar, tipo: d.tipo, minutos: d.minutos, huecos, cardio: d.cardio || null };
    out[d.diaSemana] = { ...base, h: huella(base) };
  });
  return out;
}
export const MIN_COMUNES = 2;
// ¿Sigue siendo sesión juntos un día con estos ejercicios? (C-JUNTOS-11) Al menos 2 de los comunes del esqueleto, y
// al menos la mitad de los que el día tenía al montarse (puestos: si no se sabe, los del esqueleto que lleva).
export function comunesEn(ejercicios, mio) {
  if (!mio || !Array.isArray(mio.huecos)) return 0;
  const comunes = new Set(mio.huecos.filter(h => h.comun && h.id).map(h => h.id));
  return (ejercicios || []).filter(x => x && x.rol === 'principal' && comunes.has(x.id)).length;
}
export function sigueJuntos(ejercicios, mio, puestos) {
  const hay = comunesEn(ejercicios, mio);
  return hay >= MIN_COMUNES && hay * 2 >= (puestos == null ? hay : puestos);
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
