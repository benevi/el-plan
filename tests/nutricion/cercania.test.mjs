// Nutrición · cocina española de casa (docs/nutricion.md C-NUT-REC-4) y la del mundo, solo el fin de semana
// (C-NUT-REC-5). Decisiones de Víctor del 19-12-2026 y del 20-12-2026. Barre los dos perfiles de la casa y uno con
// poca energía, las tres dietas, 3, 4 y 5 comidas y varias semanas: por reglas, con la IA simulada, en «Cambiar plato»
// y en el menú para los dos. Nada «de moda» con «como de todo» ni en la vegetariana; en la vegana, las legumbres
// primero; nada del mundo de lunes a viernes, uno al día y dos a la semana.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modulo } from '../ayuda/comun.mjs';

const E = await import(modulo('js/areas/nutricion/energia.js'));
const M = await import(modulo('js/areas/nutricion/motor.js'));
const RC = await import(modulo('js/areas/nutricion/recetario.js'));
const P = await import(modulo('js/areas/nutricion/propuesta.js'));
const C = await import(modulo('js/areas/nutricion/comun.js'));
const { RECETAS, COMPLEMENTOS } = await import(modulo('js/datos/recetas.js'));
const { ALIMENTOS } = await import(modulo('js/datos/alimentos.js'));
const { SISTEMA_MENU, SISTEMA_MENU_SIN_CIFRAS, limpiarMenu } = await import(modulo('api/_menu.js'));

// Víctor y Virginia (los dos con «como de todo» y 4 comidas) y una persona con poca energía.
const PERFILES = {
  victor: { sexo: 'h', peso: 78, altura: 180, edad: 41, dias: 4, objetivos: ['musculo', 'salud'], nivel: 2, falta: [] },
  virginia: { sexo: 'm', peso: 62, altura: 163, edad: 39, dias: 3, objetivos: ['perder', 'salud'], nivel: 2, falta: [] },
  pequeña: { sexo: 'm', peso: 52, altura: 155, edad: 60, dias: 2, objetivos: ['perder'], nivel: 1, falta: [] },
};
const SEMANAS = [['2026-W02', 1], ['2026-W14', 4], ['2026-W27', 2], ['2026-W40', 0], ['2026-W45', 3], ['2026-W51', 7]];
const receta = id => RC.receta(id);
const platosDia = d => Object.values(d).flatMap(cm => cm.platos.map(x => receta(x.r)).filter(Boolean));
const MODA_COMPL = new Set(COMPLEMENTOS.filter(k => RC.esModa(k)).map(k => k.id));

// Lo que garantiza C-NUT-REC-4 y 5 en un menú: devuelve el primer fallo o ''.
function fallo(menu, dieta, { modaVale = dieta === 'vegana' } = {}) {
  let mundo = 0;
  for (let d = 0; d < menu.dias.length; d++) {
    const recs = platosDia(menu.dias[d]);
    if (!modaVale) {
      const m = recs.find(r => RC.esModa(r));
      if (m) return `día ${d + 1}: ${m.id} es de moda`;
      const k = Object.values(menu.dias[d]).flatMap(cm => cm.extras).find(x => MODA_COMPL.has(x.c));
      if (k) return `día ${d + 1}: complemento ${k.c}`;
    }
    const hoy = recs.filter(RC.esMundo);
    if (hoy.length && !M.DIAS_MUNDO.includes(d)) return `día ${d + 1}: ${hoy[0].id} del mundo entre semana`;
    if (hoy.length > M.MAX_MUNDO_DIA) return `día ${d + 1}: ${hoy.length} del mundo`;
    mundo += hoy.length;
  }
  if (mundo > M.MAX_MUNDO_SEMANA) return `${mundo} del mundo en la semana`;
  return '';
}

