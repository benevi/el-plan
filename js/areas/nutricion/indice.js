// Área NUTRICIÓN · pantallas (parte 2 de 3; docs/nutricion.md, C-NUT-*). Pestaña «Comida», en la versión completa y
// en la libre, sin IA (la parte 3 la añadirá solo en la completa) y sin red: todo sale del motor por reglas.
//
// - #comida: la primera vez (o desactivada), la puesta en marcha: qué hace, solo los datos que falten del perfil
//   (sexo, altura, año de nacimiento y peso, que se guardan donde siempre: Perfil y Progreso), comidas al día, dieta,
//   sin lactosa o sin gluten, alergias de la UE y las preguntas de seguridad (C-NUT-SEG-2). Embarazo y diabetes con
//   medicación son los de Perfil › Salud (no se duplican); lactancia, riñón y la relación con la comida van en
//   S.nutricion. Activa: el menú del día con la semana de lunes a domingo arriba, el resumen frente al objetivo y
//   cada comida con sus platos (ración, kcal y proteína).
// - Ficha de receta (hoja): ingredientes escalados a la ración del menú, pasos, tiempo, etiquetas, alérgenos,
//   me gusta / no me gusta / no lo quiero y «Cambiar por otro» con las alternativas del motor (C-NUT-CAMBIO).
// - #comida/compra: lista de la compra de la semana por secciones, con lo tachado guardado y para compartir o copiar.
// - #comida/ajustes: comidas, dieta, alergias, salud, gustos valorados, otro menú y desactivar.
// - El menú se monta solo al entrar la primera vez de cada semana y se conserva; si ya no encaja con las alergias,
//   la dieta o la salud, se rehace (un plato con un alérgeno marcado nunca se enseña, C-NUT-ALER-2).
// - Con `ocultarCifras` (C-NUT-SEG-4) no sale ninguna cifra de energía, proteína ni peso: ni del día, ni de los
//   platos, ni de los ingredientes, ni de la compra.
// Todo lo que viene del estado o del recetario se escapa con h(). Hoy pinta lineaHoy() (una línea discreta).

import { rutas, acciones, pestaña, pintar, ir, rutaActual } from '../../nucleo/router.js';
import { estado, cambiar, hoyISO } from '../../nucleo/estado.js';
import { h, ICONOS, abrirHoja, cerrarHoja, aviso, confirmar, $, num, es, esqueleto, hayHojaAbierta } from '../../nucleo/ui.js';
import { semanaISO, diaSemana } from '../../nucleo/modelo.js';
import { DIAS, DIAS_CORTOS, GUSTOS } from '../../datos/constantes.js';
import { ALERGENOS, ALIMENTOS } from '../../datos/alimentos.js';
import { chip, segmento, devolverFoco } from '../perfil/controles.js';
import { nutricionVacia } from './forma.js';
import { datosNutricion, objetivosDiarios, NOMBRE_COMIDA, AVISO_GENERAL } from './energia.js';
import { menuDesdeEstado, recetasDe, preferencias, resumenDia, alternativas, listaCompra, lunesDe } from './motor.js';
import { receta, plato, extra, etiquetas, DIETAS } from './recetario.js';

const svg = d => `<svg class="icono" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${d}</svg>`;
export const ICONOS_COMIDA = {
  comida: svg('<path d="M7 3v18M4.5 3v5a2.5 2.5 0 0 0 5 0V3M17 21V3c-2 1-3.5 3.5-3.5 7v3H17"/>'),
  compra: svg('<path d="M4 5h2l2 10h10l2-7H7.2"/><circle cx="9.5" cy="19" r="1.3"/><circle cx="16.5" cy="19" r="1.3"/>'),
  ajustes: svg('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'),
  compartir: svg('<path d="M12 15V4M8 8l4-4 4 4M5 13v6h14v-6"/>'),
};

const COMIDAS_TXT = { 3: 'Desayuno, comida y cena', 4: 'Desayuno, comida, merienda y cena', 5: 'Desayuno, media mañana, comida, merienda y cena' };
const DIFICULTAD = { 1: 'fácil', 2: 'dificultad media', 3: 'elaborada' };
const ETIQUETAS = { vegetariana: 'Vegetariana', vegana: 'Vegana', sinGluten: 'Sin gluten', sinLactosa: 'Sin lactosa' };
const ORDEN_GUSTO = ['gusta', 'nogusta', 'rechazo'];
const FALTA_TXT = { sexo: 'el sexo', altura: 'la altura', edad: 'el año de nacimiento', peso: 'el peso' };
const minus = t => String(t || '').charAt(0).toLowerCase() + String(t || '').slice(1);
const listaY = l => (l.length > 1 ? `${l.slice(0, -1).join(', ')} y ${l[l.length - 1]}` : l.join(''));
const kcal = v => `${es(v, 0)} kcal`;
const gramos = v => `${es(v, 0)} g`;

// ── Lo que se lee del estado ──
const nut = S => S.nutricion || nutricionVacia();
export const nutricionActiva = S => !!(S && S.nutricion && S.nutricion.activo);
function contexto(S) {
  const d = datosNutricion(S);
  const obj = objetivosDiarios(d);
  const n = nut(S);
  return { d, obj, n, p: preferencias(n, obj.ok ? obj : null), cifras: !(obj.ok && obj.ocultarCifras) && n.tca !== true };
}
const semanaActual = () => semanaISO();
const indiceHoy = () => diaSemana() - 1; // 0 = lunes
// Fecha (día del mes) de cada día de la semana del menú.
const fechaDe = (semana, i) => new Date(lunesDe(semana).getTime() + i * 864e5);
function rangoSemana(semana) {
  const a = fechaDe(semana, 0), b = fechaDe(semana, 6);
  const mes = d => d.toLocaleDateString('es-ES', { month: 'long', timeZone: 'UTC' });
  return a.getUTCMonth() === b.getUTCMonth() ? `del ${a.getUTCDate()} al ${b.getUTCDate()} de ${mes(b)}` : `del ${a.getUTCDate()} de ${mes(a)} al ${b.getUTCDate()} de ${mes(b)}`;
}

