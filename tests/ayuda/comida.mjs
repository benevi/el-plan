// Pantallas de Comida (nutrición, parte 2 de 3; docs/nutricion.md) en jsdom, el mismo recorrido en los dos modos:
// tests/dom/comida.test.mjs (completo) y tests/dom/comida-libre.test.mjs (libre). Puesta en marcha (solo lo que
// falta, reutilizando el perfil y Progreso), menú del día y semana, ficha de receta escalada, cambiar plato, gustos,
// alergias que rehacen el menú, lista de la compra (tachar persistente, compartir y copiar), ajustes, ocultar
// cifras (C-NUT-SEG-4), desactivar, la línea de Hoy, la semana nueva y cargar una copia con nutrición.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { estadoBase, fijarFecha, modulo } from './comun.mjs';
import { montar, esperar, espera } from './dom.mjs';

export async function recorridoComida(modo) {
  const libre = modo === 'libre';
  const reloj = fijarFecha('2026-12-09T13:30'); // miércoles a mediodía (semana 2026-W50)
  const base = estadoBase(libre ? { dueño: 'libre', persona: { nombre: 'Ana', color: 'agua' } } : {});
  base.perfil.datos = { sexo: 'm', altura: 165, nacimiento: '1988' }; // sin peso: lo pedirá
  base.perfil.objetivos = ['musculo'];
  const llamadas = [];
  const a = await montar({
    ls: { pipos4: base }, hash: 'hoy',
    antes: async w => {
      (await import(modulo('js/modo.js'))).usarModo(modo);
      const espia = u => { llamadas.push(String(u && u.url ? u.url : u)); return Promise.reject(new TypeError('sin red en la prueba')); };
      globalThis.fetch = espia; w.fetch = espia;
    },
  });
  after(() => { reloj.restaurar(); a.cerrar(); });
  const { doc, w } = a;
  const $ = s => doc.querySelector(s);
  const $$ = s => [...doc.querySelectorAll(s)];
  const est = a.estado;
  const R = await import(modulo('js/areas/nutricion/recetario.js'));
  const M = await import(modulo('js/areas/nutricion/motor.js'));
  const E = await import(modulo('js/areas/nutricion/energia.js'));
  const D = await import(modulo('js/datos/alimentos.js'));
  const S = () => est.estado();
  const nut = () => S().nutricion;
  const vista = () => a.vista().textContent;
  const cerrarHojas = async () => { for (let i = 0; i < 4 && $('.hoja'); i++) { a.clic('[data-cerrar-hoja]'); await a.tic(); } };
  const cambiarCampo = async (sel, v) => { const el = $(sel); el.value = v; el.dispatchEvent(new w.Event('change', { bubbles: true })); await a.tic(); };
  const prefs = () => M.preferencias(S());
  const platosDe = m => m.dias.flatMap(d => Object.values(d).flatMap(cm => cm.platos));
  const PROHIBIDO = /\bIA\b|inteligencia artificial|\bnube\b|c[oó]digo de acceso|V[ií]ctor|Virginia|app anterior/i;
  const sinIA = donde => { if (!libre) return; const t = doc.body.textContent; const m = t.match(PROHIBIDO); assert.equal(m && m[0], null, `«${m && m[0]}» en ${donde}`); };
  // Cifras de energía, proteína o peso: «2300 kcal», «35 g», «70 kg», «200 ml», «1,5 L», decimales o el IMC.
  const CIFRAS = /\d[\d.,]*\s*(kcal|g\b|kg\b|ml\b|l\b|litros?|gramos|calor)|\bIMC\b|\d+,\d/i;

  test(`${modo}: la barra tiene cinco pestañas, con «Comida» entre Ejercicios y Perfil`, async () => {
    await a.ir('hoy');
    assert.deepEqual($$('#nav a.pestana').map(x => x.getAttribute('href')), ['#hoy', '#progreso', '#ejercicios', '#comida', '#perfil']);
    assert.equal($('#nav a[href="#comida"]').textContent.trim(), 'Comida');
    assert.equal($('.linea-comida'), null, 'Hoy no habla de comida si no está activa');
  });

  test(`${modo}: puesta en marcha: explica, pide solo lo que falta (el peso) y las preguntas de seguridad`, async () => {
    await a.ir('comida');
    assert.match(vista(), /Un menú para cada semana/);
    assert.match($('.comida-intro .comida-nota').textContent, /no sustituyen el consejo de un dietista-nutricionista/);
    assert.ok($('#n-peso'), 'pide el peso');
    assert.equal($('#n-altura'), null, 'la altura ya está en el perfil');
    assert.equal($('#n-nac'), null);
    assert.equal($('[data-act="comida.sexo"]'), null);
    assert.deepEqual($$('[data-act="comida.comidas"]').map(b => b.dataset.v), ['3', '4', '5']);
    assert.equal($('[data-act="comida.comidas"][aria-checked="true"]').dataset.v, '4');
    assert.deepEqual($$('[data-act="comida.dieta"]').map(b => b.textContent), ['Como de todo', 'Vegetariana', 'Vegana']);
    assert.equal($$('[data-act="comida.alergia"]').length, 13, 'los 14 de la UE, con el gluten en «Sin gluten»');
    for (const k of ['embarazo', 'lactancia', 'diabetes', 'renal', 'tca']) assert.ok($(`[data-cambio="comida.salud"][data-k="${k}"]`), k);
    assert.match($('.comida-tca').textContent, /relación difícil con la comida/);
    assert.match($('.comida-tca').textContent, /no te enseña calorías, gramos ni pesos/);
    sinIA('puesta en marcha');
    // Sin peso no se empieza: lo dice y no activa nada.
    a.clic('[data-act="comida.empezar"]');
    await a.tic();
    assert.match($('#n-error').textContent, /Falta el peso/);
    assert.equal($('#n-error').hidden, false);
    assert.notEqual(nut() && nut().activo, true);
    // Un peso imposible no se guarda.
    await cambiarCampo('#n-peso', '7');
    assert.equal($('#n-peso').getAttribute('aria-invalid'), 'true');
    assert.equal(S().medidas.length, 0);
    // Elegir comidas y una alergia antes de empezar (el peso escrito sigue en su campo).
    a.clic('[data-act="comida.comidas"][data-v="5"]');
    await a.tic();
    await cambiarCampo('#n-peso', '62,5');
    assert.deepEqual(S().medidas.map(m => m.peso), [62.5], 'el peso va a Progreso (una medida de hoy)');
    assert.ok($('#n-peso'), 'lo que faltaba se sigue viendo aunque ya esté');
    a.clic('[data-act="comida.alergia"][data-v="frutos-cascara"]');
    await a.tic();
    assert.deepEqual(nut().alergias, ['frutos-cascara']);
    assert.equal(nut().comidas, 5);
    assert.equal(nut().activo, false);
    a.clic('[data-act="comida.empezar"]');
    await esperar(() => nut().activo && nut().menu && $('.comida-dias'));
    assert.equal(nut().menu.semana, '2026-W50');
    assert.deepEqual(nut().menu.comidas, ['desayuno', 'mediamanana', 'comida', 'merienda', 'cena']);
    assert.deepEqual(S().perfil.datos, { sexo: 'm', altura: 165, nacimiento: '1988' }, 'el perfil no se duplica ni se toca');
    // Ningún plato lleva frutos de cáscara.
    for (const x of platosDe(nut().menu)) assert.ok(!R.plato(x, prefs()).i.some(([id]) => D.ALIMENTOS[id].al.includes('frutos-cascara')), x.r);
  });

  test(`${modo}: menú del día: semana de lunes a domingo, hoy elegido, resumen frente al objetivo y cada comida`, async () => {
    const dias = $$('[data-act="comida.dia"]');
    assert.deepEqual(dias.map(b => b.getAttribute('aria-label')), ['Lunes 7', 'Martes 8', 'Miércoles 9, hoy', 'Jueves 10', 'Viernes 11', 'Sábado 12', 'Domingo 13']);
    assert.equal($('[data-act="comida.dia"][aria-pressed="true"]').dataset.v, '2');
    assert.match($('.comida-semana').textContent, /del 7 al 13 de diciembre/);
    assert.match($('.comida-dia-t').textContent, /Miércoles 9/);
    assert.deepEqual($$('.comida-comida h2').map(x => x.textContent), ['Desayuno', 'Media mañana', 'Comida del mediodía', 'Merienda', 'Cena']);
    const m = nut().menu, p = prefs();
    const r = M.resumenDia(m.dias[2], p);
    assert.match($('.comida-resumen').textContent, new RegExp(`Energía${r.kcal} de ${m.objetivo.kcal} kcal`));
    assert.ok($('.comida-resumen .avance i[data-var]'));
    // Cada plato: nombre y una línea corta con la ración en gramos y su energía (los de la receta escalada); la
    // proteína y el detalle, en la ficha.
    const x = m.dias[2].comida.platos[0], pl = R.plato(x, p);
    const fila = $('[data-act="comida.receta"][data-s="2.comida.0"]');
    assert.match(fila.textContent, new RegExp(pl.receta.n.replace(/[()]/g, '.')));
    assert.match(fila.textContent, new RegExp(`≈ \\d+ g · ${pl.macros.kcal} kcal$`));
    assert.doesNotMatch(fila.textContent, /proteína/);
    // Los complementos, en una línea corta; el total de la comida solo si suma algo más que su plato.
    for (const [c, cm] of Object.entries(m.dias[2])) {
      const sec = $(`#n-${c}-t`).closest('section'), cab = sec.querySelector('.comida-cab').textContent;
      if (cm.extras.length) assert.match(sec.querySelector('.comida-extra').textContent, /^Además: /);
      if (cm.platos.length === 1 && !cm.extras.length) assert.doesNotMatch(cab, /kcal/, c);
      else assert.match(cab, /En total \d+ kcal · \d+ g prot\./, c);
    }
    assert.ok($('.comida-resumen details.comida-mas'), 'hidratos, grasa y fibra, plegados');
    assert.match(vista(), /no sustituyen el consejo de un dietista-nutricionista/);
    sinIA('menú');
    // Otro día
    a.clic('[data-act="comida.dia"][data-v="5"]');
    await a.tic();
    assert.equal($('[data-act="comida.dia"][aria-pressed="true"]').dataset.v, '5');
    assert.match($('.comida-dia-t').textContent, /Sábado 12/);
    assert.ok($('[data-act="comida.receta"][data-s="5.comida.0"]'));
    a.clic('[data-act="comida.dia"][data-v="2"]');
    await a.tic();
  });

  test(`${modo}: Hoy enseña una línea discreta con la comida que toca, que lleva a Comida`, async () => {
    await a.ir('hoy');
    const l = $('.linea-comida');
    assert.ok(l);
    assert.equal(l.getAttribute('href'), '#comida');
    const pl = R.plato(nut().menu.dias[2].comida.platos[0], prefs());
    assert.match(l.textContent, /Hoy, comida del mediodía/);
    assert.ok(l.textContent.includes(pl.receta.n), 'a las 13:30, la comida');
    await a.ir('comida');
  });

  test(`${modo}: ficha de receta: ingredientes escalados a la ración, pasos, tiempo, etiquetas y alérgenos`, async () => {
    const x = nut().menu.dias[2].comida.platos[0], pl = R.plato(x, prefs());
    a.clic('[data-act="comida.receta"][data-s="2.comida.0"]');
    await a.tic();
    const hoja = $('.hoja');
    assert.ok(hoja);
    assert.equal(hoja.querySelector('h2').textContent, pl.receta.n);
    const ing = [...hoja.querySelectorAll('.ingredientes li')].map(li => li.textContent);
    assert.equal(ing.length, pl.i.length);
    // Los gramos son los de la ración del menú (factor aplicado), no los de la receta base.
    const [id0, g0] = pl.i.find(([id]) => D.ALIMENTOS[id].compra.tipo !== 'bas' && !D.ALIMENTOS[id].ent);
    assert.ok(ing.some(t => t.startsWith(D.ALIMENTOS[id0].n) && t.endsWith(`${g0} ${D.ALIMENTOS[id0].compra.tipo === 'ml' ? 'ml' : 'g'}`)), `${id0} ${g0}`);
    assert.equal(hoja.querySelectorAll('ol li').length, pl.receta.pasos.length);
    assert.match(hoja.querySelector('.ficha-datos').textContent, new RegExp(`${pl.receta.t} min`));
    assert.match(hoja.querySelector('.ficha-datos').textContent, /Para la comida del mediodía del miércoles/);
    assert.match(hoja.querySelector('.ficha-alergenos').textContent, /Alérgenos:/);
    const et = R.etiquetas(pl.i);
    for (const a2 of et.alergenos) assert.match(hoja.querySelector('.ficha-alergenos').textContent.toLowerCase(), new RegExp(D.ALERGENOS[a2].toLowerCase()));
    assert.match(hoja.querySelector('.ficha-macros').textContent, new RegExp(`${pl.macros.kcal} kcal`));
    assert.deepEqual([...hoja.querySelectorAll('[data-act="comida.gusto"]')].map(b => b.textContent), ['Me gusta', 'No me gusta', 'No lo quiero']);
    assert.ok(hoja.querySelector('[data-act="comida.alternativas"]'));
    sinIA('ficha');
    // Me gusta: se apunta y la ficha sigue abierta.
    a.clic('.hoja [data-act="comida.gusto"][data-v="gusta"]');
    await a.tic();
    assert.equal(nut().gustos[x.r], 'gusta');
    assert.equal($('.hoja [data-act="comida.gusto"][data-v="gusta"]').getAttribute('aria-pressed'), 'true');
    await cerrarHojas();
  });

  test(`${modo}: «Cambiar por otro»: alternativas equivalentes del motor y el cambio se guarda`, async () => {
    const m = nut().menu, x = m.dias[2].cena.platos[0];
    const alt = M.alternativas(m, 2, 'cena', 0, S());
    assert.ok(alt.length > 0);
    a.clic('[data-act="comida.receta"][data-s="2.cena.0"]');
    await a.tic();
    a.clic('.hoja [data-act="comida.alternativas"]');
    await a.tic();
    const filas = $$('.hoja [data-act="comida.cambiar"]');
    assert.deepEqual(filas.map(b => b.dataset.id), alt.slice(0, 5).map(y => y.r));
    assert.match(filas[0].textContent, new RegExp(`${alt[0].kcal} kcal`));
    sinIA('alternativas');
    a.clic(filas[1] || filas[0]);
    await a.tic();
    const elegido = (alt[1] || alt[0]);
    assert.deepEqual(nut().menu.dias[2].cena.platos[0], { r: elegido.r, f: elegido.f });
    assert.notEqual(nut().menu.dias[2].cena.platos[0].r, x.r);
    assert.equal($('.hoja'), null);
    assert.match($('#aviso').textContent, /Cambiado por/);
    assert.ok($('[data-act="comida.receta"][data-s="2.cena.0"]').textContent.includes(R.receta(elegido.r).n));
  });

  test(`${modo}: «No lo quiero» lo quita del menú (lo cambia por otro) y sale en Ajustes, donde se puede quitar`, async () => {
    const x = nut().menu.dias[3].comida.platos[0];
    a.clic('[data-act="comida.dia"][data-v="3"]');
    await a.tic();
    a.clic('[data-act="comida.receta"][data-s="3.comida.0"]');
    await a.tic();
    a.clic('.hoja [data-act="comida.gusto"][data-v="rechazo"]');
    await a.tic();
    assert.equal(nut().gustos[x.r], 'rechazo');
    assert.ok(!platosDe(nut().menu).some(y => y.r === x.r), 'ya no está en el menú');
    assert.match($('#aviso').textContent, /Apuntado/);
    await a.ir('comida/ajustes');
    const fila = $(`[data-act="comida.quitarGusto"][data-id="${x.r}"]`);
    assert.ok(fila);
    assert.match(fila.closest('li').textContent, /No lo quiero/);
    a.clic(fila);
    await a.tic();
    assert.equal(nut().gustos[x.r], undefined);
    sinIA('ajustes');
  });

  test(`${modo}: ajustes: una alergia nueva rehace el menú justo después (sin bloquear el clic) y ningún plato la lleva`, async () => {
    const antes = JSON.stringify(nut().menu.dias);
    const cambiado = () => JSON.stringify(nut().menu.dias) !== antes;
    a.clic('[data-act="comida.alergia"][data-v="pescado"]');
    assert.ok(nut().alergias.includes('pescado'), 'la alergia se guarda en el clic');
    assert.equal(cambiado(), false, 'el menú no se rehace dentro del clic');
    await esperar(cambiado);
    for (const x of platosDe(nut().menu)) assert.ok(!R.plato(x, prefs()).i.some(([id]) => D.ALIMENTOS[id].al.includes('pescado')), x.r);
    // Sin gluten: es la alergia al gluten (no se duplica).
    $('[data-cambio="comida.sin"][data-k="gluten"]').checked = true;
    const antesGluten = JSON.stringify(nut().menu.dias);
    $('[data-cambio="comida.sin"][data-k="gluten"]').dispatchEvent(new w.Event('change', { bubbles: true }));
    await esperar(() => JSON.stringify(nut().menu.dias) !== antesGluten);
    assert.ok(nut().alergias.includes('gluten'));
    for (const x of platosDe(nut().menu)) assert.ok(!R.plato(x, prefs()).i.some(([id]) => D.ALIMENTOS[id].al.includes('gluten')), x.r);
    // Comidas al día: 3.
    a.clic('[data-act="comida.comidas"][data-v="3"]');
    await esperar(() => nut().menu.comidas.length === 3);
    assert.deepEqual(nut().menu.comidas, ['desayuno', 'comida', 'cena']);
    // Otro menú: pregunta y cambia la semilla.
    const semilla = nut().semilla;
    a.clic('[data-act="comida.otroMenu"]');
    await esperar(() => $('.hoja [data-r="1"]'));
    a.clic('.hoja [data-r="1"]');
    await esperar(() => nut().semilla === semilla + 1 && w.location.hash === '#comida');
    await a.tic();
    assert.ok($('.comida-dias'));
  });

  test(`${modo}: lista de la compra por secciones; lo tachado se guarda y se comparte o copia como texto`, async () => {
    await a.ir('comida/compra');
    const l = M.listaCompra(nut().menu, S());
    assert.deepEqual($$('.compra-sec:not(.compra-otras) h2').map(x => x.textContent), l.secciones.map(s => s.nombre));
    // «Otras cosas» (C-NUT-COMPRA-4), tras lo del menú y antes de lo de casa; vacía, con su campo.
    assert.equal($('.compra-otras h2').textContent, 'Otras cosas');
    assert.ok($('.compra-otras').nextElementSibling.classList.contains('compra-casa'));
    assert.equal($$('.compra-otras [data-cambio="comida.tacharOtra"]').length, 0);
    assert.equal($$('[data-cambio="comida.tachar"]').length, l.secciones.reduce((s, x) => s + x.items.length, 0));
    // Lo de casa (aceite, sal…), al final, plegado y fuera de la cuenta (C-NUT-COMPRA-3).
    assert.equal(l.secciones.at(-1).casa, true);
    // El encabezado, fuera del <summary> (B5); lo plegado son las cosas.
    assert.equal($('.compra-casa > h2').textContent, 'Seguro que lo tienes en casa');
    assert.equal($('.compra-casa summary h2'), null);
    assert.equal($('.compra-casa details').open, false);
    const casa = l.secciones.at(-1).items;
    assert.match($('.compra-casa summary').textContent, new RegExp(`Ver las ${casa.length} cosas`));
    assert.ok($(`.compra-casa details [data-id="${casa[0].id}"]`));
    // Si solo se tacha algo de casa, la cuenta no cambia pero se puede desmarcar (B3).
    const deCasa = $(`.compra-casa [data-cambio="comida.tachar"][data-id="${casa[0].id}"]`);
    deCasa.checked = true; deCasa.dispatchEvent(new w.Event('change', { bubbles: true }));
    await a.tic();
    const total = l.secciones.filter(x => !x.casa).reduce((s, x) => s + x.items.length, 0);
    assert.match($('#compra-cuenta').textContent, new RegExp(`0 de ${total} tachados`));
    assert.equal($('[data-act="comida.desmarcar"]').hidden, false, 'se puede desmarcar lo de casa');
    a.clic('[data-act="comida.desmarcar"]'); await a.tic();
    assert.equal(nut().compra, undefined);
    assert.equal($('[data-act="comida.desmarcar"]').hidden, true);
    const it = l.secciones[0].items[0];
    assert.ok($(`[data-cambio="comida.tachar"][data-id="${it.id}"]`).closest('li').textContent.includes(it.texto.slice(it.nombre.length + 2)));
    sinIA('compra');
    // Tachar
    const caja = $(`[data-cambio="comida.tachar"][data-id="${it.id}"]`);
    caja.checked = true; caja.dispatchEvent(new w.Event('change', { bubbles: true }));
    await a.tic();
    assert.deepEqual(nut().compra, { semana: '2026-W50', tachados: [it.id] });
    assert.ok(caja.closest('li').classList.contains('tachado'));
    assert.match($('#compra-cuenta').textContent, new RegExp(`1 de ${total} tachados`));
    assert.equal($('[data-act="comida.desmarcar"]').hidden, false, '«Desmarcar todo» aparece al tachar, sin repintar');
    // Persistente: se guarda y vuelve al cargar.
    est.guardarYa();
    assert.deepEqual(a.guardado().nutricion.compra.tachados, [it.id]);
    est.cargar();
    await a.ir('hoy'); await a.ir('comida/compra');
    assert.equal($(`[data-cambio="comida.tachar"][data-id="${it.id}"]`).checked, true);
    // Compartir (navigator.share): lo que falta por tachar, sin lo tachado.
    let compartido = null;
    w.navigator.share = async d => { compartido = d; };
    a.clic('[data-act="comida.compartir"]');
    await esperar(() => compartido);
    assert.equal(compartido.title, 'Lista de la compra');
    assert.match(compartido.text, /^Lista de la compra \(semana del 7 al 13 de diciembre\)/);
    for (const s of l.secciones.slice(1)) assert.ok(compartido.text.includes(s.nombre));
    assert.ok(!compartido.text.includes(`- ${it.nombre}:`), 'lo tachado no se comparte');
    // Sin compartir: al portapapeles.
    delete w.navigator.share;
    let copiado = null;
    Object.defineProperty(w.navigator, 'clipboard', { value: { writeText: async t => { copiado = t; } }, configurable: true });
    await a.ir('hoy'); await a.ir('comida/compra');
    assert.match($('[data-act="comida.compartir"]').textContent, /Copiar la lista/);
    a.clic('[data-act="comida.compartir"]');
    await esperar(() => copiado);
    assert.match($('#aviso').textContent, /Lista copiada/);
    // Sin nada: el texto en una hoja para copiarlo a mano.
    Object.defineProperty(w.navigator, 'clipboard', { value: undefined, configurable: true });
    a.clic('[data-act="comida.compartir"]');
    await esperar(() => $('.hoja textarea'));
    assert.match($('.hoja textarea').value, /Lista de la compra/);
    await cerrarHojas();
    // Desmarcar todo
    a.clic('[data-act="comida.desmarcar"]');
    await a.tic();
    assert.equal(nut().compra, undefined);
    assert.match($('#compra-cuenta').textContent, new RegExp(`0 de ${total} tachados`));
    // De hoy al domingo: menos cosas, y la cabecera (también la del texto) dice el rango de verdad.
    a.clic('[data-act="comida.compraDias"][data-v="hoy"]');
    await a.tic();
    assert.ok($$('.compra-sec:not(.compra-casa) [data-cambio="comida.tachar"]').length < total);
    assert.match($('.comida-semana').textContent, /De hoy al domingo: del 9 al 13 de diciembre/);
    compartido = null;
    w.navigator.share = async d => { compartido = d; };
    a.clic('[data-act="comida.compartir"]');
    await esperar(() => compartido);
    assert.match(compartido.text, /^Lista de la compra \(de hoy al domingo, del 9 al 13 de diciembre\)/);
    // Todo tachado: no se comparte la lista entera; dice que ya está.
    a.estado.cambiar(X => { X.nutricion.compra = { semana: '2026-W50', tachados: $$('[data-cambio="comida.tachar"]').map(c => c.dataset.id).sort() }; }, 'nutricion');
    await a.tic();
    compartido = null;
    a.clic('[data-act="comida.compartir"]');
    await a.tic();
    assert.equal(compartido, null, 'no comparte nada');
    assert.match($('#aviso').textContent, /Ya lo tienes todo/);
    delete w.navigator.share;
    a.clic('[data-act="comida.desmarcar"]');
    await a.tic();
    a.clic('[data-act="comida.compraDias"][data-v="semana"]');
    await a.tic();
  });

  test(`${modo}: «Otras cosas»: apuntar (botón y Enter), sin repetidas, tachar, quitar y deshacer, cuenta, compartir y semana nueva`, async () => {
    await a.ir('comida/compra');
    const l = M.listaCompra(nut().menu, S());
    const total = l.secciones.filter(x => !x.casa).reduce((s, x) => s + x.items.length, 0);
    const XSS = '<img src=x onerror=alert(1)><script>alert(2)</script>';
    const campo = () => $('#compra-otra');
    const escribir = v => { campo().focus(); campo().value = v; campo().dispatchEvent(new w.Event('input', { bubbles: true })); };
    const enter = () => campo().dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    const filas = () => $$('.compra-otra .compra-nombre').map(x => x.textContent);
    const pasaBloqueo = () => espera(450); // el toque de después de añadir o quitar se ignora unos 400 ms
    const tachar = (id, on = true) => { const c = $(`[data-cambio="comida.tacharOtra"][data-id="${id}"]`); c.checked = on; c.dispatchEvent(new w.Event('change', { bubbles: true })); return c; };
    assert.equal(campo().getAttribute('maxlength'), '80');
    assert.equal(campo().getAttribute('enterkeyhint'), 'enter');
    assert.equal($('.compra-otras label[for="compra-otra"]').textContent, 'Apuntar algo más');
    // Con el botón: sin repintar, el mismo campo conserva el foco (el teclado no se cierra) y solo se vacía.
    const nodo = campo(), vista0 = $('#vista .compra-cab');
    escribir('  Papel de   cocina ');
    a.clic('[data-act="comida.apuntar"]'); await a.tic();
    assert.deepEqual(filas(), ['Papel de cocina']);
    assert.equal(campo(), nodo, 'es el mismo <input>');
    assert.equal($('#vista .compra-cab'), vista0, 'la pantalla no se ha repintado');
    assert.equal(campo().value, '', 'el campo se vacía');
    assert.equal(doc.activeElement, nodo, 'el foco sigue en el campo');
    assert.match($('#compra-cuenta').textContent, new RegExp(`0 de ${total + 1} tachados`));
    // Doble toque en «Añadir»: el segundo toque cae en la fila nueva y no la tacha.
    const primera = nut().compraExtra[0];
    const caja0 = tachar(primera.id); await a.tic();
    assert.equal(caja0.checked, false, 'el toque inmediato tras añadir no tacha');
    assert.equal(nut().compraExtra[0].hecho, undefined);
    await pasaBloqueo();
    // Con Enter, y lo escrito como texto (nada de HTML)
    escribir(XSS);
    enter(); await a.tic();
    assert.equal(filas()[1], XSS);
    assert.equal($('.compra-otras img'), null); assert.equal($('.compra-otras script'), null);
    assert.equal(campo(), nodo); assert.equal(doc.activeElement, nodo);
    await pasaBloqueo();
    // Repetida (sin mirar mayúsculas ni espacios): no se añade y lo dice
    escribir('PAPEL DE COCINA'); enter(); await a.tic();
    assert.equal(filas().length, 2);
    assert.equal(campo().value, '');
    assert.match($('#aviso').textContent, /«Papel de cocina» ya está en la lista/);
    // Vacía o solo con caracteres invisibles: nada, y el campo se vacía
    escribir('   '); enter(); await a.tic();
    escribir('\u200B\u200B\uFEFF'); a.clic('[data-act="comida.apuntar"]'); await a.tic();
    assert.equal(filas().length, 2);
    assert.equal(nut().compraExtra.length, 2);
    assert.equal(campo().value, '');
    // Tachar: cuenta y «Desmarcar todo», sin repintar
    const papel = nut().compraExtra[0];
    const caja = tachar(papel.id); await a.tic();
    assert.equal(nut().compraExtra[0].hecho, '2026-W50');
    assert.ok(caja.closest('li').classList.contains('tachado'));
    assert.match($('#compra-cuenta').textContent, new RegExp(`1 de ${total + 2} tachados`));
    assert.equal($('[data-act="comida.desmarcar"]').hidden, false);
    // Compartir: lo apuntado sin tachar, en «Otras cosas», antes de lo de casa
    let compartido = null;
    w.navigator.share = async d => { compartido = d; };
    a.clic('[data-act="comida.compartir"]');
    await esperar(() => compartido);
    assert.ok(compartido.text.includes(`\nOtras cosas\n- ${XSS}`));
    assert.ok(!compartido.text.includes('Papel de cocina'), 'lo tachado no se comparte');
    assert.ok(compartido.text.indexOf('Otras cosas') < compartido.text.indexOf('Seguro que lo tienes en casa'));
    // Con todo lo del menú tachado, lo apuntado aún se comparte
    a.estado.cambiar(X => { X.nutricion.compra = { semana: '2026-W50', tachados: $$('[data-cambio="comida.tachar"]').map(c => c.dataset.id).sort() }; }, 'nutricion');
    await a.tic();
    compartido = null;
    a.clic('[data-act="comida.compartir"]');
    await esperar(() => compartido);
    assert.ok(compartido.text.includes(`Otras cosas\n- ${XSS}`));
    delete w.navigator.share;
    // Desmarcar todo: lo apuntado se queda, sin tachar
    a.clic('[data-act="comida.desmarcar"]'); await a.tic();
    assert.equal(nut().compraExtra.length, 2);
    assert.ok(nut().compraExtra.every(x => !x.hecho));
    assert.equal($(`[data-cambio="comida.tacharOtra"][data-id="${papel.id}"]`).checked, false);
    // Persistente: se guarda y vuelve al cargar
    est.guardarYa();
    assert.deepEqual(a.guardado().nutricion.compraExtra.map(x => x.t), ['Papel de cocina', XSS]);
    est.cargar();
    await a.ir('hoy'); await a.ir('comida/compra');
    assert.deepEqual(filas(), ['Papel de cocina', XSS]);
    // Quitar (botón con nombre accesible), sin repintar; el foco va a la × de la fila siguiente, nunca al campo
    for (const t of ['Detergente', 'Pilas']) { escribir(t); enter(); await a.tic(); }
    await pasaBloqueo();
    campo().blur();
    const [, otra, deter, pilas] = nut().compraExtra;
    const quitar = $(`[data-act="comida.quitarOtra"][data-id="${otra.id}"]`);
    assert.equal(quitar.getAttribute('aria-label'), `Quitar «${XSS}» de la lista`);
    const cab = $('#vista .compra-cab');
    a.clic(`[data-act="comida.quitarOtra"][data-id="${otra.id}"]`); await a.tic();
    assert.deepEqual(filas(), ['Papel de cocina', 'Detergente', 'Pilas']);
    assert.equal($('#vista .compra-cab'), cab, 'sin repintar');
    assert.equal(doc.activeElement, $(`[data-act="comida.quitarOtra"][data-id="${deter.id}"]`), 'foco en la × de la siguiente');
    assert.notEqual(doc.activeElement, campo());
    assert.match($('#compra-cuenta').textContent, new RegExp(`0 de ${total + 3} tachados`));
    assert.match($('#aviso').textContent, /Quitado: <img/);
    // «Deshacer» en el aviso: vuelve a su sitio con su id, sin repintar, el foco a su × y la cuenta al día
    const deshacer = async () => { await espera(750); const b = $('#aviso [data-aviso-accion]'); assert.ok(b, 'el aviso lleva «Deshacer»'); assert.equal(b.textContent, 'Deshacer'); a.clic('#aviso [data-aviso-accion]'); };
    // Recién salido, «Deshacer» no responde (el segundo toque de un doble toque en la × no deshace)
    a.clic('#aviso [data-aviso-accion]'); await a.tic();
    assert.equal(filas().length, 3, 'el toque inmediato en «Deshacer» no cuenta');
    await deshacer(); await a.tic();
    assert.deepEqual(filas(), ['Papel de cocina', XSS, 'Detergente', 'Pilas']);
    assert.equal($('#vista .compra-cab'), cab, 'sin repintar');
    assert.deepEqual(nut().compraExtra.map(x => x.id), [papel.id, otra.id, deter.id, pilas.id], 'mismo id y mismo sitio');
    assert.equal(doc.activeElement, $(`[data-act="comida.quitarOtra"][data-id="${otra.id}"]`), 'foco en su ×');
    assert.match($('#compra-cuenta').textContent, new RegExp(`0 de ${total + 4} tachados`));
    assert.ok($('#aviso').hidden, 'el aviso se va');
    await pasaBloqueo();
    // Con su tachado: lo tachado vuelve tachado y cuenta
    tachar(pilas.id); await a.tic();
    a.clic(`[data-act="comida.quitarOtra"][data-id="${pilas.id}"]`); await a.tic();
    assert.deepEqual(filas(), ['Papel de cocina', XSS, 'Detergente']);
    assert.match($('#compra-cuenta').textContent, new RegExp(`0 de ${total + 3} tachados`));
    await deshacer(); await a.tic();
    assert.deepEqual(filas(), ['Papel de cocina', XSS, 'Detergente', 'Pilas']);
    const cajaPilas = $(`[data-cambio="comida.tacharOtra"][data-id="${pilas.id}"]`);
    assert.equal(cajaPilas.checked, true); assert.ok(cajaPilas.closest('li').classList.contains('tachado'));
    assert.equal(nut().compraExtra[3].hecho, '2026-W50');
    assert.match($('#compra-cuenta').textContent, new RegExp(`1 de ${total + 4} tachados`));
    assert.equal(doc.activeElement, $(`[data-act="comida.quitarOtra"][data-id="${pilas.id}"]`));
    // Un toque inmediato tras «Deshacer» (lo que había debajo del aviso) no quita nada
    a.clic(`[data-act="comida.quitarOtra"][data-id="${pilas.id}"]`); await a.tic();
    assert.equal(filas().length, 4);
    await pasaBloqueo();
    tachar(pilas.id, false); await a.tic();
    // En otra pantalla: se guarda igual y se ve al volver a la lista
    a.clic(`[data-act="comida.quitarOtra"][data-id="${deter.id}"]`); await a.tic();
    await a.ir('comida');
    await deshacer(); await a.tic();
    assert.match($('#aviso').textContent, /Ha vuelto a la lista: Detergente/);
    assert.deepEqual(nut().compraExtra.map(x => x.id), [papel.id, otra.id, deter.id, pilas.id]);
    await a.ir('comida/compra');
    assert.deepEqual(filas(), ['Papel de cocina', XSS, 'Detergente', 'Pilas']);
    await pasaBloqueo();
    // Y se vuelve a quitar para seguir
    campo().blur();
    a.clic(`[data-act="comida.quitarOtra"][data-id="${otra.id}"]`); await a.tic();
    assert.deepEqual(filas(), ['Papel de cocina', 'Detergente', 'Pilas']);
    await pasaBloqueo();
    // Doble toque en ×: la fila de abajo sube bajo el dedo y el segundo toque no la quita
    a.clic(`[data-act="comida.quitarOtra"][data-id="${deter.id}"]`); await a.tic();
    a.clic(`[data-act="comida.quitarOtra"][data-id="${pilas.id}"]`); await a.tic();
    assert.deepEqual(filas(), ['Papel de cocina', 'Pilas'], 'el segundo toque inmediato no quita nada');
    await pasaBloqueo();
    // La última: el foco va a la anterior
    a.clic(`[data-act="comida.quitarOtra"][data-id="${pilas.id}"]`); await a.tic();
    assert.equal(doc.activeElement, $(`[data-act="comida.quitarOtra"][data-id="${papel.id}"]`), 'foco en la × de la anterior');
    await pasaBloqueo();
    // Ninguna: el foco al título de la sección y vuelve la ayuda
    a.clic(`[data-act="comida.quitarOtra"][data-id="${papel.id}"]`); await a.tic();
    assert.deepEqual(filas(), []);
    assert.equal(doc.activeElement, $('#c-otras'));
    assert.ok($('.compra-otras-vacia'));
    assert.equal(nut().compraExtra, undefined);
    await pasaBloqueo();
    // Y se puede volver a apuntar (la lista se crea sin repintar)
    escribir('Papel de cocina'); enter(); await a.tic();
    assert.deepEqual(filas(), ['Papel de cocina']);
    assert.equal($('.compra-otras-vacia'), null);
    assert.equal(doc.activeElement, campo());
    await pasaBloqueo();
    // Pantalla vieja: tachar algo que ya no está (quitado en otra pantalla o de otra semana) la repinta
    const viejo = nut().compraExtra[0];
    a.estado.cambiar(X => { X.nutricion.compraExtra = [{ id: 'v1', t: 'Detergente', hecho: '2026-W49' }, { id: 'v2', t: 'Leche' }]; }, 'nutricion-silencio');
    tachar(viejo.id); await a.tic();
    assert.deepEqual(filas(), ['Leche'], 'se pinta la lista de ahora');
    // Semana nueva del menú: lo tachado otra semana no se ve, y sale de pipos4 al guardar
    assert.match($('#compra-cuenta').textContent, new RegExp(`0 de ${total + 1} tachados`));
    est.guardarYa(); est.cargar();
    assert.deepEqual(nut().compraExtra, [{ id: 'v2', t: 'Leche' }], 'lo tachado otra semana se borra al normalizar');
    // Sin menú compartido, no hace falta decir que es solo de este móvil
    assert.doesNotMatch($('.compra-otras').textContent, /solo en tu móvil/);
    sinIA('otras cosas');
    a.estado.cambiar(X => { delete X.nutricion.compraExtra; }, 'nutricion');
    await a.tic();
  });

  test(`${modo}: con una relación difícil con la comida (C-NUT-SEG-4) no sale ninguna cifra de energía ni de peso`, async () => {
    await a.ir('comida/ajustes');
    const tca = $('[data-cambio="comida.salud"][data-k="tca"]');
    tca.checked = true; tca.dispatchEvent(new w.Event('change', { bubbles: true }));
    assert.equal(nut().tca, true);
    await esperar(() => nut().menu.objetivo.kcal === E.objetivosDiarios(E.datosNutricion(S())).kcal, { que: 'menú de mantenimiento' });
    assert.deepEqual(nut().menu.motivos, ['tca'], 'el menú guarda con qué seguridad se montó');
    await a.ir('comida');
    assert.ok($('.comida-dias'));
    assert.equal($('.comida-resumen'), null);
    assert.doesNotMatch(vista(), CIFRAS);
    assert.doesNotMatch(vista(), /objetivo de (energía|proteína)|tu peso/i);
    assert.match(vista(), /lo que has contado sobre tu salud y tu relación con la comida/);
    for (const b of $$('[data-act="comida.receta"]').slice(0, 4)) {
      a.clic(b); await a.tic();
      assert.doesNotMatch($('.hoja').textContent, CIFRAS, 'ficha ' + b.dataset.s);
      assert.equal($('.hoja .ficha-macros'), null);
      a.clic('.hoja [data-act="comida.alternativas"]'); await a.tic();
      assert.doesNotMatch($('.hoja').textContent, CIFRAS, 'alternativas ' + b.dataset.s);
      await cerrarHojas();
    }
    await a.ir('comida/compra');
    assert.doesNotMatch(vista(), CIFRAS);
    await a.ir('hoy');
    assert.doesNotMatch($('.linea-comida').textContent, CIFRAS);
    await a.ir('comida/ajustes');
    const t2 = $('[data-cambio="comida.salud"][data-k="tca"]');
    t2.checked = false; t2.dispatchEvent(new w.Event('change', { bubbles: true }));
    assert.equal(nut().tca, undefined);
    await esperar(() => nut().menu.motivos && nut().menu.motivos.length === 0);
  });

  test(`${modo}: embarazo y diabetes son los de Perfil › Salud; lactancia y riñón, de la nutrición`, async () => {
    const pon = async (k, on) => { const el = $(`[data-cambio="comida.salud"][data-k="${k}"]`); el.checked = on; el.dispatchEvent(new w.Event('change', { bubbles: true })); await a.tic(); };
    await pon('diabetes', true);
    assert.equal(S().perfil.salud.diabetes, true);
    assert.deepEqual(S().perfil.salud.medicacion, ['azucar']);
    assert.deepEqual(nut().desdeComida, ['diabetes'], 'se apunta que la marcó Comida');
    assert.ok(E.objetivosDiarios(E.datosNutricion(S())).seguridad.motivos.includes('diabetes'));
    // La marcó Comida y no hay nada más de la diabetes: al desmarcarla aquí se quita también de Perfil › Salud
    // (si no, el entrenador seguiría limitando el esfuerzo).
    await pon('diabetes', false);
    assert.deepEqual(S().perfil.salud.medicacion, []);
    assert.equal(S().perfil.salud.diabetes, undefined);
    assert.equal(nut().desdeComida, undefined);
    await pon('embarazo', true);
    assert.equal(S().perfil.salud.embarazo, 1);
    assert.match($('#aviso').textContent, /cuántas semanas/);
    assert.ok($('#n-semanas'), 'pide las semanas aquí');
    await cambiarCampo('#n-semanas', '18');
    assert.equal(S().perfil.salud.embarazo, 18);
    await cambiarCampo('#n-semanas', '60');
    assert.equal($('#n-semanas').getAttribute('aria-invalid'), 'true');
    assert.equal(S().perfil.salud.embarazo, 18, 'unas semanas imposibles no se guardan');
    // C-NUT-SEG-5: sin curados ni ahumados en el menú.
    await esperar(() => (nut().menu.motivos || []).includes('embarazo'));
    for (const x of platosDe(nut().menu)) assert.ok(!R.plato(x, prefs()).i.some(([id]) => D.ALIMENTOS[id].noEmb), x.r);
    await pon('embarazo', false);
    assert.equal(S().perfil.salud.embarazo, undefined);
    assert.equal($('#n-semanas'), null);
    await pon('renal', true);
    assert.equal(nut().renal, true);
    await pon('renal', false);
    assert.equal(nut().renal, undefined);
    await esperar(() => (nut().menu.motivos || []).length === 0);
  });

  test(`${modo}: semana nueva: el menú se monta solo al entrar, lo de la anterior cuenta para rotar y lo tachado no pasa`, async () => {
    // Algo tachado esta semana, que en la siguiente no debe salir tachado.
    await a.ir('comida/compra');
    const caja = $('[data-cambio="comida.tachar"]');
    caja.checked = true; caja.dispatchEvent(new w.Event('change', { bubbles: true }));
    await a.tic();
    const id = caja.dataset.id;
    assert.deepEqual(nut().compra, { semana: '2026-W50', tachados: [id] });
    const viejas = M.recetasDe(nut().menu);
    reloj.avanzar(5 * 864e5); // lunes 14
    await a.ir('hoy');
    assert.match($('.linea-comida').textContent, /Prepara tu menú de esta semana/);
    await a.ir('comida');
    await esperar(() => nut().menu.semana === '2026-W51' && $('.comida-dias'));
    assert.deepEqual(nut().recientes, viejas);
    assert.equal($('[data-act="comida.dia"][aria-pressed="true"]').dataset.v, '0');
    await a.ir('comida/compra');
    assert.match($('#compra-cuenta').textContent, /^0 de \d+ tachados/);
    assert.equal($$('[data-cambio="comida.tachar"]:checked').length, 0, 'lo tachado de la semana pasada no cuenta');
    const misma = $(`[data-cambio="comida.tachar"][data-id="${id}"]`);
    if (misma) assert.equal(misma.checked, false);
    assert.equal($('[data-act="comida.desmarcar"]').hidden, true);
  });

  test(`${modo}: cenas en tupper (C-NUT-TUPPER): el ajuste rehace el menú, la marca sale esas noches y «Cambiar» solo ofrece lo que se lleva`, async () => {
    const T = await import(modulo('js/areas/nutricion/tupper.js'));
    await a.ir('comida/ajustes');
    assert.match(vista(), /Cenas fuera de casa/);
    const casilla = () => $('[data-cambio="comida.tupper"]');
    assert.equal(casilla().checked, false, 'desactivado por defecto');
    assert.equal($('[data-act="comida.tupperDia"]'), null, 'sin las noches mientras está desactivado');
    const antes = JSON.stringify(nut().menu.dias);
    casilla().checked = true;
    casilla().dispatchEvent(new w.Event('change', { bubbles: true }));
    await esperar(() => nut().menu.tupper === 0b0011111 && JSON.stringify(nut().menu.dias) !== antes, { que: 'el menú con tupper' });
    const semana = nut().menu.semana; // la de ahora (la prueba de la semana nueva ha pasado el reloj)
    const siguiente = semana.replace(/W(\d+)$/, (_, n) => `W${String(+n + 1).padStart(2, '0')}`);
    assert.deepEqual(nut().tupper, { activo: true, dias: [0, 1, 2, 3, 4], frecuencia: 'alterna', ancla: semana, toca: true });
    await a.tic();
    assert.deepEqual($$('[data-act="comida.tupperDia"][aria-pressed="true"]').map(b => +b.dataset.v), [0, 1, 2, 3, 4]);
    assert.equal($('[data-act="comida.tupperFrec"][aria-checked="true"]').dataset.v, 'alterna');
    assert.equal($('[data-act="comida.tupperToca"][aria-checked="true"]').dataset.v, 'si');
    for (let d = 0; d < 5; d++) assert.equal(M.cenaNoApta(nut().menu, d), false, `día ${d}`);
    sinIA('ajustes de tupper');
    // La marca: el miércoles, en la cena y solo en ella; el sábado, no.
    await a.ir('comida');
    a.clic('[data-act="comida.dia"][data-v="2"]'); await a.tic();
    assert.equal($$('.comida-tupper').length, 1);
    assert.equal($('.comida-tupper').textContent, 'Cena en tupper');
    assert.match($('.comida-tupper').closest('section').textContent, /Cena/);
    a.clic('[data-act="comida.dia"][data-v="5"]'); await a.tic();
    assert.equal($$('.comida-tupper').length, 0, 'el sábado no');
    // «Cambiar por otro» en la cena del viernes: solo platos que se llevan bien.
    a.clic('[data-act="comida.dia"][data-v="4"]'); await a.tic();
    a.clic('[data-act="comida.receta"][data-s="4.cena.0"]'); await a.tic();
    a.clic('.hoja [data-act="comida.alternativas"]'); await a.tic();
    const filas = $$('.hoja [data-act="comida.cambiar"]');
    assert.ok(filas.length >= 1);
    for (const b of filas) assert.equal(R.receta(b.dataset.id).tupper, true, b.dataset.id);
    await cerrarHojas();
    // Un día menos (sin el viernes): la máscara de esta semana cambia y el menú se rehace.
    await a.ir('comida/ajustes');
    a.clic('[data-act="comida.tupperDia"][data-v="4"]');
    await esperar(() => nut().menu.tupper === 0b0001111, { que: 'sin el viernes' });
    // «Esta semana no toca»: el menú sin tupper; la semana que viene, sí (lo sigue sola).
    await a.tic();
    a.clic('[data-act="comida.tupperToca"][data-v="no"]');
    await esperar(() => nut().menu.tupper === undefined, { que: 'esta semana no toca' });
    assert.equal(T.mascaraTupper(nut(), siguiente), 0b0001111);
    await a.ir('comida');
    assert.equal($$('.comida-tupper').length, 0);
    // Todas las semanas: de lo que «toca» ya no depende; y quitarlo deja el menú de siempre.
    await a.ir('comida/ajustes');
    a.clic('[data-act="comida.tupperFrec"][data-v="semanal"]');
    await esperar(() => nut().menu.tupper === 0b0001111, { que: 'todas las semanas' });
    await a.tic();
    assert.equal($('[data-act="comida.tupperToca"]'), null, 'sin la pregunta de esta semana');
    casilla().checked = false;
    casilla().dispatchEvent(new w.Event('change', { bubbles: true }));
    await esperar(() => nut().menu.tupper === undefined, { que: 'sin tupper' });
    assert.equal(nut().tupper.activo, false);
    assert.equal(a.pantallaRota(), false);
  });

  test(`${modo}: una copia con nutrición se prueba en todas las pantallas y se carga`, async () => {
    const txt = est.exportar();
    assert.equal(JSON.parse(txt).nutricion.activo, true);
    est.importar(txt);
    await a.ir('hoy'); await a.ir('comida');
    assert.equal(a.pantallaRota(), false);
    assert.ok($('.comida-dias'));
  });

  test(`${modo}: desactivar: se pregunta, Hoy deja de enseñarla y Comida vuelve a la puesta en marcha con lo elegido`, async () => {
    await a.ir('comida/ajustes');
    a.clic('[data-act="comida.desactivar"]');
    await esperar(() => $('.hoja [data-r="1"]'));
    a.clic('.hoja [data-r="1"]');
    await esperar(() => nut().activo === false && w.location.hash === '#comida' && $('.comida-intro'));
    assert.ok(nut().alergias.includes('pescado'), 'lo elegido se guarda');
    assert.equal($('[data-act="comida.alergia"][data-v="pescado"]').getAttribute('aria-pressed'), 'true');
    assert.equal($('#n-peso'), null, 'ya no falta nada');
    await a.ir('hoy');
    assert.equal($('.linea-comida'), null);
    await a.ir('comida/ajustes');
    assert.ok($('.comida-intro'), 'sin la comida activa, ajustes lleva a la puesta en marcha');
    await a.ir('comida');
    a.clic('[data-act="comida.empezar"]');
    await esperar(() => nut().activo && $('.comida-dias'));
  });

  test(`${modo}: sin red y sin IA: Comida no ha llamado a nada`, () => {
    assert.deepEqual(llamadas, []);
    assert.deepEqual(a.errores.filter(e => !/sin red en la prueba/.test(e)), []);
  });
}
