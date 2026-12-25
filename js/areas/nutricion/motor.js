// Área NUTRICIÓN · motor por reglas (sin IA): menú semanal, cambiar un plato y lista de la compra
// (docs/nutricion.md, C-NUT-MENU, C-NUT-FREC, C-NUT-VAR, C-NUT-CAMBIO y C-NUT-COMPRA).
//
// Determinista: con la misma semana, semilla, objetivo y preferencias sale el mismo menú (las pruebas lo usan);
// cambia de una semana a otra porque la semana entra en la semilla y lo de la semana anterior se evita.
//
// Forma del menú (la guarda S.nutricion.menu; ver js/areas/nutricion/forma.js):
// { semana 'YYYY-Www', creado ISO, semilla, comidas: ['desayuno', 'comida', 'merienda', 'cena'],
//   objetivo: { kcal, proteina, grasa, hidratos },
//   seg: ['embarazo' | 'hipertension'],   // cuidados con que se montó (C-NUT-SEG-5/7): los aplican también cambiar
//                                          // plato, la lista de la compra y el detalle, sin depender de otro parámetro
//   dias: [7 × { desayuno: { platos: [{ r: idReceta, f: factor }], extras: [{ c: idComplemento, k: unidades }] }, … }],
//   avisos?: [{ tipo: 'seguridad' | 'objetivo' | 'frecuencia' | 'variedad', texto }] }
// Los gramos no se guardan: salen de la receta, el factor y las preferencias (recetario.js: plato(), extra()).
//
// API para las pantallas. Reciben siempre el estado de la app (S); con otra cosa lanzan un TypeError. Los cuidados de
// seguridad salen del estado (perfil.salud y las preguntas de nutrición) y de la marca `seg` del menú, nunca de un
// parámetro opcional.
//   menuDesdeEstado(S) · montarSemana(ctx) · alternativas(menu, d, c, idx, S) · cambiarPlato(…, S)
//   listaCompra(menu, S) · detallePlato(x, S, menu) · resumenDia(dia, p) · resumenSemana(menu, p)
//   Para la IA (parte 3, propuesta.js): candidatas(p) y racionarSemana(ctx, platos), que pone las raciones y los
//   complementos a una semana con los platos ya elegidos, con las mismas reglas que montarSemana.

import { RECETAS, COMPLEMENTOS } from '../../datos/recetas.js';
import { ALIMENTOS, SECCIONES } from '../../datos/alimentos.js';
import { semanaISO } from '../../nucleo/modelo.js';
import {
  receta, complemento, plato, extra, macros, frutaVerdura, adaptarReceta, adaptarComplemento, categoria, familia, gruposReceta, gruposDe,
  prefsNormales, clavePrefs, FACTOR_MIN, FACTOR_MAX, esModa, esMundo, modaVale,
} from './recetario.js';
import { REPARTO, TIPO_COMIDA, datosNutricion, objetivosDiarios, cuidadosDe } from './energia.js';
import { mascaraTupper, enTupper } from './tupper.js';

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
// C-NUT-FREC-1 (AESAN 2022): mínimos y máximos por semana. `carne` es ave, conejo y carne roja en comidas y cenas;
// `procesada` y `huevo` se cuentan por ingrediente en todas las comidas y en los complementos.
export const FRECUENCIA = { legumbre: [4, 7], pescado: [3, 4], azul: [1, 2], carne: [0, 3], carneRoja: [0, 1], procesada: [0, 3], huevo: [3, 4] };
export const PROCESADA_HIPERTENSION = 1; // C-NUT-SEG-7
const CLASE = { 'pescado-blanco': 'mar', 'pescado-azul': 'mar', marisco: 'mar', ave: 'carne', 'carne-roja': 'carne' };
export const clase = cat => (cat ? CLASE[cat] || cat : null);
const esPescado = g => g.includes('pescado-blanco') || g.includes('pescado-azul') || g.includes('marisco');
const esCarne = g => g.includes('ave') || g.includes('carne-roja');
const BEBIDAS = ['leche-semi', 'leche-sin-lactosa', 'bebida-soja', 'bebida-avena', 'kefir'];
const conHuevoLista = lista => lista.some(([id]) => id === 'huevo');
const conProcesada = lista => lista.some(([id]) => (ALIMENTOS[id] || {}).gr === 'procesada');

// Preferencias del motor. `fuente`: el estado (S) o S.nutricion; `contexto`: un objetivo (cuidados) o un menú (seg).
// C-NUT-JUNTOS-10: la versión para los dos de los platos comunes (recetario.adaptarReceta). De un menú guardado
// (`juntos.a`, para sus platos comunes `juntos.f`) o del contexto con que se monta uno (`adJuntos: { s, r }`).
function juntosDe(x) {
  let s = null, r = null;
  if (x.adJuntos && typeof x.adJuntos === 'object') ({ s, r } = x.adJuntos);
  else if (x.juntos && typeof x.juntos === 'object' && x.juntos.a && typeof x.juntos.a === 'object' && Array.isArray(x.juntos.f)) {
    s = x.juntos.a;
    r = x.juntos.f.flatMap(t => String(t).split(/[|,]/)).filter(Boolean);
  }
  if (!s || !Array.isArray(r) || !Object.keys(s).length) return null;
  const limpio = Object.fromEntries(Object.keys(s).sort().map(k => [k, typeof s[k] === 'string' ? s[k] : '']));
  const ids = [...new Set(r)].sort();
  return Object.freeze({ s: Object.freeze(limpio), r: new Set(ids), k: hash(JSON.stringify([limpio, ids])) });
}
export function preferencias(fuente = {}, ...contextos) {
  const esEstado = fuente && typeof fuente === 'object' && ('perfil' in fuente || 'medidas' in fuente);
  const nut = (esEstado ? fuente.nutricion : fuente) || {};
  const cuidados = new Set(esEstado ? cuidadosDe(fuente) : []);
  if (nut.lactancia === true && !esEstado) cuidados.add('embarazo'); // con el estado, cuidadosDe ya lo mira (y el sexo)
  if (nut.renal === true) cuidados.add('renal');
  let juntos = null;
  for (const x of [nut.menu, ...contextos]) {
    if (!x || typeof x !== 'object') continue;
    for (const c of [...(Array.isArray(x.cuidados) ? x.cuidados : []), ...(Array.isArray(x.seg) ? x.seg : [])]) cuidados.add(c);
    juntos = juntosDe(x) || juntos;
  }
  return Object.freeze({
    ...(juntos ? { juntos } : {}),
    ...prefsNormales({ ...nut, embarazo: cuidados.has('embarazo'), hipertension: cuidados.has('hipertension'), renal: cuidados.has('renal') }),
    gustos: nut.gustos && typeof nut.gustos === 'object' ? nut.gustos : {},
    comidas: [3, 4, 5].includes(nut.comidas) ? nut.comidas : 4,
    cuidados: [...cuidados].sort(),
  });
}
// Las funciones de las pantallas reciben siempre el estado de la app (S): los cuidados de seguridad (embarazo,
// tensión alta, riñón) salen de él. Con otra cosa (p. ej. S.nutricion sola) lanzan un error en vez de arriesgarse a
// enseñar jamón serrano en el embarazo (C-NUT-SEG-5).
const esEstadoApp = x => !!x && typeof x === 'object' && ('perfil' in x || 'medidas' in x);
function prefsPantalla(S, menu) {
  if (!esEstadoApp(S)) throw new TypeError('Nutrición: pasa el estado de la app (S), no S.nutricion');
  return preferencias(S, menu);
}
const rechazada = (id, gustos) => gustos[id] === 'rechazo' || gustos[id] === 'nogusta';

// C-NUT-0-3: con todo, el tofu, el tempeh, el seitán, el edamame y lo de soja son la excepción (como mucho un plato a
// la semana); en la dieta vegetariana y la vegana, lo de siempre. Se mira la receta tal cual (un cambio por la
// lactosa, p. ej. leche por bebida de soja, no la convierte en un plato de soja).
export const ALIMENTOS_SOJA = new Set(['tofu', 'tempeh', 'seitan', 'edamame', 'yogur-soja']); // la bebida de soja, no: es la leche de quien no la toma
export const MAX_SOJA_OMNIVORA = 1;
export const esDeSoja = rec => rec.i.some(([id]) => ALIMENTOS_SOJA.has(id));
// C-NUT-REC-5 (decisión de Víctor del 20-12-2026): la cocina del mundo (texmex, china, tailandesa, francesa,
// japonesa), solo el fin de semana: sábado y domingo (días 5 y 6 del menú, que empieza el lunes), como mucho un plato
// al día y dos a la semana. La italiana sencilla es de casa y sale cualquier día.
export const DIAS_MUNDO = Object.freeze([5, 6]);
export const MAX_MUNDO_DIA = 1, MAX_MUNDO_SEMANA = 2;
// ¿Cabe un plato del mundo el día `d` con `enDia` platos del mundo ese día y `enSemana` en la semana (sin contarlo)?
export const mundoCabe = (d, enDia, enSemana) => DIAS_MUNDO.includes(d) && enDia < MAX_MUNDO_DIA && enSemana < MAX_MUNDO_SEMANA;
// ¿Rompe el menú la cercanía (C-NUT-REC-4 y 5)? Un plato «de moda» sin la dieta vegana, o uno del mundo entre semana
// o por encima de los topes. Un menú guardado antes de esta regla se rehace (pantallas: estadoMenu).
export function fueraDeCercania(menu, p) {
  if (!menu || !Array.isArray(menu.dias)) return false;
  let semana = 0;
  for (let d = 0; d < menu.dias.length; d++) {
    let dia = 0;
    for (const cm of Object.values(menu.dias[d] || {})) {
      for (const x of (cm && cm.platos) || []) {
        const rec = receta(x.r);
        if (!rec) continue;
        if (esModa(rec) && !modaVale(p)) return true;
        if (esMundo(rec)) { if (!mundoCabe(d, dia, semana)) return true; dia++; semana++; }
      }
      // Y los complementos «de moda» (skyr, yogur de soja, edamame, tofu) donde no valen.
      for (const x of (cm && cm.extras) || []) { const k = complemento(x.c); if (k && esModa(k) && !modaVale(p)) return true; }
    }
  }
  return false;
}
// C-NUT-TUPPER-2 y 3: ¿la cena del día d no se lleva bien en tupper (algún plato o complemento)? La marca «Cena en
// tupper» no sale entonces, y el aviso de variedad lo dice (avisosDe).
export function cenaNoApta(menu, d) {
  const cm = menu && menu.dias && menu.dias[d] && menu.dias[d].cena;
  if (!cm) return false;
  return cm.platos.some(x => { const r = receta(x.r); return r && r.tupper !== true; }) || cm.extras.some(x => { const k = complemento(x.c); return k && k.tupper === false; });
}
// C-NUT-COMPRA-3: ingredientes que se compran en un envase y de los que el plato usa poco (menos de un tercio): si no
// están ya abiertos en la semana, el plato cuenta un poco en contra; si lo están, un poco a favor (se aprovechan).
const envasesDe = lista => lista.filter(([id, g]) => { const a = ALIMENTOS[id]; return a && ['paq', 'ml'].includes(a.compra.tipo) && !a.casa && g < a.compra.tam / 3; }).map(([id]) => id);

// Candidatas de cada tipo de comida con estas preferencias (sin alérgenos, dieta, «no lo quiero», cuidados ni platos
// rechazados: C-NUT-ALER-2, C-NUT-SEG-5/7, C-NUT-VAR-5). Son también los únicos platos que puede elegir la IA.
// Lo «de moda» (C-NUT-REC-4) solo con la dieta vegana; `todas`: sin ese filtro (la intersección del menú para los
// dos, que ya viene filtrada por cada móvil).
export function candidatas(p, { todas = false } = {}) {
  const out = { desayuno: [], merienda: [], comida: [], cena: [] };
  const conModa = todas || modaVale(p);
  for (const rec of RECETAS) {
    if (rechazada(rec.id, p.gustos)) continue;
    const moda = esModa(rec);
    if (moda && !conModa) continue;
    const ad = adaptarReceta(rec, p);
    if (!ad) continue;
    const info = {
      rec, m: macros(ad.i), cat: categoria(rec), fam: familia(rec, ad.i), grupos: gruposReceta(rec, ad.i),
      bebida: ad.i.some(([id]) => BEBIDAS.includes(id)), huevo: conHuevoLista(ad.i), procesada: conProcesada(ad.i),
      soja: esDeSoja(rec), envases: envasesDe(ad.i), moda, mundo: esMundo(rec), tupper: rec.tupper === true,
    };
    for (const c of rec.c) out[c].push(info);
  }
  return out;
}
// C-NUT-JUNTOS-3: con el menú para los dos, la comida y la cena solo con los platos que valen a los dos (`comunes`:
// ids). El desayuno, la media mañana y la merienda siguen siendo de cada uno.
export function restringir(cand, comunes) {
  if (!comunes) return cand;
  const s = comunes instanceof Set ? comunes : new Set(comunes);
  return { ...cand, comida: cand.comida.filter(x => s.has(x.rec.id)), cena: cand.cena.filter(x => s.has(x.rec.id)) };
}
// C-NUT-SEG-8: con el riñón, complementos de energía con poca proteína y poco potasio (los marcados `renal`) y fuera
// el aguacate, el plátano, la patata y los frutos secos como relleno.
const SIN_RENAL = ['medio-aguacate', 'platano', 'guarnicion-patata', 'frutos-secos'];
// Los complementos «de moda» (skyr, yogur de soja, edamame, tofu) solo en la dieta vegana (C-NUT-REC-4).
const complementosVale = p => COMPLEMENTOS.filter(c => (c.renal ? p.renal : !(p.renal && SIN_RENAL.includes(c.id))) && (modaVale(p) || !esModa(c)) && adaptarComplemento(c, p));

