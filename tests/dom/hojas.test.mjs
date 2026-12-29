// Hojas inferiores accesibles y navegación (PR 13, R10, R23, E8 del informe del 21-11-2026): entran en el
// historial y el botón atrás las cierra sin cambiar la pantalla de debajo, Escape, ✕, fondo inert,
// aria-labelledby, foco al título (sin teclado), cierre al cambiar de ruta, y foco al <h1> al navegar.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { estadoBase, sesionDemo, modulo } from '../ayuda/comun.mjs';
import { montar } from '../ayuda/dom.mjs';

const a = await montar({ ls: { pipos4: estadoBase({ sesiones: { s1: sesionDemo() } }) }, hash: 'hoy' });
after(() => a.cerrar());
const ui = await import(modulo('js/nucleo/ui.js'));
const router = await import(modulo('js/nucleo/router.js'));
const hoja = () => a.doc.querySelector('.hoja');
const atras = async () => { a.w.history.back(); await a.espera(60); await a.tic(); };
const tecla = key => a.doc.dispatchEvent(new a.w.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

test('al abrir: título con nombre del diálogo, foco en el título, ✕ y el resto de la página inert', async () => {
  await a.ir('progreso');
  const panel = ui.abrirHoja('<h2>Medidas de hoy</h2><label>Peso <input id="x-peso"></label>');
  assert.equal(panel.getAttribute('role'), 'dialog');
  assert.equal(panel.getAttribute('aria-modal'), 'true');
  const t = a.doc.getElementById(panel.getAttribute('aria-labelledby'));
  assert.equal(t && t.textContent, 'Medidas de hoy');
  assert.equal(a.doc.activeElement, t, 'el foco va al título, no al campo (no sale el teclado)');
  assert.ok(panel.querySelector('[data-cerrar-hoja][aria-label="Cerrar"]'), 'sin botón ✕');
  assert.ok(a.doc.querySelector('#vista').hasAttribute('inert'));
  assert.ok(a.doc.querySelector('#nav').hasAttribute('inert'));
  a.clic('[data-cerrar-hoja]'); await a.espera(60);
  assert.equal(hoja(), null);
  assert.ok(!a.doc.querySelector('#vista').hasAttribute('inert'), 'el fondo sigue inert tras cerrar');
});

test('con { foco: "campo" } el foco va al primer campo', async () => {
  ui.abrirHoja('<h2>Nombre</h2><input id="x-nombre">', { foco: 'campo' });
  assert.equal(a.doc.activeElement.id, 'x-nombre');
  ui.cerrarHoja(); await a.espera(60);
});

test('E8: el botón atrás cierra la hoja y no cambia la pantalla de debajo', async () => {
  await a.ir('progreso');
  ui.abrirHoja('<h2>Una hoja</h2><p>Hola</p>');
  await a.tic();
  assert.ok(a.w.history.state && a.w.history.state.piposHoja, 'la hoja no está en el historial');
  await atras();
  assert.equal(hoja(), null, 'la hoja sigue abierta tras «atrás»');
  assert.equal(a.w.location.hash, '#progreso');
  assert.ok(!a.doc.body.classList.contains('con-hoja'));
  // Y el siguiente «atrás» ya cambia de pantalla
  await a.ir('ejercicios');
  await atras();
  assert.equal(a.w.location.hash, '#progreso');
});

test('cerrar con ✕ quita también su entrada del historial (atrás no se queda «muerto»)', async () => {
  await a.ir('perfil'); await a.ir('ejercicios');
  ui.abrirHoja('<h2>Otra</h2>');
  await a.tic();
  a.clic('[data-cerrar-hoja]'); await a.espera(60);
  assert.ok(!(a.w.history.state && a.w.history.state.piposHoja));
  await atras();
  assert.equal(a.w.location.hash, '#perfil');
});

test('Escape cierra; una hoja fija (espera de la IA) con «atrás» pulsa su botón [data-atras]', async () => {
  ui.abrirHoja('<h2>Con Escape</h2>');
  tecla('Escape'); await a.espera(60);
  assert.equal(hoja(), null);
  let cancelada = 0;
  router.acciones({ 'prueba.cancelar': () => { cancelada++; ui.cerrarHoja(); } });
  ui.abrirHoja('<h2>Esperando</h2><button class="btn" data-act="prueba.cancelar" data-atras>Cancelar</button>', { fija: true });
  await a.tic();
  assert.equal(hoja().querySelector('[data-cerrar-hoja]'), null, 'una hoja fija no lleva ✕');
  await atras();
  assert.equal(cancelada, 1, 'atrás no canceló la espera');
  assert.equal(hoja(), null);
});

test('confirmar() responde «no» si la hoja se cierra con atrás', async () => {
  const r = ui.confirmar('¿Seguro?');
  await a.tic();
  assert.match(hoja().getAttribute('aria-labelledby'), /hoja-t-/);
  await atras();
  assert.equal(await r, false);
});

test('cerrar y navegar a la vez: se llega a la pantalla nueva sin hoja y sin entrada colgando', async () => {
  await a.ir('hoy');
  ui.abrirHoja('<h2>Antes de ir</h2>');
  await a.tic();
  router.ir('progreso');
  await a.esperar(() => a.w.location.hash === '#progreso');
  await a.tic();
  assert.equal(hoja(), null);
  await atras();
  assert.equal(a.w.location.hash, '#hoy', 'atrás tras navegar desde una hoja no vuelve a la pantalla anterior');
});

test('al cambiar de pantalla, la hoja se cierra y el foco va al título de la nueva', async () => {
  await a.ir('hoy');
  ui.abrirHoja('<h2>Hoja de Hoy</h2>');
  await a.ir('ejercicios');
  assert.equal(hoja(), null, 'la hoja se quedó encima de otra pantalla');
  const h1 = a.doc.querySelector('#vista h1');
  assert.equal(a.doc.activeElement, h1, 'el foco no está en el h1 de la pantalla nueva');
  assert.equal(h1.getAttribute('tabindex'), '-1');
});

test('las pestañas son enlaces con aria-current en la activa', async () => {
  await a.ir('progreso');
  const activas = [...a.doc.querySelectorAll('#nav a[aria-current="page"]')].map(x => x.getAttribute('href'));
  assert.deepEqual(activas, ['#progreso']);
  assert.equal(a.doc.querySelectorAll('#nav a.pestana').length, 5);
});

test('avisos: icono + texto; los errores no se van solos y se cierran con su ✕', async () => {
  ui.aviso('Guardado');
  const el = a.doc.querySelector('#aviso');
  assert.equal(el.getAttribute('role'), 'status');
  assert.ok(el.querySelector('svg.icono'));
  ui.aviso('No se pudo', 'error');
  assert.equal(el.getAttribute('role'), 'alert');
  await a.espera(3500);
  assert.match(el.textContent, /No se pudo/, 'el error se fue solo');
  a.clic('[data-cerrar-aviso]');
  assert.ok(el.hidden);
});

test('avisos con acción («Deshacer»): botón escapado, una sola vez, dura más, se invalida con otro aviso', async () => {
  const el = a.doc.querySelector('#aviso');
  // Sin acción, como siempre: sin botones y sin quedarse con el toque
  ui.aviso('Guardado');
  assert.equal(el.querySelector('button'), null);
  assert.ok(el.classList.contains('aviso--solo'));
  let veces = 0;
  ui.aviso('Quitado: <b>x</b>', 'info', { accion: { texto: '<i>Deshacer</i>', fn: () => { veces++; } } });
  const b = el.querySelector('[data-aviso-accion]');
  assert.ok(b, 'pinta el botón');
  assert.equal(b.tagName, 'BUTTON'); assert.equal(b.type, 'button');
  assert.equal(b.textContent, '<i>Deshacer</i>', 'el texto va escapado');
  assert.equal(el.querySelector('i'), null); assert.equal(el.querySelector('.aviso-texto b'), null);
  assert.equal(el.getAttribute('role'), 'status');
  assert.ok(!el.classList.contains('aviso--solo'), 'con acción se puede tocar');
  assert.equal(b.hasAttribute('onclick') || b.hasAttribute('style'), false);
  // Recién pintado no responde (doble toque en una × de abajo); con el teclado se llega a él (no está oculto ni inert)
  a.clic('[data-aviso-accion]');
  assert.equal(veces, 0, 'el toque inmediato no cuenta');
  assert.equal(el.hidden, false);
  assert.equal(b.tabIndex, 0); assert.ok(!el.closest('[inert]'));
  // Dura más que uno breve (3,2 s) y, con el foco en el botón, no se va
  await a.espera(3500);
  assert.equal(el.hidden, false, 'con acción dura más');
  b.focus();
  await a.espera(4000);
  assert.equal(el.hidden, false, 'con el foco dentro no se va');
  a.clic('[data-aviso-accion]');
  assert.equal(veces, 1);
  assert.ok(el.hidden, 'se oculta al pulsar');
  a.clic('#aviso'); assert.equal(veces, 1);
  // Un aviso nuevo invalida la acción anterior; el botón viejo ya no existe
  let otra = 0;
  ui.aviso('Quitado: y', 'info', { accion: { texto: 'Deshacer', fn: () => { otra++; } } });
  const viejo = el.querySelector('[data-aviso-accion]');
  ui.aviso('Guardado');
  assert.equal(el.querySelector('[data-aviso-accion]'), null);
  viejo.dispatchEvent(new a.w.MouseEvent('click', { bubbles: true }));
  assert.equal(otra, 0, 'la acción anterior ya no vale');
  // Sola, sin foco: se va pasados unos 7 s y la acción deja de valer
  ui.aviso('Quitado: z', 'info', { accion: { texto: 'Deshacer', fn: () => { otra++; } } });
  await a.espera(7200);
  assert.ok(el.hidden, 'se va sola');
  // El fijo también la invalida
  ui.aviso('Quitado: w', 'info', { accion: { texto: 'Deshacer', fn: () => { otra++; } } });
  ui.avisoFijo('<p>No se puede guardar</p>');
  assert.equal(el.querySelector('[data-aviso-accion]'), null);
  ui.quitarAvisoFijo();
  assert.equal(otra, 0);
  // Un error no lleva acción: su ✕ y la rejilla de siempre
  ui.aviso('No se pudo', 'error', { accion: { texto: 'Deshacer', fn: () => { otra++; } } });
  assert.equal(el.querySelector('[data-aviso-accion]'), null);
  assert.ok(el.querySelector('[data-cerrar-aviso]'));
  assert.ok(!el.classList.contains('aviso--accion'));
  a.clic('[data-cerrar-aviso]');
});

test('ocupado(): el botón dice qué hace y lleva aria-busy; al terminar vuelve a ser el de antes', () => {
  const b = a.doc.createElement('button'); b.textContent = 'Guardar';
  const listo = ui.ocupado(b);
  assert.equal(b.getAttribute('aria-busy'), 'true');
  assert.match(b.textContent, /Guardando…/);
  listo();
  assert.equal(b.textContent, 'Guardar');
  assert.ok(!b.hasAttribute('aria-busy'));
});

// ── Revisión del PR 13 ──
test('al cerrar una hoja cuyo botón ya no existe (pantalla repintada), el foco va a su equivalente o al h1', async () => {
  await a.ir('perfil');
  a.clic('[data-act="perfil.grupo"][data-v="lesiones"]'); await a.tic();
  const abre = a.doc.querySelector('#vista [data-act="perfil.lesion"]');
  abre.focus();
  a.clic(abre); await a.esperar(() => hoja());
  router.pintar(); // la pantalla de debajo se repinta (p. ej. al guardar)
  assert.ok(!abre.isConnected);
  ui.cerrarHoja(); await a.espera(60);
  const f = a.doc.activeElement;
  assert.equal(f.dataset.act, 'perfil.lesion', `el foco quedó en ${f.tagName}`);
  // Sin equivalente: al título de la pantalla
  const b = a.doc.createElement('button'); b.dataset.act = 'prueba.nada'; a.doc.querySelector('#vista').append(b); b.focus();
  ui.abrirHoja('<h2>Otra</h2>');
  b.remove();
  ui.cerrarHoja(); await a.espera(60);
  assert.equal(a.doc.activeElement, a.doc.querySelector('#vista h1'));
  assert.equal(a.doc.activeElement.getAttribute('tabindex'), '-1');
});

test('los chips «Qué es» de la lesión llevan aria-pressed y se actualiza al elegir', async () => {
  await a.ir('perfil');
  a.clic('[data-act="perfil.grupo"][data-v="lesiones"]'); await a.tic();
  a.clic('[data-act="perfil.lesion"]'); await a.esperar(() => a.doc.querySelector('#l-tipo'));
  const estados = () => [...a.doc.querySelectorAll('#l-tipo .chip')].map(c => c.getAttribute('aria-pressed'));
  assert.deepEqual(estados().filter(x => x === 'true').length, 1);
  assert.ok(estados().every(x => x === 'true' || x === 'false'));
  a.clic(a.doc.querySelectorAll('#l-tipo .chip')[2]);
  assert.deepEqual(estados(), ['false', 'false', 'true']);
  ui.cerrarHoja(); await a.espera(60);
});

test('check-in: al tocar una opción, la hoja se repinta y el foco sigue en esa opción (no en el título)', async () => {
  await a.ir('hoy');
  const b = a.doc.createElement('button'); b.dataset.act = 'entrenador.prepararHoy'; a.doc.querySelector('#vista').append(b);
  a.clic(b); await a.esperar(() => a.doc.querySelector('.hoja.checkin'));
  a.clic('[data-act="entrenador.ciCompleto"]'); await a.esperar(() => a.doc.querySelector('.hoja.checkin [data-act="entrenador.ci"]')); // M21
  const sel = '.hoja [data-act="entrenador.ci"][data-k="minutos"][data-v="45"]';
  const chip = a.doc.querySelector(sel);
  chip.focus(); a.clic(chip); await a.tic();
  assert.notEqual(a.doc.querySelector(sel), chip, 'la hoja no se repintó');
  assert.equal(a.doc.activeElement, a.doc.querySelector(sel));
  ui.cerrarHoja(); await a.espera(60);
});

test('espera de la IA: atrás no cancela en silencio, pregunta; «No» sigue esperando y «Sí» cancela', async () => {
  let cancelada = 0;
  router.acciones({ 'prueba.cancelarIA': () => { cancelada++; ui.cerrarHoja(); } });
  ui.abrirHoja('<h2>Preparando</h2><button class="btn" data-act="prueba.cancelarIA" data-atras data-atras-pregunta="¿Cancelar y hacerla con la app?">Cancelar</button>', { fija: true });
  await a.tic();
  await atras();
  assert.equal(cancelada, 0, 'canceló sin preguntar');
  assert.ok(hoja(), 'la espera se cerró');
  assert.match(hoja().querySelector('.hoja-pregunta').textContent, /¿Cancelar y hacerla con la app\?/);
  assert.ok(a.w.history.state && a.w.history.state.piposHoja, 'sin entrada para el siguiente atrás');
  a.clic('.hoja-pregunta [data-respuesta="no"]');
  assert.equal(hoja().querySelector('.hoja-pregunta'), null);
  assert.equal(cancelada, 0);
  tecla('Escape');
  a.clic('.hoja-pregunta [data-respuesta="si"]'); await a.espera(60);
  assert.equal(cancelada, 1);
  assert.equal(hoja(), null);
});

test('el logo de la cabecera lleva a Hoy', () => {
  const l = a.doc.querySelector('.cab a.logo');
  assert.equal(l.getAttribute('href'), '#hoy');
  assert.match(l.querySelector('img').getAttribute('alt'), /Pipos Fitness/);
});
