// Progreso › Salud en pantalla (jsdom) con los rangos sanos (C-ANA-8 a C-ANA-12): banda sombreada en los gráficos
// de peso, cintura y % de grasa, leyenda y texto alternativo con el rango, la línea de cuánto se está fuera y,
// con una sola medida, la cifra con su rango en texto.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { estadoBase, modulo } from '../ayuda/comun.mjs';
import { montar } from '../ayuda/dom.mjs';

const a = await montar({ ls: { pipos4: estadoBase() }, hash: 'perfil' });
after(() => a.cerrar());
const $ = s => a.doc.querySelector(s);
const $$ = s => [...a.doc.querySelectorAll(s)];
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const hace = n => { const d = new Date(); d.setDate(d.getDate() - n); return iso(d); };
const año = new Date().getFullYear();
async function ver(datos, medidas) {
  const b = estadoBase();
  b.perfil.datos = datos; b.medidas = medidas;
  a.w.localStorage.setItem('pipos4', JSON.stringify(b));
  a.estado.cargar();
  await a.ir('hoy'); await a.ir('progreso');
  return $('section[aria-labelledby="t-s"]');
}
const graficoDe = titulo => $$('section[aria-labelledby="t-s"] .grafico').find(g => g.querySelector('.grafico-titulo').textContent.startsWith(titulo));

test('hombre de 41 años con cuello: bandas en peso, cintura y grasa, con leyenda, texto alternativo y tabla', async () => {
  const sec = await ver({ sexo: 'h', altura: 178, nacimiento: String(año - 41) }, [
    { fecha: hace(60), peso: 87, cintura: 95, cuello: 40 }, { fecha: hace(30), peso: 85.8, cintura: 93, cuello: 40 }, { fecha: hace(1), peso: 84.6, cintura: 91, cuello: 40 }]);
  const peso = graficoDe('Peso'), cintura = graficoDe('Cintura'), grasa = graficoDe('% de grasa');
  for (const g of [peso, cintura, grasa]) {
    assert.ok(g.querySelector('svg .g-banda .g-banda-zona'), 'banda sombreada');
    assert.ok(!g.querySelector('svg .g-area'), 'sin área bajo la línea, para que la banda se lea');
    assert.match(g.querySelector('svg').getAttribute('aria-label'), /Rango sano|Zona sana/);
    assert.match(g.querySelector('.g-leyenda:not(.g-leyenda--tipos)').textContent, /Rango sano|Zona sana/);
    assert.match(g.querySelector('.tabla-datos caption').textContent, /Rango sano|Zona sana/);
  }
  assert.match(grasa.querySelector('.grafico-titulo').textContent, /\(estimado\)/);
  assert.equal(grasa.querySelector('.grafico-estado').textContent, 'Dentro del rango sano de grasa (11-22 %)');
  assert.equal(cintura.querySelector('.grafico-estado').textContent, 'Te sobran 2 cm para la zona sana (menos de 89 cm)');
  assert.equal(cintura.querySelector('.grafico-estado').dataset.donde, 'encima');
  assert.match(peso.querySelector('.grafico-estado').textContent, /^Dentro del rango sano \([\d,]+-[\d,]+ kg\)$/);
  assert.match(peso.textContent, /masa magra/);
  // La banda queda dentro del área del gráfico aunque el límite (89) esté por debajo de todos los datos
  const zona = cintura.querySelector('.g-banda-zona');
  assert.ok(+zona.getAttribute('height') > 10, 'la banda de la cintura se ve');
  // IMC solo como dato secundario, en la lista
  const imc = $$('.datos-lista li').find(li => /IMC/.test(li.textContent));
  assert.match(imc.textContent, /26,7 · OMS 18,5-24,9/);
  assert.match(sec.textContent, /Gallagher/);
  assert.ok(!a.pantallaRota());
});

test('mujer de 39 años por encima del rango de grasa: lo dice claro, sin alarma', async () => {
  await ver({ sexo: 'm', altura: 165, nacimiento: String(año - 39) }, [
    { fecha: hace(40), peso: 50, cintura: 70, grasa: 34 }, { fecha: hace(2), peso: 49, cintura: 69, grasa: 36 }]);
  assert.equal(graficoDe('% de grasa').querySelector('.grafico-estado').textContent, '3 puntos por encima del rango de grasa (21-33 %)');
  // Masa magra 49 × 0,64 = 31,36 kg → 39,7-46,8 kg: 49 kg queda 2,2 kg por encima
  assert.equal(graficoDe('Peso').querySelector('.grafico-estado').textContent, '2,2 kg por encima del rango (hasta 46,8 kg)');
  assert.equal(graficoDe('Cintura').querySelector('.grafico-estado').textContent, 'Dentro de la zona sana (menos de 82,5 cm)');
});

