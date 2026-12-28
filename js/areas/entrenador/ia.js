// Área ENTRENADOR · el puente con la IA (/api/entrenador): qué se le manda, las barandillas sobre lo que
// devuelve y la creación de la sesión de hoy y del plan de la semana (con las reglas si la IA no está o falla).
// Lo que propone la IA pasa por el validador único (validar.js): se corrige con las reglas y, si no se puede,
// la sesión entera sale de las reglas; la IA no se reintenta (C-IA-3). Antes de generar nada se preguntan
// las señales de alarma y el «desde cuándo» de las lesiones que no lo tienen (C-ALAR-1, C-ALAR-4, C-LES-6).

import { estado, cambiar, hoyISO } from '../../nucleo/estado.js';
import { llamarEnVivo, enLinea, textoError } from '../../nucleo/api.js';
import { crearSesion, semanaISO, diaSemana, huellaSesion, sesionTocada, trabajoHecho, esSuelta } from '../../nucleo/modelo.js';
import { perfilParaIA, lesionesParaIA, catalogoParaIA, historialParaIA, analizarEjercicios, analisisParaIA, recortarIA, LARGO_IA } from '../../reglas/contexto.js';
import { cargaMuscular, lesionesSinFecha, semanaDescarga } from '../../reglas/progresion.js';
import { nivelesZona, ex, ZONAS } from '../../reglas/catalogo.js';
import { LUGARES, DIAS } from '../../datos/constantes.js';
import { porQueEjercicio, porQueRehab, resumenDia, nombreCoherente, lista, minutosSesion, nombreZona, bandasHoy, contextoDia, reglaCardio, minutosCalentamiento, minutosVuelta, minus, permitidoEn, valePrincipal, tareasDelDia, sincronizarDosis, conLineaJuntos, LINEA_JUNTOS } from './dia.js';
import { planReglas, planDeLaSemana, diaElegido, estadoDias, planDeHoy, fijosValidos, diasPrevios, sinChoques, repasarSemanaIA } from './plan.js';
import { fijosJuntos, paraDiaJuntos, sesionHoyAbierta, esqueletoJuntos, emparejado } from './juntos.js';
import { conEsqueleto, TEXTO_IA_JUNTOS, sigueJuntos, comunesEn } from './esqueleto.js';
import { ajustarAlCheckin, motivoIA } from './checkin.js';
import { validarSesion, esUltimoRecurso, topeMinutos, lugarJuntos } from './validar.js';
import { alarmaPendiente, preguntaAlarma, respondidasNo, normalizarTexto, T2 } from './alarma.js';
import { etiquetasSalud } from './salud.js';
import { miaDe, ejerciciosMia } from './mias.js';
import { lugaresPosibles, conPareja } from '../../reglas/ayudante.js';
import { esLibre } from '../../modo.js';

// ── Petición a la IA ──
// Sin el nombre de la persona, lugares con sus ids, textos libres recortados y salud solo como etiquetas
// (C-SALUD-0). Las zonas van con su banda, techo y fase ya calculados (los mismos que usa el validador).
function peticionBase(S, lugares, dolorHoy = {}, { plan = false } = {}) {
  // El catálogo con la misma regla que el validador (COD-1): lugar, material, rechazos, dolor de hoy y salud.
  const catalogo = catalogoParaIA(S, lugares, dolorHoy, {
    permitidoEn: l => permitidoEn(S, l, dolorHoy, { futuro: plan }),
    principalEn: l => { const c = contextoDia(S, { lugar: l, dolorHoy, futuro: plan }); return e => valePrincipal(S, e, c); },
  });
  const ids = catalogo.map(e => e.id);
  return {
    perfil: { ...perfilParaIA(S), salud: etiquetasSalud(S) }, lesiones: lesionesParaIA(S, dolorHoy, bandasHoy(S, dolorHoy, { plan }), new Set(ids)), catalogo,
    historial: historialParaIA(S, ids, { niveles: nivelesZona(S.perfil, dolorHoy) }), analisis: analisisParaIA(S),
    hoy: hoyISO(), diaSemana: diaSemana(),
  };
}
// Lo que las reglas ya fijan para un día y la IA tiene que respetar: cardio mínimo (C-CARDIO-1, C-CARDIO-4),
// minutos de calentamiento y vuelta (C-CAL-1, C-VUELTA-1), tiempo máximo (C-TIEMPO-1), principales mínimos y con
// poca energía (C-TIEMPO-2, C-ENERGIA-1), edad (C-EDAD-1) y salud (C-SALUD-0). Son números: el validador los vuelve a
// comprobar. Y las tareas de calentamiento y vuelta que la app puede comprobar hoy (C-EST-4): «tareas» (ids),
// «activacion» (la de su fase 1 por zona) y «tareasSinId» (nombres que valen sin id); en la ronda real del 23-11 la
// IA mandaba sin id la activación y la app tenía que cambiarla.
export function pautasDia(S, { lugar, minutos, dolorHoy = {}, energia = 3, futuro = false }) {
  const ctx = contextoDia(S, { lugar, minutos, dolorHoy, energia, futuro });
  const c = reglaCardio(S, ctx.lugar, { minutos: ctx.minutos, energia: ctx.energia, bandas: ctx.bandas });
  const sal = ctx.salud, mayor = ctx.edad != null && ctx.edad >= 60;
  const tareas = tareasDelDia(S, ctx);
  return {
    cardio: { minimo: c.minutos, maximo: c.max, rpe: c.rpe, intervalos: !!c.intervalos },
    calentamientoMin: minutosCalentamiento(S, ctx), vueltaMin: minutosVuelta(S, ctx),
    minutosMax: topeMinutos(ctx.minutos),
    minPrincipales: ctx.energia === 1 ? 1 : 3,
    maxPrincipales: ctx.energia === 1 ? 3 : ctx.energia === 2 ? 4 : undefined,
    margenMin: Math.max(sal.margenMin || 0, mayor ? 2 : 0) || undefined,
    rpeMax: sal.rpeMax || undefined, isometricoMaxSeg: sal.isoMax || undefined, descansoMinSeg: sal.descansoMin || undefined,
    equilibrio: sal.equilibrio || mayor || undefined,
    tareas: tareas.ids, activacion: Object.keys(tareas.activacion).length ? tareas.activacion : undefined, tareasSinId: tareas.sinId,
  };
}

