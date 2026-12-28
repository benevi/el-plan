// Área ENTRENADOR · la semana con reglas: reparto de días (C-REP-*), volumen semanal (C-VOL-*), descarga
// (C-DESCARGA-1), plan semanal sin IA, estado de cada día y reorganizar lo que queda cuando se pierde un día.

import { estado, cambiar, hoyISO } from '../../nucleo/estado.js';
import { es } from '../../nucleo/ui.js';
import { semanaISO, diaSemana } from '../../nucleo/modelo.js';
import { tendencias } from '../../reglas/contexto.js';
import { sesionesHechas, semanaDescarga, seriesDescarga, topeSeries } from '../../reglas/progresion.js';
import { ex, ZONAS, disponibles, nivelesZona, riesgo, fueraDeZona } from '../../reglas/catalogo.js';
import { MUSCULOS, OBJETIVOS, DIAS, LUGARES } from '../../datos/constantes.js';
import { validarSesion, topeMinutos, esUltimoRecurso } from './validar.js';
import { GRANDES, PEQUEÑOS, volumenObjetivo, volumenSemana, directas, patron, empujeTiron, MUSCULOS_PATRON, PATRONES, nPrincipalesTxt } from './volumen.js';
import { sigueJuntos } from './esqueleto.js';
import { lugaresPosibles, piscinaVetada, lugarSinPiscina, conPareja, paraDia } from '../../reglas/ayudante.js';
import { PLANTILLAS, montarDia, objetivosDe, tiene, lista, minus, minusNombre, sincronizarDosis, contextoDia, valePrincipal, dosis, porQueEjercicio, tiempoEj, tiempoSesionExacto, riesgoHoy, programarIntervalos, conLineaJuntos } from './dia.js';

// Zonas en las que la piscina descarga (cardio sin impacto).
const ZONAS_CARGA = ['cadera_lateral', 'rodilla', 'lumbar', 'tobillo_pie'];

// El volumen (C-VOL-1 a C-VOL-4) se mide en volumen.js, igual para las reglas, la IA y el check-in.
export { volumenObjetivo, volumenSemana };
// Días seguidos en el calendario, también domingo → lunes (el plan se repite cada semana).
const seguido = (a, b) => b === (a % 7) + 1;
// Días del plan que caen justo antes o justo después (en el calendario) de d.
const vecinos = (dias, d) => dias.filter(o => seguido(o.diaSemana, d.diaSemana) || seguido(d.diaSemana, o.diaSemana));
// C-REP-1 · Músculos grandes con ≥ 4 series directas en dos días seguidos. `dias[1]` es el día que se recorta:
// el segundo del par o, en domingo → lunes, el domingo (para no tocar el primer día de la semana).
export function choquesSeguidos(dias) {
  const out = [];
  dias.forEach(a => dias.filter(b => seguido(a.diaSemana, b.diaSemana)).forEach(b => GRANDES.forEach(m => {
    if (directas(a, m) >= 4 && directas(b, m) >= 4) out.push({ m, dias: b.diaSemana === 1 ? [b.diaSemana, a.diaSemana] : [a.diaSemana, b.diaSemana] });
  })));
  return out;
}

// Ajustes por cómo van las cosas (peso, cintura, dolor, constancia). Cambian el plan y se explican.
export function ajustesPorTendencia(S) {
  const t = tendencias(S), out = { cardioExtra: 0, rehabExtra: false, notas: [] };
  // C-ANA-3 y C-ANA-4 · Cardio extra solo con datos suficientes, constancia ≥ 75 % y sin que la cintura baje.
  if (tiene(S, 'perder') && t.peso.suficiente && t.peso.noBaja) {
    if (t.cintura.baja) out.notas.push(`Tu peso no baja, pero la cintura sí (${es(t.cintura.cambio)} cm): vas bien, no cambio el cardio.`);
    else if (t.constancia != null && t.constancia >= 75) { out.cardioExtra = 5; out.notas.push(`Tu peso no ha bajado en ${t.peso.dias} días (${t.peso.cambio >= 0 ? '+' : ''}${es(t.peso.cambio)} kg): subo 5 minutos el cardio. Mira también la cintura: si baja, vas bien.`); }
    else out.notas.push('Tu peso no baja, pero antes de añadir cardio toca cumplir las sesiones previstas.');
  }
  // C-ANA-6 · Pérdida de más de un 1 % por semana durante 3 semanas.
  if (t.perdidaRapida) out.notas.push('Estás bajando más de un 1 % de tu peso por semana: a ese ritmo se suele perder músculo. Prioriza la fuerza y busca un ritmo más suave, de 0,5 a 1 % por semana.');
  const sube = t.dolor.filter(d => d.tendencia === 'sube');
  if (sube.length) { out.rehabExtra = true; out.notas.push(`El dolor de ${lista(sube.map(d => minus(d.nombre)))} ha subido estas dos semanas: más rehabilitación y menos carga en esa zona.`); }
  if (t.constancia != null && t.constancia < 50 && sesionesHechas(S).length >= 4) out.notas.push(`Estas 4 semanas has hecho ${es(t.sesionesPorSemana)} ${+t.sesionesPorSemana === 1 ? 'sesión' : 'sesiones'} por semana de ${S.perfil.disponibilidad.dias} previstas: mejor un plan realista que uno que no se cumple.`);
  return out;
}

// ── C-REP-2 · Repartos de 1 a 6 días (D5) ──
// Días por defecto si no los ha marcado. Principiante con 4 días: L, X, V y S [Decisión 10]. Como mucho 6
// días: siempre al menos 1 de descanso completo.
const HORARIO = {
  1: { 1: [3], 2: [1, 4], 3: [1, 3, 5], 4: [1, 3, 5, 6], 5: [1, 2, 3, 5, 6], 6: [1, 2, 3, 4, 5, 6] },
  2: { 1: [3], 2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 4, 5], 6: [1, 2, 3, 4, 5, 6] },
};
const horario = (nivel, n) => HORARIO[nivel === 1 ? 1 : 2][Math.max(1, Math.min(6, n || 3))].slice();
export const diasPorDefecto = S => {
  const d = S.perfil.disponibilidad;
  return d.diasSemana.length ? d.diasSemana.slice().sort((a, b) => a - b).slice(0, 6) : horario(+S.perfil.nivel || 1, d.dias || 3);
};

// Elige k de los días (índices) sin días de calendario seguidos si se puede; a igualdad, los primeros.
function repartirSinSeguidos(dias, k) {
  let mejor = null;
  const prueba = (desde, sel) => {
    if (sel.length === k) {
      const seguidos = sel.filter((i, j) => j && dias[i] - dias[sel[j - 1]] === 1).length;
      if (!mejor || seguidos < mejor.seguidos) mejor = { sel: sel.slice(), seguidos };
      return;
    }
    for (let i = desde; i < dias.length; i++) prueba(i + 1, [...sel, i]);
  };
  prueba(0, []);
  return mejor ? mejor.sel : [];
}
// Tipo de cada día (en orden). Día «suave»: cardio, core y movilidad.
function reparto(S, dias) {
  const n = dias.length, nivel = +S.perfil.nivel || 1;
  const soloSalud = objetivosDe(S).every(o => o === 'salud' || o === 'natacion');
  if (soloSalud) {
    if (nivel === 1 && n > 4) { // principiante: como mucho 4 días de fuerza
      const sel = repartirSinSeguidos(dias, 4); let j = 0;
      return dias.map((_, i) => (sel.includes(i) ? (j++ % 2 ? 'fullA' : 'salud') : 'suave'));
    }
    return Array.from({ length: n }, (_, i) => (i % 2 ? 'fullA' : 'salud'));
  }
  const full = ['fullA', 'fullB', 'fullC'];
  if (n <= 3) return full.slice(0, n); // C-REP-3: con 3 días, cuerpo completo × 3 para todos los niveles
  if (nivel === 1) {
    if (n === 4) return ['fullA', 'fullB', 'fullA', 'fullB'];
    // Principiante: como mucho 4 días de fuerza; con 5 o 6, cuerpo completo × 3 y días suaves alternos.
    const sel = repartirSinSeguidos(dias, 3);
    let j = 0;
    return dias.map((_, i) => (sel.includes(i) ? full[j++] : 'suave'));
  }
  if (n === 4) return ['torso', 'pierna', 'torso', 'pierna'];
  if (n === 5) return ['torso', 'pierna', 'suave', 'torso', 'pierna'];
  return ['empuje', 'tiron', 'pierna', 'empuje', 'tiron', 'pierna'];
}

// C-REP-6 · Días de piscina (fuente única; C-OBJ-2 remite aquí).
export function diasPiscina(S, n, lugares) {
  if (!lugares.includes('piscina')) return 0;
  if (lugares.length === 1) return n;
  const objs = objetivosDe(S);
  if (objs[0] === 'natacion') return n >= 4 ? 2 : n >= 2 ? 1 : 0;
  if (objs.includes('natacion') && n >= 3) return 1;
  const carga = S.perfil.lesiones.some(l => l.activa && ZONAS_CARGA.includes(l.zona));
  if (n >= 3 && (carga || tiene(S, 'perder') || tiene(S, 'resistencia') || tiene(S, 'salud'))) return 1;
  return 0;
}
// Coloca la piscina en los días suaves o detrás de un día de pierna (o de cuerpo completo).
function conPiscina(S, dias, nPisc) {
  if (!nPisc) return reparto(S, dias);
  if (nPisc >= dias.length) return dias.map(() => 'piscina');
  let tipos = reparto(S, dias);
  let quedan = nPisc;
  tipos = tipos.map(t => (t === 'suave' && quedan > 0 ? (quedan--, 'piscina') : t));
  if (!quedan) return tipos;
  // Sin días suaves libres: reparto para los días de seco y la piscina detrás de pierna.
  const seco = reparto(S, dias.slice(0, dias.length - quedan));
  const out = [];
  for (let i = 0; i < dias.length; i++) {
    const tras = i > 0 && /pierna|full/.test(out[i - 1]) && dias[i] - dias[i - 1] === 1;
    if (quedan > 0 && (dias.length - i <= quedan || tras || !seco.length)) { out.push('piscina'); quedan--; } else out.push(seco.shift() || 'suave');
  }
  return out;
}

