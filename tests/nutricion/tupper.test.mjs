// Nutrición · cenas en tupper (docs/nutricion.md, C-NUT-TUPPER-* y C-NUT-JUNTOS-12), en node y sin red: el ajuste y
// su alternancia (también al cambiar de año), las recetas revisadas, el motor (barrido de perfiles, dietas y alergias),
// «Cambiar plato», la IA simulada (servidor y validador), el menú para los dos y el rendimiento.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fijarFecha, modulo } from '../ayuda/comun.mjs';

fijarFecha('2026-12-09T10:00'); // miércoles de la semana 2026-W50
const T = await import(modulo('js/areas/nutricion/tupper.js'));
const M = await import(modulo('js/areas/nutricion/motor.js'));
const E = await import(modulo('js/areas/nutricion/energia.js'));
const P = await import(modulo('js/areas/nutricion/propuesta.js'));
const R = await import(modulo('js/areas/nutricion/recetario.js'));
const C = await import(modulo('js/areas/nutricion/comun.js'));
const F = await import(modulo('js/areas/nutricion/forma.js'));
const { RECETAS, COMPLEMENTOS, TUPPER_REVISADAS } = await import(modulo('js/datos/recetas.js'));
const { limpiarMenu, sanearMenu } = await import(modulo('api/_menu.js'));
const IA = await import(modulo('js/areas/nutricion/ia.js'));

const SEMANA = '2026-W50';
const LV = 0b0011111; // de lunes a viernes
const datos = (x = {}) => ({ sexo: 'h', peso: 82, altura: 180, edad: 40, dias: 4, objetivos: ['musculo'], nivel: 2, falta: [], ...x });
const ctxDe = ({ d = {}, n = {}, semana = SEMANA, semilla = 0, tupper = 0 } = {}) => ({
  objetivo: E.objetivosDiarios(datos(d)),
  nutricion: { comidas: 4, dieta: 'omnivora', alergias: [], evitar: [], gustos: {}, ...n },
  semana, semilla, anteriores: [], ...(tupper ? { tupper } : {}),
});
// ¿Alguna noche de tupper del menú (las suyas, `menu.tupper`) con una cena que no se lleva bien?
const fueraDeTupper = menu => [0, 1, 2, 3, 4, 5, 6].some(d => T.enTupper(menu.tupper || 0, d) && M.cenaNoApta(menu, d));
const aptaCena = cm => cm.platos.every(x => R.receta(x.r).tupper === true) && cm.extras.every(x => R.complemento(x.c).tupper !== false);

// ── El ajuste (C-NUT-TUPPER-1) ──

test('C-NUT-TUPPER-1: por defecto desactivado, de lunes a viernes y en semanas alternas; normalizado sin sorpresas', () => {
  assert.deepEqual(T.tupperVacio(), { activo: false, dias: [0, 1, 2, 3, 4], frecuencia: 'alterna' });
  assert.deepEqual(F.normalizarNutricion({ v: F.VERSION_NUTRICION }).tupper, T.tupperVacio(), 'los datos de antes, sin el campo');
  assert.deepEqual(T.normalizarTupper(null), T.tupperVacio());
  assert.deepEqual(T.normalizarTupper([1]), T.tupperVacio());
  assert.deepEqual(T.normalizarTupper({ activo: 'sí', dias: [9, -1, 2.5, 'x', 4, 4, 1], frecuencia: 'cada día', ancla: '2026-W99', toca: false }),
    { activo: false, dias: [1, 4], frecuencia: 'alterna' });
  assert.deepEqual(T.normalizarTupper({ activo: true, dias: [], frecuencia: 'semanal' }), { activo: true, dias: [], frecuencia: 'semanal' });
  assert.deepEqual(T.normalizarTupper({ activo: true, ancla: '2026-W50' }), { activo: true, dias: [0, 1, 2, 3, 4], frecuencia: 'alterna', ancla: '2026-W50', toca: true });
  assert.equal(T.normalizarTupper({ activo: true, ancla: '2026-W50', toca: false }).toca, false);
  // Viaja en las copias: lo que se normaliza dos veces no cambia.
  const n = F.normalizarNutricion({ v: F.VERSION_NUTRICION, tupper: { activo: true, dias: [0, 2], frecuencia: 'alterna', ancla: '2026-W50', toca: false } });
  assert.deepEqual(F.normalizarNutricion(JSON.parse(JSON.stringify(n))).tupper, n.tupper);
  assert.equal(T.mascaraTupper({ tupper: T.tupperVacio() }, SEMANA), 0, 'desactivado: ninguna noche');
});

