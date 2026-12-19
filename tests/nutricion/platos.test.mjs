// Nutrición · raciones y complementos con sentido (docs/nutricion.md C-NUT-MENU-3, C-NUT-MENU-4 y C-NUT-0-3).
// Barre los dos perfiles de la casa (y uno con poca energía), las tres dietas, 3, 4 y 5 comidas y varias semanas y
// semillas: ningún primero de casi un kilo, segundos con su ración de proteína, la comida principal que llena, una
// guarnición por comida (ninguna sobre un plato con cereal o patata), un lácteo de complemento por comida, el aceite
// extra como último recurso y la soja como excepción con «como de todo».
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modulo } from '../ayuda/comun.mjs';

const E = await import(modulo('js/areas/nutricion/energia.js'));
const M = await import(modulo('js/areas/nutricion/motor.js'));
const RC = await import(modulo('js/areas/nutricion/recetario.js'));
const { ALIMENTOS } = await import(modulo('js/datos/alimentos.js'));

const PERFILES = {
  musculo: { sexo: 'h', peso: 78, altura: 180, edad: 41, dias: 4, objetivos: ['musculo', 'salud'], nivel: 2, falta: [] },
  perder: { sexo: 'm', peso: 62, altura: 163, edad: 39, dias: 3, objetivos: ['perder', 'salud'], nivel: 2, falta: [] },
  pequeña: { sexo: 'm', peso: 52, altura: 155, edad: 60, dias: 2, objetivos: ['perder'], nivel: 1, falta: [] },
};
const { COMPLEMENTOS } = await import(modulo('js/datos/recetas.js'));
const COMPL = new Map(COMPLEMENTOS.map(k => [k.id, k]));
// Lo que ya traía la comida (no lo añade el motor): el café con leche del desayuno y la fruta de postre de la comida.
const fijo = (c, x) => x.c === 'cafe-con-leche' || (c === 'comida' && x.c === 'fruta-postre');
// El ingrediente principal de un complemento (el de más gramos), salvo el aceite.
const principal = id => { const k = COMPL.get(id); const [a] = k ? [...k.i].sort((x, y) => y[1] - x[1])[0] : []; return a && a !== 'aceite-oliva' ? a : null; };
const gramos = pl => pl.i.reduce((s, [id, g]) => s + (ALIMENTOS[id].compra.tipo === 'bas' ? 0 : g), 0);

// Los menús del barrido, montados una sola vez.
const MENUS = [];
for (const [nombre, d] of Object.entries(PERFILES)) {
  const objetivo = E.objetivosDiarios(d);
  for (const dieta of ['omnivora', 'vegetariana', 'vegana']) {
    for (const comidas of [3, 4, 5]) {
      for (const [semana, semilla] of [['2026-W40', 0], ['2026-W45', 3], ['2026-W51', 7]]) {
        const nutricion = { comidas, dieta };
        const menu = M.montarSemana({ objetivo, nutricion, semana, semilla });
        MENUS.push({ caso: `${nombre} ${dieta} ${comidas} ${semana}`, menu, p: M.preferencias(nutricion, objetivo), objetivo, dieta, comidas });
      }
    }
  }
}

test('C-NUT-MENU-3: cada plato en una ración con sentido (primeros, segundos y platos únicos)', () => {
  let n = 0;
  for (const { caso, menu, p, dieta } of MENUS) {
    for (const d of menu.dias) for (const [c, cm] of Object.entries(d)) for (const x of cm.platos) {
      const pl = RC.plato(x, p), rec = pl.receta;
      const [, hi] = M.rangoPlato(x.r, c);
      assert.ok(x.f <= hi + 1e-9, `${caso} ${x.r} ×${x.f} pasa de su tope ${hi}`);
      if (rec.pl === 'primero') assert.ok(gramos(pl) <= M.RACION.primero[1] + 30, `${caso} ${x.r}: ${gramos(pl)} g de primero`);
      if (rec.pl === 'segundo' && dieta === 'omnivora') {
        const pg = (pl.i.find(([id]) => id === rec.prot) || [0, 0])[1];
        if (pg) assert.ok(pg >= 100, `${caso} ${x.r}: ${pg} g de ${rec.prot}`);
      }
      n++;
    }
  }
  assert.ok(n > 2000, String(n));
});

