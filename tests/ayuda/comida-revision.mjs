// Comida (nutrición, parte 2 de 3): lo que pidió la revisión del PR, en jsdom y en los dos modos
// (tests/dom/comida-revision.test.mjs y tests/dom/comida-revision-libre.test.mjs).
// Nombres honestos con ingredientes cambiados, sin cifras ni IMC con TCA, el menú rehecho cuando cambia la salud
// (también con Comida desactivada), «Ajustar las raciones» sin cambiar los platos, diabetes y embarazo desde Comida,
// «No me gusta» en toda la semana, alimentos que no quieres y el día elegido al pasar la medianoche.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { estadoBase, fijarFecha, modulo } from './comun.mjs';
import { montar, esperar } from './dom.mjs';

export async function recorridoRevision(modo) {
  const libre = modo === 'libre';
  const reloj = fijarFecha('2026-12-09T13:30'); // miércoles a mediodía (semana 2026-W50)
  const base = estadoBase(libre ? { dueño: 'libre', persona: { nombre: 'Ana', color: 'agua' } } : {});
  base.perfil.datos = { sexo: 'm', altura: 165, nacimiento: '1988' };
  base.perfil.salud = { embarazo: 20 };
  base.medidas = [{ fecha: '2026-12-01', peso: 62 }];
  // Alergia a la leche, al gluten y al huevo, y embarazo: muchos ingredientes cambiados.
  base.nutricion = { v: 1, activo: true, comidas: 4, dieta: 'omnivora', sinLactosa: false, alergias: ['gluten', 'huevo', 'lacteos'], evitar: [], gustos: {}, semilla: 0, recientes: [], menu: null };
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
  const R = await import(modulo('js/areas/nutricion/recetario.js'));
  const M = await import(modulo('js/areas/nutricion/motor.js'));
  const E = await import(modulo('js/areas/nutricion/energia.js'));
  const D = await import(modulo('js/datos/alimentos.js'));
  const RC = await import(modulo('js/datos/recetas.js'));
  const N = await import(modulo('js/areas/nutricion/indice.js'));
  const S = () => a.estado.estado();
  const nut = () => S().nutricion;
  const obj = () => E.objetivosDiarios(E.datosNutricion(S()));
  const prefs = () => M.preferencias(S());
  const vista = () => a.vista().textContent;
  const platosDe = m => m.dias.flatMap(d => Object.values(d).flatMap(cm => cm.platos));
  const cerrarHojas = async () => { for (let i = 0; i < 4 && $('.hoja'); i++) { a.clic('[data-cerrar-hoja]'); await a.tic(); } };
  const marcar = async (sel, on) => { const el = $(sel); el.checked = on; el.dispatchEvent(new w.Event('change', { bubbles: true })); await a.tic(); };
  const pesoHoy = kg => a.estado.cambiar(X => { const m = X.medidas.find(x => x.fecha === '2026-12-09'); if (m) m.peso = kg; else X.medidas.push({ fecha: '2026-12-09', peso: kg }); }, 'medidas');
  const CIFRAS = /\d[\d.,]*\s*(kcal|g\b|kg\b|ml\b|l\b|litros?|gramos|calor)|\bIMC\b|\d+,\d/i;

  test(`${modo}: cada complemento con un ingrediente cambiado tiene su propio nombre`, () => {
    for (const c of RC.COMPLEMENTOS) {
      for (const [id] of c.i) {
        for (const sus of D.SUSTITUTOS[id] || []) {
          if (sus === null) continue;
          assert.ok(N.NOMBRE_SUSTITUTO[c.id] && N.NOMBRE_SUSTITUTO[c.id][sus], `${c.id}: ${id} → ${sus}`);
        }
      }
    }
    // Con alergia a la leche, el café con leche es con bebida de soja y así se llama.
    const p = M.preferencias({ alergias: ['lacteos'] });
    const e = R.extra({ c: 'cafe-con-leche', k: 1 }, p);
    assert.deepEqual(e.i.map(([id]) => id), ['bebida-soja', 'cafe']);
    assert.equal(N.nombreComplemento(e), 'Café con bebida de soja');
    // Un plato con un cambio lo dice al lado del nombre.
    const pl = R.plato({ r: 'tostada-jamon-tomate', f: 1 }, M.preferencias({}, { cuidados: ['embarazo'] }));
    assert.equal(N.nombrePlato(pl), 'Tostada de tomate y jamón serrano (con jamón cocido extra en vez de jamón serrano)');
  });

  test(`${modo}: el menú, «Además:», Hoy y las alternativas dicen lo que se cambió (leche, gluten, huevo y embarazo)`, async () => {
    await a.ir('comida');
    await esperar(() => nut().menu && $('.comida-dias'));
    const p = prefs();
    let conCambios = 0, cafes = 0;
    for (let d = 0; d < 7; d++) {
      a.clic(`[data-act="comida.dia"][data-v="${d}"]`);
      await a.tic();
      for (const [c, cm] of Object.entries(nut().menu.dias[d])) {
        cm.platos.forEach((x, i) => {
          const pl = R.plato(x, p), fila = $(`[data-act="comida.receta"][data-s="${d}.${c}.${i}"]`);
          if (!pl.cambios.length) { assert.equal(fila.querySelector('.comida-adaptada'), null); return; }
          conCambios++;
          const t = fila.querySelector('.comida-adaptada').textContent.toLowerCase();
          assert.equal(t, N.textoCambios(pl.cambios), `${x.r} en el día ${d}`);
          for (const k of pl.cambios) if (k.a) assert.ok(t.includes(D.ALIMENTOS[k.a].n.toLowerCase()), `${x.r}: ${k.a}`);
        });
        const extra = $(`#n-${c}-t`).closest('section').querySelector('.comida-extra');
        if (!cm.extras.length) continue;
        const txt = extra.textContent;
        assert.doesNotMatch(txt, /café con leche|vaso de leche|yogur natural|pan integral/i, `día ${d}, ${c}: ${txt}`);
        for (const x of cm.extras) { const e = R.extra(x, p); assert.ok(txt.includes(N.nombreCorto(x, e)), `${x.c}: ${txt}`); if (e.cambios.length) assert.ok(txt.includes(N.nombreComplemento(e).toLowerCase()), `${x.c}: ${txt}`); }
        if (cm.extras.some(x => x.c === 'cafe-con-leche')) { cafes++; assert.match(txt, /café con bebida de soja/); }
      }
    }
    assert.ok(conCambios > 3, 'hay platos adaptados');
    assert.ok(cafes > 0, 'hay café en algún desayuno');
    // Ningún nombre de plato de jamón serrano sin decir que es cocido (C-NUT-SEG-5).
    for (const x of platosDe(nut().menu)) {
      if (!R.receta(x.r).i.some(([id]) => id === 'jamon-serrano')) continue;
      assert.match(N.nombrePlato(R.plato(x, p)), /con jamón cocido extra en vez de jamón serrano/);
    }
    // Hoy: la línea con el nombre honesto.
    await a.ir('hoy');
    const linea = $('.linea-comida').textContent;
    for (const x of nut().menu.dias[2].comida.platos) assert.ok(linea.toLowerCase().includes(N.nombrePlato(R.plato(x, p)).toLowerCase()), linea);
    // Alternativas: cada una con lo que se le cambia.
    await a.ir('comida');
    let vistas = 0;
    // Primero estos huecos; si en ninguno sale una alternativa con cambios (depende de la semana), el resto de la
    // semana hasta dar con una.
    const huecos = [[2, 'desayuno'], [2, 'comida'], [2, 'cena'], [3, 'desayuno'], [4, 'merienda']];
    for (let d = 0; d < 7; d++) for (const c of Object.keys(nut().menu.dias[d])) if (!huecos.some(([x, y]) => x === d && y === c)) huecos.push([d, c]);
    for (const [i, [d, c]] of huecos.entries()) {
      if (i >= 5 && vistas > 0) break;
      a.clic(`[data-act="comida.dia"][data-v="${d}"]`); await a.tic();
      a.clic(`[data-act="comida.receta"][data-s="${d}.${c}.0"]`); await a.tic();
      a.clic('.hoja [data-act="comida.alternativas"]'); await a.tic();
      for (const b of $$('.hoja [data-act="comida.cambiar"]')) {
        const pl = R.plato(M.alternativas(nut().menu, d, c, 0, S()).find(x => x.r === b.dataset.id), p);
        const ad = b.querySelector('.comida-adaptada');
        if (pl.cambios.length) { vistas++; assert.equal(ad.textContent.toLowerCase(), N.textoCambios(pl.cambios)); } else assert.equal(ad, null);
      }
      await cerrarHojas();
    }
    assert.ok(vistas > 0, 'alguna alternativa adaptada');
    a.clic('[data-act="comida.dia"][data-v="2"]'); await a.tic();
  });

  test(`${modo}: con TCA e IMC bajo no sale ni el IMC ni ninguna cifra; el menú se rehace solo por la salud`, async () => {
    await a.ir('comida/ajustes');
    await marcar('[data-cambio="comida.salud"][data-k="tca"]', true);
    await esperar(() => (nut().menu.motivos || []).includes('tca'));
    pesoHoy(48); // IMC 17,6
    assert.ok(obj().seguridad.motivos.includes('imc'));
    await a.ir('comida');
    await esperar(() => (nut().menu.motivos || []).includes('imc') && $('.comida-dias'), { que: 'menú rehecho por el IMC' });
    assert.match($('#aviso').textContent, /lo que ha cambiado en tu salud/);
    assert.doesNotMatch($('#aviso').textContent, CIFRAS);
    assert.doesNotMatch(vista(), CIFRAS);
    assert.doesNotMatch(vista(), /peso por debajo|rango sano|objetivo de (energía|proteína)/i);
    assert.match(vista(), /lo que has contado sobre tu salud/);
    await a.ir('hoy');
    assert.doesNotMatch($('.linea-comida').textContent, CIFRAS);
    // Vuelta a como estaba.
    await a.ir('comida/ajustes');
    await marcar('[data-cambio="comida.salud"][data-k="tca"]', false);
    pesoHoy(62);
    await a.ir('comida');
    await esperar(() => (nut().menu.motivos || []).join() === 'embarazo' && $('.comida-dias'));
  });

  test(`${modo}: la diabetes marcada en Perfil rehace el menú al entrar en Comida (y Hoy no enseña el viejo)`, async () => {
    a.estado.cambiar(X => { X.perfil.salud.diabetes = true; X.perfil.salud.medicacion = ['azucar']; }, 'perfil');
    await a.ir('hoy');
    assert.match($('.linea-comida').textContent, /Prepara tu menú/);
    await a.ir('comida');
    await esperar(() => (nut().menu.motivos || []).includes('diabetes') && $('.comida-dias'));
    assert.match($('#aviso').textContent, /lo que ha cambiado en tu salud/);
  });

  test(`${modo}: desmarcar en Comida una diabetes que no puso Comida la deja en Perfil › Salud y lo dice, con enlace`, async () => {
    await a.ir('comida/ajustes');
    assert.equal($('[data-cambio="comida.salud"][data-k="diabetes"]').checked, true);
    await marcar('[data-cambio="comida.salud"][data-k="diabetes"]', false);
    assert.equal(S().perfil.salud.diabetes, true, 'no se toca: la puso Perfil');
    assert.deepEqual(S().perfil.salud.medicacion, []);
    assert.match($('#aviso').textContent, /sigue marcada en Perfil › Salud/);
    assert.ok($$('.comida-sub').some(x => /sigue marcada en Perfil › Salud/.test(x.textContent)));
    a.clic('[data-act="comida.irSalud"]');
    await esperar(() => w.location.hash === '#perfil' && $('#p-salud'));
    a.estado.cambiar(X => { delete X.perfil.salud.diabetes; }, 'perfil');
  });

  test(`${modo}: reactivar con la salud cambiada estando desactivada rehace el menú`, async () => {
    await a.ir('comida/ajustes');
    a.clic('[data-act="comida.desactivar"]');
    await esperar(() => $('.hoja [data-r="1"]'));
    a.clic('.hoja [data-r="1"]');
    await esperar(() => nut().activo === false && $('.comida-intro'));
    const antes = JSON.stringify(nut().menu);
    await marcar('[data-cambio="comida.salud"][data-k="renal"]', true);
    assert.equal(nut().renal, true);
    assert.equal(JSON.stringify(nut().menu), antes, 'desactivada no se rehace nada');
    a.clic('[data-act="comida.empezar"]');
    await esperar(() => nut().activo && $('.comida-dias'));
    assert.ok(nut().menu.motivos.includes('renal'));
    assert.equal(nut().menu.objetivo.proteina, obj().proteina, 'proteína de la enfermedad del riñón');
    await a.ir('comida/ajustes');
    await marcar('[data-cambio="comida.salud"][data-k="renal"]', false);
    await esperar(() => !(nut().menu.motivos || []).includes('renal'));
  });

  test(`${modo}: «Ajustar las raciones» cambia las raciones, no los platos, y conserva lo cambiado a mano y lo tachado`, async () => {
    await a.ir('comida');
    await esperar(() => $('.comida-dias'));
    // Un cambio a mano y algo tachado.
    const alt = M.alternativas(nut().menu, 2, 'cena', 0, S());
    a.estado.cambiar(X => { X.nutricion.menu.dias[2].cena.platos[0] = { r: alt[0].r, f: alt[0].f }; X.nutricion.compra = { semana: '2026-W50', tachados: ['tomate'] }; }, 'nutricion');
    const huecos = m => m.dias.map(d => Object.fromEntries(Object.entries(d).map(([c, cm]) => [c, cm.platos.map(x => x.r)])));
    const antes = huecos(nut().menu), kcalAntes = nut().menu.objetivo.kcal;
    pesoHoy(55); // con seguridad, bajar el objetivo no rompe el suelo: lo ajusta la persona
    await a.ir('hoy'); await a.ir('comida');
    assert.ok($('.comida-cambio'), 'avisa de que los datos han cambiado');
    assert.match($('.comida-cambio').textContent, /los platos son los mismos/);
    assert.equal($('[data-act="comida.ajustarMenu"]').textContent, 'Ajustar las raciones');
    a.clic('[data-act="comida.ajustarMenu"]');
    await esperar(() => nut().menu.objetivo.kcal !== kcalAntes);
    assert.equal(nut().menu.objetivo.kcal, obj().kcal);
    assert.deepEqual(huecos(nut().menu), antes, 'mismos platos en los mismos huecos');
    assert.equal(nut().menu.dias[2].cena.platos[0].r, alt[0].r, 'el cambio a mano se queda');
    assert.deepEqual(nut().compra, { semana: '2026-W50', tachados: ['tomate'] }, 'lo tachado se queda');
    assert.match($('#aviso').textContent, /Raciones ajustadas/);
    await a.tic();
    assert.equal($('.comida-cambio'), null);
    // Cada día cerca del objetivo nuevo.
    for (const d of nut().menu.dias) { assert.ok(M.dentro(M.resumenDia(d, prefs()), obj()), JSON.stringify(M.desvio(M.resumenDia(d, prefs()), obj()))); }
  });

  test(`${modo}: embarazo marcado en Comida: pide las semanas aquí`, async () => {
    await a.ir('comida/ajustes');
    assert.equal($('#n-semanas').value, '20');
    const el = $('#n-semanas'); el.value = '24'; el.dispatchEvent(new w.Event('change', { bubbles: true })); await a.tic();
    assert.equal(S().perfil.salud.embarazo, 24);
  });

  test(`${modo}: subir las semanas de embarazo repinta y sube las raciones al suelo de seguridad (C-NUT-ENER-5, C-NUT-MENU-5)`, async () => {
    await a.ir('comida');
    await esperar(() => $('.comida-dias'));
    assert.ok(S().perfil.salud.embarazo < 28, 'segundo trimestre');
    const antes = nut().menu.objetivo.kcal;
    await a.ir('comida/ajustes');
    const el = $('#n-semanas'); el.value = '30'; el.dispatchEvent(new w.Event('change', { bubbles: true }));
    assert.equal(S().perfil.salud.embarazo, 30);
    assert.ok(obj().kcal > antes, 'el tercer trimestre pide más energía');
    await esperar(() => nut().menu.objetivo.kcal === obj().kcal, { que: 'raciones al objetivo de 30 semanas' });
    assert.equal($('#n-semanas').value, '30', 'repintado con el dato nuevo');
    assert.match($('#aviso').textContent, /lo que ha cambiado en tu salud/);
    await a.ir('comida');
    await esperar(() => $('.comida-dias'));
    assert.doesNotMatch(vista(), /Tus datos han cambiado/, 'no se queda por debajo esperando un botón');
    for (const d of nut().menu.dias) assert.ok(M.desvio(M.resumenDia(d, prefs()), obj()).k >= -0.06, 'cada día cerca del suelo o por encima');
  });

  test(`${modo}: un IMC bajo que gana peso: el menú sube al suelo nuevo al entrar en Comida, sin pedirlo`, async () => {
    a.estado.cambiar(X => { delete X.perfil.salud.embarazo; }, 'perfil');
    pesoHoy(46);
    await a.ir('comida');
    await esperar(() => (nut().menu.motivos || []).includes('imc') && nut().menu.objetivo.kcal === obj().kcal && $('.comida-dias'), { que: 'menú con el IMC bajo' });
    const platos = JSON.stringify(nut().menu.dias.map(d => Object.values(d).map(cm => cm.platos.map(x => x.r))));
    pesoHoy(50); // IMC aún bajo: el suelo sube
    assert.ok(obj().seguridad.motivos.includes('imc'));
    assert.ok(obj().kcal > nut().menu.objetivo.kcal);
    await a.ir('hoy');
    assert.doesNotMatch($('.linea-comida').textContent, /Prepara tu menú/, 'los platos valen: Hoy los enseña');
    await a.ir('comida');
    await esperar(() => nut().menu.objetivo.kcal === obj().kcal, { que: 'raciones al suelo nuevo' });
    if (/ajustado las raciones/.test($('#aviso').textContent)) {
      assert.equal(JSON.stringify(nut().menu.dias.map(d => Object.values(d).map(cm => cm.platos.map(x => x.r)))), platos, 'mismos platos');
    }
    pesoHoy(62);
    a.estado.cambiar(X => { X.perfil.salud.embarazo = 20; }, 'perfil');
    await a.ir('comida');
    await esperar(() => (nut().menu.motivos || []).join() === 'embarazo' && $('.comida-dias'));
  });

  test(`${modo}: la diabetes que puso Comida y la persona vuelve a marcar en Perfil ya no se quita desde Comida`, async () => {
    await a.ir('comida/ajustes');
    await marcar('[data-cambio="comida.salud"][data-k="diabetes"]', true);
    assert.deepEqual(nut().desdeComida, ['diabetes']);
    await a.ir('perfil');
    if (!$('[data-cambio="perfil.salud"][data-k="diabetes"]')) { a.clic('[data-act="perfil.grupo"][data-v="salud"]'); await a.tic(); }
    await marcar('[data-cambio="perfil.salud"][data-k="diabetes"]', false);
    assert.equal(S().perfil.salud.diabetes, undefined);
    assert.equal(nut().desdeComida, undefined, 'la marca se olvida al tocarla en Perfil');
    await marcar('[data-cambio="perfil.salud"][data-k="diabetes"]', true);
    a.estado.cambiar(X => { X.perfil.salud.medicacion = ['azucar']; }, 'perfil');
    await a.ir('comida/ajustes');
    await marcar('[data-cambio="comida.salud"][data-k="diabetes"]', false);
    assert.equal(S().perfil.salud.diabetes, true, 'la puso la persona: se queda');
    assert.match($('#aviso').textContent, /sigue marcada en Perfil › Salud/);
    a.estado.cambiar(X => { delete X.perfil.salud.diabetes; }, 'perfil');
  });

  test(`${modo}: con TCA, la compra dice las unidades con el plural bien hecho («bricks», no «brickes»)`, async () => {
    await a.ir('comida/ajustes');
    await marcar('[data-cambio="comida.salud"][data-k="tca"]', true);
    await a.ir('comida');
    await esperar(() => $('.comida-dias'));
    await a.ir('comida/compra');
    assert.doesNotMatch(vista(), /brickes|bolsaes/);
    assert.doesNotMatch(vista(), CIFRAS);
    assert.equal(M.plural('brick'), 'bricks');
    await a.ir('comida/ajustes');
    await marcar('[data-cambio="comida.salud"][data-k="tca"]', false);
    await a.ir('comida');
    await esperar(() => !(nut().menu.motivos || []).includes('tca') && $('.comida-dias'));
  });

  test(`${modo}: «No me gusta» cambia esa receta en todas las comidas de la semana`, async () => {
    // Una comida de un día, repetida otro día donde haya platos parecidos para cambiarla en los dos (con estas
    // alergias no siempre los hay; entonces el aviso lo dice, y eso no es lo que se prueba aquí).
    let elegido = null;
    for (const c of ['desayuno', 'merienda', 'comida', 'cena']) {
      for (let d0 = 0; d0 < 7 && !elegido; d0++) {
        const copia = JSON.parse(JSON.stringify(nut().menu.dias[d0][c]));
        const r0 = copia.platos[0].r;
        const conGusto = { ...S(), nutricion: { ...nut(), gustos: { ...nut().gustos, [r0]: 'nogusta' } } };
        const d1 = [0, 1, 2, 3, 4, 5, 6].find(d => {
          if (d === d0) return false;
          const m = JSON.parse(JSON.stringify(nut().menu)); m.dias[d][c] = copia;
          return M.alternativas(m, d, c, 0, conGusto).length >= 2 && M.alternativas(m, d0, c, 0, conGusto).length >= 2;
        });
        if (d1 != null) elegido = { c, d0, d1, copia, id: r0 };
      }
      if (elegido) break;
    }
    assert.ok(elegido, 'hay una comida que repetir');
    const { c, d0, d1, copia, id } = elegido;
    a.estado.cambiar(X => { X.nutricion.menu.dias[d1][c] = copia; }, 'nutricion');
    assert.ok(platosDe(nut().menu).filter(x => x.r === id).length >= 2);
    await a.ir('comida');
    a.clic(`[data-act="comida.dia"][data-v="${d0}"]`); await a.tic();
    a.clic(`[data-act="comida.receta"][data-s="${d0}.${c}.0"]`); await a.tic();
    a.clic('.hoja [data-act="comida.gusto"][data-v="nogusta"]'); await a.tic();
    assert.equal(nut().gustos[id], 'nogusta');
    assert.equal(platosDe(nut().menu).filter(x => x.r === id).length, 0, 'ya no sale en ningún día: ' + $('#aviso').textContent);
    assert.match($('#aviso').textContent, /en las 2 comidas de la semana/);
    a.estado.cambiar(X => { delete X.nutricion.gustos[id]; }, 'nutricion');
  });

  test(`${modo}: alimentos que no quieres: se buscan, se apuntan, rehacen el menú y se quitan`, async () => {
    await a.ir('comida/ajustes');
    const buscar = $('#n-evitar');
    assert.ok(buscar);
    assert.equal($('label[for="n-evitar"]').textContent, 'Buscar un alimento');
    buscar.value = 'champi';
    buscar.dispatchEvent(new w.Event('input', { bubbles: true }));
    const b = $('#n-evitar-res [data-act="comida.evitar"][data-id="champinon"]');
    assert.ok(b, 'sale en la búsqueda (sin tildes)');
    buscar.value = 'sal';
    buscar.dispatchEvent(new w.Event('input', { bubbles: true }));
    assert.equal($('#n-evitar-res [data-id="sal"]'), null, 'los básicos no se ofrecen');
    buscar.value = 'champi';
    buscar.dispatchEvent(new w.Event('input', { bubbles: true }));
    const antes = JSON.stringify(nut().menu.dias);
    a.clic('#n-evitar-res [data-act="comida.evitar"][data-id="champinon"]');
    assert.deepEqual(nut().evitar, ['champinon']);
    await esperar(() => JSON.stringify(nut().menu.dias) !== antes);
    for (const x of platosDe(nut().menu)) assert.ok(!R.plato(x, prefs()).i.some(([i]) => i === 'champinon'), x.r);
    await a.tic();
    const chip = $('[data-act="comida.noEvitar"][data-id="champinon"]');
    assert.ok(chip);
    assert.equal(chip.getAttribute('aria-label'), 'Quitar Champiñones');
    a.clic(chip);
    assert.deepEqual(nut().evitar, []);
    await esperar(() => !$('[data-act="comida.noEvitar"]'));
    buscar.value = 'zzz';
    const b2 = $('#n-evitar'); b2.value = 'zzz'; b2.dispatchEvent(new w.Event('input', { bubbles: true }));
    assert.match($('#n-evitar-res').textContent, /Ningún alimento/);
  });

  test(`${modo}: tras el parto, «¿Das el pecho?» sí o no; sin contestar cuenta como lactancia (C-NUT-SEG-5)`, async () => {
    a.estado.cambiar(X => { X.perfil.salud = { ...(X.perfil.salud || {}), posparto: 10 }; delete X.perfil.salud.embarazo; delete X.nutricion.lactancia; }, 'perfil');
    await a.ir('comida');
    await esperar(() => (nut().menu.motivos || []).includes('posparto') && (nut().menu.seg || []).includes('embarazo') && $('.comida-dias'), { que: 'menú con el posparto' });
    await a.ir('comida/ajustes');
    assert.ok($('[data-act="comida.lactancia"][data-v="si"]'));
    assert.match(vista(), /mientras no me digas que no, el menú cuenta con la lactancia/);
    a.clic('[data-act="comida.lactancia"][data-v="no"]');
    assert.equal(nut().lactancia, false);
    await esperar(() => !(nut().menu.motivos || []).includes('posparto') && !(nut().menu.seg || []).includes('embarazo'), { que: 'menú sin el posparto' });
    a.clic('[data-act="comida.lactancia"][data-v="si"]');
    assert.equal(nut().lactancia, true);
    await esperar(() => (nut().menu.motivos || []).includes('lactancia') && (nut().menu.seg || []).includes('embarazo'));
    a.estado.cambiar(X => { delete X.perfil.salud.posparto; delete X.nutricion.lactancia; }, 'perfil');
    await a.ir('comida');
    await esperar(() => (nut().menu.seg || []).length === 0 && !(nut().menu.motivos || []).includes('lactancia') && $('.comida-dias'), { que: 'el menú deja los cuidados al acabar' });
  });

  test(`${modo}: con la tensión alta de Perfil, el menú se rehace sin curados y lo dice (C-NUT-SEG-7)`, async () => {
    a.estado.cambiar(X => { X.perfil.salud = { ...(X.perfil.salud || {}), hipertension: 'controlada' }; }, 'perfil');
    await a.ir('comida');
    await esperar(() => (nut().menu.seg || []).includes('hipertension') && $('.comida-dias'), { que: 'menú con la tensión alta' });
    assert.match(vista(), /Con la tensión alta, el menú no lleva curados/);
    for (const x of platosDe(nut().menu)) assert.ok(!R.plato(x, prefs()).i.some(([id]) => D.ALIMENTOS[id].sal), x.r);
    a.estado.cambiar(X => { delete X.perfil.salud.hipertension; }, 'perfil');
    await a.ir('comida');
    await esperar(() => !(nut().menu.seg || []).includes('hipertension') && $('.comida-dias'));
    assert.doesNotMatch(vista(), /tensión alta/);
  });

  test(`${modo}: un producto comercial con alérgenos según la marca dice «revisa la etiqueta» en la ficha y en la compra (C-NUT-ALER-4)`, async () => {
    const p = prefs();
    const rec = RC.RECETAS.find(r => r.c.includes('comida') && R.plato({ r: r.id, f: 1 }, p) && R.plato({ r: r.id, f: 1 }, p).notas.some(t => /Revisa la etiqueta/.test(t)));
    assert.ok(rec, 'hay una receta con un producto que revisar');
    const id = R.plato({ r: rec.id, f: 1 }, p).i.map(([x]) => x).find(x => D.ALIMENTOS[x].revisar);
    a.estado.cambiar(X => { X.nutricion.menu.dias[2].comida.platos[0] = { r: rec.id, f: 1 }; }, 'nutricion');
    await a.ir('comida');
    a.clic('[data-act="comida.dia"][data-v="2"]'); await a.tic();
    a.clic('[data-act="comida.receta"][data-s="2.comida.0"]'); await a.tic();
    assert.match($('.hoja').textContent, new RegExp(`Revisa la etiqueta de «${D.ALIMENTOS[id].n.toLowerCase()}»`));
    await cerrarHojas();
    await a.ir('comida/compra');
    const fila = $(`[data-cambio="comida.tachar"][data-id="${id}"]`).closest('li');
    assert.match(fila.textContent, /Revisa la etiqueta/);
  });

  test(`${modo}: embarazo, lactancia y posparto solo se preguntan a una mujer`, async () => {
    const sexo = S().perfil.datos.sexo;
    a.estado.cambiar(X => { X.perfil.datos.sexo = 'h'; X.perfil.salud.posparto = 10; }, 'perfil');
    await a.ir('comida/ajustes');
    assert.equal($('[data-cambio="comida.salud"][data-k="embarazo"]'), null);
    assert.equal($('[data-cambio="comida.salud"][data-k="lactancia"]'), null);
    assert.equal($('[data-act="comida.lactancia"]'), null);
    a.estado.cambiar(X => { X.perfil.datos.sexo = 'm'; }, 'perfil');
    await a.tic();
    assert.ok($('[data-cambio="comida.salud"][data-k="embarazo"]'));
    assert.ok($('[data-act="comida.lactancia"]'));
    a.estado.cambiar(X => { X.perfil.datos.sexo = sexo; delete X.perfil.salud.posparto; }, 'perfil');
    await a.ir('comida');
    await esperar(() => $('.comida-dias'));
  });

  test(`${modo}: los avisos del riñón y el de «Para cubrir tu energía…» se ven; con TCA, sin cifras ni energía o proteína`, async () => {
    await a.ir('comida');
    await esperar(() => $('.comida-dias'));
    const guardados = nut().menu.avisos || [], motivos = nut().menu.motivos;
    const causas = ['Con tu riñón y tu peso bajo', 'Con tu riñón y tanto entreno', 'Con tu riñón'];
    const poner = avisos => a.estado.cambiar(X => { X.nutricion.menu.avisos = avisos; }, 'nutricion');
    for (const causa of causas) {
      poner([
        { tipo: 'seguridad', texto: `${causa}, el menú no puede cubrir tu energía sin pasarse de proteína: consúltalo con tu nefrólogo o tu dietista-nutricionista.` },
        { tipo: 'objetivo', texto: 'Para cubrir tu energía sin pasarte de proteína, 2 días quedan lejos de tu objetivo de energía o de proteína: tómalo como orientación y, si puedes, consúltalo con un dietista-nutricionista.' },
      ]);
      await a.tic();
      assert.ok(vista().includes(`${causa}, el menú no puede cubrir tu energía`), causa);
      assert.match(vista(), /Para cubrir tu energía sin pasarte de proteína, 2 días/);
    }
    // Con TCA: las variantes del motor sin cifras se ven; el resto se resume sin hablar de energía ni de proteína.
    a.estado.cambiar(X => { X.nutricion.tca = true; X.nutricion.menu.motivos = E.objetivosDiarios(E.datosNutricion(X)).seguridad.motivos; }, 'nutricion-silencio');
    for (const causa of causas) {
      poner([
        { tipo: 'seguridad', texto: `${causa}, este menú no cubre del todo lo que necesitas: consúltalo con tu nefrólogo o tu dietista-nutricionista.` },
        { tipo: 'objetivo', texto: 'Para cubrir tu energía sin pasarte de proteína, 2 días quedan lejos de tu objetivo de energía o de proteína.' },
      ]);
      await a.tic();
      const avisos = $$('.aviso').map(x => x.textContent).join(' ');
      assert.ok(avisos.includes(`${causa}, este menú no cubre del todo`), causa);
      assert.doesNotMatch(avisos, CIFRAS);
      assert.doesNotMatch(avisos, /energía|proteína/i);
    }
    a.estado.cambiar(X => { X.nutricion.tca = false; X.nutricion.menu.avisos = guardados; X.nutricion.menu.motivos = motivos; }, 'nutricion');
    await a.tic();
    assert.ok($('.comida-dias'), 'el menú sigue valiendo');
  });

  test(`${modo}: el día elegido sigue a «hoy» al pasar la medianoche, salvo que se haya elegido otro`, async () => {
    await a.ir('comida');
    await esperar(() => $('.comida-dias'));
    a.clic('[data-act="comida.dia"][data-v="2"]'); await a.tic(); // hoy (miércoles): vuelve a seguir a «hoy»
    reloj.avanzar(11 * 3600e3); // jueves 00:30
    await a.ir('hoy'); await a.ir('comida');
    assert.equal($('[data-act="comida.dia"][aria-pressed="true"]').dataset.v, '3', 'sigue a hoy');
    a.clic('[data-act="comida.dia"][data-v="5"]'); await a.tic();
    reloj.avanzar(24 * 3600e3); // viernes
    await a.ir('hoy'); await a.ir('comida');
    assert.equal($('[data-act="comida.dia"][aria-pressed="true"]').dataset.v, '5', 'el elegido se queda');
  });

  test(`${modo}: sin red: no ha llamado a nada`, () => {
    assert.deepEqual(llamadas, []);
    assert.deepEqual(a.errores.filter(e => !/sin red en la prueba/.test(e)), []);
  });
}
