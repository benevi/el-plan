// Área NUTRICIÓN · objetivos diarios de energía y macronutrientes a partir del perfil
// (docs/nutricion.md, C-NUT-ENER, C-NUT-PROT, C-NUT-MACRO, C-NUT-REP y C-NUT-SEG). Funciones puras.
//
// datosNutricion(S) → { sexo 'h'|'m', peso kg, altura cm, edad, dias, objetivos, nivel, salud, falta: [] }
// objetivosDiarios(d) → { ok, kcal, proteina, grasa, hidratos, fibra, agua, tmb, mantenimiento, factor, ajuste,
//   extra (kcal de más por embarazo o lactancia), meta, gkg, pesoRef, imc, suelo, seguridad: { motivos, texto } | null,
//   cuidados: ['embarazo' | 'hipertension' | 'renal'] (cambian los alimentos, C-NUT-SEG-5/7/8), tolerancia: { energia, proteina }
//   ('suelo': no bajar; 'techo': no pasar; 'minimo': de −10 % a +30 %; 'banda': ±), ocultarCifras, avisos }
//   o { ok: false, falta: ['peso', …] } si faltan datos para calcular.

// C-NUT-ENER-2: factor de actividad según los días de entreno a la semana (multiplicadores clásicos de actividad
// física para la TMB: sedentario 1,2; ligera 1,375; moderada 1,55; alta 1,725).
export const FACTOR_ACTIVIDAD = [
  { min: 0, max: 0, f: 1.2, nombre: 'sin entreno (vida sedentaria)' },
  { min: 1, max: 3, f: 1.375, nombre: '1-3 días de entreno' },
  { min: 4, max: 5, f: 1.55, nombre: '4-5 días de entreno' },
  { min: 6, max: 7, f: 1.725, nombre: '6-7 días de entreno' },
];
export const factorActividad = dias => (FACTOR_ACTIVIDAD.find(x => dias >= x.min && dias <= x.max) || FACTOR_ACTIVIDAD[0]).f;

// C-NUT-ENER-1: Mifflin-St Jeor (1990).
export function tmb({ sexo, peso, altura, edad }) {
  return 10 * peso + 6.25 * altura - 5 * edad + (sexo === 'h' ? 5 : -161);
}

// C-NUT-SEG-1: suelo de energía. Nunca por debajo de la TMB ni de 1500 kcal (hombres) / 1200 kcal (mujeres).
export const SUELO = { h: 1500, m: 1200 };
export const DEFICIT_MAX = 500;

// C-NUT-PROT-1: g de proteína por kg según el objetivo (ISSN 2017 y ACSM/ADA/DC 2016; ver docs/nutricion.md).
export const PROTEINA = {
  perder: { min: 1.6, max: 2.2, gkg: 1.8 },
  perderFuerza: { min: 1.6, max: 2.2, gkg: 2.0 }, // perder grasa con fuerza o músculo: arriba del rango para no perder músculo
  musculo: { min: 1.6, max: 2.2, gkg: 1.8 },
  fuerza: { min: 1.6, max: 2.2, gkg: 1.7 },
  resistencia: { min: 1.2, max: 1.6, gkg: 1.4 },
  salud: { min: 1.0, max: 1.2, gkg: 1.2 }, // entrenan: el punto alto del rango
  seguro: { min: 1.0, max: 1.2, gkg: 1.1 }, // casos de C-NUT-SEG-2 (1,1 g/kg es la referencia del embarazo)
  renal: { min: 0.8, max: 0.8, gkg: 0.8 },
};

// C-NUT-REP-1: reparto de la energía y la proteína del día por comida.
export const REPARTO = {
  3: { desayuno: 0.25, comida: 0.40, cena: 0.35 },
  4: { desayuno: 0.25, comida: 0.35, merienda: 0.15, cena: 0.25 },
  5: { desayuno: 0.20, mediamanana: 0.10, comida: 0.35, merienda: 0.10, cena: 0.25 },
};
// La comida principal, «Comida del mediodía»: «Comida» a secas se confundía con el nombre de la pestaña (las claves no cambian).
export const NOMBRE_COMIDA = { desayuno: 'Desayuno', mediamanana: 'Media mañana', comida: 'Comida del mediodía', merienda: 'Merienda', cena: 'Cena' };
// La media mañana usa las recetas de merienda.
export const TIPO_COMIDA = { desayuno: 'desayuno', mediamanana: 'merienda', comida: 'comida', merienda: 'merienda', cena: 'cena' };

export const AVISO_GENERAL = 'Las cantidades son orientativas: no sustituyen el consejo de un dietista-nutricionista ni de tu médico.';
const MOTIVOS = {
  embarazo: 'el embarazo', lactancia: 'la lactancia', posparto: 'el posparto (con posible lactancia)', diabetes: 'la diabetes con medicación para el azúcar', renal: 'la enfermedad del riñón',
  tca: 'lo que has contado sobre tu relación con la comida', menor: 'tener menos de 18 años (o cumplirlos este año)', imc: 'un peso por debajo del rango sano (IMC menor de 18,5)',
};

