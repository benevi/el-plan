// «Entreno con alguien que puede ayudarme» en pantalla (jsdom), decisión de Víctor del 01-12-2026 (C-AYUDA-1 a 6):
// el interruptor de Perfil › Mi entreno dice para qué sirve y guarda la misma clave (`acompañado`), la nota de la barra
// libre sale en la sesión (sin ayudante o con compañero) y, con epilepsia y sin acompañante, el check-in y «Tu semana»
// no ofrecen la piscina y dicen por qué.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { estadoBase, semanaRef } from '../ayuda/comun.mjs';
import { montar } from '../ayuda/dom.mjs';

const a = await montar({ ls: { pipos4: estadoBase() }, hash: 'perfil' });
after(() => a.cerrar());
const $ = s => a.doc.querySelector(s);
const $$ = s => [...a.doc.querySelectorAll(s)];
const sinHojas = () => { for (const f of $$('.hoja-fondo')) f.parentNode.removeChild(f); };
async function reiniciar(datos, hash = 'hoy') {
  a.w.localStorage.setItem('pipos4', JSON.stringify(datos));
  a.w.localStorage.removeItem('pipos-temporizador');
  a.estado.cargar();
  sinHojas();
  await a.ir(hash === 'perfil' ? 'hoy' : 'perfil'); await a.ir(hash);
}
const conPerfil = p => { const b = estadoBase(); Object.assign(b.perfil, p); return b; };
const miEntreno = async () => {
  a.clic('[data-act="perfil.grupo"][data-v="entreno"]');
  await a.esperar(() => $('[data-cambio="perfil.acompañado"]'));
};
const cambiar = (el, v) => { el.checked = v; el.dispatchEvent(new a.w.Event('change', { bubbles: true })); };

test('Perfil › Mi entreno: el interruptor dice para qué sirve, con su ayuda, y guarda `acompañado`', async () => {
  await reiniciar(estadoBase(), 'perfil');
  await miEntreno();
  const c = $('[data-cambio="perfil.acompañado"]');
  assert.equal(c.closest('label').textContent.trim(), 'Entreno con alguien que puede ayudarme');
  assert.equal(c.getAttribute('aria-describedby'), 'p-acomp-ayuda');
  assert.equal($('#p-acomp-ayuda').textContent, 'Si alguien puede ayudarte con la barra libre pesada, la app te deja trabajar con la dosis normal; sin nadie, deja margen y propone alternativas seguras.');
  assert.equal(c.checked, false);
  cambiar(c, true); await a.tic();
  assert.equal(a.estado.estado().perfil.acompañado, true);
  await a.esperar(() => a.guardado() && a.guardado().perfil.acompañado === true);
  cambiar($('[data-cambio="perfil.acompañado"]'), false); await a.tic();
  assert.equal(a.estado.estado().perfil.acompañado, false);
  assert.ok(!a.pantallaRota());
});

test('Perfil › Mi entreno con epilepsia: la ayuda dice que la piscina va solo si lo marcas', async () => {
  await reiniciar(conPerfil({ lugares: ['gym', 'piscina'], salud: { epilepsia: true } }), 'perfil');
  await miEntreno();
  assert.match($('#p-acomp-ayuda').textContent, /Con epilepsia, la piscina solo si lo marcas\.$/);
});

