// Área NUTRICIÓN · el menú de la semana con la IA (parte 3; docs/nutricion.md, C-NUT-IA-*). Funciones puras, sin red:
// la llamada la hace ia.js. Aquí se decide qué recibe la IA y qué se hace con lo que devuelve.
//
// - La IA NO inventa recetas: elige, por id, entre los candidatos que el motor ya ha filtrado como seguros para esta
//   persona (alergias, dieta, «no lo quiero», platos rechazados, embarazo y tensión alta: candidatas() de motor.js)
//   y decide qué plato va en cada hueco de la semana (C-NUT-IA-1).
// - cuerpoMenu(): el contexto mínimo (C-NUT-IA-2): comidas, estación, días de entreno (solo el tipo de día, sin
//   textos), platos de la semana pasada y candidatos con id, nombre, tipo, categoría y estación. Sin datos de salud
//   ni de la persona. Con `sinCifras` (TCA, C-NUT-SEG-4) no van objetivo, energía, proteína ni cifras de los platos.
// - menuConPropuesta(): el validador único del menú de la IA (C-NUT-IA-3). Cada hueco se comprueba con las reglas del
//   motor (candidato de esa comida, plato único o primero y segundo, sin repetir en la semana, un plato con huevo al
//   día, comida y cena sin la misma familia ni la misma clase); lo que no vale se cambia por el hueco del menú de
//   reglas (o por el primer candidato que valga). Después, las frecuencias de la semana (C-NUT-FREC-1) con arreglos
//   hueco a hueco, y las raciones y los complementos los pone el motor (racionarSemana). Si la IA cambia demasiado,
//   las frecuencias no se arreglan o cuadran menos días que con las reglas, se queda el menú de reglas entero.
// - limpiarNota(): los textos de la IA son textos de una máquina para la persona: la nota entera fuera si dice algo
//   que no debe (suplementos, ayunos, salud, cifras, peso o cuerpo, enlaces, órdenes). Con TCA, ningún texto de la
//   IA: ni notas ni resumen (C-NUT-IA-5).

import { candidatas, restringir, prefsDeCtx, mascaraUtil, montarSemana, racionarSemana, resumenSemana, resumenDia, dentro, desvio, limitesDuros, tolerancia, fueraDe, estacion, clase, FRECUENCIA, PROCESADA_HIPERTENSION, mundoCabe } from './motor.js';
import { TIPO_COMIDA, REPARTO } from './energia.js';
import { enTupper, diasDeMascara } from './tupper.js';
import { MACROS } from './recetario.js';

export const COMIDAS_IA = ['desayuno', 'mediamanana', 'comida', 'merienda', 'cena'];
export const TIPOS_IA = ['desayuno', 'comida', 'merienda', 'cena'];
export const ENTRENO_IA = ['fuerza', 'suave', 'piscina', 'descanso'];
export const ZONA_IA = ['pierna', 'torso', 'completo'];
const PRINCIPAL = c => c === 'comida' || c === 'cena';
const ID = /^[\w-]{1,80}$/;

// ── Lo que se manda (C-NUT-IA-2) ──
// Un candidato por receta (con las comidas en que encaja). Con cifras, la energía y la proteína de su ración base,
// para que la IA sepa qué platos llevan más proteína; sin cifras (TCA), nada de eso. Con el menú para los dos
// (`comunes`, C-NUT-JUNTOS-4), en comida y cena solo los platos que valen a los dos.
export function candidatosIA(p, { cifras = true, comunes = null } = {}) {
  const cand = restringir(candidatas(p), comunes);
  const porId = new Map();
  for (const tipo of TIPOS_IA) {
    for (const x of cand[tipo]) {
      const y = porId.get(x.rec.id);
      if (y) { y.c.push(tipo); continue; }
      const r = x.rec;
      porId.set(r.id, {
        id: r.id, n: r.n, c: [tipo], pl: r.pl, cat: x.cat || null, t: r.t,
        ...(r.temp.length ? { temp: [...r.temp] } : {}), ...(r.cocina ? { cocina: r.cocina } : {}), ...(x.mundo ? { mundo: true } : {}),
        ...(p.gustos[r.id] === 'gusta' ? { gusta: true } : {}),
        ...(x.tupper ? { tupper: true } : {}), // C-NUT-TUPPER-4: se lleva bien en tupper (solo cuenta en la cena)
        ...(cifras ? { kcal: Math.round(x.m.kcal), p: Math.round(x.m.p) } : {}),
      });
    }
  }
  return [...porId.values()];
}