// Con días comunes con la pareja (C-JUNTOS-4): se parte del reparto de siempre con su piscina (C-REP-2, C-REP-6) y
// solo se cambian de sitio los tipos para que cada día común caiga en su lugar: un día común de piscina toma la
// piscina de un día libre (si no hay, ese día pasa a piscina) y un día común en seco que tenía piscina la cede a un
// día libre en seco (si no hay, ese día es suave). Así no aparecen días de fuerza de más ni se pierde el reparto.
function tiposConFijos(S, dias, nPisc, fijos) {
  const tipos = conPiscina(S, dias, nPisc);
  const libre = i => !fijos[dias[i]];
  const cambiar = (i, quiere) => {
    const j = tipos.findIndex((t, k) => k !== i && libre(k) && (quiere === 'piscina' ? t === 'piscina' : t !== 'piscina'));
    if (j >= 0) [tipos[i], tipos[j]] = [tipos[j], tipos[i]];
    else tipos[i] = quiere === 'piscina' ? 'piscina' : 'suave';
  };
  dias.forEach((d, i) => {
    if (fijos[d] === 'piscina' && tipos[i] !== 'piscina') cambiar(i, 'piscina');
    else if (fijos[d] && fijos[d] !== 'piscina' && tipos[i] === 'piscina') cambiar(i, 'seco');
  });
  return tipos;
}
// Los días comunes que valen para este plan: solo de los días pedidos, con un lugar conocido y nunca la piscina si
// la tiene vetada (C-AYUDA-6 sigue mandando: entrenar juntos no la levanta, C-JUNTOS-8).
export function fijosValidos(S, fijos, dias) {
  const out = {};
  Object.entries(fijos || {}).forEach(([k, l]) => {
    const d = +k;
    if (!dias.includes(d) || !Object.prototype.hasOwnProperty.call(LUGARES, l)) return;
    if (l === 'piscina' && piscinaVetada(S)) return;
    out[d] = l;
  });
  return out;
}

// Los tipos de día que tendrá un plan nuevo en unos días (C-REP-2 con sus reglas para días seguidos, C-REP-6) con los
// días comunes en su lugar (C-JUNTOS-4), sin contar lo hecho: es lo que se comparte para la sesión juntos
// (C-JUNTOS-11). La misma cuenta que planReglas (repartoSemana), para que lo publicado sea lo que de verdad toca.
// { diaSemana: tipo }.
export function tiposDeLaSemana(S, { dias, lugares, fijos = {}, minutos }) {
  const ds = [...new Set(dias || [])].filter(d => d >= 1 && d <= 7);
  if (!ds.length) return {};
  const r = repartoSemana(S, { dias: ds, lugares, fijos, minutos: minutos || S.perfil.disponibilidad.minutos }, []);
  return Object.fromEntries(r.out.map(d => [d.diaSemana, d.tipo]));
}
const claseTipo = t => (t === 'piscina' ? 'piscina' : t === 'suave' ? 'suave' : 'fuerza');

// Día suave (C-REP-2): cardio continuo a ritmo cómodo, core y movilidad. No lleva ejercicios de fuerza
// (rol «principal»): la movilidad va en el calentamiento y el core suave antes de los estiramientos.
function diaSuave(S, { lugar, minutos, k, usados, extraCardio, juntos }) {
  const d = montarDia(S, { lugar, minutos, tipo: 'suave', huecos: ['core', 'core'], k, usados, futuro: true, ...(juntos ? { juntos } : {}) });
  const niveles = nivelesZona(S.perfil);
  const pool = disponibles(S.perfil, lugar).filter(e => riesgo(e, niveles) === 'ok');
  const core = d.ejercicios.filter(x => x.rol === 'principal' && ex(x.id));
  d.ejercicios = d.ejercicios.filter(x => x.rol !== 'principal');
  pool.filter(e => e.m[0] === 'movilidad' && !d.calentamiento.some(t => t.id === e.id)).sort((a, b) => a.niv - b.niv || a.id.localeCompare(b.id)).slice(k % 2, (k % 2) + 2)
    .forEach(e => d.calentamiento.push({ id: e.id, nombre: e.n, detalle: `${e.d[0]} × ${e.d[1]}, lento y sin dolor.`, duracion: '2 min' }));
  d.vuelta.unshift(...core.map(x => ({ id: x.id, nombre: ex(x.id).n, detalle: `Core suave: ${x.series} × ${x.reps}, descanso ${x.descanso} s.`, duracion: '4 min' })));
  const min = Math.max(15, Math.min(45, (+minutos || 45) - 25)) + (extraCardio || 0);
  const nota = `${min} min a ritmo cómodo: puedes hablar con frases completas.`;
  const hay = d.ejercicios.find(x => x.rol === 'cardio');
  if (hay) Object.assign(hay, { reps: `${min} min`, nota });
  else {
    const c = pool.filter(e => e.m[0] === 'cardio' && e.t === 'tiempo').sort((a, b) => a.niv - b.niv || a.id.localeCompare(b.id))[k % 2] || pool.find(e => e.m[0] === 'cardio' && e.t === 'tiempo');
    if (c) d.ejercicios.push({ id: c.id, rol: 'cardio', series: 1, reps: `${min} min`, descanso: 0, nota });
  }
  d.nombre = 'Día suave'; d.tipo = 'suave'; d.foco = 'Cardio suave, core y movilidad';
  d.explicacion = ['Día suave: cardio a ritmo cómodo, core y movilidad para recuperar entre los días de fuerza.', ...d.explicacion.slice(1).filter(t => !/^Cuerpo completo|^Dosis/.test(t))];
  return d;
}

// Los ejercicios comunes de cada día con sesión juntos mientras se monta la semana (C-JUNTOS-11).
const COMUNES = new WeakMap();
const protegido = (d, x) => !!(COMUNES.get(d) && COMUNES.get(d).has(x.id));
// Generar los días con unos tipos dados.
// fijos: { diaSemana: lugar } de los días comunes con la pareja (C-JUNTOS-4): van en ese lugar y, para la dosis de la
// barra, cuentan como acompañado (C-JUNTOS-8).
// juntos: { diaSemana: esqueleto de esta persona } de los días con sesión juntos (C-JUNTOS-11): sus huecos, su cardio
// y sus minutos (los comunes, nunca más de los pedidos, C-TIEMPO-1), solo si el tipo del día es el del esqueleto.
function generar(S, dias, tipos, { minutos, seco, t, fijos = {}, usados0 = {}, juntos = {} }) {
  const usados = { ...usados0 };
  return dias.map((d, i) => {
    const tipo = fijos[d] === 'piscina' ? 'piscina' : fijos[d] && tipos[i] === 'piscina' ? 'fullA' : tipos[i];
    const lugar = tipo === 'piscina' ? 'piscina' : fijos[d] || seco;
    const Sd = fijos[d] ? conPareja(S) : S;
    const j = fijos[d] && juntos[d] && juntos[d].tipo === tipo && juntos[d].lugar === lugar ? juntos[d] : null;
    const op = { lugar, minutos: j ? Math.min(+minutos || 60, j.minutos || 90) : minutos, k: i, usados, futuro: true, extraCardio: t.cardioExtra, rehabExtra: t.rehabExtra, ...(j ? { juntos: j } : {}) };
    const dia = tipo === 'suave' ? diaSuave(Sd, op) : montarDia(Sd, { ...op, tipo });
    const out = { diaSemana: d, ...dia, tipo: dia.tipo || tipo, nombre: dia.nombre, ...(fijos[d] ? { juntos: true } : {}), ...(j ? { juntosH: j.h } : {}) };
    if (j) {
      // Los ejercicios comunes que han entrado: los siguientes pasos de la semana no los quitan (salvo los límites de
      // cada uno: tiempo, techo, C-REP-1) ni añaden otros a ese día si ya tiene 3 principales.
      const comunes = new Set(j.huecos.filter(h => h.comun && h.id).map(h => h.id));
      COMUNES.set(out, new Set(out.ejercicios.filter(x => x.rol === 'principal' && comunes.has(x.id)).map(x => x.id)));
    }
    return out;
  });
}
// Los tipos de los días con sesión juntos (C-JUNTOS-11): el del esqueleto, cambiándolo por el de otro día que no es
// común (así no cambia el reparto: C-REP-2) o, si no hay, poniéndolo en su sitio, pero solo dentro de su clase
// (fuerza, suave o piscina): un día suave no pasa a ser de fuerza ni al revés. Devuelve los días en que no se puede.
function tiposJuntos(dias, tipos, juntos, fijos) {
  const no = [];
  dias.forEach((d, i) => {
    const j = juntos[d];
    if (!j || !fijos[d] || tipos[i] === j.tipo) return;
    if (claseTipo(tipos[i]) !== claseTipo(j.tipo)) { no.push(d); return; }
    const k = tipos.findIndex((x, n) => n !== i && x === j.tipo && !(juntos[dias[n]] && fijos[dias[n]]));
    if (k >= 0) [tipos[i], tipos[k]] = [tipos[k], tipos[i]]; else tipos[i] = j.tipo;
  });
  return no;
}

// Ningún principal por debajo de 2 series al recortar (C-DOSIS-2, C-DOSIS-3, C-TIEMPO-2: «mínimo 2», S9): si así no
// se respeta el techo, fuera el ejercicio entero.
const minSeries = () => 2;
// Quita series del músculo m en el día d hasta dejar menos de `tope` directas (C-REP-1).
function recortarDia(d, m, tope) {
  const conM = () => d.ejercicios.filter(x => x.rol === 'principal' && ex(x.id) && ex(x.id).m.includes(m));
  while (directas(d, m) > tope) {
    const c = conM().filter(x => x.series > minSeries(ex(x.id))).sort((a, b) => b.series - a.series)[0];
    if (c) { c.series--; continue; }
    // Antes que un ejercicio común de la sesión juntos, otro (C-JUNTOS-11); si solo quedan comunes, también.
    const quitar = conM().filter(x => !protegido(d, x)).pop() || conM().pop(); if (!quitar) break;
    d.ejercicios.splice(d.ejercicios.indexOf(quitar), 1);
  }
}

