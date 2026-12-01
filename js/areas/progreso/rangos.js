// Rangos sanos de Progreso › Salud (decisión de Víctor del 01-12-2026, C-ANA-8 a C-ANA-12 en docs/criterio.md):
// cintura frente a la altura (NICE 2022), % de grasa por sexo y edad (Gallagher et al. 2000), peso con el que se
// estaría en el rango de grasa sin perder masa magra (o, sin grasa, por IMC) e IMC como dato secundario (OMS).
// Funciones puras: sin datos suficientes no se inventa ningún rango; se dice qué falta (`falta`).
// Los textos no hablan de comida ni de dietas (la nutrición va en otra app) y no culpan a nadie.

import { es } from '../../nucleo/ui.js';

const r1 = v => Math.round(v * 10) / 10;
const DIA = 864e5;

// C-ANA-9 · % de grasa sano, de los 20 a los 79 años: [edad desde, edad hasta, % desde, % hasta]. Son los cortes de
// Gallagher et al. (AJCN 2000, tabla 4) que corresponden a un IMC de 18,5 y de 25; los dos extremos cuentan como
// dentro.
export const GRASA_SANA = {
  h: [[20, 39, 8, 20], [40, 59, 11, 22], [60, 79, 13, 25]],
  m: [[20, 39, 21, 33], [40, 59, 23, 34], [60, 79, 24, 36]],
};
// C-ANA-8 · Índice cintura/altura (NICE 2022): menos de 0,5, zona sana; de 0,5 a 0,6, riesgo aumentado; 0,6 o más, alto.
export const ICH_SANO = 0.5, ICH_ALTO = 0.6;
// C-ANA-11 · IMC normal de la OMS.
export const IMC_SANO = [18.5, 24.9];
// C-ANA-10 · El % de grasa vale para el rango de peso si es de los 90 días antes del último peso, y la masa magra se
// calcula con el peso apuntado como mucho 14 días antes o después de esa grasa.
export const GRASA_RECIENTE_DIAS = 90, PESO_CERCA_DIAS = 14;

const dias = (a, b) => Math.abs(new Date(a + 'T12:00') - new Date(b + 'T12:00')) / DIA;

// Edad en años cumplidos este año a partir del año de nacimiento del perfil (como edadDe en entrenador/dia.js).
export function edadDesde(nacimiento, ahora = new Date()) {
  const a = +String(nacimiento || '').slice(0, 4);
  return a > 1900 ? ahora.getFullYear() - a : null;
}

// { lo, hi } o { falta: 'sexo' | 'edad' | 'edad-fuera' }.
export function rangoGrasa(sexo, edad) {
  const tabla = GRASA_SANA[sexo === 'mujer' ? 'm' : sexo === 'hombre' ? 'h' : sexo];
  if (!tabla) return { falta: 'sexo' };
  if (edad == null) return { falta: 'edad' };
  const f = tabla.find(([de, a]) => edad >= de && edad <= a);
  return f ? { lo: f[2], hi: f[3] } : { falta: 'edad-fuera' };
}

// Límite de la zona sana de cintura (cm) para una altura: por debajo de 0,5 × altura, sin redondear (se compara
// con el valor exacto, como el índice de analisis.js; solo se redondea al mostrarlo). null sin altura.
export function rangoCintura(altura) {
  if (!altura) return null;
  return { hi: altura * ICH_SANO, alto: altura * ICH_ALTO };
}

