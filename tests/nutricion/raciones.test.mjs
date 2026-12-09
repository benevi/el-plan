// Nutrición · ajustar las raciones a un objetivo nuevo sin cambiar los platos (motor.js: ajustarRaciones, que usa
// «Ajustar las raciones» en las pantallas; C-NUT-MENU-4).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modulo } from '../ayuda/comun.mjs';

const E = await import(modulo('js/areas/nutricion/energia.js'));
const M = await import(modulo('js/areas/nutricion/motor.js'));

const perfil = (x = {}) => ({ sexo: 'm', peso: 62, altura: 165, edad: 38, dias: 3, objetivos: ['musculo'], nivel: 1, falta: [], ...x });
// Estado mínimo de la app para las funciones de las pantallas (los cuidados salen de él).
const estadoCon = nutricion => ({ perfil: {}, medidas: [], nutricion });
const huecos = m => m.dias.map(d => Object.fromEntries(Object.entries(d).map(([c, cm]) => [c, cm.platos.map(x => x.r)])));

test('mismos platos en los mismos huecos, raciones al objetivo nuevo y cada día dentro de margen', () => {
  const antes = E.objetivosDiarios(perfil());
  const nutricion = { comidas: 4 };
  const menu = M.montarSemana({ objetivo: antes, nutricion, semana: '2026-W50' });
  const copia = JSON.stringify(menu);
  const ahora = E.objetivosDiarios(perfil({ peso: 66 }));
  assert.ok(ahora.kcal > antes.kcal);
  const r = M.ajustarRaciones(menu, estadoCon(nutricion), ahora);
  assert.equal(JSON.stringify(menu), copia, 'no toca el menú de entrada');
  assert.deepEqual(huecos(r.menu), huecos(menu));
  assert.deepEqual(r.menu.objetivo, { kcal: ahora.kcal, proteina: ahora.proteina, grasa: ahora.grasa, hidratos: ahora.hidratos });
  assert.equal(r.fuera, 0);
  const p = M.preferencias(nutricion, ahora);
  for (const d of r.menu.dias) {
    assert.ok(M.dentro(M.resumenDia(d, p), ahora), JSON.stringify(M.desvio(M.resumenDia(d, p), ahora)));
    assert.ok(d.desayuno.extras.some(x => x.c === 'cafe-con-leche') || menu.dias[r.menu.dias.indexOf(d)].desayuno.extras.every(x => x.c !== 'cafe-con-leche'), 'la bebida del desayuno se queda');
  }
  assert.notDeepEqual(r.menu.dias.map(d => d.comida.platos.map(x => x.f)), menu.dias.map(d => d.comida.platos.map(x => x.f)), 'las raciones cambian');
});

test('un objetivo que no se alcanza con esos platos se cuenta en `fuera` y en un aviso', () => {
  const antes = E.objetivosDiarios(perfil());
  const nutricion = { comidas: 3 };
  const menu = M.montarSemana({ objetivo: antes, nutricion, semana: '2026-W50' });
  const lejos = { ...E.objetivosDiarios(perfil({ peso: 120, altura: 190, sexo: 'h', dias: 6 })) };
  const r = M.ajustarRaciones(menu, estadoCon(nutricion), lejos);
  assert.ok(r.fuera > 0);
  assert.ok(r.menu.avisos.every(a => a.tipo && typeof a.texto === 'string'), 'avisos con tipo');
  assert.match(r.menu.avisos.map(a => a.texto).join(' '), /lejos de tu objetivo/);
  assert.equal(r.menu.avisos.filter(a => a.tipo === 'objetivo').length, 1, 'el aviso no se duplica');
  assert.throws(() => M.ajustarRaciones(menu, estadoCon(nutricion), { ok: false }));
  assert.throws(() => M.ajustarRaciones(menu, nutricion, lejos), TypeError, 'sin el estado, error');
});