// Series por ejercicio hasta las que puede llegar el relleno de volumen (C-DOSIS-2 y C-VOL-1, decisión D-B de
// Víctor del 21-11-2026): principiante 3, intermedio y avanzado 4. Si con eso no se llega a la banda, se añade
// otro ejercicio del mismo músculo (añadirEjercicio) en vez de más series.
export const topeRelleno = nivel => topeSeries(nivel);
// Otro principal del músculo m en un día de seco (D-B): de su nivel, sin riesgo en una zona activa, que quepa
// en los minutos del día y sin pasar el máximo por sesión, el techo semanal ni crear un choque de C-REP-1.
// Un día partido (torso, pierna, empuje, tirón) solo recibe músculos de su plantilla: nada de una extensión de
// cuádriceps en «Torso» ni de un press de banca en «Pierna y glúteo» (el nombre del día tiene que ser verdad).
const PARTIDOS = ['torso', 'pierna', 'empuje', 'tiron'];
export const cabeEnTipo = (tipo, m) => !PARTIDOS.includes(tipo) || PLANTILLAS[tipo].huecos.includes(m);
// ¿x es el único principal de su patrón (empuje, tirón, rodilla, cadera) en el día? Entonces no se quita para cuadrar
// volumen: un cuerpo completo se quedaría sin tirón o sin pierna (C-REP-4).
const unicoDeSuPatron = (d, x) => {
  const p = ex(x.id) && patron(ex(x.id));
  return !!p && d.ejercicios.filter(y => y.rol === 'principal' && ex(y.id) && patron(ex(y.id)) === p).length <= 1;
};
function añadirEjercicio(S, out, d, m, obj, vol, { fueraDelTipo = false, hastaTres = false } = {}) {
  if (d.lugar === 'piscina' || d.tipo === 'suave' || (!fueraDelTipo && !cabeEnTipo(d.tipo, m))) return false;
  // Un día con sesión juntos lleva los ejercicios del esqueleto (los mismos en los dos móviles): con 3 principales o
  // más no se le añaden otros; lo que falte de volumen va en series o en los demás días (C-JUNTOS-11).
  if (COMUNES.has(d) && nPrin(d) >= 3) return false;
  const ctx = contextoDia(S, { lugar: d.lugar, minutos: d.minutos, futuro: true });
  const enSemana = new Set(out.flatMap(o => o.ejercicios.map(x => x.id)));
  const fuera = e => +fueraDeZona(e.id, ctx.bandas || {});
  const cand = ctx.pool.filter(e => valePrincipal(S, e, ctx, m) && e.niv <= ctx.nivel && !d.ejercicios.some(x => x.id === e.id) && riesgoHoy(e, ctx.niveles, ctx.bandas) === 'ok')
    // Las variantes para una rodilla o un hombro tocados, solo si esa zona lo está (C-VOL-4); si no, al final.
    .sort((a, b) => fuera(a) - fuera(b) || enSemana.has(a.id) - enSemana.has(b.id) || (b.s || []).length - (a.s || []).length || a.id.localeCompare(b.id));
  // Cuando no cabe tal cual, el más corto primero: es el que mejor cuadra el validador con pocos minutos.
  if (hastaTres) cand.sort((a, b) => fuera(a) - fuera(b) || tiempoEj({ id: a.id, ...dosis(S, a, 2, d.lugar) }) - tiempoEj({ id: b.id, ...dosis(S, b, 2, d.lugar) }));
  const iPrin = d.ejercicios.filter(x => x.rol === 'principal').length;
  for (const e of cand) {
    const dz = dosis(S, e, Math.max(2, iPrin), d.lugar);
    let series = Math.min(dz.series, topeRelleno(obj.nivel), Math.ceil(obj.musculos[m].min - (vol[m] || 0)));
    series = Math.max(2, series);
    if (e.m.some(mm => directas(d, mm) + series > obj.sesion)) continue;
    if ([...e.m, ...(e.s || [])].some(mm => obj.musculos[mm] && (vol[mm] || 0) + series * (e.m.includes(mm) ? 1 : 0.5) > obj.musculos[mm].techo)) continue;
    if (e.m.some(mm => GRANDES.includes(mm) && directas(d, mm) + series >= 4 && vecinos(out, d).some(o => directas(o, mm) >= 4))) continue;
    const x = { id: e.id, rol: 'principal', ...dz, series };
    // Si no cabe en los minutos del día, con menos series (mínimo 2); si ni así, el siguiente (un aislamiento, más corto).
    const tope = topeMinutos(+d.minutos || 60);
    // Medido con el ejercicio ya en su sitio (C-TIEMPO-1): así cuenta el descanso tras la última serie del que iba último.
    const pos0 = d.ejercicios.map(y => y.rol).lastIndexOf('principal') + 1;
    const largo = () => { d.ejercicios.splice(pos0, 0, x); const t = tiempoSesionExacto(d); d.ejercicios.splice(pos0, 1); return t > tope + 0.01; };
    while (largo() && x.series > 2) x.series--;
    // Para llegar a 3 principales sí entra: el día pasa luego por el validador, que con pocos minutos lo cuadra con la
    // superserie (C-TIEMPO-3) o, si ni así, deja 2 con su aviso de último recurso (C-TIEMPO-2).
    if (largo() && !(hastaTres && nPrin(d) < 3)) continue;
    x.nota = porQueEjercicio(S, e, { i: iPrin, d: x, an: {}, carga: {}, niveles: ctx.niveles, dolorHoy: {} });
    const pos = d.ejercicios.map(y => y.rol).lastIndexOf('principal') + 1;
    d.ejercicios.splice(pos, 0, x);
    return true;
  }
  return false;
}
// C-VOL-1 y C-VOL-2 · Recorta hasta el techo, rellena hasta el mínimo y vuelve a comprobar el techo; nunca añade
// series a un ejercicio con r en una zona activa, ni pasa el máximo por sesión, ni crea un choque de C-REP-1.
// previos: días ya entrenados (o la sesión de hoy ya abierta) de esta semana; cuentan para el volumen y C-REP-1,
// pero no se tocan.
// El relleno va primero al músculo más lejos de su banda (auditoría del 25-12-2026: el glúteo, que suma como directo en
// sentadillas, prensa y peso muerto, llegaba a su techo y dejaba el cuádriceps en 8 con banda 10-14). Si lo que
// falta solo cabe quitando de un músculo que ya pasa de su mínimo (un puente de glúteo para que entre más prensa),
// se cede ese sitio; el músculo que cede nunca baja de su mínimo.
export function ajustarVolumen(S, out, obj, { rellenar = true, previos = [] } = {}) {
  const niveles = nivelesZona(S.perfil);
  const tocaZona = e => Object.keys(e.r || {}).some(z => niveles[z]);
  const semana = [...previos, ...out];
  const volT = () => volumenSemana(semana);
  let vol = volT();
  const aporta = (e, mm) => (e.m.includes(mm) ? 1 : (e.s || []).includes(mm) ? 0.5 : 0);
  const musculosDe = e => [...e.m, ...(e.s || [])];
  // Al quitar una serie (o el ejercicio entero) de e, ¿algún otro músculo con banda bajaría de su mínimo?
  const deja = (e, n, salvo) => musculosDe(e).filter(mm => mm !== salvo && obj.musculos[mm] && obj.musculos[mm].min > 0 && (vol[mm] || 0) - n * aporta(e, mm) < obj.musculos[mm].min).length;
  // Lo que le falta a un músculo para su mínimo si e pierde n series (para elegir qué recortar sin dejar corto a otro).
  const falta = (mm, menos = 0) => Math.max(0, obj.musculos[mm].min - ((vol[mm] || 0) - menos));
  const coste = (e, n, salvo) => musculosDe(e).filter(mm => mm !== salvo && obj.musculos[mm] && obj.musculos[mm].min > 0)
    .reduce((t, mm) => t + falta(mm, n * aporta(e, mm)) - falta(mm), 0);
  const techo = () => [...GRANDES, ...PEQUEÑOS].forEach(m => {
    if (!obj.musculos[m]) return;
    for (let guarda = 0; guarda < 60 && (vol[m] || 0) > obj.musculos[m].techo; guarda++) {
      // Opciones: una serie menos o, en un día que sigue con más de 3 principales, fuera el ejercicio. Gana la que menos
      // deja corto a otro músculo por cada serie que quita a este (antes, la prensa perdía series por el glúteo y el
      // cuádriceps se quedaba en 8 mientras los puentes de glúteo seguían); a igualdad, una serie menos de lo que más
      // aporta y solo a este músculo.
      const ops = [];
      out.slice().reverse().forEach(d => d.ejercicios.forEach(x => {
        const e = x.rol === 'principal' && ex(x.id);
        if (!e || !aporta(e, m)) return;
        const base = { d, x, peso: aporta(e, m), otros: e.m.filter(mm => mm !== m).length };
        if (x.series > minSeries(e)) ops.push({ ...base, quita: false, valor: coste(e, 1, m) / base.peso });
        if (nPrin(d) > 3 && !unicoDeSuPatron(d, x) && !protegido(d, x)) ops.push({ ...base, quita: true, valor: coste(e, x.series, m) / (base.peso * x.series) });
      }));
      const o = ops.sort((a, b) => a.valor - b.valor || a.quita - b.quita || b.peso - a.peso || a.otros - b.otros || b.x.series - a.x.series)[0];
      if (o) {
        if (o.quita) o.d.ejercicios.splice(o.d.ejercicios.indexOf(o.x), 1); else o.x.series--;
        vol = volT(); continue;
      }
      // Sin series que quitar ni días con más de 3 principales: fuera el ejercicio que más aporta a este músculo y menos
      // a los demás (C-VOL-2: el techo no se supera nunca).
      const quitar = [];
      out.slice().reverse().forEach(d => d.ejercicios.forEach(x => {
        const e = x.rol === 'principal' && ex(x.id);
        if (e && aporta(e, m)) quitar.push({ d, x, peso: aporta(e, m), otros: e.m.filter(mm => mm !== m).length });
      }));
      // Lo último, dejar un día con menos de 3 principales; antes, quitar un común de la sesión juntos (C-JUNTOS-11).
      const pena = o => (nPrin(o.d) <= 3 ? 2 : protegido(o.d, o.x) ? 1 : 0);
      const q = quitar.sort((a, b) => pena(a) - pena(b) || a.otros - b.otros || b.peso - a.peso || b.x.series - a.x.series)[0];
      if (!q) break;
      q.d.ejercicios.splice(q.d.ejercicios.indexOf(q.x), 1); vol = volT();
    }
  });
  techo();
  if (rellenar) {
    // Una serie más a un principal del músculo m; null si no cabe. bloqueo: músculos cuyo techo lo impide.
    const subir = (m, { soloTecho = false } = {}) => {
      const cand = [];
      out.forEach(d => d.ejercicios.filter(x => x.rol === 'principal' && ex(x.id) && ex(x.id).m[0] === m).forEach(x => {
        const e = ex(x.id);
        if (tocaZona(e) || x.series >= topeRelleno(obj.nivel)) return;
        if (e.m.some(mm => GRANDES.includes(mm) && directas(d, mm) + 1 > obj.sesion)) return;
        if (e.m.some(mm => GRANDES.includes(mm) && directas(d, mm) + 1 >= 4 && vecinos(semana, d).some(o => directas(o, mm) >= 4))) return;
        // Que quepa en los minutos del día (antes se subía sin mirarlo y el repaso por tiempo quitaba series a otro).
        x.series++; const largo = tiempoSesionExacto(d) > topeMinutos(+d.minutos || 60) + 0.01; x.series--;
        if (largo) return;
        const bloqueo = musculosDe(e).filter(mm => obj.musculos[mm] && (vol[mm] || 0) + aporta(e, mm) > obj.musculos[mm].techo);
        if (soloTecho ? bloqueo.length : !bloqueo.length) cand.push({ x, e, bloqueo });
      }));
      return cand.sort((a, b) => a.x.series - b.x.series || a.bloqueo.length - b.bloqueo.length)[0] || null;
    };
    // Cede sitio en los músculos de `bloqueo` (que ya pasan de su mínimo) quitando una serie, o el ejercicio, de algo que
    // no trabaja m. Devuelve una función para deshacerlo, o null si no se puede sin dejar a nadie bajo su mínimo.
    const ceder = (m, c) => {
      const copia = out.map(d => d.ejercicios.map(x => ({ ...x })));
      const deshacer = () => { out.forEach((d, i) => { d.ejercicios = copia[i]; }); semana.splice(previos.length, out.length, ...out); vol = volT(); };
      for (const mm of c.bloqueo) {
        for (let g = 0; g < 8 && (vol[mm] || 0) + aporta(c.e, mm) > obj.musculos[mm].techo; g++) {
          const opciones = [];
          out.forEach(d => d.ejercicios.forEach(y => {
            const ey = y !== c.x && y.rol === 'principal' && ex(y.id);
            if (!ey || !ey.m.includes(mm) || aporta(ey, m)) return;
            if (y.series > minSeries(ey) && !deja(ey, 1)) opciones.push({ d, y, quita: false, otros: ey.m.length });
            else if (nPrin(d) > 3 && !deja(ey, y.series) && !unicoDeSuPatron(d, y) && !protegido(d, y)) opciones.push({ d, y, quita: true, otros: ey.m.length });
          }));
          const o = opciones.sort((a, b) => a.quita - b.quita || a.otros - b.otros || b.y.series - a.y.series)[0];
          if (!o) { deshacer(); return null; }
          if (o.quita) o.d.ejercicios.splice(o.d.ejercicios.indexOf(o.y), 1); else o.y.series--;
          vol = volT();
        }
      }
      return deshacer;
    };
    const cambiarPorTiempo = m => {
      const dias = out.filter(d => d.lugar !== 'piscina' && d.tipo !== 'suave' && cabeEnTipo(d.tipo, m)).sort((a, b) => directas(a, m) - directas(b, m) || a.diaSemana - b.diaSemana);
      for (const d of dias) {
        const sobra = d.ejercicios.filter(y => y.rol === 'principal' && ex(y.id) && !aporta(ex(y.id), m) && !deja(ex(y.id), y.series) && !unicoDeSuPatron(d, y) && !protegido(d, y))
          .sort((a, b) => {
            const holgura = y => Math.min(...ex(y.id).m.filter(mm => obj.musculos[mm]).map(mm => (vol[mm] || 0) - obj.musculos[mm].min), 99);
            return holgura(b) - holgura(a) || a.series - b.series;
          });
        for (const y of sobra) {
          const i = d.ejercicios.indexOf(y);
          d.ejercicios.splice(i, 1); vol = volT();
          if (añadirEjercicio(S, semana, d, m, obj, vol)) return true;
          d.ejercicios.splice(i, 0, y); vol = volT();
        }
      }
      return false;
    };
    const atascado = new Set();
    for (let guarda = 0; guarda < 200; guarda++) {
      const m = GRANDES.filter(mm => !atascado.has(mm) && (vol[mm] || 0) < obj.musculos[mm].min)
        .sort((a, b) => (vol[a] || 0) / obj.musculos[a].min - (vol[b] || 0) / obj.musculos[b].min || GRANDES.indexOf(a) - GRANDES.indexOf(b))[0];
      if (!m) break;
      const x = subir(m);
      if (x) { x.x.series++; vol = volT(); continue; }
      // Todos en su tope de series: otro ejercicio del mismo músculo en el día que menos lleva (D-B).
      const dias0 = out.slice().sort((a, b) => directas(a, m) - directas(b, m) || a.diaSemana - b.diaSemana);
      if (dias0.some(d => añadirEjercicio(S, semana, d, m, obj, vol))) { vol = volT(); continue; }
      // Solo lo impide el techo de otro músculo que ya pasa de su mínimo: se le quita a ese.
      const t = subir(m, { soloTecho: true });
      const deshacer = t && ceder(m, t);
      if (deshacer) {
        const y = out.flatMap(d => d.ejercicios).find(z => z.id === t.x.id && z.rol === 'principal');
        if (y && musculosDe(t.e).every(mm => !obj.musculos[mm] || (vol[mm] || 0) + aporta(t.e, mm) <= obj.musculos[mm].techo)) { y.series++; vol = volT(); continue; }
        deshacer();
      }
      // Tampoco cabe por tiempo: en un día donde valga, se cambia un principal de un músculo que va sobrado (sigue en su
      // mínimo sin él) por uno de m. Si no sale, todo queda como estaba.
      if (cambiarPorTiempo(m)) { vol = volT(); continue; }
      atascado.add(m);
    }
    techo();
  }
  return vol;
}