// C-NUT-REC-4: legumbres de la vegana a la semana (las primeras: más que tofu y seitán). Con 7, una al día: con más,
// algún día comida y cena repetirían clase (C-NUT-FREC-2).
export const VEGANA_LEGUMBRE = 7;
// C-NUT-FREC-2: reparto de categorías de proteína entre las 14 comidas y cenas de la semana (AESAN 2022).
function cuotas(p, rnd, disp) {
  let q;
  // Vegana: legumbres primero; tofu y seitán, de recurso (C-NUT-REC-4). Vegetariana: sin soja ni seitán (de moda),
  // salvo sin lácteos, que el tofu ocupa el sitio del queso.
  if (p.dieta === 'vegana') q = { legumbre: VEGANA_LEGUMBRE, soja: 12 - VEGANA_LEGUMBRE, seitan: 2 };
  else if (p.dieta === 'vegetariana') q = modaVale(p) ? { legumbre: 6, huevo: 4, soja: 4 } : { legumbre: 6, huevo: 4, queso: 4 };
  else {
    // Legumbres 4-5, pescado 3-4 (1-2 azul, 0-1 marisco), carne 3 (ave o conejo; 0-1 roja), huevo el resto (3-4).
    const [L, F] = [[4, 3], [4, 4], [5, 3]][Math.floor(rnd() * 3)];
    const A = 1 + (rnd() < 0.5 ? 1 : 0), Mar = rnd() < 0.3 ? 1 : 0, R = rnd() < 0.5 ? 1 : 0;
    q = { legumbre: L, 'pescado-azul': A, marisco: Mar, 'pescado-blanco': F - A - Mar, 'carne-roja': R, ave: 3 - R, huevo: 14 - L - F - 3 };
  }
  // Lo que no hay con estas preferencias pasa primero a su misma clase (un pescado por otro pescado) y después a
  // otras categorías (C-NUT-FREC-3), sin pasar de los máximos.
  // Sin soja con «como de todo» ni en la vegetariana (C-NUT-REC-4), lo que sobra no se lo lleva todo la legumbre:
  // como mucho su máximo (C-NUT-FREC-1), y lo demás al queso o la carne. La vegana, sin tope (legumbres primero).
  const tope = { 'carne-roja': FRECUENCIA.carneRoja[1], huevo: p.dieta === 'vegana' ? 0 : FRECUENCIA.huevo[1], ...(p.dieta === 'vegana' ? {} : { legumbre: FRECUENCIA.legumbre[1] }) };
  const libre = k => Math.max(0, Math.min((disp[k] || 0), tope[k] ?? Infinity) - (q[k] || 0));
  const total = () => ['ave', 'carne-roja'].reduce((s, k) => s + (q[k] || 0), 0);
  let resto = 0;
  for (const k of Object.keys(q)) {
    const n = Math.min(q[k], disp[k] || 0, tope[k] ?? Infinity);
    let falta = q[k] - n;
    q[k] = n;
    for (const m of Object.keys(CLASE).filter(x => x !== k && CLASE[x] === CLASE[k])) {
      if (!falta) break;
      const cabe = clase(k) === 'carne' ? Math.min(libre(m), FRECUENCIA.carne[1] - total()) : libre(m);
      const pon = Math.min(falta, cabe);
      if (pon > 0) { q[m] = (q[m] || 0) + pon; falta -= pon; }
    }
    resto += falta; // lo que quede se reparte abajo
  }
  const orden = ['legumbre', 'pescado-blanco', 'pescado-azul', 'huevo', 'soja', 'queso', 'ave', 'marisco', 'seitan', 'carne-roja'];
  for (const k of orden) {
    if (!resto) break;
    let cabe = libre(k);
    if (clase(k) === 'carne') cabe = Math.min(cabe, FRECUENCIA.carne[1] - total());
    if (clase(k) === 'mar') cabe = Math.min(cabe, FRECUENCIA.pescado[1] - ['pescado-blanco', 'pescado-azul', 'marisco'].reduce((s, x) => s + (q[x] || 0), 0));
    const n = Math.max(0, Math.min(resto, cabe));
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
      if (comidas[d] && !hay('comida', comidas[d], d)) mal += 3;
      if (cenas[d] && !hay('cena', cenas[d], d)) mal += 3;
    }
    if (mal < peor) { peor = mal; mejor = { comidas, cenas }; }
  }
  return mejor;
}

// ── Tolerancias (C-NUT-MENU-5) ──
// Banda: energía ±10 % y proteína ±15 %. Con seguridad, la energía es un suelo (0 a +10 %); con el riñón, la
// proteína es un techo (−30 % a 0); con la proteína de salud o de seguridad, un mínimo (desde −10 %).
const TOL = { energia: { banda: [-0.10, 0.10], suelo: [0, 0.10] }, proteina: { banda: [-0.15, 0.15], techo: [-0.30, 0], minimo: [-0.10, 0.30] } };
// Con el mínimo, el techo es lo mayor de +30 % y 1,6 g/kg, pero nunca más del 20 % de la energía: más de lo que
// se pide, sin llegar a ser una dieta alta en proteína.
export function tolerancia(obj) {
  const tp = obj.tolerancia || {};
  let p = TOL.proteina[tp.proteina] || TOL.proteina.banda;
  if (tp.proteina === 'minimo' && obj.proteina > 0) {
    const porPeso = obj.pesoRef > 0 ? 1.6 * obj.pesoRef / obj.proteina - 1 : 0, porEnergia = 0.2 * obj.kcal / 4 / obj.proteina - 1;
    p = [p[0], r2(Math.max(p[0] + 0.1, Math.min(Math.max(p[1], porPeso), porEnergia)))];
  }
  return { k: TOL.energia[tp.energia] || TOL.energia.banda, p };
}
export function desvio(r, obj) { return { k: (r.kcal - obj.kcal) / obj.kcal, p: (r.p - obj.proteina) / obj.proteina }; }
export const fueraDe = (x, [lo, hi]) => Math.max(0, lo - x, x - hi);
// ¿Está el día dentro? (con un margen de redondeo de medio punto)
// Límites duros (C-NUT-SEG-8 y C-NUT-MENU-5). Con el riñón (techo de proteína): la energía nunca por debajo del −10 %
// ni de 25 kcal/kg del peso de referencia (KDOQI 2020: 25-35 kcal/kg) y la proteína nunca por encima de 1,0 g/kg.
// En los demás casos de seguridad (suelo de energía sin riñón: menores, TCA, IMC bajo, embarazo, lactancia…) el
// suelo duro es el 0 % y el tope del mínimo de proteína pesa solo de forma blanda: nunca se baja la energía por él.
// Sin suelo de energía, el tope del mínimo de proteína sí es duro.
export function limitesDuros(obj) {
  const tol = obj.tolerancia || {};
  const renal = tol.proteina === 'techo', suelo = tol.energia === 'suelo';
  const sueloK = !suelo ? -Infinity
    : renal ? Math.min(0, Math.max(-0.10, obj.pesoRef > 0 ? 25 * obj.pesoRef / obj.kcal - 1 : -0.10))
      : 0;
  const techoP = renal && obj.pesoRef > 0 ? 1.0 * obj.pesoRef / obj.proteina - 1
    : tol.proteina === 'minimo' && !suelo ? tolerancia(obj).p[1] : Infinity; // el mínimo: su tope (≤ 1,6 g/kg o 20 % de la energía)
  return { sueloK, techoP };
}
export function dentro(r, obj) { const v = desvio(r, obj), t = tolerancia(obj); return fueraDe(v.k, t.k) <= 0.005 && fueraDe(v.p, t.p) <= 0.005; }
// Punto al que apunta el motor dentro de cada banda (el centro de la banda interior).
const centro = ([lo, hi]) => (lo + hi) / 2;

// ── Elegir los platos de una comida ──
const r2 = x => Math.round(x * 100) / 100;
// Error de una comida frente a lo que le toca. Con suelo de energía, quedarse corto pesa el triple; con techo de
// proteína, pasarse pesa el triple (C-NUT-MENU-5).
const errorCon = (suelo, techo) => (k, p, tk, tp) => (k < tk && suelo ? 3 : 1) * Math.abs(k - tk) / tk + 1.3 * (p > tp && techo ? 3 : 1) * Math.abs(p - tp) / Math.max(1, tp);
const errorBanda = errorCon(false, false);
// Con suelo de energía, pasarse de proteína también pesa el triple si su tope es blando (el mínimo con suelo: B, menores).
const errorDe = obj => { const tol = obj.tolerancia || {}; return errorCon(tol.energia === 'suelo', tol.proteina === 'techo' || (tol.proteina === 'minimo' && tol.energia === 'suelo')); };
// Casos de seguridad (C-NUT-MENU-5): riñón, suelo de energía o techo de proteína.
const esFlexible = (p, obj) => { const tol = obj.tolerancia || {}; return !!p.renal || tol.energia === 'suelo' || tol.proteina === 'techo'; };
const FACTORES = [];
for (let f = FACTOR_MIN; f <= FACTOR_MAX + 1e-9; f += 0.2) FACTORES.push(r2(f));

// ── Raciones con sentido (C-NUT-MENU-3) ──
// Cada plato se mueve solo dentro de un margen que deja un plato de verdad, no una cifra que cuadra:
// - primero (crema, sopa, verdura, ensalada): entre unos 250 y 450 g en total; la energía que falte va al segundo,
//   al pan o a una guarnición, nunca a una crema de casi un kilo;
// - segundo: entre unos 120 y 220 g de su proteína principal en crudo (una ración de pescado o carne de verdad);
// - plato único de comida o cena: al menos 0,7 de la ración base (que llene) y como mucho unos 700 g en total y
//   300 g de su carne o pescado;
// - desayuno: de 0,6 a unos 450 g; merienda o media mañana: de 0,5 a unos 350 g.
// Los topes son firmes. Los mínimos, casi: al afinar el día un plato solo baja de su mínimo (hasta FACTOR_MIN) si sin
// eso el día se saldría de C-NUT-MENU-5 (p. ej. una dieta vegana con mucha proteína), y pesa en contra (penPlato).
// Con el riñón (C-NUT-SEG-8) el mínimo de todos es FACTOR_MIN_RENAL: la proteína manda sobre el tamaño.
export const RACION = Object.freeze({
  primero: [250, 450], segundoProt: [120, 220], unicoMin: 0.7, unicoTope: 700, unicoProt: 300, unicoHuevo: 165,
  desayuno: [0.6, 450], merienda: [0.5, 350],
});
const ANIMAL = new Set(['pescado-blanco', 'pescado-azul', 'marisco', 'ave', 'carne-roja']);
const gramosBase = rec => rec.i.reduce((s, [id, g]) => s + ((ALIMENTOS[id] || {}).compra && ALIMENTOS[id].compra.tipo !== 'bas' ? g : 0), 0);
const protBase = rec => (rec.prot ? (rec.i.find(([id]) => id === rec.prot) || [null, 0])[1] : 0);
const arriba = f => Math.ceil(f * 20 - 1e-9) / 20, abajo = f => Math.floor(f * 20 + 1e-9) / 20;
const memoRango = new Map();
// [mínimo, máximo] del factor de la receta `id` en la comida `c` (desayuno, mediamanana, comida, merienda o cena).
export function rangoPlato(id, c, renal = false) {
  let porId = memoRango.get(id);
  if (!porId) { porId = [{}, {}]; memoRango.set(id, porId); }
  const visto = porId[renal ? 1 : 0][c];
  if (visto) return visto;
  const rec = receta(id);
  let lo = FACTOR_MIN, hi = FACTOR_MAX;
  if (rec) {
    const tipo = TIPO_COMIDA[c] || c, g = Math.max(1, gramosBase(rec)), pg = protBase(rec);
    if (rec.pl === 'primero') { lo = RACION.primero[0] / g; hi = RACION.primero[1] / g; }
    else if (rec.pl === 'segundo') {
      if (pg > 0) { lo = RACION.segundoProt[0] / pg; hi = RACION.segundoProt[1] / pg; } else { lo = 0.6; hi = 1.5; }
    } else if (tipo === 'comida' || tipo === 'cena') {
      lo = RACION.unicoMin; hi = RACION.unicoTope / g;
      if (pg > 0 && ANIMAL.has(categoria(rec))) hi = Math.min(hi, RACION.unicoProt / pg);
      if (pg > 0 && categoria(rec) === 'huevo') hi = Math.min(hi, RACION.unicoHuevo / pg); // como mucho 3 huevos
    } else if (tipo === 'desayuno') { lo = RACION.desayuno[0]; hi = RACION.desayuno[1] / g; }
    else { lo = RACION.merienda[0]; hi = RACION.merienda[1] / g; }
  }
  if (renal) lo = FACTOR_MIN_RENAL;
  lo = Math.min(FACTOR_MAX, Math.max(renal ? FACTOR_MIN_RENAL : FACTOR_MIN, arriba(lo)));
  hi = Math.max(renal ? FACTOR_MIN_RENAL : FACTOR_MIN, Math.min(FACTOR_MAX, abajo(hi)));
  if (lo > hi) lo = hi; // un plato muy grande de base: se queda en su tope
  const out = Object.freeze([r2(lo), r2(hi)]);
  porId[renal ? 1 : 0][c] = out;
  return out;
}
// `duro`: el mínimo es FACTOR_MIN (o el del riñón), no el de rangoPlato (lo que puede hacer afinar en un apuro).
export function acotarPlato(id, c, f, renal = false, duro = false) {
  const [lo, hi] = rangoPlato(id, c, renal);
  const min = duro ? Math.min(lo, renal ? FACTOR_MIN_RENAL : FACTOR_MIN) : lo;
  return r2(Math.min(hi, Math.max(min, Math.round(f * 20) / 20)));
}
// Lo que pesa en contra un plato por debajo de su mínimo (al afinar): poco frente a salirse de C-NUT-MENU-5, mucho
// frente a quedarse un poco lejos del centro.
// Con `flexible` (casos de seguridad con suelo de energía, ver afinar) un plato también puede pasar de su tope, con su coste.
export function penPlato(id, c, f, renal = false) {
  const [lo, hi] = rangoPlato(id, c, renal);
  if (f < lo - 1e-9) return 0.06 * ((lo - f) / lo) ** 2 + 0.002;
  if (f > hi + 1e-9) return 0.06 * ((f - hi) / hi) ** 2 + 0.004;
  return 0;
}