// ¿El menú guardado vale para hoy? 'nuevo' (no hay o es de otra semana), 'rehacer' (ya no encaja con las comidas,
// las alergias, la dieta o la salud) u 'ok'.
function estadoMenu(S, c = contexto(S)) {
  const m = c.n.menu;
  if (!m || m.semana !== semanaActual()) return 'nuevo';
  if (m.comidas.length !== c.n.comidas) return 'rehacer';
  if (m.dias.some(d => Object.values(d).some(cm => cm.platos.some(x => !plato(x, c.p)) || cm.extras.some(x => !extra(x, c.p))))) return 'rehacer';
  return 'ok';
}
// El objetivo del menú ya no es el de ahora (cambió el peso, los objetivos, los días o la salud).
function objetivoCambiado(m, obj) {
  if (!m || !obj.ok) return false;
  return Math.abs(m.objetivo.kcal - obj.kcal) > obj.kcal * 0.03 || Math.abs(m.objetivo.proteina - obj.proteina) > Math.max(5, obj.proteina * 0.05);
}

// Monta el menú de esta semana dentro de un cambiar(): al pasar de semana, lo de la anterior va a `recientes`
// (C-NUT-VAR-3) y la semilla vuelve a 0. Devuelve true si lo ha montado.
function montarEn(X, { semilla } = {}) {
  const n = X.nutricion;
  const semana = semanaActual();
  if (n.menu && n.menu.semana !== semana) {
    if (n.menu.semana < semana) n.recientes = recetasDe(n.menu);
    n.semilla = 0;
  }
  if (Number.isInteger(semilla)) n.semilla = semilla;
  const r = menuDesdeEstado(X, { semana, semilla: n.semilla });
  if (!r.ok) return false;
  n.menu = r.menu;
  return true;
}
function rehacerMenu({ semilla, motivo = 'nutricion' } = {}) {
  let ok = false;
  cambiar(X => { if (X.nutricion && X.nutricion.activo) ok = montarEn(X, { semilla }); }, motivo);
  return ok;
}
// Cambia las preferencias y, si la nutrición está activa, rehace el menú con ellas en el mismo paso: un menú con un
// alérgeno recién marcado no llega a pintarse nunca.
function cambiarPrefs(fn, motivo = 'nutricion') {
  cambiar(X => {
    X.nutricion = X.nutricion || nutricionVacia();
    fn(X.nutricion, X);
    if (X.nutricion.activo) montarEn(X);
  }, motivo);
}

// ── Puesta en marcha (y datos que falten) ──
let faltaban = null; // lo que faltaba al abrir la puesta en marcha: se sigue enseñando aunque ya se haya escrito
let errorPM = '';
const campoNum = (id, k, et, valor, extra = '') => `<div class="campo"><label for="${id}">${h(et)}</label><input id="${id}" type="text" inputmode="${k === 'peso' ? 'decimal' : 'numeric'}" autocomplete="off" data-cambio="comida.dato" data-k="${k}" value="${h(valor)}" ${extra}></div>`;
function bloqueDatos(S, c) {
  const falta = new Set([...(faltaban || []), ...c.d.falta]);
  if (!falta.size) return '';
  faltaban = [...falta];
  const datos = S.perfil.datos || {};
  return `<section class="tarjeta comida-sec" aria-labelledby="n-datos-t"><h2 id="n-datos-t">Tus datos</h2>
    <p class="ayuda">Para calcular tus raciones. Se guardan en tu perfil${falta.has('peso') ? ' y el peso, en Progreso' : ''}.</p>
    ${falta.has('sexo') ? `<div class="grupo"><p class="grupo-et" id="n-sexo-et">Sexo</p>${segmento('Sexo', 'comida.sexo', [['h', 'Hombre'], ['m', 'Mujer']], datos.sexo, { ancho: true })}</div>` : ''}
    <div class="rejilla-campos">
      ${falta.has('altura') ? campoNum('n-altura', 'altura', 'Altura (cm)', datos.altura || '') : ''}
      ${falta.has('edad') ? campoNum('n-nac', 'nacimiento', 'Año de nacimiento', String(datos.nacimiento || '').slice(0, 4), 'placeholder="1985"') : ''}
      ${falta.has('peso') ? campoNum('n-peso', 'peso', 'Peso (kg)', c.d.peso || '') : ''}
    </div></section>`;
}
const casilla = (act, k, on, txt, extra = '') => `<label class="interruptor"><input type="checkbox" data-cambio="${act}" data-k="${h(k)}" ${on ? 'checked' : ''} ${extra}><span>${txt}</span></label>`;
function bloquePrefs(S, n) {
  return `<section class="tarjeta comida-sec" aria-labelledby="n-comidas-t"><h2 id="n-comidas-t">Comidas al día</h2>
      ${segmento('Comidas al día', 'comida.comidas', [3, 4, 5].map(k => [k, String(k), `${k} comidas: ${minus(COMIDAS_TXT[k])}`]), n.comidas, { ancho: true })}
      <p class="ayuda">${h(COMIDAS_TXT[n.comidas])}.</p></section>
    <section class="tarjeta comida-sec" aria-labelledby="n-dieta-t"><h2 id="n-dieta-t">Cómo comes</h2>
      ${segmento('Dieta', 'comida.dieta', Object.entries(DIETAS), n.dieta, { ancho: true })}
      ${casilla('comida.sin', 'lactosa', n.sinLactosa, 'Sin lactosa')}
      ${casilla('comida.sin', 'gluten', n.alergias.includes('gluten'), 'Sin gluten')}
      <p class="grupo-et bloque-mini" id="n-aler-et">Alergias <small>los alérgenos de la UE</small></p>
      <div class="chips" role="group" aria-labelledby="n-aler-et">${Object.entries(ALERGENOS).filter(([k]) => k !== 'gluten').map(([k, t]) => chip('comida.alergia', k, n.alergias.includes(k), t)).join('')}</div>
      <p class="ayuda">Un plato con algo que marques nunca sale: se cambia el ingrediente si hay uno equivalente, o se pone otro plato.</p></section>`;
}
// Preguntas de seguridad (C-NUT-SEG-2). Embarazo y diabetes son los de Perfil › Salud.
function bloqueSalud(S, n) {
  const s = S.perfil.salud || {}, mujer = (S.perfil.datos || {}).sexo !== 'h';
  const diabetesMed = s.diabetes === true && (s.medicacion || []).includes('azucar');
  return `<section class="tarjeta comida-sec" aria-labelledby="n-salud-t"><h2 id="n-salud-t">Tu salud</h2>
    <p class="ayuda">Opcional. Si alguna es tu caso, la app no te propone comer menos ni más de lo que gastas: un menú de mantenimiento orientativo, y te recomienda consultarlo.</p>
    ${mujer || +s.embarazo > 0 ? casilla('comida.salud', 'embarazo', +s.embarazo > 0, 'Estoy embarazada') : ''}
    ${mujer || n.lactancia || +s.posparto > 0 ? casilla('comida.salud', 'lactancia', n.lactancia === true, 'Estoy dando el pecho') : ''}
    ${casilla('comida.salud', 'diabetes', diabetesMed, 'Tengo diabetes y tomo medicación para el azúcar')}
    ${casilla('comida.salud', 'renal', n.renal === true, 'Tengo una enfermedad del riñón')}
    <div class="comida-tca">${casilla('comida.salud', 'tca', n.tca === true, 'Tengo o he tenido una relación difícil con la comida, como un trastorno de la conducta alimentaria', 'aria-describedby="n-tca-ayuda"')}
    <p class="ayuda" id="n-tca-ayuda">Si lo marcas, la app no te enseña calorías, gramos ni pesos: solo el menú, con raciones normales. Queda en este móvil.</p></div>
    <p class="ayuda">Embarazo y diabetes son los mismos datos que en Perfil › Salud.</p></section>`;
}
const notaOrientativa = () => `<p class="comida-nota">${ICONOS.info}<span>${h(AVISO_GENERAL)}</span></p>`;