test('C-NUT-TUPPER-1: semanas alternas desde el ancla, también al cambiar de año (2026 tiene 53 semanas)', () => {
  assert.equal(T.semanasEntre('2026-W52', '2026-W53'), 1);
  assert.equal(T.semanasEntre('2026-W53', '2027-W01'), 1);
  assert.equal(T.semanasEntre('2025-W52', '2026-W01'), 1, '2025 tiene 52');
  assert.equal(T.semanasEntre('2027-W01', '2026-W51'), -3);
  assert.equal(T.semanasEntre('2027-W01', '2026-W52'), -2);
  const t = { activo: true, dias: [0, 1, 2, 3, 4], frecuencia: 'alterna', ancla: '2026-W51', toca: true };
  const serie = ['2026-W49', '2026-W50', '2026-W51', '2026-W52', '2026-W53', '2027-W01', '2027-W02', '2027-W03'].map(s => T.tocaTupper(t, s));
  assert.deepEqual(serie, [true, false, true, false, true, false, true, false]);
  // Con la paridad del número de semana, 2026-W53 y 2027-W01 (ambas impares) tocarían las dos: no es así.
  assert.notEqual(T.tocaTupper(t, '2026-W53'), T.tocaTupper(t, '2027-W01'));
  // «Esta semana no toca»: al revés.
  const no = { ...t, toca: false };
  assert.deepEqual(['2026-W51', '2026-W52', '2026-W53', '2027-W01'].map(s => T.tocaTupper(no, s)), [false, true, false, true]);
  // Sin ancla (aún no ha dicho nada), toca; todas las semanas, siempre.
  assert.equal(T.tocaTupper({ ...t, ancla: undefined }, '2027-W02'), true);
  assert.equal(T.tocaTupper({ ...t, frecuencia: 'semanal' }, '2026-W52'), true);
  assert.equal(T.tocaTupper({ ...t, activo: false }, '2026-W51'), false);
  // La máscara: un bit por noche (0 = lunes).
  assert.equal(T.mascaraTupper({ tupper: t }, '2026-W51'), LV);
  assert.equal(T.mascaraTupper({ tupper: t }, '2026-W52'), 0);
  assert.equal(T.mascaraTupper({ tupper: { ...t, dias: [0, 3, 6] } }, '2026-W51'), 0b1001001);
  assert.deepEqual(T.diasDeMascara(0b1001001), [0, 3, 6]);
});

// ── Las recetas (C-NUT-TUPPER-2) ──

test('C-NUT-TUPPER-2: todas las recetas de cena revisadas (sí o no) y los complementos que no se llevan, marcados', () => {
  const cenas = RECETAS.filter(r => r.c.includes('cena'));
  const si = new Set(TUPPER_REVISADAS.si), no = new Set(TUPPER_REVISADAS.no);
  for (const r of cenas) {
    assert.equal(typeof r.tupper, 'boolean', r.id);
    assert.ok(si.has(r.id) !== no.has(r.id), `${r.id}: revisada una sola vez`);
    assert.equal(r.tupper, si.has(r.id), r.id);
  }
  const ids = new Set(cenas.map(r => r.id));
  assert.deepEqual([...si, ...no].filter(id => !ids.has(id)), [], 'nada revisado que no sea una cena');
  assert.ok(si.size >= cenas.length / 2, `${si.size} de ${cenas.length} se llevan bien`);
  // Lo que se calienta al microondas sin estropearse, sí; el pescado a la plancha o la ensalada de hoja, no.
  for (const id of ['lentejas-verduras', 'pollo-tomate', 'crema-calabacin', 'tortilla-patata', 'pisto']) if (R.receta(id) && R.receta(id).c.includes('cena')) assert.equal(R.receta(id).tupper, true, id);
  for (const id of ['merluza-plancha', 'huevos-rotos', 'sepia-plancha']) if (R.receta(id) && R.receta(id).c.includes('cena')) assert.equal(R.receta(id).tupper, false, id);
  assert.ok(COMPLEMENTOS.every(k => typeof k.tupper === 'boolean'));
  assert.equal(R.complemento('tortilla-claras').tupper, false);
  for (const id of ['pan', 'fruta-postre']) if (R.complemento(id)) assert.equal(R.complemento(id).tupper, true, id);
});