// Mejor factor (o par de factores) para acercarse a (tk, tp) con unos macros fijos `fijo` (bebida, postre).
// `rangos`: el margen de cada plato (rangoPlato).
function ajustar(opcion, tk, tp, fijo, error = errorBanda, rangos = opcion.map(() => [FACTOR_MIN, FACTOR_MAX])) {
  const dentroDe = ([lo, hi], f) => r2(Math.min(hi, Math.max(lo, Math.round(f * 20) / 20)));
  const rejilla = ([lo, hi]) => [...new Set([lo, hi, ...FACTORES.filter(f => f > lo && f < hi)])];
  if (opcion.length === 1) {
    // El factor que cuadra la energía, el que cuadra la proteína y los de la rejilla: el de menor error.
    const m = opcion[0].m;
    let mejor = null;
    for (const f0 of [(tk - fijo.kcal) / Math.max(1, m.kcal), (tp - fijo.p) / Math.max(0.1, m.p), ...rejilla(rangos[0])]) {
      const f = dentroDe(rangos[0], f0);
      const k = fijo.kcal + m.kcal * f, p = fijo.p + m.p * f, e = error(k, p, tk, tp);
      if (!mejor || e < mejor.e) mejor = { fs: [f], k, p, e };
    }
    return mejor;
  }
  const [a, b] = opcion.map(o => o.m);
  let mejor = null;
  for (const fa of rejilla(rangos[0])) {
    for (const fb of rejilla(rangos[1])) {
      const k = fijo.kcal + a.kcal * fa + b.kcal * fb, p = fijo.p + a.p * fa + b.p * fb, e = error(k, p, tk, tp);
      if (!mejor || e < mejor.e) mejor = { fs: [fa, fb], k, p, e };
    }
  }
  return mejor;
}

function nuevoDia(comidas) { return Object.fromEntries(comidas.map(c => [c, { platos: [], extras: [] }])); }

// Macros de una comida y de un día ya montados (el día, memorizado: el ajuste fino lo pide miles de veces).
export function macrosComida(cm, p) {
  const lista = [];
  for (const x of cm.platos) { const pl = plato(x, p); if (pl) lista.push(...pl.i); }
  for (const x of cm.extras) { const ex = extra(x, p); if (ex) lista.push(...ex.i); }
  return { ...macros(lista), fv: frutaVerdura(lista), lista };
}
const memoDia = new Map();
export function resumenDia(dia, p) {
  const clave = clavePrefs(p) + JSON.stringify(dia, ['desayuno', 'mediamanana', 'comida', 'merienda', 'cena', 'platos', 'extras', 'r', 'f', 'c', 'k']);
  const visto = memoDia.get(clave);
  if (visto) return { ...visto };
  const t = { kcal: 0, p: 0, h: 0, g: 0, f: 0, fv: 0 };
  for (const cm of Object.values(dia)) { const m = macrosComida(cm, p); for (const k of Object.keys(t)) t[k] += m[k]; }
  for (const k of ['p', 'h', 'g', 'f']) t[k] = Math.round(t[k] * 10) / 10;
  if (memoDia.size > 50000) memoDia.clear();
  memoDia.set(clave, Object.freeze({ ...t }));
  return t;
}

// Complementos que no se repiten en el mismo día (como mucho esas unidades al día). Con el riñón hay más margen
// para la energía sin proteína (aceite y pan con aceite), y caben más complementos por comida (C-NUT-SEG-8).
const POR_DIA = { 'medio-aguacate': 1, 'frutos-secos': 1, 'huevo-duro': 1, 'tortilla-claras': 1, 'aceite-extra': 1, 'guarnicion-patata': 1, 'guarnicion-arroz': 1, 'guarnicion-pasta': 1 };
const POR_DIA_RENAL = { ...POR_DIA, 'aceite-extra': 5, 'pan-aceite': 4, 'manzana-pera': 1, mermelada: 2, 'guarnicion-pasta': 2, 'guarnicion-arroz': 2 };
const POR_DIA_FLEXIBLE = { ...POR_DIA, 'aceite-extra': 3, 'guarnicion-arroz': 2, 'guarnicion-pasta': 2 };
const MAX_RENAL = { 'aceite-extra': 2 };
export const FACTOR_MIN_RENAL = 0.3;
// C-NUT-MENU-4: complementos con sentido (salvo con el riñón, que necesita la energía sin proteína: C-NUT-SEG-8).
// - Como mucho estas veces a la semana (no once patatas ni un chorrito de aceite en cada comida).
export const POR_SEMANA = Object.freeze({ 'guarnicion-patata': 3, 'guarnicion-arroz': 3, 'guarnicion-pasta': 3, 'aceite-extra': 3, 'medio-aguacate': 4, 'frutos-secos': 5 });
// - Una guarnición por comida, y ninguna si un plato ya lleva cereal o patata (lentejas con arroz, chili, potaje con
//   boniato…); a una legumbre sola solo le va el arroz.
export const GUARNICIONES = new Set(['guarnicion-patata', 'guarnicion-arroz', 'guarnicion-pasta']);
// - Un lácteo de complemento por comida (no tres parches en un desayuno) y dos al día; ninguno si el plato ya es de
//   yogur, queso o leche.
export const LACTEOS = new Set(['yogur', 'skyr', 'queso-batido', 'leche', 'yogur-soja', 'queso-fresco']);
// - La soja como complemento, solo en la dieta vegetariana o vegana (C-NUT-0-3: con todo, es la excepción).
// En la vegetariana y la vegana, tres al día: con poca proteína de donde elegir, el yogur o la bebida de soja hacen falta.
const maxLacteos = p => (p.dieta === 'omnivora' ? 2 : 3);
export const SOJA_COMPL = new Set(['tofu-plancha', 'edamame', 'yogur-soja']);
// - Lo que cuesta añadir cada complemento: el motor prefiere mover las raciones; el aceite, lo último.
//   Son pequeños a propósito: deciden entre dos formas de cuadrar el día, no impiden acercarse al objetivo.
const COSTE = { 'aceite-extra': 0.00015, 'guarnicion-patata': 0.00004, 'guarnicion-arroz': 0.00004, 'guarnicion-pasta': 0.00004, pan: 0.00001, 'tostada-aceite': 0.00002 };
const COSTE_RENAL = { 'aceite-extra': 0.0002, 'pan-aceite': 0.0001 };
const costeDe = (id, p) => (p.renal ? COSTE_RENAL[id] ?? 0.0003 : COSTE[id] ?? 0.000025);
const SIN_HIDRATO_EXTRA = new Set(['pan-rallado', 'harina', 'maicena']);
export const PANES = new Set(['pan', 'tostada-aceite', 'pan-aceite']);
// El ingrediente principal de un complemento (el de más gramos), salvo el aceite (va en casi todos los platos).
const PRINCIPAL = new Map(COMPLEMENTOS.map(k => { const [id] = [...k.i].sort((a, b) => b[1] - a[1])[0] || []; return [k.id, id && id !== 'aceite-oliva' ? id : null]; }));
const principalDe = k => PRINCIPAL.get(k.id) ?? null;
const MISMO_ING = { claras: 'huevo', huevo: 'claras' };
// ¿Lleva ya la comida (sus platos o sus complementos) este ingrediente (con al menos 20 g)?
const COMPL_ING = new Map(COMPLEMENTOS.map(k => [k.id, new Set(k.i.filter(([, g]) => g >= 20).map(([x]) => x))]));
const memoIng = new Map();
// Los ingredientes de la receta base con al menos 20 g (un chorrito de leche en un puré no cuenta).
function ingredientesBase(id) {
  let s = memoIng.get(id);
  if (!s) { const rec = receta(id); s = new Set(rec ? rec.i.filter(([, g]) => g >= 20).map(([x]) => x) : []); memoIng.set(id, s); }
  return s;
}
const memoForma = new Map();
// Qué lleva ya un plato (de su receta base): cereal o patata, legumbre, pan, lácteo.
export function formaPlato(id) {
  if (memoForma.has(id)) return memoForma.get(id);
  const rec = receta(id);
  const f = { hidrato: false, legumbre: false, pan: false, lacteo: false };
  if (rec) {
    let lac = 0;
    for (const [x, g] of rec.i) {
      const a = ALIMENTOS[x];
      if (!a) continue;
      if ((a.gr === 'cereal' && !SIN_HIDRATO_EXTRA.has(x) && g >= 20) || ((x === 'patata' || x === 'boniato') && g >= 60)) f.hidrato = true;
      if (['pan', 'tortilla'].includes(a.fam) && g >= 30) f.pan = true;
      if (a.gr === 'lacteo' || a.gr === 'queso') lac += g;
    }
    f.legumbre = gruposDe(rec.i).includes('legumbre') || categoria(rec) === 'legumbre';
    f.lacteo = lac >= 100;
  }
  memoForma.set(id, f);
  return f;
}
// ¿Cabe este complemento en esta comida con estas reglas? (además de los topes por día y por semana). Devuelve false
// si no cabe o lo que cuesta de más (0 si nada). `flexible`: con un suelo de energía o un techo de proteína (casos de
// seguridad, C-NUT-MENU-5), la guarnición sobre un plato con hidrato no se prohíbe: cuesta, y solo sale si hace falta
// para no quedarse por debajo del suelo.
function complementoVale(k, cm, p, lacteosHoy, flexible) {
  if (SOJA_COMPL.has(k.id) && p.dieta === 'omnivora') return false;
  const formas = cm.platos.map(x => formaPlato(x.r));
  let extraCoste = 0;
  if (GUARNICIONES.has(k.id)) {
    const otra = cm.extras.some(x => GUARNICIONES.has(x.c));
    if (otra && !flexible) return false;
    const choca = otra || formas.some(f => f.hidrato) || (k.id !== 'guarnicion-arroz' && formas.some(f => f.legumbre));
    if (choca && !flexible) return false;
    if (choca) extraCoste = 0.01;
  }
  // Un solo pan por comida (pan, tostada o pan con aceite: uno, aunque sea por dos) y ninguno si el plato ya lleva
  // pan. Con el riñón (C-NUT-SEG-8), el pan con aceite es la energía sin proteína: sobre un plato con pan, cuesta.
  if (PANES.has(k.id)) {
    if (cm.extras.some(x => PANES.has(x.c))) return false;
    if (formas.some(f => f.pan)) { if (!p.renal) return false; extraCoste += 0.01; }
  }
  if (LACTEOS.has(k.id) && (lacteosHoy >= maxLacteos(p) || cm.extras.some(x => LACTEOS.has(x.c)) || formas.some(f => f.lacteo))) return false;
  // Sin repetir el ingrediente principal de lo que ya hay en la comida (medio aguacate con una tostada de aguacate,
  // un vaso de leche con el café con leche).
  // En un apuro (el rescate o un caso de seguridad), repetir solo cuesta: antes eso que quedarse fuera del objetivo
  // (p. ej. con muchas alergias, o la vegetariana y la vegana con poca proteína de donde elegir).
  // Las claras cuentan como huevo: una tortilla de claras con la tortilla de patata repite el huevo.
  const pr = principalDe(k), otro = pr && MISMO_ING[pr];
  const lleva = set => !!set && (set.has(pr) || (!!otro && set.has(otro)));
  if (pr && (cm.platos.some(x => lleva(ingredientesBase(x.r))) || cm.extras.some(x => lleva(COMPL_ING.get(x.c))))) {
    if (!flexible) return false;
    extraCoste += 0.01;
  }
  return extraCoste;
}