function vistaPuesta(S, c) {
  const n = nut(S), activa = nutricionActiva(S);
  return `<h1 class="titulo-pantalla">Comida</h1>
    ${activa ? `<div class="aviso aviso-linea aviso--info" role="note">${ICONOS.info}<div class="aviso-texto"><b>Falta un dato</b><p>Para calcular tu menú hace falta ${h(listaY(c.d.falta.map(k => FALTA_TXT[k])))}.</p></div></div>`
      : `<section class="comida-intro"><p class="comida-intro-txt">Un menú para cada semana, de cocina mediterránea de casa: recetas con sus cantidades, la lista de la compra y raciones según tu objetivo. Lo saco de tu perfil; aquí solo te pregunto lo que falta.</p>
      ${notaOrientativa()}</section>`}
    ${bloqueDatos(S, c)}
    ${activa ? '' : bloquePrefs(S, n) + bloqueSalud(S, n)}
    <p class="mensaje mensaje--error comida-error" id="n-error" role="alert"${errorPM ? '' : ' hidden'}>${ICONOS.error}<span>${h(errorPM)}</span></p>
    <button type="button" class="boton boton--ancho comida-empezar" data-act="comida.empezar">${activa ? 'Seguir' : 'Preparar mi menú'}</button>`;
}

// ── Menú ──
let diaSel = null; // día elegido en la tira (0 = lunes); por defecto, hoy
let diaSemanaSel = '';
function diaElegido(semana) {
  if (diaSemanaSel !== semana || diaSel == null) { diaSel = indiceHoy(); diaSemanaSel = semana; }
  return diaSel;
}
const sumaGramos = lista => lista.reduce((s, [id, g]) => s + (ALIMENTOS[id] && ALIMENTOS[id].compra.tipo !== 'bas' ? g : 0), 0);
const redondeo10 = g => Math.max(10, Math.round(g / 10) * 10);

function tiraDias(m, d) {
  const hoy = m.semana === semanaActual() ? indiceHoy() : -1;
  return `<div class="comida-dias" role="group" aria-label="Días de la semana">${[0, 1, 2, 3, 4, 5, 6].map(i => {
    const f = fechaDe(m.semana, i).getUTCDate();
    return `<button type="button" class="comida-dia${i === hoy ? ' comida-dia--hoy' : ''}" data-act="comida.dia" data-v="${i}" aria-pressed="${i === d}" aria-label="${h(DIAS[i + 1])} ${f}${i === hoy ? ', hoy' : ''}"><span aria-hidden="true">${DIAS_CORTOS[i + 1]}</span><b aria-hidden="true">${f}</b></button>`;
  }).join('')}</div>`;
}