// C-REP-4 · Empuje y tirón equilibrados en la semana (≤ 2 series de diferencia). Primero una serie más a lo que va
// corto (sin pasar el tope de series de D-B, el máximo por sesión, el techo, C-REP-1 ni los minutos del día, y nunca
// en lo que toca una zona activa); si no se puede, una serie menos a lo que va largo, sin dejar ningún músculo por
// debajo de su mínimo. Si ni así, se queda como está.
export function equilibrarEmpujeTiron(S, out, obj, previos = [], { series = true } = {}) {
  if (series) equilibrarConSeries(S, out, obj, previos);
  equilibrarConEjercicios(S, out, obj, previos);
}
// Si con series no basta (todo en su tope o en su mínimo): fuera el último del lado largo en un día con más de 3
// principales, sin dejar a ningún músculo directo bajo su mínimo ni a un día sin su único empuje o tirón; si no, uno
// del lado corto donde quepa (añadirEjercicio: techos, máximo por sesión, C-REP-1 y minutos).
function equilibrarConEjercicios(S, out, obj, previos) {
  const semana = [...previos, ...out];
  const fuerza = out.filter(d => d.lugar !== 'piscina' && d.tipo !== 'suave');
  const LADO = { empuje: ['pecho', 'hombro'], tiron: ['espalda'] };
  const lesion = Object.values(nivelesZona(S.perfil)).some(Boolean);
  for (let g = 0; g < 12; g++) {
    const et = empujeTiron(semana), dif = et.empuje - et.tiron;
    if (Math.abs(dif) <= 2) return;
    const corto = dif > 0 ? 'tiron' : 'empuje', largo = dif > 0 ? 'empuje' : 'tiron';
    const vol = volumenSemana(semana);
    const quitar = largo === 'tiron' && lesion ? null : fuerza.filter(d => nPrin(d) > 3)
      .flatMap(d => d.ejercicios.filter(x => x.rol === 'principal' && ex(x.id) && patron(ex(x.id)) === largo && !unicoDeSuPatron(d, x) && !protegido(d, x)).map(x => ({ d, x })))
      .filter(({ x }) => !ex(x.id).m.some(mm => obj.musculos[mm] && obj.musculos[mm].min > 0 && (vol[mm] || 0) - x.series < obj.musculos[mm].min))
      // Mejor lo que deja la diferencia más cerca de 0; a igualdad, un aislamiento antes que un básico (menos músculos
      // secundarios) y del día con más principales.
      .sort((a, b) => Math.abs(Math.abs(dif) - a.x.series) - Math.abs(Math.abs(dif) - b.x.series)
        || (ex(a.x.id).s || []).length - (ex(b.x.id).s || []).length || nPrin(b.d) - nPrin(a.d))[0];
    if (quitar && quitar.x.series <= Math.abs(dif) + 2) { quitar.d.ejercicios.splice(quitar.d.ejercicios.indexOf(quitar.x), 1); continue; }
    const añadido = fuerza.slice().sort((a, b) => nPrin(a) - nPrin(b)).some(d => LADO[corto].some(m => {
      const antes = d.ejercicios.slice();
      if (!obj.musculos[m] || !añadirEjercicio(S, semana, d, m, obj, volumenSemana(semana))) return false;
      const nuevo = d.ejercicios.find(x => !antes.includes(x));
      if (nuevo && patron(ex(nuevo.id)) === corto && nuevo.series <= Math.abs(dif) + 2) return true;
      d.ejercicios = antes; return false;
    }));
    if (!añadido) return;
  }
}
function equilibrarConSeries(S, out, obj, previos) {
  const niveles = nivelesZona(S.perfil);
  const semana = [...previos, ...out];
  const dias = out.filter(d => d.lugar !== 'piscina' && d.tipo !== 'suave');
  const aporta = (e, mm) => (e.m.includes(mm) ? 1 : (e.s || []).includes(mm) ? 0.5 : 0);
  for (let g = 0; g < 40; g++) {
    const et = empujeTiron(semana), dif = et.empuje - et.tiron;
    if (Math.abs(dif) <= 2) return;
    const corto = dif > 0 ? 'tiron' : 'empuje', largo = dif > 0 ? 'empuje' : 'tiron';
    const vol = volumenSemana(semana);
    const subir = [], bajar = [];
    dias.forEach(d => d.ejercicios.forEach(x => {
      const e = x.rol === 'principal' && ex(x.id);
      if (!e) return;
      const musc = [...e.m, ...(e.s || [])];
      if (patron(e) === corto && x.series < topeRelleno(obj.nivel) && !Object.keys(e.r || {}).some(z => niveles[z])
        && !e.m.some(mm => GRANDES.includes(mm) && directas(d, mm) + 1 > obj.sesion)
        && !musc.some(mm => obj.musculos[mm] && (vol[mm] || 0) + aporta(e, mm) > obj.musculos[mm].techo)
        && !e.m.some(mm => GRANDES.includes(mm) && directas(d, mm) + 1 >= 4 && vecinos(semana, d).some(o => directas(o, mm) >= 4))
        && (() => { x.series++; const ok = tiempoSesionExacto(d) <= topeMinutos(+d.minutos || 60) + 0.01; x.series--; return ok; })()) subir.push(x);
      if (patron(e) === largo && x.series > minSeries(e) && !musc.some(mm => obj.musculos[mm] && obj.musculos[mm].min > 0 && (vol[mm] || 0) - aporta(e, mm) < obj.musculos[mm].min)) bajar.push(x);
    }));
    const x = subir.sort((a, b) => a.series - b.series)[0];
    if (x) { x.series++; continue; }
    // Con una lesión activa, el tirón que sobra no se recorta: lo corto es el empuje porque la zona lo limita, y más
    // tirón que empuje es lo prudente (perfil «cervical y muñeca»: la espalda bajaba de 9 a 5 para igualar el pecho).
    if (largo === 'tiron' && Object.values(niveles).some(Boolean)) return;
    const y = bajar.sort((a, b) => b.series - a.series)[0];
    if (y) { y.series--; continue; }
    return;
  }
}

