// Rangos sanos de Progreso › Salud (decisión 25 de Víctor, 01-12-2026; C-ANA-8 a C-ANA-12):
// cintura/altura (NICE 2022), % de grasa por sexo y edad (Gallagher et al. 2000), peso por masa magra o por IMC.
import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { fijarFecha, restaurarFecha, modulo } from './ayuda/comun.mjs';
import { analisis as A, nuevoS } from './ayuda/node.mjs';

const R = await import(modulo('js/areas/progreso/rangos.js'));
afterEach(restaurarFecha);

test('C-ANA-9: rango de grasa por sexo y edad, con las edades frontera', () => {
  assert.deepEqual(R.rangoGrasa('h', 20), { lo: 8, hi: 20 });
  assert.deepEqual(R.rangoGrasa('h', 39), { lo: 8, hi: 20 });
  assert.deepEqual(R.rangoGrasa('h', 40), { lo: 11, hi: 22 });
  assert.deepEqual(R.rangoGrasa('h', 59), { lo: 11, hi: 22 });
  assert.deepEqual(R.rangoGrasa('h', 60), { lo: 13, hi: 25 });
  assert.deepEqual(R.rangoGrasa('h', 79), { lo: 13, hi: 25 });
  assert.deepEqual(R.rangoGrasa('m', 39), { lo: 21, hi: 33 });
  assert.deepEqual(R.rangoGrasa('m', 40), { lo: 23, hi: 34 });
  assert.deepEqual(R.rangoGrasa('m', 60), { lo: 24, hi: 36 });
  assert.deepEqual(R.rangoGrasa('m', 19), { falta: 'edad-fuera' });
  assert.deepEqual(R.rangoGrasa('h', 80), { falta: 'edad-fuera' });
  assert.deepEqual(R.rangoGrasa('', 30), { falta: 'sexo' });
  assert.deepEqual(R.rangoGrasa('h', null), { falta: 'edad' });
});

test('edad desde el año de nacimiento del perfil', () => {
  const ahora = new Date('2026-12-01T12:00');
  assert.equal(R.edadDesde('1987', ahora), 39);
  assert.equal(R.edadDesde('1986', ahora), 40);
  assert.equal(R.edadDesde('', ahora), null);
  assert.equal(R.edadDesde(undefined, ahora), null);
});

test('C-ANA-8: zona sana de cintura y su texto (dentro, en el límite, por encima)', () => {
  const r = R.rangoCintura(178);
  assert.equal(r.hi, 89); assert.equal(r.alto, 106.8);
  assert.equal(R.rangoCintura(null), null);
  assert.deepEqual(R.textoCintura(85, r), { texto: 'Dentro de la zona sana (menos de 89 cm)', donde: 'dentro' });
  assert.deepEqual(R.textoCintura(89, r), { texto: 'Justo en el límite de la zona sana (menos de 89 cm)', donde: 'encima' });
  assert.deepEqual(R.textoCintura(93, r), { texto: 'Te sobran 4 cm para la zona sana (menos de 89 cm)', donde: 'encima' });
  assert.equal(R.textoCintura(82, R.rangoCintura(165)).texto, 'Dentro de la zona sana (menos de 82,5 cm)');
});

test('C-ANA-10: peso por masa magra con grasa reciente (por encima, dentro y por debajo)', () => {
  const pesos = [{ fecha: '2026-11-01', v: 90 }, { fecha: '2026-11-28', v: 84 }];
  // 84 kg con 22 % → magra 65,52 kg; rango de 40-59 años 11-22 % → 73,6-84 kg
  const r = R.rangoPeso({ altura: 178, grasa: { v: 22, fecha: '2026-11-30' }, rg: { lo: 11, hi: 22 }, pesos });
  assert.equal(r.base, 'grasa'); assert.equal(r.lo, 74); assert.equal(r.hi, 84); assert.equal(r.magra, 65.5);
  assert.deepEqual(R.textoPeso(86.5, r), { texto: '2,5 kg por encima del rango (hasta 84 kg)', donde: 'encima' });
  assert.deepEqual(R.textoPeso(80, r), { texto: 'Dentro del rango sano (74-84 kg)', donde: 'dentro' });
  assert.deepEqual(R.textoPeso(72.5, r), { texto: '1,5 kg por debajo del rango (desde 74 kg)', donde: 'debajo' });
  // Los extremos cuentan como dentro
  assert.equal(R.textoPeso(84, r).donde, 'dentro'); assert.equal(R.textoPeso(74, r).donde, 'dentro');
});