test('peso por debajo del rango por IMC', async () => {
  await ver({ sexo: 'm', altura: 170, nacimiento: String(año - 30) }, [{ fecha: hace(20), peso: 52 }, { fecha: hace(2), peso: 51.5 }]);
  const peso = graficoDe('Peso');
  assert.equal(peso.querySelector('.grafico-estado').textContent, '1,9 kg por debajo del rango (desde 53,4 kg)');
  assert.equal(peso.querySelector('.grafico-estado').dataset.donde, 'debajo');
  assert.match(peso.textContent, /IMC engaña: apunta cintura, cuello y cadera/);
});

test('una sola medida: la cifra con su rango en texto, sin gráfico', async () => {
  const sec = await ver({ sexo: 'h', altura: 178, nacimiento: String(año - 41) }, [{ fecha: hace(1), peso: 84.6, cintura: 91 }]);
  assert.equal(sec.querySelectorAll('.grafico svg').length, 0);
  const peso = graficoDe('Peso');
  assert.equal(peso.querySelector('.grafico-estado').textContent, '5,6 kg por encima del rango (hasta 79 kg)');
  assert.match(peso.textContent, /Rango sano: 58,5-79 kg/);
  assert.match(graficoDe('Cintura').textContent, /Zona sana: menos de 89 cm/);
});

test('sin altura: no se inventa ningún rango y se dice qué falta', async () => {
  const sec = await ver({ sexo: 'h', altura: null, nacimiento: '' }, [{ fecha: hace(30), peso: 85, cintura: 92 }, { fecha: hace(1), peso: 84, cintura: 91 }]);
  assert.equal(sec.querySelectorAll('.g-banda').length, 0);
  assert.equal(sec.querySelectorAll('.grafico-estado').length, 0);
  assert.match(sec.textContent, /Para ver tu rango falta tu altura \(Perfil › Mis datos\)/);
  assert.ok(sec.querySelector('.g-area'), 'sin banda, el gráfico es el de siempre');
});

test('linea(): la escala incluye la banda aunque los datos estén fuera', async () => {
  const G = await import(modulo('js/areas/progreso/graficos.js'));
  const html = G.linea({ titulo: 'Peso', unidad: 'kg', valores: [100, 99], etiquetas: ['a', 'b'], paso: 1, banda: { lo: 60, hi: 80, texto: 'Rango sano: 60-80 kg' } });
  const ejes = [...html.matchAll(/class="g-eje"[^>]*>([\d,]+)</g)].map(m => +m[1].replace(',', '.'));
  assert.ok(Math.min(...ejes) <= 60 && Math.max(...ejes) >= 100, `eje ${ejes}`);
  assert.match(html, /<caption>Rango sano: 60-80 kg<\/caption>/);
});

// ── Revisión del PR #60 y añadido de Víctor (01-12-2026) ──

test('% de grasa: puntos rellenos si son apuntados y huecos si son estimados, con leyenda, tabla y texto alternativo', async () => {
  await ver({ sexo: 'm', altura: 165, nacimiento: String(año - 39) }, [
    { fecha: hace(60), peso: 62, cintura: 75, cuello: 32, cadera: 98, grasa: 30 },
    { fecha: hace(30), peso: 61.5, cintura: 74, cuello: 32, cadera: 97 },
    { fecha: hace(2), peso: 61, cintura: 73, cuello: 32, cadera: 97, grasa: 29 }]);
  const g = graficoDe('% de grasa');
  const tipos = [...g.querySelectorAll('svg .g-punto')].map(c => c.getAttribute('class'));
  assert.deepEqual(tipos, ['g-punto g-punto--apuntado', 'g-punto g-punto--estimado', 'g-punto g-punto--apuntado']);
  assert.match(g.querySelector('.g-leyenda--tipos').textContent, /apuntado.*estimado/);
  assert.match(g.querySelector('svg').getAttribute('aria-label'), /rellenos, apuntados \(2\); huecos, estimados con las medidas \(1\)/);
  const filas = [...g.querySelectorAll('.tabla-datos tbody tr')].map(tr => tr.lastElementChild.textContent);
  assert.deepEqual(filas, ['apuntado', 'estimado', 'apuntado']);
  assert.equal(g.querySelector('.tabla-datos thead tr').children.length, 3);
  assert.match(g.querySelector('.g-foco').dataset.v, /\(apuntado\)$/);
  // Peso y cintura no llevan esa marca
  assert.equal(graficoDe('Peso').querySelector('.g-leyenda--tipos'), null);
  // Sin estilos en línea (CSP)
  assert.doesNotMatch($('.salud-medidas').innerHTML, /style=/);
});