// Un día de fuerza del plan que se ha quedado con menos de 3 principales (por el techo semanal o por C-REP-1) lleva
// otro de un músculo con sitio en la semana, sin pasar techos, el máximo por sesión ni los minutos, y sin crear
// choques de C-REP-1 (añadirEjercicio lo comprueba). Si ninguno cabe, se queda como está (C-VOL-2 manda).
const nPrin = d => d.ejercicios.filter(x => x.rol === 'principal').length;
function completarPrincipales(S, out, obj, previos = []) {
  const semana = [...previos, ...out];
  out.filter(d => d.tipo !== 'suave' && d.lugar !== 'piscina').forEach(d => {
    for (let g = 0; g < 3 && nPrin(d) < 3; g++) {
      const vol = volumenSemana(semana);
      let conSitio = [...GRANDES, ...PEQUEÑOS].filter(m => obj.musculos[m]).sort((a, b) => (vol[a] || 0) / obj.musculos[a].techo - (vol[b] || 0) / obj.musculos[b].techo);
      // En un cuerpo completo, primero lo que le falta de empuje, tirón, rodilla y cadera (C-REP-4): con 30 minutos y
      // mucho cardio, el tercero era una plancha y la semana se quedaba sin pierna.
      if (/^full/.test(d.tipo || '')) {
        const hay = new Set(d.ejercicios.filter(x => x.rol === 'principal' && ex(x.id)).map(x => patron(ex(x.id))));
        const faltan = PATRONES.filter(p => !hay.has(p)).flatMap(p => MUSCULOS_PATRON[p]).filter(m => obj.musculos[m]);
        conSitio = [...faltan, ...conSitio.filter(m => !faltan.includes(m))];
      }
      // Primero lo que cabe en los minutos; si nada cabe, el que falta para los 3 igualmente (lo cuadra el validador).
      if (!conSitio.some(m => añadirEjercicio(S, semana, d, m, obj, vol)) && !añadirSiCuadra(S, semana, d, conSitio, obj, vol)) break;
    }
    // C-PRIN-3 · Un día partido al que su plantilla ya no le deja nada (un empuje con el hombro a 5 en casa sin
    // material) no se queda en 1 principal: entra lo que quepa de otros músculos y el día pasa a llamarse cuerpo
    // completo, que es lo que es (revisión del PR #83: «Empuje» con crunch y nada más).
    if (!PARTIDOS.includes(d.tipo) || nPrin(d) >= 3) return;
    let fuera = false;
    for (let g = 0; g < 3 && nPrin(d) < 3; g++) {
      const vol = volumenSemana(semana);
      const conSitio = [...GRANDES, ...PEQUEÑOS].filter(m => obj.musculos[m] && !cabeEnTipo(d.tipo, m))
        .sort((a, b) => GRANDES.includes(b) - GRANDES.includes(a) || (vol[a] || 0) / obj.musculos[a].techo - (vol[b] || 0) / obj.musculos[b].techo);
      if (!conSitio.some(m => añadirEjercicio(S, semana, d, m, obj, vol, { fueraDelTipo: true })) && !añadirSiCuadra(S, semana, d, conSitio, obj, vol, { fueraDelTipo: true })) break;
      fuera = true;
    }
    if (fuera) renombrarDia(d, 'Cuerpo completo');
  });
}
// Para llegar a 3 principales cuando nada cabe tal cual en los minutos: se prueba con el validador, que con pocos minutos
// lo cuadra con la superserie (C-TIEMPO-3); si ni así se queda con 3, no se añade (el día sigue con su aviso de último
// recurso, C-TIEMPO-2).
function añadirSiCuadra(S, semana, d, musculos, obj, vol, op = {}) {
  // Un candidato (el más corto) de cada músculo, sin validar; luego se validan los 3 más cortos de todos.
  const pruebas = musculos.map(m => {
    const prueba = JSON.parse(JSON.stringify(d));
    if (!añadirEjercicio(S, semana.map(o => (o === d ? prueba : o)), prueba, m, obj, vol, { ...op, hastaTres: true })) return null;
    const x = prueba.ejercicios.find(y => y.rol === 'principal' && !d.ejercicios.some(z => z.id === y.id));
    return x ? { prueba, t: tiempoEj(x) } : null;
  }).filter(Boolean).sort((a, b) => a.t - b.t).slice(0, 3);
  for (const { prueba } of pruebas) {
    const v = validarSesion(paraDia(S, prueba), JSON.parse(JSON.stringify(prueba)), { lugar: d.lugar, minutos: d.minutos, futuro: true, origen: 'plan', k: Math.max(0, semana.indexOf(d)), tipo: d.tipo, vistaPrevia: true });
    if (v.sesion.ejercicios.filter(x => x.rol === 'principal').length >= Math.min(3, nPrin(prueba))) { d.ejercicios = prueba.ejercicios; return true; }
  }
  return false;
}
// El nombre del día en su sitio y en las dos primeras líneas del porqué (que empiezan por él).
function renombrarDia(d, nombre) {
  const antes = d.nombre;
  d.nombre = nombre;
  if (antes) d.explicacion = (d.explicacion || []).map((t, k) => (k < 3 && String(t).startsWith(antes + ' ') ? nombre + String(t).slice(antes.length) : t));
}

// Principales y series de un día, para saber si algo lo ha cambiado después de validarlo.
const firmaDia = d => d.ejercicios.filter(x => x.rol === 'principal').map(x => `${x.id}:${x.series}`).join();
// Un día al que se le han añadido principales o cambiado series después de validarlo pasa otra vez por el validador
// (C-PRIN-3): los minutos (C-TIEMPO-1; con 30, la superserie de C-TIEMPO-3 con el tercero), la nota del ayudante de una
// barra añadida (C-AYUDA-2) y el aviso de último recurso si quedan 2. El porqué y el foco dicen lo que lleva. Validar
// no sube volumen: solo recorta o repone hasta lo que el día ya traía. Devuelve los cambios de cada día (por índice).
function revalidarCambiados(S, out, firmas) {
  return out.map((d, i) => {
    if (firmaDia(d) === firmas[i]) return [];
    const v = validarSesion(paraDia(S, d), d, { lugar: d.lugar, minutos: d.minutos, futuro: true, origen: 'plan', k: i, tipo: d.tipo, vistaPrevia: true });
    Object.assign(d, { calentamiento: v.sesion.calentamiento, ejercicios: v.sesion.ejercicios, vuelta: v.sesion.vuelta, explicacion: v.sesion.explicacion });
    const prin = d.ejercicios.filter(x => x.rol === 'principal' && ex(x.id)).map(x => ex(x.id));
    const musc = [...new Set(prin.map(e => MUSCULOS[e.m[0]]))];
    if (musc.length) {
      d.explicacion = d.explicacion.map((t, k) => (k === 0 ? String(t).replace(/^([^(]+) \([^)]*\) porque/, `$1 (${lista(musc.slice(0, 3).map(minus))}) porque`) : t));
      d.foco = musc.slice(0, 4).join(', ');
    }
    return v.cambios;
  });
}

// Lo que dice el día cuadra con lo que lleva después de tocar el volumen (IA-5): el número de principales de la línea
// de la plantilla y, con 3 o más, fuera el aviso de último recurso (que habla de 2, de 1 o de ninguno).
export function textosAlDia(d) {
  const n = d.ejercicios.filter(x => x.rol === 'principal').length;
  d.explicacion = (d.explicacion || []).filter(t => n < 3 || !esUltimoRecurso(t))
    .map(t => String(t).replace(/(para unos \d+ minutos: )\d+ ejercicios? principal(es)?/, `$1${nPrincipalesTxt(n)}`));
}

// C-REP-4 · Un día de cuerpo completo lleva empuje, tirón, rodilla y cadera. Lo que falta se añade (añadirEjercicio:
// sin pasar techos, el máximo por sesión, C-REP-1 ni los minutos); si no cabe, se cambia el último de un patrón que
// el día repite por el que falta. Si ni así, el día se queda como estaba.
function completarPatronesDia(S, semana, d, obj) {
  const prin = () => d.ejercicios.filter(x => x.rol === 'principal' && ex(x.id));
  const tiene = p => prin().some(x => patron(ex(x.id)) === p);
  const probar = p => MUSCULOS_PATRON[p].some(m => {
    if (!obj.musculos[m]) return false;
    const antes = d.ejercicios.slice();
    if (!añadirEjercicio(S, semana, d, m, obj, volumenSemana(semana))) return false;
    const nuevo = d.ejercicios.find(x => !antes.includes(x));
    if (nuevo && patron(ex(nuevo.id)) === p) return true;
    d.ejercicios = antes; return false;
  });
  PATRONES.filter(p => !tiene(p)).forEach(p => {
    if (probar(p)) return;
    const cuenta = q => prin().filter(x => patron(ex(x.id)) === q).length;
    const repetido = prin().filter(x => cuenta(patron(ex(x.id))) > 1).pop();
    if (!repetido) return;
    const antes = d.ejercicios.slice();
    d.ejercicios.splice(d.ejercicios.indexOf(repetido), 1);
    if (!probar(p)) d.ejercicios = antes;
  });
}