// Los menús del barrido, montados una sola vez.
const MENUS = [];
for (const [nombre, d] of Object.entries(PERFILES)) {
  const objetivo = E.objetivosDiarios(d);
  for (const dieta of ['omnivora', 'vegetariana', 'vegana']) {
    for (const comidas of [3, 4, 5]) {
      for (const [semana, semilla] of SEMANAS) {
        const nutricion = { comidas, dieta };
        MENUS.push({ caso: `${nombre} ${dieta} ${comidas} ${semana}`, nombre, dieta, comidas, objetivo, nutricion, semana, semilla, menu: M.montarSemana({ objetivo, nutricion, semana, semilla }) });
      }
    }
  }
}

test('C-NUT-REC-4: el recetario es de casa: cada receta con su cercanía, nombres que suenan a España y las de moda contadas', () => {
  const cuenta = { casa: 0, mundo: 0, moda: 0 };
  for (const r of RECETAS) {
    const c = RC.CERCANIA[r.id];
    assert.ok(['casa', 'mundo', 'moda'].includes(c), r.id);
    cuenta[c]++;
    if (r.cocina) assert.ok(['italiana', ...RC.COCINAS_MUNDO].includes(r.cocina), `${r.id}: cocina ${r.cocina}`);
    // Ninguna receta de casa ni del mundo se llama como un producto de moda.
    if (c !== 'moda') assert.doesNotMatch(r.n, /skyr|k[eé]fir|hummus|quinoa|tofu|tempeh|seit[aá]n|edamame|ch[ií]a|tahini|cacahuete|bol de buda|wok/i, r.n);
    // Del mundo, nada crudo: sin sushi ni pescado crudo.
    if (c === 'mundo') assert.doesNotMatch(r.n + r.pasos.join(' '), /sushi|sashimi|crudo|tartar|poke|ceviche/i, r.id);
  }
  assert.ok(cuenta.casa >= 160, JSON.stringify(cuenta));
  assert.ok(cuenta.moda <= 20, `${cuenta.moda} de moda (solo para la vegana)`);
  assert.ok(cuenta.mundo >= 10, JSON.stringify(cuenta));
  // Los ingredientes de moda, marcados; los de casa, no.
  for (const id of ['hummus', 'quinoa', 'tofu', 'tempeh', 'seitan', 'edamame', 'skyr', 'kefir', 'bebida-soja', 'yogur-soja', 'semillas-chia', 'tahini', 'crema-cacahuete', 'tortitas-arroz']) assert.equal(ALIMENTOS[id].moda, true, id);
  for (const id of ['garbanzos-cocidos', 'lentejas', 'huevo', 'queso-burgos', 'yogur-natural', 'pan-integral', 'arroz', 'leche-de-coco' in ALIMENTOS ? 'leche-de-coco' : 'leche-semi']) assert.equal(ALIMENTOS[id].moda, false, id);
  // La bebida de soja de quien no toma leche no hace «de moda» un café con leche.
  assert.equal(RC.esModa(COMPLEMENTOS.find(k => k.id === 'cafe-con-leche')), false);
  // Lo de casa da para semanas en cada comida, con «como de todo» y en la vegetariana.
  for (const dieta of ['omnivora', 'vegetariana']) {
    const cand = M.candidatas(M.preferencias({ dieta }, E.objetivosDiarios(PERFILES.victor)));
    for (const [tipo, min] of Object.entries({ desayuno: 20, merienda: 12, comida: dieta === 'omnivora' ? 60 : 25, cena: dieta === 'omnivora' ? 60 : 25 })) {
      assert.ok(cand[tipo].length >= min, `${dieta} ${tipo}: ${cand[tipo].length}`);
      assert.ok(cand[tipo].every(x => !x.moda), `${dieta} ${tipo}: de moda en las candidatas`);
    }
  }
});

test('C-NUT-REC-4 y 5: por reglas, nada de moda sin la vegana y la cocina del mundo solo el fin de semana (barrido)', () => {
  let mundo = 0, conMundo = 0;
  for (const x of MENUS) {
    assert.equal(fallo(x.menu, x.dieta), '', x.caso);
    assert.equal(M.fueraDeCercania(x.menu, M.preferencias(x.nutricion, x.objetivo)), false, x.caso);
    const n = x.menu.dias.reduce((s, d) => s + platosDia(d).filter(RC.esMundo).length, 0);
    mundo += n; if (n) conMundo++;
  }
  // Y sale: no es que se haya quitado.
  assert.ok(conMundo > MENUS.length / 3, `${conMundo} de ${MENUS.length} semanas con algo del mundo`);
  assert.ok(mundo / MENUS.length <= M.MAX_MUNDO_SEMANA);
});