// ── El motor (C-NUT-TUPPER-3) ──

test('C-NUT-TUPPER-3: barrido de perfiles, dietas y alergias: ninguna cena de tupper que no se lleve, y los días no peor', () => {
  const fallos = [];
  let casos = 0, sinApta = 0, fueraSin = 0, fueraCon = 0;
  const ALERGIAS = [[], ['pescado', 'crustaceos', 'moluscos'], ['huevo'], ['gluten'], ['lacteos'], ['soja'], ['frutos-secos']];
  let i = 0;
  for (const sexo of ['h', 'm']) for (const objetivos of [['perder'], ['musculo'], ['salud'], ['resistencia']]) {
    for (const dieta of ['omnivora', 'vegetariana', 'vegana']) for (const alergias of ALERGIAS) {
      i++;
      if (i % 2) continue; // la mitad del producto (cubre todas las combinaciones de dieta y alergia con los dos sexos)
      const d = { sexo, peso: sexo === 'h' ? 84 : 60, altura: sexo === 'h' ? 178 : 164, edad: 25 + (i % 40), objetivos, dias: [2, 4, 6][i % 3], nivel: 1 + (i % 3) };
      const n = { dieta, alergias, comidas: [3, 4, 5][i % 3] };
      const tupper = [LV, 0b0010101, 0b1111111][i % 3];
      const semana = `2026-W${String(1 + (i % 52)).padStart(2, '0')}`;
      const base = ctxDe({ d, n, semilla: i, semana });
      const sin = M.montarSemana(base), con = M.montarSemana({ ...base, tupper });
      casos++;
      const p = M.preferencias(base.nutricion, base.objetivo);
      const util = M.mascaraUtil({ tupper }, M.candidatas(p));
      if (!util) { sinApta++; assert.ok(!con.tupper || !fueraDeTupper(con) || con.avisos.some(a => a.tipo === 'variedad')); continue; }
      assert.equal(con.tupper, tupper);
      for (let dd = 0; dd < 7; dd++) {
        if (!T.enTupper(tupper, dd)) continue;
        if (!aptaCena(con.dias[dd].cena)) fallos.push(`${sexo} ${objetivos} ${dieta} ${alergias} día ${dd}: ${con.dias[dd].cena.platos.map(x => x.r)} ${con.dias[dd].cena.extras.map(x => x.c)}`);
      }
      assert.equal(fueraDeTupper(con), false);
      fueraSin += M.resumenSemana(sin, p).dias.filter(x => !M.dentro(x, base.objetivo)).length;
      fueraCon += M.resumenSemana(con, p).dias.filter(x => !M.dentro(x, base.objetivo)).length;
    }
  }
  assert.ok(casos >= 80, `${casos} casos`);
  assert.deepEqual(fallos, []);
  assert.ok(sinApta <= casos * 0.05, `${sinApta} sin ninguna cena apta`);
  // Los días fuera de C-NUT-MENU-5 con tupper, no más que sin él (con un margen de un día por cada 200).
  assert.ok(fueraCon <= fueraSin + Math.ceil(casos * 7 / 200), `fuera de la banda: ${fueraCon} con tupper, ${fueraSin} sin`);
});

