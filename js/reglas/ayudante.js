// Reglas · entrenar con alguien que puede ayudar (Perfil › Mi entreno, `perfil.acompañado`).
// Decisión de Víctor del 01-12-2026: el interruptor tiene una función real y comprobable (docs/criterio.md,
// C-AYUDA-1 a C-AYUDA-6). Lo usan las reglas (dia.js), el validador único (validar.js), los datos de salud
// (salud.js), el check-in, el plan, el ejercicio suelto y el editor de «Mis sesiones».
//
// - Barra libre en la que fallar una repetición es peligroso sin alguien que ayude (C-AYUDA-1): sin acompañante,
//   2 repeticiones de margen con su nota y, en series pesadas (rango que baja de 7), una alternativa equivalente
//   segura si la hay (C-AYUDA-2, C-AYUDA-3); acompañado, la dosis de siempre con su nota (C-AYUDA-4).
// - Epilepsia o anticoagulantes: esa barra solo acompañado (C-AYUDA-5). Epilepsia: piscina solo acompañado (C-AYUDA-6).
// No depende de nada: solo lee el perfil y los ids.

// Acompañado para la dosis de la barra libre (C-AYUDA-2 a C-AYUDA-4): el interruptor del perfil o un día en que
// entrena con su pareja (C-JUNTOS-8: la pareja está en el mismo sitio y puede ayudar con la barra).
export const acompañado = S => !!(S && ((S.perfil && S.perfil.acompañado) || S.juntosHoy));
// Acompañado para los datos de salud (C-AYUDA-5 y C-AYUDA-6): solo el interruptor del perfil. Entrenar juntos no
// basta para la piscina ni para la barra pesada con epilepsia o anticoagulantes (C-JUNTOS-8): si al final la pareja
// no va, nadie se entera a tiempo, y ante la duda gana lo más prudente (C-PRIN-2).
export const acompañadoSalud = S => !!(S && S.perfil && S.perfil.acompañado);
// ¿Su salud pide ayudante para la barra pesada? (C-AYUDA-5: epilepsia o anticoagulantes)
export const saludPideAyudante = p => { const s = (p && p.salud) || {}; return !!s.epilepsia || (Array.isArray(s.medicacion) && s.medicacion.includes('anticoagulantes')); };
// El estado tal como lo ven las reglas en un día común con la pareja (C-JUNTOS-8): una copia superficial con la marca
// `juntosHoy`; no se guarda nunca (solo se lee).
export const conPareja = S => (S && !S.juntosHoy ? { ...S, juntosHoy: true } : S);
// Para un día del plan: con la marca si es un día común (d.juntos).
export const paraDia = (S, d) => (d && d.juntos ? conPareja(S) : S);

const NOTA_RACK = 'Sin ayudante: deja 2 repeticiones de margen y usa los topes de seguridad del rack.';
// Si la nota ya pide más margen (recuperación 3, descarga 4, con precaución 3), sin el «deja 2» (C-AYUDA-2).
const NOTA_RACK_CORTA = 'Sin ayudante: usa los topes de seguridad del rack.';
const NOTA_FRANCES = 'Sin ayudante: deja 2 repeticiones de margen y, si una no sale, baja la barra hacia el pecho, nunca hacia la cara.';
const NOTA_FRANCES_CORTA = 'Sin ayudante: si una no sale, baja la barra hacia el pecho, nunca hacia la cara.';
export const NOTA_CON_AYUDANTE = 'Pide a tu compañero que te ayude en las últimas repeticiones.';

