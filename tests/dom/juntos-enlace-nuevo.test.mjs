// El enlace de «Entrenar juntos» abierto en un móvil sin dueño (p. ej. el navegador del iPhone de la pareja, que
// no comparte datos con la app instalada): tras elegir de quién es el móvil se vuelve a la pantalla del enlace
// (incidencia del 28-12-2026). C-JUNTOS-2.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { fijarFecha, modulo } from '../ayuda/comun.mjs';
import { montar } from '../ayuda/dom.mjs';

fijarFecha('2026-12-07T09:00');
const JM = await import(modulo('js/areas/entrenador/juntos.js'));
const c = JM.codigoNuevo();
const a = await montar({ ls: {}, hash: `juntos/${c}` });
after(() => a.cerrar());

test('sin dueño: bienvenida y, al elegir, vuelve al enlace con el código', async () => {
  await a.esperar(() => a.doc.querySelector('[data-act="bienvenida.elegir"][data-v="virginia"]'));
  a.clic('[data-act="bienvenida.elegir"][data-v="virginia"]');
  await a.esperar(() => a.doc.querySelector('[data-act="perfil.juntosEnlace"]'), { que: 'la pantalla del enlace' });
  assert.equal(a.doc.querySelector('[data-act="perfil.juntosEnlace"]').dataset.v, c);
  assert.match(a.doc.querySelector('.codigo-juntos').textContent, new RegExp(JM.codigoBonito(c)));
});
