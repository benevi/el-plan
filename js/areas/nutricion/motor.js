// Área NUTRICIÓN · motor por reglas (sin IA): menú semanal, cambiar un plato y lista de la compra
// (docs/nutricion.md, C-NUT-MENU, C-NUT-FREC, C-NUT-VAR, C-NUT-CAMBIO y C-NUT-COMPRA).
//
// Determinista: con la misma semana, semilla, objetivo y preferencias sale el mismo menú (las pruebas lo usan);
// cambia de una semana a otra porque la semana entra en la semilla y lo de la semana anterior se evita.
//
// Forma del menú (la guarda S.nutricion.menu; ver js/areas/nutricion/forma.js):
// { semana 'YYYY-Www', creado ISO, semilla, comidas: ['desayuno', 'comida', 'merienda', 'cena'],
//   objetivo: { kcal, proteina, grasa, hidratos },
//   dias: [7 × { desayuno: { platos: [{ r: idReceta, f: factor }], extras: [{ c: idComplemento, k: unidades }] }, … }] }
// Los gramos no se guardan: salen de la receta, el factor y las preferencias (recetario.js: plato(), extra()).

import { RECETAS, COMPLEMENTOS } from '../../datos/recetas.js';
import { ALIMENTOS, SECCIONES } from '../../datos/alimentos.js';
import { semanaISO } from '../../nucleo/modelo.js';
import {
  receta, plato, extra, macros, frutaVerdura, adaptarReceta, adaptarComplemento, categoria, familia, gruposReceta,
  prefsNormales, acotarFactor, FACTOR_MIN, FACTOR_MAX,
} from './recetario.js';
import { REPARTO, TIPO_COMIDA, datosNutricion, objetivosDiarios } from './energia.js';

