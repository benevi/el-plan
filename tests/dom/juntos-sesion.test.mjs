// La sesión juntos en pantalla (jsdom, la app real): una sola línea discreta bajo el resumen del día, aparte de las
// razones, y nada en una sesión normal. C-JUNTOS-11 (propuesta).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { estadoBase, sesionDemo, modulo } from '../ayuda/comun.mjs';
import { montar } from '../ayuda/dom.mjs';

const { LINEA_JUNTOS } = await import(modulo('js/areas/entrenador/dia.js'));
const juntos = sesionDemo('s1', { explicacion: ['Cuerpo completo A para ganar músculo.', LINEA_JUNTOS, 'Dosis para ganar músculo.'] });
const sola = sesionDemo('s2', { explicacion: ['Cuerpo completo A para ganar músculo.', 'Dosis para ganar músculo.'] });
const a = await montar({ ls: { pipos4: estadoBase({ sesiones: { s1: juntos, s2: sola } }) }, hash: 'hoy' });
after(() => a.cerrar());
const $ = s => a.doc.querySelector(s);

test('C-JUNTOS-11: en un día común, «Sesión juntos: …» una vez, bajo el resumen y fuera de las razones', async () => {
  await a.ir('sesion/s1');
  const p = $('.porque-bloque .nota-juntos');
  assert.ok(p, 'la línea está');
  assert.equal(p.textContent, LINEA_JUNTOS);
  assert.equal(a.doc.querySelectorAll('.nota-juntos').length, 1);
  assert.equal(p.previousElementSibling.className, 'porque', 'justo bajo el resumen');
  const razones = [...a.doc.querySelectorAll('.porque-bloque .tecnica-texto li')].map(li => li.textContent);
  assert.deepEqual(razones, ['Dosis para ganar músculo.']);
  assert.ok(!p.hasAttribute('style'));
});

test('C-JUNTOS-11: una sesión normal no lleva la línea', async () => {
  await a.ir('sesion/s2');
  assert.equal($('.nota-juntos'), null);
});