test('C-NUT-REP-1: la comida del mediodía llena (al menos la mitad de lo que le toca) y ninguna comida se lleva el doble', () => {
  for (const { caso, menu, p, objetivo, comidas } of MENUS) {
    const rep = E.REPARTO[comidas];
    for (const d of menu.dias) for (const [c, cm] of Object.entries(d)) {
      const k = M.macrosComida(cm, p).kcal / objetivo.kcal;
      if (c === 'comida') assert.ok(k >= 0.55 * rep[c], `${caso}: comida con ${(k * 100).toFixed(0)} % del día`);
      assert.ok(k <= 2 * rep[c] + 0.02, `${caso}: ${c} con ${(k * 100).toFixed(0)} % del día`);
    }
  }
});

test('C-NUT-MENU-4: complementos con sentido (guarnición, lácteos, aceite, pan, topes de la semana)', () => {
  for (const { caso, menu, dieta } of MENUS) {
    const semana = new Map();
    for (const d of menu.dias) {
      let lacteosDia = 0;
      const dia = new Map();
      for (const [c, cm] of Object.entries(d)) {
        const formas = cm.platos.map(x => M.formaPlato(x.r));
        const guarn = cm.extras.filter(x => M.GUARNICIONES.has(x.c));
        assert.ok(guarn.reduce((s, x) => s + x.k, 0) <= 1, `${caso} ${c}: dos guarniciones`);
        for (const g of guarn) {
          assert.ok(!formas.some(f => f.hidrato), `${caso} ${c}: ${g.c} sobre un plato con cereal o patata (${cm.platos.map(x => x.r)})`);
          if (g.c !== 'guarnicion-arroz') assert.ok(!formas.some(f => f.legumbre), `${caso} ${c}: ${g.c} con legumbre`);
        }
        const lac = cm.extras.filter(x => M.LACTEOS.has(x.c)).reduce((s, x) => s + x.k, 0);
        assert.ok(lac <= 1, `${caso} ${c}: ${lac} lácteos de complemento`);
        if (lac) assert.ok(!formas.some(f => f.lacteo), `${caso} ${c}: lácteo sobre un plato de lácteo`);
        lacteosDia += lac;
        // Un solo pan por comida (pan, tostada o pan con aceite) y ninguno si el plato ya lleva pan.
        const panes = cm.extras.filter(x => M.PANES.has(x.c)).length;
        assert.ok(panes <= 1, `${caso} ${c}: ${panes} panes de complemento (${cm.extras.map(x => x.c)})`);
        if (formas.some(f => f.pan)) assert.ok(!panes, `${caso} ${c}: pan con pan`);
        // Como mucho tres complementos añadidos (sin contar el café con leche ni la fruta de postre de la comida).
        assert.ok(cm.extras.filter(x => !fijo(c, x)).length <= 3, `${caso} ${c}: ${cm.extras.map(x => x.c)}`);
        // Sin repetir lo que ya lleva la comida (medio aguacate con tostada de aguacate, un vaso de leche con el café).
        if (dieta === 'omnivora') for (const x of cm.extras) {
          const pr = principal(x.c);
          if (!pr) continue;
          assert.ok(!cm.platos.some(y => RC.receta(y.r).i.some(([id, g]) => id === pr && g >= 20)), `${caso} ${c}: ${x.c} con ${cm.platos.map(y => y.r)}`);
          assert.ok(!cm.extras.some(y => y !== x && (COMPL.get(y.c) || { i: [] }).i.some(([id, g]) => id === pr && g >= 20)), `${caso} ${c}: ${x.c} repite con ${cm.extras.map(y => y.c)}`);
        }
        if (dieta === 'omnivora') assert.ok(!cm.extras.some(x => M.SOJA_COMPL.has(x.c)), `${caso} ${c}: soja de complemento`);
        for (const x of cm.extras) { dia.set(x.c, (dia.get(x.c) || 0) + x.k); semana.set(x.c, (semana.get(x.c) || 0) + x.k); }
      }
      assert.ok(lacteosDia <= (dieta === 'omnivora' ? 2 : 3), `${caso}: ${lacteosDia} lácteos de complemento en el día`);
      assert.ok((dia.get('aceite-extra') || 0) <= 1, `${caso}: aceite extra ${dia.get('aceite-extra')} veces en un día`);
    }
    for (const [id, max] of Object.entries(M.POR_SEMANA)) assert.ok((semana.get(id) || 0) <= max, `${caso}: ${id} ${semana.get(id)} veces en la semana`);
  }
});