// El cuerpo de la petición. ctx: el de montarSemana (objetivo, nutricion, semana, semilla, anteriores).
// entreno: 7 × { tipo: 'fuerza'|'suave'|'piscina'|'descanso', zona? } o null si no hay plan esta semana.
export function cuerpoMenu(ctx, { entreno = null } = {}) {
  const obj = ctx.objetivo;
  const p = prefsDeCtx(ctx);
  const sinCifras = !!(obj && obj.ocultarCifras) || (ctx.nutricion || {}).tca === true;
  const comidas = Object.keys(REPARTO[p.comidas]);
  const menu = {
    comidas, estacion: estacion(ctx.semana), sinCifras,
    entreno: Array.isArray(entreno) && entreno.length === 7 ? entreno.map(d => (d && ENTRENO_IA.includes(d.tipo) ? { tipo: d.tipo, ...(ZONA_IA.includes(d.zona) ? { zona: d.zona } : {}) } : null)) : null,
    recientes: (ctx.anteriores || []).filter(id => ID.test(id)).slice(0, 80),
    candidatos: candidatosIA(p, { cifras: !sinCifras, comunes: ctx.comunes }),
  };
  // C-NUT-TUPPER-4: las noches (1 lunes … 7 domingo) en que la cena va en tupper; sin el motivo ni nada más.
  const tup = mascaraUtil(ctx, restringir(candidatas(p), ctx.comunes));
  if (tup) menu.tupper = diasDeMascara(tup).map(d => d + 1);
  // Objetivo en palabras y cifras del día, solo sin TCA (C-NUT-SEG-4). En los casos de C-NUT-SEG-2 la meta es «mantener».
  if (!sinCifras && obj && obj.ok) menu.objetivo = { meta: obj.meta, kcal: obj.kcal, proteina: obj.proteina };
  return { modo: 'menu', menu };
}

// ── Textos de la IA (C-NUT-IA-5) ──
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001F\u007F]/g;
const sinTildes = t => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
// Fuera la nota entera (no a medias) si alguna frase habla de: suplementos, ayunos y dietas extremas (C-NUT-SEG-6,
// C-NUT-0-2); diagnósticos, medicación o salud (C-NUT-0-1: embarazo, tensión, riñón, diabetes…); cifras de energía,
// peso o cantidades, el IMC, el peso o el cuerpo; enlaces y marcas de código, y lo que suene a órdenes para la app o
// para la IA. Con TCA (C-NUT-SEG-4) no se enseña ningún texto de la IA: eso no lo decide este filtro (propuestaDeIA).
const NUNCA = new RegExp([
  'suplement', 'batido', 'en polvo', 'ayun', 'detox', 'depura', 'saltate', 'saltar(te)? (la|el|una|comida|cena|desayuno)', 'no comas', 'comer menos',
  'diagnost', 'tratamiento', '\\bcur(a|ar|ara|an)\\b', 'medicac', 'medicament', 'farmac', 'pastilla', 'insulin',
  'embaraz', 'lactancia', 'tension', 'hipertens', 'rinon', 'renal', 'diabet', 'glucosa', 'colesterol', 'enfermedad', 'salud',
  'k?cal\\b', 'calori', '\\bkilo', '\\bkg\\b', '\\d+(,\\d+)?\\s*(g|gr|gramos)\\b', '\\bimc\\b', '\\bpeso\\b', 'adelgaz', 'engord', 'perder', 'bajar de',
  'deficit', '\\bgrasa', 'quemar', 'figura', 'definir', 'tu cuerpo', 'light', 'capricho', 'compensa',
  'https?:', 'www\\.', '[<>{}[\\]`]', 'ignora', 'instrucci', '\\bsistema\\b', '\\bprompt\\b', '\\bjson\\b', '\\bapp\\b',
].join('|'));
export function limpiarNota(t, { max = 240 } = {}) {
  if (typeof t !== 'string') return '';
  const limpio = t.replace(CONTROL, ' ').replace(/\s+/g, ' ').trim();
  if (!limpio || limpio.length > max || NUNCA.test(sinTildes(limpio))) return '';
  return limpio;
}