test('cintura/altura e IMC en el borde no se contradicen con las líneas de cintura y peso', async () => {
  await ver({ sexo: 'h', altura: 176, nacimiento: String(año - 41) }, [{ fecha: hace(20), peso: 77, cintura: 87.4 }, { fecha: hace(2), peso: 77.1, cintura: 87.5 }]);
  const lista = $$('.datos-lista li').map(li => li.textContent.replace(/\s+/g, ' ').trim());
  assert.ok(lista.some(t => /0,49 saludable/.test(t)), lista.join(' | '));
  assert.equal(graficoDe('Cintura').querySelector('.grafico-estado').textContent, 'Dentro de la zona sana (menos de 88 cm)');
  assert.ok(lista.some(t => /IMC\s*24,9/.test(t)), lista.join(' | '));
  assert.match(graficoDe('Peso').querySelector('.grafico-estado').textContent, /^Dentro del rango sano/);
});

test('un % de grasa de hace más de 90 días dice de cuándo es', async () => {
  await ver({ sexo: 'h', altura: 178, nacimiento: String(año - 41) }, [{ fecha: hace(130), peso: 85, cintura: 92, cuello: 40 }, { fecha: hace(2), peso: 84, cintura: 91 }]);
  assert.match(graficoDe('% de grasa').querySelector('.grafico-cifra').textContent, /de hace 4 meses/);
  assert.match(graficoDe('Peso').textContent, /de más de 3 meses antes que tu último peso/);
});

test('antigüedad: a los 91 días dice «más de 3 meses», igual que la nota del peso', async () => {
  await ver({ sexo: 'h', altura: 178, nacimiento: String(año - 41) }, [{ fecha: hace(91), peso: 85, cintura: 92, cuello: 40 }, { fecha: hace(0), peso: 84, cintura: 91 }]);
  assert.match(graficoDe('% de grasa').querySelector('.grafico-cifra').textContent, /de hace más de 3 meses/);
  assert.match(graficoDe('Peso').textContent, /de más de 3 meses antes que tu último peso/);
  const I = await import(modulo('js/areas/progreso/indice.js'));
  assert.equal(I.antiguedad(hace(90)), '');
  for (const d of [91, 100, 121]) assert.equal(I.antiguedad(hace(d)), 'de hace más de 3 meses', String(d));
  assert.equal(I.antiguedad(hace(122)), 'de hace 4 meses');
  assert.equal(I.antiguedad(hace(400)), 'de hace más de un año');
});

test('cintura con un límite que no cabe en una décima (175,9 cm): «hasta 87,9 cm», sin contradicción', async () => {
  await ver({ sexo: 'h', altura: 175.9, nacimiento: String(año - 41) }, [{ fecha: hace(20), cintura: 88.5 }, { fecha: hace(2), cintura: 87.96 }]);
  const c = graficoDe('Cintura');
  assert.equal(c.querySelector('.grafico-estado').textContent, 'Te sobran 0,1 cm para la zona sana (hasta 87,9 cm)');
  assert.match(c.querySelector('.g-leyenda').textContent, /Zona sana: hasta 87,9 cm/);
  await ver({ sexo: 'h', altura: 175.9, nacimiento: String(año - 41) }, [{ fecha: hace(20), cintura: 88 }, { fecha: hace(2), cintura: 87.9 }]);
  assert.equal(graficoDe('Cintura').querySelector('.grafico-estado').textContent, 'Dentro de la zona sana (hasta 87,9 cm)');
});

test('toda la sección Salud, sin comida ni dietas (en todos los casos de lectura del peso)', async () => {
  const casos = [['perder', [80, 79.9, 79.8, 79.8]], ['perder', [80, 78.5, 77, 75.5]], ['perder', [80, 80.5, 81, 81.5]], ['perder', [80, 79.5, 79, 78.5]],
    ['musculo', [70, 70, 70, 70]], ['musculo', [70, 69, 68, 67]], ['musculo', [70, 71, 72, 73]], ['musculo', [70, 70.2, 70.4, 70.6]], ['salud', [70, 70, 70, 70]]];
  const vistos = new Set();
  for (const [obj, pesos] of casos) {
    const b = estadoBase();
    b.perfil.objetivos = [obj]; b.perfil.datos = { sexo: 'h', altura: 178, nacimiento: String(año - 41) };
    b.medidas = pesos.map((p, i) => ({ fecha: hace(28 - i * 9), peso: p, cintura: 90 }));
    a.w.localStorage.setItem('pipos4', JSON.stringify(b)); a.estado.cargar();
    await a.ir('hoy'); await a.ir('progreso');
    const txt = $('section[aria-labelledby="t-s"]').textContent;
    const l = $('.prog-lectura'); if (l) vistos.add(l.textContent);
    assert.doesNotMatch(txt, /comid|comer|\bcome\b|dieta|calor|aliment/i, `${obj} ${pesos}`);
  }
  assert.ok(vistos.size >= 5, [...vistos].join(' | '));
  // Y el texto de Salud sin medidas
  const b = estadoBase(); b.medidas = [];
  a.w.localStorage.setItem('pipos4', JSON.stringify(b)); a.estado.cargar();
  await a.ir('hoy'); await a.ir('progreso');
  assert.doesNotMatch(a.vista().textContent, /comid|comer|dieta/i);
});
