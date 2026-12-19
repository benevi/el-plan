// Nutrición · motor por reglas (docs/nutricion.md, C-NUT-MENU, C-NUT-FREC, C-NUT-VAR, C-NUT-ALER, C-NUT-CAMBIO y
// C-NUT-COMPRA): menú semanal, cambiar plato y lista de la compra.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modulo } from '../ayuda/comun.mjs';

const E = await import(modulo('js/areas/nutricion/energia.js'));
const M = await import(modulo('js/areas/nutricion/motor.js'));
const RC = await import(modulo('js/areas/nutricion/recetario.js'));
const { ALIMENTOS, ALERGENOS, SECCIONES } = await import(modulo('js/datos/alimentos.js'));

const perfil = (x = {}) => ({ sexo: 'h', peso: 84, altura: 178, edad: 41, dias: 4, objetivos: ['perder', 'fuerza'], nivel: 2, falta: [], ...x });
const VICTOR = E.objetivosDiarios(perfil());
const menuDe = (nut = {}, x = {}) => {
  const objetivo = x.objetivo || VICTOR;
  const nutricion = { comidas: 4, ...nut };
  return { menu: M.montarSemana({ objetivo, nutricion, semana: x.semana || '2026-W50', semilla: x.semilla || 0, anteriores: x.anteriores || [], persona: x.persona }), p: M.preferencias(nutricion, objetivo), objetivo, nutricion };
};
const platos = menu => menu.dias.flatMap((d, i) => Object.entries(d).flatMap(([c, cm]) => cm.platos.map((x, j) => ({ dia: i, c, j, ...x }))));
const ingredientes = (menu, p) => menu.dias.flatMap(d => Object.values(d).flatMap(cm => [
  ...cm.platos.flatMap(x => RC.plato(x, p).i), ...cm.extras.flatMap(x => RC.extra(x, p).i),
]));
// Estado mínimo de la app: las funciones de las pantallas lo exigen (sacan de él los cuidados de seguridad).
const estadoDe = nutricion => ({ perfil: {}, medidas: [], nutricion });
const sinFecha = m => ({ ...m, creado: null });

test('C-NUT-MENU-1: 7 días con las comidas pedidas y platos de su comida', () => {
  for (const comidas of [3, 4, 5]) {
    const { menu, p } = menuDe({ comidas });
    assert.equal(menu.dias.length, 7);
    assert.deepEqual(menu.comidas, Object.keys(E.REPARTO[comidas]));
    for (const d of menu.dias) {
      assert.deepEqual(Object.keys(d), menu.comidas);
      for (const [c, cm] of Object.entries(d)) {
        assert.ok(cm.platos.length >= 1 && cm.platos.length <= 2, c);
        for (const x of cm.platos) {
          const r = RC.receta(x.r);
          assert.ok(r.c.includes(E.TIPO_COMIDA[c]), `${x.r} no es de ${c}`);
          assert.ok(x.f >= RC.FACTOR_MIN && x.f <= RC.FACTOR_MAX, `${x.r} ×${x.f}`);
          assert.ok(RC.plato(x, p));
        }
        if (cm.platos.length === 2) assert.deepEqual(cm.platos.map(x => RC.receta(x.r).pl), ['primero', 'segundo']);
        else assert.equal(RC.receta(cm.platos[0].r).pl, 'unico');
      }
      assert.ok(d.comida.extras.some(x => x.c === 'fruta-postre'), 'fruta de postre en la comida (C-NUT-MENU-2)');
    }
  }
});