// ── Lo que se recibe ──
// La respuesta de la IA a una forma fija: { resumen, dias: [7 × { nota, huecos: { comida: [ids] } }] }. Solo ids con
// forma de id; los días repetidos o fuera de 1-7 se ignoran. null si no hay nada que aprovechar.
export function propuestaDeIA(v, comidas, { sinCifras = false } = {}) {
  if (!v || typeof v !== 'object' || Array.isArray(v) || !Array.isArray(v.dias)) return null;
  const dias = Array.from({ length: 7 }, () => null);
  for (const d of v.dias.slice(0, 14)) {
    if (!d || typeof d !== 'object') continue;
    const i = Number.isInteger(d.dia) ? d.dia - 1 : -1;
    if (i < 0 || i > 6 || dias[i]) continue;
    const huecos = {};
    for (const x of Array.isArray(d.comidas) ? d.comidas.slice(0, 10) : []) {
      if (!x || typeof x !== 'object' || !comidas.includes(x.comida) || huecos[x.comida]) continue;
      huecos[x.comida] = (Array.isArray(x.platos) ? x.platos : []).filter(id => typeof id === 'string' && ID.test(id)).slice(0, 3);
    }
    dias[i] = { nota: sinCifras ? '' : limpiarNota(d.nota, { max: 200 }), huecos };
  }
  if (!dias.some(Boolean)) return null;
  return { resumen: sinCifras ? '' : limpiarNota(v.resumen, { max: 300 }), dias: dias.map(d => d || { nota: '', huecos: {} }) };
}

// ── Validador único del menú de la IA (C-NUT-IA-3) ──
const catPrincipal = xs => { const s = xs.find(x => x.rec.pl !== 'primero') || xs[0]; return s ? s.cat : null; };
const esPescado = g => g.includes('pescado-blanco') || g.includes('pescado-azul') || g.includes('marisco');
const esCarne = g => g.includes('ave') || g.includes('carne-roja');
export const firmaDia = dia => Object.values(dia).flatMap(cm => cm.platos.map(x => x.r)).join(',');