test('C-NUT-REC-4: en la vegana, las legumbres primero y el tofu o el seitán de recurso; sigue dentro de su objetivo', () => {
  for (const x of MENUS.filter(y => y.dieta === 'vegana')) {
    const principales = x.menu.dias.flatMap(d => ['comida', 'cena'].flatMap(c => d[c].platos.map(y => receta(y.r)).filter(r => r.pl !== 'primero')));
    const leg = principales.filter(r => RC.categoria(r) === 'legumbre').length;
    const moda = principales.filter(r => RC.esModa(r)).length, soja = principales.filter(r => RC.categoria(r) === 'soja').length;
    assert.ok(leg >= 7, `${x.caso}: ${leg} de legumbre`);
    assert.ok(leg >= moda && leg > soja, `${x.caso}: ${leg} de legumbre, ${soja} de soja y ${moda} de moda`);
    const p = M.preferencias(x.nutricion, x.objetivo);
    const fuera = x.menu.dias.filter(d => !M.dentro(M.resumenDia(d, p), x.objetivo)).length;
    assert.ok(fuera <= 2, `${x.caso}: ${fuera} días fuera`);
  }
});

test('C-NUT-REC-4: la vegetariana sin lácteos tiene la proteína de la vegana (el tofu en vez del queso)', () => {
  const p = M.preferencias({ dieta: 'vegetariana', alergias: ['lacteos'] }, E.objetivosDiarios(PERFILES.victor));
  assert.equal(RC.modaVale(p), true);
  assert.equal(RC.modaVale(M.preferencias({ dieta: 'vegetariana' }, {})), false);
  assert.equal(RC.modaVale(M.preferencias({ dieta: 'omnivora', alergias: ['lacteos'] }, {})), false, 'con todo, sin lácteos, tiene carne, pescado y huevo');
  const objetivo = E.objetivosDiarios(PERFILES.victor), nutricion = { comidas: 4, dieta: 'vegetariana', alergias: ['lacteos'] };
  const menu = M.montarSemana({ objetivo, nutricion, semana: '2026-W50', semilla: 2 });
  assert.equal(fallo(menu, 'vegetariana', { modaVale: true }), '');
  const q = M.preferencias(nutricion, objetivo);
  assert.ok(menu.dias.filter(d => M.dentro(M.resumenDia(d, q), objetivo)).length >= 6);
});

test('C-NUT-CAMBIO-1 y C-NUT-REC-5: «Cambiar plato» no ofrece nada del mundo entre semana ni nada de moda; el fin de semana, sí del mundo', () => {
  let finde = 0, probados = 0;
  for (const x of MENUS.filter(y => y.nombre !== 'pequeña' && y.dieta !== 'vegana' && y.comidas === 4)) {
    for (let d = 0; d < 7; d++) for (const c of ['comida', 'cena']) {
      const cm = x.menu.dias[d][c];
      for (let i = 0; i < cm.platos.length; i++) {
        const alt = M.alternativas(x.menu, d, c, i, { perfil: {}, medidas: [], nutricion: x.nutricion });
        probados++;
        for (const a of alt) {
          const r = receta(a.r);
          assert.ok(!RC.esModa(r), `${x.caso} día ${d + 1} ${c}: ${a.r} de moda`);
          if (RC.esMundo(r)) {
            assert.ok(M.DIAS_MUNDO.includes(d), `${x.caso} día ${d + 1} ${c}: ${a.r} del mundo entre semana`);
            finde++;
            // Cabe: cambiarlo no rompe los topes.
            const m = structuredClone(x.menu);
            m.dias[d][c].platos[i] = { r: a.r, f: a.f };
            assert.equal(fallo(m, x.dieta), '', `${x.caso}: ${a.r} el día ${d + 1}`);
          }
        }
      }
    }
  }
  assert.ok(probados > 300, String(probados));
  assert.ok(finde > 0, 'el fin de semana se puede cambiar a un plato del mundo');
});