test('riñón con 7 días de entreno, de 62 a 80 kg: energía y proteína dentro de los límites duros (C-NUT-SEG-8)', () => {
  const nutricion = { comidas: 4, renal: true };
  const antes = E.objetivosDiarios(perfil({ dias: 7, renal: true }));
  const ahora = E.objetivosDiarios(perfil({ dias: 7, renal: true, peso: 80 }));
  assert.equal(ahora.tolerancia.energia, 'suelo');
  assert.equal(ahora.tolerancia.proteina, 'techo');
  const menu = M.montarSemana({ objetivo: antes, nutricion, semana: '2026-W50' });
  const r = M.ajustarRaciones(menu, estadoCon(nutricion), ahora);
  assert.deepEqual(huecos(r.menu), huecos(menu), 'mismos platos');
  assert.ok(r.menu.seg.includes('renal'));
  const p = M.preferencias(estadoCon(nutricion), ahora);
  const { sueloK, techoP } = M.limitesDuros(ahora);
  for (const d of r.menu.dias) {
    const v = M.desvio(M.resumenDia(d, p), ahora);
    assert.ok(v.k >= sueloK - 0.005, `energía por encima del suelo duro: ${JSON.stringify(v)}`);
    assert.ok(v.p <= techoP + 0.005, `proteína por debajo del techo duro: ${JSON.stringify(v)}`);
    for (const cm of Object.values(d)) for (const x of cm.platos) assert.ok(x.f >= 0.3 && x.f <= 1.8);
  }
  // Y como un menú nuevo con ese objetivo: los días que no cuadran del todo se cuentan.
  const nuevo = M.montarSemana({ objetivo: ahora, nutricion, semana: '2026-W50' });
  const fueraNuevo = nuevo.dias.filter(d => !M.dentro(M.resumenDia(d, p), ahora)).length;
  assert.ok(r.fuera <= Math.max(fueraNuevo, 2), `ajustar no queda mucho peor que montar de nuevo: ${r.fuera} frente a ${fueraNuevo}`);
});

test('menor de 48 kg con 6 días de entreno: al ajustar, la energía nunca baja del objetivo (suelo duro del 0 %)', () => {
  const nutricion = { comidas: 4 };
  const antes = E.objetivosDiarios(perfil({ edad: 16, peso: 45, altura: 160, dias: 6 }));
  const ahora = E.objetivosDiarios(perfil({ edad: 16, peso: 48, altura: 160, dias: 6 }));
  assert.ok(ahora.seguridad.motivos.includes('menor'));
  assert.equal(ahora.tolerancia.energia, 'suelo');
  assert.equal(M.limitesDuros(ahora).sueloK, 0);
  assert.equal(M.limitesDuros(ahora).techoP, Infinity, 'fuera del riñón no hay techo duro de proteína');
  const menu = M.montarSemana({ objetivo: antes, nutricion, semana: '2026-W50' });
  const r = M.ajustarRaciones(menu, estadoCon(nutricion), ahora);
  assert.deepEqual(huecos(r.menu), huecos(menu), 'mismos platos');
  const p = M.preferencias(estadoCon(nutricion), ahora);
  for (const d of r.menu.dias) {
    const v = M.desvio(M.resumenDia(d, p), ahora);
    assert.ok(v.k >= -0.005, `energía por encima del objetivo: ${JSON.stringify(v)}`);
  }
  for (const a of r.menu.avisos || []) assert.doesNotMatch(a.texto, /riñón/);
});

test('los avisos del riñón (y el de «Para cubrir tu energía…») con TCA no llevan cifras ni hablan de energía o proteína', () => {
  const CIFRAS = /\d[\d.,]*\s*(kcal|g\b|kg\b|ml\b|l\b|litros?|gramos|calor)|\bIMC\b|\d+,\d|energía|proteína/i;
  const casos = [
    { renal: true, dias: 7, peso: 80 }, { renal: true, dias: 2, peso: 45, altura: 170 }, { renal: true, dias: 2 },
    { edad: 16, peso: 48, altura: 160, dias: 6 },
  ];
  for (const x of casos) {
    const obj = E.objetivosDiarios(perfil({ ...x, tca: true }));
    assert.equal(obj.ocultarCifras, true);
    const menu = M.montarSemana({ objetivo: obj, nutricion: { comidas: 4, renal: x.renal }, semana: '2026-W50' });
    for (const a of menu.avisos || []) if (a.tipo !== 'seguridad' || !/^Por /.test(a.texto)) assert.doesNotMatch(a.texto, CIFRAS, a.texto);
  }
});