// Repaso de la semana de la IA (C-IA-3, C-PRIN-3): cada día ya pasó por validarSesion, pero el validador ve un día
// solo. Aquí se mira la semana entera: el techo semanal de cada músculo (C-VOL-1, C-VOL-2), los cuatro patrones en
// los días de cuerpo completo (C-REP-4), 3 principales por día y, en descarga, la mitad de series en lo que se
// añada (C-DESCARGA-1). Auditoría del 25-12-2026: un plan de la IA con tres días solo de pecho en semana de
// descarga pasaba con 51 series de pecho y sin pierna ni espalda. Devuelve los cambios de cada día (por diaSemana)
// para su «Ajustado por la app»; los días que no son de la IA (los rehechos) también cuentan y se pueden tocar.
export function repasarSemanaIA(S, out, previos = [], { completos = [], descarga = false } = {}) {
  const obj = volumenObjetivo(S);
  const prev = previos.map(copiaPrevio);
  const semana = [...prev, ...out];
  const cambios = {};
  const firmas = out.map(firmaDia);
  const nombreEj = id => ex(id).n.toLowerCase();
  const foto = () => new Map(out.map(d => [d, d.ejercicios.filter(x => x.rol === 'principal' && ex(x.id)).map(x => ({ id: x.id, series: x.series }))]));
  const anotar = (antes, motivo) => out.forEach(d => {
    const a = antes.get(d), ahora = d.ejercicios.filter(x => x.rol === 'principal' && ex(x.id));
    const t = [
      ...a.filter(x => !ahora.some(y => y.id === x.id)).map(x => `quito ${nombreEj(x.id)}`),
      ...ahora.filter(y => a.some(x => x.id === y.id && x.series !== y.series)).map(y => `${nombreEj(y.id)} a ${y.series} series`),
      ...ahora.filter(y => !a.some(x => x.id === y.id)).map(y => `añado ${nombreEj(y.id)} (${y.series} series)`),
    ];
    if (t.length) (cambios[d.diaSemana] = cambios[d.diaSemana] || []).push(`${motivo}: ${lista(t)}`);
  });
  // En descarga, lo añadido también va con la mitad de series y margen 4.
  const conDescarga = antes => {
    if (!descarga) return;
    out.forEach(d => d.ejercicios.forEach(x => {
      if (x.rol !== 'principal' || !ex(x.id) || antes.get(d).some(y => y.id === x.id)) return;
      x.series = Math.min(x.series, seriesDescarga(ex(x.id), topeSeries(obj.nivel)));
      if (!/4 repeticiones de margen/.test(x.nota || '')) x.nota = [x.nota, 'Semana de descarga: deja 4 repeticiones de margen.'].filter(Boolean).join(' ');
    }));
  };
  // 1. Techo semanal.
  let f = foto();
  const vol0 = volumenSemana(semana);
  const pasados = [...GRANDES, ...PEQUEÑOS].filter(m => obj.musculos[m] && (vol0[m] || 0) > obj.musculos[m].techo);
  if (pasados.length) {
    ajustarVolumen(S, out, obj, { rellenar: false, previos: prev });
    anotar(f, `en la semana, ${lista(pasados.map((m, i) => `${minus(MUSCULOS[m])}${i ? '' : ' pasaría'} de ${obj.musculos[m].techo} series`))}`);
  }
  // 2. Cuerpo completo con sus cuatro patrones.
  f = foto();
  out.filter(d => completos.includes(d.diaSemana) && d.lugar !== 'piscina' && d.tipo !== 'suave').forEach(d => completarPatronesDia(S, semana, d, obj));
  conDescarga(f);
  anotar(f, 'un día de cuerpo completo lleva empuje, tirón, rodilla y cadera');
  // 3. Al menos 3 principales por día de fuerza.
  f = foto();
  completarPrincipales(S, out, obj, prev);
  conDescarga(f);
  anotar(f, 'para que el día tenga 3 ejercicios principales');
  // 4. Empuje y tirón equilibrados (C-REP-4): en descarga, sin subir series.
  f = foto();
  // En descarga el volumen de la semana va a la mitad (C-DESCARGA-1): los mínimos también.
  const objDesc = descarga ? { ...obj, musculos: Object.fromEntries(Object.entries(obj.musculos).map(([m, v]) => [m, { ...v, min: Math.floor(v.min / 2) }])) } : obj;
  equilibrarEmpujeTiron(S, out, objDesc, prev, { series: !descarga });
  conDescarga(f);
  anotar(f, 'para equilibrar empuje y tirón en la semana');
  // Lo cambiado vuelve a pasar por el validador (minutos, ayudante, último recurso), y lo que haga se dice.
  revalidarCambiados(S, out, firmas).forEach((cs, i) => { if (cs.length) (cambios[out[i].diaSemana] = cambios[out[i].diaSemana] || []).push(...cs); });
  out.forEach(sincronizarDosis);
  out.forEach(textosAlDia);
  return cambios;
}

// Los días de esta semana que no se rehacen y cuentan al rehacer el resto (C-REP-1, C-REP-2, C-VOL-2): los hechos,
// con lo que se hizo de verdad si está la sesión, y los que se pasen en `extra` (la sesión de hoy ya abierta).
export function diasPrevios(S, est, extra = []) {
  const hechos = est.filter(d => d.estado === 'hecho').map(d => {
    const s = d.sesion && S.sesiones && S.sesiones[d.sesion];
    const ejs = s && Array.isArray(s.ejercicios) && s.ejercicios.length ? s.ejercicios : d.ejercicios || [];
    return { diaSemana: d.diaSemana, lugar: (s && s.lugar) || d.lugar, tipo: d.tipo || null, ejercicios: ejs };
  });
  return [...hechos, ...extra];
}
// Copia mínima (sin tocar el original) de un día previo: solo lo que cuenta para el reparto, el volumen y C-REP-1.
const copiaPrevio = d => ({ diaSemana: +d.diaSemana, lugar: d.lugar, tipo: d.tipo || null, ejercicios: (d.ejercicios || []).filter(x => x && ex(x.id)).map(x => ({ id: x.id, rol: x.rol, series: +x.series || 0 })) });
// C-REP-1 entre los días nuevos y con los previos: recorta el día nuevo del par (nunca uno previo).
// Devuelve lo recortado, para decirlo (C-IA-3): [{ diaSemana, texto }], uno por día y músculo.
export function sinChoques(nuevos, previos = []) {
  const esNuevo = n => nuevos.some(d => d.diaSemana === n);
  const hecho = [];
  for (let g = 0; g < 30; g++) {
    const ch = choquesSeguidos([...previos, ...nuevos]).find(c => c.dias.some(esNuevo)); if (!ch) break;
    const d = nuevos.find(x => x.diaSemana === ch.dias[1]) || nuevos.find(x => x.diaSemana === ch.dias[0]);
    recortarDia(d, ch.m, 3);
    const otro = ch.dias.find(n => n !== d.diaSemana);
    const texto = `menos series de ${minus(MUSCULOS[ch.m] || ch.m)} para no cargarlo dos días seguidos (también va el ${minus(DIAS[otro])})`;
    if (!hecho.some(x => x.diaSemana === d.diaSemana && x.texto === texto)) hecho.push({ diaSemana: d.diaSemana, texto });
  }
  return hecho;
}

// El reparto de la semana (fuente única para planReglas y tiposDeLaSemana): los días, sus tipos (C-REP-2 con lo
// previo en su sitio, C-REP-6, C-JUNTOS-4) y sus reglas para días seguidos que chocan con C-REP-1, y los días ya
// montados con esos tipos (sin sesión juntos).
function repartoSemana(S, semana, previos = []) {
  // Sin la piscina si con epilepsia no hay acompañante (C-AYUDA-6).
  const lugares = lugaresPosibles(S, semana.lugares && semana.lugares.length ? semana.lugares : S.perfil.lugares);
  const prev = previos.map(copiaPrevio).filter(d => d.diaSemana >= 1 && d.diaSemana <= 7).sort((a, b) => a.diaSemana - b.diaSemana);
  const pedidos = [...new Set(semana.dias)].filter(d => !prev.some(p => p.diaSemana === d)).sort((a, b) => a - b);
  const dias = pedidos.slice(0, Math.max(1, 6 - prev.length)); // siempre al menos 1 día de descanso completo
  const todos = [...prev.map(d => d.diaSemana), ...dias].sort((a, b) => a - b);
  const seco = lugares.find(l => l !== 'piscina') || lugares[0];
  const soloPiscina = seco === 'piscina';
  const nPisc = soloPiscina ? todos.length : Math.min(diasPiscina(S, todos.length, lugares), todos.length);
  const t = ajustesPorTendencia(S);
  const nivel = +S.perfil.nivel || 1;
  const fijos = fijosValidos(S, semana.fijos, dias);
  // El reparto se hace para la semana entera (lo previo en su sitio y su lugar) y los días nuevos toman su tipo:
  // así tras un lunes de cuerpo completo A el martes no vuelve a ser A.
  const fijosT = { ...Object.fromEntries(prev.map(d => [d.diaSemana, d.lugar === 'piscina' ? 'piscina' : seco])), ...fijos };
  const tiposT = Object.keys(fijosT).length ? tiposConFijos(S, todos, nPisc, fijosT) : conPiscina(S, todos, nPisc);
  // Cada día previo se queda con el tipo que tuvo (o al menos con su clase: fuerza, suave o piscina) y cede el que
  // le tocaba a un día nuevo: así no salen más días de fuerza ni más días suaves de los del reparto.
  const clase = t => (t === 'piscina' ? 'piscina' : t === 'suave' ? 'suave' : 'fuerza');
  const nuevaPos = (i, ok) => todos.findIndex((d, j) => j !== i && dias.includes(d) && ok(tiposT[j]));
  prev.forEach(d => {
    const i = todos.indexOf(d.diaSemana);
    const cl = d.lugar === 'piscina' ? 'piscina' : d.tipo === 'suave' || !d.ejercicios.some(x => x.rol === 'principal') ? 'suave' : 'fuerza';
    let j = d.tipo && tiposT[i] !== d.tipo ? nuevaPos(i, t => t === d.tipo) : -1;
    if (j < 0 && clase(tiposT[i]) !== cl) j = nuevaPos(i, t => clase(t) === cl);
    if (j >= 0) [tiposT[i], tiposT[j]] = [tiposT[j], tiposT[i]];
  });
  const usados0 = {};
  prev.forEach(d => d.ejercicios.forEach(x => { usados0[x.id] = (usados0[x.id] || 0) + 1; }));
  const gen = (tipos, juntos = {}) => generar(S, dias, tipos, { minutos: semana.minutos, seco, t, fijos, usados0, juntos });
  let tipos = dias.map(d => tiposT[todos.indexOf(d)]);
  let out = gen(tipos);
  const choqueNuevo = () => choquesSeguidos([...prev, ...out]).find(c => c.dias.some(n => dias.includes(n)));
  const notas = [];
  // C-REP-2 · Si la persona elige días seguidos y el reparto choca con C-REP-1: 1) el principiante con 4 días
  // pasa a torso / pierna × 2; 2) si no basta, un día suave en medio; 3) si tampoco, el día siguiente no repite
  // el músculo cargado (se recortan sus series).
  const porDefecto = !prev.length && dias.join() === horario(nivel, dias.length).join();
  if (!porDefecto && choqueNuevo()) {
    const fuerza = tipos.filter(x => /full|torso|pierna|empuje|tiron|salud/.test(x)).length;
    if (!prev.length && nivel === 1 && fuerza === 4 && tipos.every(x => /full|piscina/.test(x))) {
      let j = 0; tipos = tipos.map(x => (x === 'piscina' ? x : ['torso', 'pierna'][j++ % 2])); out = gen(tipos);
      notas.push('Con tus días seguidos, torso y pierna alternos para no repetir músculo dos días seguidos.');
    }
    const ch = choqueNuevo();
    if (ch && tipos.filter(x => !/suave|piscina/.test(x)).length > 2) {
      const i = dias.includes(ch.dias[1]) ? dias.indexOf(ch.dias[1]) : dias.indexOf(ch.dias[0]);
      tipos = tipos.map((x, k) => (k === i ? 'suave' : x)); out = gen(tipos);
      notas.push(`El ${minus(DIAS[ch.dias[1]])} pasa a día suave para no cargar dos días seguidos lo mismo.`);
    }
  }
  return { lugares, prev, pedidos, dias, seco, t, fijos, tipos, out, notas, gen };
}