test('C-NUT-TUPPER-3: el resto de reglas se cumple igual (frecuencias, sin repetir) y las raciones respetan el tupper', () => {
  const ctx = ctxDe({ tupper: LV });
  const menu = M.montarSemana(ctx);
  const p = M.preferencias(ctx.nutricion, ctx.objetivo);
  const f = M.resumenSemana(menu, p).frecuencias;
  assert.ok(f.legumbre >= M.FRECUENCIA.legumbre[0] && f.pescado >= M.FRECUENCIA.pescado[0], JSON.stringify(f));
  const ids = M.recetasDe(menu);
  const todos = menu.dias.flatMap(d => Object.values(d).flatMap(cm => cm.platos.map(x => x.r)));
  assert.equal(ids.length, todos.length, 'sin repetir platos');
  // Otro reparto con los mismos platos (racionarSemana) también deja las cenas aptas.
  const platos = menu.dias.map(d => Object.fromEntries(Object.entries(d).map(([c, cm]) => [c, cm.platos.map(x => x.r)])));
  const otro = M.racionarSemana({ ...ctx, objetivo: E.objetivosDiarios(datos({ sexo: 'm', peso: 58, altura: 163 })) }, platos);
  assert.equal(otro.tupper, LV);
  for (let d = 0; d < 5; d++) assert.ok(aptaCena(otro.dias[d].cena), `día ${d}`);
  // Sin tupper, el menú no guarda el campo (y es el de siempre).
  const sin = M.montarSemana(ctxDe());
  assert.equal(sin.tupper, undefined);
  assert.deepEqual({ ...M.montarSemana({ ...ctxDe(), tupper: 0 }), creado: null }, { ...sin, creado: null });
});

test('C-NUT-TUPPER-3: «Cambiar plato» en la cena de una noche de tupper solo ofrece platos que se llevan bien', () => {
  const S = { perfil: {}, medidas: [], nutricion: { comidas: 4 } };
  for (const semilla of [0, 1, 2, 3]) {
    const menu = M.montarSemana({ ...ctxDe({ semilla }), tupper: LV });
    for (let d = 0; d < 7; d++) {
      for (let j = 0; j < menu.dias[d].cena.platos.length; j++) {
        const alt = M.alternativas(menu, d, 'cena', j, S);
        if (d < 5) {
          assert.ok(alt.length >= 1, `día ${d}: alguna opción`);
          for (const x of alt) assert.equal(R.receta(x.r).tupper, true, `día ${d}: ${x.r}`);
          const c = M.cambiarPlato(menu, d, 'cena', j, S);
          if (c) assert.equal(R.receta(c.plato.r).tupper, true);
        }
      }
    }
    // El fin de semana (fuera de la máscara) y la comida, sin la restricción: aparece alguna que no se lleva.
    const noLlevan = [5, 6].flatMap(d => menu.dias[d].cena.platos.flatMap((_, j) => M.alternativas(menu, d, 'cena', j, S))).filter(x => R.receta(x.r).tupper === false);
    if (semilla === 0) assert.ok(noLlevan.length > 0, 'fuera de las noches de tupper, cualquier cena');
  }
});

test('C-NUT-TUPPER-3: una cena que no se lleva en una noche de tupper se nota (sin la marca)', () => {
  const menu = M.montarSemana(ctxDe({ tupper: LV }));
  assert.equal(fueraDeTupper(menu), false);
  const malo = JSON.parse(JSON.stringify(menu));
  const noApta = RECETAS.find(r => r.c.includes('cena') && r.tupper === false && r.pl === 'unico');
  malo.dias[0].cena.platos = [{ r: noApta.id, f: 1 }];
  assert.equal(M.cenaNoApta(malo, 0), true);
  assert.equal(fueraDeTupper(malo), true);
  malo.tupper = 0b0000010; // si el lunes no es noche de tupper (solo el martes), da igual
  assert.equal(fueraDeTupper(malo), false);
});