test('C-NUT-MENU-4: mejor agrandar el plato que remendarlo (ningún plato pequeño con dos o más complementos añadidos)', () => {
  // Un plato por debajo del 80 % del centro de su margen (rangoPlato) en una comida con dos o más complementos
  // añadidos es un plato remendado. Única excepción: la vegetariana o vegana con más del 25 % de la energía en
  // proteína, que tiene que sumar proteína como sea (yogur de soja, edamame, tofu).
  let n = 0, platos = 0;
  for (const { caso, menu, objetivo, dieta } of MENUS) {
    const muchaProteina = dieta !== 'omnivora' && objetivo.proteina * 4 / objetivo.kcal > 0.25;
    for (const d of menu.dias) for (const [c, cm] of Object.entries(d)) {
      const añadidos = cm.extras.filter(x => !fijo(c, x)).reduce((s, x) => s + x.k, 0);
      for (const x of cm.platos) {
        platos++;
        const [lo, hi] = M.rangoPlato(x.r, c);
        if (añadidos < 2 || x.f >= 0.8 * (lo + hi) / 2 - 1e-9) continue;
        assert.ok(muchaProteina, `${caso} ${c}: ${x.r} ×${x.f} (margen ${lo}-${hi}) con ${cm.extras.map(y => `${y.c}×${y.k}`)}`);
        n++;
      }
    }
  }
  assert.ok(n < platos * 0.01, `${n} de ${platos}`);
});

test('C-NUT-0-3: con «como de todo», como mucho un plato de soja o seitán a la semana; en la vegetariana y la vegana, sin tope', () => {
  let veg = 0;
  for (const { caso, menu, dieta } of MENUS) {
    const soja = menu.dias.flatMap(d => Object.values(d).flatMap(cm => cm.platos)).filter(x => M.esDeSoja(RC.receta(x.r))).length;
    if (dieta === 'omnivora') assert.ok(soja <= M.MAX_SOJA_OMNIVORA, `${caso}: ${soja} platos de soja`);
    else veg += soja;
  }
  assert.ok(veg > 0, 'la vegetariana y la vegana siguen usando tofu, tempeh o seitán');
});

test('C-NUT-MENU-5: con todo esto, cada día sigue dentro de su objetivo', () => {
  for (const { caso, menu, p, objetivo, dieta } of MENUS) {
    const fuera = menu.dias.filter(d => !M.dentro(M.resumenDia(d, p), objetivo)).length;
    // La vegana con mucha proteína para su energía puede quedarse algún día fuera (y el menú lo avisa, C-NUT-MENU-6).
    assert.ok(fuera <= (dieta === 'vegana' ? 2 : 0), `${caso}: ${fuera} días fuera`);
    if (fuera) assert.ok((menu.avisos || []).some(a => a.tipo === 'objetivo'), `${caso}: sin aviso`);
  }
});

// Con muchas alergias (sin frutos de cáscara, huevo, pescado, soja ni lácteos) la proteína cuesta: el rescate
// (C-NUT-MENU-4) deja que repetir ingrediente cueste y que un plato pase de su tope hasta un 25 %. Antes de la regla de
// no repetir se quedaban fuera 14 de estos 112 días; con ella firme también en el rescate, 20.
test('C-NUT-MENU-4 y 5: con muchas alergias, el rescate no deja más días fuera ni repite ingrediente', () => {
  let fuera = 0, dias = 0;
  for (const d of [PERFILES.perder, PERFILES.musculo].map(x => ({ ...x, objetivos: x.sexo === 'm' ? ['perder', 'salud'] : ['perder'] }))) {
    const objetivo = E.objetivosDiarios(d);
    const nutricion = { comidas: 4, dieta: 'omnivora', alergias: ['frutos-cascara', 'huevo', 'pescado', 'soja', 'lacteos'] };
    const p = M.preferencias(nutricion, objetivo);
    for (let w = 30; w < 38; w++) {
      const menu = M.montarSemana({ objetivo, nutricion, semana: `2026-W${w}`, semilla: w % 5 });
      for (const dd of menu.dias) {
        dias++;
        if (!M.dentro(M.resumenDia(dd, p), objetivo)) fuera++;
        for (const [c, cm] of Object.entries(dd)) {
          for (const x of cm.platos) assert.ok(x.f <= M.rangoPlato(x.r, c)[1] * 1.25 + 1e-9, `${x.r} ×${x.f}`);
          for (const x of cm.extras) {
            const a = principal(x.c);
            if (!a || fijo(c, x)) continue;
            const yaEsta = cm.platos.some(y => RC.receta(y.r).i.some(([id, g]) => id === a && g >= 20))
              || cm.extras.some(y => y !== x && (COMPL.get(y.c) || { i: [] }).i.some(([id, g]) => id === a && g >= 20));
            assert.ok(!yaEsta, `${w} ${c}: ${x.c} repite ${a}`);
          }
        }
      }
    }
  }
  assert.equal(dias, 112);
  assert.ok(fuera <= 16, `${fuera} de ${dias} días fuera`);
});