function barra(et, v, meta, unidad) {
  const p = meta > 0 ? Math.min(1, v / meta) : 0;
  return `<div class="comida-barra"><div class="comida-barra-txt"><span>${h(et)}</span><span class="cifra"><b>${es(v, 0)}</b> de ${es(meta, 0)} ${unidad}</span></div>
    <div class="avance" role="img" aria-label="${h(et)}: ${es(v, 0)} de ${es(meta, 0)} ${unidad}"><i data-var="--v:${p.toFixed(3)}"></i></div></div>`;
}
function resumenHtml(S, c, m, d) {
  const avisos = [];
  if (c.obj.seguridad) avisos.push(`<div class="aviso aviso-linea aviso--info" role="note">${ICONOS.info}<div class="aviso-texto"><p>${h(c.obj.seguridad.texto)}</p></div></div>`);
  if (objetivoCambiado(m, c.obj)) {
    avisos.push(`<div class="aviso aviso-linea aviso--aviso comida-cambio" role="note">${ICONOS.alerta}<div class="aviso-texto"><b>Tus datos han cambiado</b><p>${c.cifras ? 'Tu peso, tus objetivos o tus días de entreno ya no son los del menú' : 'Tus datos ya no son los del menú'}. Ajústalo para que las raciones encajen.</p>
      <div class="aviso-acciones"><button type="button" class="boton boton--secundario" data-act="comida.ajustarMenu">Ajustar el menú</button></div></div></div>`);
  }
  // Con ocultarCifras (C-NUT-SEG-4) los avisos del motor no hablan de objetivos de energía ni de proteína.
  const delMotor = c.cifras ? m.avisos || [] : (m.avisos && m.avisos.length ? ['Con tus preferencias, el menú de algunos días no cuadra del todo: tómalo como orientación y, si puedes, coméntalo con un dietista-nutricionista.'] : []);
  for (const t of delMotor) avisos.push(`<div class="aviso aviso-linea aviso--aviso" role="note">${ICONOS.alerta}<div class="aviso-texto"><p>${h(t)}</p></div></div>`);
  if (!c.cifras) return avisos.join('');
  const r = resumenDia(m.dias[d], c.p), o = m.objetivo;
  const extra = c.obj.ok ? c.obj.avisos.filter(t => t !== AVISO_GENERAL) : [];
  return `<section class="tarjeta comida-resumen" aria-labelledby="n-resumen-t"><h2 id="n-resumen-t" class="solo-lector">El día frente a tu objetivo</h2>
    ${barra('Energía', r.kcal, o.kcal, 'kcal')}${barra('Proteína', r.p, o.proteina, 'g')}
    <p class="meta">Hidratos ${gramos(r.h)}, grasa ${gramos(r.g)} y fibra ${gramos(r.f)}. Fruta y verdura: unos ${gramos(redondeo10(r.fv))}.</p>
    ${extra.map(t => `<p class="meta">${h(t)}</p>`).join('')}</section>${avisos.join('')}`;
}

function extrasTexto(cm, p) {
  const l = cm.extras.map(x => { const e = extra(x, p); return e ? minus(e.complemento.n) + (x.k > 1 ? ` (×${+x.k})` : '') : ''; }).filter(Boolean);
  return l.length ? `<p class="comida-extra">Además: ${h(listaY(l))}.</p>` : '';
}
function comidaHtml(cm, c, d, ctx) {
  const lista = [];
  const platos = cm.platos.map((x, i) => {
    const pl = plato(x, ctx.p);
    if (!pl) return '';
    lista.push(...pl.i);
    const datos = ctx.cifras ? `Ración de unos ${gramos(redondeo10(sumaGramos(pl.i)))} · ${kcal(pl.macros.kcal)} · ${gramos(pl.macros.p)} de proteína` : `${+pl.receta.t} min`;
    return `<li><button type="button" class="fila" data-act="comida.receta" data-s="${d}.${h(c)}.${i}"><span class="crece"><b>${h(pl.receta.n)}</b><span>${h(datos)}</span></span>${ICONOS.sig}</button></li>`;
  }).join('');
  for (const x of cm.extras) { const e = extra(x, ctx.p); if (e) lista.push(...e.i); }
  const tot = resumenDia({ c: cm }, ctx.p);
  return `<section class="tarjeta comida-comida" aria-labelledby="n-${h(c)}-t"><div class="comida-cab"><h2 id="n-${h(c)}-t">${h(NOMBRE_COMIDA[c])}</h2>${ctx.cifras ? `<span class="cifra">${kcal(tot.kcal)} · ${gramos(tot.p)} prot.</span>` : ''}</div>
    <ul class="lista">${platos}</ul>${extrasTexto(cm, ctx.p)}</section>`;
}

function vistaMenu(S, c) {
  const m = c.n.menu;
  const accionesArriba = `<div class="comida-acciones"><a class="boton boton--secundario" href="#comida/compra">${ICONOS_COMIDA.compra}<span>Lista de la compra</span></a><a class="boton-icono" href="#comida/ajustes" aria-label="Ajustes de comida">${ICONOS_COMIDA.ajustes}</a></div>`;
  if (estadoMenu(S, c) !== 'ok') {
    return `<h1 class="titulo-pantalla">Comida</h1><p class="ayuda" role="status">Preparando tu menú de la semana…</p>${esqueleto(4)}`;
  }
  const d = diaElegido(m.semana);
  const hoy = d === indiceHoy();
  return `<h1 class="titulo-pantalla">Comida</h1>
    <p class="comida-semana">Semana ${h(rangoSemana(m.semana))}</p>
    ${accionesArriba}
    ${tiraDias(m, d)}
    <h2 class="comida-dia-t" id="n-dia-t">${h(DIAS[d + 1])} ${fechaDe(m.semana, d).getUTCDate()}${hoy ? ' <small>hoy</small>' : ''}</h2>
    ${resumenHtml(S, c, m, d)}
    <div class="comida-lista">${m.comidas.map(k => comidaHtml(m.dias[d][k], k, d, c)).join('')}</div>
    ${notaOrientativa()}`;
}

