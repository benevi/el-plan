// Comida con la IA (nutrición, parte 3; docs/nutricion.md, C-NUT-IA-6) en jsdom, versión completa con el código
// puesto y /api/entrenador simulado: «Preparando tu menú…» con lo que lleva, el menú de la IA con su línea discreta y
// sus notas, «Otro menú» y «Reintentar con IA» por la IA, «Hacerlo ya con la app», una respuesta que no vale (el de
// reglas con su nota), cambiar una alergia mientras espera (se descarta aunque la respuesta llegue), un cambio por
// otro camino mientras espera (lo que llega se vuelve a validar: huellaMenu), la semilla de «Otro menú» solo al llegar
// y sin código (no llama y lo dice).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { estadoBase, fijarFecha, modulo } from '../ayuda/comun.mjs';
import { montar, esperar } from '../ayuda/dom.mjs';

const reloj = fijarFecha('2026-12-09T13:30'); // miércoles, semana 2026-W50
const base = estadoBase({});
base.perfil.datos = { sexo: 'm', altura: 165, nacimiento: '1988' };
base.perfil.objetivos = ['musculo'];
base.medidas = [{ fecha: '2026-12-01', peso: 62 }];
base.ajustes.codigo = 'secreto';

// La IA simulada: cada petición de menú espera a que la prueba la suelte con la respuesta que toque.
const pedidas = [];
let respuesta = 'buena';
const sse = o => 'data: ' + JSON.stringify(o) + '\n\n';
let M, IA;
function fetchFalso(url, o = {}) {
  const u = String(url && url.url ? url.url : url);
  let cuerpo = {};
  try { cuerpo = JSON.parse(o.body || '{}'); } catch { /* nada */ }
  if (!/\/api\/entrenador$/.test(u) || cuerpo.modo !== 'menu') return Promise.reject(new TypeError('sin red en la prueba'));
  return new Promise((resolver, rechazar) => {
    // El menú «de la IA» sale del contexto de cuando se pidió (como la IA de verdad), no del de cuando llega.
    const ctx = IA.contextoMenu(a.estado.estado(), { semana: '2026-W50' });
    const p = { cuerpo, cabeceras: o.headers || {}, soltar: null, menu: M.montarSemana({ ...ctx, semilla: 40 + pedidas.length }) };
    o.signal && o.signal.addEventListener('abort', () => rechazar(Object.assign(new Error('aborted'), { name: 'AbortError' })));
    p.soltar = () => {
      let fin;
      if (respuesta === 'mala') fin = { menu: { resumen: '', dias: [] } };
      else {
        const m = p.menu;
        fin = { menu: { resumen: 'Semana de cuchara al mediodía y cenas ligeras de pescado.', dias: m.dias.map((d, i) => ({ dia: i + 1, nota: `Nota del día ${['uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete'][i]}.`, comidas: Object.entries(d).map(([c, cm]) => ({ comida: c, platos: cm.platos.map(x => x.r) })) })) } };
      }
      resolver(new Response(sse({ t: 'inicio', modo: 'menu' }) + sse({ t: 'progreso', fase: 'escribiendo', dias: 7, de: 7 }) + sse({ t: 'fin', ...fin }), { status: 200, headers: { 'content-type': 'text/event-stream' } }));
    };
    p.progreso = null;
    pedidas.push(p);
  });
}
const a = await montar({
  ls: { pipos4: base }, hash: 'comida',
  antes: async w => {
    (await import(modulo('js/modo.js'))).usarModo('completo');
    globalThis.fetch = fetchFalso; w.fetch = fetchFalso;
  },
});
M = await import(modulo('js/areas/nutricion/motor.js'));
IA = await import(modulo('js/areas/nutricion/ia.js'));
const P = await import(modulo('js/areas/nutricion/propuesta.js'));
const R = await import(modulo('js/areas/nutricion/recetario.js'));
after(() => { reloj.restaurar(); a.cerrar(); });
const { doc } = a;
const $ = s => doc.querySelector(s);
const nut = () => a.estado.estado().nutricion;
const vista = () => a.vista().textContent;
const confirmarHoja = async () => { await esperar(() => $('.hoja [data-r="1"]')); a.clic('.hoja [data-r="1"]'); await a.tic(); };