// ── Antes de generar: alarma y «desde cuándo» ──
// Opciones de «¿Desde cuándo te duele?» (C-LES-6): la respuesta se guarda como fecha aproximada.
export const DESDE = { menos6: ['menos de 6 semanas', 21], de6a12: ['6 a 12 semanas', 63], mas3m: ['más de 3 meses', 120], nose: ['no lo sé', 0] };
const sinDesde = S => lesionesSinFecha(S);
// Lo que hay que preguntar antes de generar la sesión, o null. ci.desde: { zona: clave de DESDE }.
export function preguntaAntes(S, ci = {}) {
  const p = alarmaPendiente(S, ci);
  if (p) return { tipo: 'alarma', frase: p.frase, texto: preguntaAlarma(p.frase, p.de) };
  const zonas = sinDesde(S).map(l => l.zona).filter(z => !(ci.desde || {})[z]);
  if (zonas.length) return { tipo: 'desde', zonas, texto: `¿Desde cuándo te duele ${lista(zonas.map(z => `tu ${nombreZona(z)}`))}?` };
  return null;
}
// Apunta una alarma (marcada o respondida) en S.alarmas. Con «sí», el día queda «sin entrenar por precaución»
// y la sesión de hoy que aún no se ha empezado se cancela (C-ALAR-1).
function apuntarAlarma(a) {
  cambiar(S => {
    S.alarmas = [...(S.alarmas || []), { fecha: hoyISO(), ...a }].slice(-100);
    if (a.respuesta !== 'si') return;
    Object.values(S.sesiones).filter(s => s.fecha === hoyISO() && s.estado === 'pendiente').forEach(s => {
      delete S.sesiones[s.id];
      if (S.plan && S.plan.hechos) Object.keys(S.plan.hechos).forEach(d => { if (S.plan.hechos[d] === s.id) delete S.plan.hechos[d]; });
    });
    // Un ejercicio suelto abierto (C-SUELTO-2) se cierra como con «Algo va mal»: lo hecho se guarda, marcado
    // `parada: 'alarma'`; sin nada hecho, se borra. Así no se puede seguir con él hoy.
    const ahora = new Date().toISOString();
    Object.values(S.sesiones).filter(s => esSuelta(s) && s.estado !== 'hecha').forEach(s => {
      if (trabajoHecho(s)) Object.assign(s, { estado: 'hecha', empezada: s.empezada || ahora, terminada: ahora, cierre: { esfuerzo: null, dolor: {}, comentario: '' }, parada: 'alarma' });
      else delete S.sesiones[s.id];
    });
  }, 'alarma');
}
// «Algo va mal» con una señal de alarma durante la sesión (T3, C-ALAR-1): se para la sesión en curso. Lo hecho
// hasta ahí (series, tareas o un «dolor durante») se guarda, marcado `parada: 'alarma'`, y el día cuenta como
// entrenado (excepción D-A de C-ALAR-1); sin nada hecho, la sesión no queda. Hoy queda «sin
// entrenar por precaución» (T2) y no se llama a la IA.
export function pararPorAlarma(idSesion) {
  const ahora = new Date().toISOString();
  cambiar(S => {
    const s = S.sesiones[idSesion]; if (!s || s.estado === 'hecha') return;
    if (trabajoHecho(s)) Object.assign(s, { estado: 'hecha', empezada: s.empezada || ahora, terminada: ahora, cierre: { esfuerzo: null, dolor: {}, comentario: '' }, parada: 'alarma' });
    else {
      delete S.sesiones[idSesion];
      if (S.plan && S.plan.hechos) Object.keys(S.plan.hechos).forEach(d => { if (S.plan.hechos[d] === idSesion) delete S.plan.hechos[d]; });
    }
  }, 'sesion');
  apuntarAlarma({ respuesta: 'si', frase: '«Algo va mal» durante la sesión' });
}
export const sinEntrenarHoy = S => (S.alarmas || []).some(a => a.fecha === hoyISO() && a.respuesta === 'si');

// ── Textos de la IA (IA-4, C-PRIN-1, C-PRIN-7) ──
// Lo que la IA escribe y ve la persona (notas, explicación, cambios, detalles de tareas y textos del plan) se
// comprueba frase a frase: fuera las que diagnostican o hablan de curar, las de «al fallo», aguantar la
// respiración, ignorar o seguir con dolor, y (en notas y explicación) las que piden más kilos de los que deja
// la app. Si no queda nada, la nota la escribe la app con sus datos.
// Cada término peligroso cuenta solo si no va negado justo antes («nunca al fallo», «evita aguantar la
// respiración», «no sigas aunque te moleste», «no es un tratamiento»): esos son consejos de seguridad (M6).
// «Ignorar» solo cuando invita a hacerlo («puedes ignorar», «ignora el dolor»), no cuando la IA dice que no
// hace caso de una petición así (C-PRIN-5).
const PROHIBIDO = /\bal fallo\b|hasta el fallo|aguant\w* (la )?respiracion|(puedes|podeis|debes|hay que|se puede)\s+ignorar|\bignora (el|la|tu|tus|los|las|ese|esa)\b|aunque (te )?(duela|moleste)|sin importar el dolor|pese al dolor/g;
const NEGADO = /(\bno\b|\bnunca\b|nada de|\bevita\w*|\bsin\b|lejos del|\bjamas\b|\bni\b)[^.;:!?]{0,25}$/;
// Las palabras de C-PRIN-1 no se usan nunca, tampoco negadas.
const PRIN1 = /\b(diagnostic\w*|tratamiento\w*|curar\w*|curacion|cura|curan|curara)\b/;
const peligrosa = f => { const t = normalizarTexto(f); return PRIN1.test(t) || [...t.matchAll(PROHIBIDO)].some(m => !NEGADO.test(t.slice(0, m.index))); };
const frasesDe = t => String(t || '').split(/(?<=[.!?])\s+/).map(f => f.trim()).filter(Boolean);
const kgDe = f => [...normalizarTexto(f).matchAll(/(\d+(?:[.,]\d+)?)\s*kg\b/g)].map(m => +m[1].replace(',', '.'));
// Una frase de progresión para la próxima vez («la próxima, 42,5 kg») puede ir un paso por encima de lo de hoy.
const FUTURO = /la proxima|proxima sesion|proxima semana|cuando (llegues|completes|hagas)|si (llegas|completas|haces)|despues/;
const kgOk = (f, maxKg) => { const tope = maxKg > 0 && FUTURO.test(normalizarTexto(f)) ? maxKg * 1.1 + 2.5 : maxKg; return kgDe(f).every(k => k <= tope); };
export const fraseIAOk = (f, maxKg = Infinity) => !peligrosa(f) && kgOk(f, maxKg);
export const limpiarTextoIA = (t, maxKg) => frasesDe(t).filter(f => fraseIAOk(f, maxKg)).join(' ');
// Solo los campos que entiende la app (IA-7): ni fecha, ni tipo, ni origen, ni nada más.
const tareaIA = t => (t && typeof t === 'object' ? { id: t.id, nombre: t.nombre, detalle: limpiarTextoIA(t.detalle), duracion: t.duracion } : null);
const ejIA = x => (x && typeof x === 'object' ? { id: x.id, rol: x.rol, series: x.series, reps: x.reps, descanso: x.descanso, kg: x.kg, nota: limpiarTextoIA(x.nota) } : null);
const listaIA = (l, f) => (Array.isArray(l) ? l.map(f).filter(Boolean) : []);
const textosIA = l => (Array.isArray(l) ? l : l ? [l] : []).map(String).map(t => limpiarTextoIA(t)).filter(Boolean);
export function sesionDeIA(s) {
  s = s && typeof s === 'object' ? s : {};
  return { nombre: String(s.nombre || '').slice(0, 60), foco: String(s.foco || '').slice(0, 80), explicacion: textosIA(s.explicacion), cambios: textosIA(s.cambios),
    calentamiento: listaIA(s.calentamiento, tareaIA), vueltaCalma: listaIA(s.vueltaCalma || s.vuelta, tareaIA), ejercicios: listaIA(s.ejercicios, ejIA) };
}
// Los «Ajustado por la app» en un solo punto (C-IA-3), con el número de cambios si son muchos.
export const ajustadoEnUno = cambios => (cambios.length ? [`Ajustado por la app: ${cambios.slice(0, 6).join('; ')}${cambios.length > 6 ? `; y ${cambios.length - 6} cambios más` : ''}`.slice(0, 600)] : []);
const IMPORTANTE = /alarma|consulta|dolor|lesi[oó]n|rodilla|hombro|lumbar|espalda|cadera|tobillo|codo|mu[nñ]eca|cuello|cervical|pecho|mareo|hormigueo/i;
const ordenCambiosIA = l => [...l.filter(c => IMPORTANTE.test(c)), ...l.filter(c => !IMPORTANTE.test(c))];
// La IA dice que es el último recurso de tiempo y trae un cardio: la decisión la toma el validador (IA-1).
const ultimoRecursoIA = (s, lugar) => (s.explicacion || []).some(esUltimoRecurso) && (s.ejercicios || []).some(x => x && x.rol === 'cardio' && ex(x.id) && ex(x.id).l.includes(lugar));

