// Área NUTRICIÓN · el menú para los dos en el móvil (docs/nutricion.md, C-NUT-JUNTOS-*). Las reglas puras están en
// comun.js; aquí, lo que se publica y se lee con el emparejamiento de «Entrenar juntos» (js/areas/entrenador/juntos.js:
// mismo código, mismo documento cifrado, sin nada nuevo en el servidor) y el estado de este móvil.
//
// Lo que vive en este móvil (localStorage «pipos4-juntos-menu», fuera de pipos4 y de las copias, como «pipos4-juntos»):
// { v: 1, apagado? (la persona lo ha desactivado), par (huella del emparejamiento con que se leyó lo de la pareja),
//   suyo: { doc (lo que publicó la pareja, sin descifrar más), t } | null, sinMenu? (la pareja está, pero no comparte
//   el menú), version? (la pareja publica otra versión del menú para los dos), mio: { semana, vuelta, no: [huellas
//   rechazadas], ia?: { base, platos } }, pub?: { k, ids, ad, gu } y res?: { k, r } (cálculos guardados para no
//   repetirlos en cada arranque, C-NUT-JUNTOS-7) }
// Solo en la versión completa (emparejado() es false en la libre).
import { semanaISO } from '../../nucleo/modelo.js';
import { emparejado, leerJuntos, sincronizar, anexoJuntos, escucharJuntos } from '../entrenador/juntos.js';
import { huella } from '../../reglas/juntos.js';
import { RECETAS } from '../../datos/recetas.js';
import { ALIMENTOS, SUSTITUTOS } from '../../datos/alimentos.js';
import { preferencias } from './motor.js';
import { contextoMenu } from './ia.js';
import { datosNutricion, objetivosDiarios } from './energia.js';
import { mascaraTupper } from './tupper.js';
import {
  idsPublicables, adaptacionesDe, variantesDe, publicacion, resolverComun, menuDeComun, normalizarMenuJuntos, otraVersion,
  racionesDe, racionesSinCuidado, racionesPareja, VERSION_MENU_JUNTOS, MAX_VUELTA,
} from './comun.js';

export const CLAVE_MENU_JUNTOS = 'pipos4-juntos-menu';
// Lo que Perfil › Entrenar juntos dice que se comparte además (C-JUNTOS-10); vive aquí porque habla de comida.
// Con lo que se puede deducir de ello (C-NUT-JUNTOS-2; texto aprobado por Víctor el 10-12-2026).
// Con el tamaño de las raciones de los platos comunes, para la lista de la compra conjunta (C-NUT-JUNTOS-11; aprobado
// por Víctor el 19-12-2026).
export const QUE_COMPARTE_MENU = ' y, si usáis Comida, qué recetas le valen a cada uno para la comida y la cena y qué ingredientes cambia (de ahí se podría deducir alguna alergia o intolerancia, la dieta o si una receta se adapta por embarazo, lactancia o tensión alta), y el tamaño de las raciones de cada uno en la comida y la cena comunes, para que la lista de la compra sea para los dos (de ahí se podría hacer una idea aproximada de cuánto come cada uno)';
const leer = () => { try { const x = JSON.parse(globalThis.localStorage.getItem(CLAVE_MENU_JUNTOS) || 'null'); return x && typeof x === 'object' && x.v === 1 ? x : { v: 1 }; } catch { return { v: 1 }; } };
const escribir = x => { try { globalThis.localStorage.setItem(CLAVE_MENU_JUNTOS, JSON.stringify({ ...x, v: 1 })); } catch { /* sin espacio */ } };
const oyentes = new Set();
export function escucharMenuJuntos(f) { oyentes.add(f); return () => oyentes.delete(f); }
const avisar = () => oyentes.forEach(f => { try { f(); } catch { /* nada */ } });
function tocar(f) { const x = leer(); f(x); escribir(x); avisar(); }
// Guardar un cálculo sin avisar a nadie (no cambia nada de lo que se ve).
function guardarCalculo(clave, valor) { const x = leer(); x[clave] = valor; escribir(x); }
// Publicar lo nuevo cuanto antes (otra vuelta, un rechazo, la elección de la IA): no toca el estado de la app, así
// que la sincronización no se entera sola. (Un menú nuevo sí cambia el estado: la sincronización lo ve sola.)
let tSync = null;
const pedirSync = () => { clearTimeout(tSync); tSync = setTimeout(() => { tSync = null; try { sincronizar(); } catch { /* nada */ } }, 50); };