test('C-NUT-IA-6: al empezar, «Preparando tu menú…» con «Hacerlo ya con la app»; después, el menú de la IA con su línea y sus notas', async () => {
  await esperar(() => $('[data-act="comida.empezar"]'));
  a.clic('[data-act="comida.empezar"]');
  await esperar(() => pedidas.length === 1 && $('.comida-espera'), { que: 'la espera' });
  assert.match(vista(), /Preparando tu menú…/);
  assert.ok($('[data-act="comida.sinIA"]'));
  assert.match($('#n-espera-fase').textContent, /La IA está eligiendo los platos/);
  const c = pedidas[0].cuerpo;
  assert.equal(c.modo, 'menu');
  assert.equal(pedidas[0].cabeceras['x-app-code'], 'secreto');
  assert.ok(c.menu.objetivo && c.menu.candidatos.length > 50);
  assert.doesNotMatch(JSON.stringify(c), /Víctor|"peso"|"altura"|1988/);
  pedidas[0].soltar();
  await esperar(() => nut().menu && nut().menu.fuente === 'ia' && $('.comida-ia'), { que: 'el menú de la IA' });
  assert.match($('.comida-ia').textContent, /^Menú elegido por la IA\. Semana de cuchara al mediodía/);
  assert.ok(!$('.nota-fallo'));
  assert.match($('.comida-ia-dia').textContent, /^Nota del día tres\./, 'la nota de hoy (miércoles)');
  assert.doesNotMatch(vista(), /menú de la app/);
  assert.deepEqual(nut().menu.ia.firmas, nut().menu.dias.map(P.firmaDia));
  await esperar(() => (a.guardado() || {}).nutricion && a.guardado().nutricion.menu.fuente === 'ia', { que: 'guardado' });
});

test('C-NUT-IA-6: «Otro menú» también lo pide a la IA; si su respuesta no vale, el de reglas con «Menú hecho por la app porque…»', async () => {
  const semilla = nut().semilla;
  respuesta = 'mala';
  await a.ir('comida/ajustes');
  a.clic('[data-act="comida.otroMenu"]');
  await confirmarHoja();
  await esperar(() => pedidas.length === 2 && $('.comida-espera'));
  assert.equal(nut().semilla, semilla, 'mientras espera, la semilla no se adelanta');
  pedidas[1].soltar();
  await esperar(() => $('.nota-fallo'), { que: 'la nota de reglas' });
  assert.equal(nut().semilla, semilla + 1, 'al llegar, sí');
  assert.equal(nut().menu.fuente, undefined);
  assert.match($('.nota-fallo').textContent, /Menú hecho por la app porque la IA no propuso un menú válido\./);
  assert.ok($('[data-act="comida.reintentarIA"]'), 'Reintentar con IA');
  assert.ok(!$('.comida-ia') && !$('.comida-ia-dia'));
});

test('C-NUT-IA-6: «Reintentar con IA» pregunta y, con una respuesta buena, deja el menú de la IA', async () => {
  respuesta = 'buena';
  a.clic('[data-act="comida.reintentarIA"]');
  await confirmarHoja();
  await esperar(() => pedidas.length === 3 && $('.comida-espera'));
  pedidas[2].soltar();
  await esperar(() => nut().menu.fuente === 'ia' && $('.comida-ia'));
  assert.ok(!$('.nota-fallo'));
});

test('C-NUT-IA-6: «Hacerlo ya con la app» cancela la espera y sale el de reglas al momento', async () => {
  const semilla = nut().semilla;
  await a.ir('comida/ajustes');
  a.clic('[data-act="comida.otroMenu"]');
  await confirmarHoja();
  await esperar(() => pedidas.length === 4 && $('[data-act="comida.sinIA"]'));
  a.clic('[data-act="comida.sinIA"]');
  await esperar(() => $('.nota-fallo') && !$('.comida-espera'), { que: 'reglas tras cancelar' });
  assert.equal(nut().menu.fuente, undefined);
  assert.ok(nut().menu.iaFallo.motivo.length > 3);
  assert.ok($('.comida-dias'));
  assert.equal(nut().semilla, semilla + 1, 'el menú de reglas, ya con la semilla nueva');
});

const pausa = ms => new Promise(r => setTimeout(r, ms));
const todosValen = () => { const pr = M.preferencias(a.estado.estado()); return nut().menu.dias.every(d => Object.values(d).every(cm => cm.platos.every(x => R.plato(x, pr)))); };
const conPescado = menu => { const pr = M.preferencias(a.estado.estado()); return menu.dias.some(d => Object.values(d).some(cm => cm.platos.some(x => !R.plato(x, pr)))); };