// Una propuesta «de la IA» con la forma de su esquema, a partir de un menú.
const propuestaDe = menu => ({ resumen: 'Semana de casa.', dias: menu.dias.map((dd, i) => ({ dia: i + 1, nota: '', comidas: Object.entries(dd).map(([c, cm]) => ({ comida: c, platos: cm.platos.map(y => y.r) })) })) });
const ctxDe = (d, nutricion, semana = '2026-W50', semilla = 0) => ({ objetivo: E.objetivosDiarios(d), nutricion: { comidas: 4, dieta: 'omnivora', alergias: [], evitar: [], gustos: {}, ...nutricion }, semana, semilla, anteriores: [] });

test('C-NUT-IA-1 y C-NUT-REC-4: a la IA no le llega nada de moda sin la vegana, y lo del mundo va marcado', () => {
  for (const dieta of ['omnivora', 'vegetariana', 'vegana']) {
    const cand = P.candidatosIA(M.preferencias({ dieta }, E.objetivosDiarios(PERFILES.victor)));
    const moda = cand.filter(x => RC.esModa(receta(x.id)));
    if (dieta === 'vegana') assert.ok(moda.length > 0); else assert.deepEqual(moda.map(x => x.id), [], dieta);
    for (const x of cand) assert.equal(!!x.mundo, RC.esMundo(receta(x.id)), x.id);
  }
  // El prompt lo dice: cocina española de casa, algo italiano, nada exótico ni de moda, y el mundo solo sábado y domingo.
  for (const s of [SISTEMA_MENU, SISTEMA_MENU_SIN_CIFRAS]) {
    assert.match(s, /española de casa/);
    assert.match(s, /italian/);
    assert.match(s, /Nada de cocinas exóticas ni de ingredientes de moda/);
    assert.match(s, /SOLO el sábado \(6\) o el domingo \(7\), como mucho UNO al día y DOS en toda la semana/);
    assert.doesNotMatch(s, /quinoa|hummus|tofu y tempeh/i);
  }
});

test('C-NUT-IA-3 y C-NUT-REC-5: el validador quita lo del mundo entre semana o por encima de los topes, y nunca deja pasar lo de moda', () => {
  const mundoComida = RECETAS.filter(r => RC.esMundo(r) && r.c.includes('comida') && r.pl === 'unico').map(r => r.id);
  const mundoCena = RECETAS.filter(r => RC.esMundo(r) && r.c.includes('cena') && r.pl === 'unico').map(r => r.id);
  let n = 0;
  for (const [nombre, d] of Object.entries(PERFILES)) {
    for (const dieta of ['omnivora', 'vegetariana']) {
      for (const [semana, semilla] of SEMANAS.slice(0, 3)) {
        const ctx = ctxDe(d, { dieta }, semana);
        const p = M.preferencias(ctx.nutricion, ctx.objetivo);
        const valen = new Set(M.candidatas(p).comida.map(x => x.rec.id).concat(M.candidatas(p).cena.map(x => x.rec.id)));
        const base = propuestaDe(M.montarSemana({ ...ctx, semilla: semilla + 11 }));
        // Lunes, miércoles y viernes con un plato del mundo; el sábado, dos; el domingo, otro (cinco de más).
        const prop = structuredClone(base);
        const pon = (dia, comida, lista) => { const id = lista.find(x => valen.has(x) && !prop.dias.some(dd => dd.comidas.some(cm => cm.platos.includes(x)))); if (id) prop.dias[dia].comidas.find(cm => cm.comida === comida).platos = [id]; };
        pon(0, 'comida', mundoComida); pon(2, 'cena', mundoCena); pon(4, 'comida', mundoComida);
        pon(5, 'comida', mundoComida); pon(5, 'cena', mundoCena); pon(6, 'cena', mundoCena);
        // Y algo de moda (que no es candidato): un desayuno de tofu y una cena de seitán.
        prop.dias[1].comidas.find(cm => cm.comida === 'desayuno').platos = ['tostada-tofu-revuelto'];
        prop.dias[3].comidas.find(cm => cm.comida === 'cena').platos = ['seitan-pimientos'];
        const r = P.menuConPropuesta(ctx, prop);
        assert.equal(fallo(r.menu, dieta), '', `${nombre} ${dieta} ${semana} (${r.fuente})`);
        // La propuesta buena (sin tocar) se acepta tal cual.
        const ok = P.menuConPropuesta(ctx, base);
        assert.equal(ok.fuente, 'ia', `${nombre} ${dieta} ${semana}: ${ok.motivo}`);
        assert.equal(fallo(ok.menu, dieta), '');
        n++;
      }
    }
  }
  assert.equal(n, 18);
});