// Rango de peso (kg, a la décima: lo que se enseña es lo que se compara):
// - con grasa reciente y su rango: masa magra / (1 − grasa del rango), el peso con el que se estaría dentro del
//   rango de grasa manteniendo la masa magra (base 'grasa');
// - si no, IMC 18,5-24,9 con la altura (base 'imc');
// - sin altura ni grasa útil: { falta: 'altura' }.
// Al caer al IMC, `motivo` dice por qué: 'sin-grasa', 'sin-rango-grasa', 'grasa-vieja' (de más de 90 días antes del
// último peso) o 'sin-peso-cerca' (grasa reciente, pero sin peso apuntado a ±14 días).
// Por IMC, los extremos son los pesos (a la décima) con los que el IMC que se enseña (a la décima) queda en 18,5-24,9:
// así el rango de peso y la fila del IMC nunca se contradicen.
export function rangoPeso({ altura, grasa, rg, pesos = [] }) {
  let motivo = grasa ? (rg && rg.lo != null ? 'sin-peso-cerca' : 'sin-rango-grasa') : 'sin-grasa';
  if (grasa && rg && rg.lo != null && pesos.length) {
    const ultimo = pesos[pesos.length - 1];
    const reciente = new Date(grasa.fecha + 'T12:00') >= new Date(ultimo.fecha + 'T12:00') - GRASA_RECIENTE_DIAS * DIA;
    const ref = pesos.filter(p => dias(p.fecha, grasa.fecha) <= PESO_CERCA_DIAS).sort((a, b) => dias(a.fecha, grasa.fecha) - dias(b.fecha, grasa.fecha))[0];
    if (!reciente) motivo = 'grasa-vieja';
    if (reciente && ref && grasa.v > 0 && grasa.v < 100) {
      const magra = ref.v * (1 - grasa.v / 100);
      return { lo: r1(magra / (1 - rg.lo / 100)), hi: r1(magra / (1 - rg.hi / 100)), base: 'grasa', magra: r1(magra) };
    }
  }
  if (altura) {
    const m2 = (altura / 100) ** 2;
    const lo = Math.ceil((IMC_SANO[0] - 0.05) * m2 * 10 - 1e-9) / 10;
    const hi = Math.floor((IMC_SANO[1] + 0.05) * m2 * 10 - 1e-9) / 10;
    return { lo, hi, base: 'imc', motivo };
  }
  return { falta: 'altura', motivo };
}

// Dónde queda un valor frente a [lo, hi] (cualquiera de los dos puede faltar): { donde, cuanto } con cuanto ≥ 0,1.
// Si lo que sobra o falta, a la décima, es 0, cuenta como dentro (nunca «0 kg por encima»).
export function posicion(v, lo, hi) {
  if (lo != null && r1(lo - v) > 0) return { donde: 'debajo', cuanto: r1(lo - v) };
  if (hi != null && r1(v - hi) > 0) return { donde: 'encima', cuanto: r1(v - hi) };
  return { donde: 'dentro', cuanto: 0 };
}

const puntos = n => `${es(n)} ${n === 1 ? 'punto' : 'puntos'}`;

// Línea de «cuánto está fuera» bajo cada cifra. { texto, donde }.
export function textoPeso(v, r) {
  const p = posicion(v, r.lo, r.hi);
  const texto = p.donde === 'dentro' ? `Dentro del rango sano (${es(r.lo)}-${es(r.hi)} kg)`
    : p.donde === 'encima' ? `${es(p.cuanto)} kg por encima del rango (hasta ${es(r.hi)} kg)`
      : `${es(p.cuanto)} kg por debajo del rango (desde ${es(r.lo)} kg)`;
  return { texto, donde: p.donde };
}
export function textoGrasa(v, r) {
  const p = posicion(v, r.lo, r.hi), rango = `${r.lo}-${r.hi} %`;
  const texto = p.donde === 'dentro' ? `Dentro del rango sano de grasa (${rango})`
    : p.donde === 'encima' ? `${puntos(p.cuanto)} por encima del rango de grasa (${rango})`
      : `${puntos(p.cuanto)} por debajo del rango de grasa (${rango})`;
  return { texto, donde: p.donde };
}
// Cintura: la zona sana es por debajo del límite (índice < 0,5); en el límite justo ya no lo es.
// Cómo se enseña el límite sin que parezca contradictorio: si 0,5 × altura cabe en una décima, «menos de 89 cm»;
// si no (175,9 cm → 87,95), la última décima que sí está dentro, «hasta 87,9 cm». { texto, ref }: ref es la cifra
// enseñada con la que se cuenta lo que sobra.
export function limiteCintura(hi) {
  if (Math.abs(hi * 10 - Math.round(hi * 10)) < 1e-9) return { texto: `menos de ${es(hi)} cm`, ref: hi };
  const ref = Math.floor(hi * 10) / 10;
  return { texto: `hasta ${es(ref)} cm`, ref };
}
export function textoCintura(v, r) {
  const { texto: limite, ref } = limiteCintura(r.hi);
  if (v < r.hi) return { texto: `Dentro de la zona sana (${limite})`, donde: 'dentro' };
  const sobra = r1(v - ref);
  if (!sobra) return { texto: `Justo en el límite de la zona sana (${limite})`, donde: 'encima' };
  return { texto: `Te sobran ${es(sobra)} cm para la zona sana (${limite})`, donde: 'encima' };
}

