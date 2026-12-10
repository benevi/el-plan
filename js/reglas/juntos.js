// Reglas · entrenar juntos (decisión de Víctor del 09-12-2026, docs/criterio.md § 24, C-JUNTOS-1 a C-JUNTOS-9).
// La semana común de una pareja: los días que coinciden, el mismo día y en el mismo lugar. Es una función PURA y
// determinista: las dos apps la calculan con las mismas entradas (las dos disponibilidades y la semana) y sacan lo
// mismo, así que no hace falta un «líder» y da igual quién sincronice primero (C-JUNTOS-3).
//
// Disponibilidad de una persona (lo único que se comparte, cifrado; C-JUNTOS-2): nada de salud, pesos, nombres ni
// sesiones.
// { v: 1, semana: 'YYYY-Www', dias: [1..7], lugares: { '1': ['gym', 'piscina'], … },   // lugares posibles de cada día
//   piscina: n,                 // días de piscina que pide su reparto (C-REP-6) para sus días
//   fijos: { '1': 'gym' },      // días que ya ha entrenado esta semana, con el lugar donde lo hizo
//   base: { dias, lugares: [..], piscina },   // su semana de siempre, por si la otra persona aún no ha hecho esta
//   quien: '<32 hex>' }         // huella de quién es (sin el nombre); solo para elegir su hueco en el servidor
// Una restricción de lugar (p. ej. la piscina vetada por C-AYUDA-6) va como ausencia: ese lugar no está en su lista,
// sin decir por qué.
import { LUGARES } from '../datos/constantes.js';

export const ORDEN_LUGARES = ['gym', 'piscina', 'casa', 'calle'].filter(l => LUGARES[l]);
const SEMANA = /^\d{4}-W\d{2}$/;
const esDia = d => Number.isInteger(d) && d >= 1 && d <= 7;
const lugarOk = l => typeof l === 'string' && ORDEN_LUGARES.includes(l);
const lugaresOk = l => (Array.isArray(l) ? ORDEN_LUGARES.filter(x => l.includes(x)) : []);
const diasOk = l => (Array.isArray(l) ? [...new Set(l.filter(esDia))].sort((a, b) => a - b) : []);
const entero = (n, min, max) => (Number.isInteger(n) && n >= min && n <= max ? n : 0);

// Lo que llega del móvil de la pareja se trata como datos no fiables: forma estricta, sin claves desconocidas.
export function normalizarDisponibilidad(x) {
  if (!x || typeof x !== 'object' || x.v !== 1 || typeof x.semana !== 'string' || !SEMANA.test(x.semana)) return null;
  const dias = diasOk(x.dias);
  const lugares = {};
  const fuente = x.lugares && typeof x.lugares === 'object' && !Array.isArray(x.lugares) ? x.lugares : {};
  dias.forEach(d => { lugares[d] = lugaresOk(fuente[d]); });
  const fijos = {};
  if (x.fijos && typeof x.fijos === 'object' && !Array.isArray(x.fijos)) {
    for (const [k, v] of Object.entries(x.fijos)) { const d = +k; if (String(d) === k && esDia(d) && lugarOk(v)) fijos[d] = v; }
  }
  const out = { v: 1, semana: x.semana, dias, lugares, piscina: entero(x.piscina, 0, 7), fijos };
  if (x.base && typeof x.base === 'object') {
    const b = { dias: diasOk(x.base.dias), lugares: lugaresOk(x.base.lugares), piscina: entero(x.base.piscina, 0, 7) };
    if (b.dias.length && b.lugares.length) out.base = b;
  }
  if (typeof x.quien === 'string' && /^[0-9a-f]{32}$/.test(x.quien)) out.quien = x.quien;
  return out;
}

// La disponibilidad que vale para una semana: la de esa semana o, si la persona aún no ha preparado esta (abrió la
// app la semana pasada, o va con otra hora), su semana de siempre, sin días fijos y marcada como supuesta
// (C-JUNTOS-7).
export function disponibilidadDe(doc, semana) {
  const x = normalizarDisponibilidad(doc);
  if (!x) return null;
  if (x.semana === semana) return { dias: x.dias, lugares: x.lugares, piscina: x.piscina, fijos: x.fijos, supuesta: false };
  if (!x.base) return null;
  const lugares = {};
  x.base.dias.forEach(d => { lugares[d] = x.base.lugares.slice(); });
  return { dias: x.base.dias, lugares, piscina: x.base.piscina, fijos: {}, supuesta: true };
}

// Huella corta (djb2 en base 36) de lo que importa de la semana común.
export function huella(v) {
  const t = JSON.stringify(v);
  let n = 5381;
  for (let i = 0; i < t.length; i++) n = ((n * 33) ^ t.charCodeAt(i)) >>> 0;
  return n.toString(36);
}