test('C-NUT-IA-3 (servidor): limpiarMenu quita lo del mundo de lunes a viernes antes de mandarlo al móvil', () => {
  const menu = { comidas: ['comida', 'cena'], sinCifras: false, candidatos: [{ id: 'lentejas-verduras' }, { id: 'arroz-tres-delicias', mundo: true }, { id: 'tortilla-patata' }] };
  const v = { resumen: 'x', dias: [1, 5, 6, 7].map(dia => ({ dia, nota: '', comidas: [{ comida: 'comida', platos: ['arroz-tres-delicias'] }, { comida: 'cena', platos: ['tortilla-patata'] }] })) };
  const quitados = limpiarMenu(v, menu);
  assert.equal(quitados, 2);
  assert.deepEqual(v.dias.map(d => d.comidas[0].platos), [[], [], ['arroz-tres-delicias'], ['arroz-tres-delicias']]);
});

test('C-NUT-JUNTOS-3 y C-NUT-REC-4/5: el menú para los dos (Víctor y Virginia) es de casa, con el mundo solo el fin de semana', () => {
  const nut = { comidas: 4, dieta: 'omnivora', alergias: [], evitar: [], gustos: {} };
  const ctx = d => ({ objetivo: E.objetivosDiarios(d), nutricion: nut, semana: '2026-W50', semilla: 0, anteriores: [] });
  const pv = M.prefsDeCtx(ctx(PERFILES.victor)), pg = M.prefsDeCtx(ctx(PERFILES.virginia));
  const av = C.adaptacionesDe(pv), ag = C.adaptacionesDe(pg);
  for (const ids of [C.idsPublicables(pv, ag), C.idsPublicables(pg, av)]) assert.deepEqual(ids.filter(id => RC.esModa(receta(id))), [], 'nada de moda en lo publicado');
  let ok = 0;
  for (const [semana] of SEMANAS) {
    const a = C.publicacion({ semana, ids: C.idsPublicables(pv, ag), ad: av }), b = C.publicacion({ semana, ids: C.idsPublicables(pg, av), ad: ag });
    for (const semilla of [11, 222, 3333]) {
      const r = C.resolverComun(a, b, semana, semilla);
      if (r.estado !== 'ok') continue;
      ok++;
      const recs = r.comun.platos.map(d => [...d.comida, ...d.cena].map(receta));
      let total = 0;
      recs.forEach((xs, d) => {
        assert.ok(!xs.some(x => RC.esModa(x)), `${semana} día ${d + 1}: de moda`);
        const hoy = xs.filter(RC.esMundo).length;
        assert.ok(hoy === 0 || M.DIAS_MUNDO.includes(d), `${semana} día ${d + 1}: del mundo entre semana`);
        assert.ok(hoy <= M.MAX_MUNDO_DIA);
        total += hoy;
      });
      assert.ok(total <= M.MAX_MUNDO_SEMANA, `${semana}: ${total} del mundo`);
    }
  }
  assert.ok(ok >= 15, `${ok} semanas comunes`);
  // Y cumpleComun lo rechaza entre semana (dice por qué): el mismo menú con el sábado y el lunes cambiados de sitio.
  let probado = false;
  for (const [semana] of SEMANAS) {
    const r = C.resolverComun(C.publicacion({ semana, ids: C.idsPublicables(pv, ag), ad: av }), C.publicacion({ semana, ids: C.idsPublicables(pg, av), ad: ag }), semana, 11);
    if (r.estado !== 'ok') continue;
    const d = [5, 6].find(k => [...r.comun.platos[k].comida, ...r.comun.platos[k].cena].some(id => RC.esMundo(receta(id))));
    if (d === undefined) continue;
    assert.equal(C.motivoNoComun(r.comun.platos, r.comunes, r.s), '');
    const platos = structuredClone(r.comun.platos);
    [platos[0], platos[d]] = [platos[d], platos[0]];
    assert.equal(C.motivoNoComun(platos, r.comunes, r.s), 'mundo', semana);
    probado = true;
    break;
  }
  assert.ok(probado, 'alguna semana común lleva algo del mundo el fin de semana');
});

