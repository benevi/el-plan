// Comida en pantalla (jsdom, la app real): un menú guardado de antes de la cocina de casa (docs/nutricion.md
// C-NUT-REC-4 y 5) — con recetas que ya no están en el recetario, un plato «de moda» con «como de todo» o uno del mundo
// un lunes — se rehace al abrir Comida, sin errores, y el nuevo es de casa.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { estadoBase, fijarFecha, modulo } from '../ayuda/comun.mjs';
import { montar, esperar } from '../ayuda/dom.mjs';

const reloj = fijarFecha('2026-12-09T13:30'); // miércoles, semana 2026-W50
const base = estadoBase();
base.perfil.datos = { sexo: 'h', altura: 180, nacimiento: '1985' };
base.perfil.objetivos = ['musculo', 'salud'];
base.medidas = [{ fecha: '2026-12-01', peso: 78 }];
base.nutricion = { v: 1, activo: true, comidas: 4, dieta: 'omnivora', sinLactosa: false, alergias: [], evitar: [], gustos: {}, semilla: 0, recientes: [], menu: null };
const a = await montar({ ls: { pipos4: base }, hash: 'hoy', antes: async w => {
  (await import(modulo('js/modo.js'))).usarModo('completo');
  const sinRed = () => Promise.reject(new TypeError('sin red en la prueba'));
  globalThis.fetch = sinRed; w.fetch = sinRed;
} });
after(() => { reloj.restaurar(); a.cerrar(); });
const RC = await import(modulo('js/areas/nutricion/recetario.js'));
const M = await import(modulo('js/areas/nutricion/motor.js'));
const S = () => a.estado.estado();
const menu = () => S().nutricion.menu;
const ids = m => m.dias.flatMap(d => Object.values(d).flatMap(cm => cm.platos.map(x => x.r)));

for (const [que, poner] of [
  ['recetas quitadas del recetario', m => { m.dias[0].comida.platos = [{ r: 'quinoa-tempeh', f: 1 }]; m.dias[1].desayuno.platos = [{ r: 'tostada-hummus-tomate', f: 1 }]; }],
  ['un plato de moda con «como de todo»', m => { m.dias[2].cena.platos = [{ r: 'tofu-pisto', f: 1 }]; }],
  ['un plato del mundo un lunes', m => { m.dias[0].comida.platos = [{ r: 'arroz-tres-delicias', f: 1 }]; }],
]) {
  test(`un menú guardado con ${que} se rehace al abrir Comida`, async () => {
    await a.ir('comida');
    await esperar(() => menu() && a.doc.querySelector('.comida-lista'), { max: 8000, que: 'el menú' });
    const viejo = structuredClone(menu());
    poner(viejo);
    a.estado.cambiar(X => { X.nutricion.menu = viejo; }, 'prueba: menú de antes');
    await a.ir('hoy');
    await a.ir('comida');
    assert.equal(M.fueraDeCercania(viejo, M.preferencias(S())) || !ids(viejo).every(id => RC.receta(id)), true, 'el de antes no vale');
    const vale = () => ids(menu()).every(id => RC.receta(id)) && !M.fueraDeCercania(menu(), M.preferencias(S()));
    await esperar(vale, { max: 8000, que: 'el menú rehecho' });
    assert.equal(a.pantallaRota(), false);
    assert.deepEqual(a.errores, []);
  });
}