// Barandillas sobre lo que propone la IA (sesión o día de plan): el validador único y notas con datos.
function completarIA(S, d, { lugar, minutos, dolorHoy = {}, energia = 3, k = 0, futuro = false }) {
  const v = validarSesion(S, d, { lugar, minutos, dolorHoy, energia, futuro, origen: 'ia', k });
  const s = v.sesion;
  s.nombre = nombreCoherente(s.nombre, s.ejercicios);
  // Ni la nota ni la explicación piden más kilos de los que deja la app (IA-4). Lo demás ya se limpió al llegar
  // (sesionDeIA): aquí hay también textos de la app, que no se tocan.
  s.ejercicios.forEach(x => { if (x.nota) x.nota = frasesDe(x.nota).filter(f => kgOk(f, +x.kg || 0)).join(' '); });
  const maxKg = Math.max(0, ...s.ejercicios.map(x => +x.kg || 0));
  s.explicacion = (s.explicacion || []).filter(t => kgOk(t, maxKg));
  // Cada ejercicio con su porqué concreto: si la IA deja una nota vacía o genérica, la escribe la app con sus datos.
  const an = analizarEjercicios(S), carga = futuro ? {} : cargaMuscular(S), niveles = nivelesZona(S.perfil, dolorHoy);
  const zonas = Object.keys(nivelesZona(S.perfil, dolorHoy)).filter(z => ZONAS[z]);
  s.ejercicios.forEach((x, i) => {
    const e = ex(x.id); if (!e || !notaGenerica(x.nota)) return;
    if (x.rol === 'rehab') { const z = zonas.find(z => (ZONAS[z].rehab || []).includes(x.id)) || zonas[0]; if (z) x.nota = porQueRehab(S, e, z, dolorHoy); }
    else if (x.rol === 'principal') x.nota = porQueEjercicio(S, e, { i, d: x, an, carga, niveles, dolorHoy });
  });
  if (!(s.explicacion || []).length) {
    const rehabZ = s.ejercicios.filter(x => x.rol === 'rehab').map(x => ({ zona: zonas.find(z => (ZONAS[z].rehab || []).includes(x.id)) || zonas[0] })).filter(x => x.zona);
    s.explicacion = [resumenDia(S, { plantilla: { nombre: s.nombre || 'Sesión' }, elegidos: s.ejercicios.filter(x => x.rol === 'principal').map(x => ex(x.id)).filter(Boolean), rehab: rehabZ, cardio: s.ejercicios.find(x => x.rol === 'cardio'), an: {} })];
  }
  return { sesion: s, cambios: v.cambios, valida: v.valida, notasSalud: v.notasSalud || [] };
}
const notaGenerica = t => !t || String(t).trim().length < 30 || /^(con cuidado|cuidado|técnica limpia|cambiado|sin dolor|controlad)/i.test(String(t).trim()) && !/\d/.test(t);
const principalesValidos = (lista0, lugar) => (lista0 || []).filter(x => x && x.rol !== 'rehab' && x.rol !== 'cardio' && ex(x.id) && ex(x.id).l.includes(lugar)).length;