const parDe = J => (J && J.k ? huella(['menu-par', J.k]) : '');
// La semilla común de la pareja: sale del código (los dos móviles tienen la misma clave), nunca del nombre.
export const semillaPareja = J => { let n = 5381; const t = String((J && J.k) || ''); for (let i = 0; i < t.length; i++) n = ((n * 33) ^ t.charCodeAt(i)) >>> 0; return n % 1e9; };
const activa = S => !!(S && S.nutricion && S.nutricion.activo);
export const menuJuntosApagado = () => leer().apagado === true;
export const menuJuntosPosible = S => emparejado() && activa(S);
export function apagarMenuJuntos(apagado) { tocar(x => { if (apagado) x.apagado = true; else delete x.apagado; }); pedirSync(); }
// Lo que publicó la pareja (normalizado), si es de este emparejamiento.
function suyoDe(x = leer(), J = leerJuntos()) { return x.par === parDe(J) && x.suyo ? normalizarMenuJuntos(x.suyo.doc) : null; }
// El recetario con que se calculó algo guardado: otra versión de la app no reutiliza cálculos viejos.
// B1: con la versión de la app (la meta pipos-version: cambia con cualquier archivo, también el motor) y las recetas,
// los alimentos y sus sustitutos. Lo pesado (los datos) se calcula una vez; la versión se lee cada vez.
let huellaDatos = '';
const versionPagina = () => { const m = globalThis.document && globalThis.document.querySelector('meta[name="pipos-version"]'); return (m && m.content) || ''; };
const recetario = () => huella([VERSION_MENU_JUNTOS, versionPagina(), huellaDatos || (huellaDatos = huella([RECETAS.map(r => [r.id, r.c, r.i]), ALIMENTOS, SUSTITUTOS]))]);
export const claveRecetario = () => recetario(); // para las pruebas
export const olvidarDatosRecetario = () => { huellaDatos = ''; }; // para las pruebas (los datos no cambian en marcha)

// ── Lo que publica este móvil (C-NUT-JUNTOS-2) ──
// Solo sus candidatas de comida y cena que le valen también en la versión para los dos (en códigos), sus cambios de
// ingrediente que no son de gusto, las recetas en que tiene una variante de gusto, la semana, la vuelta, los rechazos,
// la huella del menú común que sirve y la elección de su IA. Nada de salud ni cifras, ni el motivo de nada. Las
// preferencias, sin los cuidados del menú viejo (como un menú nuevo).
const memoPub = { k: '', v: null };
function misDatos(S, { rapido = false } = {}) {
  const p = preferencias({ ...S, nutricion: { ...(S.nutricion || {}), menu: null } });
  const suyo = suyoDe();
  const adPareja = suyo ? suyo.ad : null;
  const k = huella([recetario(), JSON.stringify(p), adPareja]);
  if (memoPub.k === k) return memoPub.v;
  const g = leer().pub;
  if (g && g.k === k && Array.isArray(g.ids)) { memoPub.k = k; memoPub.v = { ids: g.ids, ad: g.ad || {}, gu: g.gu || [] }; return memoPub.v; }
  if (rapido) return null;
  const v = { ids: idsPublicables(p, adPareja), ad: adaptacionesDe(p), gu: variantesDe(p) };
  memoPub.k = k; memoPub.v = v;
  guardarCalculo('pub', { k, ...v });
  return v;
}
function mioDe(semana, x = leer()) { return x.mio && x.mio.semana === semana ? x.mio : { semana, vuelta: 0, no: [] }; }
// La huella del menú común que sirve este móvil esta semana ('' si sirve el suyo): la pareja la compara con la suya.
const servido = (S, semana) => { const m = S && S.nutricion && S.nutricion.menu; return m && m.semana === semana && m.juntos ? m.juntos.h : ''; };
// Las raciones que publicaría una persona sin el riñón ni la relación difícil con la comida, con su mismo perfil y los
// mismos platos (memorizado: solo cambia con el menú o el perfil).
const memoSinCuidado = { k: null, v: null };
function racionesSinCuidadoDe(S, menu) {
  const n = { ...S.nutricion, renal: false, tca: false, menu: null };
  const objetivo = objetivosDiarios(datosNutricion({ ...S, nutricion: n }));
  const ctx = objetivo.ok ? { objetivo, nutricion: n, semana: menu.semana, semilla: 0, anteriores: [] } : null;
  const k = huella([JSON.stringify(menu.dias.map(dd => Object.values(dd).map(cm => cm.platos.map(x => x.r)))), menu.juntos && menu.juntos.h, JSON.stringify(objetivo), JSON.stringify(n)]);
  if (memoSinCuidado.k !== k) { memoSinCuidado.k = k; memoSinCuidado.v = racionesSinCuidado(menu, ctx); }
  return memoSinCuidado.v;
}
export function miPublicacion(S, semana = semanaISO(), op = {}) {
  if (!menuJuntosPosible(S) || menuJuntosApagado()) return undefined;
  const d = misDatos(S, op);
  if (!d) return null;
  const m = mioDe(semana);
  const menu = S.nutricion.menu;
  // C-NUT-JUNTOS-11: con el riñón o la relación difícil con la comida, las raciones de una persona sin ese cuidado
  // con los mismos platos y su mismo perfil (nunca nada calculado con el cuidado).
  const n = S.nutricion;
  const r = !menu || menu.semana !== semana ? null : n.renal === true || n.tca === true ? racionesSinCuidadoDe(S, menu) : racionesDe(menu);
  // C-NUT-JUNTOS-12: qué cenas de esta semana deben ser aptas para tupper (solo eso: ni el motivo, ni los días que
  // puede cenar fuera, ni cada cuánto).
  return publicacion({ semana, ids: d.ids, ad: d.ad, gu: d.gu, vuelta: m.vuelta || 0, no: m.no || [], h: servido(S, semana), ia: m.ia || null, r, t: mascaraTupper(n, semana) });
}