// ── Ficha de receta ──
const leerSlot = s => { const [d, c, i] = String(s || '').split('.'); return { d: +d, c, i: +i }; };
function slotDe(S, s) {
  const { d, c, i } = leerSlot(s);
  const m = nut(S).menu;
  const x = m && m.dias[d] && m.dias[d][c] && m.dias[d][c].platos[i];
  return x ? { d, c, i, x, m } : null;
}
const plural2 = (n, u) => (n === 1 ? u : /[aeiouáéíóú]$/.test(u) ? u + 's' : u + 'es');
function cantidad(id, g, cifras) {
  const a = ALIMENTOS[id];
  if (!a) return '';
  if (a.compra.tipo === 'bas') return 'al gusto';
  if (a.ent) { const n = Math.max(1, Math.round(g / a.ent)); return `${n} ${a.udn ? plural2(n, a.udn) : n === 1 ? 'unidad' : 'unidades'}`; }
  if (!cifras) return '';
  return a.compra.tipo === 'ml' ? `${es(g, 0)} ml` : gramos(g);
}
export function fichaHtml(S, s) {
  const sl = slotDe(S, s);
  if (!sl) return '';
  const c = contexto(S);
  const pl = plato(sl.x, c.p);
  if (!pl) return '';
  const r = pl.receta, et = etiquetas(pl.i), g = nut(S).gustos[r.id];
  const insignias = Object.keys(ETIQUETAS).filter(k => et[k]).map(k => `<span class="insignia">${h(ETIQUETAS[k])}</span>`).join('');
  const ale = et.alergenos.map(a => ALERGENOS[a] ? minus(ALERGENOS[a]) : '').filter(Boolean);
  const cambios = pl.cambios.map(x => (x.a ? `${minus(ALIMENTOS[x.a].n)} en vez de ${minus(ALIMENTOS[x.de].n)}` : `sin ${minus(ALIMENTOS[x.de].n)}`));
  const dia = `${sl.c === 'desayuno' ? 'el' : 'la'} ${minus(NOMBRE_COMIDA[sl.c])} del ${minus(DIAS[sl.d + 1])}`;
  return `<h2>${h(r.n)}</h2>
    <div class="ficha ficha-receta">
      <p class="ficha-datos">${+r.t} min, ${h(DIFICULTAD[r.dif] || '')}. Para ${h(dia)}${r.cocina ? `. Cocina ${h(r.cocina)}` : ''}.</p>
      ${insignias ? `<div class="insignias">${insignias}</div>` : ''}
      <p class="ficha-alergenos"><b>Alérgenos:</b> ${ale.length ? h(listaY(ale)) : 'ninguno de los 14 de la UE'}.</p>
      ${cambios.length ? `<p class="ficha-cambios"><b>Adaptada a ti:</b> ${h(listaY(cambios))}.</p>` : ''}
      ${c.cifras ? `<p class="ficha-macros">Tu ración: <span class="cifra">${kcal(pl.macros.kcal)} · ${gramos(pl.macros.p)} de proteína · ${gramos(pl.macros.h)} de hidratos · ${gramos(pl.macros.g)} de grasa</span></p>` : ''}
      <h3>Ingredientes <small>para tu ración</small></h3>
      <ul class="ingredientes">${pl.i.map(([id, gr]) => { const q = cantidad(id, gr, c.cifras); return `<li><span>${h(ALIMENTOS[id] ? ALIMENTOS[id].n : id)}</span>${q ? `<span class="cifra">${h(q)}</span>` : ''}</li>`; }).join('')}</ul>
      <h3>Cómo se hace</h3><ol>${r.pasos.map(t => `<li>${h(t)}</li>`).join('')}</ol>
      <h3 id="ficha-gusto-r">¿Qué te parece?</h3>
      <div class="chips gustos-ficha" role="group" aria-labelledby="ficha-gusto-r">${ORDEN_GUSTO.map(k => chip('comida.gusto', k, g === k, GUSTOS[k].nombre, `data-s="${h(s)}"`)).join('')}</div>
      <p class="ayuda">«No me gusta» y «No lo quiero» lo quitan de tus menús${g === 'nogusta' || g === 'rechazo' ? '' : ' y lo cambian ahora por otro parecido'}.</p>
      <button type="button" class="boton boton--secundario boton--ancho ficha-cambiar" data-act="comida.alternativas" data-s="${h(s)}">Cambiar por otro</button>
    </div>`;
}
function abrirReceta(s) {
  const html = fichaHtml(estado(), s);
  if (html) abrirHoja(html, { clase: 'hoja-ficha hoja-pf hoja-receta' });
}
function hojaAlternativas(s) {
  const S = estado(), sl = slotDe(S, s);
  if (!sl) return;
  const c = contexto(S);
  const alt = alternativas(sl.m, sl.d, sl.c, sl.i, c.n, c.obj.ok ? c.obj : null).slice(0, 6);
  const actual = receta(sl.x.r);
  abrirHoja(`<h2>Cambiar «${h(actual ? actual.n : '')}»</h2>
    <p class="hoja-texto-2">Platos de la misma comida, parecidos en energía y proteína, que respetan tus alergias y la variedad de la semana.</p>
    ${alt.length ? `<ul class="lista">${alt.map(x => { const r = receta(x.r); return `<li><button type="button" class="fila" data-act="comida.cambiar" data-s="${h(s)}" data-id="${h(x.r)}"><span class="crece"><b>${h(r.n)}</b><span>${c.cifras ? `${kcal(x.kcal)} · ${gramos(x.p)} de proteína · ` : ''}${+r.t} min</span></span>${ICONOS.sig}</button></li>`; }).join('')}</ul>`
      : '<p class="hoja-texto-2">No hay otro plato parecido que encaje esta semana. Prueba con otro plato del día o pide otro menú en Ajustes.</p>'}`, { clase: 'hoja-pf hoja-alternativas' });
}
// Pone el plato `r` en el hueco `s` con la ración que da el motor (la de su alternativa).
function ponerPlato(X, s, r) {
  const { d, c, i } = leerSlot(s);
  const n = X.nutricion, m = n && n.menu;
  if (!m || !m.dias[d] || !m.dias[d][c] || !m.dias[d][c].platos[i]) return null;
  const obj = objetivosDiarios(datosNutricion(X));
  const alt = alternativas(m, d, c, i, n, obj.ok ? obj : null);
  const x = r ? alt.find(a => a.r === r) : alt[0];
  if (!x) return null;
  m.dias[d][c].platos[i] = { r: x.r, f: x.f };
  return receta(x.r);
}