test('C-NUT-TUPPER-3: esa noche, mejor repetir una cena apta que una no apta; si los topes lo impiden, la de siempre con aviso', () => {
  // Todas las cenas aptas con «no me gusta» salvo un primero y un segundo de pollo: antes se caía el motor.
  const deja = ['pollo-tomate', 'acelgas-patata'];
  const gustos = Object.fromEntries(RECETAS.filter(r => r.tupper && r.c.includes('cena') && !deja.includes(r.id)).map(r => [r.id, 'nogusta']));
  for (const semilla of [0, 1, 2, 3, 4]) {
    const ctx = ctxDe({ n: { gustos }, semilla, tupper: LV });
    const menu = M.montarSemana(ctx);
    assert.equal(menu.tupper, LV);
    const aptas = [0, 1, 2, 3, 4].filter(d => !M.cenaNoApta(menu, d));
    // La apta se repite (el pollo, hasta su tope de carne de la semana: C-NUT-FREC-1).
    assert.ok(aptas.length >= 2, `${aptas.length} noches con la apta`);
    for (const d of aptas) assert.deepEqual(menu.dias[d].cena.platos.map(x => x.r), deja.slice().reverse());
    const f = M.resumenSemana(menu, M.preferencias(ctx.nutricion, ctx.objetivo)).frecuencias;
    assert.ok(f.carne <= M.FRECUENCIA.carne[1], `carne ${f.carne}`);
    const noAptas = 5 - aptas.length;
    if (noAptas) assert.ok(menu.avisos.some(a => a.tipo === 'variedad' && (noAptas === 1 ? /la de una de tus noches fuera/ : new RegExp(`las de ${noAptas} de tus noches fuera`)).test(a.texto)));
  }
  // Y en un barrido con muchas restricciones, nunca se cae por el tupper.
  let x = 7; const azar = () => (x = (x * 1103515245 + 12345) % 2147483648) / 2147483648;
  const aptas = RECETAS.filter(r => r.tupper && r.c.includes('cena')).map(r => r.id);
  for (let i = 0; i < 120; i++) {
    const n = { comidas: [3, 4, 5][i % 3], dieta: ['omnivora', 'vegetariana', 'vegana'][i % 3], gustos: Object.fromEntries(aptas.filter(() => azar() < 0.7).map(id => [id, 'rechazo'])) };
    let sin = true;
    try { M.montarSemana(ctxDe({ n, semilla: i })); } catch { sin = false; }
    if (sin) assert.doesNotThrow(() => M.montarSemana(ctxDe({ n, semilla: i, tupper: [LV, 127][i % 2] })), JSON.stringify(n));
  }
});

// ── La IA (C-NUT-TUPPER-4) ──

const propuestaDe = menu => ({
  resumen: 'Semana de cuchara.',
  dias: menu.dias.map((dd, i) => ({ dia: i + 1, nota: '', comidas: Object.entries(dd).map(([c, cm]) => ({ comida: c, platos: cm.platos.map(x => x.r) })) })),
});