test('C-NUT-REC-4: un menú guardado de antes (con recetas quitadas, de moda o del mundo entre semana) se rehace sin romper nada', () => {
  const objetivo = E.objetivosDiarios(PERFILES.victor), nutricion = { comidas: 4, dieta: 'omnivora' };
  const p = M.preferencias(nutricion, objetivo);
  const menu = M.montarSemana({ objetivo, nutricion, semana: '2026-W50', semilla: 5 });
  assert.equal(M.fueraDeCercania(menu, p), false);
  // Recetas que ya no están en el recetario (quitadas el 19-12-2026): el motor las salta y la pantalla lo rehace.
  const viejo = structuredClone(menu);
  viejo.dias[0].comida.platos = [{ r: 'quinoa-tempeh', f: 1 }];
  viejo.dias[1].desayuno.platos = [{ r: 'tostada-hummus-tomate', f: 1 }];
  assert.equal(receta('quinoa-tempeh'), null);
  assert.doesNotThrow(() => M.resumenSemana(viejo, p));
  assert.doesNotThrow(() => M.listaCompra(viejo, { perfil: {}, medidas: [], nutricion }));
  assert.ok(!RC.plato(viejo.dias[0].comida.platos[0], p), 'estadoMenu lo ve y rehace la semana');
  // De moda con «como de todo», o del mundo un lunes: fuera de la cercanía (la pantalla lo rehace).
  const moda = structuredClone(menu); moda.dias[2].cena.platos = [{ r: 'tofu-pisto', f: 1 }];
  assert.equal(M.fueraDeCercania(moda, p), true);
  assert.equal(M.fueraDeCercania(moda, M.preferencias({ ...nutricion, dieta: 'vegana' }, objetivo)), false);
  const lunes = structuredClone(menu); lunes.dias[0].comida.platos = [{ r: 'arroz-tres-delicias', f: 1 }];
  assert.equal(M.fueraDeCercania(lunes, p), true);
  const sabado = structuredClone(menu);
  for (const d of sabado.dias) for (const cm of Object.values(d)) cm.platos = cm.platos.filter(x => !RC.esMundo(receta(x.r)));
  sabado.dias[5].comida.platos = [{ r: 'arroz-tres-delicias', f: 1 }];
  assert.equal(M.fueraDeCercania(sabado, p), false);
  sabado.dias[5].cena.platos = [{ r: 'salmon-teriyaki', f: 1 }];
  assert.equal(M.fueraDeCercania(sabado, p), true, 'dos del mundo el mismo día');
  assert.equal(M.fueraDeCercania(null, p), false);
});