// semana: { dias [1..7], minutos, lugares, fijos? { diaSemana: lugar } (días comunes con la pareja, C-JUNTOS-4),
// juntos? { diaSemana: esqueleto propio } (sesión juntos, C-JUNTOS-11) }
// hechas: solo para el texto. previos: días de esta semana que ya no se tocan (diasPrevios): el reparto sigue desde
// ellos y cuentan para el máximo de días de fuerza (C-REP-2), la piscina (C-REP-6), C-REP-1 y el techo (C-VOL-2).
export function planReglas(S, semana, { hechas = [], previos = [] } = {}) {
  const R = repartoSemana(S, semana, previos);
  const { prev, pedidos, dias, t, fijos, notas } = R;
  const conFijos = Object.keys(fijos).length > 0;
  let { out } = R;
  const semanaT = () => [...prev, ...out];
  // Sesión juntos (C-JUNTOS-11): solo en días comunes de esta petición, en su lugar. El reparto ya está hecho (con sus
  // días suaves y sus reglas de días seguidos): solo se cambian tipos dentro de su clase (tiposJuntos) y se vuelven a
  // montar los días con el esqueleto.
  const juntos = Object.fromEntries(Object.entries(semana.juntos || {}).filter(([d, j]) => j && fijos[d] && j.lugar === fijos[d]));
  if (Object.keys(juntos).length) {
    const tipos = R.tipos.slice();
    tiposJuntos(dias, tipos, juntos, fijos);
    out = R.gen(tipos, juntos);
  }
  // Volumen semanal y descarga.
  const obj = volumenObjetivo(S);
  const desc = semanaDescarga(S);
  ajustarVolumen(S, out, obj, { rellenar: !desc.toca, previos: prev });
  if (!desc.toca) equilibrarEmpujeTiron(S, out, obj, prev);
  // C-REP-1 · Barrera final: ningún músculo grande con ≥ 4 series directas en dos días seguidos (también con lo previo).
  sinChoques(out, prev);
  // C-DESCARGA-1 · Mismos ejercicios y peso, series −50 %, margen 4, cardio continuo con sus minutos.
  if (desc.toca) {
    out.forEach(d => {
      d.ejercicios.forEach(x => {
        const e = ex(x.id); if (!e) return;
        if (x.rol === 'principal') { x.series = seriesDescarga(e, x.series); x.nota = [x.nota, 'Semana de descarga: deja 4 repeticiones de margen.'].filter(Boolean).join(' '); }
        if (x.rol === 'cardio' && /intervalo/i.test(x.nota || '')) x.nota = String(x.nota).replace(/Intervalos[^.]*\./i, 'Ritmo constante y cómodo (zona 2), sin intervalos esta semana.');
      });
      d.explicacion = ['Semana de descarga: mismos ejercicios y pesos, la mitad de series y 4 repeticiones de margen.', ...d.explicacion];
    });
  }
  // La vista previa del plan pasa por las mismas reglas que la sesión del día (verificación final del 22-11-2026):
  // el volumen, C-REP-1, el día suave y la descarga tocan los días después de montarlos, así que cada día se vuelve a
  // validar (tiempo C-TIEMPO-1/2, tareas del lugar C-EST-4…), sin rellenar principales para no pasar el techo semanal
  // (C-VOL-2). Los cambios no se repiten en la explicación: ya los dirá el check-in de ese día.
  out.forEach((d, i) => {
    const v = validarSesion(paraDia(S, d), d, { lugar: d.lugar, minutos: d.minutos, futuro: true, origen: 'plan', k: i, tipo: d.tipo, vistaPrevia: true });
    Object.assign(d, { calentamiento: v.sesion.calentamiento, ejercicios: v.sesion.ejercicios, vuelta: v.sesion.vuelta, explicacion: v.sesion.explicacion });
  });
  const validados = out.map(firmaDia);
  // El repaso puede cambiar algún ejercicio: el techo semanal y C-REP-1 vuelven a mandar (C-VOL-2: nunca se pasa).
  ajustarVolumen(S, out, obj, { rellenar: false, previos: prev });
  sinChoques(out, prev);
  completarPrincipales(S, out, obj, prev);
  if (!desc.toca) equilibrarEmpujeTiron(S, out, obj, prev);
  // En descarga, lo que haya añadido completarPrincipales también va con la mitad de series y margen 4 (C-DESCARGA-1).
  else out.forEach(d => d.ejercicios.forEach(x => {
    const e = x.rol === 'principal' && ex(x.id); if (!e) return;
    x.series = Math.min(x.series, seriesDescarga(e, topeSeries(obj.nivel)));
    if (!/4 repeticiones de margen/.test(x.nota || '')) x.nota = [x.nota, 'Semana de descarga: deja 4 repeticiones de margen.'].filter(Boolean).join(' ');
  }));
  // Un día que lo anterior ha cambiado (principales o series) pasa otra vez por el validador (revalidarCambiados).
  revalidarCambiados(S, out, validados).forEach((cs, i) => cs.forEach(c => {
    const t = 'Ajustado por la app: ' + c; if (!out[i].explicacion.includes(t)) out[i].explicacion.push(t);
  }));
  out.forEach(sincronizarDosis);
  // C-CARDIO-4 · Intervalos en 1-2 días fijos y no seguidos, si se permiten (nunca en descarga, C-DESCARGA-1).
  const conIntervalos = desc.toca ? [] : programarIntervalos(S, out, prev);
  // Después de los intervalos (solo cambian el cardio y su nota, no los minutos): textos al día.
  out.forEach(textosAlDia);
  // La sesión juntos solo se dice si sigue siéndolo (C-JUNTOS-11): al menos 2 de los ejercicios comunes y la mitad de
  // los que entraron al montar el día. Si los límites de esta persona (tiempo, techo, C-REP-1) han quitado más, ese día
  // es solo día y sitio y no se dice «mismos ejercicios».
  out.forEach(d => {
    if (!d.juntosH) return;
    const puestos = COMUNES.get(d) || new Set();
    if (!sigueJuntos(d.ejercicios, juntos[d.diaSemana], puestos.size)) delete d.juntosH;
  });
  const vol = volumenSemana(semanaT());
  const hechasTxt = hechas.length ? ` Ya llevas ${hechas.length} sesión${hechas.length > 1 ? 'es' : ''} esta semana y lo que queda lo tiene en cuenta.` : '';
  const zonas = S.perfil.lesiones.filter(l => l.activa).map(l => (ZONAS[l.zona] || {}).corta).filter(Boolean);
  const [lo, hi] = obj.banda;
  return {
    semana: semanaISO(), creado: new Date().toISOString(), fuente: 'reglas',
    resumen: `${resumenDias(out)}${hechasTxt} Cada día se ajusta a tu check-in.`,
    criterios: [
      desc.toca && desc.motivo,
      `Reparto para ${dias.length} días y tus objetivos (${lista(objetivosDe(S).map(o => minus(OBJETIVOS[o].nombre)))}), con al menos 48 h entre sesiones que cargan el mismo músculo grande.`,
      pedidos.length > dias.length && 'Como mucho 6 días: siempre queda al menos un día de descanso completo.',
      ...notas,
      out.some(d => d.lugar !== 'piscina') && `Volumen semanal (series): ${GRANDES.map(m => `${minus(MUSCULOS[m])} ${Math.round(vol[m] || 0)}`).join(', ')}. Para tu nivel: ${lo}-${hi}, sin pasar de ${obj.musculos.pecho.techo}.`,
      zonas.length ? `Lesiones (${lista(zonas.map(minus))}): fuera lo que las carga y rehabilitación en cada sesión.` : '',
      (() => { const np = out.filter(d => d.lugar === 'piscina').length; return np ? `Piscina ${np} día${np > 1 ? 's' : ''}: ${tiene(S, 'natacion') ? 'técnica y resistencia en el agua' : 'cardio y trabajo sin impacto'}.` : ''; })(),
      conIntervalos.length && `Intervalos el ${lista(conIntervalos.map(d => minus(DIAS[d])))}: como mucho 2 días por semana y no seguidos; los demás días, cardio a ritmo cómodo.`,
      conFijos && textoJuntos(out),
      ...t.notas,
    ].filter(Boolean).join(' '),
    progresion: 'Doble progresión: cuando llegues al tope de repeticiones en todas las series, la app te sube el paso mínimo de peso. Si un ejercicio lleva 4 sesiones sin mejorar, se cambia por una variante. Tras 5 semanas constantes (8 si empiezas), una semana de descarga con la mitad de series.',
    dias: out.map(d => ({ diaSemana: d.diaSemana, nombre: d.nombre, foco: d.foco, lugar: d.lugar, minutos: d.minutos, tipo: d.tipo, explicacion: conLineaJuntos(d.explicacion, !!(d.juntos && d.juntosH)), calentamiento: d.calentamiento, ejercicios: d.ejercicios, vuelta: d.vuelta, ...(d.juntos ? { juntos: true } : {}), ...(d.juntos && d.juntosH ? { juntosH: d.juntosH } : {}) })),
    hechos: {},
  };
}

// «Con tu pareja: lunes y viernes en el gimnasio, miércoles en la piscina.» (C-JUNTOS-4)
export function textoJuntos(dias) {
  const j = dias.filter(d => d.juntos);
  if (!j.length) return '';
  const porLugar = {};
  j.forEach(d => { (porLugar[d.lugar] = porLugar[d.lugar] || []).push(minus(DIAS[d.diaSemana])); });
  const misma = j.filter(d => d.juntosH).map(d => minus(DIAS[d.diaSemana]));
  // C-JUNTOS-11 (propuesta): los días con sesión juntos, dichos aparte.
  const sesion = misma.length ? ` ${misma.length === j.length ? 'Esos días' : `El ${lista(misma)}`} hacéis la misma sesión: mismos ejercicios y en el mismo orden; tus series, tus kilos y tus descansos.` : '';
  return `Con tu pareja: ${Object.entries(porLugar).map(([l, ds]) => `${lista(ds)} en ${LUGAR_EN[l] || minus(LUGARES[l])}`).join(', ')}.${sesion}`;
}
const LUGAR_EN = { gym: 'el gimnasio', piscina: 'la piscina', casa: 'casa', calle: 'la calle' };