// Lo que hace falta del estado de la app. El peso es la última medida con peso; la edad sale del año de nacimiento.
export function datosNutricion(S, hoy = new Date()) {
  const p = (S && S.perfil) || {}, d = p.datos || {}, n = (S && S.nutricion) || {};
  const medidas = Array.isArray(S && S.medidas) ? S.medidas : [];
  const conPeso = medidas.filter(m => m && +m.peso > 0).sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)));
  const peso = conPeso.length ? +conPeso[conPeso.length - 1].peso : null;
  // Solo se guarda el año de nacimiento: con 18 por año puede tener aún 17 (C-NUT-SEG-2: se trata como menor).
  const edad = /^\d{4}$/.test(String(d.nacimiento || '')) ? hoy.getFullYear() - +d.nacimiento : null;
  const s = p.salud || {};
  const noHombre = d.sexo !== 'h';
  const out = {
    sexo: ['h', 'm'].includes(d.sexo) ? d.sexo : null, peso, altura: +d.altura > 0 ? +d.altura : null, edad,
    dias: Math.max(0, Math.min(7, Math.round(+((p.disponibilidad || {}).dias) || 0))),
    objetivos: Array.isArray(p.objetivos) ? p.objetivos : [], nivel: +p.nivel || 1,
    // Embarazo, lactancia y posparto solo si el sexo no es hombre (una marca suelta en un hombre se ignora).
    embarazo: noHombre && +s.embarazo > 0, semanasEmbarazo: noHombre && +s.embarazo > 0 ? +s.embarazo : 0,
    // Lactancia: true, false (dicho que no) o sin contestar; el posparto de hasta 52 semanas cuenta mientras no diga que no.
    lactancia: noHombre && n.lactancia === true, sinLactancia: n.lactancia === false, posparto: noHombre && +s.posparto > 0 && +s.posparto <= 52,
    hipertension: s.hipertension === 'controlada' || s.hipertension === 'sin_controlar',
    diabetesMedicacion: s.diabetes === true && Array.isArray(s.medicacion) && s.medicacion.includes('azucar'),
    renal: n.renal === true, tca: n.tca === true,
  };
  out.falta = ['sexo', 'peso', 'altura', 'edad'].filter(k => out[k] == null);
  return out;
}

// Cuidados que cambian los alimentos (C-NUT-SEG-5 y C-NUT-SEG-7), sacados del estado aunque falten datos para
// calcular la energía: así ninguna pantalla depende de pasar el objetivo para no enseñar jamón en el embarazo.
export function cuidadosDe(S, hoy = new Date()) {
  const d = datosNutricion(S, hoy);
  const out = [];
  if (d.embarazo || d.lactancia || (d.posparto && !d.sinLactancia)) out.push('embarazo');
  if (d.hipertension) out.push('hipertension');
  if (d.renal) out.push('renal');
  return out;
}

// Meta de energía con varios objetivos (C-NUT-ENER-4): manda «perder grasa»; si no, «ganar músculo»; si no,
// «fuerza»; lo demás es mantenimiento.
export function meta(objetivos, nivel, dias) {
  const o = new Set(objetivos);
  if (o.has('perder')) {
    const conFuerza = o.has('fuerza') || o.has('musculo');
    return { meta: 'perder', ajuste: conFuerza ? -0.15 : -0.20, prot: conFuerza ? 'perderFuerza' : 'perder' };
  }
  if (o.has('musculo')) return { meta: 'musculo', ajuste: nivel <= 1 ? 0.10 : 0.05, prot: 'musculo' };
  if (o.has('fuerza')) return { meta: 'fuerza', ajuste: dias >= 3 ? 0.05 : 0, prot: 'fuerza' };
  return { meta: 'mantener', ajuste: 0, prot: o.has('resistencia') || o.has('natacion') ? 'resistencia' : 'salud' };
}

const redondear = (x, paso) => Math.round(x / paso) * paso;