test('C-NUT-MENU-3: gramos con valores de cocina en todo el menú', () => {
  const { menu, p } = menuDe();
  for (const [id, g] of ingredientes(menu, p)) {
    const a = ALIMENTOS[id];
    if (a.compra.tipo === 'bas') continue;
    if (a.ent) { assert.equal(g % a.ent, 0, `${id} ${g}`); continue; }
    if (a.compra.tipo === 'ud' && g % a.compra.tam === 0) continue; // un yogur o un skyr enteros de complemento
    if (g >= 200) assert.equal(g % 25, 0, `${id} ${g}`);
    else if (g >= 50) assert.equal(g % 10, 0, `${id} ${g}`);
    else if (g >= 10) assert.equal(g % 5, 0, `${id} ${g}`);
    else assert.ok(Number.isInteger(g), `${id} ${g}`);
  }
});

test('C-NUT-MENU-7: determinista con semilla, distinto entre semanas y entre semillas', () => {
  const a = menuDe({}, { semilla: 3 }).menu, b = menuDe({}, { semilla: 3 }).menu;
  assert.deepEqual(sinFecha(a), sinFecha(b));
  const ids = m => new Set(platos(m).map(x => x.r));
  const otraSemana = menuDe({}, { semana: '2026-W51', semilla: 3 }).menu;
  const otraSemilla = menuDe({}, { semilla: 4 }).menu;
  const comunes = (x, y) => [...ids(x)].filter(r => ids(y).has(r)).length / ids(x).size;
  assert.ok(comunes(a, otraSemana) < 0.6, `semana siguiente: ${comunes(a, otraSemana)}`);
  assert.ok(comunes(a, otraSemilla) < 0.6, `otra semilla: ${comunes(a, otraSemilla)}`);
  assert.notDeepEqual(sinFecha(menuDe({}, { persona: 'victor' }).menu).dias, sinFecha(menuDe({}, { persona: 'virginia' }).menu).dias);
});

test('C-NUT-VAR-3: rota semanas: evita lo de la semana anterior', () => {
  const s1 = menuDe({}, { semana: '2026-W50' }).menu;
  const anteriores = M.recetasDe(s1);
  const s2 = menuDe({}, { semana: '2026-W51', anteriores }).menu;
  const repetidas = M.recetasDe(s2).filter(r => anteriores.includes(r));
  assert.ok(repetidas.length / M.recetasDe(s2).length < 0.35, `${repetidas.length} de ${M.recetasDe(s2).length} repetidas`);
});

test('C-NUT-ALER-2: un alérgeno marcado nunca aparece (barrido de los 14, solos y juntos, con las tres dietas)', () => {
  const combos = [...Object.keys(ALERGENOS).map(a => [a]), ['gluten', 'lacteos'], ['pescado', 'crustaceos', 'moluscos'], ['huevo', 'frutos-cascara', 'cacahuete'], ['soja', 'sesamo', 'apio', 'mostaza', 'sulfitos'], Object.keys(ALERGENOS)];
  for (const dieta of ['omnivora', 'vegetariana', 'vegana']) {
    combos.forEach((alergias, i) => {
      const { menu, p } = menuDe({ dieta, alergias }, { semilla: i });
      const malos = ingredientes(menu, p).filter(([id]) => ALIMENTOS[id].al.some(a => alergias.includes(a))).map(([id]) => id);
      assert.deepEqual(malos, [], `${dieta} ${alergias.join('+')}`);
    });
  }
});

test('C-NUT-ALER-3: dietas, sin lactosa, embarazo y «no lo quiero»', () => {
  const ing = (nut, obj) => { const { menu, p } = menuDe(nut, { objetivo: obj }); return ingredientes(menu, p).map(([id]) => ALIMENTOS[id]); };
  assert.ok(ing({ dieta: 'vegetariana' }).every(a => !['c', 'p', 'm'].includes(a.o)));
  assert.ok(ing({ dieta: 'vegana' }).every(a => a.o === 'v'));
  assert.ok(ing({ sinLactosa: true }).every(a => !a.lac));
  const embarazada = E.objetivosDiarios(perfil({ sexo: 'm', peso: 64, altura: 165, embarazo: true, objetivos: ['salud'] }));
  assert.ok(ing({}, embarazada).every(a => !a.noEmb), 'sin curados, ahumados ni pescado grande');
  const evitar = ['champinon', 'pimiento-verde', 'salmon'];
  assert.ok(ing({ evitar }).every(a => !evitar.includes(a.id)));
});

