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
    assert.match(g.querySelector('.g-leyenda').textContent, /Rango sano|Zona sana/);
    assert.match(g.querySelector('.tabla-datos caption').textContent, /Rango sano|Zona sana/);
  }
  assert.match(grasa.querySelector('.grafico-titulo').textContent, /\(estimado\)/);
  assert.equal(grasa.querySelector('.grafico-estado').textContent, 'Dentro del rango sano de grasa (11-22 %)');
  assert.equal(cintura.querySelector('.grafico-estado').textContent, 'Te sobran 2 cm para la zona sana (menos de 89 cm)');
  assert.equal(cintura.querySelector('.grafico-estado').dataset.donde, 'encima');
  assert.match(peso.querySelector('.grafico-estado').textContent, /^Dentro del rango sano \(\d+-\d+ kg\)$/);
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
  // Masa magra 49 × 0,64 = 31,36 kg → 39,7-46,8 kg: 49 kg queda 2 kg por encima de 47
  assert.equal(graficoDe('Peso').querySelector('.grafico-estado').textContent, '2 kg por encima del rango (hasta 47 kg)');
  assert.equal(graficoDe('Cintura').querySelector('.grafico-estado').textContent, 'Dentro de la zona sana (menos de 82,5 cm)');
});

test('peso por debajo del rango por IMC', async () => {
  await ver({ sexo: 'm', altura: 170, nacimiento: String(año - 30) }, [{ fecha: hace(20), peso: 52 }, { fecha: hace(2), peso: 51.5 }]);
  const peso = graficoDe('Peso');
  assert.equal(peso.querySelector('.grafico-estado').textContent, '1,5 kg por debajo del rango (desde 53 kg)');
  assert.equal(peso.querySelector('.grafico-estado').dataset.donde, 'debajo');
  assert.match(peso.textContent, /IMC engaña: apunta cintura y cuello y cadera/);
});

test('una sola medida: la cifra con su rango en texto, sin gráfico', async () => {
  const sec = await ver({ sexo: 'h', altura: 178, nacimiento: String(año - 41) }, [{ fecha: hace(1), peso: 84.6, cintura: 91 }]);
  assert.equal(sec.querySelectorAll('.grafico svg').length, 0);
  const peso = graficoDe('Peso');
  assert.equal(peso.querySelector('.grafico-estado').textContent, '5,6 kg por encima del rango (hasta 79 kg)');
  assert.match(peso.textContent, /Rango sano: 59-79 kg/);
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