// C-AYUDA-1 · Los de barra libre en los que una repetición fallada te deja atrapado bajo la barra (sobre el pecho,
// la espalda o la cara). No están el remo y el curl con barra (se suelta sin peligro), el hip thrust (la barra se
// queda en la cadera), los buenos días (un ayudante no los salva: se hacen siempre lejos del fallo) ni la
// sentadilla en Smith (lleva sus topes). Alternativas: las equivalentes seguras, en orden de preferencia.
export const BARRA_CON_AYUDANTE = {
  'press-banca-barra': { sin: NOTA_RACK, corta: NOTA_RACK_CORTA, alternativas: ['press-banca-mancuernas', 'press-pecho-maquina'] },
  'sentadilla-barra': { sin: NOTA_RACK, corta: NOTA_RACK_CORTA, alternativas: ['sentadilla-smith', 'prensa-piernas', 'sentadilla-goblet'] },
  'press-frances': { sin: NOTA_FRANCES, corta: NOTA_FRANCES_CORTA, alternativas: ['extension-triceps-polea', 'triceps-maquina'] },
};
export const pideAyudante = id => Object.prototype.hasOwnProperty.call(BARRA_CON_AYUDANTE, String(id));
// C-AYUDA-3 · Serie pesada: el número más bajo del rango es 6 o menos (4-6, 3-6, 5-6, 6-8).
export const SERIE_PESADA = 6;
export const esPesada = lo => +lo > 0 && +lo <= SERIE_PESADA;

// La nota que toca (C-AYUDA-2, C-AYUDA-4) y la nota de un ejercicio con ella delante y sin la contraria. Sin
// acompañante, si el resto de la nota ya pide 3 o más de margen, la corta (sin «deja 2», que la contradiría).
const TODAS = [NOTA_CON_AYUDANTE, ...new Set(Object.values(BARRA_CON_AYUDANTE).flatMap(b => [b.sin, b.corta]))];
export const sinNotasAyudante = t => TODAS.reduce((n, x) => n.split(x).join(' '), String(t || '')).replace(/\s+/g, ' ').trim();
const MAS_MARGEN = /\b[3-9] (?:repeticiones )?de margen/;
export function notaAyudante(S, id, resto = '') {
  if (!pideAyudante(id)) return '';
  if (acompañado(S)) return NOTA_CON_AYUDANTE;
  return MAS_MARGEN.test(sinNotasAyudante(resto)) ? BARRA_CON_AYUDANTE[id].corta : BARRA_CON_AYUDANTE[id].sin;
}
export function conNotaAyudante(S, x) {
  if (!x || !pideAyudante(x.id)) return x;
  const resto = sinNotasAyudante(x.nota);
  x.nota = `${notaAyudante(S, x.id, resto)} ${resto}`.trim().slice(0, 300);
  return x;
}
export const tieneNotaAyudante = (S, x) => !pideAyudante(x && x.id) || String((x && x.nota) || '').includes(notaAyudante(S, x.id, x.nota));

// C-AYUDA-6 · Piscina con epilepsia: solo acompañado.
export const piscinaVetada = S => !!(((S && S.perfil) || {}).salud || {}).epilepsia && !acompañadoSalud(S);
export const MOTIVO_PISCINA = 'con epilepsia, la piscina solo si entrenas con alguien';
export const lugarSinPiscina = S => (((S && S.perfil) || {}).lugares || []).find(l => l !== 'piscina') || 'gym';
// Los lugares que se pueden programar: sin la piscina si está vetada (si solo quedaba ella, el gimnasio del centro).
export function lugaresPosibles(S, lugares) {
  const l = Array.isArray(lugares) ? lugares : [];
  if (!piscinaVetada(S) || !l.includes('piscina')) return l;
  const sin = l.filter(x => x !== 'piscina');
  return sin.length ? sin : [lugarSinPiscina(S)];
}
// Una de «Mis sesiones» de piscina con epilepsia y sin acompañante no se puede hacer (C-AYUDA-6): en el gimnasio se
// quedaría sin principales, porque una sesión guardada no se rellena (C-MIA-1). Se enseña desactivada con el motivo.
export const miaVetada = (S, m) => !!m && m.lugar === 'piscina' && piscinaVetada(S);
export const motivoMiaVetada = m => `«${(m && m.nombre) || ''}» es en la piscina: con epilepsia, solo si entrenas con alguien.`;
// El lugar en el que de verdad se hará un día del plan hecho antes de marcar la epilepsia o de quitar el acompañante
// (Hoy, la semana y el check-in lo enseñan así; el check-in y el validador lo cambian igual, C-AYUDA-6).
export const lugarEfectivo = (S, l) => (l === 'piscina' && piscinaVetada(S) ? lugarSinPiscina(S) : l);