test('C-NUT-VAR-5: los platos con «No me gusta» o «No lo quiero» nunca salen; «Me gusta» se prefiere', () => {
  const base = menuDe().menu;
  const quitar = M.recetasDe(base).slice(0, 12);
  const gustos = Object.fromEntries(quitar.map((r, i) => [r, i % 2 ? 'nogusta' : 'rechazo']));
  const m = menuDe({ gustos }).menu;
  assert.deepEqual(M.recetasDe(m).filter(r => quitar.includes(r)), []);
  const favoritas = ['pulpo-gallega', 'potaje-bacalao', 'tostada-burgos-tomate'];
  const conGusto = [0, 1, 2, 3, 4].filter(s => M.recetasDe(menuDe({ gustos: Object.fromEntries(favoritas.map(r => [r, 'gusta'])) }, { semilla: s }).menu).some(r => favoritas.includes(r))).length;
  const sinGusto = [0, 1, 2, 3, 4].filter(s => M.recetasDe(menuDe({}, { semilla: s }).menu).some(r => favoritas.includes(r))).length;
  assert.ok(conGusto >= sinGusto);
});

test('C-NUT-VAR-1/2: sin platos repetidos en la semana y sin la misma proteína en la comida y la cena', () => {
  for (const dieta of ['omnivora', 'vegetariana', 'vegana']) {
    for (const semilla of [0, 1, 2, 3]) {
      const { menu, p } = menuDe({ dieta }, { semilla, semana: `2026-W${20 + semilla * 8}` });
      const ids = platos(menu).map(x => x.r);
      assert.equal(new Set(ids).size, ids.length, `${dieta} ${semilla}: plato repetido`);
      assert.ok(!(menu.avisos || []).some(a => a.tipo === 'variedad'), `${dieta} ${semilla}: ${JSON.stringify(menu.avisos)}`);
      for (const d of menu.dias) {
        const fam = c => d[c].platos.map(x => { const r = RC.receta(x.r); return RC.familia(r, RC.adaptarReceta(r, p).i); }).filter(Boolean);
        assert.deepEqual(fam('comida').filter(f => fam('cena').includes(f)), [], `${dieta}: misma proteína en la comida y la cena`);
        const conHuevo = Object.values(d).filter(cm => [...cm.platos.map(x => RC.plato(x, p)), ...cm.extras.map(x => RC.extra(x, p))].some(z => z.i.some(([id]) => id === 'huevo'))).length;
        assert.ok(conHuevo <= 1, `${dieta}: ${conHuevo} comidas con huevo el mismo día`);
      }
    }
  }
});

test('C-NUT-FREC-1: frecuencias de la semana (legumbres, pescado, azul, carne roja, procesada)', () => {
  for (let s = 0; s < 12; s++) {
    for (const comidas of [3, 4, 5]) {
      const { menu, p } = menuDe({ comidas }, { semilla: s, semana: `2026-W${10 + s * 3}` });
      const f = M.resumenSemana(menu, p).frecuencias;
      assert.ok(f.legumbre >= 3, `legumbres ${f.legumbre}`);
      assert.ok(f.pescado >= 3 && f.pescado <= 4, `pescado ${f.pescado}`);
      assert.ok(f.azul >= 1 && f.azul <= 2, `azul ${f.azul}`);
      assert.ok(f.carneRoja <= 2, `carne roja ${f.carneRoja}`);
      assert.ok(f.procesada <= 3, `procesada ${f.procesada}`);
    }
  }
  for (const dieta of ['vegetariana', 'vegana']) {
    const { menu, p } = menuDe({ dieta });
    const f = M.resumenSemana(menu, p).frecuencias;
    assert.ok(f.legumbre >= 4, `${dieta}: legumbres ${f.legumbre}`);
    assert.equal(f.pescado + f.carneRoja + f.procesada, 0);
  }
  // Sin pescado por alergia: los huecos pasan a otras proteínas (C-NUT-FREC-3) y siguen las legumbres.
  const { menu, p } = menuDe({ alergias: ['pescado', 'crustaceos', 'moluscos'] });
  assert.ok(M.resumenSemana(menu, p).frecuencias.legumbre >= 3);
});