test('C-NUT-TUPPER-4: el contexto marca las noches y los candidatos; el servidor y el validador quitan la cena que no se lleva', () => {
  const ctx = ctxDe({ tupper: LV });
  const cuerpo = P.cuerpoMenu(ctx);
  assert.deepEqual(cuerpo.menu.tupper, [1, 2, 3, 4, 5]);
  const marcados = cuerpo.menu.candidatos.filter(x => x.tupper);
  assert.ok(marcados.length >= 20 && marcados.every(x => R.receta(x.id).tupper === true));
  assert.ok(cuerpo.menu.candidatos.filter(x => !x.tupper).every(x => x.tupper === undefined), 'solo se marca lo que se lleva');
  assert.equal(P.cuerpoMenu(ctxDe()).menu.tupper, undefined, 'sin tupper, nada');
  // Una «IA» que pone en la cena del lunes un plato que no se lleva (de los candidatos de esa persona).
  const ok = M.montarSemana({ ...ctx, semilla: 9 });
  const prop = propuestaDe(ok);
  const cand = M.candidatas(M.prefsDeCtx(ctx)).cena;
  const noApta = cand.find(x => !x.tupper && x.rec.pl === 'unico' && !M.recetasDe(ok).includes(x.rec.id));
  assert.ok(noApta);
  prop.dias[0].comidas.find(x => x.comida === 'cena').platos = [noApta.rec.id];
  const r = P.menuConPropuesta(ctx, prop);
  assert.ok(!r.menu.dias[0].cena.platos.some(x => x.r === noApta.rec.id), 'el validador no se fía del prompt');
  for (let d = 0; d < 5; d++) assert.ok(aptaCena(r.menu.dias[d].cena), `día ${d}`);
  // El servidor, antes: lo sanea y lo quita.
  const s = sanearMenu({ menu: cuerpo.menu });
  assert.deepEqual(s.menu.tupper, [1, 2, 3, 4, 5]);
  const v = JSON.parse(JSON.stringify(prop));
  const quitados = limpiarMenu(v, s.menu);
  assert.ok(quitados >= 1);
  assert.deepEqual(v.dias[0].comidas.find(x => x.comida === 'cena').platos, []);
  // Ese mismo plato el sábado (no es noche de tupper) se queda.
  const v2 = JSON.parse(JSON.stringify(prop));
  v2.dias[5].comidas.find(x => x.comida === 'cena').platos = [noApta.rec.id];
  v2.dias[0].comidas.find(x => x.comida === 'cena').platos = ok.dias[0].cena.platos.map(x => x.r);
  limpiarMenu(v2, s.menu);
  assert.deepEqual(v2.dias[5].comidas.find(x => x.comida === 'cena').platos, [noApta.rec.id]);
  // El puente (ia.js): sus noches de esta semana y, solo con el menú para los dos, las de la pareja; en la huella.
  const Sx = { perfil: { datos: { sexo: 'h', altura: 180, nacimiento: '1986' }, objetivos: ['musculo'] }, medidas: [{ fecha: '2026-12-01', peso: 82 }],
    nutricion: { ...F.nutricionVacia(), activo: true, tupper: { activo: true, dias: [0, 2], frecuencia: 'semanal' } } };
  const c1 = IA.contextoMenu(Sx, { semana: SEMANA });
  assert.ok(c1);
  {
    assert.equal(c1.tupper, 0b0000101);
    assert.equal(IA.contextoMenu(Sx, { semana: SEMANA, tupperComun: 0b0010000 }).tupper, 0b0000101, 'sin menú común, la de la pareja no cuenta');
    assert.equal(IA.contextoMenu(Sx, { semana: SEMANA, comunes: ['pisto'], tupperComun: 0b0010000 }).tupper, 0b0010101);
    assert.equal(IA.contextoMenu(Sx, { semana: SEMANA, comunes: ['pisto'], tupperComun: 0b0010000 }).tupperPropio, 0b0000101, 'y aparte, las suyas');
    const sinT = JSON.parse(JSON.stringify(Sx)); sinT.nutricion.tupper.activo = false;
    assert.notEqual(IA.huellaMenu(Sx, SEMANA), IA.huellaMenu(sinT, SEMANA), 'cambiar el tupper mientras piensa la IA se nota');
  }
  // Noches fuera de rango o repetidas: se limpian.
  assert.deepEqual(sanearMenu({ menu: { ...cuerpo.menu, tupper: [0, 1, 1, 8, 'x', 3] } }).menu.tupper, [1, 3]);
});

// ── El menú para los dos (C-NUT-JUNTOS-12) ──

