// Área NUTRICIÓN · pantallas (partes 2 y 3; docs/nutricion.md, C-NUT-*). Pestaña «Comida», en la versión completa y
// en la libre. En la libre, sin IA ni red: todo sale del motor por reglas. En la completa, el menú de la semana (el
// primero de cada semana, «Otro menú para esta semana» y «Reintentar con IA») lo elige la IA (ia.js, propuesta.js,
// C-NUT-IA) mientras se ve «Preparando tu menú…» con «Hacerlo ya con la app»; si falla, el de reglas con su nota.
// Rehacerlo porque cambian las preferencias o la salud es siempre por reglas, al momento.
//
// - #comida: la primera vez (o desactivada), la puesta en marcha: qué hace, solo los datos que falten del perfil
//   (sexo, altura, año de nacimiento y peso, que se guardan donde siempre: Perfil y Progreso), comidas al día, dieta,
//   sin lactosa o sin gluten, alergias de la UE y las preguntas de seguridad (C-NUT-SEG-2). Embarazo y diabetes con
//   medicación son los de Perfil › Salud (no se duplican); lactancia, riñón y la relación con la comida van en
//   S.nutricion. Activa: el menú del día con la semana de lunes a domingo arriba, el resumen frente al objetivo y
//   cada comida con sus platos (ración, kcal y proteína).
// - Ficha de receta (hoja): ingredientes escalados a la ración del menú, pasos, tiempo, etiquetas, alérgenos,
//   me gusta / no me gusta / no lo quiero y «Cambiar por otro» con las alternativas del motor (C-NUT-CAMBIO).
// - #comida/compra: lista de la compra de la semana por secciones, con lo tachado guardado y para compartir o copiar,
//   y «Otras cosas» que se apuntan a mano (apuntes.js, C-NUT-COMPRA-4).
// - #comida/ajustes: comidas, dieta, alergias, alimentos que no quieres (C-NUT-VAR-5), salud, gustos valorados, otro
//   menú y desactivar.
// - El menú se monta solo al entrar la primera vez de cada semana y se conserva; si ya no encaja con las alergias,
//   la dieta o la salud (guarda en `motivos` los de seguridad con que se montó y el motor, en `seg`, los cuidados
//   de embarazo e hipertensión), se rehace (un plato con un
//   alérgeno marcado nunca se enseña, C-NUT-ALER-2). Si solo cambian el peso o los objetivos, «Ajustar las raciones»
//   cambia las raciones y no los platos.
// - Los nombres no engañan: si un ingrediente se cambió, el plato lo dice y el complemento tiene su propio nombre.
// - Con `ocultarCifras` (C-NUT-SEG-4) no sale ninguna cifra de energía, proteína ni peso: ni del día, ni de los
//   platos, ni de los ingredientes, ni de la compra.
// Todo lo que viene del estado o del recetario se escapa con h(). Hoy pinta lineaHoy() (una línea discreta).

import { rutas, acciones, pestaña, pintar, ir, rutaActual } from '../../nucleo/router.js';
import { estado, cambiar, hoyISO } from '../../nucleo/estado.js';
import { esLibre } from '../../modo.js';
import { h, ICONOS, abrirHoja, cerrarHoja, aviso, confirmar, $, num, es, esqueleto, hayHojaAbierta } from '../../nucleo/ui.js';
import { semanaISO, diaSemana } from '../../nucleo/modelo.js';
import { DIAS, DIAS_CORTOS, GUSTOS } from '../../datos/constantes.js';
import { ALERGENOS } from '../../datos/constantes.js';
import { ALIMENTOS } from '../../datos/alimentos.js';
import { chip, segmento, devolverFoco } from '../perfil/controles.js';
import { ponerGrupo } from '../perfil/grupo.js';
import { nutricionVacia } from './forma.js';
import { apuntesDe, apuntar, tacharApunte, quitarApunte, restaurarApunte, desmarcarApuntes, limpiarApunte, LARGO_APUNTE, MAX_APUNTES } from './apuntes.js';
import { mascaraTupper, enTupper, normalizarTupper, tocaTupper } from './tupper.js';
import { datosNutricion, objetivosDiarios, cuidadosDe, NOMBRE_COMIDA, AVISO_GENERAL } from './energia.js';
import { menuDesdeEstado, recetasDe, preferencias, resumenDia, alternativas, listaCompra, lunesDe, ajustarRaciones, plural, fueraDeCercania, cenaNoApta } from './motor.js';
import { receta, plato, extra, etiquetas, DIETAS } from './recetario.js';
import { RECETAS, COMPLEMENTOS } from '../../datos/recetas.js';
import { menuSemana, iaMenuPosible, huellaMenu, revalidar } from './ia.js';
import { firmaDia } from './propuesta.js';
import { cumpleComun, platosPrincipales, esComun } from './comun.js';
import { comunDeseado, desajusteJuntos, menuComunPara, proponer, otraVuelta, lineaJuntos, menuJuntosPosible, menuJuntosApagado, apagarMenuJuntos, escucharMenuJuntos, varianteDePareja, racionesDeLaPareja } from './juntos.js';
import { enLinea, esTopeIA, hayCodigo } from '../../nucleo/api.js';