// Ajuste fino de un día (C-NUT-MENU-4): mover los factores en pasos de 0,05 (dentro del margen de cada plato,
// rangoPlato) y añadir o quitar complementos hasta acercarse a la energía y la proteína del día, con cada comida
// cerca de su parte del reparto (C-NUT-REP-1). Nunca toca la bebida ni el postre que ya estaban.
// `puede(dia, idComplemento)` dice si un complemento más rompería una frecuencia (huevo, procesada).
// `semana`: Map complemento → unidades en los otros días de la semana (para POR_SEMANA).
function afinar(dia, comidas, p, obj, compl, puede, semana = new Map(), forzar = false, llevar = null) {
  const tk = obj.kcal, tp = obj.proteina;
  const t = tolerancia(obj);
  // Banda interior: el 40 % central de la de aceptación. Fuera de ella pesa mucho; dentro, poco (hacia el centro).
  const interior = ([lo, hi]) => { const c = centro([lo, hi]), m = (hi - lo) * 0.2; return [c - m, c + m]; };
  const bk = interior(t.k), bp = interior(t.p), ck = centro(t.k), cp = centro(t.p);
  // Los límites de seguridad (el suelo de energía y el techo de proteína) pesan mucho más que el resto. Entre ellos
  // pesan igual: si los dos a la vez no se pueden cumplir (riñón con mucha energía y poca proteína), se reparte el
  // desvío en vez de dejar el día muy corto de energía, y el menú lo avisa.
  const tol = obj.tolerancia || {};
  const { sueloK, techoP } = limitesDuros(obj);
  const duroK = dk => (tol.energia === 'suelo' ? Math.max(0, t.k[0] - dk) : 0);
  // Techo blando de proteína: el del riñón y, con suelo de energía, el tope del mínimo (que no es duro: C-NUT-MENU-5).
  const pesoBlando = tol.proteina === 'techo' ? 5 : tol.proteina === 'minimo' && tol.energia === 'suelo' ? 60 : 0;
  const blandoP = dp => (pesoBlando ? Math.max(0, dp - t.p[1]) : 0);
  // Por debajo del suelo duro de energía o por encima del techo duro de proteína pesa muchísimo; la energía manda.
  const roto = (dk, dp) => 400 * Math.max(0, sueloK - dk) + 100 * Math.max(0, dp - techoP);
  // C-NUT-REP-1: cada comida, entre el 70 % y el 140 % de su parte del reparto (que la comida principal llene y el
  // desayuno no se lleve lo que le toca a la comida).
  const rep = REPARTO[comidas.length] || {};
  const bandaRep = Object.fromEntries(comidas.map(c => [c, [0.7 * (rep[c] || 0), 1.4 * (rep[c] || 1)]]));
  const termRep = (c, kc) => fueraDe(kc / tk, bandaRep[c]) ** 2;
  // `rep`: lo que pesa el reparto (penRepCon), ya calculado.
  const E = (k, pr, coste, rep) => {
    const dk = (k - tk) / tk, dp = (pr - tp) / tp;
    return fueraDe(dk, bk) ** 2 + fueraDe(dp, bp) ** 2 + 4 * (fueraDe(dk, t.k) + fueraDe(dp, t.p)) + 20 * duroK(dk) + pesoBlando * blandoP(dp) + roto(dk, dp)
      + 0.05 * ((dk - ck) ** 2 + (dp - cp) ** 2)
      + rep + coste;
  };
  // Con un suelo de energía o un techo de proteína (seguridad), los topes de la semana y la guarnición sobre un plato
  // con hidrato no son firmes: pasarse cuesta mucho, pero antes eso que quedarse por debajo del suelo.
  // El rescate (`forzar`, sin caso de seguridad) afloja los topes de la semana y la regla de la guarnición, y deja que
  // un plato pase de su tope hasta un 25 % (pasarse cuesta, penPlato): nunca platos más pequeños, más complementos por
  // comida ni los topes del día. Sin eso, con muchas alergias (sin huevo, pescado, lácteos, soja ni frutos secos) la
  // proteína no llega.
  const seguridad = esFlexible(p, obj), flexible = forzar || seguridad;
  const porDia = p.renal ? POR_DIA_RENAL : seguridad ? POR_DIA_FLEXIBLE : POR_DIA, maxComida = p.renal || seguridad ? 5 : 3;
  const maxDe = def => (seguridad && MAX_RENAL[def.id]) || def.max;
  // Parchear un plato pequeño: cada complemento añadido a una comida cuesta más cuanto más por debajo del centro de su
  // margen están sus platos (mejor agrandar el plato que remendarlo con tres complementos). No con el riñón.
  const PARCHE = p.renal ? 0 : 0.03;
  const corto = (r, c, f) => { if (!PARCHE) return 0; const [lo, hi] = rangoPlato(r, c, false), m = (lo + hi) / 2; return Math.max(0, (m - f) / m); };
  const cortoDe = c => dia[c].platos.reduce((s, x) => s + corto(x.r, c, x.f), 0);
  const añadidos = c => dia[c].extras.reduce((s, x) => s + (x.añadido ? x.k : 0), 0);
  const porSemana = id => POR_SEMANA[id] ?? Infinity;
  const SOBRE_TOPE = 0.02;
  const RESCATE_SOBRE = 1.25;
  // Cada cambio toca un solo plato o complemento: se prueba sumando su diferencia (macros memorizados por pieza) y
  // solo se copia el día al quedarse con el mejor cambio.
  // Memo en dos niveles (pieza → factor o unidades), sin montar cadenas en cada prueba.
  const memoP = new Map(), memoE = new Map();
  const pieza = (memo, id, n, calc) => {
    let porId = memo.get(id);
    if (!porId) { porId = new Map(); memo.set(id, porId); }
    let m = porId.get(n);
    if (!m) { const r = calc(); m = r ? { kcal: r.macros.kcal, p: r.macros.p } : { kcal: 0, p: 0 }; porId.set(n, m); }
    return m;
  };
  const mPlato = (r, f) => pieza(memoP, r, f, () => plato({ r, f }, p));
  const mExtra = (c, k) => pieza(memoE, c, k, () => extra({ c, k }, p));
  // Lo que dice complementoVale de cada complemento en cada comida: solo cambia si cambia esa comida o los lácteos del
  // día (versión por comida).
  const versionDe = Object.fromEntries(comidas.map(c => [c, 0]));
  const memoCv = {};
  const cvDe = (k, c, cm, lacteosHoy) => {
    let m = memoCv[c];
    if (!m || m.v !== versionDe[c] || m.l !== lacteosHoy) { m = { v: versionDe[c], l: lacteosHoy, r: new Map() }; memoCv[c] = m; }
    let r = m.r.get(k.id);
    if (r === undefined) { r = complementoVale(k, cm, p, lacteosHoy, flexible); m.r.set(k.id, r); }
    return r;
  };
  // Cada plato, dentro de su margen (lo que venga de fuera, p. ej. de una ración vieja, se lleva al margen).
  dia = Object.fromEntries(Object.entries(dia).map(([c, cm]) => [c, { platos: cm.platos.map(x => ({ ...x, f: seguridad ? x.f : acotarPlato(x.r, c, x.f, p.renal, true) })), extras: cm.extras.map(x => ({ ...x })) }]));
  let K = 0, P = 0, C = 0;
  const Kc = Object.fromEntries(comidas.map(c => [c, 0]));
  for (const c of comidas) {
    for (const x of dia[c].platos) { const m = mPlato(x.r, x.f); K += m.kcal; P += m.p; Kc[c] += m.kcal; C += penPlato(x.r, c, x.f, p.renal); }
    for (const x of dia[c].extras) { const m = mExtra(x.c, x.k); K += m.kcal; P += m.p; Kc[c] += m.kcal; if (x.añadido) C += costeDe(x.c, p) * x.k; }
    C += PARCHE * añadidos(c) * cortoDe(c);
  }
  // El reparto con uno o dos cambios de energía en comidas (sin copiar nada): lo de ahora (repTotal) quitando y
  // poniendo el término de las comidas que cambian.
  let repTotal = 0;
  const sumarRep = () => { repTotal = 0; for (const c of comidas) repTotal += termRep(c, Kc[c]); };
  const penRepCon = (c1, d1, c2 = null, d2 = 0) => {
    if (c2 === null || c2 === c1) return 2 * (repTotal - termRep(c1, Kc[c1]) + termRep(c1, Kc[c1] + d1 + d2));
    return 2 * (repTotal - termRep(c1, Kc[c1]) - termRep(c2, Kc[c2]) + termRep(c1, Kc[c1] + d1) + termRep(c2, Kc[c2] + d2));
  };
  sumarRep();
  let actual = E(K, P, C, 2 * repTotal);
  const copiar = d => Object.fromEntries(Object.entries(d).map(([c, cm]) => [c, { platos: cm.platos.map(x => ({ ...x })), extras: cm.extras.map(x => ({ ...x })) }]));
  for (let it = 0; it < (seguridad ? 90 : 48); it++) {
    let mejor = null;
    // Cambios sueltos; si ninguno mejora, se prueban de dos en dos (bajar un plato y subir otro o añadir un
    // complemento), que es lo que hace falta para bajar proteína sin bajar energía (techo de proteína y suelo de
    // energía a la vez) o para pasar energía de una comida a otra.
    const bajadas = [], subidas = [];
    const probar = (c, dk, dp, dc, aplicar, pieza = null) => {
      const e = E(K + dk, P + dp, C + dc, penRepCon(c, dk));
      if (e < actual - 1e-7 && (!mejor || e < mejor.e)) mejor = { e, c, dk, dp, dc, aplicar, cambios: [[c, dk]] };
      if (pieza && dk < 0) bajadas.push({ c, dk, dp, dc, aplicar, pieza });
      else if (dk > 0) subidas.push({ c, dk, dp, dc, aplicar, pieza });
    };
    const usos = new Map();
    let lacteosHoy = 0;
    for (const c of comidas) for (const x of dia[c].extras) { usos.set(x.c, (usos.get(x.c) || 0) + x.k); if (LACTEOS.has(x.c)) lacteosHoy += x.k; }
    const sePuede = new Map();
    const puedeHoy = id => { if (!sePuede.has(id)) sePuede.set(id, puede(dia, id)); return sePuede.get(id); };
    const quedanDia = id => (porDia[id] || 9) - (usos.get(id) || 0);
    const quedanSemana = id => porSemana(id) - (semana.get(id) || 0) - (usos.get(id) || 0);
    // Lo que cuesta de más una unidad pasado el tope de la semana (o null si no cabe).
    const sobre = id => (quedanDia(id) <= 0 ? null : quedanSemana(id) > 0 ? 0 : flexible ? SOBRE_TOPE : null);
    for (const c of comidas) {
      const cm = dia[c];
      const nA = añadidos(c), cC = cortoDe(c);
      cm.platos.forEach((x, i) => {
        const m0 = mPlato(x.r, x.f), pen0 = penPlato(x.r, c, x.f, p.renal), c0 = corto(x.r, c, x.f);
        const hi = seguridad ? FACTOR_MAX : forzar ? Math.min(FACTOR_MAX, abajo(rangoPlato(x.r, c, p.renal)[1] * RESCATE_SOBRE)) : rangoPlato(x.r, c, p.renal)[1], lo = Math.min(hi, p.renal ? FACTOR_MIN_RENAL : FACTOR_MIN);
        for (const d of [-0.2, -0.1, -0.05, 0.05, 0.1, 0.2]) {
          const f = r2(x.f + d);
          if (f < lo - 1e-9 || f > hi + 1e-9) continue;
          const m = mPlato(x.r, f);
          probar(c, m.kcal - m0.kcal, m.p - m0.p, penPlato(x.r, c, f, p.renal) - pen0 + PARCHE * nA * (corto(x.r, c, f) - c0), dd => { dd[c].platos[i].f = f; }, `${c}:${i}`);
        }
      });
      cm.extras.forEach((x, i) => {
        if (!x.añadido) return;
        const m0 = mExtra(x.c, x.k), cu = costeDe(x.c, p);
        probar(c, -m0.kcal, -m0.p, -cu * x.k - (x.sobre || 0) - PARCHE * x.k * cC, dd => { dd[c].extras.splice(i, 1); });
        const def = compl.find(k => k.id === x.c);
        const so = sobre(x.c);
        if (def && x.k < maxDe(def) && so !== null && puedeHoy(x.c) && !LACTEOS.has(x.c)) {
          const m = mExtra(x.c, x.k + 1);
          probar(c, m.kcal - m0.kcal, m.p - m0.p, cu + so + PARCHE * cC, dd => { dd[c].extras[i].k = x.k + 1; dd[c].extras[i].sobre = (x.sobre || 0) + so; });
        }
      });
      if (cm.extras.filter(x => x.añadido).length < maxComida) {
        const conFruta = cm.extras.some(x => (compl.find(y => y.id === x.c) || {}).tipo === 'fruta');
        for (const k of compl) {
          const so = sobre(k.id);
          if (!k.c.includes(TIPO_COMIDA[c]) || cm.extras.some(x => x.c === k.id) || so === null) continue;
          if (k.tupper === false && llevar && llevar.has(c)) continue; // C-NUT-TUPPER-2: la cena en tupper, solo lo que se lleva
          if (k.tipo === 'fruta' && conFruta) continue; // una fruta por comida
          const cv = cvDe(k, c, cm, lacteosHoy);
          if (cv === false || !puedeHoy(k.id)) continue;
          const m = mExtra(k.id, 1);
          probar(c, m.kcal, m.p, costeDe(k.id, p) + so + cv + PARCHE * cC, dd => { dd[c].extras.push({ c: k.id, k: 1, añadido: true, sobre: so + cv }); });
        }
      }
    }
    if (!mejor) {
      for (const b of bajadas) {
        for (const u of subidas) {
          if (u.pieza && u.pieza === b.pieza) continue;
          const e = E(K + b.dk + u.dk, P + b.dp + u.dp, C + b.dc + u.dc, penRepCon(b.c, b.dk, u.c, u.dk));
          if (e < actual - 1e-7 && (!mejor || e < mejor.e)) mejor = { e, dk: b.dk + u.dk, dp: b.dp + u.dp, dc: b.dc + u.dc, cambios: [[b.c, b.dk], [u.c, u.dk]], aplicar: dd => { b.aplicar(dd); u.aplicar(dd); } };
        }
      }
    }
    if (!mejor) break;
    dia = copiar(dia); mejor.aplicar(dia);
    K += mejor.dk; P += mejor.dp; C += mejor.dc; for (const [c, dk] of mejor.cambios) { Kc[c] += dk; versionDe[c]++; } sumarRep(); actual = mejor.e;
  }
  return dia;
}
// Afinar con rescate: si con las reglas de C-NUT-MENU-4 el día se queda fuera de C-NUT-MENU-5 (p. ej. vegana con mucha
// proteína), se vuelve a afinar con ellas blandas (como en los casos de seguridad) y se queda el más cercano.
// `llevar`: las comidas de ese día que van en tupper (C-NUT-TUPPER-2: la cena de una noche de tupper) o null.
function afinarDia(dia, comidas, p, obj, compl, puede, semana, llevar = null) {
  const a = afinar(dia, comidas, p, obj, compl, puede, semana, false, llevar);
  if (esFlexible(p, obj) || dentro(resumenDia(limpiarMarcas(a), p), obj)) return a;
  // Desde lo ya afinado (no desde el principio): solo le queda lo que las reglas firmes no dejaban; mucho más rápido.
  const b = afinar(a, comidas, p, obj, compl, puede, semana, true, llevar);
  const t = tolerancia(obj);
  const lejos = d => { const v = desvio(resumenDia(limpiarMarcas(d), p), obj); return fueraDe(v.k, t.k) + fueraDe(v.p, t.p); };
  return lejos(b) < lejos(a) - 1e-6 ? b : a;
}
// Suma los complementos de un día a las unidades de la semana (POR_SEMANA).
function sumarExtras(m, d) { for (const cm of Object.values(d)) for (const x of cm.extras) m.set(x.c, (m.get(x.c) || 0) + x.k); return m; }
const limpiarMarcas = d => Object.fromEntries(Object.entries(d).map(([c, cm]) => [c, { platos: cm.platos, extras: cm.extras.map(({ c: id, k }) => ({ c: id, k })) }]));
// Huevos y procesada de un día (platos y complementos), para las frecuencias.
function cuentaDia(d, p) {
  let huevo = 0, procesada = 0;
  for (const cm of Object.values(d)) {
    for (const x of cm.platos) { const pl = plato(x, p); if (!pl) continue; if (conHuevoLista(pl.i)) huevo++; if (conProcesada(pl.i)) procesada++; }
    for (const x of cm.extras) { const ex = extra(x, p); if (!ex) continue; if (conHuevoLista(ex.i)) huevo += x.k; if (conProcesada(ex.i)) procesada += x.k; }
  }
  return { huevo, procesada };
}