const PAREJA = {
  el: { d: { sexo: 'h', peso: 82, altura: 181, edad: 40, dias: 4, objetivos: ['musculo'], nivel: 2 }, n: {} },
  ella: { d: { sexo: 'm', peso: 58, altura: 163, edad: 38, dias: 3, objetivos: ['perder'], nivel: 1 }, n: {} },
};
function par(t1, t2, extra1 = {}, extra2 = {}) {
  const p1 = M.prefsDeCtx(ctxDe(PAREJA.el)), p2 = M.prefsDeCtx(ctxDe(PAREJA.ella));
  const a1 = C.adaptacionesDe(p1), a2 = C.adaptacionesDe(p2);
  return [
    C.publicacion({ semana: SEMANA, ids: C.idsPublicables(p1, a2), ad: a1, gu: C.variantesDe(p1), t: t1, ...extra1 }),
    C.publicacion({ semana: SEMANA, ids: C.idsPublicables(p2, a1), ad: a2, gu: C.variantesDe(p2), t: t2, ...extra2 }),
  ];
}

test('C-NUT-JUNTOS-12: los dos móviles llegan al mismo menú común y la cena de las noches de tupper de cualquiera es apta', () => {
  const [a, b] = par(0b0010101, 0b0000011); // él: lunes, miércoles y viernes; ella: lunes y martes
  const r1 = C.resolverComun(a, b, SEMANA, 777), r2 = C.resolverComun(b, a, SEMANA, 777);
  assert.equal(r1.estado, 'ok');
  assert.deepEqual(r1, r2, 'simétrico y determinista');
  assert.equal(r1.tupper, 0b0010111);
  for (const d of [0, 1, 2, 4]) assert.ok(r1.comun.platos[d].cena.every(id => R.receta(id).tupper === true), `día ${d}`);
  // Cada uno monta su menú con esos platos (sus noches más las de la pareja) y su validador los acepta.
  for (const [x, propio] of [[PAREJA.el, 0b0010101], [PAREJA.ella, 0b0000011]]) {
    const ctx = { ...ctxDe(x), comunes: r1.comunes, tupper: propio | r1.tupper };
    const m = C.menuDeComun(ctx, r1.comun, null, { s: r1.s });
    assert.ok(m.ok, m.motivo);
    assert.deepEqual(m.menu.dias.map(d => d.cena.platos.map(y => y.r)), r1.comun.platos.map(d => d.cena));
  }
  // Quien no se lleva la cena no ve la marca ni el aviso de las noches de la otra persona: su menú guarda solo las suyas.
  {
    const comunesSinApta = RECETAS.filter(r => !(r.c.includes('cena') && r.tupper)).map(r => r.id);
    const ctx = { ...ctxDe(PAREJA.ella), comunes: comunesSinApta, tupper: 0b0000011, tupperPropio: 0 };
    const m = M.montarSemana(ctx);
    assert.equal(m.tupper, undefined);
    assert.ok(!(m.avisos || []).some(a => /tupper/.test(a.texto)), JSON.stringify(m.avisos));
    const platos = m.dias.map(d => Object.fromEntries(Object.entries(d).map(([c, cm]) => [c, cm.platos.map(y => y.r)])));
    assert.equal(M.racionarSemana(ctx, platos).tupper, undefined);
    // Y quien sí: solo sus noches (el lunes), aunque la unión lleve también el martes.
    const suyo = M.montarSemana({ ...ctx, tupperPropio: 0b0000001 });
    assert.equal(suyo.tupper, 0b0000001);
    assert.ok(suyo.avisos.some(a => /la de una de tus noches fuera/.test(a.texto)));
  }
  // Sin noches de tupper, la base es la de siempre (las apps de antes llegan al mismo menú).
  const [a0, b0] = par(0, 0);
  const r0 = C.resolverComun(a0, b0, SEMANA, 777);
  assert.equal(r0.tupper, undefined);
  assert.equal(r0.base, C.huellaBase(SEMANA, r0.vuelta, r0.comunes, r0.s));
  assert.notEqual(r1.base, r0.base, 'con noches de tupper, otra base');
});