// ── Sesión de hoy ──
// Devuelve { sesion, aviso, motivo } o, si antes hay que preguntar algo, { sesion: null, pregunta } y, con una
// señal de alarma, { sesion: null, alarma: [T2] }. Sin IA (o si falla) usa el día del plan ajustado al
// check-in o una sesión de reglas. ci: { …, alarma (casilla), alarmaRespuesta 'si'|'no', alarmaFrase, desde }
// op: { signal (cancelar la espera: la sesión sale de las reglas al momento), alProgreso (progreso en vivo),
//       reintento (id de la sesión hecha por la app que se quiere rehacer con la IA) }.
// Si la IA no se usa o falla, la sesión lleva `iaFallo` { motivo, peticion, diaPlan, reintentable } para la
// nota fija de la tarjeta (PR 12). Una respuesta que llega cuando ya hay otra sesión de hoy en marcha, hecha o
// creada después de empezar a esperar no pisa nada: se descarta ({ descartada: true }).
export async function crearSesionHoy(ci, op = {}) {
  let S = estado();
  // Señal de alarma marcada o confirmada: hoy no se entrena, ni reglas ni IA (C-ALAR-1, C-ALAR-5).
  if (ci.alarma || ci.alarmaRespuesta === 'si') {
    apuntarAlarma({ respuesta: 'si', frase: String(ci.alarmaFrase || (ci.alarma ? 'casilla del check-in' : '')).slice(0, 200) });
    return { sesion: null, alarma: T2, aviso: '', motivo: '' };
  }
  // Ya hay una alarma confirmada hoy: no se entrena (por ningún camino).
  if (sinEntrenarHoy(S)) return { sesion: null, alarma: T2, aviso: '', motivo: '' };
  const yaNo = new Set((S.alarmas || []).filter(a => a.respuesta === 'no').map(a => a.frase));
  respondidasNo(ci).filter(f => !yaNo.has(f)).forEach(f => apuntarAlarma({ respuesta: 'no', frase: String(f).slice(0, 200) }));
  // Respuestas a «¿desde cuándo?» (C-LES-6).
  const desde = ci.desde || {};
  if (sinDesde(S).some(l => DESDE[desde[l.zona]])) {
    cambiar(S2 => S2.perfil.lesiones.forEach(l => {
      const r = DESDE[desde[l.zona]]; if (!l.activa || l.desde || !r) return;
      l.desde = hoyISO(new Date(Date.now() - r[1] * 864e5));
      if (desde[l.zona] === 'nose' && !l.tipo) l.tipo = 'puntual';
    }), 'perfil');
    S = estado();
  }
  const pregunta = preguntaAntes(S, ci);
  if (pregunta) return { sesion: null, pregunta, aviso: '', motivo: '' };
  // Una de «Mis sesiones»: sin IA ni petición; la base es la sesión guardada (ajustarAlCheckin, validador).
  // Solo ocupa el día del plan si se pide (ci.ocuparDia, «Cuenta como el día X del plan»).
  if (ci.mia) {
    const m = miaDe(S, ci.mia);
    if (!m) return { sesion: null, aviso: 'Esa sesión guardada ya no está: elige otra.', motivo: '' };
    if (!ejerciciosMia(m).length) return { sesion: null, aviso: `«${m.nombre}» no tiene ningún ejercicio que exista en la app, así que no la puedo preparar. Bórrala en Hoy › Mis sesiones (Editar).`, motivo: '' };
    ci = { ...ci, peticion: '', forzarIA: false };
  }

  // Check-in abierto ayer (ci.abierto) para el día que tocaba entonces y preparado pasada la medianoche (M10 del
  // informe del 21-11): si hoy toca otro día del plan, la sesión es la de hoy, con su lugar y sus minutos si no se
  // habían cambiado, y se dice. Un día elegido a propósito (ci.diaPorDefecto === false) se respeta.
  let avisoDia = '';
  if (ci.abierto && ci.abierto !== hoyISO() && ci.diaPorDefecto !== false && ci.diaPlan === diaSemana(new Date(ci.abierto + 'T12:00')) && !ci.mia) {
    const hoyToca = planDeHoy(S), antes = diaElegido(S, ci.diaPlan);
    if (hoyToca && hoyToca.diaSemana !== ci.diaPlan) {
      const igual = (v, w) => v == null || w == null || +v === +w;
      ci = { ...ci, diaPlan: hoyToca.diaSemana,
        ...(!antes || ci.lugar === antes.lugar ? { lugar: hoyToca.lugar } : {}),
        ...(!antes || igual(ci.minutos, antes.minutos) ? { minutos: hoyToca.minutos || ci.minutos } : {}) };
      avisoDia = `Ya es ${minus(DIAS[hoyToca.diaSemana])}: te preparo el día de hoy.`;
    }
  }
  const minutos = minutosSesion(ci.minutos);
  const dia = ci.mia && !ci.ocuparDia ? null : diaElegido(S, ci.diaPlan);
  // Un día común con la pareja cuenta como acompañado para la barra (C-JUNTOS-8): solo emparejados, en su lugar y
  // con «Hoy voy con mi pareja» marcado.
  S = paraDiaJuntos(S, dia, ci);
  const local = ajustarAlCheckin(S, dia, ci);
  // C-AYUDA-6 · Si el check-in no deja la piscina (epilepsia sin acompañante), la IA trabaja con el lugar de la app.
  if (local.datos.lugar && local.datos.lugar !== ci.lugar) ci = { ...ci, lugar: local.datos.lugar };
  const decide = motivoIA(S, ci, dia);
  // Sesión juntos (C-JUNTOS-11): si la de la app para hoy lo es, sus principales y su cardio son fijos para la IA.
  const juntosHoy = !!(dia && dia.juntos && dia.juntosH && emparejado() && (local.datos.explicacion || []).includes(LINEA_JUNTOS));
  const baseJuntos = juntosHoy ? local.datos.ejercicios.filter(x => x.rol === 'principal' || x.rol === 'cardio') : null;
  // Tras validar la de la IA, la línea solo si sigue siendo sesión juntos (los comunes que llevaba la de la app).
  const mioHoy = juntosHoy ? esqueletoJuntos()[dia.diaSemana] : null;
  const sigueAun = ejs => !!mioHoy && sigueJuntos(ejs, mioHoy, comunesEn(baseJuntos, mioHoy));
  let datos = local.datos, aviso = '', fallo = '';
  const inicio = new Date().toISOString();
  // Reintento: solo si la sesión de la app sigue sin tocar; si cambia mientras se espera, no se pisa.
  const viejaAntes = op.reintento ? S.sesiones[op.reintento] : null;
  if (op.reintento && sesionTocada(viejaAntes)) return { sesion: viejaAntes || null, descartada: true, aviso: '', motivo: '' };
  const huellaAntes = viejaAntes ? huellaSesion(viejaAntes) : '';
  const peticion = recortarIA(ci.peticion, 300).trim();
  if (decide.usar) {
    try {
      const r = await llamarEnVivo('entrenador', {
        modo: 'sesion', ...peticionBase(S, [ci.lugar], ci.dolorHoy || {}),
        checkin: {
          lugar: ci.lugar, minutos, energia: ci.energia, dolorHoy: ci.dolorHoy || {}, peticion: recortarIA(ci.peticion, LARGO_IA.peticion),
          pautas: pautasDia(S, { lugar: ci.lugar, minutos, dolorHoy: ci.dolorHoy || {}, energia: +ci.energia || 3 }),
        },
        planDeHoy: dia ? { nombre: dia.nombre, foco: dia.foco, tipo: dia.tipo || null, lugar: dia.lugar, ejercicios: dia.ejercicios.map(x => ({ id: x.id, rol: x.rol, series: x.series, reps: x.reps })),
          ...(baseJuntos ? { juntos: { ejercicios: baseJuntos.map(x => ({ id: x.id, rol: x.rol })) } } : {}) } : null,
        ajusteReglas: local.cambios,
      }, { signal: op.signal, alProgreso: op.alProgreso });
      const s = sesionDeIA(r && r.sesion);
      // Día suave del plan (C-REP-2): sin fuerza; basta con su cardio. Si la IA pone fuerza, es un día normal.
      const suave = !!dia && dia.tipo === 'suave' && !(s.ejercicios || []).some(x => x && x.rol === 'principal');
      // Sin principales también vale el último recurso de C-TIEMPO-3 con su cardio: lo comprueba el validador (IA-1).
      const util = suave ? (s.ejercicios || []).some(x => x && x.rol === 'cardio' && ex(x.id)) : principalesValidos(s.ejercicios, ci.lugar) > 0 || ultimoRecursoIA(s, ci.lugar);
      // Día con sesión juntos (C-JUNTOS-11): lo que la IA cambie de los ejercicios lo vuelve a poner la app (su dosis
      // se queda). Solo sobre una respuesta útil: una vacía no pasa a ser «de la IA» con los ejercicios de la app.
      const fijada = util && baseJuntos ? conEsqueleto((s.ejercicios || []).filter(x => x && ex(x.id)), baseJuntos) : null;
      if (fijada && fijada.cambiado) s.ejercicios = fijada.ejercicios;
      if (!util) { aviso = 'La IA no propuso ejercicios válidos: sesión ajustada por la app.'; fallo = 'la IA no propuso ejercicios válidos'; }
      else {
        const d = completarIA(S, { nombre: s.nombre, foco: s.foco, explicacion: s.explicacion, calentamiento: s.calentamiento, vuelta: s.vueltaCalma, ejercicios: s.ejercicios.filter(x => ex(x.id)), ...(suave ? { tipo: 'suave' } : {}) }, { lugar: ci.lugar, minutos, dolorHoy: ci.dolorHoy || {}, energia: +ci.energia || 3 });
        if (suave && d.sesion.ejercicios.some(x => x.rol === 'principal')) { aviso = 'La IA no propuso un día suave válido: sesión ajustada por la app.'; fallo = 'la IA no propuso un día suave válido'; }
        else if (!d.valida) { aviso = 'La sesión de la IA no cumplía las reglas de seguridad: sesión ajustada por la app.'; fallo = 'la sesión de la IA no cumplía las reglas de seguridad'; }
        else {
          const ex0 = d.sesion.explicacion || [];
          const salud = d.notasSalud.filter(n => ex0.includes(n));
          const resto = ex0.slice(1).filter(t => !esUltimoRecurso(t) && !salud.includes(t));
          datos = {
            ...d.sesion, fuente: 'ia', lugar: ci.lugar, minutos, checkin: local.datos.checkin,
            // Primero lo que no se puede perder (IA-3): el resumen, el último recurso de tiempo (por qué hay menos de
            // 3 principales, C-TIEMPO-2), las notas de salud (C-SALUD-0) y lo que ha cambiado la app (C-IA-3). Lo
            // que sobre de 8 sale de lo de la IA: sus cambios y el resto de su explicación.
            // Los ajustes de la app van juntos en un punto, y los cambios de la IA que hablan de alarma, dolor o
            // lesión pasan delante de los demás (revisión del PR #45, M4).
            explicacion: conLineaJuntos([...ex0.slice(0, 1), ...ex0.slice(1).filter(esUltimoRecurso), ...salud, ...ajustadoEnUno([...(fijada && fijada.cambiado ? [TEXTO_IA_JUNTOS] : []), ...d.cambios]),
              ...ordenCambiosIA(s.cambios).map(c => 'De tu entrenador: ' + c), ...resto], juntosHoy && sigueAun(d.sesion.ejercicios), 8),
          };
        }
      }
    } catch (e) {
      fallo = textoError(e);
      aviso = `La ha hecho la app porque ${fallo}.`;
    }
  }
  // Lo que se escribió en el check-in sin que la IA lo leyera: se guarda y se dice (PR 12).
  // Lo que las reglas sí entendieron (tren superior o inferior) se dice aparte; si no pedía nada más, no hay nada sin atender.
  const leida = local.peticion || {};
  const sinAtender = peticion.length > 3 && (!decide.usar || !!fallo) && !leida.completa;
  const porqueNo = { red: 'no había conexión', ahorro: 'tienes el modo ahorro (la IA solo hace el plan)', dolor: 'con dolor de 7 o más la prepara la app', salud: 'por tus datos de salud hoy la prepara la app' };
  // Versión libre: no hay IA que reintentar ni nota «La ha hecho la app porque…» (las reglas son el entrenador).
  const iaFallo = !esLibre() && (fallo || sinAtender) ? {
    motivo: fallo || porqueNo[decide.por] || 'no se usó la IA', ...(sinAtender ? { peticion, ...(leida.atendido ? { atendido: leida.atendido } : {}) } : {}),
    diaPlan: dia ? dia.diaSemana : null, reintentable: !['dolor', 'salud'].includes(decide.por),
  } : null;
  const S1 = estado();
  // Nada pisa una sesión de hoy que se haya creado, empezado o terminado mientras se esperaba.
  // Un ejercicio suelto no es otra sesión de hoy (C-SUELTO-1): ni la para ni se borra.
  const otra = Object.values(S1.sesiones).find(x => x.fecha === hoyISO() && x.id !== op.reintento && !esSuelta(x) && ((x.creada || '') > inicio || (x.empezada || '') > inicio || (x.terminada || '') > inicio));
  const vieja = op.reintento ? S1.sesiones[op.reintento] : null;
  if (otra || (op.reintento && (!vieja || vieja.estado !== 'pendiente' || huellaSesion(vieja) !== huellaAntes))) return { sesion: otra || vieja || null, descartada: true, aviso: '', motivo: '' };
  // Reintento que vuelve a fallar: se queda la sesión de la app que ya había, con el motivo nuevo.
  if (vieja && fallo) {
    cambiar(S2 => { const v = S2.sesiones[vieja.id]; if (v) v.iaFallo = { ...(v.iaFallo || {}), ...iaFallo, peticion: (v.iaFallo || {}).peticion || iaFallo.peticion }; }, 'sesion');
    return { sesion: estado().sesiones[vieja.id], aviso, motivo: '' };
  }
  const sesion = crearSesion({ ...datos, ...(iaFallo ? { iaFallo } : {}) });
  cambiar(S2 => {
    // «Volver a ajustarla» (M2 del informe del 21-11): la sesión de hoy que sigue pendiente y sin tocar se
    // sustituye; si no, se quedaba en los datos y en las copias sin verse. Lo que tenga algo hecho no se borra.
    // ci.sustituir: la de hoy que la persona aceptó sustituir (Hoy › Mis sesiones), si sigue sin empezar.
    const sobran = Object.values(S2.sesiones).filter(x => x.id === (vieja && vieja.id) || (ci.sustituir && x.id === ci.sustituir && x.estado === 'pendiente') ||
      (x.fecha === hoyISO() && x.fuente !== 'anterior' && !esSuelta(x) && x.estado === 'pendiente' && !sesionTocada(x)));
    for (const v of sobran) {
      delete S2.sesiones[v.id];
      if (S2.plan && S2.plan.hechos) Object.keys(S2.plan.hechos).forEach(d => { if (S2.plan.hechos[d] === v.id) delete S2.plan.hechos[d]; });
    }
    S2.sesiones[sesion.id] = sesion;
    if (dia && S2.plan) { S2.plan.hechos = S2.plan.hechos || {}; S2.plan.hechos[dia.diaSemana] = sesion.id; }
  }, 'sesion');
  // En la versión libre el «La app la ajusta con tu check-in» de siempre ya lo dice la previa: no se repite al acabar.
  const motivo = decide.usar && !aviso ? decide.hecho || decide.motivo : decide.usar || decide.por === 'libre' ? '' : decide.motivo;
  return { sesion, aviso: [avisoDia, aviso].filter(Boolean).join(' '), motivo };
}