test('C-NUT-RAC: fruta y verdura de sobra y fibra cerca del objetivo', () => {
  const { menu, p } = menuDe();
  const dias = M.resumenSemana(menu, p).dias;
  assert.ok(dias.every(d => d.fv >= 400), dias.map(d => d.fv).join(' '));
  const fibra = dias.reduce((s, d) => s + d.f, 0) / 7;
  assert.ok(fibra >= 25, `fibra ${fibra}`);
});

test('C-NUT-MENU-5: cada día dentro de su tolerancia (±10 % de energía y ±15 % de proteína; barrido de perfiles)', () => {
  const fallos = [];
  let dias = 0, i = 0, excepciones = 0;
  for (const sexo of ['h', 'm']) {
    for (const peso of sexo === 'h' ? [62, 84, 110] : [50, 62, 85]) {
      for (const objetivos of [['perder'], ['perder', 'fuerza'], ['musculo'], ['fuerza'], ['salud'], ['resistencia']]) {
        for (const dieta of ['omnivora', 'vegetariana', 'vegana']) {
          i++;
          const comidas = [3, 4, 5][i % 3], diasEntreno = [2, 4, 6][i % 3];
          const objetivo = E.objetivosDiarios({ sexo, peso, altura: sexo === 'h' ? 178 : 163, edad: 25 + (i % 40), dias: diasEntreno, objetivos, nivel: 1 + (i % 3), falta: [] });
          const { menu, p } = menuDe({ dieta, comidas }, { objetivo, semilla: i, semana: `2026-W${String(1 + (i % 52)).padStart(2, '0')}` });
          // Única excepción: vegana con más del 30 % de la energía en proteína (p. ej. 1360 kcal y 124 g), que sin
          // proteína en polvo no se alcanza con comida normal; ahí el menú tiene que decirlo (C-NUT-MENU-6).
          const imposible = dieta === 'vegana' && objetivo.proteina * 4 / objetivo.kcal > 0.30;
          for (const d of M.resumenSemana(menu, p).dias) {
            dias++;
            if (M.dentro(d, objetivo)) continue;
            if (imposible) {
              // Se queda lo más cerca que puede: la energía al borde de la banda y la proteína a pocos puntos.
              excepciones++;
              const v = M.desvio(d, objetivo);
              assert.ok(Math.abs(v.k) <= 0.12 && Math.abs(v.p) <= 0.20, `${sexo}${peso} ${objetivos} ${dieta}: ${JSON.stringify(v)}`);
              assert.ok((menu.avisos || []).some(a => a.tipo === 'objetivo'), 'el menú avisa de que no llega');
              continue;
            }
            fallos.push(`${sexo}${peso} ${objetivos} ${dieta} ${comidas}: ${d.kcal}/${objetivo.kcal} kcal, ${d.p}/${objetivo.proteina} g`);
          }
        }
      }
    }
  }
  assert.ok(dias >= 700);
  assert.deepEqual(fallos, []);
  assert.ok(excepciones <= dias * 0.01, `${excepciones} días de excepción`);
});

test('C-NUT-MENU-6: si con las restricciones no se llega, el menú lo dice', () => {
  // Vegana, sin soja y con mucha proteína: no hay con qué llegar.
  const { menu } = menuDe({ dieta: 'vegana', alergias: ['soja'] });
  assert.ok(menu.avisos && menu.avisos.some(a => a.tipo === 'objetivo' && /lejos de tu objetivo/.test(a.texto) && /dietista-nutricionista/.test(a.texto)));
});