// ── Lista de la compra ──
let compraDesdeHoy = false;
function tachados(n, semana) { return new Set(n.compra && n.compra.semana === semana ? n.compra.tachados : []); }
// Sin cifras de peso (C-NUT-SEG-4): las unidades sí (2 cebollas, 1 paquete), los gramos no.
function textoCompra(it, cifras) {
  if (cifras) return it.texto.slice(it.nombre.length + 2) || '';
  if (it.unidad && it.unidad !== 'g' && it.n) return `${it.n} ${plural2(it.n, it.unidad)}`;
  return '';
}
function datosCompra(S, c) {
  const m = c.n.menu;
  const desde = compraDesdeHoy && m.semana === semanaActual() ? indiceHoy() : 0;
  const dias = [0, 1, 2, 3, 4, 5, 6].filter(i => i >= desde);
  return listaCompra(m, c.n, { dias, objetivo: c.obj.ok ? c.obj : null });
}
function vistaCompra(S, c) {
  const m = c.n.menu;
  if (!nutricionActiva(S) || !m || estadoMenu(S, c) !== 'ok') return vistaMenuOPuesta(S, c);
  const l = datosCompra(S, c), hechos = tachados(c.n, m.semana);
  const total = l.secciones.reduce((s, x) => s + x.items.length, 0);
  const marcados = l.secciones.reduce((s, x) => s + x.items.filter(it => hechos.has(it.id)).length, 0);
  const share = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  return `<p class="comida-volver"><a class="boton boton--texto" href="#comida">${ICONOS.atras}<span>Menú</span></a></p>
    <h1 class="titulo-pantalla">Lista de la compra</h1>
    <p class="comida-semana">Semana ${h(rangoSemana(m.semana))}</p>
    ${indiceHoy() > 0 && m.semana === semanaActual() ? segmento('Qué días', 'comida.compraDias', [['semana', 'Toda la semana'], ['hoy', 'De hoy al domingo']], compraDesdeHoy ? 'hoy' : 'semana', { ancho: true }) : ''}
    <div class="compra-cab"><p class="meta" id="compra-cuenta" role="status">${marcados} de ${total} tachados</p><button type="button" class="boton boton--texto" data-act="comida.desmarcar"${marcados ? '' : ' hidden'}>Desmarcar todo</button></div>
    ${l.secciones.map(sec => `<section class="tarjeta compra-sec" aria-labelledby="c-${h(sec.id)}"><h2 id="c-${h(sec.id)}">${h(sec.nombre)}</h2>
      <ul class="compra-lista">${sec.items.map(it => { const t = textoCompra(it, c.cifras), on = hechos.has(it.id); return `<li class="${on ? 'tachado' : ''}"><label class="compra-item"><input type="checkbox" data-cambio="comida.tachar" data-id="${h(it.id)}"${on ? ' checked' : ''}><span class="crece"><span class="compra-nombre">${h(it.nombre)}</span>${t ? `<span class="compra-cant">${h(t)}</span>` : ''}</span></label></li>`; }).join('')}</ul></section>`).join('')}
    <button type="button" class="boton boton--ancho compra-compartir" data-act="comida.compartir">${ICONOS_COMIDA.compartir}<span>${share ? 'Compartir la lista' : 'Copiar la lista'}</span></button>
    <p class="ayuda">${marcados ? 'Se comparte lo que te falta por tachar.' : 'Se comparte como texto, sin pasar por ningún servidor.'}</p>`;
}
function textoLista(S) {
  const c = contexto(S), m = c.n.menu, l = datosCompra(S, c), hechos = tachados(c.n, m.semana);
  const quedan = l.secciones.map(s => ({ ...s, items: s.items.filter(it => !hechos.has(it.id)) })).filter(s => s.items.length);
  const usar = quedan.length ? quedan : l.secciones;
  return [`Lista de la compra (semana ${rangoSemana(m.semana)})`, ...usar.map(s => `\n${s.nombre}\n${s.items.map(it => { const t = textoCompra(it, c.cifras); return `- ${it.nombre}${t ? ': ' + t : ''}`; }).join('\n')}`)].join('\n');
}

// ── Ajustes ──
function vistaAjustes(S, c) {
  if (!nutricionActiva(S)) return vistaMenuOPuesta(S, c);
  const n = c.n;
  const gustos = Object.entries(n.gustos).filter(([id]) => receta(id));
  return `<p class="comida-volver"><a class="boton boton--texto" href="#comida">${ICONOS.atras}<span>Menú</span></a></p>
    <h1 class="titulo-pantalla">Ajustes de comida</h1>
    <p class="ayuda comida-ajustes-ayuda">Al cambiar algo, el menú de la semana se rehace con ello.</p>
    ${bloquePrefs(S, n)}
    ${bloqueSalud(S, n)}
    <section class="tarjeta comida-sec" aria-labelledby="n-gustos-t"><h2 id="n-gustos-t">Platos que has valorado</h2>
      ${gustos.length ? `<ul class="lista">${gustos.map(([id, g]) => `<li><div class="fila fila--quieta"><span class="crece"><b>${h(receta(id).n)}</b><span>${h(GUSTOS[g].nombre)}</span></span><button type="button" class="boton boton--texto" data-act="comida.quitarGusto" data-id="${h(id)}" aria-label="Quitar la valoración de ${h(receta(id).n)}">Quitar</button></div></li>`).join('')}</ul>`
        : '<p class="ayuda">Valora los platos en su receta (me gusta, no me gusta, no lo quiero) y el menú lo tendrá en cuenta.</p>'}</section>
    <section class="tarjeta comida-sec" aria-labelledby="n-menu-t"><h2 id="n-menu-t">Menú de la semana</h2>
      <p class="ayuda">Cambia todos los platos de esta semana por otros, con las mismas reglas.</p>
      <button type="button" class="boton boton--secundario boton--ancho" data-act="comida.otroMenu">Otro menú para esta semana</button>
      <p class="ayuda">Si la desactivas, Comida deja de preparar menús y Hoy deja de enseñarlos. Lo que has elegido se guarda.</p>
      <button type="button" class="boton boton--peligro boton--ancho" data-act="comida.desactivar">Desactivar Comida</button></section>
    ${notaOrientativa()}`;
}

function vistaMenuOPuesta(S, c) {
  if (!nutricionActiva(S) || !c.obj.ok) return vistaPuesta(S, c);
  return vistaMenu(S, c);
}
function vista(params = []) {
  const S = estado(), c = contexto(S);
  if (params[0] === 'compra') return vistaCompra(S, c);
  if (params[0] === 'ajustes') return vistaAjustes(S, c);
  return vistaMenuOPuesta(S, c);
}

