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
        if (formas.some(f => f.pan)) assert.ok(!cm.extras.some(x => x.c === 'pan' || x.c === 'tostada-aceite'), `${caso} ${c}: pan con pan`);
        assert.ok(cm.extras.length <= 5, `${caso} ${c}: ${cm.extras.length} complementos`);
        if (dieta === 'omnivora') assert.ok(!cm.extras.some(x => M.SOJA_COMPL.has(x.c)), `${caso} ${c}: soja de complemento`);
        for (const x of cm.extras) { dia.set(x.c, (dia.get(x.c) || 0) + x.k); semana.set(x.c, (semana.get(x.c) || 0) + x.k); }
      }
      assert.ok(lacteosDia <= (dieta === 'omnivora' ? 2 : 3), `${caso}: ${lacteosDia} lácteos de complemento en el día`);
      assert.ok((dia.get('aceite-extra') || 0) <= 1, `${caso}: aceite extra ${dia.get('aceite-extra')} veces en un día`);
    }
    for (const [id, max] of Object.entries(M.POR_SEMANA)) assert.ok((semana.get(id) || 0) <= max, `${caso}: ${id} ${semana.get(id)} veces en la semana`);
  }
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