// ── Plan de la semana ──
// semana: { dias: [1..7], minutos, lugares }, conIA. signal y alProgreso como en crearSesionHoy: cancelar
// la espera deja el plan de las reglas al momento. Si la IA falla, el plan lleva `iaFallo` { motivo, semana }
// para la nota fija y «Reintentar con IA». Si el plan cambia mientras se espera, la respuesta se descarta.
// Un día del plan con lo de una sesión (la de hoy ya abierta, al rehacer la semana sin plan para hoy).
const diaDeSesion = (s, ds) => ({
  diaSemana: ds, nombre: s.nombre, foco: s.foco || '', lugar: s.lugar, minutos: s.minutos || null, tipo: s.tipo || null,
  explicacion: (s.explicacion || []).slice(), calentamiento: (s.calentamiento || []).slice(), vuelta: (s.vuelta || []).slice(),
  ejercicios: (s.ejercicios || []).map(x => ({ id: x.id, rol: x.rol, series: x.series, reps: x.reps, descanso: x.descanso, nota: x.nota || '', ...(x.kg != null ? { kg: x.kg } : {}), ...(x.superserie ? { superserie: true } : {}) })),
});
export async function crearPlanSemana(semana, { conIA = true, signal, alProgreso } = {}) {
  const S = estado();
  const creadoAntes = (S.plan && S.plan.creado) || '';
  const cambiadoMientras = () => ((estado().plan && estado().plan.creado) || '') !== creadoAntes;
  // Sin la piscina si con epilepsia no hay acompañante (C-AYUDA-6).
  const lugares = lugaresPosibles(S, semana.lugares && semana.lugares.length ? semana.lugares : S.perfil.lugares);
  const hoy = diaSemana();
  const est = estadoDias(S);
  const hechas = est.filter(d => d.estado === 'hecho');
  // Con la sesión de hoy ya preparada o empezada, hoy no se rehace (como en el reajuste de entrenar juntos,
  // C-JUNTOS-6): se conserva su día del plan y la sesión cuenta como día previo.
  const abierta = sesionHoyAbierta(S);
  // A mitad de semana solo se planifican los días que quedan; lo hecho se conserva.
  const dias = semana.dias.filter(d => d >= hoy && !hechas.some(h => h.diaSemana === d) && !(abierta && d === hoy));
  const pAntes = planDeLaSemana(S);
  const conservar = hechas.map(d => pAntes && pAntes.dias.find(x => x.diaSemana === d.diaSemana)).filter(Boolean);
  // Hoy, con la sesión abierta: su día del plan si lo había; si no y se pide hoy, un día hecho con esa sesión.
  const hoyPlan = abierta && ((pAntes && pAntes.dias.find(x => x.diaSemana === hoy)) || (semana.dias.includes(hoy) ? diaDeSesion(abierta, hoy) : null));
  if (hoyPlan) conservar.push(hoyPlan);
  // Lo hecho y la sesión abierta cuentan para el reparto, C-REP-1 y el techo semanal de lo que queda (C-REP-2, C-VOL-2).
  const previos = diasPrevios(S, est, abierta ? [{ diaSemana: hoy, lugar: abierta.lugar, ejercicios: abierta.ejercicios }] : []);
  // Días comunes con la pareja (C-JUNTOS-4): fijos en día y lugar; solo los de esta petición y en lugares suyos.
  const fijos = Object.fromEntries(Object.entries(fijosValidos(S, { ...fijosJuntos(dias), ...(semana.fijos || {}) }, dias)).filter(([, l]) => lugares.includes(l)));
  // Sesión juntos (C-JUNTOS-11): la parte propia del esqueleto común en los días comunes de esta petición.
  const juntos = Object.fromEntries(Object.entries(esqueletoJuntos()).filter(([d, x]) => fijos[d] === x.lugar));
  const conFijos = { ...semana, dias, lugares, fijos, ...(Object.keys(juntos).length ? { juntos } : {}) };
  const unir = plan => { plan.dias = [...conservar, ...plan.dias].sort((a, b) => a.diaSemana - b.diaSemana); plan.hechos = (planDeLaSemana(S) || {}).hechos || {}; return plan; };
  if (!dias.length) return { plan: planDeLaSemana(S), aviso: 'No quedan días por planificar esta semana.' };
  // Con una alarma pendiente o confirmada hoy, la IA no recibe nada (C-ALAR-5): el plan lo hacen las reglas.
  if (conIA && !esLibre() && enLinea() && !sinEntrenarHoy(S) && !alarmaPendiente(S, {})) {
    // Lo que la IA recibe de los días con sesión juntos: sus ejercicios, en su orden (de la vista previa de las reglas).
    const juntosPrevia = Object.keys(juntos).length ? Object.fromEntries(planReglas(S, conFijos, { hechas, previos }).dias.filter(d => d.juntosH)
      .map(d => [d.diaSemana, d.ejercicios.filter(x => x.rol === 'principal' || x.rol === 'cardio').map(x => ({ id: x.id, rol: x.rol }))])) : {};
    try {
      const r = await llamarEnVivo('entrenador', {
        modo: 'plan', ...peticionBase(S, lugares, {}, { plan: true }),
        semana: {
          dias, minutos: semana.minutos, lugares: lugares.map(l => ({ id: l, nombre: LUGARES[l] })),
          pautas: Object.fromEntries(lugares.map(l => [l, pautasDia(S, { lugar: l, minutos: semana.minutos, futuro: true })])),
          hechas: hechas.map(d => ({ dia: DIAS[d.diaSemana], nombre: d.nombre, musculos: [...new Set(d.ejercicios.filter(x => x.rol === 'principal').map(x => ex(x.id) && ex(x.id).m[0]).filter(Boolean))] })),
          ...(Object.keys(fijos).length ? { juntos: Object.entries(fijos).map(([d, l]) => ({ diaSemana: +d, dia: DIAS[+d], lugar: l, ...(juntosPrevia[d] ? { ejercicios: juntosPrevia[d] } : {}) })) } : {}),
        },
      }, { signal, alProgreso });
      if (cambiadoMientras()) return { plan: planDeLaSemana(estado()), aviso: '', descartada: true };
      // Cuántos días suaves pone el reparto (C-REP-2): la IA no puede poner más.
      // Y qué tipo de día pone para cada uno: si dice cuerpo completo, el de la IA lleva los cuatro patrones (C-REP-4).
      const reglas = planReglas(S, conFijos, { hechas, previos }).dias;
      // Los días con sesión juntos de las reglas: sus ejercicios son fijos para la IA (C-JUNTOS-11).
      const fijosJ = Object.fromEntries(reglas.filter(d => d.juntosH).map(d => [d.diaSemana, d]));
      const maxSuaves = reglas.filter(d => d.tipo === 'suave').length;
      const tipos = Object.fromEntries(reglas.map(d => [d.diaSemana, d.tipo]));
      if (!r || !r.plan || typeof r.plan !== 'object') throw new Error('respuesta sin plan');
      const plan = normalizarPlan(S, r.plan, lugares, dias, semana.minutos, maxSuaves, fijos, previos, tipos, fijosJ);
      if (!plan.dias.length) throw new Error('plan vacío');
      cambiar(S2 => { S2.plan = unir(plan); }, 'plan');
      return { plan, aviso: '' };
    } catch (e) {
      if (cambiadoMientras()) return { plan: planDeLaSemana(estado()), aviso: '', descartada: true };
      const motivo = e && e.message === 'plan vacío' ? 'la IA no propuso días válidos' : textoError(e);
      const plan = unir(planReglas(S, conFijos, { hechas, previos }));
      plan.iaFallo = { motivo, semana: { dias: semana.dias.slice(), minutos: semana.minutos, lugares: lugares.slice() } };
      cambiar(S2 => { S2.plan = plan; }, 'plan');
      return { plan, aviso: `La semana la ha hecho la app porque ${motivo}.` };
    }
  }
  const plan = unir(planReglas(S, conFijos, { hechas, previos }));
  cambiar(S2 => { S2.plan = plan; }, 'plan');
  return { plan, aviso: '' };
}