test('C-NUT-IA-6: si cambia una alergia mientras espera, la respuesta se descarta (ni un instante se guarda) y las reglas rehacen el menú', async () => {
  await a.ir('comida/ajustes');
  a.clic('[data-act="comida.otroMenu"]');
  await confirmarHoja();
  await esperar(() => pedidas.length === 5 && $('.comida-espera'));
  await a.ir('comida/ajustes');
  // Todo lo que se guarde desde aquí: la petición cancelada vuelve (con «cancelaste la espera») y no debe guardarse
  // nunca, ni siquiera durante los milisegundos que tardan las reglas en rehacer el menú con la alergia.
  const vistos = [], viejo = nut().menu; // el de antes (el de «Hacerlo ya con la app», con su iaFallo) no cuenta
  const dejar = a.estado.escuchar(() => { const m = nut().menu; if (m !== viejo) vistos.push(m ? { fuente: m.fuente, fallo: m.iaFallo ? m.iaFallo.motivo : '' } : null); });
  try {
    a.clic('[data-act="comida.alergia"][data-v="pescado"]');
    await esperar(() => nut().alergias.includes('pescado') && nut().menu && !nut().menu.iaFallo && nut().menu.fuente === undefined, { que: 'menú de reglas con la alergia' });
    pedidas[4].soltar(); // tarde: ya no hay nadie esperándola
    await pausa(60); await a.tic();
  } finally { dejar(); }
  assert.ok(vistos.length > 0);
  assert.deepEqual(vistos.filter(v => v && (v.fuente || v.fallo)), [], 'lo de la petición descartada no se guarda nunca');
  assert.equal(nut().menu.fuente, undefined);
  await a.ir('comida');
  assert.match($('.comida-semana').textContent, /menú de la app/);
});

test('C-NUT-IA-6: si lo que decide el menú cambia por otro camino mientras espera, lo que llega se valida con lo de ahora', async () => {
  a.estado.cambiar(X => { X.nutricion.alergias = []; }, 'nutricion');
  await a.ir('comida');
  await esperar(() => nut().menu && !nut().alergias.length);
  await a.ir('comida/ajustes');
  a.clic('[data-act="comida.otroMenu"]');
  await confirmarHoja();
  await esperar(() => pedidas.length === 6 && $('.comida-espera'));
  // Como una copia importada u otra pestaña: cambia el estado sin pasar por Comida › Ajustes (no hay descartarEspera).
  a.estado.cambiar(X => { X.nutricion.alergias = ['pescado']; }, 'nutricion');
  assert.ok(conPescado(pedidas[5].menu), 'la IA eligió platos con pescado (los pidió sin la alergia)');
  pedidas[5].soltar();
  await esperar(() => nut().menu.fuente === 'ia' && !$('.comida-espera'), { que: 'el menú de la IA, revalidado' });
  assert.ok(todosValen(), 'ningún plato con pescado');
  await pausa(60); await a.tic();
  assert.equal(nut().menu.fuente, 'ia', 'no hizo falta rehacerlo después');
  assert.ok(todosValen());
  a.estado.cambiar(X => { X.nutricion.alergias = []; }, 'nutricion');
});

test('C-NUT-IA-6: sin código de acceso no se llama a la IA y la nota lleva a Perfil › Ajustes', async () => {
  a.estado.cambiar(X => { X.ajustes.codigo = ''; }, 'ajustes');
  const n = pedidas.length;
  await a.ir('comida');
  await a.ir('comida/ajustes');
  a.clic('[data-act="comida.otroMenu"]');
  await confirmarHoja();
  await esperar(() => $('.nota-fallo') && /código de acceso/.test($('.nota-fallo').textContent));
  assert.equal(pedidas.length, n);
  assert.ok($('.nota-fallo [data-act="perfil.irAjustes"]'));
  // Auditoría del 25-12: sin código no se ofrece «Reintentar con IA» (rehacía el menú con reglas, perdía los cambios
  // a mano y decía «Menú nuevo listo»); y la acción, aunque llegue, no toca el menú.
  assert.equal($('.nota-fallo [data-act="comida.reintentarIA"]'), null);
  const antes = JSON.stringify(nut().menu.dias);
  const b = a.doc.createElement('button'); b.type = 'button'; b.dataset.act = 'comida.reintentarIA'; a.vista().appendChild(b);
  b.click(); await a.tic();
  assert.equal(a.doc.querySelector('.hoja'), null, 'no pide confirmar nada');
  assert.equal(JSON.stringify(nut().menu.dias), antes);
  assert.equal(pedidas.length, n);
});