// Al entrar: si el menú es de otra semana (o ya no encaja), se monta; se deja pintar antes el «Preparando…».
let pendiente = null;
function montar(raiz) {
  devolverFoco(raiz);
  const S = estado();
  if (!nutricionActiva(S) || pendiente) return;
  const c = contexto(S);
  if (!c.obj.ok) return;
  const e = estadoMenu(S, c);
  if (e === 'ok') return;
  pendiente = setTimeout(() => {
    pendiente = null;
    const X = estado();
    if (!nutricionActiva(X) || rutaActual().ruta !== 'comida') return;
    const ee = estadoMenu(X);
    if (ee === 'ok') return;
    rehacerMenu();
    if (ee === 'rehacer' && !hayHojaAbierta()) aviso('He rehecho el menú: el anterior ya no encajaba con tus preferencias.', 'info');
  }, 20);
}
// Variantes para probar una copia antes de cargarla (estado.importar → probarPantallas): sin montar nada.
function probar() {
  const S = estado();
  vista([]); vista(['compra']); vista(['ajustes']);
  const m = nut(S).menu;
  if (m) m.dias.forEach((d, i) => Object.entries(d).forEach(([c, cm]) => cm.platos.forEach((_, j) => fichaHtml(S, `${i}.${c}.${j}`))));
}

// ── Línea de Hoy (solo con la comida activa) ──
const FRANJAS = [['desayuno', 10.5], ['mediamanana', 12], ['comida', 16], ['merienda', 19], ['cena', 24]];
export function lineaHoy(S, ahora = new Date()) {
  if (!nutricionActiva(S)) return '';
  const c = contexto(S);
  if (!c.obj.ok) return '';
  const m = c.n.menu;
  if (estadoMenu(S, c) !== 'ok') {
    return `<a class="linea-comida" href="#comida">${ICONOS_COMIDA.comida}<span class="crece"><b>Comida</b><span>Prepara tu menú de esta semana</span></span>${ICONOS.sig}</a>`;
  }
  const hora = ahora.getHours() + ahora.getMinutes() / 60;
  const k = (FRANJAS.find(([x, fin]) => m.comidas.includes(x) && hora < fin) || ['cena'])[0];
  const cm = m.dias[indiceHoy()][k];
  const nombres = cm.platos.map(x => plato(x, c.p)).filter(Boolean).map((pl, i) => (i ? minus(pl.receta.n) : pl.receta.n));
  if (!nombres.length) return '';
  return `<a class="linea-comida" href="#comida">${ICONOS_COMIDA.comida}<span class="crece"><b>${h(NOMBRE_COMIDA[k])} de hoy</b><span>${h(listaY(nombres))}</span></span>${ICONOS.sig}</a>`;
}

// ── Acciones ──
function validarDato(k, v) {
  if (k === 'altura') { const x = Math.round(num(v)); return x >= 120 && x <= 230 ? x : null; }
  if (k === 'nacimiento') { const x = Math.round(num(v)); const año = new Date().getFullYear(); return x >= 1920 && x <= año - 10 ? String(x) : null; }
  if (k === 'peso') { const x = num(v); return x >= 30 && x <= 250 ? Math.round(x * 10) / 10 : null; }
  return null;
}
const MAL = { altura: 'La altura, en centímetros (de 120 a 230).', nacimiento: 'El año de nacimiento, con cuatro cifras.', peso: 'El peso, en kilos (de 30 a 250).' };
function guardarDato(el) {
  const k = el.dataset.k, v = validarDato(k, el.value);
  if (el.value.trim() === '') { el.removeAttribute('aria-invalid'); return; }
  if (v == null) { el.setAttribute('aria-invalid', 'true'); aviso(MAL[k], 'error'); return; }
  el.removeAttribute('aria-invalid');
  if (k === 'peso') {
    cambiar(S => {
      const hoy = hoyISO();
      const m = S.medidas.find(x => x.fecha === hoy);
      if (m) m.peso = v; else S.medidas.push({ fecha: hoy, peso: v });
    }, 'medidas-silencio');
  } else cambiar(S => { S.perfil.datos[k] = v; }, 'perfil-silencio');
}
function empezar() {
  // Lo escrito en los campos que aún no ha llegado (sin «change»).
  for (const el of document.querySelectorAll('#vista [data-cambio="comida.dato"]')) if (el.value.trim()) guardarDato(el);
  const S = estado(), c = contexto(S);
  if (c.d.falta.length) {
    errorPM = `Falta ${listaY(c.d.falta.map(k => FALTA_TXT[k]))}.`;
    pintar();
    const id = { sexo: null, altura: 'n-altura', edad: 'n-nac', peso: 'n-peso' }[c.d.falta[0]];
    const el = (id && $('#' + id)) || $('#n-error');
    if (el) { if (el.tagName === 'INPUT') el.setAttribute('aria-invalid', 'true'); try { el.focus(); } catch { /* nada */ } }
    return;
  }
  errorPM = ''; faltaban = null;
  const yaActiva = nutricionActiva(S);
  cambiar(X => { X.nutricion = X.nutricion || nutricionVacia(); X.nutricion.activo = true; if (estadoMenu(X) !== 'ok') montarEn(X); }, 'nutricion');
  diaSel = null;
  if (!yaActiva) aviso('Tu menú de la semana está listo');
  ir('comida');
}
function marcarChip(el) {
  const on = el.getAttribute('aria-pressed') !== 'true';
  el.setAttribute('aria-pressed', String(on)); el.classList.toggle('on', on);
  return on;
}