test('C-NUT-FREC-2: la vegana sola nunca repite clase en la comida y la cena del mismo día (7 de legumbre, una al día)', () => {
  assert.equal(M.VEGANA_LEGUMBRE, 7);
  const objetivo = E.objetivosDiarios({ sexo: 'm', peso: 60, altura: 165, edad: 35, dias: 3, objetivos: ['salud'], nivel: 1, falta: [] });
  for (const nutricion of [{ comidas: 4, dieta: 'vegana' }, { comidas: 4, dieta: 'vegetariana', alergias: ['lacteos'] }]) {
    const p = M.preferencias(nutricion, objetivo);
    const cand = M.candidatas(p), info = new Map(['comida', 'cena'].flatMap(c => cand[c].map(x => [x.rec.id, x])));
    const cat = pl => { const xs = pl.map(y => info.get(y.r)).filter(Boolean); const s = xs.find(x => x.rec.pl !== 'primero') || xs[0]; return s && s.cat; };
    for (const [semana, semilla] of SEMANAS) for (const s of [semilla, semilla + 1, semilla + 2]) {
      const menu = M.montarSemana({ objetivo, nutricion, semana, semilla: s });
      menu.dias.forEach((d, i) => { const a = cat(d.comida.platos), b = cat(d.cena.platos); assert.ok(!(a && b && M.clase(a) === M.clase(b)), `${nutricion.dieta} ${semana} ${s} día ${i + 1}: ${a} y ${b}`); });
    }
  }
});

test('C-NUT-JUNTOS-3: con alguien vegano en la pareja también sale el menú para los dos', () => {
  const PERS = {
    vegana: { d: { sexo: 'h', peso: 70, altura: 175, edad: 36, dias: 3, objetivos: ['salud'], nivel: 1 }, n: { dieta: 'vegana' } },
    vegetSinLact: { d: { sexo: 'm', peso: 61, altura: 167, edad: 36, dias: 3, objetivos: ['salud'], nivel: 1 }, n: { dieta: 'vegetariana', alergias: ['lacteos'] } },
    omnivora: { d: { sexo: 'h', peso: 82, altura: 181, edad: 40, dias: 4, objetivos: ['musculo'], nivel: 2 }, n: {} },
  };
  const ctx = x => ({ objetivo: E.objetivosDiarios({ falta: [], ...x.d }), nutricion: { comidas: 4, dieta: 'omnivora', alergias: [], evitar: [], gustos: {}, ...x.n }, semana: '2026-W50', semilla: 0, anteriores: [] });
  for (const [a, b] of [['vegana', 'vegana'], ['vegana', 'vegetSinLact'], ['vegana', 'omnivora']]) {
    const pa = M.prefsDeCtx(ctx(PERS[a])), pb = M.prefsDeCtx(ctx(PERS[b]));
    const aa = C.adaptacionesDe(pa), ab = C.adaptacionesDe(pb);
    const A = C.publicacion({ semana: '2026-W50', ids: C.idsPublicables(pa, ab), ad: aa }), B = C.publicacion({ semana: '2026-W50', ids: C.idsPublicables(pb, aa), ad: ab });
    for (let k = 0; k < 6; k++) {
      const r = C.resolverComun(A, B, '2026-W50', 1000 + k * 7);
      assert.equal(r.estado, 'ok', `${a}+${b} ${k}`);
      const ids = r.comun.platos.flatMap(d => [...d.comida, ...d.cena]);
      assert.equal(new Set(ids).size, ids.length, 'sin repetir plato');
      for (const [x, p] of [[a, pa], [b, pb]]) {
        const m = C.menuDeComun({ ...ctx(PERS[x]), comunes: r.comunes }, r.comun, null, { s: r.s });
        assert.ok(m.ok, `${a}+${b} ${k}: ${x} ${m.motivo}`);
        assert.equal(M.fueraDeCercania(m.menu, p), false);
      }
    }
  }
});

test('C-NUT-REC-4: un complemento de moda guardado con «como de todo» también rehace el menú', () => {
  const objetivo = E.objetivosDiarios(PERFILES.victor), nutricion = { comidas: 4, dieta: 'omnivora' };
  const p = M.preferencias(nutricion, objetivo);
  const menu = M.montarSemana({ objetivo, nutricion, semana: '2026-W50', semilla: 5 });
  assert.equal(M.fueraDeCercania(menu, p), false);
  menu.dias[1].merienda.extras.push({ c: 'skyr', k: 1 });
  assert.equal(M.fueraDeCercania(menu, p), true);
  assert.equal(M.fueraDeCercania(menu, M.preferencias({ ...nutricion, dieta: 'vegana' }, objetivo)), false);
});
