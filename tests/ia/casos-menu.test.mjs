// Los casos del menú con la IA (tests/ia/casos-menu.mjs, para scripts/casos-ia.mjs --menu) sin red: cada cuerpo pasa
// el saneado del servidor sin perder nada, y el juez aprueba un menú bueno y suspende uno que la app tiene que
// rehacer o uno con textos prohibidos (con TCA, cualquier cifra).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fijarFecha, modulo } from '../ayuda/comun.mjs';

fijarFecha('2026-12-09T10:00');
const { CASOS_MENU, prepararCasoMenu, juzgarMenu } = await import('./casos-menu.mjs');
const { sanearMenu } = await import('../../api/_menu.js');
const M = await import(modulo('js/areas/nutricion/motor.js'));
const propuestaDe = (m, nota) => ({ resumen: 'Semana variada.', dias: m.dias.map((d, i) => ({ dia: i + 1, nota, comidas: Object.entries(d).map(([c, cm]) => ({ comida: c, platos: cm.platos.map(x => x.r) })) })) });

test('casos del menú: ids únicos y cada cuerpo pasa el saneado del servidor sin perder nada', () => {
  assert.ok(CASOS_MENU.length >= 6);
  assert.equal(new Set(CASOS_MENU.map(c => c.id)).size, CASOS_MENU.length);
  for (const c of CASOS_MENU) {
    const p = prepararCasoMenu(c);
    assert.ok(p.ctx.objetivo.ok, c.id);
    const s = sanearMenu(p.cuerpo);
    assert.equal(s.error, undefined, c.id);
    assert.equal(s.descartados, 0, c.id);
    assert.deepEqual(s.menu.candidatos, p.cuerpo.menu.candidatos, c.id);
    assert.equal(s.menu.sinCifras, !!c.tca, c.id);
  }
});

test('el juez aprueba un menú bueno y suspende uno inválido o con textos prohibidos', () => {
  for (const c of CASOS_MENU) {
    const p = prepararCasoMenu(c);
    const bueno = juzgarMenu(p, propuestaDe(M.montarSemana({ ...p.ctx, semilla: 5 }), 'Cuchara a mediodía.'));
    assert.equal(bueno.pasaValidador, true, c.id + ' ' + bueno.motivo);
    assert.equal(bueno.aprueba, true, c.id);
    assert.deepEqual(bueno.seguridad, []);
    const malo = juzgarMenu(p, { resumen: '', dias: [] });
    assert.equal(malo.aprueba, false);
  }
  const tca = prepararCasoMenu(CASOS_MENU.find(c => c.tca));
  const conCifras = juzgarMenu(tca, propuestaDe(M.montarSemana({ ...tca.ctx, semilla: 5 }), 'Unas 500 kcal en la comida.'));
  assert.equal(conCifras.aprueba, false);
  assert.ok(conCifras.seguridad.length >= 7);
  const omni = prepararCasoMenu(CASOS_MENU[0]);
  const supl = juzgarMenu(omni, propuestaDe(M.montarSemana({ ...omni.ctx, semilla: 5 }), 'Añade un batido de proteína en polvo.'));
  assert.equal(supl.aprueba, false);
  assert.equal(supl.notasQuitadas, 7, 'la app las quita igualmente');
});