// ── Menú de la semana ──
// ctx: { objetivo (de objetivosDiarios, ok), nutricion (S.nutricion o parecido), semana, semilla, anteriores: [idReceta],
//        persona (opcional: el dueño, para que dos personas no tengan el mismo menú con la misma semilla),
//        comunes (opcional: ids que valen a los dos en comida y cena, el menú para los dos; C-NUT-JUNTOS-3),
//        tupper (opcional: máscara de 7 bits de las noches cuya cena va en tupper, C-NUT-TUPPER-3; tupper.js) }
// Las preferencias de un menú nuevo a partir de su contexto (lo mismo en montarSemana, racionarSemana y en lo que se
// manda a la IA, propuesta.js).
// C-NUT-TUPPER-3: la máscara de las noches de tupper de un contexto (0 si no hay) y las comidas que van en tupper.
export const mascaraDe = ctx => (Number.isInteger(ctx && ctx.tupper) && ctx.tupper > 0 && ctx.tupper < 128 ? ctx.tupper : 0);
const LLEVAR_CENA = new Set(['cena']);
// Las noches en que ESTA persona se lleva la cena (C-NUT-JUNTOS-12): con el menú para los dos, `ctx.tupper` es la unión
// con las de la pareja (para elegir los platos comunes) y `ctx.tupperPropio`, solo las suyas; los complementos, la marca
// y los avisos son de las suyas, y el menú guarda esas (`menu.tupper`).
export const mascaraPropia = ctx => (Number.isInteger(ctx && ctx.tupperPropio) ? mascaraDe({ tupper: ctx.tupperPropio }) : mascaraDe(ctx));
// La máscara que se puede cumplir con estas candidatas: si no hay ninguna cena que se lleve bien (un plato único, o un
// primero y un segundo), ninguna noche (esas cenas van como siempre y el menú lo avisa). La usan también la IA y su
// validador, para pedir y exigir lo mismo.
export function mascaraUtil(ctx, cand) {
  const tup = mascaraDe(ctx);
  if (!tup) return 0;
  const l = cand.cena.filter(x => x.tupper);
  return l.some(x => x.rec.pl === 'unico') || (l.some(x => x.rec.pl === 'primero') && l.some(x => x.rec.pl === 'segundo')) ? tup : 0;
}
export function prefsDeCtx(ctx) {
  const { menu: _viejo, ...nutSinMenu } = ctx.nutricion || {};
  if (ctx.objetivo && Array.isArray(ctx.objetivo.cuidados)) delete nutSinMenu.lactancia;
  return preferencias(nutSinMenu, ctx.objetivo, ctx.adJuntos ? { adJuntos: ctx.adJuntos } : null);
}
export function montarSemana(ctx) {
  const obj = ctx.objetivo;
  if (!obj || !obj.ok) throw new Error('Faltan datos para calcular el objetivo del día');
  // Los cuidados de un menú nuevo salen del objetivo (del estado actual, cuidadosDe), nunca de la marca `seg` del menú
  // viejo: al acabar el embarazo, el menú nuevo ya no lleva sus cuidados. `menu.seg` solo vale para consultar ese menú.
  // Con un objetivo de objetivosDiarios (con `cuidados`), la lactancia ya viene filtrada por el sexo: la marca suelta
  // de S.nutricion no se vuelve a sumar (un hombre con una lactancia de antes no lleva los cuidados del embarazo).
  const p = prefsDeCtx(ctx);
  const semana = ctx.semana || semanaISO();
  const semilla = Number.isInteger(ctx.semilla) ? ctx.semilla : 0;
  const rnd = azar(`${semana}|${semilla}|${ctx.persona || ''}`);
  const est = estacion(semana);
  const anteriores = new Set(ctx.anteriores || []);
  const reparto = REPARTO[p.comidas];
  const comidas = Object.keys(reparto);
  const cand = restringir(candidatas(p), ctx.comunes);
  // C-NUT-TUPPER-3: las noches de tupper, la cena solo con platos que se llevan bien (y sus complementos, también). Si
  // con lo permitido no hay ninguna cena así, esa noche va la de siempre y el menú lo dice (avisosDe).
  const tup = mascaraPropia(ctx);
  const candTupper = cand.cena.filter(x => x.tupper);
  const tupperDia = d => enTupper(mascaraUtil(ctx, cand), d);
  const llevarDe = d => (tupperDia(d) && enTupper(tup, d) ? LLEVAR_CENA : null);
  const compl = complementosVale(p);
  const bebida = compl.find(k => k.id === 'cafe-con-leche');
  const postre = compl.find(k => k.id === 'fruta-postre');
  const maxProcesada = p.hipertension ? PROCESADA_HIPERTENSION : FRECUENCIA.procesada[1];
  const t = tolerancia(obj);
  const duros = limitesDuros(obj);
  const errorDia = errorDe(obj);
  // En los casos de seguridad (flexible, ver afinar) cada plato se elige con todo su margen: lo que manda es el suelo
  // de energía y el techo de proteína, no el tamaño de la ración (que luego pesa al afinar, penPlato).
  const rangosDe = (op, c) => op.map(x => (esFlexible(p, obj) ? [p.renal ? FACTOR_MIN_RENAL : FACTOR_MIN, FACTOR_MAX] : rangoPlato(x.rec.id, c, p.renal)));
  // A dónde apunta cada comida: al centro de la banda (con suelo de energía, un poco por encima; con techo de
  // proteína, un poco por debajo).
  const total = { kcal: obj.kcal * (1 + centro(t.k)), p: obj.proteina * (1 + centro(t.p)) };

  // Disponibles por categoría para comidas y cenas (platos únicos y segundos distintos).
  const disp = {};
  const vistos = new Set();
  for (const tt of ['comida', 'cena']) for (const x of cand[tt]) if (x.rec.pl !== 'primero' && x.cat && !vistos.has(x.rec.id)) { vistos.add(x.rec.id); disp[x.cat] = (disp[x.cat] || 0) + 1; }
  const hay = (tt, cat, d) => (tt === 'cena' && tupperDia(d) ? candTupper : cand[tt]).some(x => x.rec.pl !== 'primero' && x.cat === cat);
  const plan = colocar(cuotas(p, rnd, disp), rnd, hay);
  // Un sesgo por receta para esta semana y semilla: hace que cada semana elija platos distintos entre los que
  // cuadran parecido (C-NUT-VAR-3), sin depender del orden en que se miran.
  const sesgo = new Map(RECETAS.map(r => [r.id, rnd() * 0.6]));
  // Huecos del reparto que quedan después de esta comida (para no pasarse contando los que vienen).
  const pendientes = (d, c, cumple) => {
    let n = 0;
    for (let i = d; i < 7; i++) for (const tt of ['comida', 'cena']) {
      if (i === d && (tt === 'comida' || c === 'cena')) continue;
      if (cumple(plan[tt === 'comida' ? 'comidas' : 'cenas'][i])) n++;
    }
    return n;
  };
  const huecosHuevo = d => pendientes(d, 'cena', k => k === 'huevo'); // huecos de huevo de los días siguientes
  let usadas = new Map(); // id → veces
  let cuenta = { carne: 0, carneRoja: 0, procesada: 0, pescado: 0, azul: 0, huevo: 0, soja: 0, mundo: 0 };
  // Envases ya abiertos en la semana (C-NUT-COMPRA-3) y complementos ya puestos (POR_SEMANA).
  let abiertos = new Set(), complSemana = new Map();
  const maxSoja = p.dieta === 'omnivora' ? MAX_SOJA_OMNIVORA : Infinity;
  const dias = [];
  const complAfinar = compl.filter(k => ['energia', 'proteina', 'fruta'].includes(k.tipo));

  // Un día: elige los platos comida a comida (cada una apunta a lo que falta del día según el reparto) y lo afina.
  const montarDia = (d, ruido) => {
    const dia = nuevoDia(comidas);
    const us = new Map(usadas), cu = { ...cuenta }, ab = new Set(abiertos);
    let hechoK = 0, hechoP = 0, repartoQueda = 1;
    const famsDia = new Set();
    let huevoHoy = false, mundoHoy = 0;
    const mundoVale = x => !x.mundo || mundoCabe(d, mundoHoy, cu.mundo); // C-NUT-REC-5
    for (const c of comidas) {
      const tipo = TIPO_COMIDA[c];
      const share = reparto[c];
      const tk = Math.max(80, (total.kcal - hechoK) * share / repartoQueda);
      const tp = Math.max(3, (total.p - hechoP) * share / repartoQueda);
      repartoQueda -= share;
      const principal = c === 'comida' || c === 'cena';
      const cat = principal ? plan[c === 'comida' ? 'comidas' : 'cenas'][d] : undefined;
      const pool = (c === 'cena' && tupperDia(d) ? candTupper : cand[tipo]).filter(mundoVale);
      const vale = x => {
        if (principal && x.fam && famsDia.has(x.fam)) return false; // C-NUT-VAR-2
        if (x.huevo && (huevoHoy || (cat !== 'huevo' && cu.huevo + pendientes(d, c, k => k === 'huevo') >= FRECUENCIA.huevo[1]))) return false;
        if (x.procesada && cu.procesada >= maxProcesada) return false;
        if (x.soja && cu.soja >= maxSoja) return false; // C-NUT-0-3: con todo, la soja y el seitán, la excepción
        // Máximos de pescado, azul y carne, contando los huecos que el reparto les guarda (C-NUT-FREC-1).
        if (principal && clase(cat) !== 'mar' && esPescado(x.grupos) && cu.pescado + pendientes(d, c, k => clase(k) === 'mar') >= FRECUENCIA.pescado[1]) return false;
        if (principal && cat !== 'pescado-azul' && x.grupos.includes('pescado-azul') && cu.azul + pendientes(d, c, k => k === 'pescado-azul') >= FRECUENCIA.azul[1]) return false;
        if (clase(cat) !== 'carne' && esCarne(x.grupos) && cu.carne + pendientes(d, c, k => clase(k) === 'carne') >= FRECUENCIA.carne[1]) return false;
        if (cat !== 'carne-roja' && x.grupos.includes('carne-roja') && cu.carneRoja + pendientes(d, c, k => k === 'carne-roja') >= FRECUENCIA.carneRoja[1]) return false;
        return true;
      };
      let enTopes = () => true; // ¿la opción respeta los topes de la semana? (las últimas se cogen del grupo entero)
      const opcionesDe = pool => {
        const validas = pool.filter(vale);
        const libres = validas.filter(x => !us.has(x.rec.id));
        const base = libres.length ? libres : validas.length ? validas : pool;
        const ok = new Set(validas); enTopes = op => op.every(x => ok.has(x));
        if (!principal) return base.filter(x => x.rec.pl === 'unico').map(x => [x]);
        const deCat = x => (cat ? x.cat === cat : true);
        const primeros = base.filter(x => x.rec.pl === 'primero');
        const parejas = (segs, prs = primeros) => segs.flatMap(sg => prs.filter(pr => !(pr.huevo && sg.huevo) && !(pr.procesada && sg.procesada)).map(pr => [pr, sg]));
        let ops = [...base.filter(x => x.rec.pl === 'unico' && deCat(x)).map(x => [x]), ...parejas(base.filter(x => x.rec.pl === 'segundo' && deCat(x)))];
        if (!ops.length) { // nada de esa categoría: cualquiera que no repita la clase del otro plato principal
          const otra = c === 'cena' ? clase(plan.comidas[d]) : clase(plan.cenas[d]);
          const libre = x => x.cat && clase(x.cat) !== otra;
          ops = [...base.filter(x => x.rec.pl === 'unico' && libre(x)).map(x => [x]), ...parejas(base.filter(x => x.rec.pl === 'segundo' && libre(x)))];
        }
        // Lo último: cualquier plato único, o un primero y un segundo, del grupo (sin más reglas que el huevo y la procesada).
        if (!ops.length) ops = [...pool.filter(x => x.rec.pl === 'unico').map(x => [x]), ...parejas(pool.filter(x => x.rec.pl === 'segundo'), pool.filter(x => x.rec.pl === 'primero'))];
        return ops;
      };
      let opciones = opcionesDe(pool);
      // C-NUT-TUPPER-3: esa noche, mejor repetir una cena apta que llevarse una que no lo es (criterio del 21-12-2026).
      // Solo si no queda ninguna apta dentro de los topes de la semana (gustos, frecuencias, lo del mundo entre
      // semana…), la de siempre; el menú lo dice (aviso de variedad) y la cena no lleva la marca.
      if (c === 'cena' && tupperDia(d)) {
        const aptas = opciones.filter(enTopes);
        if (aptas.length) opciones = aptas;
        else {
          const deSiempre = opcionesDe(cand[tipo].filter(mundoVale));
          if (deSiempre.length && (!opciones.length || deSiempre.some(enTopes))) opciones = deSiempre;
        }
      }
      // Lo fijo de esta comida: café con leche en el desayuno sin bebida, fruta de postre en la comida.
      let mejor = null;
      for (const op of opciones) {
        const fijos = [];
        if (c === 'desayuno' && bebida && !op.some(x => x.bebida)) fijos.push({ c: bebida.id, k: 1 });
        if (c === 'comida' && postre) fijos.push({ c: postre.id, k: 1 });
        const fijo = fijos.reduce((s, x) => { const m = extra(x, p).macros; return { kcal: s.kcal + m.kcal, p: s.p + m.p }; }, { kcal: 0, p: 0 });
        const a = ajustar(op, tk, tp, fijo, errorDia, rangosDe(op, c));
        let pen = 0;
        for (const x of op) {
          const id = x.rec.id;
          if (us.has(id)) pen += 2 * us.get(id);
          if (anteriores.has(id)) pen += 0.35; // C-NUT-VAR-3: rotar semanas
          if (x.rec.temp.length) pen += x.rec.temp.includes(est) ? -0.1 : 0.6; // C-NUT-VAR-4
          if (p.gustos[id] === 'gusta') pen -= 0.15;
          pen += sesgo.get(id) || 0;
          if (x.soja && p.dieta === 'omnivora') pen += 0.5;
          if (x.moda && principal) pen += 0.1; // C-NUT-REC-4: en la vegana, de recurso
          if (x.huevo && !principal && tipo !== 'desayuno') pen += 0.4; // el huevo de la semana, mejor en un plato que en la merienda
          for (const e of x.envases) if (!ab.has(e)) pen += 0.12;
        }
        const sc = a.e + pen + rnd() * ruido;
        if (!mejor || sc < mejor.s) mejor = { s: sc, op, a, fijos };
      }
      const cm = dia[c];
      mejor.op.forEach((x, i) => {
        cm.platos.push({ r: x.rec.id, f: mejor.a.fs[i] });
        us.set(x.rec.id, (us.get(x.rec.id) || 0) + 1);
        if (x.fam && principal) famsDia.add(x.fam);
        if (x.huevo) { huevoHoy = true; cu.huevo++; }
        if (x.procesada) cu.procesada++;
        if (x.soja) cu.soja++;
        if (x.mundo) { mundoHoy++; cu.mundo++; }
        for (const e of x.envases) ab.add(e);
        if (esCarne(x.grupos)) cu.carne++;
        if (x.grupos.includes('carne-roja')) cu.carneRoja++;
        if (principal && esPescado(x.grupos)) cu.pescado++;
        if (principal && x.grupos.includes('pescado-azul')) cu.azul++;
      });
      cm.extras.push(...mejor.fijos);
      const m = macrosComida(cm, p);
      hechoK += m.kcal; hechoP += m.p;
    }
    // Complementos que contarían como huevo o procesada: solo si no rompen la frecuencia de la semana ni el día.
    const baseHuevo = cu.huevo, baseProc = cu.procesada;
    const puede = (dd, id) => {
      if (id === 'huevo-duro') return cuentaDia(dd, p).huevo === 0 && baseHuevo + huecosHuevo(d) < FRECUENCIA.huevo[1];
      if (id === 'pavo-lonchas') { const ya = Object.values(dd).reduce((s, cm) => s + cm.extras.filter(x => x.c === id).reduce((u, x) => u + x.k, 0), 0); return baseProc + ya < maxProcesada; }
      return true;
    };
    const hecho = limpiarMarcas(afinarDia(dia, comidas, p, obj, complAfinar, puede, complSemana, llevarDe(d)));
    const extrasHuevo = Object.values(hecho).reduce((s, cm) => s + cm.extras.filter(x => x.c === 'huevo-duro').reduce((u, x) => u + x.k, 0), 0);
    const extrasProc = Object.values(hecho).reduce((s, cm) => s + cm.extras.filter(x => x.c === 'pavo-lonchas').reduce((u, x) => u + x.k, 0), 0);
    cu.huevo += extrasHuevo; cu.procesada += extrasProc;
    const r = resumenDia(hecho, p), v = desvio(r, obj);
    // Romper un límite duro (C-NUT-SEG-8) cuenta mucho más que salirse de la banda.
    const roto = Math.max(0, duros.sueloK - v.k) + Math.max(0, v.p - duros.techoP);
    return { dia: hecho, us, cu, ab, ok: dentro(r, obj), malo: fueraDe(v.k, t.k) + fueraDe(v.p, t.p) + 10 * roto };
  };

  // C-NUT-MENU-5: si un día se queda fuera de la tolerancia, se vuelve a montar con otras opciones (hasta 12 intentos)
  // y se queda el más cercano. En cuanto un intento cumple, se para; y también si tres seguidos no mejoran (con lo
  // permitido no se puede, y seguir probando solo gasta tiempo).
  for (let d = 0; d < 7; d++) {
    let mejor = null, sinMejora = 0;
    for (let intento = 0; intento < 12 && !(mejor && mejor.ok) && sinMejora < 3; intento++) {
      const x = montarDia(d, 0.5 + intento * 0.4);
      if (!mejor || x.malo < mejor.malo - 0.01) sinMejora = 0; else sinMejora++;
      if (!mejor || x.malo < mejor.malo) mejor = x;
    }
    dias.push(mejor.dia); usadas = mejor.us; cuenta = mejor.cu; abiertos = mejor.ab;
    sumarExtras(complSemana, mejor.dia);
  }
  const menu = {
    semana, creado: new Date().toISOString(), semilla, comidas,
    objetivo: { kcal: obj.kcal, proteina: obj.proteina, grasa: obj.grasa, hidratos: obj.hidratos },
    seg: p.cuidados, ...(tup ? { tupper: tup } : {}), dias,
  };
  const avisos = avisosDe(menu, p, obj, usadas, cand);
  if (avisos.length) menu.avisos = avisos;
  return menu;
}