// ── Lo que llega de la pareja ──
// valor: lo que publicó (undefined: su documento no lleva menú, p. ej. lo tiene desactivado o no usa Comida; null:
// no hay pareja o hace semanas que no abre la app). Uno de otra versión se apunta para decirlo.
function recibir(valor) {
  const J = leerJuntos(), par = parDe(J);
  const doc = valor == null ? null : normalizarMenuJuntos(valor) ? valor : null;
  // Un documento de menú que no se entiende (de otra versión, o con algo que esta app no aceptaría) no se mezcla:
  // cada uno su menú, y se dice como versión distinta.
  const version = !doc && (otraVersion(valor) || (!!valor && typeof valor === 'object' && Number.isInteger(valor.v)));
  const antes = leer();
  const igual = antes.par === par && JSON.stringify(antes.suyo ? antes.suyo.doc : null) === JSON.stringify(doc)
    && !!antes.sinMenu === (valor === undefined) && !!antes.version === version;
  if (igual) return;
  tocar(x => {
    x.par = par;
    x.suyo = doc ? { doc, t: Date.now() } : null;
    if (valor === undefined) x.sinMenu = true; else delete x.sinMenu;
    if (version) x.version = true; else delete x.version;
  });
}
anexoJuntos('menu', { publicar: (S, semana) => miPublicacion(S, semana), recibir, pendiente: S => menuPendiente(S) });
escucharJuntos(() => avisar()); // emparejar, dejarlo, un fallo de red…