test('C-ANA-10: sin grasa, con grasa vieja o sin peso cercano, rango por IMC; sin altura, no se inventa nada', () => {
  const pesos = [{ fecha: '2026-11-28', v: 84 }];
  const imc = R.rangoPeso({ altura: 180, grasa: null, rg: null, pesos });
  assert.deepEqual(imc, { lo: 60, hi: 81, base: 'imc', motivo: 'sin-grasa' }); // 18,5 y 24,9 × 1,8²
  const vieja = R.rangoPeso({ altura: 180, grasa: { v: 20, fecha: '2026-08-01' }, rg: { lo: 11, hi: 22 }, pesos });
  assert.equal(vieja.base, 'imc'); assert.equal(vieja.motivo, 'grasa-vieja');
  const lejos = R.rangoPeso({ altura: 180, grasa: { v: 20, fecha: '2026-11-01' }, rg: { lo: 11, hi: 22 }, pesos });
  assert.equal(lejos.base, 'imc', 'sin un peso a ±14 días de la grasa no hay masa magra');
  const sinRango = R.rangoPeso({ altura: 180, grasa: { v: 20, fecha: '2026-11-28' }, rg: null, pesos });
  assert.equal(sinRango.motivo, 'sin-rango-grasa');
  assert.deepEqual(R.rangoPeso({ altura: null, grasa: null, rg: null, pesos }), { falta: 'altura', motivo: 'sin-grasa' });
});

test('C-ANA-9: texto del % de grasa por encima, dentro y por debajo', () => {
  const r = { lo: 11, hi: 22 };
  assert.equal(R.textoGrasa(25, r).texto, '3 puntos por encima del rango de grasa (11-22 %)');
  assert.equal(R.textoGrasa(23, r).texto, '1 punto por encima del rango de grasa (11-22 %)');
  assert.equal(R.textoGrasa(18, r).texto, 'Dentro del rango sano de grasa (11-22 %)');
  assert.equal(R.textoGrasa(9.5, r).texto, '1,5 puntos por debajo del rango de grasa (11-22 %)');
});

test('textos sin comida ni dietas y sin culpas', () => {
  const todos = [R.textoFalta('imc', 'h'), R.textoFalta('imc', 'm'), R.textoFalta('imc', ''), R.textoFalta('grasa-vieja', 'm'), R.textoFalta('altura'), R.textoFalta('sexo'), R.textoFalta('edad'), R.textoFalta('edad-fuera'),
    R.textoPeso(90, { lo: 70, hi: 80 }).texto, R.textoGrasa(40, { lo: 21, hi: 33 }).texto, R.textoCintura(100, { hi: 89 }).texto].join(' ');
  assert.doesNotMatch(todos, /comid|comer|dieta|calor|culpa|obes|mal\b/i);
  assert.match(R.textoFalta('imc', 'm'), /cintura y cuello y cadera/);
  assert.match(R.textoFalta('imc', 'h'), /cintura y cuello para/);
  assert.match(R.textoFalta('imc', ''), /\(y cadera, en mujeres\)/);
});

// ── Con el estado de la app ──
const conMedidas = (datos, medidas) => { const S = nuevoS(); S.perfil.datos = datos; S.medidas = medidas; return S; };