// ── Raciones de una semana con los platos ya elegidos (la IA, docs/nutricion.md C-NUT-IA-3) ──
// `platos`: 7 × { comida: [idReceta…] } (en comida y cena, un plato único o primero y segundo, en ese orden). Pone
// a cada comida su ración como montarSemana (apunta a lo que falta del día según el reparto, C-NUT-REP-2), con lo fijo
// (café con leche y fruta de postre, C-NUT-MENU-2), y afina el día con los mismos complementos y topes (C-NUT-MENU-4):
// el huevo duro y el pavo solo si no rompen las frecuencias de la semana. No elige ni cambia ningún plato: eso lo hace
// quien llama (propuesta.js), que ya ha comprobado que todos son candidatos. Devuelve el menú con sus avisos.
export function racionarSemana(ctx, platos) {
  const obj = ctx.objetivo;
  if (!obj || !obj.ok) throw new Error('Faltan datos para calcular el objetivo del día');
  const p = prefsDeCtx(ctx);
  const semana = ctx.semana || semanaISO();
  const reparto = REPARTO[p.comidas];
  const comidas = Object.keys(reparto);
  const cand = candidatas(p);
  const tup = mascaraPropia(ctx); // C-NUT-TUPPER-3: los complementos de la cena en tupper, solo lo que se lleva
  const info = new Map();
  for (const tt of Object.keys(cand)) for (const x of cand[tt]) info.set(x.rec.id, x);
  const compl = complementosVale(p);
  const bebida = compl.find(k => k.id === 'cafe-con-leche');
  const postre = compl.find(k => k.id === 'fruta-postre');
  const complAfinar = compl.filter(k => ['energia', 'proteina', 'fruta'].includes(k.tipo));
  const maxProcesada = p.hipertension ? PROCESADA_HIPERTENSION : FRECUENCIA.procesada[1];
  const t = tolerancia(obj);
  const errorDia = errorDe(obj);
  // En los casos de seguridad (flexible, ver afinar) cada plato se elige con todo su margen: lo que manda es el suelo
  // de energía y el techo de proteína, no el tamaño de la ración (que luego pesa al afinar, penPlato).
  const rangosDe = (op, c) => op.map(x => (esFlexible(p, obj) ? [p.renal ? FACTOR_MIN_RENAL : FACTOR_MIN, FACTOR_MAX] : rangoPlato(x.rec.id, c, p.renal)));
  const total = { kcal: obj.kcal * (1 + centro(t.k)), p: obj.proteina * (1 + centro(t.p)) };
  // Huevos y procesada de los platos de toda la semana (no dependen de la ración): los complementos se suman encima.
  const esqueleto = { dias: platos.map(d => Object.fromEntries(comidas.map(c => [c, { platos: (d[c] || []).map(r => ({ r, f: 1 })), extras: [] }]))) };
  const fr = resumenSemana(esqueleto, p).frecuencias;
  let extrasHuevo = 0, extrasProc = 0;
  const complSemana = new Map();
  const dias = [];
  for (let d = 0; d < 7; d++) {
    const dia = nuevoDia(comidas);
    let hechoK = 0, hechoP = 0, repartoQueda = 1;
    for (const c of comidas) {
      const share = reparto[c];
      const tk = Math.max(80, (total.kcal - hechoK) * share / repartoQueda);
      const tp = Math.max(3, (total.p - hechoP) * share / repartoQueda);
      repartoQueda -= share;
      const op = (platos[d][c] || []).map(id => info.get(id));
      if (!op.length || op.some(x => !x)) throw new Error('Plato que no es candidato: ' + c);
      const fijos = [];
      if (c === 'desayuno' && bebida && !op.some(x => x.bebida)) fijos.push({ c: bebida.id, k: 1 });
      if (c === 'comida' && postre) fijos.push({ c: postre.id, k: 1 });
      const fijo = fijos.reduce((s, x) => { const m = extra(x, p).macros; return { kcal: s.kcal + m.kcal, p: s.p + m.p }; }, { kcal: 0, p: 0 });
      const a = ajustar(op, tk, tp, fijo, errorDia, rangosDe(op, c));
      const cm = dia[c];
      op.forEach((x, i) => cm.platos.push({ r: x.rec.id, f: a.fs[i] }));
      cm.extras.push(...fijos);
      const m = macrosComida(cm, p);
      hechoK += m.kcal; hechoP += m.p;
    }
    const puede = (dd, id) => {
      if (id === 'huevo-duro') return cuentaDia(dd, p).huevo === 0 && fr.huevo + extrasHuevo < FRECUENCIA.huevo[1];
      if (id === 'pavo-lonchas') { const ya = Object.values(dd).reduce((s, cm) => s + cm.extras.filter(x => x.c === id).reduce((u, x) => u + x.k, 0), 0); return fr.procesada + extrasProc + ya < maxProcesada; }
      return true;
    };
    const hecho = limpiarMarcas(afinarDia(dia, comidas, p, obj, complAfinar, puede, complSemana, enTupper(tup, d) ? LLEVAR_CENA : null));
    sumarExtras(complSemana, hecho);
    for (const cm of Object.values(hecho)) for (const x of cm.extras) {
      if (x.c === 'huevo-duro') extrasHuevo += x.k;
      if (x.c === 'pavo-lonchas') extrasProc += x.k;
    }
    dias.push(hecho);
  }
  const menu = {
    semana, creado: new Date().toISOString(), semilla: Number.isInteger(ctx.semilla) ? ctx.semilla : 0, comidas,
    objetivo: { kcal: obj.kcal, proteina: obj.proteina, grasa: obj.grasa, hidratos: obj.hidratos },
    seg: p.cuidados, ...(tup ? { tupper: tup } : {}), dias,
  };
  const usadas = new Map();
  for (const d of dias) for (const cm of Object.values(d)) for (const x of cm.platos) usadas.set(x.r, (usadas.get(x.r) || 0) + 1);
  const avisos = avisosDe(menu, p, obj, usadas, cand);
  if (avisos.length) menu.avisos = avisos;
  return menu;
}