test('C-NUT-JUNTOS-12: solo viaja una máscara de 7 cifras; documentos de antes y máscaras mal formadas', () => {
  const [a, b] = par(LV, 0);
  assert.equal(a.t, '1111100');
  assert.equal(b.t, '0000000');
  assert.equal(C.publicacion({ semana: SEMANA, ids: [], t: 0b1000001 }).t, '1000001');
  // Ni las noches posibles, ni la frecuencia, ni el ancla: la máscara de esa semana y nada más.
  const texto = JSON.stringify(a);
  assert.doesNotMatch(texto, /alterna|semanal|ancla|toca|tupper|W5[0-3]-|dias/);
  assert.equal(JSON.stringify(C.publicacion({ semana: SEMANA, ids: [], t: LV })).length, JSON.stringify(C.publicacion({ semana: SEMANA, ids: [], t: 0 })).length, 'mismo largo con y sin tupper');
  assert.equal(C.normalizarMenuJuntos(a).t, LV);
  // Un documento de una app de antes (sin `t`): se acepta como «no se sabe».
  const viejo = { ...b }; delete viejo.t;
  assert.equal(C.normalizarMenuJuntos(viejo).t, null);
  // Sin noches de tupper por ninguna parte: el mismo menú común que con dos apps nuevas.
  const [a0] = par(0, 0);
  assert.deepEqual(C.resolverComun(a0, viejo, SEMANA, 5).comun, C.resolverComun(a0, b, SEMANA, 5).comun);
  // Con tupper en uno y la app de antes en el otro (que no lo respetaría): «versiones distintas».
  assert.equal(C.resolverComun(a, viejo, SEMANA, 5).estado, 'version');
  assert.equal(C.resolverComun(viejo, a, SEMANA, 5).estado, 'version');
  // Una máscara que no son 7 cifras 0/1 invalida el documento entero.
  for (const t of ['111110', '11111000', '1111102', 31, ['1'], null]) assert.equal(C.normalizarMenuJuntos({ ...a, t }), null, JSON.stringify(t));
});

// ── Rendimiento ──

test('rendimiento: con tupper, el peor caso conocido se sigue montando en menos de 200 ms', () => {
  const casos = [
    [{ sexo: 'h', peso: 84, altura: 178, edad: 30, dias: 4, objetivos: ['musculo'], nivel: 2, falta: [] }, { dieta: 'vegana', comidas: 5, alergias: ['soja'] }],
    [{ sexo: 'h', peso: 110, altura: 178, edad: 30, dias: 6, objetivos: ['musculo'], nivel: 2, falta: [] }, { dieta: 'vegana', comidas: 3, alergias: ['soja', 'gluten'] }],
    [{ sexo: 'h', peso: 62, altura: 178, edad: 30, dias: 6, objetivos: ['resistencia'], nivel: 3, falta: [], renal: true }, { dieta: 'omnivora', comidas: 5 }],
    [{ sexo: 'h', peso: 50, altura: 178, edad: 30, dias: 6, objetivos: ['resistencia'], nivel: 3, falta: [], renal: true }, { dieta: 'vegetariana', comidas: 5 }],
    [{ sexo: 'm', peso: 60, altura: 165, edad: 35, dias: 3, objetivos: ['salud'], nivel: 1, falta: [] }, { dieta: 'vegana', comidas: 4, alergias: ['gluten', 'frutos-secos'] }],
  ];
  const tiempos = [];
  for (const [pf, nutricion] of casos) {
    const objetivo = E.objetivosDiarios(pf);
    for (const tupper of [LV, 0b1111111]) {
      M.montarSemana({ objetivo, nutricion, semana: '2026-W01', semilla: 99, tupper }); // en caliente
      for (let s = 0; s < 3; s++) {
        let mejor = Infinity;
        for (let r = 0; r < 2; r++) {
          const t = performance.now();
          M.montarSemana({ objetivo, nutricion, semana: `2026-W1${s}`, semilla: s, tupper });
          mejor = Math.min(mejor, performance.now() - t);
        }
        tiempos.push(mejor);
      }
    }
  }
  const peor = Math.max(...tiempos);
  assert.ok(peor < 200, `peor ${Math.round(peor)} ms`);
});