async function suelto(id) {
  await a.ir('ejercicios');
  a.clic(`[data-act="ejercicios.ficha"][data-id="${id}"]`); await a.esperar(() => $('.hoja .ficha'));
  a.clic('.hoja [data-act="ejercicios.suelto"]'); await a.esperar(() => /^#sesion\//.test(a.w.location.hash)); await a.tic();
  return $('.sesion-ej .nota-ej');
}
test('Sesión: la barra libre lleva su nota, sin ayudante o con compañero', async () => {
  await reiniciar(estadoBase());
  let nota = await suelto('press-banca-barra');
  assert.ok(nota, 'la nota se ve');
  assert.match(nota.textContent, /^Sin ayudante: deja 2 repeticiones de margen y usa los topes de seguridad del rack\./);
  await reiniciar(conPerfil({ acompañado: true }));
  nota = await suelto('press-banca-barra');
  assert.match(nota.textContent, /^Pide a tu compañero que te ayude en las últimas repeticiones\./);
  assert.doesNotMatch(nota.textContent, /Sin ayudante/);
  // Un ejercicio que no pide ayudante no lleva ninguna de las dos.
  await reiniciar(conPerfil({ acompañado: true }));
  nota = await suelto('press-pecho-maquina');
  assert.ok(!nota || !/compañero|Sin ayudante/.test(nota.textContent));
});

test('Ejercicios: con epilepsia y sin acompañante, la barra libre pesada y la natación dicen por qué no se pueden hacer sueltas', async () => {
  await reiniciar(conPerfil({ lugares: ['gym', 'piscina'], nadar25: true, salud: { epilepsia: true } }));
  await a.ir('ejercicios');
  for (const [id, re] of [['press-banca-barra', /tu epilepsia, la barra libre pesada solo si entrenas con alguien/], ['crol', /Con epilepsia, la piscina solo si entrenas con alguien/]]) {
    sinHojas();
    a.clic(`[data-act="ejercicios.ficha"][data-id="${id}"]`); await a.esperar(() => $('.hoja .ficha'));
    const no = $('.hoja .ficha-suelto-no');
    assert.ok(no, id);
    assert.match(no.textContent, re);
    assert.match(no.textContent, /Perfil › Mi entreno/);
    assert.equal($('.hoja [data-act="ejercicios.suelto"]'), null);
  }
});

// Abre el check-in como lo hace el botón de Hoy y pasa al completo.
const abrirCheckin = async () => {
  const b = a.doc.createElement('button'); b.dataset.act = 'entrenador.prepararHoy'; $('#vista').append(b);
  a.clic(b); await a.esperar(() => $('.hoja'));
  const cmp = $('[data-act="entrenador.ciCompleto"]');
  if (cmp) { a.clic(cmp); await a.esperar(() => $('.hoja.checkin [data-act="entrenador.ci"]')); }
};
test('Check-in con epilepsia: sin acompañante no ofrece la piscina y lo dice; acompañado, sí', async () => {
  await reiniciar(conPerfil({ lugares: ['piscina', 'gym'], nadar25: true, salud: { epilepsia: true } }));
  await abrirCheckin();
  const lugares = () => $$('.hoja.checkin [data-act="entrenador.ci"][data-k="lugar"]').map(b => b.dataset.v);
  assert.deepEqual(lugares(), ['gym']);
  assert.match($('.hoja.checkin [data-sin-piscina]').textContent, /Sin piscina: con epilepsia, solo si entrenas con alguien/);
  a.clic('[data-act="entrenador.crearHoy"]');
  await a.esperar(() => Object.values(a.estado.estado().sesiones).length === 1);
  assert.equal(Object.values(a.estado.estado().sesiones)[0].lugar, 'gym');
  await reiniciar(conPerfil({ lugares: ['piscina', 'gym'], nadar25: true, salud: { epilepsia: true }, acompañado: true }));
  await abrirCheckin();
  assert.deepEqual(lugares(), ['piscina', 'gym']);
  assert.equal($('.hoja.checkin [data-sin-piscina]'), null);
  assert.ok(!a.pantallaRota());
});

const abrirSemana = async () => {
  const b = a.doc.createElement('button'); b.dataset.act = 'entrenador.plan'; $('#vista').append(b);
  a.clic(b); await a.esperar(() => $('.hoja [data-act="entrenador.psLugar"]'));
  return $$('.hoja [data-act="entrenador.psLugar"]').map(x => x.dataset.v);
};
test('«Tu semana» con epilepsia: sin acompañante no ofrece la piscina y lo dice; acompañado, sí', async () => {
  await reiniciar(conPerfil({ lugares: ['gym', 'piscina'], nadar25: true, salud: { epilepsia: true } }));
  assert.deepEqual(await abrirSemana(), ['gym']);
  assert.match($('.hoja [data-sin-piscina]').textContent, /Sin piscina/);
  await reiniciar(conPerfil({ lugares: ['gym', 'piscina'], nadar25: true, salud: { epilepsia: true }, acompañado: true }));
  assert.deepEqual(await abrirSemana(), ['gym', 'piscina']);
  assert.equal($('.hoja [data-sin-piscina]'), null);
});

// ── Revisión del PR #62 ──
const hoyDS = new Date().getDay() || 7;
const conPiscinaHoy = p => {
  const b = conPerfil(p);
  b.plan = { semana: semanaRef(new Date()), creado: new Date().toISOString(), fuente: 'reglas', resumen: '', criterios: '', progresion: '', hechos: {},
    dias: [{ diaSemana: hoyDS, nombre: 'Piscina', foco: '', lugar: 'piscina', minutos: 45, tipo: 'piscina', explicacion: [], calentamiento: [], ejercicios: [{ id: 'crol', rol: 'principal', series: 4, reps: '25 m', descanso: 30, nota: '' }], vuelta: [] }] };
  b.misSesiones = [{ id: 'm1', nombre: 'Agua', lugar: 'piscina', minutos: 45, creada: '2026-11-01T10:00:00.000Z', ejercicios: [{ id: 'crol', rol: 'principal', series: 4, reps: '25 m', descanso: 30 }] }];
  return b;
};
test('revisión #62: con epilepsia y sin acompañante, «Agua» (piscina) sale desactivada con el motivo en Hoy y en el check-in, y el día de piscina dice dónde se hará', async () => {
  await reiniciar(conPiscinaHoy({ lugares: ['gym', 'piscina'], nadar25: true, salud: { epilepsia: true } }));
  const fila = $('.mis-sesiones-hoy [data-mia-no="m1"]');
  assert.ok(fila && fila.disabled, 'desactivada');
  assert.match(fila.textContent, /«Agua» es en la piscina: con epilepsia, solo si entrenas con alguien\./);
  assert.equal($('.mis-sesiones-hoy [data-act="entrenador.prepararMia"][data-v="m1"]'), null);
  assert.ok($('.mis-sesiones-hoy [data-act="hoy.editarMia"][data-v="m1"]'), 'se puede editar');
  assert.match($('.hoy-tarjeta').textContent, /Gimnasio \(sin piscina: con epilepsia, solo si entrenas con alguien\)/);
  assert.match($('.plan-semana').textContent, /Gimnasio \(sin piscina/);
  await abrirCheckin();
  assert.match($('.ci-intro').textContent, /en gimnasio \(sin piscina/);
  const chip = $$('.hoja.checkin .mis-sesiones-ci .chip').find(c => /Agua/.test(c.textContent));
  assert.ok(chip && chip.disabled && !chip.dataset.act, 'chip desactivado');
  assert.match($('.hoja.checkin [data-mia-no]').textContent, /«Agua» es en la piscina/);
  // Acompañado: normal.
  await reiniciar(conPiscinaHoy({ lugares: ['gym', 'piscina'], nadar25: true, salud: { epilepsia: true }, acompañado: true }));
  assert.equal($('.mis-sesiones-hoy [data-mia-no="m1"]'), null);
  assert.ok($('.mis-sesiones-hoy [data-act="entrenador.prepararMia"][data-v="m1"]'));
  assert.doesNotMatch($('.hoy-tarjeta').textContent, /sin piscina/);
  assert.ok(!a.pantallaRota());
});