acciones({
  'comida.dato': guardarDato,
  'comida.sexo': el => { cambiar(S => { S.perfil.datos.sexo = el.dataset.v; }, 'perfil'); },
  'comida.empezar': empezar,
  'comida.comidas': el => cambiarPrefs(n => { n.comidas = +el.dataset.v; }),
  'comida.dieta': el => cambiarPrefs(n => { n.dieta = el.dataset.v; }),
  'comida.sin': el => cambiarPrefs(n => {
    if (el.dataset.k === 'lactosa') n.sinLactosa = el.checked;
    else n.alergias = el.checked ? [...new Set([...n.alergias, 'gluten'])].sort() : n.alergias.filter(a => a !== 'gluten');
  }),
  'comida.alergia': el => {
    const on = marcarChip(el), k = el.dataset.v;
    cambiarPrefs(n => { n.alergias = on ? [...new Set([...n.alergias, k])].sort() : n.alergias.filter(a => a !== k); });
  },
  'comida.salud': el => {
    const k = el.dataset.k, on = el.checked;
    cambiarPrefs((n, X) => {
      if (k === 'embarazo' || k === 'diabetes') {
        const s = X.perfil.salud = X.perfil.salud || {};
        if (k === 'embarazo') { if (on) s.embarazo = +s.embarazo > 0 ? s.embarazo : 1; else { delete s.embarazo; if (s.vistoBueno) delete s.vistoBueno.embarazo; } }
        else if (on) { s.diabetes = true; s.medicacion = [...new Set([...(s.medicacion || []), 'azucar'])]; }
        else s.medicacion = (s.medicacion || []).filter(x => x !== 'azucar');
      } else if (on) n[k] = true; else delete n[k];
    }, k === 'embarazo' || k === 'diabetes' ? 'perfil' : 'nutricion');
  },
  'comida.dia': el => { diaSel = +el.dataset.v; pintar(); },
  'comida.receta': el => abrirReceta(el.dataset.s),
  'comida.gusto': el => {
    const s = el.dataset.s, v = el.dataset.v, sl = slotDe(estado(), s);
    if (!sl) return;
    const id = sl.x.r;
    let nuevo = null, quitar = false;
    cambiar(X => {
      const g = X.nutricion.gustos;
      if (g[id] === v) delete g[id]; else g[id] = v;
      quitar = g[id] === 'nogusta' || g[id] === 'rechazo';
      if (quitar) nuevo = ponerPlato(X, s, null);
    }, 'nutricion');
    if (quitar) {
      cerrarHoja();
      aviso(nuevo ? `Apuntado. En su lugar: ${nuevo.n}.` : 'Apuntado: no saldrá en tus menús. Esta semana no hay otro parecido para cambiarlo.', nuevo ? '' : 'info');
    } else abrirReceta(s);
  },
  'comida.alternativas': el => hojaAlternativas(el.dataset.s),
  'comida.cambiar': el => {
    let r = null;
    cambiar(X => { r = ponerPlato(X, el.dataset.s, el.dataset.id); }, 'nutricion');
    cerrarHoja();
    aviso(r ? `Cambiado por ${r.n}` : 'Ese plato ya no encaja: elige otro.', r ? '' : 'error');
  },
  'comida.ajustarMenu': () => { if (rehacerMenu()) aviso('Menú ajustado a tus datos de ahora'); },
  'comida.otroMenu': async () => {
    if (!await confirmar('¿Otro menú para esta semana? Se cambian todos los platos (también los que ya hayas cambiado a mano).', { si: 'Cambiar el menú' })) return;
    const n = nut(estado());
    if (rehacerMenu({ semilla: (n.semilla || 0) + 1 })) { diaSel = null; aviso('Menú nuevo listo'); ir('comida'); }
  },
  'comida.desactivar': async () => {
    if (!await confirmar('¿Desactivar Comida? Se guarda lo que has elegido y puedes volver a activarla cuando quieras.', { si: 'Desactivar', peligro: true })) return;
    cambiar(X => { if (X.nutricion) X.nutricion.activo = false; }, 'nutricion');
    aviso('Comida desactivada', 'info');
    ir('comida');
  },
  'comida.quitarGusto': el => cambiar(X => { if (X.nutricion) delete X.nutricion.gustos[el.dataset.id]; }, 'nutricion'),
  'comida.compraDias': el => { compraDesdeHoy = el.dataset.v === 'hoy'; pintar(); },
  'comida.tachar': el => {
    const id = el.dataset.id, on = el.checked;
    cambiar(X => {
      const n = X.nutricion, semana = n.menu.semana;
      const t = tachados(n, semana);
      if (on) t.add(id); else t.delete(id);
      n.compra = { semana, tachados: [...t].sort() };
    }, 'nutricion-silencio');
    const li = el.closest('li'); if (li) li.classList.toggle('tachado', on);
    const S = estado(), c = contexto(S), l = datosCompra(S, c), hechos = tachados(c.n, c.n.menu.semana);
    const total = l.secciones.reduce((s, x) => s + x.items.length, 0), marcados = l.secciones.reduce((s, x) => s + x.items.filter(it => hechos.has(it.id)).length, 0);
    const cuenta = $('#compra-cuenta'); if (cuenta) cuenta.textContent = `${marcados} de ${total} tachados`;
    const quitar = $('#vista [data-act="comida.desmarcar"]'); if (quitar) quitar.hidden = !marcados;
  },
  'comida.desmarcar': () => cambiar(X => { if (X.nutricion) delete X.nutricion.compra; }, 'nutricion'),
  'comida.compartir': async () => {
    const texto = textoLista(estado());
    try {
      if (typeof navigator.share === 'function') { await navigator.share({ title: 'Lista de la compra', text: texto }); return; }
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') { await navigator.clipboard.writeText(texto); aviso('Lista copiada: pégala donde quieras'); return; }
    } catch (e) {
      if (e && e.name === 'AbortError') return; // la persona cerró el menú de compartir
    }
    // Sin compartir ni portapapeles: el texto en una hoja, ya seleccionado, para copiarlo a mano.
    const panel = abrirHoja(`<h2>Copia la lista</h2><p class="hoja-texto-2">Mantén pulsado el texto y elige «Copiar».</p><textarea class="compra-texto" readonly rows="12" aria-label="Lista de la compra">${h(texto)}</textarea>`, { clase: 'hoja-pf' });
    const t = panel.querySelector('textarea'); if (t) { try { t.select(); } catch { /* nada */ } }
  },
});

rutas({ comida: { titulo: 'Comida', vista, montar, probar } });
pestaña({ ruta: 'comida', nombre: 'Comida', icono: ICONOS_COMIDA.comida, orden: 35 });