const svg = d => `<svg class="icono" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${d}</svg>`;
export const ICONOS_COMIDA = {
  comida: svg('<path d="M7 3v18M4.5 3v5a2.5 2.5 0 0 0 5 0V3M17 21V3c-2 1-3.5 3.5-3.5 7v3H17"/>'),
  compra: svg('<path d="M4 5h2l2 10h10l2-7H7.2"/><circle cx="9.5" cy="19" r="1.3"/><circle cx="16.5" cy="19" r="1.3"/>'),
  ajustes: svg('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'),
  compartir: svg('<path d="M12 15V4M8 8l4-4 4 4M5 13v6h14v-6"/>'),
  pareja: svg('<circle cx="8.5" cy="8.5" r="3"/><circle cx="16" cy="9.5" r="2.5"/><path d="M3 19c.8-3.3 3-4.8 5.5-4.8s4.7 1.5 5.5 4.8M14.5 14.4c2.6-.4 5.3.9 6.2 4.6"/>'),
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

// ── Nombres honestos ──
// Si un ingrediente se cambió (alergia, dieta, embarazo o «no lo quiero»), el nombre lo dice: un complemento tiene
// un nombre por sustituto («Café con bebida de soja»); un plato lleva el cambio al lado («con jamón cocido en vez de
// jamón serrano»). Nunca se nombra algo que el plato ya no lleva.
export const NOMBRE_SUSTITUTO = {
  'cafe-con-leche': { 'leche-sin-lactosa': 'Café con leche sin lactosa', 'bebida-soja': 'Café con bebida de soja', 'bebida-avena': 'Café con bebida de avena' },
  leche: { 'leche-sin-lactosa': 'Un vaso de leche sin lactosa', 'bebida-soja': 'Un vaso de bebida de soja', 'bebida-avena': 'Un vaso de bebida de avena' },
  yogur: { 'yogur-sin-lactosa': 'Un yogur sin lactosa', 'yogur-soja': 'Un yogur de soja' },
  'yogur-soja': { 'yogur-natural': 'Un yogur natural', 'yogur-sin-lactosa': 'Un yogur sin lactosa' },
  pan: { 'pan-sin-gluten': 'Pan sin gluten' },
  'tostada-aceite': { 'pan-sin-gluten': 'Tostada de pan sin gluten con aceite' },
  'pan-aceite': { 'pan-sin-gluten': 'Pan sin gluten con aceite' },
  'guarnicion-pasta': { 'pasta-sin-gluten': 'Guarnición de pasta sin gluten' },
  'frutos-secos': { nueces: 'Un puñado de nueces', 'pipas-calabaza': 'Un puñado de pipas de calabaza' },
};
const nombreAlimento = id => minus(ALIMENTOS[id] ? ALIMENTOS[id].n : id);
// «con bebida de soja en vez de leche semidesnatada y sin apio» ('' si no hay cambios).
export const textoCambios = cambios => listaY((cambios || []).map(x => (x.a ? `con ${nombreAlimento(x.a)} en vez de ${nombreAlimento(x.de)}` : `sin ${nombreAlimento(x.de)}`)));
const mayus = t => t.charAt(0).toUpperCase() + t.slice(1);
// Nombre de un plato en una línea: «Tostada de tomate y jamón serrano (con jamón cocido en vez de jamón serrano)».
export const nombrePlato = pl => (pl.cambios.length ? `${pl.receta.n} (${textoCambios(pl.cambios)})` : pl.receta.n);
// Nombre de un complemento: el suyo por sustituto o, si no lo hay, con el cambio al lado.
export function nombreComplemento(e) {
  const c = e.complemento;
  if (!e.cambios.length) return c.n;
  const propio = e.cambios.length === 1 && e.cambios[0].a && (NOMBRE_SUSTITUTO[c.id] || {})[e.cambios[0].a];
  return propio || `${c.n} (${textoCambios(e.cambios)})`;
}

// ── Lo que se lee del estado ──
const nut = S => S.nutricion || nutricionVacia();
export const nutricionActiva = S => !!(S && S.nutricion && S.nutricion.activo);
function contexto(S) {
  const d = datosNutricion(S);
  const obj = objetivosDiarios(d);
  const n = nut(S);
  return { d, obj, n, p: preferencias(S), cifras: !(obj.ok && obj.ocultarCifras) && n.tca !== true };
}
const semanaActual = () => semanaISO();
const indiceHoy = () => diaSemana() - 1; // 0 = lunes
// Fecha (día del mes) de cada día de la semana del menú.
const fechaDe = (semana, i) => new Date(lunesDe(semana).getTime() + i * 864e5);
function rangoSemana(semana, desde = 0) {
  const a = fechaDe(semana, desde), b = fechaDe(semana, 6);
  if (desde === 6) return `del ${b.getUTCDate()} de ${b.toLocaleDateString('es-ES', { month: 'long', timeZone: 'UTC' })}`;
  const mes = d => d.toLocaleDateString('es-ES', { month: 'long', timeZone: 'UTC' });
  return a.getUTCMonth() === b.getUTCMonth() ? `del ${a.getUTCDate()} al ${b.getUTCDate()} de ${mes(b)}` : `del ${a.getUTCDate()} de ${mes(a)} al ${b.getUTCDate()} de ${mes(b)}`;
}

// Motivos de seguridad del objetivo de ahora (C-NUT-SEG-2): el menú guarda con cuáles se montó.
const segDe = obj => (obj && obj.ok && obj.seguridad ? obj.seguridad.motivos : []);
const lista = l => [...(Array.isArray(l) ? l : [])].sort().join();
// La salud cambió desde que se montó el menú (diabetes marcada en Perfil, lactancia con Comida desactivada, el
// embarazo o la tensión alta, que cambian los alimentos…).
const saludCambiada = (m, obj, S) => !!m && (lista(m.motivos) !== lista(segDe(obj)) || lista(m.seg) !== lista(cuidadosDe(S)));
// Con seguridad (C-NUT-MENU-5) la energía es un suelo y, con el riñón, la proteína un techo: si el objetivo de ahora
// sube el suelo (más semanas de embarazo, un IMC bajo que gana peso) o baja el techo, el menú viejo ya no vale tal
// cual. Se mira el objetivo con que se montó (no los días), así que tras ajustar o rehacer no se repite.
function fueraDeLimites(m, obj) {
  if (!m || !m.objetivo || !obj || !obj.ok) return false;
  const t = obj.tolerancia || {};
  const suelo = (t.energia === 'suelo' || !!obj.seguridad) && m.objetivo.kcal < obj.kcal * 0.995;
  const techo = t.proteina === 'techo' && m.objetivo.proteina > obj.proteina * 1.005;
  return suelo || techo;
}
// ¿El menú guardado vale para hoy? 'nuevo' (no hay o es de otra semana), 'rehacer' (ya no encaja con las comidas,
// las alergias, la dieta o la salud, o hay un cambio de preferencias a punto de rehacerlo), 'ajustar' (los platos
// valen, pero las raciones quedan por debajo del suelo de seguridad o por encima del techo) u 'ok'.
// Los platos marcados «No me gusta» o «No lo quiero» no rehacen la semana: comida.gusto los cambia al momento en
// todos sus huecos y, si no hay otro parecido, se quedan a propósito (se avisa); los menús nuevos ya no los eligen
// (candidatas) y una respuesta de la IA que llegue tarde se vuelve a validar con ellos (huellaMenu). No son un
// límite de seguridad como las alergias, que sí rehacen (plato() devuelve null).
function estadoMenu(S, c = contexto(S), { rapido = false } = {}) {
  const m = c.n.menu;
  if (!m || m.semana !== semanaActual()) return 'nuevo';
  if (rehacerPendiente || m.comidas.length !== c.n.comidas || saludCambiada(m, c.obj, S)) return 'rehacer';
  // El menú para los dos (C-NUT-JUNTOS): la comida y la cena comunes han cambiado, o ya no hay (o ahora sí hay) menú
  // común. Se rehace con las reglas, al momento. En la línea de Hoy (`rapido`, en el arranque) solo si ya está
  // calculado: si no, se calcula enseguida y el menú se rehace entonces (C-NUT-JUNTOS-7).
  if (desajusteJuntos(S, m, { rapido })) return 'rehacer';
  if (m.dias.some(d => Object.values(d).some(cm => cm.platos.some(x => !plato(x, c.p)) || cm.extras.some(x => !extra(x, c.p))))) return 'rehacer';
  // Un menú de antes de la cocina de casa (C-NUT-REC-4 y 5): con platos «de moda» o del mundo entre semana.
  if (fueraDeCercania(m, c.p)) return 'rehacer';
  if (tupperCambiado(m, c.n)) return 'rehacer';
  if (fueraDeLimites(m, c.obj)) return 'ajustar';
  return 'ok';
}
// C-NUT-TUPPER-3: las noches de tupper con que se montó el menú ya no son las de ahora (un menú de antes de esta opción
// o uno montado con otros ajustes). El menú guarda solo las propias, también con el menú para los dos (las de la pareja
// cambian el menú común y desajusteJuntos lo rehace). No se compara con lo que se pudo cumplir: si no hay ninguna cena
// apta, el menú rehecho seguiría igual (sin bucle; lo dice el aviso de variedad).
function tupperCambiado(m, n) {
  return (m.tupper || 0) !== mascaraTupper(n, m.semana);
}
// Ajusta las raciones del menú al objetivo de ahora (mismos platos). Devuelve true si todos los días cuadran; si no,
// no cambia nada (quien llama decide si rehacer la semana).
function ajustarEn(X) {
  const obj = objetivosDiarios(datosNutricion(X));
  const n = X.nutricion;
  if (!obj.ok || !n || !n.menu) return false;
  const r = ajustarRaciones(n.menu, X, obj);
  if (r.fuera) return false;
  n.menu = { ...r.menu, motivos: [...segDe(obj)] };
  return true;
}
// El objetivo del menú ya no es el de ahora (cambió el peso, los objetivos, los días o la salud).
function objetivoCambiado(m, obj) {
  if (!m || !obj.ok) return false;
  return Math.abs(m.objetivo.kcal - obj.kcal) > obj.kcal * 0.03 || Math.abs(m.objetivo.proteina - obj.proteina) > Math.max(5, obj.proteina * 0.05);
}

// Al pasar de semana: lo de la anterior va a `recientes` (C-NUT-VAR-3) y la semilla vuelve a 0 (también antes de
// pedir el menú a la IA).
function rodarSemana(n, semana, semilla) {
  if (n.menu && n.menu.semana !== semana) {
    if (n.menu.semana < semana) n.recientes = recetasDe(n.menu);
    n.semilla = 0;
  }
  if (Number.isInteger(semilla)) n.semilla = semilla;
}
// Monta el menú de esta semana dentro de un cambiar(). Devuelve true si lo ha montado.
function montarEn(X, { semilla } = {}) {
  const n = X.nutricion;
  const semana = semanaActual();
  rodarSemana(n, semana, semilla);
  // Con el menú para los dos, la comida y la cena comunes pasadas por el validador de esta persona (C-NUT-JUNTOS-5).
  const j = menuComunPara(X, { semana, semilla: n.semilla });
  if (j) { n.menu = { ...j.menu, motivos: [...segDe(j.objetivo)] }; return true; }
  // montarSemana no hereda los cuidados (`seg`) del menú viejo: salen del estado de ahora.
  const r = menuDesdeEstado(X, { semana, semilla: n.semilla });
  if (!r.ok) return false;
  n.menu = { ...r.menu, motivos: [...segDe(r.objetivo)] };
  return true;
}
function rehacerMenu({ semilla, motivo = 'nutricion' } = {}) {
  let ok = false;
  cambiar(X => { if (X.nutricion && X.nutricion.activo) ok = montarEn(X, { semilla }); }, motivo);
  return ok;
}
// Cambia las preferencias y, si la nutrición está activa, rehace el menú con ellas justo después (sin bloquear el
// clic: rehacerlo lleva decenas de milisegundos). Mientras tanto estadoMenu() dice 'rehacer', así que el menú viejo no
// se enseña: un plato con un alérgeno recién marcado no llega a pintarse nunca (C-NUT-ALER-2).
let rehacerPendiente = false, tRehacer = null;
function programarRehacer() {
  rehacerPendiente = true;
  clearTimeout(tRehacer);
  tRehacer = setTimeout(() => {
    tRehacer = null; rehacerPendiente = false;
    if (!nutricionActiva(estado())) return;
    // En Ajustes no se ve el menú: se guarda sin repintar (no se pierde lo que se esté escribiendo).
    const enAjustes = rutaActual().ruta === 'comida' && (rutaActual().params || [])[0] === 'ajustes';
    rehacerMenu({ motivo: enAjustes ? 'nutricion-silencio' : 'nutricion' });
  }, 20);
}
// Los ajustes de tupper: si no cambian las noches de esta semana (p. ej. de «todas las semanas» a «alternas» en una
// semana que toca), el menú se queda; si cambian, se rehace como con cualquier preferencia.
function cambiarTupper(fn) {
  const n = nut(estado()), semana = semanaActual();
  const t = normalizarTupper(n.tupper);
  fn(t);
  const nuevo = normalizarTupper(t);
  if (mascaraTupper({ tupper: nuevo }, semana) === mascaraTupper(n, semana)) cambiar(X => { X.nutricion = X.nutricion || nutricionVacia(); X.nutricion.tupper = nuevo; }, 'nutricion');
  else cambiarPrefs(nn => { nn.tupper = nuevo; });
}
function cambiarPrefs(fn, motivo = 'nutricion') {
  descartarEspera(); // lo que pidió la IA ya no es para estas preferencias: el menú se rehace con las reglas
  cambiar(X => {
    X.nutricion = X.nutricion || nutricionVacia();
    fn(X.nutricion, X);
    if (X.nutricion.activo) rehacerPendiente = true;
  }, motivo);
  if (rehacerPendiente) programarRehacer();
}

// ── El menú con la IA (solo en la completa; C-NUT-IA) ──
// Una petición a la vez. Mientras, la pantalla dice «Preparando tu menú…» con lo que lleva y «Hacerlo ya con la app»
// (cancela: el menú sale de las reglas al momento). Si cambian las preferencias o se desactiva Comida, la respuesta
// se descarta (descartarEspera) y el menú lo hacen las reglas con lo de ahora.
let espera = null; // { ctrl, descartar, dias, de }
function descartarEspera() { if (espera) { espera.descartar = true; espera.ctrl.abort(); espera = null; } }
const enComida = () => rutaActual().ruta === 'comida';
function textoEspera() {
  if (!espera) return '';
  return espera.dias > 0 ? `La IA está eligiendo los platos: lleva ${Math.min(espera.dias, 7)} de 7 días.` : 'La IA está eligiendo los platos de cada día.';
}
// La semilla nueva («Otro menú») solo se guarda cuando llega el menú: si la app se cierra o se recarga a medias, no
// queda una semilla adelantada con el menú viejo (la petición se pierde sin dejar rastro y se puede volver a pedir).
// Al recargar o cerrar la app, el navegador corta la petición: ese «fallo» no es de la IA y no se guarda nada (ni el
// menú de reglas ni la semilla nueva); al volver sigue el menú de antes y se puede pedir otra vez.
// (Si la salida no sigue adelante, la marca se quita sola al segundo: no se queda ignorando las respuestas.)
let saliendo = false, tSaliendo = null;
const marcarSalida = () => { saliendo = true; clearTimeout(tSaliendo); tSaliendo = setTimeout(() => { saliendo = false; }, 1000); };
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', marcarSalida);
  window.addEventListener('pagehide', marcarSalida);
  window.addEventListener('pageshow', e => { saliendo = false; if (e.persisted && !espera && enComida()) pintar(); }); // vuelta desde la caché
}
async function prepararConIA({ semilla, listo = '' } = {}) {
  if (espera) return;
  const semana = semanaActual();
  // Menú para los dos (C-NUT-JUNTOS-4): si la IA del otro móvil ya eligió la comida y la cena para lo mismo, se
  // adopta sin volver a preguntar (cada uno lo pasa por su validador y pone sus raciones).
  const dj = comunDeseado(estado(), semana);
  if (dj && dj.estado === 'ok' && dj.comun.fuente === 'ia') {
    if (rehacerMenu({ semilla }) && listo) aviso(listo);
    return;
  }
  // Si no, la IA elige la comida y la cena solo entre los platos que valen a los dos.
  const comun = dj && ['ok', 'rechazado', 'nocuadra'].includes(dj.estado) ? { comunes: dj.comunes, s: dj.s, base: dj.base, tupper: dj.tupper || 0 } : null;
  const ctrl = new AbortController();
  const yo = espera = { ctrl, descartar: false, dias: 0 };
  cambiar(X => { if (X.nutricion) rodarSemana(X.nutricion, semana); }, 'nutricion'); // y pinta la espera
  const sem = Number.isInteger(semilla) ? semilla : (nut(estado()).semilla || 0);
  const alProgreso = ev => {
    if (espera !== yo) return;
    yo.dias = Math.max(0, Math.round(+ev.dias || 0));
    const el = $('#n-espera-fase'); if (el) el.textContent = textoEspera();
  };
  let r = null;
  try { r = await menuSemana(estado(), { semana, semilla: sem, signal: ctrl.signal, alProgreso, comunes: comun && comun.comunes, ad: comun && comun.s, tupperComun: comun ? comun.tupper : 0 }); } catch (e) { r = null; }
  if (espera === yo) espera = null;
  if (saliendo) return;
  if (yo.descartar || !nutricionActiva(estado()) || semanaActual() !== semana) { if (enComida()) pintar(); return; }
  // Si mientras tanto cambió lo que decide el menú por otro camino (Perfil › Salud, una copia importada, otra
  // pestaña), lo que llegó se vuelve a validar con los datos de ahora; nunca se guarda tal cual.
  if (r && r.ok && r.huella !== huellaMenu(estado(), semana)) r = revalidar(estado(), { semana, semilla: sem, comunes: comun && comun.comunes, ad: comun && comun.s, tupperComun: comun ? comun.tupper : 0 }, r);
  if (!r || !r.ok) { rehacerMenu({ semilla: sem }); return; }
  // Menú para los dos: la comida y la cena que ha elegido la IA (ya validadas aquí) se publican para la pareja, y el
  // menú de esta persona sale de los platos comunes que tocan ahora (los suyos, o los de la pareja si llegaron antes).
  if (comun) {
    const pl = platosPrincipales(r.menu);
    if (r.menu.fuente === 'ia' && cumpleComun(pl, comun.comunes, comun.s, comun.tupper)) proponer(comun.base, pl, semana);
    let hecho = false;
    cambiar(X => {
      X.nutricion.semilla = sem;
      const j = menuComunPara(X, { semana, semilla: sem, propuesta: r.propuesta });
      if (!j) return;
      X.nutricion.menu = { ...j.menu, ...(r.menu.iaFallo ? { iaFallo: r.menu.iaFallo } : {}), motivos: [...segDe(j.objetivo)] };
      hecho = true;
    }, 'nutricion');
    if (hecho) { if (listo) aviso(listo); return; }
    // No hay menú común que valga: el suyo, con lo que propuso la IA pero sin limitarse a los platos de los dos.
    r = revalidar(estado(), { semana, semilla: sem }, r);
    if (!r || !r.ok) { rehacerMenu({ semilla: sem }); return; }
  }
  cambiar(X => { X.nutricion.semilla = sem; X.nutricion.menu = { ...r.menu, motivos: [...segDe(r.objetivo)] }; }, 'nutricion');
  if (listo) aviso(listo);
}
function vistaEspera() {
  return `<h1 class="titulo-pantalla">Comida</h1>
    <section class="tarjeta comida-espera" aria-labelledby="n-espera-t"><h2 id="n-espera-t">Preparando tu menú…</h2>
      <p class="ayuda" id="n-espera-fase" role="status">${h(textoEspera())}</p>
      <p class="ayuda">Después la app pone las raciones y lo comprueba todo con tus alergias y preferencias.</p>
      <button type="button" class="boton boton--secundario boton--ancho" data-act="comida.sinIA">Hacerlo ya con la app</button></section>
    ${esqueleto(3)}`;
}
// Quién ha hecho el menú (discreto, como en el entrenador) y, si la IA no pudo, por qué y «Reintentar con IA».
const enlaceCodigo = motivo => (/código de acceso/.test(motivo) ? '<button type="button" class="boton boton--secundario" data-act="perfil.irAjustes">Cambiar el código en Perfil › Ajustes</button>' : '');
const firmaSemana = m => m.dias.map(firmaDia).join(';');
function notaFuente(m, cifras = true) {
  if (esLibre()) return '';
  const f = m.iaFallo;
  if (f) {
    const acciones = [enLinea() && !esTopeIA(f.motivo) && hayCodigo() ? `<button type="button" class="boton boton--secundario" data-act="comida.reintentarIA">${ICONOS.ia}Reintentar con IA</button>` : '', enlaceCodigo(f.motivo)].join('');
    return `<div class="aviso aviso-linea aviso--aviso nota-fallo" role="note">${ICONOS.alerta}<div class="aviso-texto">
      <p><b>Menú hecho por la app</b> porque ${h(f.motivo)}.</p>
      ${enLinea() ? '' : '<p>Cuando tengas conexión podrás pedírselo a la IA.</p>'}
      ${acciones ? `<div class="aviso-acciones">${acciones}</div>` : ''}</div></div>`;
  }
  if (m.fuente !== 'ia' || !m.ia) return '';
  const aj = m.ia.ajustados || 0;
  // Con TCA (C-NUT-IA-5), ningún texto de la IA: aunque el menú se hiciera antes de marcarlo.
  const resumen = cifras && m.ia.resumen && firmaSemana(m) === m.ia.firmas.join(';') ? ' ' + m.ia.resumen : '';
  return `<p class="porque comida-ia">${ICONOS.ia}<span>${h(`Menú elegido por la IA${aj ? `; la app ha cambiado ${aj === 1 ? 'un plato que no encajaba' : `${aj} platos que no encajaban`}` : ''}.${resumen}`)}</span></p>`;
}
// La nota de la IA para el día, solo si el día sigue con los platos para los que se escribió.
function notaDia(m, d, cifras = true) {
  if (!cifras || esLibre() || m.fuente !== 'ia' || !m.ia || !m.ia.dias || !m.ia.dias[d]) return '';
  if (firmaDia(m.dias[d]) !== m.ia.firmas[d]) return '';
  return `<p class="porque comida-ia-dia">${ICONOS.ia}<span>${h(m.ia.dias[d])}</span></p>`;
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
  // Embarazo, lactancia y posparto solo cuentan en una mujer (energia.js): con otro sexo o sin decirlo no se preguntan
  // (si quedara alguno marcado, se enseña para poder quitarlo).
  const s = S.perfil.salud || {}, mujer = (S.perfil.datos || {}).sexo === 'm';
  const diabetesMed = s.diabetes === true && (s.medicacion || []).includes('azucar');
  const posparto = mujer && +s.posparto > 0 && +s.posparto <= 52;
  return `<section class="tarjeta comida-sec" aria-labelledby="n-salud-t"><h2 id="n-salud-t">Tu salud</h2>
    <p class="ayuda">Opcional. Si alguna es tu caso, la app no te propone comer menos ni más de lo que gastas: un menú de mantenimiento orientativo, y te recomienda consultarlo.</p>
    ${mujer || +s.embarazo > 0 ? casilla('comida.salud', 'embarazo', +s.embarazo > 0, 'Estoy embarazada') : ''}
    ${+s.embarazo > 0 ? `<div class="comida-sub"><div class="campo"><label for="n-semanas">Semanas de embarazo</label><input id="n-semanas" type="text" inputmode="numeric" autocomplete="off" data-cambio="comida.semanas" value="${+s.embarazo}" aria-describedby="n-semanas-ayuda"></div>
      <p class="ayuda" id="n-semanas-ayuda">Ponlas al día: el entrenador adapta tus sesiones según la semana. Es el mismo dato que en Perfil › Salud.</p></div>` : ''}
    ${posparto ? `<p class="grupo-et bloque-mini" id="n-lact-et">¿Das el pecho?</p>${segmento('¿Das el pecho?', 'comida.lactancia', [['si', 'Sí'], ['no', 'No']], n.lactancia === true ? 'si' : n.lactancia === false ? 'no' : '', { ancho: true })}
      ${n.lactancia == null ? '<p class="ayuda">Tras el parto, mientras no me digas que no, el menú cuenta con la lactancia.</p>' : ''}`
      : mujer || n.lactancia ? casilla('comida.salud', 'lactancia', n.lactancia === true, 'Estoy dando el pecho') : ''}
    ${casilla('comida.salud', 'diabetes', diabetesMed, 'Tengo diabetes y tomo medicación para el azúcar')}
    ${s.diabetes === true && !diabetesMed ? `<div class="comida-sub"><p class="ayuda">La diabetes sigue marcada en Perfil › Salud, donde adapta tus sesiones. Si ya no es tu caso, quítala allí.</p>
      <button type="button" class="boton boton--texto" data-act="comida.irSalud">Abrir Perfil › Salud</button></div>` : ''}
    ${casilla('comida.salud', 'renal', n.renal === true, 'Tengo una enfermedad del riñón')}
    <div class="comida-tca">${casilla('comida.salud', 'tca', n.tca === true, 'Tengo o he tenido una relación difícil con la comida, como un trastorno de la conducta alimentaria', 'aria-describedby="n-tca-ayuda"')}
    <p class="ayuda" id="n-tca-ayuda">Si lo marcas, la app no te enseña calorías, gramos ni pesos: solo el menú, con raciones normales. Queda en este móvil.</p></div>
    <p class="ayuda">Embarazo y diabetes son los mismos datos que en Perfil › Salud.</p></section>`;
}
// Cenas fuera de casa con tupper (C-NUT-TUPPER-1): qué noches puede ser y cada cuánto; con semanas alternas, si esta
// semana toca (la app sigue la alternancia sola).
function bloqueTupper(n) {
  const t = normalizarTupper(n.tupper), semana = semanaActual();
  const toca = tocaTupper(t, semana);
  return `<section class="tarjeta comida-sec" aria-labelledby="n-tupper-t"><h2 id="n-tupper-t">Cenas fuera de casa</h2>
    ${casilla('comida.tupper', 'activo', t.activo, 'Ceno fuera con tupper', 'aria-describedby="n-tupper-ayuda"')}
    <p class="ayuda" id="n-tupper-ayuda">Esas noches la cena es un plato que se lleva bien y se recalienta en el microondas.</p>
    ${t.activo ? `<p class="grupo-et bloque-mini" id="n-tupper-dias">Qué noches</p>
      <div class="chips" role="group" aria-labelledby="n-tupper-dias">${[0, 1, 2, 3, 4, 5, 6].map(d => chip('comida.tupperDia', d, t.dias.includes(d), DIAS[d + 1])).join('')}</div>
      <p class="grupo-et bloque-mini" id="n-tupper-frec">Cada cuánto</p>
      ${segmento('Cada cuánto', 'comida.tupperFrec', [['semanal', 'Todas las semanas'], ['alterna', 'Semanas alternas']], t.frecuencia, { ancho: true })}
      ${t.frecuencia === 'alterna' ? `<p class="grupo-et bloque-mini" id="n-tupper-toca">¿Esta semana toca?</p>
      ${segmento('¿Esta semana toca?', 'comida.tupperToca', [['si', 'Sí'], ['no', 'No']], toca ? 'si' : 'no', { ancho: true })}
      <p class="ayuda">La semana que viene, al revés: la app sigue la alternancia sola.</p>` : ''}` : ''}</section>`;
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
// Día elegido en la tira (0 = lunes). Sigue a «hoy» (también si la app queda abierta al pasar la medianoche) salvo que
// se haya elegido otro día de la semana actual.
let diaSel = null;
let diaSemanaSel = '';
function diaElegido(semana) {
  return diaSel != null && diaSemanaSel === semana && semana === semanaActual() ? diaSel : indiceHoy();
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
// Con ocultarCifras (C-NUT-SEG-4) la nota de seguridad es genérica: sin el motivo del IMC ni ninguna cifra.
const SEGURIDAD_SIN_CIFRAS = 'Por lo que has contado sobre tu salud y tu relación con la comida, la app te propone un menú orientativo, con raciones normales. Si quieres cambiar tu alimentación, coméntalo con un dietista-nutricionista o con tu médico.';
function resumenHtml(S, c, m, d) {
  const avisos = [];
  if (c.obj.seguridad) avisos.push(`<div class="aviso aviso-linea aviso--info" role="note">${ICONOS.info}<div class="aviso-texto"><p>${h(c.cifras ? c.obj.seguridad.texto : SEGURIDAD_SIN_CIFRAS)}</p></div></div>`);
  if (objetivoCambiado(m, c.obj)) {
    avisos.push(`<div class="aviso aviso-linea aviso--aviso comida-cambio" role="note">${ICONOS.alerta}<div class="aviso-texto"><b>Tus datos han cambiado</b><p>${c.cifras ? 'Tu peso, tus objetivos o tus días de entreno ya no son los del menú' : 'Tus datos ya no son los del menú'}. Ajusta las raciones a tus datos de ahora: los platos son los mismos.</p>
      <div class="aviso-acciones"><button type="button" class="boton boton--secundario" data-act="comida.ajustarMenu">Ajustar las raciones</button></div></div></div>`);
  }
  // Avisos del motor: la nota de seguridad del objetivo ya va arriba (la de ahora, no la de cuando se montó; todas
  // empiezan por «Por …»); la de la tensión alta sí se enseña. Con ocultarCifras (C-NUT-SEG-4) los demás se resumen
  // en uno sin cifras.
  const delMenu = (m.avisos || []).filter(a => a && typeof a.texto === 'string');
  const deSeg = delMenu.filter(a => a.tipo === 'seguridad' && !/^Por /.test(a.texto)).map(a => a.texto);
  const otros = delMenu.filter(a => a.tipo !== 'seguridad').map(a => a.texto);
  const delMotor = [...deSeg, ...(c.cifras ? otros : otros.length ? ['Con tus preferencias, el menú de algunos días no cuadra del todo: tómalo como orientación y, si puedes, coméntalo con un dietista-nutricionista.'] : [])];
  for (const t of delMotor) avisos.push(`<div class="aviso aviso-linea aviso--aviso" role="note">${ICONOS.alerta}<div class="aviso-texto"><p>${h(t)}</p></div></div>`);
  if (!c.cifras) return avisos.join('');
  const r = resumenDia(m.dias[d], c.p), o = m.objetivo;
  const extra = c.obj.ok ? c.obj.avisos.filter(t => t !== AVISO_GENERAL) : [];
  return `<section class="tarjeta comida-resumen" aria-labelledby="n-resumen-t"><h2 id="n-resumen-t" class="solo-lector">El día frente a tu objetivo</h2>
    ${barra('Energía', r.kcal, o.kcal, 'kcal')}${barra('Proteína', r.p, o.proteina, 'g')}
    <details class="comida-mas"><summary>Hidratos, grasa, fibra, fruta y verdura</summary>
      <p class="meta">Hidratos ${gramos(r.h)}, grasa ${gramos(r.g)} y fibra ${gramos(r.f)}. Fruta y verdura: unos ${gramos(redondeo10(r.fv))}.</p></details>
    ${extra.map(t => `<p class="meta">${h(t)}</p>`).join('')}</section>${avisos.join('')}`;
}

// En la tarjeta, el complemento con su nombre corto (el de la receta, si lleva un cambio de ingrediente); con dos
// unidades, «dos …».
const CORTO = {
  'fruta-postre': 'fruta', platano: 'un plátano', pan: 'pan', 'tostada-aceite': 'tostada con aceite', 'frutos-secos': 'frutos secos',
  'medio-aguacate': 'medio aguacate', 'aceite-extra': 'un chorrito de aceite', 'guarnicion-arroz': 'arroz de guarnición',
  'guarnicion-patata': 'patata cocida', 'guarnicion-pasta': 'pasta de guarnición', yogur: 'un yogur', skyr: 'un skyr',
  'queso-batido': 'queso batido', leche: 'un vaso de leche', 'huevo-duro': 'un huevo duro', 'tortilla-claras': 'tortilla de claras',
  'pavo-lonchas': 'pavo en lonchas', 'yogur-soja': 'un yogur de soja', edamame: 'edamame', 'tofu-plancha': 'tofu a la plancha',
  'pan-aceite': 'pan con aceite', 'manzana-pera': 'una manzana o una pera', mermelada: 'mermelada',
};
const DOS = { pan: 'dos trozos de pan', 'tostada-aceite': 'dos tostadas con aceite', 'pan-aceite': 'dos trozos de pan con aceite', 'yogur-soja': 'dos yogures de soja', mermelada: 'dos cucharadas de mermelada' };
export function nombreCorto(x, e) {
  if (e.cambios.length || !CORTO[x.c]) return minus(nombreComplemento(e)) + (x.k > 1 ? ` (×${+x.k})` : '');
  return x.k > 1 ? DOS[x.c] || `${CORTO[x.c]} (×${+x.k})` : CORTO[x.c];
}
function extrasTexto(cm, p) {
  const l = cm.extras.map(x => { const e = extra(x, p); return e ? nombreCorto(x, e) : ''; }).filter(Boolean);
  return l.length ? `<p class="comida-extra">Además: ${h(listaY(l))}.</p>` : '';
}
function comidaHtml(cm, c, d, ctx, m = null) {
  const lista = [];
  const platos = cm.platos.map((x, i) => {
    const pl = plato(x, ctx.p);
    if (!pl) return '';
    lista.push(...pl.i);
    // Una línea corta: los gramos del plato y su energía (la proteína y el detalle, en la ficha).
    const datos = ctx.cifras ? `≈ ${gramos(redondeo10(sumaGramos(pl.i)))} · ${kcal(pl.macros.kcal)}` : `${+pl.receta.t} min`;
    const adaptada = pl.cambios.length ? `<span class="comida-adaptada">${h(mayus(textoCambios(pl.cambios)))}</span>` : '';
    return `<li><button type="button" class="fila" data-act="comida.receta" data-s="${d}.${h(c)}.${i}"><span class="crece"><b>${h(pl.receta.n)}</b>${adaptada}<span>${h(datos)}</span></span>${ICONOS.sig}</button></li>`;
  }).join('');
  for (const x of cm.extras) { const e = extra(x, ctx.p); if (e) lista.push(...e.i); }
  const tot = resumenDia({ c: cm }, ctx.p);
  // Marca de los platos comunes del menú para los dos (C-NUT-JUNTOS-6): si se cambia uno a mano, ya no es común.
  const comun = esComun(m, d, c) ? '<span class="comida-comun">Para los dos</span>' : '';
  // C-NUT-TUPPER-3: la cena de una noche fuera de casa (las propias; las de la pareja, no), si de verdad se lleva bien.
  const tupper = c === 'cena' && m && enTupper((m.tupper || 0) & mascaraTupper(ctx.n, m.semana), d) && !cenaNoApta(m, d) ? '<span class="comida-tupper">Cena en tupper</span>' : '';
  // El total de la comida solo si suma algo más que su plato (otro plato o complementos): si no, sería la misma cifra.
  const total = ctx.cifras && (cm.platos.length > 1 || cm.extras.length) ? `<span class="cifra">En total ${kcal(tot.kcal)} · ${gramos(tot.p)} prot.</span>` : '';
  return `<section class="tarjeta comida-comida" aria-labelledby="n-${h(c)}-t"><div class="comida-cab"><h2 id="n-${h(c)}-t">${h(NOMBRE_COMIDA[c])}${comun}${tupper}</h2>${total}</div>
    <ul class="lista">${platos}</ul>${extrasTexto(cm, ctx.p)}</section>`;
}

// El menú para los dos (C-NUT-JUNTOS-6): una línea discreta, solo estando emparejados (y no si lo ha desactivado:
// eso se ve en Ajustes).
function notaJuntos(S, m) {
  const l = lineaJuntos(S, m);
  if (!l || l.apagado) return '';
  return `<p class="porque comida-juntos" role="note">${ICONOS_COMIDA.pareja}<span>${h(l.texto)}</span></p>`;
}
function vistaMenu(S, c) {
  const m = c.n.menu;
  const accionesArriba = `<div class="comida-acciones"><a class="boton boton--secundario" href="#comida/compra">${ICONOS_COMIDA.compra}<span>Lista de la compra</span></a><a class="boton-icono" href="#comida/ajustes" aria-label="Ajustes de comida">${ICONOS_COMIDA.ajustes}</a></div>`;
  if (espera) return vistaEspera();
  if (estadoMenu(S, c) !== 'ok') {
    return `<h1 class="titulo-pantalla">Comida</h1><p class="ayuda" role="status">Preparando tu menú de la semana…</p>${esqueleto(4)}`;
  }
  const d = diaElegido(m.semana);
  const hoy = d === indiceHoy();
  return `<h1 class="titulo-pantalla">Comida</h1>
    <p class="comida-semana">Semana ${h(rangoSemana(m.semana))}${esLibre() || m.fuente === 'ia' || m.iaFallo || m.juntos ? '' : ' · menú de la app'}</p>
    ${notaFuente(m, c.cifras)}
    ${notaJuntos(S, m)}
    ${accionesArriba}
    ${tiraDias(m, d)}
    <h2 class="comida-dia-t" id="n-dia-t">${h(DIAS[d + 1])} ${fechaDe(m.semana, d).getUTCDate()}${hoy ? ' <small>hoy</small>' : ''}</h2>
    ${notaDia(m, d, c.cifras)}
    ${resumenHtml(S, c, m, d)}
    <div class="comida-lista">${m.comidas.map(k => comidaHtml(m.dias[d][k], k, d, c, m)).join('')}</div>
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
const plural2 = (n, u) => (n === 1 ? u : plural(u));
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
  const texto = x => (x.a ? `${minus(ALIMENTOS[x.a].n)} en vez de ${minus(ALIMENTOS[x.de].n)}` : `sin ${minus(ALIMENTOS[x.de].n)}`);
  const cambios = pl.cambios.filter(x => !x.pareja).map(texto);
  // El menú para los dos (C-NUT-JUNTOS-10): la versión que vale a los dos (sin decir por qué) y, si alguno lo toma con
  // una variante de gusto, un aviso neutro.
  const comun = esComun(nut(S).menu, sl.d, sl.c);
  const deLosDos = pl.cambios.filter(x => x.pareja).map(texto);
  const variante = comun && (cambios.length || varianteDePareja(r.id));
  const dia = `${sl.c === 'desayuno' ? 'el' : 'la'} ${minus(NOMBRE_COMIDA[sl.c])} del ${minus(DIAS[sl.d + 1])}`;
  return `<h2>${h(r.n)}</h2>
    <div class="ficha ficha-receta">
      <p class="ficha-datos">${+r.t} min, ${h(DIFICULTAD[r.dif] || '')}. Para ${h(dia)}${r.cocina ? `. Cocina ${h(r.cocina)}` : ''}.</p>
      ${insignias ? `<div class="insignias">${insignias}</div>` : ''}
      <p class="ficha-alergenos"><b>Alérgenos:</b> ${ale.length ? h(listaY(ale)) : 'ninguno de los 14 de la UE'}.</p>
      ${deLosDos.length ? `<p class="ficha-cambios ficha-cambios-juntos"><b>Versión para los dos:</b> ${h(listaY(deLosDos))}.</p>` : ''}
      ${cambios.length ? `<p class="ficha-cambios"><b>Adaptada a ti:</b> ${h(listaY(cambios))}.</p>` : ''}
      ${variante ? `<p class="comida-nota ficha-nota ficha-variante">${ICONOS.info}<span>Tu pareja lo toma con otra variante.</span></p>` : ''}
      ${pl.notas.map(t => `<p class="comida-nota ficha-nota">${ICONOS.info}<span>${h(t)}</span></p>`).join('')}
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
  const alt = alternativas(sl.m, sl.d, sl.c, sl.i, S).slice(0, 5);
  const actual = plato(sl.x, c.p);
  abrirHoja(`<h2>Cambiar «${h(actual ? nombrePlato(actual) : '')}»</h2>
    <p class="hoja-texto-2">Platos de la misma comida, parecidos en energía y proteína, que respetan tus alergias y la variedad de la semana.${esComun(sl.m, sl.d, sl.c) ? ' Es un plato común con tu pareja: si lo cambias, el cambio es solo para ti.' : ''}</p>
    ${alt.length ? `<ul class="lista">${alt.map(x => { const pl = plato(x, c.p), r = pl.receta; return `<li><button type="button" class="fila" data-act="comida.cambiar" data-s="${h(s)}" data-id="${h(x.r)}"><span class="crece"><b>${h(r.n)}</b>${pl.cambios.length ? `<span class="comida-adaptada">${h(mayus(textoCambios(pl.cambios)))}</span>` : ''}<span>${c.cifras ? `${kcal(x.kcal)} · ${gramos(x.p)} de proteína · ` : ''}${+r.t} min</span></span>${ICONOS.sig}</button></li>`; }).join('')}</ul>`
      : '<p class="hoja-texto-2">No hay otro plato parecido que encaje esta semana. Prueba con otro plato del día o pide otro menú en Ajustes.</p>'}`, { clase: 'hoja-pf hoja-alternativas' });
}
// Pone el plato `r` en el hueco `s` con la ración que da el motor (la de su alternativa). Devuelve el { r, f } puesto.
function ponerPlato(X, s, r) {
  const { d, c, i } = leerSlot(s);
  const n = X.nutricion, m = n && n.menu;
  if (!m || !m.dias[d] || !m.dias[d][c] || !m.dias[d][c].platos[i]) return null;
  const alt = alternativas(m, d, c, i, X);
  const x = r ? alt.find(a => a.r === r) : alt[0];
  if (!x) return null;
  m.dias[d][c].platos[i] = { r: x.r, f: x.f };
  return { r: x.r, f: x.f };
}
// Nombre honesto de un { r, f } con las preferencias de ahora.
const nombreDe = (S, x) => { const pl = x && plato(x, contexto(S).p); return pl ? nombrePlato(pl) : ''; };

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
  // La comida y la cena comunes, para los dos (C-NUT-JUNTOS-11): con las raciones de la pareja si las ha publicado.
  // Solo los platos: el pan, la guarnición o el postre de cada uno no se publican.
  const rp = racionesDeLaPareja(S, m);
  const pareja = rp && Array.isArray(rp.platos) ? rp.platos : null;
  const juntos = !rp ? null : pareja
    ? { texto: 'Los platos de la comida y la cena comunes van para los dos: la lista suma tus raciones y las de tu pareja. Lo demás es solo tuyo.' }
    : { texto: 'Los platos de la comida y la cena comunes son para los dos, pero aún no tengo las raciones de tu pareja: la lista lleva solo las tuyas.' };
  return { ...listaCompra(m, S, { dias, pareja }), desde, ...(juntos ? { juntos } : {}) };
}
// La cuenta es de lo que hay que comprar y de lo apuntado a mano; lo de casa va aparte, plegado al final
// (C-NUT-COMPRA-3), y no cuenta, pero «Desmarcar todo» también lo desmarca (si solo has tachado algo de ahí).
function cuentaCompra(l, hechos, otras) {
  const comprar = l.secciones.filter(x => !x.casa);
  const total = comprar.reduce((s, x) => s + x.items.length, 0) + otras.length;
  const marcados = comprar.reduce((s, x) => s + x.items.filter(it => hechos.has(it.id)).length, 0) + otras.filter(x => x.on).length;
  const algo = marcados > 0 || l.secciones.some(x => x.items.some(it => hechos.has(it.id)));
  return { total, marcados, algo };
}
// Lo que se va escribiendo en «Apuntar algo más» (sobrevive a un repintado, p. ej. «Desmarcar todo»).
let borradorOtra = '';
const AYUDA_OTRAS = '<p class="ayuda compra-otras-vacia">Apunta lo que te haga falta y no salga del menú: papel de cocina, detergente, un ingrediente de más…</p>';
const filaOtra = x => `<li class="compra-otra${x.on ? ' tachado' : ''}"><label class="compra-item"><input type="checkbox" data-cambio="comida.tacharOtra" data-id="${h(x.id)}"${x.on ? ' checked' : ''}><span class="crece"><span class="compra-nombre">${h(x.t)}</span></span></label><button type="button" class="boton-icono boton-icono--sin-borde compra-quitar" data-act="comida.quitarOtra" data-id="${h(x.id)}" aria-label="Quitar «${h(x.t)}» de la lista">${ICONOS.x}</button></li>`;
function bloqueOtras(otras, juntos) {
  return `<section class="tarjeta compra-sec compra-otras" aria-labelledby="c-otras"><h2 id="c-otras" tabindex="-1">Otras cosas</h2>
      ${otras.length ? `<ul class="compra-lista compra-otras-lista">${otras.map(filaOtra).join('')}</ul>` : AYUDA_OTRAS}
      <div class="compra-apuntar"><label class="solo-lector" for="compra-otra">Apuntar algo más</label><input id="compra-otra" type="text" maxlength="${LARGO_APUNTE}" autocomplete="off" autocapitalize="sentences" enterkeyhint="enter" placeholder="Por ejemplo, papel de cocina" value="${h(borradorOtra)}"><button type="button" class="boton boton--secundario" data-act="comida.apuntar">Añadir</button></div>
      ${juntos ? '<p class="ayuda">Lo que apuntas aquí está solo en tu móvil; compártelo con el botón de abajo.</p>' : ''}</section>`;
}
function vistaCompra(S, c) {
  const m = c.n.menu;
  if (!nutricionActiva(S) || !m || estadoMenu(S, c) !== 'ok') return vistaMenuOPuesta(S, c);
  const l = datosCompra(S, c), hechos = tachados(c.n, m.semana), otras = apuntesDe(c.n, m.semana);
  const comprar = l.secciones.filter(x => !x.casa), casa = l.secciones.find(x => x.casa);
  const { total, marcados, algo } = cuentaCompra(l, hechos, otras);
  const share = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const fila = it => { const t = textoCompra(it, c.cifras), on = hechos.has(it.id); return `<li class="${on ? 'tachado' : ''}"><label class="compra-item"><input type="checkbox" data-cambio="comida.tachar" data-id="${h(it.id)}"${on ? ' checked' : ''}><span class="crece"><span class="compra-nombre">${h(it.nombre)}</span>${t ? `<span class="compra-cant">${h(t)}</span>` : ''}${it.revisar ? '<span class="compra-revisar">Revisa la etiqueta: según la marca puede llevar alérgenos</span>' : ''}</span></label></li>`; };
  return `<p class="comida-volver"><a class="boton boton--texto" href="#comida">${ICONOS.atras}<span>Menú</span></a></p>
    <h1 class="titulo-pantalla">Lista de la compra</h1>
    <p class="comida-semana">${l.desde ? `De hoy al domingo: ${h(rangoSemana(m.semana, l.desde))}` : `Semana ${h(rangoSemana(m.semana))}`}</p>
    ${l.juntos ? `<p class="compra-juntos">${h(l.juntos.texto)}</p>` : ''}
    ${indiceHoy() > 0 && m.semana === semanaActual() ? segmento('Qué días', 'comida.compraDias', [['semana', 'Toda la semana'], ['hoy', 'De hoy al domingo']], compraDesdeHoy ? 'hoy' : 'semana', { ancho: true }) : ''}
    <div class="compra-cab"><p class="meta" id="compra-cuenta" role="status">${marcados} de ${total} tachados</p><button type="button" class="boton boton--texto" data-act="comida.desmarcar"${algo ? '' : ' hidden'}>Desmarcar todo</button></div>
    ${comprar.map(sec => `<section class="tarjeta compra-sec" aria-labelledby="c-${h(sec.id)}"><h2 id="c-${h(sec.id)}">${h(sec.nombre)}</h2>
      <ul class="compra-lista">${sec.items.map(fila).join('')}</ul></section>`).join('')}
    ${bloqueOtras(otras, !!l.juntos)}
    ${casa ? `<section class="tarjeta compra-sec compra-casa" aria-labelledby="c-${h(casa.id)}"><h2 id="c-${h(casa.id)}">${h(casa.nombre)}</h2>
      <p class="ayuda">Aceite, sal, especias y lo de despensa que la semana apenas gasta. Míralo por si se te ha acabado algo.</p>
      <details class="compra-casa-mas"><summary>Ver ${casa.items.length === 1 ? 'la cosa' : `las ${casa.items.length} cosas`}</summary>
      <ul class="compra-lista">${casa.items.map(fila).join('')}</ul></details></section>` : ''}
    <button type="button" class="boton boton--ancho compra-compartir" data-act="comida.compartir">${ICONOS_COMIDA.compartir}<span>${share ? 'Compartir la lista' : 'Copiar la lista'}</span></button>
    <p class="ayuda">${marcados ? 'Se comparte lo que te falta por tachar.' : 'Se comparte como texto, sin pasar por ningún servidor.'}</p>`;
}
// Texto de lo que falta por tachar ('' si ya está todo tachado), con el rango de días de la lista.
// Lo apuntado a mano y sin tachar va como «Otras cosas», antes de lo de casa.
function textoLista(S) {
  const c = contexto(S), m = c.n.menu, l = datosCompra(S, c), hechos = tachados(c.n, m.semana);
  const linea = it => { const t = textoCompra(it, c.cifras); return `- ${it.nombre}${t ? ': ' + t : ''}${it.revisar ? ' (revisa la etiqueta)' : ''}`; };
  const quedan = l.secciones.map(s => ({ ...s, items: s.items.filter(it => !hechos.has(it.id)) })).filter(s => s.items.length)
    .map(s => ({ cab: `${s.nombre}${s.casa ? ' (míralo por si se te ha acabado)' : ''}`, lineas: s.items.map(linea), casa: !!s.casa }));
  const otras = apuntesDe(c.n, m.semana).filter(x => !x.on);
  if (otras.length) {
    const i = quedan.findIndex(s => s.casa);
    quedan.splice(i < 0 ? quedan.length : i, 0, { cab: 'Otras cosas', lineas: otras.map(x => `- ${x.t}`) });
  }
  if (!quedan.length) return '';
  const cab = l.desde ? `de hoy al domingo, ${rangoSemana(m.semana, l.desde)}` : `semana ${rangoSemana(m.semana)}`;
  return [`Lista de la compra (${cab})`, ...(l.juntos ? [l.juntos.texto] : []), ...quedan.map(s => `\n${s.cab}\n${s.lineas.join('\n')}`)].join('\n');
}
// «Añadir» (o Enter en el campo): apunta lo escrito sin repintar la pantalla, así el mismo campo conserva el foco y
// el teclado no se cierra (iOS lo cierra y lo abre si el campo con foco se sustituye): se añade la fila, se vacía el
// campo y se pone al día la cuenta. Tras añadir, la fila nueva queda donde estaba el botón: un segundo toque
// inmediato no la tacha ni la quita (bloqueoOtras).
const BLOQUEO_MS = 400;
let bloqueoOtras = 0;
const ahoraMs = () => (typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now());
const bloqueadas = () => ahoraMs() < bloqueoOtras;
const bloquearOtras = () => { bloqueoOtras = ahoraMs() + BLOQUEO_MS; };
function apuntarOtra() {
  const campo = $('#compra-otra');
  if (!campo) return;
  const S = estado(), m = nut(S) && nut(S).menu;
  if (!m) return;
  const valor = campo.value;
  // Vacío o solo con caracteres invisibles: se vacía el campo y no se apunta nada.
  if (!limpiarApunte(valor)) { campo.value = ''; borradorOtra = ''; enfocarCampoOtra(); return; }
  let r = { r: 'vacio' };
  cambiar(X => { r = apuntar(X.nutricion, valor, m.semana); }, 'nutricion-silencio');
  if (r.r !== 'lleno') { borradorOtra = ''; campo.value = ''; }
  const sec = $('#vista .compra-otras');
  if (r.r === 'ok' && sec) {
    const x = apuntesDe(nut(estado()), m.semana).find(y => y.t === r.t);
    let ul = sec.querySelector('.compra-otras-lista');
    if (!ul) {
      const vacia = sec.querySelector('.compra-otras-vacia'); if (vacia) vacia.remove();
      sec.querySelector('h2').insertAdjacentHTML('afterend', '<ul class="compra-lista compra-otras-lista"></ul>');
      ul = sec.querySelector('.compra-otras-lista');
    }
    if (x) ul.insertAdjacentHTML('beforeend', filaOtra(x));
    bloquearOtras();
  } else if (r.r === 'otraVez' && sec) {
    const x = apuntesDe(nut(estado()), m.semana).find(y => y.t === r.t);
    const caja = x && sec.querySelector(`[data-cambio="comida.tacharOtra"][data-id="${x.id}"]`);
    if (caja) { caja.checked = false; caja.closest('li').classList.remove('tachado'); } else pintar();
  } else if (r.r === 'ok' || r.r === 'otraVez') pintar();
  ponerCuenta();
  enfocarCampoOtra();
  if (r.r === 'repetido') aviso(`«${r.t}» ya está en la lista.`, 'info');
  else if (r.r === 'otraVez') aviso(`«${r.t}» vuelve a estar en la lista, sin tachar.`, 'info');
  else if (r.r === 'lleno') aviso(`Ya hay ${MAX_APUNTES} cosas apuntadas: quita alguna antes de añadir otra.`, 'error');
}
function enfocarCampoOtra() {
  const c = $('#compra-otra');
  if (c) { try { c.focus({ preventScroll: true }); } catch { /* nada */ } }
}
// Quitar sin repintar (no salta la pantalla ni abre el teclado). El foco va a la × de la fila siguiente, o de la
// anterior, o al título de la sección si ya no queda ninguna; nunca al campo. Un segundo toque inmediato (la fila de
// abajo sube bajo el dedo) no quita otra. El aviso «Quitado: …» lleva «Deshacer» (deshacerQuitar).
function quitarOtra(el) {
  if (bloqueadas()) return;
  let quitada = null;
  cambiar(X => {
    const n = X.nutricion, m = n && n.menu;
    if (!m) return;
    const l = apuntesDe(n, m.semana), i = l.findIndex(y => y.id === el.dataset.id);
    const t = quitarApunte(n, el.dataset.id, m.semana);
    if (t && i >= 0) quitada = { x: { id: l[i].id, t: l[i].t, ...(l[i].on ? { hecho: m.semana } : {}) }, i, semana: m.semana };
  }, 'nutricion-silencio');
  const li = el.closest('li'), ul = li && li.parentElement;
  if (!quitada || !li || !ul) { pintar(); return; }
  const vecina = li.nextElementSibling || li.previousElementSibling;
  li.remove();
  bloquearOtras();
  let destino = vecina && vecina.querySelector('.compra-quitar');
  if (!vecina) {
    const sec = ul.closest('.compra-otras');
    ul.remove();
    if (sec) { sec.querySelector('h2').insertAdjacentHTML('afterend', AYUDA_OTRAS); destino = sec.querySelector('h2'); }
  }
  ponerCuenta();
  enfocar(destino);
  aviso(`Quitado: ${quitada.x.t}`, 'info', { accion: { texto: 'Deshacer', fn: () => deshacerQuitar(quitada) } });
}
const enfocar = el => { if (el) { try { el.focus({ preventScroll: true }); } catch { /* nada */ } } };
// «Deshacer»: la cosa vuelve a su sitio, con su id y su tachado, sin repintar si la pantalla sigue siendo la lista de
// esa semana (y si no, se guarda igual, se dice o se repinta lo que toque). El foco, a su ×. Como al quitar, un toque
// inmediato no tacha ni quita nada (y ui.js ignora unos 400 ms los toques donde estaba el aviso). Lo tachado otra
// semana (cambió la semana entre medias) ya se compró: no vuelve.
function deshacerQuitar({ x, i, semana }) {
  const S = estado(), m = nut(S) && nut(S).menu;
  if (!m) return;
  let r = { r: 'vacio' };
  cambiar(X => { if (X.nutricion) r = restaurarApunte(X.nutricion, x, i, m.semana); }, 'nutricion-silencio');
  const sec = $('#vista .compra-otras');
  if (r.r === 'lleno') { aviso(`Ya hay ${MAX_APUNTES} cosas apuntadas: quita alguna antes de volver a poner «${x.t}».`, 'error'); return; }
  if (r.caducado) { aviso(`«${x.t}» se tachó la semana pasada: ya no vuelve a la lista.`, 'info'); return; }
  if (r.r === 'repetido') aviso(`«${r.t}» ya está en la lista.`, 'info');
  if (r.r !== 'ok' && r.r !== 'ya' && r.r !== 'repetido') return;
  if (!sec) { if (r.r === 'ok') aviso(`Ha vuelto a la lista: ${x.t}`); return; } // otra pantalla: se verá al volver
  bloquearOtras();
  const lista = apuntesDe(nut(estado()), m.semana);
  if (r.r === 'ok' && m.semana === semana) {
    let ul = sec.querySelector('.compra-otras-lista');
    if (!ul) {
      const vacia = sec.querySelector('.compra-otras-vacia'); if (vacia) vacia.remove();
      sec.querySelector('h2').insertAdjacentHTML('afterend', '<ul class="compra-lista compra-otras-lista"></ul>');
      ul = sec.querySelector('.compra-otras-lista');
    }
    const fila = lista.find(y => y.id === r.id), antes = ul.children[r.i];
    if (fila) { if (antes) antes.insertAdjacentHTML('beforebegin', filaOtra(fila)); else ul.insertAdjacentHTML('beforeend', filaOtra(fila)); }
    // Si la pantalla no estaba al día (p. ej. cambió en otra pestaña), se pinta la de ahora.
    const enPantalla = [...ul.querySelectorAll('[data-act="comida.quitarOtra"]')].map(b => b.dataset.id);
    if (enPantalla.join() !== lista.map(y => y.id).join()) pintar();
    else ponerCuenta();
  } else if (r.r === 'ok') pintar(); // cambió la semana del menú entre medias
  enfocar($(`#vista .compra-otras [data-act="comida.quitarOtra"][data-id="${r.id}"]`));
}

// La cuenta y «Desmarcar todo» al día sin repintar.
function ponerCuenta() {
  const S = estado(), c = contexto(S), m = c.n.menu;
  if (!m) return;
  const { total, marcados, algo } = cuentaCompra(datosCompra(S, c), tachados(c.n, m.semana), apuntesDe(c.n, m.semana));
  const cuenta = $('#compra-cuenta'); if (cuenta) cuenta.textContent = `${marcados} de ${total} tachados`;
  const quitar = $('#vista [data-act="comida.desmarcar"]'); if (quitar) quitar.hidden = !algo;
}
// Tachar sin repintar (no salta la pantalla ni se pierde el sitio): la fila, la cuenta y «Desmarcar todo».
function tachadoSinRepintar(el, on) {
  const li = el.closest('li'); if (li) li.classList.toggle('tachado', on);
  ponerCuenta();
}

// ── Ajustes ──
// Alimentos que no quieres (C-NUT-VAR-5, «no lo quiero» por ingrediente): se busca entre los de las recetas y los
// complementos (sin los básicos como la sal) y se quitan con su chip. Un plato que lo lleve se cambia por un
// equivalente o sale otro plato.
const sinTildes = t => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
let EVITABLES = null;
function evitables() {
  if (!EVITABLES) {
    const ids = new Set([...RECETAS.flatMap(r => r.i.map(([id]) => id)), ...COMPLEMENTOS.flatMap(k => k.i.map(([id]) => id))]);
    EVITABLES = [...ids].filter(id => ALIMENTOS[id] && ALIMENTOS[id].compra.tipo !== 'bas' && id !== 'agua')
      .map(id => ({ id, n: ALIMENTOS[id].n, b: sinTildes(ALIMENTOS[id].n) })).sort((a, b) => a.n.localeCompare(b.n, 'es'));
  }
  return EVITABLES;
}
export function buscarEvitables(q, evitar = []) {
  const t = sinTildes(q).trim();
  if (t.length < 2) return [];
  const ya = new Set(evitar);
  return evitables().filter(x => !ya.has(x.id) && x.b.includes(t)).sort((a, b) => (a.b.startsWith(t) ? 0 : 1) - (b.b.startsWith(t) ? 0 : 1)).slice(0, 8);
}
function resultadosEvitar(q, evitar) {
  const r = buscarEvitables(q, evitar);
  if (!r.length) return sinTildes(q).trim().length < 2 ? '' : '<li class="ayuda">Ningún alimento de las recetas se llama así.</li>';
  return r.map(x => `<li><button type="button" class="fila" data-act="comida.evitar" data-id="${h(x.id)}"><span class="crece"><b>${h(x.n)}</b></span><span class="tenue">No lo quiero</span></button></li>`).join('');
}
function bloqueEvitar(n) {
  const ya = n.evitar.filter(id => ALIMENTOS[id]);
  return `<section class="tarjeta comida-sec" aria-labelledby="n-evitar-t"><h2 id="n-evitar-t">Alimentos que no quieres</h2>
    <p class="ayuda">Si un plato lleva alguno, se cambia por uno equivalente o sale otro plato.</p>
    ${ya.length ? `<div class="chips comida-evitados" role="group" aria-labelledby="n-evitar-t">${ya.map(id => `<button type="button" class="chip on" data-act="comida.noEvitar" data-id="${h(id)}" aria-label="Quitar ${h(ALIMENTOS[id].n)}">${h(ALIMENTOS[id].n)} <span aria-hidden="true">×</span></button>`).join('')}</div>` : ''}
    <div class="campo"><label for="n-evitar">Buscar un alimento</label><input id="n-evitar" type="search" autocomplete="off" enterkeyhint="search" placeholder="Por ejemplo, champiñones" aria-controls="n-evitar-res"></div>
    <ul class="lista comida-evitar-res" id="n-evitar-res" aria-live="polite"></ul></section>`;
}
function vistaAjustes(S, c) {
  if (!nutricionActiva(S)) return vistaMenuOPuesta(S, c);
  const n = c.n;
  const gustos = Object.entries(n.gustos).filter(([id]) => receta(id));
  return `<p class="comida-volver"><a class="boton boton--texto" href="#comida">${ICONOS.atras}<span>Menú</span></a></p>
    <h1 class="titulo-pantalla">Ajustes de comida</h1>
    <p class="ayuda comida-ajustes-ayuda">Al cambiar algo, el menú de la semana se rehace con ello.</p>
    ${bloquePrefs(S, n)}
    ${bloqueTupper(n)}
    ${bloqueEvitar(n)}
    ${bloqueSalud(S, n)}
    <section class="tarjeta comida-sec" aria-labelledby="n-gustos-t"><h2 id="n-gustos-t">Platos que has valorado</h2>
      ${gustos.length ? `<ul class="lista">${gustos.map(([id, g]) => `<li><div class="fila fila--quieta"><span class="crece"><b>${h(receta(id).n)}</b><span>${h(GUSTOS[g].nombre)}</span></span><button type="button" class="boton boton--texto" data-act="comida.quitarGusto" data-id="${h(id)}" aria-label="Quitar la valoración de ${h(receta(id).n)}">Quitar</button></div></li>`).join('')}</ul>`
        : '<p class="ayuda">Valora los platos en su receta (me gusta, no me gusta, no lo quiero) y el menú lo tendrá en cuenta.</p>'}</section>
    <section class="tarjeta comida-sec" aria-labelledby="n-menu-t"><h2 id="n-menu-t">Menú de la semana</h2>
      ${menuJuntosPosible(S) ? `${casilla('comida.juntos', 'menu', !menuJuntosApagado(), 'Menú compartido con tu pareja', 'aria-describedby="n-juntos-ayuda"')}
      <p class="ayuda" id="n-juntos-ayuda">La comida y la cena, los mismos platos para los dos (solo con lo que os vale a los dos), y cada uno con sus raciones. El desayuno y la merienda son de cada uno. Se comparte, cifrado, qué recetas te valen y qué ingredientes cambias: tu pareja podría deducir alguna alergia o intolerancia, tu dieta o si una receta se adapta por embarazo, lactancia o tensión alta. También se comparte el tamaño de tus raciones de la comida y la cena comunes, para que la lista de la compra sea para los dos: con eso tu pareja podría hacerse una idea aproximada de cuánto comes. No se envía ningún dato de salud, ni calorías, ni objetivos.</p>` : ''}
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
  const otra = raiz && raiz.querySelector('#compra-otra');
  if (otra) {
    otra.addEventListener('input', () => { borradorOtra = otra.value; });
    otra.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); apuntarOtra(); } });
  }
  const buscar = raiz && raiz.querySelector('#n-evitar');
  if (buscar) {
    buscar.addEventListener('input', () => { const res = raiz.querySelector('#n-evitar-res'); if (res) res.innerHTML = resultadosEvitar(buscar.value, nut(estado()).evitar); });
    buscar.addEventListener('keydown', e => { if (e.key === 'Enter') e.preventDefault(); });
  }
  const S = estado();
  if (!nutricionActiva(S) || pendiente || rehacerPendiente || espera) return;
  const c = contexto(S);
  if (!c.obj.ok) return;
  const e = estadoMenu(S, c);
  if (e === 'ok') return;
  pendiente = setTimeout(() => {
    pendiente = null;
    const X = estado();
    if (!nutricionActiva(X) || rutaActual().ruta !== 'comida') return;
    const cx = contexto(X), ee = estadoMenu(X, cx);
    if (ee === 'ok' || rehacerPendiente || espera) return;
    if (ee === 'ajustar') {
      // C-NUT-MENU-5: por debajo del suelo de seguridad no se queda. Primero las raciones; si no basta, la semana.
      let ajustado = false;
      cambiar(Y => { if (Y.nutricion && Y.nutricion.activo) ajustado = ajustarEn(Y); }, 'nutricion');
      if (!ajustado) rehacerMenu();
      if (!hayHojaAbierta()) aviso(ajustado ? 'He ajustado las raciones a lo que ha cambiado en tu salud. Los platos son los mismos.' : 'He rehecho el menú con lo que ha cambiado en tu salud.', 'info');
      return;
    }
    // El primero de la semana lo elige la IA (en la completa); rehacerlo porque algo cambió, las reglas al momento.
    if (ee === 'nuevo' && iaMenuPosible()) { prepararConIA(); return; }
    const porSalud = saludCambiada(cx.n.menu, cx.obj, X);
    rehacerMenu();
    if (ee === 'rehacer' && !hayHojaAbierta()) aviso(porSalud ? 'He rehecho el menú con lo que ha cambiado en tu salud.' : 'He rehecho el menú: el anterior ya no encajaba con tus preferencias.', 'info');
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
  const m = c.n.menu, e = estadoMenu(S, c, { rapido: true });
  // 'ajustar': los platos valen; las raciones se ajustan al entrar en Comida.
  if (e !== 'ok' && e !== 'ajustar') {
    return `<a class="linea-comida" href="#comida">${ICONOS_COMIDA.comida}<span class="crece"><b>Comida</b><span>Prepara tu menú de esta semana</span></span>${ICONOS.sig}</a>`;
  }
  const hora = ahora.getHours() + ahora.getMinutes() / 60;
  const k = (FRANJAS.find(([x, fin]) => m.comidas.includes(x) && hora < fin) || ['cena'])[0];
  const cm = m.dias[indiceHoy()][k];
  const nombres = cm.platos.map(x => plato(x, c.p)).filter(Boolean).map((pl, i) => (i ? minus(nombrePlato(pl)) : nombrePlato(pl)));
  if (!nombres.length) return '';
  return `<a class="linea-comida" href="#comida">${ICONOS_COMIDA.comida}<span class="crece"><b>Hoy, ${h(minus(NOMBRE_COMIDA[k]))}</b><span>${h(listaY(nombres))}</span></span>${ICONOS.sig}</a>`;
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
  const conIA = iaMenuPosible();
  let falta = false;
  cambiar(X => {
    X.nutricion = X.nutricion || nutricionVacia(); X.nutricion.activo = true;
    if (estadoMenu(X) !== 'ok') { if (conIA) falta = true; else montarEn(X); }
  }, 'nutricion');
  diaSel = null;
  if (falta) prepararConIA({ listo: yaActiva ? '' : 'Tu menú de la semana está listo' });
  else if (!yaActiva) aviso('Tu menú de la semana está listo');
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
        else if (on) {
          if (s.diabetes !== true) { s.diabetes = true; n.desdeComida = ['diabetes']; }
          s.medicacion = [...new Set([...(s.medicacion || []), 'azucar'])];
        } else {
          s.medicacion = (s.medicacion || []).filter(x => x !== 'azucar');
          // Si la marcó Comida y no hay nada más de la diabetes en Perfil › Salud, se quita (cambia el entreno).
          const otros = s.diabetesVista || s.diabetesPies || (s.vistoBueno && s.vistoBueno.diabetes);
          if ((n.desdeComida || []).includes('diabetes') && !otros) delete s.diabetes;
          delete n.desdeComida;
        }
      } else if (on) n[k] = true;
      else if (k === 'lactancia' && n.lactancia === true) n.lactancia = false; // dicho que no (cuenta con posparto)
      else delete n[k];
    }, k === 'embarazo' || k === 'diabetes' ? 'perfil' : 'nutricion');
    if (k === 'embarazo' && on) aviso('Pon de cuántas semanas estás: el entrenador adapta tus sesiones según la semana.', 'info');
    if (k === 'diabetes' && !on && (estado().perfil.salud || {}).diabetes === true) aviso('La diabetes sigue marcada en Perfil › Salud y adapta tus sesiones. Si ya no es tu caso, quítala allí.', 'info');
  },
  // Cenas en tupper (C-NUT-TUPPER-1): si cambian las noches de esta semana, el menú se rehace con las reglas.
  'comida.tupper': el => cambiarTupper(t => { t.activo = el.checked; if (t.activo && !t.ancla) { t.ancla = semanaActual(); t.toca = true; } }),
  'comida.tupperDia': el => {
    const on = marcarChip(el), d = +el.dataset.v;
    cambiarTupper(t => { t.dias = on ? [...new Set([...t.dias, d])].sort((a, b) => a - b) : t.dias.filter(x => x !== d); });
  },
  'comida.tupperFrec': el => cambiarTupper(t => { t.frecuencia = el.dataset.v === 'semanal' ? 'semanal' : 'alterna'; if (!t.ancla) { t.ancla = semanaActual(); t.toca = true; } }),
  'comida.tupperToca': el => cambiarTupper(t => { t.ancla = semanaActual(); t.toca = el.dataset.v === 'si'; }),
  'comida.lactancia': el => {
    cambiarPrefs(n => { n.lactancia = el.dataset.v === 'si'; });
  },
  'comida.semanas': el => {
    const v = Math.round(num(el.value));
    if (!(v >= 1 && v <= 45)) { el.setAttribute('aria-invalid', 'true'); aviso('Las semanas de embarazo, de 1 a 45.', 'error'); return; }
    el.removeAttribute('aria-invalid');
    // Con repintado: las semanas cambian la energía extra (C-NUT-ENER-5) y el menú se ajusta al entrar (montar).
    cambiar(X => { const s = X.perfil.salud = X.perfil.salud || {}; if (+s.embarazo > 0) s.embarazo = v; }, 'perfil');
  },
  'comida.irSalud': () => { ponerGrupo('salud'); ir('perfil'); },
  'comida.evitar': el => {
    const id = el.dataset.id;
    if (!ALIMENTOS[id]) return;
    cambiarPrefs(n => { n.evitar = [...new Set([...n.evitar, id])].sort(); });
    aviso(`Apuntado: ${minus(ALIMENTOS[id].n)} no saldrá en tus menús`);
    const b = $('#n-evitar'); if (b) { try { b.focus(); } catch { /* nada */ } }
  },
  'comida.noEvitar': el => {
    const id = el.dataset.id;
    cambiarPrefs(n => { n.evitar = n.evitar.filter(x => x !== id); });
  },
  'comida.dia': el => {
    const v = +el.dataset.v;
    if (v === indiceHoy()) diaSel = null; else { diaSel = v; diaSemanaSel = semanaActual(); }
    pintar();
  },
  'comida.receta': el => abrirReceta(el.dataset.s),
  'comida.gusto': el => {
    const s = el.dataset.s, v = el.dataset.v, sl = slotDe(estado(), s);
    if (!sl) return;
    const id = sl.x.r;
    let nuevo = null, quitar = false, huecos = 0, cambiados = 0;
    cambiar(X => {
      const g = X.nutricion.gustos;
      if (g[id] === v) delete g[id]; else g[id] = v;
      quitar = g[id] === 'nogusta' || g[id] === 'rechazo';
      if (!quitar) return;
      // Se cambia en todos los huecos de la semana donde sale, empezando por el de la ficha.
      const m = X.nutricion.menu, todos = [s];
      m.dias.forEach((dd, di) => Object.entries(dd).forEach(([cc, cm]) => cm.platos.forEach((x, i) => { const k = `${di}.${cc}.${i}`; if (x.r === id && k !== s) todos.push(k); })));
      huecos = todos.length;
      for (const k of todos) { const r = ponerPlato(X, k, null); if (r) cambiados++; if (k === s) nuevo = r; }
    }, 'nutricion');
    if (quitar) {
      cerrarHoja();
      const nombre = nombreDe(estado(), nuevo);
      if (!cambiados) aviso('Apuntado: no saldrá en tus menús. Esta semana no hay otro parecido para cambiarlo.', 'info');
      else if (huecos === 1) aviso(`Apuntado. En su lugar: ${nombre}.`);
      else if (cambiados === huecos) aviso(`Apuntado. Lo he cambiado en las ${huecos} comidas de la semana donde salía${nombre ? `; aquí, por ${minus(nombre)}` : ''}.`);
      else aviso(`Apuntado. Lo he cambiado en ${cambiados} de las ${huecos} comidas donde salía; en el resto no había otro parecido.`, 'info');
    } else abrirReceta(s);
  },
  'comida.alternativas': el => hojaAlternativas(el.dataset.s),
  'comida.cambiar': el => {
    let r = null;
    cambiar(X => { r = ponerPlato(X, el.dataset.s, el.dataset.id); }, 'nutricion');
    cerrarHoja();
    aviso(r ? `Cambiado por ${minus(nombreDe(estado(), r))}` : 'Ese plato ya no encaja: elige otro.', r ? '' : 'error');
  },
  // Ajusta las raciones de los platos de ahora al objetivo nuevo (los platos, los cambios a mano y lo tachado se
  // quedan). Si así algún día no cuadra, se pregunta antes de rehacer la semana entera.
  'comida.ajustarMenu': async () => {
    const S = estado(), c = contexto(S);
    if (!c.obj.ok || !c.n.menu || estadoMenu(S, c) !== 'ok') return;
    const r = ajustarRaciones(c.n.menu, S, c.obj);
    if (!r.fuera) {
      cambiar(X => { X.nutricion.menu = { ...r.menu, motivos: [...segDe(c.obj)] }; }, 'nutricion');
      aviso('Raciones ajustadas a tus datos de ahora. Los platos son los mismos.');
      return;
    }
    if (!await confirmar(`Con tus datos de ahora, ajustar las raciones no basta para que cuadren ${r.fuera === 1 ? 'un día' : r.fuera + ' días'}. ¿Rehacer el menú de la semana con tus datos de ahora? Cambiarán los platos, también los que hayas cambiado a mano.`, { si: 'Rehacer el menú' })) return;
    if (rehacerMenu()) aviso('Menú rehecho con tus datos de ahora');
  },
  'comida.otroMenu': async () => {
    if (espera) { ir('comida'); return; }
    const dj = comunDeseado(estado());
    const juntos = !!(dj && dj.estado === 'ok');
    if (!await confirmar(`¿Otro menú para esta semana? Se cambian todos los platos (también los que ya hayas cambiado a mano)${juntos ? '. La comida y la cena cambian también para tu pareja' : ''}.`, { si: 'Cambiar el menú' })) return;
    if (juntos) otraVuelta(); // otra vuelta para los dos (C-NUT-JUNTOS-4)
    const n = nut(estado());
    if (iaMenuPosible()) { diaSel = null; prepararConIA({ semilla: (n.semilla || 0) + 1, listo: 'Menú nuevo listo' }); ir('comida'); return; }
    if (rehacerMenu({ semilla: (n.semilla || 0) + 1 })) { diaSel = null; aviso('Menú nuevo listo'); ir('comida'); }
  },
  // «Reintentar con IA» de la nota «Menú hecho por la app porque…»: la misma semana y semilla, ahora con la IA.
  'comida.reintentarIA': async () => {
    if (espera || !iaMenuPosible()) return;
    if (!hayCodigo()) return; // sin código no se ofrece (notaFuente): no rehace el menú con reglas fingiendo IA
    if (!await confirmar('¿Pedir el menú de esta semana a la IA? Se cambian todos los platos (también los que ya hayas cambiado a mano).', { si: 'Pedírselo a la IA' })) return;
    prepararConIA({ listo: 'Menú nuevo listo' });
  },
  'comida.sinIA': () => { if (espera) espera.ctrl.abort(); },
  // Menú compartido con la pareja (C-NUT-JUNTOS-6): al desactivarlo vuelve el menú propio; al activarlo, el común.
  'comida.juntos': el => { apagarMenuJuntos(!el.checked); },
  'comida.desactivar': async () => {
    if (!await confirmar('¿Desactivar Comida? Se guarda lo que has elegido y puedes volver a activarla cuando quieras.', { si: 'Desactivar', peligro: true })) return;
    descartarEspera();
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
    tachadoSinRepintar(el, on);
  },
  // Lo apuntado a mano (C-NUT-COMPRA-4): se tacha igual, y se quita con su botón.
  'comida.tacharOtra': el => {
    const id = el.dataset.id, on = el.checked;
    // Justo después de añadir o quitar, un toque que cae en esta fila era para el botón: no tacha.
    if (bloqueadas()) { el.checked = !on; return; }
    let hecho = false;
    cambiar(X => { hecho = !!(X.nutricion && X.nutricion.menu) && tacharApunte(X.nutricion, id, on, X.nutricion.menu.semana); }, 'nutricion-silencio');
    if (!hecho) { pintar(); return; } // la pantalla era de antes (otra semana, ya quitado): se pinta la de ahora
    tachadoSinRepintar(el, on);
  },
  'comida.apuntar': () => apuntarOtra(),
  'comida.quitarOtra': el => quitarOtra(el),
  'comida.desmarcar': () => cambiar(X => {
    if (!X.nutricion) return;
    delete X.nutricion.compra;
    if (X.nutricion.menu) desmarcarApuntes(X.nutricion, X.nutricion.menu.semana);
  }, 'nutricion'),
  'comida.compartir': async () => {
    const texto = textoLista(estado());
    if (!texto) { aviso('Ya lo tienes todo: no queda nada por tachar.', 'info'); return; }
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

// Lo de la pareja ha cambiado (sus platos, su vuelta, dejar de estar emparejados o desactivar el menú compartido): si
// el menú guardado ya no es el que toca, se rehace al momento con las reglas, también fuera de Comida (Hoy lo enseña);
// si no, en Comida se repinta la línea.
let tJuntos = null;
escucharMenuJuntos(() => {
  clearTimeout(tJuntos);
  tJuntos = setTimeout(() => {
    tJuntos = null;
    const S = estado();
    if (!nutricionActiva(S) || espera || rehacerPendiente || pendiente) return;
    const m = nut(S).menu;
    if (!m || m.semana !== semanaActual()) return;
    const enAjustes = rutaActual().ruta === 'comida' && (rutaActual().params || [])[0] === 'ajustes';
    if (desajusteJuntos(S, m)) { rehacerMenu({ motivo: enAjustes ? 'nutricion-silencio' : 'nutricion' }); return; }
    // El menú no cambia, pero la línea sí puede (p. ej. el móvil de la pareja ya sirve el mismo menú común).
    if (enComida() && !enAjustes && !$('.hoja')) pintar();
  }, 30);
});

rutas({ comida: { titulo: 'Comida', vista, montar, probar } });
pestaña({ ruta: 'comida', nombre: 'Comida', icono: ICONOS_COMIDA.comida, orden: 35 });