// Qué falta para un rango, en una frase.
export function textoFalta(que, sexo) {
  if (que === 'altura') return 'Para ver tu rango falta tu altura (Perfil › Mis datos).';
  if (que === 'sexo') return 'Para ver tu rango de grasa falta tu sexo (Perfil › Mis datos).';
  if (que === 'edad') return 'Para ver tu rango de grasa falta tu año de nacimiento (Perfil › Mis datos).';
  if (que === 'edad-fuera') return 'El rango de grasa de referencia es para 20 a 79 años.';
  const medidas = sexo === 'm' ? 'cintura, cuello y cadera' : sexo === 'h' ? 'cintura y cuello' : 'cintura y cuello (y cadera, en mujeres)';
  const sinSexo = sexo === 'm' || sexo === 'h' ? '' : ' indica tu sexo en Perfil › Mis datos y';
  if (que === 'imc') return `Rango según el IMC. Con mucho músculo el IMC engaña:${sinSexo} apunta ${medidas} para calcularlo con tu % de grasa.`;
  if (que === 'grasa-vieja') return `Rango según el IMC: tu último % de grasa es de más de 3 meses antes que tu último peso. Apunta ${medidas} para afinarlo.`;
  if (que === 'sin-peso-cerca') return `Rango según el IMC: apunta el peso el mismo día que ${medidas} para calcularlo con tu % de grasa.`;
  return '';
}
// Nota bajo el rango de peso: de dónde sale.
function notaPeso(rp, rg, sexo) {
  if (rp.base === 'grasa') return 'Calculado con tu % de grasa: el peso con el que estarías en el rango sano de grasa manteniendo tu masa magra.';
  if (rp.motivo === 'grasa-vieja' || rp.motivo === 'sin-peso-cerca') return textoFalta(rp.motivo, sexo);
  if (rp.motivo === 'sin-rango-grasa') return `Rango según el IMC. ${textoFalta(rg.falta, sexo)}`;
  return textoFalta('imc', sexo);
}

// Todo lo de rangos para la sección Salud. sa = salud(S) (analisis.js); datos = S.perfil.datos.
export function rangosSalud(sa, datos = {}, ahora = new Date()) {
  const sexo = datos.sexo || '', edad = edadDesde(datos.nacimiento, ahora);
  const rg = rangoGrasa(sexo, edad);
  const out = { edad, grasaRango: rg };
  // Cintura
  const rc = rangoCintura(sa.altura);
  out.cintura = rc ? { ...rc, ...(sa.cintura ? textoCintura(sa.cintura.v, rc) : {}) } : { falta: 'altura' };
  // % de grasa
  out.grasa = rg.lo != null ? { lo: rg.lo, hi: rg.hi, ...(sa.grasa ? textoGrasa(sa.grasa.v, rg) : {}) } : { falta: rg.falta };
  // Peso
  const rp = rangoPeso({ altura: sa.altura, grasa: sa.grasa, rg: rg.lo != null ? rg : null, pesos: sa.series.peso });
  out.peso = rp.falta ? rp : { ...rp, ...(sa.peso ? textoPeso(sa.peso.v, rp) : {}), nota: notaPeso(rp, rg, sexo) };
  // IMC, solo como dato secundario
  out.imc = sa.imc != null ? { v: sa.imc, lo: IMC_SANO[0], hi: IMC_SANO[1], donde: posicion(sa.imc, IMC_SANO[0], IMC_SANO[1]).donde } : null;
  return out;
}