// ── Los platos comunes que tocan ahora (C-NUT-JUNTOS-3) ──
// null si no aplica (sin pareja, desactivado o sin Comida). Si no, lo de resolverComun (estado 'ok' con `comun`, o
// 'esperando', 'sinMenu', 'version', 'pocos', 'nocuadra', 'rechazado'). Es lo que miran todas las pantallas al
// pintarse: se memoriza y se guarda (con una clave de todo lo que lo decide: el recetario, la semana, la semilla y lo
// publicado por los dos) para no repetirlo en cada arranque. Con `rapido` (la línea de Hoy, en el arranque), si no
// está calculado devuelve undefined y lo calcula después (y avisa).
const memo = { k: '', r: null };
let tCalculo = null;
const sinH = d => (d && typeof d === 'object' ? { ...d, h: '', r: undefined } : d); // lo servido (y sus raciones) no cambia la resolución
export function comunDeseado(S, semana = semanaISO(), { rapido = false } = {}) {
  if (!menuJuntosPosible(S) || menuJuntosApagado()) return null;
  const J = leerJuntos(), x = leer();
  if (x.par === parDe(J) && x.version) return { estado: 'version' };
  const suyo = x.par === parDe(J) && x.suyo ? x.suyo.doc : null;
  if (!suyo) return { estado: x.par === parDe(J) && x.sinMenu ? 'sinMenu' : 'esperando' };
  const mia = miPublicacion(S, semana, { rapido });
  const semilla = semillaPareja(J);
  if (mia === null) return aplazar();
  const k = huella([recetario(), semana, semilla, sinH(mia), sinH(suyo)]);
  if (memo.k === k) return memo.r;
  if (x.res && x.res.k === k && x.res.r) { memo.k = k; memo.r = x.res.r; return memo.r; }
  if (rapido) return aplazar();
  memo.k = k; memo.r = resolverComun(mia, suyo, semana, semilla);
  guardarCalculo('res', { k, r: memo.r });
  return memo.r;
}
function aplazar() {
  if (!tCalculo) tCalculo = setTimeout(() => { tCalculo = null; avisar(); }, 0); // quien escucha lo calcula
  return undefined;
}
// ¿El menú guardado no es el que toca? (común con otros platos, común sin tocar o propio teniendo que ser común)
// Con `rapido`, si aún no se sabe, se da por bueno (se mira enseguida, fuera del arranque).
export function desajusteJuntos(S, menu, { rapido = false } = {}) {
  if (!menu) return false;
  const r = comunDeseado(S, menu.semana, { rapido });
  if (r === undefined) return false;
  const quiere = r && r.estado === 'ok' ? r.comun.huella : '';
  return quiere !== (menu.juntos ? menu.juntos.h : '');
}

// ── Lo que cambia este móvil ──
// Sus platos comunes no pasan su validador: los rechaza (los dos pasan a la siguiente opción o a su menú propio).
export function rechazar(h, semana = semanaISO()) {
  tocar(x => { const m = mioDe(semana, x); x.mio = { ...m, no: [...new Set([...(m.no || []), h])].slice(-12) }; });
  pedirSync();
}
// «Otro menú» con el menú compartido: otra vuelta para los dos (manda la mayor de las dos; como mucho MAX_VUELTA).
export function otraVuelta(semana = semanaISO()) {
  const suyo = suyoDe();
  const deEl = suyo && suyo.semana === semana ? suyo.vuelta : 0;
  tocar(y => { const m = mioDe(semana, y); y.mio = { semana, vuelta: Math.min(MAX_VUELTA, Math.max(m.vuelta || 0, deEl) + 1), no: m.no || [] }; });
  pedirSync();
}
// La IA de este móvil eligió la comida y la cena para esta base: se publica y la otra app la adopta.
export function proponer(base, platos, semana = semanaISO()) {
  tocar(x => { const m = mioDe(semana, x); x.mio = { ...m, ia: { base, platos } }; });
  pedirSync();
}

// El menú de esta persona con los platos comunes de ahora (C-NUT-JUNTOS-5): por su validador; si los rechaza, se
// apunta y se prueba la siguiente opción. null: su menú propio. propuesta: lo que propuso su IA para el resto.
export function menuComunPara(S, { semana = semanaISO(), semilla = 0, propuesta = null } = {}) {
  for (let i = 0; i < 4; i++) {
    const r = comunDeseado(S, semana);
    if (!r || r.estado !== 'ok') return null;
    const ctx = contextoMenu(S, { semana, semilla, comunes: r.comunes, ad: r.s, tupperComun: r.tupper || 0 });
    if (!ctx) return null;
    const sinCifras = !!ctx.objetivo.ocultarCifras || ctx.nutricion.tca === true;
    const v = menuDeComun(ctx, r.comun, propuesta, { sinCifras, s: r.s });
    if (v.ok) return { menu: v.menu, objetivo: ctx.objetivo };
    rechazar(r.comun.huella, semana);
  }
  return null;
}

// La lista de la compra conjunta (C-NUT-JUNTOS-11). null: este menú no tiene platos comunes (la lista es solo suya).
// { platos: [{ d, c, i, r, f }] } con las raciones de la pareja en los huecos comunes, o { platos: null } si la pareja
// aún no las ha publicado (otra versión de la app, otro menú común o un documento que no se entiende).
export function racionesDeLaPareja(S, menu) {
  if (!menu || !menu.juntos || !menuJuntosPosible(S) || menuJuntosApagado()) return null;
  const s = suyoDe();
  const platos = s && s.semana === menu.semana && s.r ? racionesPareja(menu, s.r) : null;
  return { platos };
}