// ── Estado de la semana ──
export const planDeLaSemana = S => (S.plan && S.plan.semana === semanaISO() ? S.plan : null);
function lunesISO() { const h = new Date(); h.setDate(h.getDate() - diaSemana(h) + 1); return hoyISO(h); }
// Estado de cada día del plan: 'hecho' | 'hoy' | 'pendiente' | 'saltado' | 'noPuedo' (dijo «Hoy no puedo»).
// Una sesión solo marca un día: primero los días enlazados en `hechos`; después, una sesión hecha ese mismo día
// que no esté enlazada a ningún otro.
export function estadoDias(S) {
  const p = planDeLaSemana(S); if (!p) return [];
  const hoy = diaSemana(), lunes = lunesISO();
  // Una de «Mis sesiones» solo cuenta como día del plan si se enlazó al hacerla («Cuenta como el día X»).
  const hechasSemana = sesionesHechas(S).filter(s => s.fecha >= lunes && !(s.origen && s.origen.tipo === 'mia'));
  const enlazadas = {};
  Object.entries(p.hechos || {}).forEach(([d, id]) => { if (S.sesiones[id] && S.sesiones[id].estado === 'hecha' && !Object.values(enlazadas).includes(id)) enlazadas[d] = id; });
  const usadas = new Set(Object.values(enlazadas));
  return p.dias.map(d => {
    const id = enlazadas[d.diaSemana];
    let hecha = id ? S.sesiones[id] : null;
    if (!hecha) {
      const f = new Date(lunes + 'T12:00'); f.setDate(f.getDate() + d.diaSemana - 1);
      hecha = hechasSemana.find(s => s.fecha === hoyISO(f) && !usadas.has(s.id)) || null;
      if (hecha) usadas.add(hecha.id);
    }
    // «Hoy no puedo» sin otro día libre: el día queda apuntado como que no se puede (E13).
    const noPuede = !hecha && (p.noPuedo || []).includes(d.diaSemana) && d.diaSemana <= hoy;
    return { ...d, estado: hecha ? 'hecho' : noPuede ? 'noPuedo' : d.diaSemana === hoy ? 'hoy' : d.diaSemana < hoy ? 'saltado' : 'pendiente', sesion: hecha ? hecha.id : null };
  });
}
// Para la constancia de Hoy y Progreso: los días del plan y los hechos, más las sesiones de esta semana hechas en
// días que el plan no tiene (p. ej. lunes y miércoles, si la semana se montó el viernes): son sesiones de verdad y
// sin ellas «1 de 2» contradiría lo hecho. Solo las de antes de montar el plan: una extra después no sube la meta. { planificados, hechosPlan, fuera } o {} sin plan.
export function resumenSemana(S) {
  const dias = estadoDias(S);
  if (!dias.length) return {};
  const lunes = lunesISO(), enPlan = new Set(dias.map(d => d.sesion).filter(Boolean));
  const conDia = new Set(dias.map(d => d.diaSemana));
  const creado = (planDeLaSemana(S) || {}).creado || '';
  const fuera = sesionesHechas(S).filter(s => s.fecha >= lunes && !enPlan.has(s.id) && !(s.origen && s.origen.tipo)
    && !conDia.has(diaSemana(new Date(s.fecha + 'T12:00'))) && creado && (s.terminada || s.fecha + 'T12:00') < creado).length;
  return { planificados: dias.length + fuera, hechosPlan: dias.filter(d => d.estado === 'hecho').length + fuera, fuera };
}
// El día que toca hoy: el de hoy si lo hay; si no, nada (se puede adelantar el siguiente).
export function planDeHoy(S) {
  const d = estadoDias(S).find(x => x.estado === 'hoy');
  return d || null;
}
// El día del plan que se va a hacer: el que se elige (diaSemana) o, si no se elige ninguno, el de hoy.
export const diaElegido = (S, diaPlan) => (diaPlan != null ? (planDeLaSemana(S) || { dias: [] }).dias.find(d => d.diaSemana === diaPlan) || null : planDeHoy(S));
export const siguientePendiente = S => estadoDias(S).find(x => x.estado === 'pendiente') || estadoDias(S).find(x => x.estado === 'saltado') || null;

// ── Reorganizar lo que queda de semana (día perdido, menos días, «hoy no puedo») ──
// libres: días que aún puede entrenar (>= hoy). Mueve los pendientes en orden; si no caben, los rehace.
// Sin ningún día libre no se borra nada: el plan sigue igual y se dice.
// quitarHoy: viene de «Hoy no puedo»; si no queda ningún día libre, se apunta que hoy no se entrena (E13).
// «2 días: lunes (Cuerpo completo A) y jueves (Cuerpo completo B).»
export const resumenDias = dias => `${dias.length} día${dias.length === 1 ? '' : 's'}: ${lista(dias.map(d => `${minus(DIAS[d.diaSemana])} (${minusNombre(d.nombre)})`))}.`;
export function reorganizar(libres, { quitarHoy = false } = {}) {
  const S = estado(), p = planDeLaSemana(S); if (!p) return null;
  const hoy = diaSemana();
  const est = estadoDias(S);
  const hechos = est.filter(d => d.estado === 'hecho');
  const pendientes = est.filter(d => d.estado !== 'hecho');
  libres = (libres || []).filter(d => d >= hoy && !hechos.some(h => h.diaSemana === d) && !(quitarHoy && d === hoy)).sort((a, b) => a - b);
  if (!libres.length && quitarHoy && est.some(d => d.estado === 'hoy')) return noPuedoHoy();
  if (!libres.length) return pendientes.length ? 'No queda ningún día libre esta semana: dejo el plan como está.' : 'Ya has hecho todos los días de esta semana.';
  let nuevos, nota;
  if (pendientes.length <= libres.length) {
    // Un día común que cambia de día deja de serlo (C-JUNTOS-6): la próxima sincronización lo vuelve a cuadrar.
    nuevos = pendientes.map((d, i) => { const { juntos: j, ...resto } = d; return { ...resto, diaSemana: libres[i], ejercicios: d.ejercicios.map(x => ({ ...x })), ...(j && d.diaSemana === libres[i] ? { juntos: true } : {}) }; });
    // C-REP-1 también al mover días: el que queda detrás no repite el músculo cargado.
    sinChoques(nuevos, hechos);
    const mov = pendientes.map((d, i) => [d, libres[i]]).filter(([d, n]) => d.diaSemana !== n);
    nota = mov.length ? `Muevo ${lista(mov.map(([d, n]) => `${minus(DIAS[d.diaSemana])} (${minusNombre(d.nombre)}) al ${minus(DIAS[n])}`))}.` : 'Todo sigue en su día.';
  } else {
    // No caben: con los días que quedan, cuerpo completo priorizando lo que aún no se ha trabajado esta semana.
    const trabajado = new Set(hechos.flatMap(d => d.ejercicios.filter(x => x.rol === 'principal' && ex(x.id)).map(x => ex(x.id).m[0])));
    const faltan = GRANDES.filter(m => !trabajado.has(m));
    const huecos = [...faltan, ...GRANDES.filter(m => trabajado.has(m)), 'core'];
    const usados = {};
    nuevos = libres.map((d, i) => {
      const lugar0 = pendientes[i] ? pendientes[i].lugar : (S.perfil.lugares.find(l => l !== 'piscina') || S.perfil.lugares[0]);
      const lugar = lugar0 === 'piscina' && piscinaVetada(S) ? lugarSinPiscina(S) : lugar0; // C-AYUDA-6
      const dia = montarDia(S, { lugar, minutos: (pendientes[0] && pendientes[0].minutos) || S.perfil.disponibilidad.minutos, tipo: lugar === 'piscina' ? 'piscina' : 'fullA', huecos: lugar === 'piscina' ? null : huecos, k: i + 3, usados, futuro: true });
      return { diaSemana: d, nombre: libres.length === 1 ? 'Cuerpo completo (resumen de la semana)' : dia.nombre, foco: dia.foco, lugar, minutos: dia.minutos, tipo: 'fullA', explicacion: [`Rehecho al reorganizar la semana: prioriza ${lista(faltan.map(m => minus(MUSCULOS[m])))}, que aún no has trabajado.`, ...dia.explicacion], calentamiento: dia.calentamiento, ejercicios: dia.ejercicios, vuelta: dia.vuelta };
    });
    // C-REP-1 también al rehacer: el día siguiente no repite el músculo cargado.
    sinChoques(nuevos, hechos);
    nota = `Quedaban ${pendientes.length} días y puedes ${libres.length}: lo junto en ${libres.length === 1 ? 'una sesión de cuerpo completo' : 'sesiones de cuerpo completo'} priorizando ${lista(faltan.map(m => minus(MUSCULOS[m]))) || 'lo más importante'}.`;
  }
  nuevos.forEach(sincronizarDosis);
  nuevos.forEach(textosAlDia); // sinChoques puede quitar un principal: el número que dice el día es el que queda
  cambiar(S2 => {
    const pl = S2.plan;
    pl.dias = [...hechos.map(d => p.dias.find(x => x.diaSemana === d.diaSemana) || d), ...nuevos.map(({ estado: _e, sesion: _s, ...d }) => d)].sort((a, b) => a.diaSemana - b.diaSemana);
    pl.cambios = [...(pl.cambios || []), { fecha: new Date().toISOString(), texto: nota }];
    // El resumen nombraba los días de antes (M15 del informe del 21-11): ahora dice los de ahora y lo que cambió.
    pl.resumen = `${resumenDias(pl.dias)} ${nota} Cada día se ajusta a tu check-in.`;
    delete pl.iaFallo; // reorganizada a mano: «Reintentar con IA» ya no la pisaría (PR 12)
  }, 'plan');
  return nota;
}

// «Hoy no puedo» sin ningún otro día libre esta semana: no se mueve nada, pero queda apuntado que hoy no se
// entrena (Hoy deja de decir «Hoy toca») y se dice (E13). Si luego entrena igualmente, el día cuenta como hecho.
export function noPuedoHoy() {
  const S = estado(), p = planDeLaSemana(S); if (!p) return null;
  const hoy = diaSemana();
  const d = estadoDias(S).find(x => x.diaSemana === hoy && x.estado === 'hoy');
  if (!d) return null;
  const quedan = estadoDias(S).some(x => x.diaSemana > hoy && x.estado === 'pendiente');
  const texto = `Apuntado: hoy (${minus(DIAS[hoy])}) no entrenas «${d.nombre}». ${quedan ? 'Lo demás sigue en su día.' : 'No quedan más días esta semana: el lunes montas la semana nueva.'}`;
  cambiar(S2 => {
    const pl = S2.plan;
    pl.noPuedo = [...new Set([...(pl.noPuedo || []), hoy])].sort((a, b) => a - b);
    pl.cambios = [...(pl.cambios || []), { fecha: new Date().toISOString(), texto }];
  }, 'plan');
  return texto;
}