// Elige `q` de los índices `libres` (sobre `n` días comunes) lo más repartidos posible: el ideal del j-ésimo es el
// (j+1)·(n+1)/(q+1)-ésimo día (con 3 días y 1 de piscina, el del medio: gimnasio, piscina, gimnasio). A igual
// distancia, el más tardío (la piscina mejor detrás de un día de fuerza, C-REP-6). Determinista.
function repartir(libres, n, q) {
  const elegidos = [];
  for (let j = 0; j < q; j++) {
    const ideal = ((j + 1) * (n + 1)) / (q + 1) - 1;
    const c = libres.filter(i => !elegidos.includes(i)).sort((a, b) => Math.abs(a - ideal) - Math.abs(b - ideal) || b - a)[0];
    if (c == null) break;
    elegidos.push(c);
  }
  return elegidos;
}

// ── La semana común (C-JUNTOS-3 a C-JUNTOS-6) ──
// a, b: las dos disponibilidades (de cualquiera de los dos móviles, en cualquier orden). semana: 'YYYY-Www'.
// Devuelve { semana, dias: [{ diaSemana, lugar }], avisos: [{ diaSemana, motivo: 'sinLugar' | 'hecho' }],
// supuesta (alguna disponibilidad es la de siempre), huella }. Simétrica: f(a, b) = f(b, a).
export function semanaComun(a, b, semana) {
  const A = disponibilidadDe(a, semana), B = disponibilidadDe(b, semana);
  if (!A || !B) return conHuella({ semana, dias: [], avisos: [], supuesta: false });
  const comunes = A.dias.filter(d => B.dias.includes(d));
  const cands = [], avisos = [];
  for (const d of comunes) {
    const la = A.lugares[d] || [], lb = B.lugares[d] || [];
    const inter = ORDEN_LUGARES.filter(l => la.includes(l) && lb.includes(l));
    const fa = A.fijos[d], fb = B.fijos[d];
    // Uno (o los dos) ya ha entrenado ese día (C-JUNTOS-6): manda donde lo hizo, si el otro puede ir allí; si los
    // dos entrenaron en sitios distintos, o el otro no puede ir, ese día ya no es común.
    if (fa && fb && fa !== fb) { avisos.push({ diaSemana: d, motivo: 'hecho' }); continue; }
    const f = fa || fb;
    if (f) {
      if ((fa ? lb : la).includes(f)) cands.push({ d, inter: [f], fijo: f });
      else avisos.push({ diaSemana: d, motivo: 'hecho' });
      continue;
    }
    // Sin ningún lugar que valga a los dos (C-JUNTOS-5): no es común; cada uno va donde le toque y se avisa.
    if (!inter.length) { avisos.push({ diaSemana: d, motivo: 'sinLugar' }); continue; }
    cands.push({ d, inter, fijo: null });
  }
  // Días de piscina (C-JUNTOS-4, C-REP-6): los que pida el que más pide, como mucho la mitad de los días comunes
  // (así el que no la pide conserva sus días de fuerza; sus días de más los reparte su propio plan). Un día en que
  // la piscina es lo único que vale a los dos es de piscina siempre.
  const n = cands.length;
  const seco = c => c.inter.filter(l => l !== 'piscina');
  const forzada = cands.filter(c => !c.fijo && !seco(c).length);
  const yaPiscina = cands.filter(c => c.fijo === 'piscina').length + forzada.length;
  const objetivo = Math.min(Math.max(A.piscina, B.piscina), Math.floor(n / 2));
  const libres = cands.map((c, i) => (!c.fijo && c.inter.includes('piscina') && seco(c).length ? i : -1)).filter(i => i >= 0);
  const conPiscina = new Set(repartir(libres, n, Math.max(0, objetivo - yaPiscina)));
  const dias = cands.map((c, i) => ({ diaSemana: c.d, lugar: c.fijo || (conPiscina.has(i) || !seco(c).length ? 'piscina' : seco(c)[0]) }));
  return conHuella({ semana, dias, avisos, supuesta: A.supuesta || B.supuesta });
}
const conHuella = c => ({ ...c, huella: huella([c.semana, c.dias.map(d => [d.diaSemana, d.lugar]), c.avisos.map(a => [a.diaSemana, a.motivo])]) });

// { diaSemana: lugar } de los días comunes (solo de esos días).
export const fijosDe = (comun, dias = null) => Object.fromEntries(((comun && comun.dias) || [])
  .filter(d => !dias || dias.includes(d.diaSemana)).map(d => [d.diaSemana, d.lugar]));