test('hombre de 41 años con grasa estimada: rangos de 40-59 y peso por masa magra', () => {
  fijarFecha('2026-12-01T12:00');
  const S = conMedidas({ sexo: 'h', altura: 178, nacimiento: '1985' }, [
    { fecha: '2026-10-01', peso: 87, cintura: 95, cuello: 40 },
    { fecha: '2026-11-30', peso: 84.6, cintura: 91, cuello: 40 }]);
  const sa = A.salud(S), rs = R.rangosSalud(sa, S.perfil.datos);
  assert.equal(sa.grasa.fuente, 'estimada');
  assert.equal(sa.series.grasa.length, 2);
  assert.equal(rs.edad, 41);
  assert.deepEqual([rs.grasa.lo, rs.grasa.hi], [11, 22]);
  assert.equal(rs.peso.base, 'grasa');
  assert.match(rs.peso.nota, /masa magra/);
  assert.equal(rs.cintura.hi, 89);
  assert.equal(rs.cintura.texto, 'Te sobran 2 cm para la zona sana (menos de 89 cm)');
  assert.deepEqual(rs.imc, { v: 26.7, lo: 18.5, hi: 24.9, donde: 'encima' });
});

test('mujer de 39 años: la grasa apuntada gana a la estimada del mismo día y la más reciente es la cifra', () => {
  fijarFecha('2026-12-01T12:00');
  const S = conMedidas({ sexo: 'm', altura: 165, nacimiento: '1987' }, [
    { fecha: '2026-11-01', peso: 62, cintura: 74, cuello: 32, cadera: 97, grasa: 30 },
    { fecha: '2026-11-29', peso: 61.2, cintura: 73, cuello: 32, cadera: 97 }]);
  const sa = A.salud(S), rs = R.rangosSalud(sa, S.perfil.datos);
  assert.deepEqual(sa.series.grasa.map(g => g.fuente), ['apuntada', 'estimada']);
  assert.equal(sa.series.grasa[0].v, 30);
  assert.equal(sa.grasa.fecha, '2026-11-29');
  assert.deepEqual([rs.grasa.lo, rs.grasa.hi], [21, 33]);
  assert.equal(rs.cintura.donde, 'dentro');
});

test('sin altura ni grasa: sin rangos de peso ni cintura, y se dice qué falta', () => {
  fijarFecha('2026-12-01T12:00');
  const S = conMedidas({ sexo: 'h', altura: null, nacimiento: '1985' }, [{ fecha: '2026-11-30', peso: 84, cintura: 91 }]);
  const rs = R.rangosSalud(A.salud(S), S.perfil.datos);
  assert.deepEqual(rs.peso, { falta: 'altura', motivo: 'sin-grasa' });
  assert.deepEqual(rs.cintura, { falta: 'altura' });
  assert.equal(rs.imc, null);
});

test('sin grasa pero con altura: peso por IMC con la nota de que el IMC engaña con mucho músculo', () => {
  fijarFecha('2026-12-01T12:00');
  const S = conMedidas({ sexo: 'h', altura: 178, nacimiento: '1985' }, [{ fecha: '2026-11-30', peso: 84.6, cintura: 91 }]);
  const rs = R.rangosSalud(A.salud(S), S.perfil.datos);
  assert.equal(rs.peso.base, 'imc'); assert.deepEqual([rs.peso.lo, rs.peso.hi], [59, 79]);
  assert.equal(rs.peso.texto, '5,6 kg por encima del rango (hasta 79 kg)');
  assert.match(rs.peso.nota, /IMC engaña/);
});

test('grasa sin sexo en el perfil: no hay rango de grasa y el peso cae al IMC diciendo por qué', () => {
  fijarFecha('2026-12-01T12:00');
  const S = conMedidas({ sexo: '', altura: 170, nacimiento: '1990' }, [{ fecha: '2026-11-30', peso: 70, grasa: 25 }]);
  const rs = R.rangosSalud(A.salud(S), S.perfil.datos);
  assert.deepEqual(rs.grasa, { falta: 'sexo' });
  assert.equal(rs.peso.base, 'imc');
  assert.match(rs.peso.nota, /falta tu sexo/);
});