test('C-NUT-SEG: con embarazo, mantenimiento y sin alimentos de riesgo; el menú cuadra con ese objetivo', () => {
  const o = E.objetivosDiarios(perfil({ sexo: 'm', peso: 64, altura: 165, edad: 32, embarazo: true, objetivos: ['perder'] }));
  assert.equal(o.ajuste, 0);
  const { menu, p } = menuDe({}, { objetivo: o });
  for (const d of M.resumenSemana(menu, p).dias) assert.ok(Math.abs(d.kcal - o.kcal) / o.kcal <= 0.1);
  assert.ok(ingredientes(menu, p).every(([id]) => !ALIMENTOS[id].noEmb));
});

test('menuDesdeEstado: del estado de la app al menú, o qué falta', () => {
  const S = {
    dueño: 'victor', perfil: { objetivos: ['perder', 'fuerza'], nivel: 2, disponibilidad: { dias: 4 }, datos: { sexo: 'h', altura: 178, nacimiento: '1985' } },
    medidas: [{ fecha: '2026-12-01', peso: 84 }], nutricion: { v: 1, comidas: 4, dieta: 'omnivora', semilla: 2, recientes: [] },
  };
  const r = M.menuDesdeEstado(S, { semana: '2026-W50', hoy: new Date('2026-12-09') });
  assert.ok(r.ok);
  assert.equal(r.objetivo.kcal, 2310);
  assert.equal(r.objetivo.proteina, 168);
  assert.equal(r.menu.semilla, 2);
  assert.deepEqual(r.menu.objetivo, { kcal: 2310, proteina: 168, grasa: r.objetivo.grasa, hidratos: r.objetivo.hidratos });
  assert.deepEqual(M.menuDesdeEstado({ perfil: { datos: {} }, medidas: [] }), { ok: false, falta: ['sexo', 'peso', 'altura', 'edad'] });
});

test('C-NUT-VAR-4: los platos de temporada salen en su época', () => {
  const verano = [0, 1, 2].flatMap(s => M.recetasDe(menuDe({}, { semana: '2026-W29', semilla: s }).menu));
  const invierno = [0, 1, 2].flatMap(s => M.recetasDe(menuDe({}, { semana: '2026-W03', semilla: s }).menu));
  const deEstacion = (ids, e) => ids.filter(r => RC.receta(r).temp.length && RC.receta(r).temp.includes(e)).length / ids.filter(r => RC.receta(r).temp.length).length;
  assert.ok(deEstacion(verano, 'verano') > 0.6, `verano ${deEstacion(verano, 'verano')}`);
  assert.ok(deEstacion(invierno, 'invierno') > 0.6, `invierno ${deEstacion(invierno, 'invierno')}`);
  assert.equal(M.estacion('2026-W29'), 'verano');
  assert.equal(M.estacion('2026-W50'), 'invierno');
});