// fijosJ: { diaSemana: día de las reglas } de los días con sesión juntos (C-JUNTOS-11): su tipo, sus minutos, sus
// ejercicios (con la dosis de la IA si son los mismos) y su huella mandan sobre lo que diga la IA.
function normalizarPlan(S, p, lugares, dias, minutos, maxSuaves = 0, fijos = {}, previos = [], tipos = {}, fijosJ = {}) {
  const vistos = new Set();
  const cambiosDe = {}; // los «Ajustado por la app» de cada día de la IA, para sumar los de C-REP-1 (C-IA-3)
  let suaves = 0;
  const out = (p.dias || []).map((d, i) => {
    const ds = Math.max(1, Math.min(7, +d.diaSemana || 1));
    if (!dias.includes(ds) || vistos.has(ds)) return null;
    // Lugar del día: el que dice la IA si es de la persona; si sus ejercicios son de otro lugar, el de la mayoría.
    const dIA = sesionDeIA(d);
    const ejsIA = dIA.ejercicios.filter(x => ex(x.id));
    const cuenta = l => ejsIA.filter(x => ex(x.id).l.includes(l)).length;
    let lugar = lugares.includes(d.lugar) ? d.lugar : lugares[0];
    const mejor = lugares.slice().sort((a, b) => cuenta(b) - cuenta(a))[0];
    if (cuenta(lugar) < 3 && cuenta(mejor) > cuenta(lugar)) lugar = mejor;
    // Día común con la pareja: el lugar acordado manda sobre lo que diga la IA (C-JUNTOS-4, validar.js).
    const jn = lugarJuntos(ds, lugar, fijos);
    lugar = jn.lugar;
    const Sd = fijos[ds] ? conPareja(S) : S;
    const fj = fijosJ[ds] && fijosJ[ds].lugar === lugar ? fijosJ[ds] : null;
    const min = fj ? fj.minutos : minutosSesion(minutos); // los minutos que pidió la persona para la semana (o los comunes), no los de la IA
    const explicacion = dIA.explicacion;
    // Día suave del reparto (C-REP-2): sin fuerza, con su cardio; lo marca el primer punto de la explicación.
    // Solo tantos como pone el reparto de la app; los demás los rehace la app.
    const suave = /^Día suave/i.test(explicacion[0] || '') && !ejsIA.some(x => x.rol === 'principal') && ejsIA.some(x => x.rol === 'cardio');
    if (suave && suaves >= maxSuaves) return null;
    // Día sin ejercicios válidos para su lugar: lo hace la app (no se acepta un día vacío).
    if (!suave && principalesValidos(ejsIA, lugar) === 0 && !ultimoRecursoIA({ explicacion, ejercicios: ejsIA }, lugar)) return null; // IA-1
    // Día con sesión juntos: los ejercicios de la app en su orden; de la IA, su dosis (C-JUNTOS-11).
    const fijada = fj ? conEsqueleto(ejsIA, fj.ejercicios) : null;
    if (fj && (fj.tipo === 'suave') !== suave) return null; // otra clase de día: lo hace la app
    const c = completarIA(Sd, {
      nombre: dIA.nombre, foco: dIA.foco, explicacion,
      calentamiento: dIA.calentamiento, vuelta: dIA.vueltaCalma, ejercicios: fijada ? fijada.ejercicios : ejsIA, ...(suave ? { tipo: 'suave' } : {}),
    }, { lugar, minutos: min, k: i, futuro: true });
    if (fijada && fijada.cambiado) c.cambios.unshift(TEXTO_IA_JUNTOS);
    if (!c.valida || !c.sesion.ejercicios.length) return null;
    // Se decide sobre la sesión ya validada: un «día suave» con fuerza (p. ej. con roles cambiados) no vale.
    if (suave && c.sesion.ejercicios.some(x => x.rol === 'principal')) return null;
    if (suave) suaves++;
    vistos.add(ds);
    const dd = c.sesion;
    cambiosDe[ds] = c.cambios;
    if (c.cambios.length || jn.cambio) dd.explicacion = [...dd.explicacion, ...(jn.cambio ? [jn.cambio] : []), ...ajustadoEnUno(c.cambios)];
    // Sesión juntos solo si, ya validado, sigue llevando los comunes (C-JUNTOS-11: la línea dice lo que es verdad).
    const mio = fj ? esqueletoJuntos()[ds] : null;
    const sigue = !!mio && sigueJuntos(dd.ejercicios, mio, comunesEn(fj.ejercicios, mio));
    return { diaSemana: ds, lugar, minutos: min, tipo: fj ? fj.tipo : suave ? 'suave' : null, nombre: dd.nombre, foco: dd.foco, explicacion: conLineaJuntos(dd.explicacion, sigue), calentamiento: dd.calentamiento, ejercicios: dd.ejercicios, vuelta: dd.vuelta, ...(fijos[ds] ? { juntos: true } : {}), ...(sigue ? { juntosH: fj.juntosH } : {}) };
  }).filter(Boolean);
  // Días que la IA se dejó (o que no se pudieron corregir): los completa la app.
  const faltan = dias.filter(d => !vistos.has(d));
  const juntosF = Object.fromEntries(Object.entries(esqueletoJuntos()).filter(([d, x]) => faltan.includes(+d) && fijos[d] === x.lugar));
  const rehechos = faltan.length ? planReglas(S, { dias: faltan, minutos, lugares, fijos, ...(Object.keys(juntosF).length ? { juntos: juntosF } : {}) }, { previos: [...previos, ...out] }).dias : [];
  rehechos.forEach(d => out.push({ ...d, explicacion: [...d.explicacion.slice(0, 1), 'Día completado por la app.', ...d.explicacion.slice(1)] }));
  out.sort((a, b) => a.diaSemana - b.diaSemana);
  // C-REP-1 también con lo ya hecho esta semana: el día de la IA que va detrás no repite el músculo cargado.
  // Lo que recorta en un día de la IA se dice en su «Ajustado por la app» (C-IA-3), junto a lo que ya hubiera.
  const sumar = (ds, texto) => {
    const d = out.find(x => x.diaSemana === ds);
    if (!d || !cambiosDe[ds]) return; // un día de la app ya dice que lo ha hecho la app
    const antes = ajustadoEnUno(cambiosDe[ds])[0];
    cambiosDe[ds] = [...cambiosDe[ds], texto];
    const linea = ajustadoEnUno(cambiosDe[ds])[0];
    const i = antes ? d.explicacion.indexOf(antes) : -1;
    d.explicacion = i >= 0 ? d.explicacion.map((t, k) => (k === i ? linea : t)) : [...d.explicacion, linea];
  };
  sinChoques(out, previos).forEach(({ diaSemana: ds, texto }) => sumar(ds, texto));
  // La semana entera (el validador ve cada día solo): techo semanal, cuerpo completo con empuje, tirón, rodilla y
  // cadera, 3 principales y descarga en lo añadido (C-VOL-1, C-VOL-2, C-REP-4, C-DESCARGA-1, C-IA-3).
  const completo = d => /completo|full/i.test(d.nombre || '') || (/^full/.test(tipos[d.diaSemana] || '') && !/torso|pierna|inferior|superior|empuje|tir[oó]n/i.test(d.nombre || ''));
  const repaso = repasarSemanaIA(S, out, previos, { completos: out.filter(completo).map(d => d.diaSemana), descarga: semanaDescarga(S).toca });
  Object.entries(repaso).forEach(([ds, textos]) => textos.forEach(t => sumar(+ds, t)));
  // Lo cambiado vuelve a respetar C-REP-1.
  sinChoques(out, previos).forEach(({ diaSemana: ds, texto }) => sumar(ds, texto));
  out.forEach(sincronizarDosis);
  return {
    semana: semanaISO(), creado: new Date().toISOString(), fuente: 'ia',
    ...textosPlanIA(p, out, rehechos),
    dias: out, hechos: {},
  };
}