// ¿Toma la pareja esta receta con otra variante de gusto? (para el aviso neutro de la receta; C-NUT-JUNTOS-10)
export function varianteDePareja(id) { const s = suyoDe(); return !!(s && s.gu.includes(id)); }

// ¿Falta algo para que el menú común cuadre en los dos móviles? (el seguimiento de C-JUNTOS-9 sigue mientras tanto)
// «Esperando» con la pareja ya vista (su documento con el menú aún no ha llegado), «preparando» (el menú de este móvil
// aún no es el común que toca) y «actualizando» (la pareja aún no sirve el mismo menú común). Con `rapido`: nunca
// calcula aquí (si falta el cálculo, se hará enseguida y cuenta como pendiente).
export function menuPendiente(S, semana = semanaISO()) {
  if (!menuJuntosPosible(S) || menuJuntosApagado()) return false;
  const J = leerJuntos();
  if (!J.vistoPareja || J.salio || J.viejo) return false;
  const menu = S.nutricion.menu;
  if (!menu || menu.semana !== semana) return false; // aún sin menú de esta semana: se hará al abrir Comida u Hoy
  const r = comunDeseado(S, semana, { rapido: true });
  if (r === undefined) return true;
  if (!r) return false;
  if (r.estado === 'esperando') return true;
  if (r.estado !== 'ok') return false;
  if (!menu.juntos || menu.juntos.h !== r.comun.huella) return true;
  const suyo = suyoDe();
  return !suyo || suyo.semana !== semana || suyo.h !== menu.juntos.h;
}

// ── Para la pantalla (una línea discreta) ──
// null: no se enseña nada (sin pareja, sin Comida o en la libre). Si no: { apagado } o { estado, texto }. «Las mismas
// para los dos» solo si el móvil de la pareja dice que sirve el mismo menú común (C-NUT-JUNTOS-6).
export function lineaJuntos(S, menu) {
  if (!menuJuntosPosible(S)) return null;
  if (menuJuntosApagado()) return { apagado: true, texto: 'Menú compartido con tu pareja: desactivado. Cada uno tiene su menú.' };
  const r = comunDeseado(S, menu ? menu.semana : semanaISO());
  const J = leerJuntos();
  if (menu && menu.juntos && r && r.estado === 'ok' && r.comun.huella === menu.juntos.h) {
    const suyo = suyoDe();
    const red = J.error ? ' No he podido hablar ahora con su móvil: sigue el último menú común.' : '';
    if (!suyo || suyo.semana !== menu.semana || suyo.h !== menu.juntos.h) {
      return { estado: 'actualizando', texto: `Menú compartido con tu pareja: actualizando con el móvil de tu pareja…${red}` };
    }
    return { estado: 'ok', texto: `Menú compartido con tu pareja: la comida y la cena son las mismas para los dos${menu.juntos.ia ? ', elegidas por la IA' : ''}, cada uno con sus raciones.${red}` };
  }
  const textos = {
    ok: 'Menú compartido con tu pareja: preparando la comida y la cena de los dos.',
    esperando: 'Menú compartido con tu pareja: esperando a que abra Comida con el mismo código. Mientras, tienes tu menú.',
    sinMenu: 'Menú compartido con tu pareja: ahora no comparte su menú. Cada uno tiene el suyo.',
    version: 'Menú compartido con tu pareja: tenéis versiones distintas de la app; actualizad las dos. Mientras, cada uno tiene su menú.',
    pocos: 'Menú compartido con tu pareja: esta semana hay pocos platos que os valgan a los dos (hacen falta al menos 14). Cada uno tiene su menú.',
    nocuadra: 'Menú compartido con tu pareja: con los platos que os valen a los dos no sale una semana con las raciones recomendadas. Cada uno tiene su menú.',
    rechazado: 'Menú compartido con tu pareja: esta semana no hay un menú común que encaje con los dos. Cada uno tiene su menú.',
  };
  return { estado: r ? r.estado : 'esperando', texto: textos[r ? r.estado : 'esperando'] || textos.esperando };
}