test('C-NUT-CAMBIO-1: cambiar un plato por otro equivalente sin romper reglas', () => {
  const { menu, p, nutricion } = menuDe({ alergias: ['huevo'] });
  let probados = 0, pocas = 0;
  for (const x of platos(menu)) {
    const alt = M.alternativas(menu, x.dia, x.c, x.j, estadoDe(nutricion));
    const r = M.cambiarPlato(menu, x.dia, x.c, x.j, estadoDe(nutricion));
    if (!alt.length) { assert.equal(r, null); continue; }
    probados++;
    const viejo = RC.plato({ r: x.r, f: x.f }, p), nuevo = RC.plato(r.plato, p);
    assert.notEqual(r.plato.r, x.r);
    assert.ok(RC.receta(r.plato.r).c.includes(E.TIPO_COMIDA[x.c]));
    assert.equal(RC.receta(r.plato.r).pl, RC.receta(x.r).pl);
    // La primera, a ±15 % de energía y con la proteína parecida si hay alguna así; si no, a ±30 % y 40 % (C-NUT-CAMBIO-1).
    const cerca = z => Math.abs(z.kcal - viejo.macros.kcal) / viejo.macros.kcal <= 0.15 && Math.abs(z.p - viejo.macros.p) <= Math.max(8, viejo.macros.p * 0.25);
    const dk = Math.abs(nuevo.macros.kcal - viejo.macros.kcal) / viejo.macros.kcal, dp = Math.abs(nuevo.macros.p - viejo.macros.p);
    if (alt.some(cerca)) assert.ok(dk <= 0.15 && dp <= Math.max(8, viejo.macros.p * 0.25), `${x.r} → ${r.plato.r}`);
    else assert.ok(dk <= 0.3 && dp <= Math.max(8, viejo.macros.p * 0.4), `${x.r} → ${r.plato.r}`);
    if (alt.length < M.MIN_ALTERNATIVAS) pocas++;
    assert.ok(nuevo.i.every(([id]) => !ALIMENTOS[id].al.includes('huevo')));
    // Sin repetir en la semana ni la proteína del otro plato principal, y con las frecuencias intactas.
    const ids = platos(r.menu).map(z => z.r);
    assert.equal(new Set(ids).size, ids.length);
    if (x.c === 'comida' || x.c === 'cena') {
      const d = r.menu.dias[x.dia];
      const fam = c => d[c].platos.map(z => RC.familia(RC.receta(z.r), RC.adaptarReceta(RC.receta(z.r), p).i)).filter(Boolean);
      assert.deepEqual(fam('comida').filter(f => fam('cena').includes(f)), []);
    }
    const f = M.resumenSemana(r.menu, p).frecuencias;
    assert.ok(f.legumbre >= 3 && f.pescado >= 3 && f.azul >= 1 && f.carneRoja <= 2, JSON.stringify(f));
  }
  assert.ok(probados >= 20, `${probados} platos con alternativa`);
  assert.ok(pocas <= probados / 4, `${pocas} de ${probados} platos con menos de tres alternativas`);
  // El menú de entrada no se toca, y «saltar» va rotando.
  const antes = JSON.stringify(menu);
  const x = platos(menu).find(z => z.c === 'cena');
  const a1 = M.cambiarPlato(menu, x.dia, x.c, x.j, estadoDe(nutricion));
  const a2 = M.cambiarPlato(menu, x.dia, x.c, x.j, estadoDe(nutricion), { saltar: [a1.plato.r] });
  assert.equal(JSON.stringify(menu), antes);
  assert.ok(a2 && a2.plato.r !== a1.plato.r);
});

test('C-NUT-CAMBIO-1: si quitar unas legumbres deja la semana corta, el cambio es otra legumbre', () => {
  const { menu, p, nutricion } = menuDe({}, { semilla: 5 });
  const f = M.resumenSemana(menu, p).frecuencias;
  const leg = platos(menu).filter(x => (x.c === 'comida' || x.c === 'cena') && RC.gruposReceta(RC.receta(x.r)).includes('legumbre'));
  assert.ok(leg.length);
  for (const x of leg) {
    const alt = M.alternativas(menu, x.dia, x.c, x.j, estadoDe(nutricion));
    if (f.legumbre - 1 < 3) for (const a of alt) assert.ok(RC.gruposReceta(RC.receta(a.r), RC.adaptarReceta(RC.receta(a.r), p).i).includes('legumbre'), a.r);
  }
});