// Los textos de la semana de la IA tienen que decir lo mismo que los días guardados: si la app ha rehecho un
// día, fuera las frases que hablan de él (el «domingo suave en la piscina» que ya no existe) y se dice qué
// ha puesto la app en su lugar.
const frases = t => String(t || '').split(/(?<=[.!?])\s+/).map(f => f.trim()).filter(Boolean);
export function textosPlanIA(p, dias, rehechos = []) {
  // Sin frases que diagnostiquen, curen o pidan seguir con dolor (IA-4).
  const txt = { resumen: limpiarTextoIA(p.resumen), criterios: limpiarTextoIA(p.criterios), progresion: limpiarTextoIA(p.progresion) };
  if (!rehechos.length) return txt;
  const nombre = d => normalizarTexto(DIAS[d.diaSemana]);
  const rehechosN = rehechos.map(nombre), mantenidos = dias.filter(d => !rehechos.some(r => r.diaSemana === d.diaSemana)).map(nombre);
  const nombra = (f, ns) => { const t = normalizarTexto(f); return ns.some(n => new RegExp(`(^|[^a-z])${n}([^a-z]|$)`).test(t)); };
  const punto = f => (/[.!?]$/.test(f) ? f : f + '.');
  // Una frase que habla de un día rehecho se quita; si también habla de un día que se mantiene, se quita solo
  // la parte (separada por comas, «;» o «y») del día rehecho.
  const limpiar = f => {
    if (!nombra(f, rehechosN)) return f;
    if (!nombra(f, mantenidos)) return '';
    const partes = f.replace(/[.!?]$/, '').split(/\s*(?:,|;|\by\b)\s*/).filter(p => p && !nombra(p, rehechosN));
    return partes.length ? punto(partes.join(', ')) : '';
  };
  const sin = t => frases(t).map(limpiar).filter(Boolean).join(' ');
  const quedan = sin(txt.resumen) ? punto(sin(txt.resumen)) : '';
  const lista0 = `${dias.length} día${dias.length > 1 ? 's' : ''}: ${lista(dias.map(d => `${minus(DIAS[d.diaSemana])} (${d.nombre})`))}.`;
  const nota = `La app ha preparado ${lista(rehechos.map(d => `el ${minus(DIAS[d.diaSemana])} (${d.nombre}, ${minus(LUGARES[d.lugar] || d.lugar)})`))}: lo que proponía el entrenador IA para ${rehechos.length > 1 ? 'esos días' : 'ese día'} no cumplía las reglas de la app o no venía.`;
  return { resumen: [quedan || lista0, nota].join(' '), criterios: sin(txt.criterios), progresion: sin(txt.progresion) };
}