// ── Azar con semilla ──
function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function azar(semilla) {
  let a = typeof semilla === 'number' ? semilla >>> 0 : hash(String(semilla));
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function barajar(lista, rnd) {
  const a = lista.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// ── Estación (C-NUT-VAR-4: platos de temporada) ──
export function lunesDe(semana) {
  const [a, w] = semana.split('-W').map(Number);
  const j4 = new Date(Date.UTC(a, 0, 4));
  const lunes = new Date(j4.getTime() - ((j4.getUTCDay() + 6) % 7) * 864e5);
  return new Date(lunes.getTime() + (w - 1) * 7 * 864e5);
}
export function estacion(semana) {
  const m = lunesDe(semana).getUTCMonth() + 1;
  return m === 12 || m <= 2 ? 'invierno' : m <= 5 ? 'primavera' : m <= 8 ? 'verano' : 'otono';
}

// ── Reglas de la semana ──
// C-NUT-FREC-1: frecuencias. Las cuentan resumenSemana() y las pruebas.
export const FRECUENCIA = { legumbre: [3, 4], pescado: [3, 4], azul: [1, 2], carneRoja: [0, 2], procesada: [0, 3], huevoDia: 1 };
const CLASE = { 'pescado-blanco': 'mar', 'pescado-azul': 'mar', marisco: 'mar' };
const clase = cat => (cat ? CLASE[cat] || cat : null);
const esPescado = g => g.includes('pescado-blanco') || g.includes('pescado-azul') || g.includes('marisco');
const BEBIDAS = ['leche-semi', 'leche-sin-lactosa', 'bebida-soja', 'bebida-avena', 'kefir'];

// Preferencias del motor a partir de S.nutricion y la seguridad (embarazo o lactancia).
export function preferencias(nut = {}, objetivo = null) {
  const seg = objetivo && objetivo.seguridad ? objetivo.seguridad.motivos : [];
  return {
    ...prefsNormales({ ...nut, embarazo: seg.includes('embarazo') || seg.includes('lactancia') }),
    gustos: nut.gustos && typeof nut.gustos === 'object' ? nut.gustos : {},
    comidas: [3, 4, 5].includes(nut.comidas) ? nut.comidas : 4,
  };
}
const rechazada = (id, gustos) => gustos[id] === 'rechazo' || gustos[id] === 'nogusta';

// Candidatas de cada tipo de comida con estas preferencias: { rec, ad (ingredientes adaptados), m (macros a f = 1),
// cat, fam, grupos, bebida }.
function candidatas(p) {
  const out = { desayuno: [], merienda: [], comida: [], cena: [] };
  for (const rec of RECETAS) {
    if (rechazada(rec.id, p.gustos)) continue;
    const ad = adaptarReceta(rec, p);
    if (!ad) continue;
    const info = {
      rec, m: macros(ad.i), cat: categoria(rec), fam: familia(rec, ad.i), grupos: gruposReceta(rec, ad.i),
      bebida: ad.i.some(([id]) => BEBIDAS.includes(id)), huevo: ad.i.some(([id]) => id === 'huevo'),
    };
    for (const c of rec.c) out[c].push(info);
  }
  return out;
}
const complementosVale = p => COMPLEMENTOS.filter(c => adaptarComplemento(c, p));

// C-NUT-FREC-2: reparto de categorías de proteína entre las 14 comidas y cenas de la semana.
function cuotas(p, rnd, disp) {
  let q;
  if (p.dieta === 'vegana') q = { legumbre: 7, soja: 5, seitan: 2 };
  else if (p.dieta === 'vegetariana') q = { legumbre: 5, huevo: 3, queso: 3, soja: 3 };
  else {
    const L = 3 + (rnd() < 0.5 ? 1 : 0), F = 3 + (rnd() < 0.5 ? 1 : 0), A = 1 + (rnd() < 0.5 ? 1 : 0), Mar = rnd() < 0.4 ? 1 : 0, R = 1 + (rnd() < 0.5 ? 1 : 0), H = 2;
    q = { legumbre: L, 'pescado-azul': A, marisco: Mar, 'pescado-blanco': F - A - Mar, 'carne-roja': R, huevo: H, ave: 14 - L - F - R - H };
  }
  // Lo que no hay con estas preferencias pasa a otras categorías (C-NUT-FREC-3).
  const orden = ['legumbre', 'ave', 'huevo', 'pescado-blanco', 'pescado-azul', 'soja', 'queso', 'marisco', 'seitan', 'carne-roja', 'procesada'];
  let resto = 0;
  for (const k of Object.keys(q)) { const n = Math.min(q[k], disp[k] || 0); resto += q[k] - n; q[k] = n; }
  for (const k of orden) {
    if (!resto) break;
    if (k === 'carne-roja' && p.dieta === 'omnivora') { const extra = Math.min(resto, FRECUENCIA.carneRoja[1] - (q[k] || 0), (disp[k] || 0) - (q[k] || 0)); if (extra > 0) { q[k] = (q[k] || 0) + extra; resto -= extra; } continue; }
    const libre = (disp[k] || 0) - (q[k] || 0);
    const n = Math.max(0, Math.min(resto, libre));
    if (n) { q[k] = (q[k] || 0) + n; resto -= n; }
  }
  const fichas = Object.entries(q).flatMap(([k, n]) => Array(n).fill(k));
  while (fichas.length < 14) fichas.push(null); // sin categoría: cualquiera que no rompa las reglas
  return fichas;
}

// Coloca las fichas en los días: legumbres preferiblemente a mediodía, nunca la misma clase en la comida y la cena
// del mismo día, y solo donde hay platos de esa categoría para esa comida.
function colocar(fichas, rnd, hay) {
  let mejor = null, peor = Infinity;
  for (let intento = 0; intento < 400 && peor > 0; intento++) {
    const b = barajar(fichas, rnd);
    const leg = b.filter(x => x === 'legumbre'), otras = b.filter(x => x !== 'legumbre');
    const comidas = Array(7).fill(undefined), cenas = Array(7).fill(undefined);
    const dias = barajar([0, 1, 2, 3, 4, 5, 6], rnd);
    leg.forEach((x, i) => { if (i < 7) comidas[dias[i]] = x; else otras.push(x); });
    const resto = barajar(otras, rnd);
    for (let d = 0; d < 7; d++) if (comidas[d] === undefined) comidas[d] = resto.pop();
    for (let d = 0; d < 7; d++) cenas[d] = resto.pop();
    let mal = 0;
    for (let d = 0; d < 7; d++) {
      if (comidas[d] && cenas[d] && clase(comidas[d]) === clase(cenas[d])) mal += 2;
      if (comidas[d] && !hay('comida', comidas[d])) mal += 3;
      if (cenas[d] && !hay('cena', cenas[d])) mal += 3;
    }
    if (mal < peor) { peor = mal; mejor = { comidas, cenas }; }
  }
  return mejor;
}

// ── Elegir los platos de una comida ──
const r2 = x => Math.round(x * 100) / 100;
const error = (k, p, tk, tp) => Math.abs(k - tk) / tk + 1.3 * Math.abs(p - tp) / Math.max(1, tp);
const FACTORES = [];
for (let f = FACTOR_MIN; f <= FACTOR_MAX + 1e-9; f += 0.2) FACTORES.push(r2(f));

// Mejor factor (o par de factores) para acercarse a (tk, tp) con unos macros fijos `fijo` (bebida, postre).
function ajustar(opcion, tk, tp, fijo) {
  if (opcion.length === 1) {
    const m = opcion[0].m;
    const f = acotarFactor((tk - fijo.kcal) / Math.max(1, m.kcal));
    const k = fijo.kcal + m.kcal * f, p = fijo.p + m.p * f;
    return { fs: [f], k, p, e: error(k, p, tk, tp) };
  }
  const [a, b] = opcion.map(o => o.m);
  let mejor = null;
  for (const fa of FACTORES) {
    for (const fb of FACTORES) {
      const k = fijo.kcal + a.kcal * fa + b.kcal * fb, p = fijo.p + a.p * fa + b.p * fb, e = error(k, p, tk, tp);
      if (!mejor || e < mejor.e) mejor = { fs: [fa, fb], k, p, e };
    }
  }
  return mejor;
}

function nuevoMenuVacio(comidas) {
  return Array.from({ length: 7 }, () => Object.fromEntries(comidas.map(c => [c, { platos: [], extras: [] }])));
}

// Macros de una comida y de un día ya montados.
export function macrosComida(cm, p) {
  const lista = [];
  for (const x of cm.platos) { const pl = plato(x, p); if (pl) lista.push(...pl.i); }
  for (const x of cm.extras) { const ex = extra(x, p); if (ex) lista.push(...ex.i); }
  return { ...macros(lista), fv: frutaVerdura(lista), lista };
}
export function resumenDia(dia, p) {
  const t = { kcal: 0, p: 0, h: 0, g: 0, f: 0, fv: 0 };
  for (const cm of Object.values(dia)) { const m = macrosComida(cm, p); for (const k of Object.keys(t)) t[k] += m[k]; }
  for (const k of ['p', 'h', 'g', 'f']) t[k] = Math.round(t[k] * 10) / 10;
  return t;
}

// Ajuste fino de un día (C-NUT-MENU-4): mover los factores en pasos de 0,05 y añadir o quitar complementos hasta
// acercarse a la energía y la proteína del día. Nunca toca la bebida ni el postre que ya estaban.
function afinar(dia, comidas, p, obj, compl, conHuevo) {
  const tk = obj.kcal, tp = obj.proteina;
  // Penaliza sobre todo lo que se sale de una banda interior (±4 % de energía, ±7 % de proteína) y poco lo de dentro,
  // para que nunca se sacrifique una cifra por clavar la otra; cada complemento añadido cuesta un poco.
  const fuera = (x, b) => Math.max(0, Math.abs(x) - b);
  const E = d => {
    const r = resumenDia(d, p); const dk = (r.kcal - tk) / tk, dp = (r.p - tp) / tp;
    return fuera(dk, 0.04) ** 2 + fuera(dp, 0.07) ** 2 + 0.05 * (dk * dk + dp * dp) + 0.00002 * Object.values(d).reduce((s, cm) => s + cm.extras.filter(x => x.añadido).length, 0);
  };
  const usosDia = (d, id) => Object.values(d).reduce((s, cm) => s + cm.extras.filter(x => x.c === id).reduce((t, x) => t + x.k, 0), 0);
  let actual = E(dia);
  for (let it = 0; it < 40; it++) {
    let mejor = null;
    const probar = cambio => { const copia = clonarDia(dia); cambio(copia); const e = E(copia); if (e < actual - 1e-7 && (!mejor || e < mejor.e)) mejor = { e, copia }; };
    for (const c of comidas) {
      const cm = dia[c];
      cm.platos.forEach((x, i) => {
        for (const d of [-0.2, -0.1, -0.05, 0.05, 0.1, 0.2]) {
          const f = r2(x.f + d);
          if (f >= FACTOR_MIN - 1e-9 && f <= FACTOR_MAX + 1e-9) probar(dd => { dd[c].platos[i].f = f; });
        }
      });
      cm.extras.forEach((x, i) => {
        if (!x.añadido) return;
        probar(dd => { dd[c].extras.splice(i, 1); });
        const def = compl.find(k => k.id === x.c);
        if (def && x.k < def.max && usosDia(dia, x.c) < (POR_DIA[x.c] || 9)) probar(dd => { dd[c].extras[i].k = x.k + 1; });
      });
      if (cm.extras.filter(x => x.añadido).length < 3) {
        for (const k of compl) {
          if (!k.c.includes(TIPO_COMIDA[c]) || cm.extras.some(x => x.c === k.id) || usosDia(dia, k.id) >= (POR_DIA[k.id] || 9)) continue;
          if (k.tipo === 'fruta' && cm.extras.some(x => (compl.find(y => y.id === x.c) || {}).tipo === 'fruta')) continue; // una fruta por comida
          if (k.id === 'huevo-duro' && conHuevo(dia)) continue; // C-NUT-FREC-1: como mucho un plato con huevo al día
          probar(dd => { dd[c].extras.push({ c: k.id, k: 1, añadido: true }); });
        }
      }
    }
    if (!mejor) break;
    dia = mejor.copia; actual = mejor.e;
  }
  return dia;
}
// Complementos que no se repiten en el mismo día (como mucho esas unidades al día).
const POR_DIA = { 'medio-aguacate': 1, 'frutos-secos': 1, 'huevo-duro': 1, 'tortilla-claras': 1, 'aceite-extra': 2 };
// Error relativo del día frente al objetivo.
export function desvio(r, obj) { return { k: (r.kcal - obj.kcal) / obj.kcal, p: (r.p - obj.proteina) / obj.proteina }; }
const clonarDia = d => Object.fromEntries(Object.entries(d).map(([c, cm]) => [c, { platos: cm.platos.map(x => ({ ...x })), extras: cm.extras.map(x => ({ ...x })) }]));

// ── Menú de la semana ──
// ctx: { objetivo (de objetivosDiarios, ok), nutricion (S.nutricion o parecido), semana, semilla, anteriores: [idReceta],
//        persona (opcional: el dueño, para que dos personas no tengan el mismo menú con la misma semilla) }
export function montarSemana(ctx) {
  const obj = ctx.objetivo;
  if (!obj || !obj.ok) throw new Error('Faltan datos para calcular el objetivo del día');
  const p = preferencias(ctx.nutricion || {}, obj);
  const semana = ctx.semana || semanaISO();
  const semilla = Number.isInteger(ctx.semilla) ? ctx.semilla : 0;
  const rnd = azar(`${semana}|${semilla}|${ctx.persona || ''}`);
  const est = estacion(semana);
  const anteriores = new Set(ctx.anteriores || []);
  const reparto = REPARTO[p.comidas];
  const comidas = Object.keys(reparto);
  const cand = candidatas(p);
  const compl = complementosVale(p);
  const bebida = compl.find(k => k.id === 'cafe-con-leche');
  const postre = compl.find(k => k.id === 'fruta-postre');

  // Disponibles por categoría para comidas y cenas (platos únicos y segundos distintos).
  const disp = {};
  const vistos = new Set();
  for (const t of ['comida', 'cena']) for (const x of cand[t]) if (x.rec.pl !== 'primero' && x.cat && !vistos.has(x.rec.id)) { vistos.add(x.rec.id); disp[x.cat] = (disp[x.cat] || 0) + 1; }
  const hay = (t, cat) => cand[t].some(x => x.rec.pl !== 'primero' && x.cat === cat);
  const plan = colocar(cuotas(p, rnd, disp), rnd, hay);
  // Un sesgo por receta para esta semana y semilla: hace que cada semana elija platos distintos entre los que
  // cuadran parecido (C-NUT-VAR-3), sin depender del orden en que se miran.
  const sesgo = new Map(RECETAS.map(r => [r.id, rnd() * 0.6]));

  // Huecos del reparto que quedan después de esta comida (para no pasarse de pescado contando los que vienen).
  const pendientes = (d, c, cumple) => {
    let n = 0;
    for (let i = d; i < 7; i++) for (const t of ['comida', 'cena']) {
      if (i === d && (t === 'comida' || c === 'cena')) continue;
      if (cumple(plan[t === 'comida' ? 'comidas' : 'cenas'][i])) n++;
    }
    return n;
  };
  let usadas = new Map(); // id → veces
  let cuenta = { carneRoja: 0, procesada: 0, pescado: 0, azul: 0 };
  const dias = [];
  const total = { kcal: obj.kcal, p: obj.proteina };
  const complAfinar = compl.filter(k => ['energia', 'proteina', 'fruta'].includes(k.tipo));

  // Un día: elige los platos comida a comida (cada una apunta a lo que falta del día según el reparto) y lo afina.
  const montarDia = (d, ruido) => {
    const dia = nuevoMenuVacio(comidas)[0];
    const us = new Map(usadas), cu = { ...cuenta };
    let hechoK = 0, hechoP = 0, repartoQueda = 1;
    const famsDia = new Set();
    let huevoHoy = false;
    for (const c of comidas) {
      const tipo = TIPO_COMIDA[c];
      const share = reparto[c];
      const tk = Math.max(80, (total.kcal - hechoK) * share / repartoQueda);
      const tp = Math.max(3, (total.p - hechoP) * share / repartoQueda);
      repartoQueda -= share;
      const principal = c === 'comida' || c === 'cena';
      const cat = principal ? plan[c === 'comida' ? 'comidas' : 'cenas'][d] : undefined;
      // Opciones: platos únicos de esa categoría, o primero + segundo (comida y cena).
      const pool = cand[tipo];
      const vale = x => {
        if (principal && x.fam && famsDia.has(x.fam)) return false; // C-NUT-VAR-2
        if (x.huevo && huevoHoy) return false;
        if (x.grupos.includes('carne-roja') && cu.carneRoja >= FRECUENCIA.carneRoja[1]) return false;
        if (!principal && x.cat === 'procesada' && cu.procesada >= FRECUENCIA.procesada[1]) return false;
        // Pescado y azul como mucho 4 y 2 a la semana, salvo en los huecos que el reparto les dio (C-NUT-FREC-1).
        const huecoMar = clase(cat) === 'mar';
        if (principal && !huecoMar && esPescado(x.grupos) && cu.pescado + pendientes(d, c, k => clase(k) === 'mar') >= FRECUENCIA.pescado[1]) return false;
        if (principal && cat !== 'pescado-azul' && x.grupos.includes('pescado-azul') && cu.azul + pendientes(d, c, k => k === 'pescado-azul') >= FRECUENCIA.azul[1]) return false;
        return true;
      };
      const validas = pool.filter(vale);
      const libres = validas.filter(x => !us.has(x.rec.id));
      const base = libres.length ? libres : validas.length ? validas : pool;
      let opciones;
      if (principal) {
        const deCat = x => (cat ? x.cat === cat : true);
        const primeros = base.filter(x => x.rec.pl === 'primero');
        const parejas = segs => segs.flatMap(sg => primeros.filter(pr => !(pr.huevo && sg.huevo)).map(pr => [pr, sg]));
        opciones = [...base.filter(x => x.rec.pl === 'unico' && deCat(x)).map(x => [x]), ...parejas(base.filter(x => x.rec.pl === 'segundo' && deCat(x)))];
        if (!opciones.length) { // nada de esa categoría: cualquiera que no repita la clase del otro plato principal
          const otra = c === 'cena' ? clase(plan.comidas[d]) : clase(plan.cenas[d]);
          const libre = x => x.cat && clase(x.cat) !== otra;
          opciones = [...base.filter(x => x.rec.pl === 'unico' && libre(x)).map(x => [x]), ...parejas(base.filter(x => x.rec.pl === 'segundo' && libre(x)))];
        }
        if (!opciones.length) opciones = pool.filter(x => x.rec.pl === 'unico').map(x => [x]);
      } else {
        opciones = base.filter(x => x.rec.pl === 'unico').map(x => [x]);
      }
      // Lo fijo de esta comida: café con leche en el desayuno sin bebida, fruta de postre en la comida.
      let mejor = null;
      for (const op of opciones) {
        const fijos = [];
        if (c === 'desayuno' && bebida && !op.some(x => x.bebida)) fijos.push({ c: bebida.id, k: 1 });
        if (c === 'comida' && postre) fijos.push({ c: postre.id, k: 1 });
        const fijo = fijos.reduce((s, x) => { const m = extra(x, p).macros; return { kcal: s.kcal + m.kcal, p: s.p + m.p }; }, { kcal: 0, p: 0 });
        const a = ajustar(op, tk, tp, fijo);
        let pen = 0;
        for (const x of op) {
          const id = x.rec.id;
          if (us.has(id)) pen += 2 * us.get(id);
          if (anteriores.has(id)) pen += 0.25; // C-NUT-VAR-3: rotar semanas
          if (x.rec.temp.length && !x.rec.temp.includes(est)) pen += 0.3;
          if (p.gustos[id] === 'gusta') pen -= 0.15;
          pen += sesgo.get(id) || 0;
        }
        const sc = a.e + pen + rnd() * ruido;
        if (!mejor || sc < mejor.s) mejor = { s: sc, op, a, fijos };
      }
      const cm = dia[c];
      mejor.op.forEach((x, i) => {
        cm.platos.push({ r: x.rec.id, f: mejor.a.fs[i] });
        us.set(x.rec.id, (us.get(x.rec.id) || 0) + 1);
        if (x.fam && principal) famsDia.add(x.fam);
        if (x.huevo) huevoHoy = true;
        if (x.grupos.includes('carne-roja')) cu.carneRoja++;
        if (!principal && x.cat === 'procesada') cu.procesada++;
        if (principal && esPescado(x.grupos)) cu.pescado++;
        if (principal && x.grupos.includes('pescado-azul')) cu.azul++;
      });
      cm.extras.push(...mejor.fijos);
      const m = macrosComida(cm, p);
      hechoK += m.kcal; hechoP += m.p;
    }
    const conHuevo = dd => Object.values(dd).some(cm => cm.platos.some(x => { const pl = plato(x, p); return pl && pl.i.some(([id]) => id === 'huevo'); }) || cm.extras.some(x => x.c === 'huevo-duro'));
    const hecho = limpiarMarcas(afinar(dia, comidas, p, obj, complAfinar, conHuevo));
    const dv = desvio(resumenDia(hecho, p), obj);
    return { dia: hecho, us, cu, malo: Math.max(0, Math.abs(dv.k) - 0.06) + Math.max(0, Math.abs(dv.p) - 0.10), dv };
  };

  // C-NUT-MENU-5: si un día se queda lejos del objetivo, se vuelve a montar con otras opciones (hasta 12 intentos) y
  // se queda el más cercano.
  for (let d = 0; d < 7; d++) {
    let mejor = null;
    for (let intento = 0; intento < 12 && !(mejor && mejor.malo === 0); intento++) {
      const x = montarDia(d, 0.5 + intento * 0.4);
      if (!mejor || x.malo < mejor.malo) mejor = x;
    }
    dias.push(mejor.dia); usadas = mejor.us; cuenta = mejor.cu;
  }
  // C-NUT-MENU-6: si con las restricciones no se llega, se dice (nunca se finge que cuadra).
  const avisos = [];
  const fueraDia = dias.filter(dd => { const v = desvio(resumenDia(dd, p), obj); return Math.abs(v.k) > 0.1 || Math.abs(v.p) > 0.15; }).length;
  if (fueraDia) avisos.push(`Con tus preferencias y alergias, ${fueraDia === 1 ? 'un día se queda' : fueraDia + ' días se quedan'} lejos de tu objetivo de energía o de proteína: tómalo como orientación y, si puedes, consúltalo con un dietista-nutricionista.`);
  const repes = [...usadas.values()].filter(n => n > 1).length;
  if (repes) avisos.push(`Con tus preferencias no hay platos para toda la semana sin repetir: ${repes === 1 ? 'se repite uno' : 'se repiten ' + repes}.`);
  return {
    semana, creado: new Date().toISOString(), semilla, comidas,
    objetivo: { kcal: obj.kcal, proteina: obj.proteina, grasa: obj.grasa, hidratos: obj.hidratos },
    dias, ...(avisos.length ? { avisos } : {}),
  };
}
const limpiarMarcas = d => Object.fromEntries(Object.entries(d).map(([c, cm]) => [c, { platos: cm.platos, extras: cm.extras.map(({ c: id, k }) => ({ c: id, k })) }]));

// Atajo desde el estado de la app: objetivo, preferencias y semana. Devuelve { ok, menu, objetivo } o { ok: false, falta }.
export function menuDesdeEstado(S, { semana = semanaISO(), hoy = new Date(), semilla } = {}) {
  const objetivo = objetivosDiarios(datosNutricion(S, hoy));
  if (!objetivo.ok) return { ok: false, falta: objetivo.falta };
  const nut = (S && S.nutricion) || {};
  const anteriores = Array.isArray(nut.recientes) ? nut.recientes : [];
  const persona = S && S.persona && S.persona.nombre ? S.persona.nombre : (S && S.dueño) || '';
  const menu = montarSemana({ objetivo, nutricion: nut, semana, semilla: Number.isInteger(semilla) ? semilla : (nut.semilla || 0), anteriores, persona });
  return { ok: true, menu, objetivo };
}
// Recetas de un menú (para `recientes`, que la semana siguiente las evite).
export const recetasDe = menu => [...new Set(menu.dias.flatMap(d => Object.values(d).flatMap(cm => cm.platos.map(x => x.r))))];

// ── Resumen y frecuencias de la semana ──
export function resumenSemana(menu, p) {
  const dias = menu.dias.map(d => resumenDia(d, p));
  const f = { legumbre: 0, pescado: 0, azul: 0, carneRoja: 0, procesada: 0, huevo: 0 };
  for (const d of menu.dias) {
    for (const [c, cm] of Object.entries(d)) {
      for (const x of cm.platos) {
        const pl = plato(x, p);
        if (!pl) continue;
        const g = gruposReceta(pl.receta, adaptarReceta(pl.receta, p).i);
        const principal = c === 'comida' || c === 'cena';
        if (principal && g.includes('legumbre')) f.legumbre++;
        if (principal && (g.includes('pescado-blanco') || g.includes('pescado-azul') || g.includes('marisco'))) f.pescado++;
        if (principal && g.includes('pescado-azul')) f.azul++;
        if (g.includes('carne-roja')) f.carneRoja++;
        if (!principal && categoria(pl.receta) === 'procesada') f.procesada++;
        if (pl.i.some(([id]) => id === 'huevo')) f.huevo++;
      }
    }
  }
  return { dias, frecuencias: f };
}

// ── Cambiar un plato (C-NUT-CAMBIO) ──
// Alternativas para el plato `idx` de la comida `c` del día `d` (0 = lunes): misma comida y mismo tipo de plato,
// energía parecida (±15 %) con la ración ajustada, proteína parecida (±25 % o ±8 g), sin alérgenos ni platos
// rechazados, sin repetir en la semana ni la proteína del otro plato principal del día, y sin romper las
// frecuencias. Devuelve [{ r, f, kcal, p }] de la más parecida a la menos.
export function alternativas(menu, d, c, idx, nut = {}, objetivo = null) {
  const p = preferencias(nut, objetivo);
  const dia = menu.dias[d];
  const actual = dia && dia[c] && dia[c].platos[idx];
  if (!actual) return [];
  const pl = plato(actual, p);
  const recA = receta(actual.r);
  if (!pl || !recA) return [];
  const tipo = TIPO_COMIDA[c];
  const principal = c === 'comida' || c === 'cena';
  const enSemana = new Set(recetasDe(menu));
  const otra = principal ? dia[c === 'comida' ? 'cena' : 'comida'] : null;
  const famsOtra = new Set((otra ? otra.platos : []).map(x => { const r = receta(x.r); const ad = r && adaptarReceta(r, p); return ad ? familia(r, ad.i) : null; }).filter(Boolean));
  // Huevo: el resto del día sin este plato.
  const huevoResto = Object.entries(dia).some(([cc, cm]) => cm.platos.some((x, i) => !(cc === c && i === idx) && (plato(x, p) || { i: [] }).i.some(([id]) => id === 'huevo')) || cm.extras.some(x => x.c === 'huevo-duro'));
  // Frecuencias de la semana sin este plato.
  const sin = { ...menu, dias: menu.dias.map((dd, i) => (i !== d ? dd : { ...dd, [c]: { ...dd[c], platos: dd[c].platos.filter((_, j) => j !== idx) } })) };
  const fr = resumenSemana(sin, p).frecuencias;
  const gA = gruposReceta(recA, adaptarReceta(recA, p).i);
  const out = [];
  for (const rec of RECETAS) {
    if (rec.id === actual.r || !rec.c.includes(tipo) || rec.pl !== recA.pl || enSemana.has(rec.id) || rechazada(rec.id, p.gustos)) continue;
    const ad = adaptarReceta(rec, p);
    if (!ad) continue;
    const fam = familia(rec, ad.i);
    if (principal && fam && famsOtra.has(fam)) continue;
    const g = gruposReceta(rec, ad.i);
    const tieneHuevo = ad.i.some(([id]) => id === 'huevo');
    if (tieneHuevo && huevoResto) continue;
    if (principal) {
      const pesc = x => x.includes('pescado-blanco') || x.includes('pescado-azul') || x.includes('marisco');
      if (fr.legumbre < FRECUENCIA.legumbre[0] && gA.includes('legumbre') && !g.includes('legumbre')) continue;
      if (fr.pescado < FRECUENCIA.pescado[0] && pesc(gA) && !pesc(g)) continue;
      if (fr.azul < FRECUENCIA.azul[0] && gA.includes('pescado-azul') && !g.includes('pescado-azul')) continue;
    }
    if (g.includes('carne-roja') && fr.carneRoja >= FRECUENCIA.carneRoja[1]) continue;
    if (!principal && categoria(rec) === 'procesada' && fr.procesada >= FRECUENCIA.procesada[1]) continue;
    const m1 = macros(ad.i);
    const f = acotarFactor(pl.macros.kcal / Math.max(1, m1.kcal));
    const x = plato({ r: rec.id, f }, p);
    if (!x) continue;
    const dk = Math.abs(x.macros.kcal - pl.macros.kcal) / Math.max(1, pl.macros.kcal);
    const dp = Math.abs(x.macros.p - pl.macros.p);
    if (dk > 0.15 || (dp > 8 && dp / Math.max(1, pl.macros.p) > 0.25)) continue;
    out.push({ r: rec.id, f, kcal: x.macros.kcal, p: x.macros.p, d: dk + dp / Math.max(10, pl.macros.p) });
  }
  return out.sort((a, b) => a.d - b.d || a.r.localeCompare(b.r)).map(({ d: _, ...x }) => x);
}
// Cambia el plato por la primera alternativa que no esté en `saltar` (las ya vistas, para ir rotando).
// Devuelve { menu (nuevo, sin tocar el de entrada), plato } o null si no hay ninguna.
export function cambiarPlato(menu, d, c, idx, nut = {}, objetivo = null, { saltar = [] } = {}) {
  const alt = alternativas(menu, d, c, idx, nut, objetivo).filter(x => !saltar.includes(x.r));
  if (!alt.length) return null;
  const nuevo = JSON.parse(JSON.stringify(menu));
  nuevo.dias[d][c].platos[idx] = { r: alt[0].r, f: alt[0].f };
  return { menu: nuevo, plato: nuevo.dias[d][c].platos[idx] };
}

// ── Lista de la compra (C-NUT-COMPRA) ──
// Suma los gramos de la semana (o de los días pedidos), los agrupa por secciones y los redondea a unidades de compra.
const plural = u => (/[aeiouáéíóú]$/.test(u) ? u + 's' : /k$/.test(u) ? u + 's' : u + 'es');
const kg = g => (g >= 1000 ? (Math.round(g / 100) / 10).toString().replace('.', ',') + ' kg' : Math.round(g) + ' g');
const litros = ml => (ml >= 1000 ? (Math.round(ml / 100) / 10).toString().replace('.', ',') + ' L' : Math.round(ml) + ' ml');
export function cantidadCompra(id, g) {
  const a = ALIMENTOS[id];
  const { tipo, tam } = a.compra;
  if (tipo === 'bas') return { n: null, unidad: null, texto: a.n };
  if (tipo === 'ud') {
    const n = Math.max(1, Math.ceil(g / tam - 0.15));
    const u = a.udn || 'pieza';
    return { n, unidad: u, texto: `${a.n}: ${n} ${n === 1 ? u : plural(u)} (≈ ${kg(g)})` };
  }
  if (tipo === 'paq') {
    const n = Math.max(1, Math.ceil(g / tam - 0.02));
    const u = a.udn || 'paquete';
    return { n, unidad: u, texto: `${a.n}: ${n} ${n === 1 ? u : plural(u)} de ${kg(tam)} (usas ${kg(g)})` };
  }
  if (tipo === 'ml') {
    const n = Math.max(1, Math.ceil(g / tam - 0.02));
    const u = a.udn || 'brick';
    return { n, unidad: u, texto: `${a.n}: ${n} ${n === 1 ? u : plural(u)} de ${litros(tam)} (usas ${litros(g)})` };
  }
  const total = Math.max(tam, Math.ceil(g / tam) * tam);
  return { n: total, unidad: 'g', texto: `${a.n}: ${kg(total)}` };
}
export function listaCompra(menu, nut = {}, { dias = [0, 1, 2, 3, 4, 5, 6], objetivo = null } = {}) {
  const p = preferencias(nut, objetivo);
  const suma = new Map();
  for (const d of dias) {
    const dia = menu.dias[d];
    if (!dia) continue;
    for (const cm of Object.values(dia)) {
      for (const x of cm.platos) { const pl = plato(x, p); if (pl) pl.i.forEach(([id, g]) => suma.set(id, (suma.get(id) || 0) + g)); }
      for (const x of cm.extras) { const ex = extra(x, p); if (ex) ex.i.forEach(([id, g]) => suma.set(id, (suma.get(id) || 0) + g)); }
    }
  }
  const secciones = Object.keys(SECCIONES).map(s => ({ id: s, nombre: SECCIONES[s], items: [] }));
  const porId = Object.fromEntries(secciones.map(s => [s.id, s]));
  for (const [id, g] of suma) {
    const a = ALIMENTOS[id];
    if (!a || g <= 0 || id === 'agua') continue;
    const sec = a.compra.tipo === 'bas' ? 'basicos' : a.sec;
    porId[sec].items.push({ id, nombre: a.n, gramos: Math.round(g), ...cantidadCompra(id, g) });
  }
  for (const s of secciones) s.items.sort((x, y) => x.nombre.localeCompare(y.nombre, 'es'));
  return { secciones: secciones.filter(s => s.items.length) };
}

// ── Detalle de un plato para las pantallas ──
export function detallePlato(x, nut = {}, objetivo = null) {
  const p = preferencias(nut, objetivo);
  const pl = plato(x, p);
  if (!pl) return null;
  return {
    id: pl.receta.id, nombre: pl.receta.n, tiempo: pl.receta.t, dificultad: pl.receta.dif, pasos: pl.receta.pasos,
    ingredientes: pl.i.map(([id, g]) => ({ id, nombre: ALIMENTOS[id].n, gramos: g, basico: ALIMENTOS[id].compra.tipo === 'bas' })),
    cambios: pl.cambios.map(c => ({ de: ALIMENTOS[c.de].n, a: c.a ? ALIMENTOS[c.a].n : null })),
    macros: pl.macros,
  };
}

// ── Ajustar las raciones a un objetivo nuevo sin cambiar los platos (pantallas: «Ajustar las raciones») ──
// Mismas recetas en los mismos huecos (también las cambiadas a mano): escala los factores a la energía nueva y afina
// cada día como al montarlo (C-NUT-MENU-4), pudiendo quitar, subir o añadir complementos; la bebida del desayuno y la
// fruta de postre se quedan. Devuelve { menu (nuevo, sin tocar el de entrada), fuera: días que no cuadran }.
export function ajustarRaciones(menu, nut = {}, objetivo = null) {
  if (!objetivo || !objetivo.ok) throw new Error('Faltan datos para calcular el objetivo del día');
  const p = preferencias(nut, objetivo);
  const compl = complementosVale(p).filter(k => ['energia', 'proteina', 'fruta'].includes(k.tipo));
  const comidas = menu.comidas;
  const escala = menu.objetivo && menu.objetivo.kcal > 0 ? objetivo.kcal / menu.objetivo.kcal : 1;
  const fijo = (c, id) => (c === 'desayuno' && id === 'cafe-con-leche') || (c === 'comida' && id === 'fruta-postre');
  const conHuevo = dd => Object.values(dd).some(cm => cm.platos.some(x => { const pl = plato(x, p); return pl && pl.i.some(([id]) => id === 'huevo'); }) || cm.extras.some(x => x.c === 'huevo-duro'));
  const dias = menu.dias.map(d => {
    const dia = clonarDia(d);
    for (const c of comidas) {
      if (!dia[c]) dia[c] = { platos: [], extras: [] };
      dia[c].platos.forEach(x => { x.f = acotarFactor(x.f * escala); });
      dia[c].extras.forEach(x => { if (!fijo(c, x.c)) x.añadido = true; });
    }
    return limpiarMarcas(afinar(dia, comidas, p, objetivo, compl, conHuevo));
  });
  const fuera = dias.filter(dd => { const v = desvio(resumenDia(dd, p), objetivo); return Math.abs(v.k) > 0.1 || Math.abs(v.p) > 0.15; }).length;
  const avisos = (menu.avisos || []).filter(t => !/lejos de tu objetivo/.test(t));
  if (fuera) avisos.unshift(`Con tus preferencias y alergias, ${fuera === 1 ? 'un día se queda' : fuera + ' días se quedan'} lejos de tu objetivo de energía o de proteína: tómalo como orientación y, si puedes, consúltalo con un dietista-nutricionista.`);
  const nuevo = { ...menu, objetivo: { kcal: objetivo.kcal, proteina: objetivo.proteina, grasa: objetivo.grasa, hidratos: objetivo.hidratos }, dias };
  delete nuevo.avisos;
  if (avisos.length) nuevo.avisos = avisos;
  return { menu: nuevo, fuera };
}