test('C-NUT-COMPRA: lista de la compra sumada, por secciones y en unidades de compra', () => {
  const { menu, p, nutricion } = menuDe({ alergias: ['gluten'] });
  const lista = M.listaCompra(menu, estadoDe(nutricion));
  const suma = new Map();
  for (const [id, g] of ingredientes(menu, p)) suma.set(id, (suma.get(id) || 0) + g);
  const items = lista.secciones.flatMap(s => s.items.map(it => ({ ...it, sec: s.id })));
  assert.deepEqual(new Set(items.map(it => it.id)), new Set([...suma.keys()].filter(id => id !== 'agua')));
  for (const it of items) {
    const a = ALIMENTOS[it.id];
    assert.equal(it.gramos, Math.round(suma.get(it.id)), it.id);
    // C-NUT-COMPRA-3: lo de casa (sal, aceite, harina…, y el arroz o la pasta si se usa poco), al final.
    const casa = a.compra.tipo === 'bas' || a.casa === 1 || (a.casa === 2 && it.gramos < M.USO_CASA * a.compra.tam);
    assert.equal(it.sec, casa ? 'basicos' : a.sec, it.id);
    if (a.compra.tipo === 'bas') { assert.equal(it.n, null); continue; }
    const comprado = a.compra.tipo === 'g' ? it.n : it.n * a.compra.tam;
    assert.ok(comprado >= it.gramos * 0.85, `${it.id}: compra ${comprado} para ${it.gramos}`);
    if (a.compra.tipo === 'g') assert.equal(it.n % a.compra.tam, 0);
    else assert.ok(Number.isInteger(it.n) && it.n >= 1);
    assert.ok(it.texto.startsWith(a.n), it.texto);
  }
  assert.ok(!items.some(it => ALIMENTOS[it.id].al.includes('gluten')), 'la lista sigue los cambios de ingrediente');
  assert.equal(lista.secciones.at(-1).id, 'basicos', 'lo de casa, al final');
  assert.equal(lista.secciones.at(-1).casa, true);
  // El aceite (B4): en lo de casa solo si la semana gasta menos del 40 % de la botella; si no, a comprar.
  const aceite = items.find(it => it.id === 'aceite-oliva');
  if (aceite) assert.equal(aceite.sec, aceite.gramos < M.USO_CASA * ALIMENTOS['aceite-oliva'].compra.tam ? 'basicos' : 'despensa');
  const orden = lista.secciones.map(s => s.id);
  assert.deepEqual(orden, Object.keys(SECCIONES).filter(k => orden.includes(k)), 'en el orden de la tienda');
  // Solo unos días: menos cosas.
  const lunes = M.listaCompra(menu, estadoDe(nutricion), { dias: [0] });
  const total = l => l.secciones.reduce((s, x) => s + x.items.reduce((t, it) => t + it.gramos, 0), 0);
  assert.ok(total(lunes) < total(lista) / 4);
  // Texto de unidades.
  assert.equal(M.cantidadCompra('cebolla', 410).texto, 'Cebolla: 3 piezas (≈ 410 g)');
  assert.equal(M.cantidadCompra('lentejas', 280).texto, 'Lentejas (secas): 1 paquete de 500 g (usas 280 g)');
  assert.equal(M.cantidadCompra('leche-semi', 1900).texto, 'Leche semidesnatada: 2 bricks de 1 L (usas 1,9 L)');
  assert.equal(M.cantidadCompra('pechuga-pollo', 620).texto, 'Pechuga de pollo: 650 g');
  assert.equal(M.cantidadCompra('huevo', 440).texto, 'Huevo: 8 huevos (≈ 440 g)');
});

test('detallePlato: lo que necesita la pantalla de una receta, con los cambios de ingrediente', () => {
  const nut = { alergias: ['gluten'] };
  const d = M.detallePlato({ r: 'tostada-jamon-tomate', f: 1 }, estadoDe(nut));
  assert.equal(d.nombre, 'Tostada de tomate y jamón serrano');
  assert.ok(d.ingredientes.some(i => i.id === 'pan-sin-gluten'));
  assert.deepEqual(d.cambios, [{ de: 'Pan integral', a: 'Pan sin gluten' }]);
  assert.ok(d.pasos.length >= 3 && d.macros.kcal > 0);
  assert.equal(M.detallePlato({ r: 'no-existe', f: 1 }, estadoDe({})), null);
});