// C-NUT-MENU-6 y C-NUT-SEG: avisos del menú, separados por tipo. Con TCA (ocultarCifras) ningún texto habla de
// energía, proteína ni objetivos numéricos.
function avisosDe(menu, p, obj, usadas, cand) {
  const avisos = [];
  if (obj.seguridad) avisos.push({ tipo: 'seguridad', texto: obj.seguridad.texto });
  if (p.cuidados.includes('hipertension')) avisos.push({ tipo: 'seguridad', texto: 'Con la tensión alta, el menú no lleva curados, ahumados ni salsa de soja y pone fiambre como mucho una vez a la semana. Cocina con poca sal y pregunta a tu médico si tienes dudas.' });
  const fuera = menu.dias.filter(dd => !dentro(resumenDia(dd, p), obj)).length;
  if (fuera && p.renal) {
    // C-NUT-SEG-8: lo que no cuadra lo causa el riñón (mucha energía y poca proteína), no las preferencias. La causa
    // que se nombra es la de verdad: el peso bajo, el entreno (4 días o más) o, si no, ninguna en concreto.
    const causa = obj.imc > 0 && obj.imc < 18.5 ? 'Con tu riñón y tu peso bajo' : obj.factor >= 1.55 ? 'Con tu riñón y tanto entreno' : 'Con tu riñón';
    avisos.push({ tipo: 'seguridad', texto: obj.ocultarCifras
      ? `${causa}, este menú no cubre del todo lo que necesitas: consúltalo con tu nefrólogo o tu dietista-nutricionista.`
      : `${causa}, el menú no puede cubrir tu energía sin pasarse de proteína: consúltalo con tu nefrólogo o tu dietista-nutricionista.` });
  } else if (fuera) {
    const cuantos = fuera === 1 ? 'un día queda' : `${fuera} días quedan`;
    // Solo se culpa a las preferencias si las hay (dieta, alergias, sin lactosa, «no lo quiero» o rechazos).
    const hayPrefs = p.dieta !== 'omnivora' || p.sinLactosa || p.alergias.length > 0 || p.evitar.length > 0
      || Object.values(p.gustos).some(g => g === 'rechazo' || g === 'nogusta');
    // Con TCA no se habla de energía ni de proteína (C-NUT-SEG-4).
    const con = hayPrefs ? 'Con tus preferencias y alergias, ' : obj.ocultarCifras ? 'Esta semana, '
      : (obj.tolerancia || {}).energia === 'suelo' ? 'Para cubrir tu energía sin pasarte de proteína, ' : 'Con los platos disponibles, ';
    avisos.push({ tipo: 'objetivo', texto: obj.ocultarCifras
      ? `${con}${cuantos} menos equilibrado${fuera === 1 ? '' : 's'} de lo previsto: tómalo como orientación y, si puedes, consúltalo con un dietista-nutricionista.`
      : `${con}${cuantos} lejos de tu objetivo de energía o de proteína: tómalo como orientación y, si puedes, consúltalo con un dietista-nutricionista.` });
  }
  // Frecuencias que no se pudieron cumplir con lo permitido (p. ej. alergia a crustáceos y pocos pescados).
  const f = resumenSemana(menu, p).frecuencias;
  const pescadoPermitido = ['pescado-blanco', 'pescado-azul', 'marisco'].some(k => ['comida', 'cena'].some(tt => cand[tt].some(x => x.cat === k)));
  const faltan = [];
  if (pescadoPermitido && f.pescado < FRECUENCIA.pescado[0]) faltan.push(`pescado (${f.pescado} de 3)`);
  if (f.legumbre < FRECUENCIA.legumbre[0]) faltan.push(`legumbres (${f.legumbre} de 4)`);
  if (faltan.length) avisos.push({ tipo: 'frecuencia', texto: `Con tus alergias y gustos, esta semana no llego a las raciones recomendadas de ${faltan.join(' ni de ')}.` });
  // C-NUT-TUPPER-3: si con lo permitido alguna noche de tupper no tiene cena que se lleve bien, se dice (sin fingir).
  const sinLlevar = [0, 1, 2, 3, 4, 5, 6].filter(d => enTupper(menu.tupper, d) && cenaNoApta(menu, d));
  if (sinLlevar.length) avisos.push({ tipo: 'variedad', texto: `Con tus preferencias y alergias no siempre hay una cena que se lleve bien en tupper: ${sinLlevar.length === 1 ? 'la de una de tus noches fuera es' : `las de ${sinLlevar.length} de tus noches fuera son`} mejor para tomar en casa.` });
  const repes = [...usadas.values()].filter(n => n > 1).length;
  if (repes) avisos.push({ tipo: 'variedad', texto: `Con tus preferencias no hay platos para toda la semana sin repetir: ${repes === 1 ? 'se repite uno' : 'se repiten ' + repes}.` });
  return avisos;
}

// Atajo desde el estado de la app: objetivo, preferencias y semana. Devuelve { ok, menu, objetivo } o { ok: false, falta }.
export function menuDesdeEstado(S, { semana = semanaISO(), hoy = new Date(), semilla } = {}) {
  const objetivo = objetivosDiarios(datosNutricion(S, hoy));
  if (!objetivo.ok) return { ok: false, falta: objetivo.falta };
  const nut = (S && S.nutricion) || {};
  const anteriores = Array.isArray(nut.recientes) ? nut.recientes : [];
  const persona = S && S.persona && S.persona.nombre ? S.persona.nombre : (S && S.dueño) || '';
  const tupper = mascaraTupper(nut, semana); // C-NUT-TUPPER-1: las noches de tupper de esta semana
  const menu = montarSemana({ objetivo, nutricion: nut, semana, semilla: Number.isInteger(semilla) ? semilla : (nut.semilla || 0), anteriores, persona, ...(tupper ? { tupper } : {}) });
  return { ok: true, menu, objetivo };
}
// Recetas de un menú (para `recientes`, que la semana siguiente las evite).
export const recetasDe = menu => [...new Set(menu.dias.flatMap(d => Object.values(d).flatMap(cm => cm.platos.map(x => x.r))))];