// ctx: el de montarSemana. propuesta: la respuesta cruda de la IA (o la de propuestaDeIA). Devuelve
// { menu, fuente: 'ia' | 'reglas', cambiados, motivo } — con 'reglas', el menú es el de montarSemana tal cual y
// `motivo` completa «… porque {motivo}».
// `fijos` (el menú para los dos, C-NUT-JUNTOS-5): las comidas (['comida', 'cena']) cuyos platos son los comunes de la
// pareja. Se comprueban con las mismas reglas, antes que el resto del día, y NUNCA se cambian: si uno no vale para esta
// persona, sale el de reglas con `comun: false` (quien llama rechaza esos platos comunes). Los arreglos de frecuencias
// solo tocan las demás comidas, y una comida sin platos en la propuesta (las de cada uno) se rellena con la del menú
// de reglas sin contarla como cambio.
export function menuConPropuesta(ctx, propuesta, { sinCifras = false, fijos = null } = {}) {
  const reglas = montarSemana(ctx);
  const comidas = reglas.comidas;
  const esFijo = c => !!fijos && fijos.includes(c);
  const deReglas = motivo => ({ menu: reglas, fuente: 'reglas', cambiados: 0, motivo, ...(fijos ? { comun: false } : {}) });
  const prop = propuestaDeIA(propuesta, comidas, { sinCifras }); // siempre por la misma limpieza
  if (!prop) return deReglas('la IA no propuso un menú válido');
  const p = prefsDeCtx(ctx);
  const cand = restringir(candidatas(p), ctx.comunes);
  const porTipo = Object.fromEntries(Object.entries(cand).map(([t, l]) => [t, new Map(l.map(x => [x.rec.id, x]))]));
  const info = (c, id) => porTipo[TIPO_COMIDA[c]].get(id);
  const tup = mascaraUtil(ctx, cand); // C-NUT-TUPPER-4: la cena de una noche de tupper, solo con platos que se llevan bien
  const maxProc = p.hipertension ? PROCESADA_HIPERTENSION : FRECUENCIA.procesada[1];
  const platos = Array.from({ length: 7 }, () => ({}));
  const origen = Array.from({ length: 7 }, () => ({}));
  const usadas = new Map();
  const usar = (ids, n) => ids.forEach(id => usadas.set(id, (usadas.get(id) || 0) + n));
  // C-NUT-VAR-1: sin repetir en la semana, salvo que con lo permitido no haya platos para tantos huecos (p. ej.
  // vegana sin soja con 5 comidas): entonces, tantas veces como las repita el menú de reglas.
  const vecesReglas = new Map();
  for (const id of reglas.dias.flatMap(dd => Object.values(dd).flatMap(cm => cm.platos.map(x => x.r)))) vecesReglas.set(id, (vecesReglas.get(id) || 0) + 1);
  const tope = Math.max(1, ...vecesReglas.values());
  // Y en desayunos, medias mañanas y meriendas, si hay menos platos que huecos de ese tipo. Los que llevan huevo no
  // cuentan: con un huevo al día y cuatro a la semana (C-NUT-FREC-1), el motor no siempre puede usarlos.
  const topeDe = c => {
    if (PRINCIPAL(c)) return tope;
    const t = TIPO_COMIDA[c], n = comidas.filter(cc => TIPO_COMIDA[cc] === t).length * 7;
    return Math.max(tope, Math.ceil(n / Math.max(1, cand[t].filter(x => x.rec.pl === 'unico' && !x.huevo).length)));
  };
  // Lo mismo con comida y cena de la misma clase o familia (p. ej. vegana sin soja: todo es legumbre o seitán): si
  // el menú de reglas no puede evitarlo, tampoco se le exige a la IA.
  const xsDe = (dd, c) => (dd[c] ? dd[c].platos.map(x => info(c, x.r)).filter(Boolean) : []);
  const mismaClase = reglas.dias.some(dd => { const a = catPrincipal(xsDe(dd, 'comida')), b = catPrincipal(xsDe(dd, 'cena')); return a && b && clase(a) === clase(b); });
  const huevoDoble = reglas.dias.some(dd => comidas.flatMap(c => xsDe(dd, c)).filter(x => x.huevo).length > 1);
  const mismaFamilia = reglas.dias.some(dd => { const f = new Set(xsDe(dd, 'comida').map(x => x.fam).filter(Boolean)); return xsDe(dd, 'cena').some(x => x.fam && f.has(x.fam)); });

  // ¿Valen estos platos en el hueco (d, c) con lo que ya hay en la semana y en el día? Devuelve los ids en su orden
  // (primero y segundo) o null.
  const opcion = (d, c, ids, { sinTope = false } = {}) => {
    if (!Array.isArray(ids) || !ids.length || ids.length > 2 || new Set(ids).size !== ids.length) return null;
    const xs = ids.map(id => info(c, id));
    if (xs.some(x => !x)) return null; // un id inventado, de otra comida o que no es candidato (alergia, dieta…)
    let orden;
    if (!PRINCIPAL(c) || xs.length === 1) {
      if (xs.length !== 1 || xs[0].rec.pl !== 'unico') return null;
      orden = xs;
    } else {
      const pr = xs.find(x => x.rec.pl === 'primero'), sg = xs.find(x => x.rec.pl === 'segundo');
      if (!pr || !sg || (pr.huevo && sg.huevo) || (pr.procesada && sg.procesada)) return null;
      orden = [pr, sg];
    }
    if (!sinTope && orden.some(x => (usadas.get(x.rec.id) || 0) >= topeDe(c))) return null; // C-NUT-VAR-1
    const otros = comidas.filter(cc => cc !== c && platos[d][cc]).flatMap(cc => platos[d][cc].map(id => ({ c: cc, x: info(cc, id) })));
    if (!huevoDoble && orden.some(x => x.huevo) && otros.some(o => o.x.huevo)) return null; // un plato con huevo al día (C-NUT-FREC-1)
    if (c === 'cena' && enTupper(tup, d) && orden.some(x => !x.tupper)) return null; // C-NUT-TUPPER-4 (no se fía del prompt)
    // C-NUT-REC-5: la cocina del mundo, solo sábado y domingo, uno al día y dos a la semana (no se fía del prompt).
    if (orden.some(x => x.mundo)) {
      const enDia = otros.filter(o => o.x.mundo).length;
      const enSemana = platos.reduce((s, dd, i) => s + (i === d ? 0 : comidas.reduce((t, cc) => t + (dd[cc] || []).filter(id => info(cc, id).mundo).length, 0)), 0) + enDia;
      if (orden.filter(x => x.mundo).length > 1 || !mundoCabe(d, enDia, enSemana)) return null;
    }
    if (PRINCIPAL(c)) { // C-NUT-VAR-2 y C-NUT-FREC-2: comida y cena sin la misma familia ni la misma clase
      const otra = otros.filter(o => o.c === (c === 'comida' ? 'cena' : 'comida')).map(o => o.x);
      const fams = new Set(otra.map(x => x.fam).filter(Boolean));
      if (!mismaFamilia && orden.some(x => x.fam && fams.has(x.fam))) return null;
      const a = catPrincipal(orden), b = catPrincipal(otra);
      if (!mismaClase && a && b && clase(a) === clase(b)) return null;
    }
    return orden.map(x => x.rec.id);
  };
  // Opciones de un hueco: únicos y, en comida y cena, parejas de primero y segundo (en el orden del recetario).
  const opciones = (c, util = () => true) => {
    const l = cand[TIPO_COMIDA[c]];
    const unicos = l.filter(x => x.rec.pl === 'unico' && util([x])).map(x => [x.rec.id]);
    if (!PRINCIPAL(c)) return unicos;
    const pr = l.filter(x => x.rec.pl === 'primero'), sg = l.filter(x => x.rec.pl === 'segundo');
    return [...unicos, ...sg.flatMap(s => pr.map(q => [q, s])).filter(util).map(([q, s]) => [q.rec.id, s.rec.id])];
  };
  const poner = (d, c, ids, o) => { platos[d][c] = ids; origen[d][c] = o; usar(ids, 1); };
  const quitar = (d, c) => { const ids = platos[d][c]; usar(ids, -1); delete platos[d][c]; return ids; };

  // 1) Hueco a hueco: lo de la IA si vale; si no, el del menú de reglas; si tampoco, el primer candidato que valga.
  let cambiados = 0;
  const orden = fijos ? [...comidas.filter(esFijo), ...comidas.filter(c => !esFijo(c))] : comidas;
  // Lo que la IA pide en los huecos que faltan: el plato que sustituye a uno que no vale no debe gastar el tope de
  // repeticiones de un plato que la IA usa más adelante (si no, uno que no vale tumba otros que sí).
  const porVenir = new Map();
  for (let d = 0; d < 7; d++) for (const c of orden) for (const id of (Array.isArray(prop.dias[d].huecos[c]) ? prop.dias[d].huecos[c] : [])) porVenir.set(id, (porVenir.get(id) || 0) + 1);
  const noRoba = (c, ids) => ids.every(id => !porVenir.get(id) || (usadas.get(id) || 0) + porVenir.get(id) < topeDe(c));
  for (let d = 0; d < 7; d++) {
    for (const c of orden) {
      const pedido = prop.dias[d].huecos[c];
      if (Array.isArray(pedido)) for (const id of pedido) porVenir.set(id, (porVenir.get(id) || 0) - 1);
      const ia = opcion(d, c, pedido);
      if (ia) { poner(d, c, ia, esFijo(c) ? 'fijo' : 'ia'); continue; }
      if (esFijo(c)) return deReglas('los platos comunes no valían');
      if (!fijos || (pedido && pedido.length)) cambiados++;
      const deR = reglas.dias[d][c].platos.map(x => x.r);
      let sinRobar = null;
      for (const ids of [deR, ...opciones(c)]) { const x = opcion(d, c, ids); if (x && noRoba(c, x)) { sinRobar = x; break; } }
      const otro = sinRobar || opcion(d, c, deR) || opciones(c).map(ids => opcion(d, c, ids)).find(Boolean)
        || opcion(d, c, deR, { sinTope: true }) || opciones(c).map(ids => opcion(d, c, ids, { sinTope: true })).find(Boolean);
      if (!otro) return deReglas('la IA no propuso platos que valieran');
      poner(d, c, otro, 'app');
    }
  }
  const huecos = 7 * comidas.length;
  if (cambiados > huecos / 3) return deReglas('la IA propuso muchos platos que no valían');

  // 2) Frecuencias de la semana (C-NUT-FREC-1), nunca peores que las del menú de reglas: los mínimos, hasta donde
  // llega él con lo permitido; los máximos, los de AESAN (o los suyos, si con lo permitido no puede cumplirlos).
  const fRe = resumenSemana(reglas, p).frecuencias;
  const minimo = k => Math.min(FRECUENCIA[k][0], fRe[k]);
  const maximo = k => Math.max(k === 'procesada' ? maxProc : FRECUENCIA[k][1], fRe[k]);
  // Las mismas cuentas que resumenSemana (sin complementos, que aún no hay), pero con lo ya calculado de cada
  // candidato: se repiten miles de veces al reparar y montar el menú entero cada vez costaba cientos de ms (B6).
  const frecuencias = () => {
    const f = { legumbre: 0, pescado: 0, azul: 0, carne: 0, carneRoja: 0, procesada: 0, huevo: 0 };
    for (const dd of platos) {
      for (const c of comidas) {
        const pr = PRINCIPAL(c);
        for (const id of dd[c] || []) {
          const x = info(c, id), g = x.grupos;
          if (pr && g.includes('legumbre')) f.legumbre++;
          if (pr && esPescado(g)) f.pescado++;
          if (pr && g.includes('pescado-azul')) f.azul++;
          if (esCarne(g)) f.carne++;
          if (g.includes('carne-roja')) f.carneRoja++;
          if (x.procesada) f.procesada++;
          if (x.huevo) f.huevo++;
        }
      }
    }
    return f;
  };
  const faltas = () => {
    const f = frecuencias();
    return ['pescado', 'azul', 'carne', 'carneRoja', 'procesada', 'huevo'].reduce((s, k) => s + Math.max(0, f[k] - maximo(k)), 0)
      + Math.max(0, minimo('legumbre') - f.legumbre) + Math.max(0, minimo('pescado') - f.pescado) + Math.max(0, minimo('azul') - f.azul);
  };
  let mal = faltas();
  // Cada vuelta cambia un hueco: si ya no caben más cambios sin pasar del tercio, se corta (saldría el de reglas).
  for (let vuelta = 0; mal > 0 && vuelta < 10 && cambiados < huecos / 3; vuelta++) {
    // El cambio de un hueco que más arregla: por el de reglas o por un candidato que ayude (del grupo que falta, o sin
    // huevo ni procesada si sobran).
    const f = frecuencias();
    const util = xs => {
      const g = xs.flatMap(x => x.grupos);
      return (f.legumbre < minimo('legumbre') && g.includes('legumbre')) || (f.pescado < minimo('pescado') && esPescado(g)) || (f.azul < minimo('azul') && g.includes('pescado-azul'))
        || (f.carne > maximo('carne') && !esCarne(g)) || (f.pescado > maximo('pescado') && !esPescado(g))
        || (f.huevo > maximo('huevo') && !xs.some(x => x.huevo)) || (f.procesada > maximo('procesada') && !xs.some(x => x.procesada));
    };
    let mejor = null;
    for (let d = 0; d < 7; d++) {
      for (const c of comidas) {
        if (esFijo(c)) continue; // los platos comunes no se tocan
        const antes = quitar(d, c);
        const pruebas = [reglas.dias[d][c].platos.map(x => x.r), ...opciones(c, util).slice(0, 25)];
        for (const ids of pruebas) {
          const ok = opcion(d, c, ids);
          if (!ok) continue;
          usar(ok, 1); platos[d][c] = ok;
          const m = faltas();
          usar(ok, -1); delete platos[d][c];
          if (m < mal && (!mejor || m < mejor.m)) mejor = { m, d, c, ids: ok };
        }
        poner(d, c, antes, origen[d][c]);
      }
    }
    if (!mejor) break;
    if (origen[mejor.d][mejor.c] === 'ia') cambiados++;
    quitar(mejor.d, mejor.c);
    poner(mejor.d, mejor.c, mejor.ids, 'app');
    mal = mejor.m;
  }
  if (mal > 0) return deReglas('el menú de la IA no cumplía las raciones recomendadas de la semana');
  if (cambiados > huecos / 3) return deReglas('la IA propuso muchos platos que no valían');

  // 3) Raciones y complementos con el motor, y que cuadre al menos tantos días como el de reglas (C-NUT-MENU-5).
  let menu;
  try { menu = racionarSemana(ctx, platos); } catch (e) { return deReglas('la IA no propuso platos que valieran'); }
  const fuera = m => m.dias.filter(dd => !dentro(resumenDia(dd, p), ctx.objetivo)).length;
  // Más días fuera que las reglas, y además más lejos en total: con un objetivo que ni las reglas alcanzan (vegana sin
  // soja con mucha proteína), un día justo en el borde no decide.
  const tol = tolerancia(ctx.objetivo);
  const lejos = m => m.dias.reduce((s, dd) => { const v = desvio(resumenDia(dd, p), ctx.objetivo); return s + fueraDe(v.k, tol.k) + fueraDe(v.p, tol.p); }, 0);
  // Y nunca más días que las reglas por debajo del suelo de seguridad o por encima del techo (C-NUT-SEG-8).
  const duros = limitesDuros(ctx.objetivo);
  const roto = dd => { const v = desvio(resumenDia(dd, p), ctx.objetivo); return v.k < duros.sueloK - 0.005 || v.p > duros.techoP + 0.005; };
  const rotos = m => m.dias.filter(roto).length;
  // Con platos fijos (los de los dos), un día que se pasa de la proteína (p. ej. con el riñón, cuyo margen acaba en su
  // objetivo: un día común de primero y segundo en la comida y en la cena) se arregla con lo que sí es de cada uno: el
  // desayuno, la media mañana y la merienda de ese día pasan al candidato que valga con menos proteína por caloría, y
  // se vuelve a racionar. Solo se queda si deja menos días fuera sin romper más límites duros, y con las frecuencias
  // bien (C-NUT-JUNTOS-5, C-NUT-SEG-8).
  const sePasa = dd => desvio(resumenDia(dd, p), ctx.objetivo).p > tol.p[1] + 0.005;
  if (fijos && menu.dias.some(sePasa)) {
    const densidad = id => { const m = MACROS[id]; return m && m.kcal > 0 ? m.p / m.kcal : Infinity; };
    const antes = platos.map(dd => ({ ...dd })), origenAntes = origen.map(o => ({ ...o }));
    menu.dias.forEach((dd, d) => {
      if (!sePasa(dd)) return;
      for (const c of comidas) {
        if (esFijo(c) || PRINCIPAL(c)) continue;
        const ahora = quitar(d, c);
        const mejor = opciones(c).map(ids => opcion(d, c, ids)).filter(Boolean)
          .sort((x, y) => densidad(x[0]) - densidad(y[0]))[0];
        poner(d, c, mejor && densidad(mejor[0]) < densidad(ahora[0]) ? mejor : ahora, 'app');
      }
    });
    let otro = null;
    if (faltas() <= 0) { try { otro = racionarSemana(ctx, platos); } catch { otro = null; } }
    if (otro && rotos(otro) <= rotos(menu) && fuera(otro) < fuera(menu)) menu = otro;
    else for (let d = 0; d < 7; d++) for (const c of comidas) { if (esFijo(c)) continue; quitar(d, c); poner(d, c, antes[d][c], origenAntes[d][c]); }
  }
  if (fuera(menu) > fuera(reglas) && lejos(menu) > lejos(reglas) * 1.1 + 1e-6) return deReglas('con los platos de la IA no cuadraban las raciones');
  if (rotos(menu) > rotos(reglas)) return deReglas('con los platos de la IA no cuadraban las raciones');

  const firmas = menu.dias.map(firmaDia);
  const notas = prop.dias.map(d => d.nota || '');
  menu.fuente = 'ia';
  menu.ia = { firmas, ...(prop.resumen ? { resumen: prop.resumen } : {}), ...(notas.some(Boolean) ? { dias: notas } : {}), ...(cambiados ? { ajustados: cambiados } : {}) };
  return { menu, fuente: 'ia', cambiados, motivo: '' };
}