export function objetivosDiarios(d) {
  if (!d || (d.falta && d.falta.length)) return { ok: false, falta: (d && d.falta) || ['sexo', 'peso', 'altura', 'edad'] };
  const imc = d.peso / Math.pow(d.altura / 100, 2);
  const base = tmb(d);
  const factor = factorActividad(d.dias);
  const mant = base * factor;
  const m = meta(d.objetivos, d.nivel, d.dias);
  // Embarazo, lactancia y posparto solo cuentan en una mujer.
  if (d.sexo !== 'm') d = { ...d, embarazo: false, semanasEmbarazo: 0, lactancia: false, posparto: false };
  // C-NUT-SEG-2: casos en que no se plantea déficit ni superávit (mantenimiento orientativo y consulta).
  const motivos = [];
  if (d.embarazo) motivos.push('embarazo');
  if (d.lactancia) motivos.push('lactancia');
  if (d.diabetesMedicacion) motivos.push('diabetes');
  if (d.renal) motivos.push('renal');
  if (d.tca) motivos.push('tca');
  if (d.posparto && !d.lactancia && !d.sinLactancia) motivos.push('posparto');
  if (d.edad <= 18) motivos.push('menor');
  if (imc < 18.5) motivos.push('imc');
  const seguro = motivos.length > 0;
  let ajuste = seguro ? 0 : m.ajuste;
  // C-NUT-ENER-5: energía de más en el embarazo y la lactancia (EFSA 2013: +70, +260 y +500 kcal en el 1.º, 2.º y
  // 3.er trimestre; +500 kcal en la lactancia). Se suman al mantenimiento, sin déficit.
  const sem = d.semanasEmbarazo || 0;
  const extra = sem >= 28 ? 500 : sem >= 14 ? 260 : sem > 0 ? 70 : d.lactancia ? 500 : 0;
  let kcal = mant * (1 + ajuste) + extra;
  if (mant - kcal > DEFICIT_MAX) kcal = mant - DEFICIT_MAX; // C-NUT-ENER-3: nunca más de 500 kcal de déficit
  const suelo = Math.max(base, SUELO[d.sexo]);
  const avisos = [AVISO_GENERAL];
  if (kcal < suelo) { kcal = suelo; avisos.push('Tu objetivo de energía queda en el mínimo seguro: no se baja más aunque el objetivo sea perder grasa.'); }
  kcal = redondear(kcal, 10);
  ajuste = extra ? 0 : Math.round((kcal / mant - 1) * 100) / 100 || 0; // sin «-0»
  // Proteína (C-NUT-PROT-2/3): con IMC ≥ 30 se calcula sobre el peso ajustado (el de IMC 25 más el 40 % del exceso).
  const pesoIdeal = 25 * Math.pow(d.altura / 100, 2);
  const pesoRef = imc >= 30 ? pesoIdeal + 0.4 * (d.peso - pesoIdeal) : d.peso;
  // C-NUT-SEG-8: con el riñón, al menos 25 kcal/kg del peso de referencia (KDOQI 2020: 25-35 kcal/kg).
  if (d.renal && kcal < 25 * pesoRef) kcal = redondear(25 * pesoRef, 10);
  const tipoProt = d.renal ? 'renal' : seguro ? 'seguro' : m.prot;
  const gkg = PROTEINA[tipoProt].gkg;
  const proteina = Math.round(gkg * pesoRef);
  // Grasa (C-NUT-MACRO-1): 30 % de la energía (rango 25-35 %); si los hidratos quedaran por debajo de 130 g, 25 %.
  const pctGrasa = (kcal - proteina * 4 - kcal * 0.30) / 4 < 130 ? 0.25 : 0.30;
  const grasa = Math.round(kcal * pctGrasa / 9);
  const hidratos = Math.max(0, Math.round((kcal - proteina * 4 - grasa * 9) / 4));
  const fibra = Math.max(25, Math.round(kcal / 1000 * 14)); // C-NUT-MACRO-2
  const agua = d.sexo === 'h' ? 2.0 : 1.6; // C-NUT-AGUA: litros de bebida al día, más en los días de entreno
  let seguridad = null;
  if (seguro) {
    const lista = motivos.map(x => MOTIVOS[x]);
    const dicho = lista.length > 1 ? lista.slice(0, -1).join(', ') + ' y ' + lista[lista.length - 1] : lista[0];
    seguridad = {
      motivos,
      texto: extra
        ? `Por ${dicho}, la app no plantea comer menos: te propone un menú orientativo con lo que gastas más la energía extra que se recomienda en esta etapa. Antes de cambiar tu alimentación, consulta con un dietista-nutricionista, tu matrona o tu médico.`
        : `Por ${dicho}, la app no plantea comer menos ni más de lo que gastas: te propone un menú de mantenimiento orientativo. Antes de cambiar tu alimentación, consulta con un dietista-nutricionista o con tu médico.`,
    };
  }
  const cuidados = [];
  if (d.embarazo || d.lactancia || motivos.includes('posparto')) cuidados.push('embarazo');
  if (d.hipertension) cuidados.push('hipertension');
  if (d.renal) cuidados.push('renal');
  // C-NUT-MENU-5: en los casos de seguridad la energía es un suelo (nunca por debajo); con el riñón, la proteína es
  // un techo (nunca por encima).
  // Con la proteína de salud (1,0-1,2 g/kg) o la de seguridad, la cifra es un mínimo orientativo: pasarse un poco
  // (hasta +30 %, 1,6 g/kg o el 20 % de la energía; motor.js) no es un problema.
  const tolerancia = { energia: seguro ? 'suelo' : 'banda', proteina: d.renal ? 'techo' : ['salud', 'seguro'].includes(tipoProt) ? 'minimo' : 'banda' };
  return {
    ok: true, kcal, proteina, grasa, hidratos, fibra, agua, extra, cuidados, tolerancia,
    tmb: Math.round(base), mantenimiento: Math.round(mant), factor, ajuste, meta: seguro ? 'mantener' : m.meta, gkg, pesoRef: Math.round(pesoRef * 10) / 10,
    imc: Math.round(imc * 10) / 10, suelo: Math.round(suelo), seguridad, ocultarCifras: d.tca === true, avisos,
  };
}