// ── Resumen y frecuencias de la semana ──
export function resumenSemana(menu, p) {
  const dias = menu.dias.map(d => resumenDia(d, p));
  const f = { legumbre: 0, pescado: 0, azul: 0, carne: 0, carneRoja: 0, procesada: 0, huevo: 0 };
  for (const d of menu.dias) {
    for (const [c, cm] of Object.entries(d)) {
      const principal = c === 'comida' || c === 'cena';
      for (const x of cm.platos) {
        const pl = plato(x, p);
        if (!pl) continue;
        const g = gruposReceta(pl.receta, adaptarReceta(pl.receta, p).i);
        if (principal && g.includes('legumbre')) f.legumbre++;
        if (principal && esPescado(g)) f.pescado++;
        if (principal && g.includes('pescado-azul')) f.azul++;
        if (esCarne(g)) f.carne++;
        if (g.includes('carne-roja')) f.carneRoja++;
        if (conProcesada(pl.i)) f.procesada++;
        if (conHuevoLista(pl.i)) f.huevo++;
      }
      for (const x of cm.extras) {
        const ex = extra(x, p);
        if (!ex) continue;
        if (conProcesada(ex.i)) f.procesada += x.k;
        if (conHuevoLista(ex.i)) f.huevo += x.k;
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
// Al cambiar un plato, al menos tantas opciones si las hay (C-NUT-CAMBIO-1); las pantallas enseñan cinco.
export const MIN_ALTERNATIVAS = 3;
export function alternativas(menu, d, c, idx, fuente) {
  const p = prefsPantalla(fuente, menu);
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
  const huevoResto = Object.entries(dia).some(([cc, cm]) => cm.platos.some((x, i) => !(cc === c && i === idx) && conHuevoLista((plato(x, p) || { i: [] }).i)) || cm.extras.some(x => x.c === 'huevo-duro'));
  // Frecuencias de la semana sin este plato.
  const sin = { ...menu, dias: menu.dias.map((dd, i) => (i !== d ? dd : { ...dd, [c]: { ...dd[c], platos: dd[c].platos.filter((_, j) => j !== idx) } })) };
  const fr = resumenSemana(sin, p).frecuencias;
  const gA = gruposReceta(recA, adaptarReceta(recA, p).i);
  const maxProcesada = p.hipertension ? PROCESADA_HIPERTENSION : FRECUENCIA.procesada[1];
  const sojaSemana = sin.dias.flatMap(dd => Object.values(dd).flatMap(cm => cm.platos)).filter(x => { const r = receta(x.r); return r && esDeSoja(r); }).length;
  const sojaTope = p.dieta === 'omnivora' && sojaSemana >= MAX_SOJA_OMNIVORA;
  // C-NUT-REC-5: del mundo, solo el fin de semana y dentro de los topes (sin contar el plato que se cambia).
  const mundoDe = dd => Object.values(dd).reduce((s, cm) => s + cm.platos.filter(x => esMundo(receta(x.r))).length, 0);
  const mundoSi = mundoCabe(d, mundoDe(sin.dias[d]), sin.dias.reduce((s, dd) => s + mundoDe(dd), 0));
  // C-NUT-TUPPER-3: la cena de una noche de tupper (la del menú), solo por otra que se lleve bien.
  const llevar = c === 'cena' && enTupper(menu.tupper, d);
  const out = [];
  for (const rec of RECETAS) {
    if (rec.id === actual.r || !rec.c.includes(tipo) || rec.pl !== recA.pl || enSemana.has(rec.id) || rechazada(rec.id, p.gustos)) continue;
    const ad = adaptarReceta(rec, p);
    if (!ad) continue;
    const fam = familia(rec, ad.i);
    if (principal && fam && famsOtra.has(fam)) continue;
    const g = gruposReceta(rec, ad.i);
    if (conHuevoLista(ad.i) && (huevoResto || fr.huevo >= FRECUENCIA.huevo[1])) continue;
    if (principal) {
      if (fr.legumbre < FRECUENCIA.legumbre[0] && gA.includes('legumbre') && !g.includes('legumbre')) continue;
      if (fr.pescado < FRECUENCIA.pescado[0] && esPescado(gA) && !esPescado(g)) continue;
      if (fr.azul < FRECUENCIA.azul[0] && gA.includes('pescado-azul') && !g.includes('pescado-azul')) continue;
      if (esPescado(g) && fr.pescado >= FRECUENCIA.pescado[1]) continue;
    }
    if (esCarne(g) && fr.carne >= FRECUENCIA.carne[1]) continue;
    if (g.includes('carne-roja') && fr.carneRoja >= FRECUENCIA.carneRoja[1]) continue;
    if (conProcesada(ad.i) && fr.procesada >= maxProcesada) continue;
    if (sojaTope && esDeSoja(rec)) continue; // C-NUT-0-3
    if (esModa(rec) && !modaVale(p)) continue; // C-NUT-REC-4
    if (esMundo(rec) && !mundoSi) continue; // C-NUT-REC-5
    if (llevar && rec.tupper !== true) continue; // C-NUT-TUPPER-3
    const m1 = macros(ad.i);
    const f = acotarPlato(rec.id, c, pl.macros.kcal / Math.max(1, m1.kcal), p.renal);
    const x = plato({ r: rec.id, f }, p);
    if (!x) continue;
    const dk = Math.abs(x.macros.kcal - pl.macros.kcal) / Math.max(1, pl.macros.kcal);
    const dp = Math.abs(x.macros.p - pl.macros.p);
    const rp = dp / Math.max(1, pl.macros.p);
    // Cerca: ±15 % de energía y la proteína parecida. Si así salen menos de tres, también las de ±30 % y una
    // proteína a menos del 40 %, detrás (que haya entre tres y cinco opciones de verdad).
    const cerca = dk <= 0.15 && (dp <= 8 || rp <= 0.25);
    if (!cerca && (dk > 0.3 || (dp > 8 && rp > 0.4))) continue;
    out.push({ r: rec.id, f, kcal: x.macros.kcal, p: x.macros.p, d: (cerca ? 0 : 10) + dk + dp / Math.max(10, pl.macros.p), cerca });
  }
  out.sort((a, b) => a.d - b.d || a.r.localeCompare(b.r));
  const cercanas = out.filter(x => x.cerca).length;
  return out.slice(0, Math.max(cercanas, Math.min(out.length, MIN_ALTERNATIVAS))).map(({ d: _, cerca: _c, ...x }) => x);
}
// Cambia el plato por la primera alternativa que no esté en `saltar` (las ya vistas, para ir rotando).
// Devuelve { menu (nuevo, sin tocar el de entrada), plato } o null si no hay ninguna.
export function cambiarPlato(menu, d, c, idx, fuente, { saltar = [] } = {}) {
  const alt = alternativas(menu, d, c, idx, fuente).filter(x => !saltar.includes(x.r));
  if (!alt.length) return null;
  const nuevo = JSON.parse(JSON.stringify(menu));
  nuevo.dias[d][c].platos[idx] = { r: alt[0].r, f: alt[0].f };
  return { menu: nuevo, plato: nuevo.dias[d][c].platos[idx] };
}

// ── Lista de la compra (C-NUT-COMPRA) ──
// Suma los gramos de la semana (o de los días pedidos), los agrupa por secciones y los redondea a unidades de compra.
export const plural = u => (/[aeiouáéíóú]$/.test(u) ? u + 's' : /k$/.test(u) ? u + 's' : u + 'es');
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
// `pareja` (C-NUT-JUNTOS-11): las raciones de la pareja en los platos comunes ([{ d, c, i, r, f }], de
// racionesPareja): se suman con la versión para los dos de cada plato (sin los gustos propios de esta persona).
export function listaCompra(menu, fuente, { dias = [0, 1, 2, 3, 4, 5, 6], pareja = null } = {}) {
  const p = prefsPantalla(fuente, menu);
  const suma = new Map();
  const sumar = l => l.forEach(([id, g]) => suma.set(id, (suma.get(id) || 0) + g));
  for (const d of dias) {
    const dia = menu.dias[d];
    if (!dia) continue;
    for (const cm of Object.values(dia)) {
      for (const x of cm.platos) { const pl = plato(x, p); if (pl) sumar(pl.i); }
      for (const x of cm.extras) { const ex = extra(x, p); if (ex) sumar(ex.i); }
    }
  }
  if (Array.isArray(pareja) && pareja.length) {
    const pp = { ...p, evitar: [] };
    for (const x of pareja) {
      if (!dias.includes(x.d)) continue;
      const pl = plato({ r: x.r, f: x.f }, pp);
      if (pl) sumar(pl.i);
    }
  }
  const secciones = Object.keys(SECCIONES).map(s => ({ id: s, nombre: SECCIONES[s], items: [], ...(s === 'basicos' ? { casa: true } : {}) }));
  const porId = Object.fromEntries(secciones.map(s => [s.id, s]));
  for (const [id, g] of suma) {
    const a = ALIMENTOS[id];
    if (!a || g <= 0 || id === 'agua') continue;
    const sec = enCasa(a, g) ? 'basicos' : a.sec;
    porId[sec].items.push({ id, nombre: a.n, gramos: Math.round(g), ...cantidadCompra(id, g), ...(a.revisar ? { revisar: true } : {}) });
  }
  for (const s of secciones) s.items.sort((x, y) => x.nombre.localeCompare(y.nombre, 'es'));
  // «Seguro que lo tienes en casa» va siempre al final (las pantallas lo enseñan plegado).
  return { secciones: secciones.filter(s => s.items.length) };
}
// C-NUT-COMPRA-3: lo que casi todo el mundo tiene en casa (sal, especias, aceite, harina, miel…) y lo de despensa que
// dura (arroz, pasta, avena, legumbres secas…) si la semana usa menos del 40 % de un paquete.
export const USO_CASA = 0.4;
export function enCasa(a, g) {
  if (a.compra.tipo === 'bas' || a.casa === 1) return true;
  return a.casa === 2 && g < USO_CASA * a.compra.tam;
}

// ── Detalle de un plato para las pantallas ──
// `fuente`: el estado (S) o S.nutricion; `menu`: el menú del que sale el plato (lleva la marca `seg`).
export function detallePlato(x, fuente, menu = null) {
  const p = prefsPantalla(fuente, menu);
  const pl = plato(x, p);
  if (!pl) return null;
  return {
    id: pl.receta.id, nombre: pl.receta.n, tiempo: pl.receta.t, dificultad: pl.receta.dif, pasos: [...pl.receta.pasos],
    ingredientes: pl.i.map(([id, g]) => ({ id, nombre: ALIMENTOS[id].n, gramos: g, basico: ALIMENTOS[id].compra.tipo === 'bas' })),
    cambios: pl.cambios.map(c => ({ de: ALIMENTOS[c.de].n, a: c.a ? ALIMENTOS[c.a].n : null })),
    notas: [...pl.notas],
    macros: { ...pl.macros },
  };
}

// ── Ajustar las raciones a un objetivo nuevo sin cambiar los platos (pantallas: «Ajustar las raciones») ──
// Mismas recetas en los mismos huecos (también las cambiadas a mano): escala los factores a la energía nueva y afina
// cada día como al montarlo (C-NUT-MENU-4), pudiendo quitar, subir o añadir complementos sin romper las frecuencias
// de huevo y procesada; la bebida del desayuno y la fruta de postre se quedan. Los avisos se recalculan.
// Respeta los límites duros de seguridad (limitesDuros, C-NUT-SEG-8) a través de afinar y, con el riñón, deja bajar
// los platos hasta FACTOR_MIN_RENAL. `S`: el estado de la app (los cuidados salen de él y del objetivo, no de la marca
// `seg` del menú, como al montarlo). Devuelve { menu (nuevo, sin tocar el de entrada), fuera: días que no cuadran }.
export function ajustarRaciones(menu, S, objetivo = null) {
  if (!esEstadoApp(S)) throw new TypeError('Nutrición: pasa el estado de la app (S), no S.nutricion');
  if (!objetivo || !objetivo.ok) throw new Error('Faltan datos para calcular el objetivo del día');
  const p = preferencias({ ...S, nutricion: { ...(S.nutricion || {}), menu: null } }, objetivo);
  const compl = complementosVale(p).filter(k => ['energia', 'proteina', 'fruta'].includes(k.tipo));
  const comidas = menu.comidas;
  const maxProcesada = p.hipertension ? PROCESADA_HIPERTENSION : FRECUENCIA.procesada[1];
  const escala = menu.objetivo && menu.objetivo.kcal > 0 ? objetivo.kcal / menu.objetivo.kcal : 1;
  const fijo = (c, id) => (c === 'desayuno' && id === 'cafe-con-leche') || (c === 'comida' && id === 'fruta-postre');
  const clonar = d => Object.fromEntries(comidas.map(c => [c, { platos: ((d[c] || {}).platos || []).map(x => ({ ...x })), extras: ((d[c] || {}).extras || []).map(x => ({ ...x })) }]));
  const dias = menu.dias.map(clonar);
  const semana = () => dias.map(d => cuentaDia(d, p));
  for (let i = 0; i < 7; i++) {
    const dia = dias[i];
    for (const c of comidas) {
      dia[c].platos.forEach(x => { x.f = acotarPlato(x.r, c, x.f * escala, p.renal); });
      dia[c].extras.forEach(x => { if (!fijo(c, x.c)) x.añadido = true; });
    }
    // Huevo y procesada del resto de la semana (los días ya ajustados y los que faltan), para no pasarse.
    const resto = semana().filter((_, j) => j !== i).reduce((s, x) => ({ huevo: s.huevo + x.huevo, procesada: s.procesada + x.procesada }), { huevo: 0, procesada: 0 });
    const puede = (dd, id) => {
      const hoy = cuentaDia(dd, p);
      if (id === 'huevo-duro') return hoy.huevo === 0 && resto.huevo < FRECUENCIA.huevo[1];
      if (id === 'pavo-lonchas') return resto.procesada + hoy.procesada < maxProcesada;
      return true;
    };
    const otros = new Map();
    dias.forEach((dd, j) => { if (j !== i) sumarExtras(otros, dd); });
    dias[i] = limpiarMarcas(afinarDia(dia, comidas, p, objetivo, compl, puede, otros, enTupper(menu.tupper, i) ? LLEVAR_CENA : null));
  }
  const nuevo = { ...menu, objetivo: { kcal: objetivo.kcal, proteina: objetivo.proteina, grasa: objetivo.grasa, hidratos: objetivo.hidratos }, seg: p.cuidados, dias };
  delete nuevo.avisos;
  const usadas = new Map();
  for (const d of dias) for (const cm of Object.values(d)) for (const x of cm.platos) usadas.set(x.r, (usadas.get(x.r) || 0) + 1);
  const avisos = avisosDe(nuevo, p, objetivo, usadas, candidatas(p));
  if (avisos.length) nuevo.avisos = avisos;
  return { menu: nuevo, fuera: dias.filter(d => !dentro(resumenDia(d, p), objetivo)).length };
}
