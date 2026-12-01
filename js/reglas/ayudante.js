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

export const acompañado = S => !!(S && S.perfil && S.perfil.acompañado);

const NOTA_RACK = 'Sin ayudante: deja 2 repeticiones de margen y usa los topes de seguridad del rack.';
export const NOTA_CON_AYUDANTE = 'Pide a tu compañero que te ayude en las últimas repeticiones.';

// C-AYUDA-1 · Los de barra libre en los que una repetición fallada te deja atrapado bajo la barra (sobre el pecho,
// la espalda o la cara). No están el remo y el curl con barra (se suelta sin peligro), el hip thrust (la barra se
// queda en la cadera), los buenos días (un ayudante no los salva: se hacen siempre lejos del fallo) ni la
// sentadilla en Smith (lleva sus topes). Alternativas: las equivalentes seguras, en orden de preferencia.
export const BARRA_CON_AYUDANTE = {
  'press-banca-barra': { sin: NOTA_RACK, alternativas: ['press-banca-mancuernas', 'press-pecho-maquina'] },
  'sentadilla-barra': { sin: NOTA_RACK, alternativas: ['sentadilla-smith', 'prensa-piernas', 'sentadilla-goblet'] },
  'press-frances': { sin: 'Sin ayudante: deja 2 repeticiones de margen y, si una no sale, baja la barra hacia el pecho, nunca hacia la cara.', alternativas: ['extension-triceps-polea', 'triceps-maquina'] },
};
export const pideAyudante = id => Object.prototype.hasOwnProperty.call(BARRA_CON_AYUDANTE, String(id));
// C-AYUDA-3 · Serie pesada: el número más bajo del rango es 6 o menos (4-6, 3-6, 5-6, 6-8).
export const SERIE_PESADA = 6;
export const esPesada = lo => +lo > 0 && +lo <= SERIE_PESADA;

// La nota que toca (C-AYUDA-2, C-AYUDA-4) y la nota de un ejercicio con ella delante y sin la contraria.
export const notaAyudante = (S, id) => (!pideAyudante(id) ? '' : acompañado(S) ? NOTA_CON_AYUDANTE : BARRA_CON_AYUDANTE[id].sin);
const TODAS = [NOTA_CON_AYUDANTE, ...new Set(Object.values(BARRA_CON_AYUDANTE).map(b => b.sin))];
export const sinNotasAyudante = t => TODAS.reduce((n, x) => n.split(x).join(' '), String(t || '')).replace(/\s+/g, ' ').trim();
export function conNotaAyudante(S, x) {
  if (!x || !pideAyudante(x.id)) return x;
  x.nota = `${notaAyudante(S, x.id)} ${sinNotasAyudante(x.nota)}`.trim().slice(0, 300);
  return x;
}
export const tieneNotaAyudante = (S, x) => !pideAyudante(x && x.id) || String((x && x.nota) || '').includes(notaAyudante(S, x.id));

// C-AYUDA-6 · Piscina con epilepsia: solo acompañado.
export const piscinaVetada = S => !!(((S && S.perfil) || {}).salud || {}).epilepsia && !acompañado(S);
export const MOTIVO_PISCINA = 'con epilepsia, la piscina solo si entrenas con alguien';
export const lugarSinPiscina = S => (((S && S.perfil) || {}).lugares || []).find(l => l !== 'piscina') || 'gym';
// Los lugares que se pueden programar: sin la piscina si está vetada (si solo quedaba ella, el gimnasio del centro).
export function lugaresPosibles(S, lugares) {
  const l = Array.isArray(lugares) ? lugares : [];
  if (!piscinaVetada(S) || !l.includes('piscina')) return l;
  const sin = l.filter(x => x !== 'piscina');
  return sin.length ? sin : [lugarSinPiscina(S)];
}
