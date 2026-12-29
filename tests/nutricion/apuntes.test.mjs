// Nutrición · «Otras cosas» de la lista de la compra (C-NUT-COMPRA-4): normalizador y lógica de apuntes.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modulo } from '../ayuda/comun.mjs';

const A = await import(modulo('js/areas/nutricion/apuntes.js'));
const F = await import(modulo('js/areas/nutricion/forma.js'));
const base = () => ({ ...F.nutricionVacia(), activo: true });

test('apuntar: limpia el texto, no admite vacíos ni repetidos (sin mirar mayúsculas ni espacios) y para en 60', () => {
  const n = base();
  assert.deepEqual(A.apuntar(n, '   ', '2026-W50'), { r: 'vacio' });
  assert.equal(n.compraExtra, undefined);
  assert.deepEqual(A.apuntar(n, '  Papel   de\tcocina ', '2026-W50'), { r: 'ok', t: 'Papel de cocina' });
  assert.equal(n.compraExtra.length, 1);
  assert.match(n.compraExtra[0].id, /^[a-z0-9]{1,12}$/);
  assert.deepEqual(A.apuntar(n, 'PAPEL DE  COCINA', '2026-W50'), { r: 'repetido', t: 'Papel de cocina' });
  assert.equal(n.compraExtra.length, 1);
  const largo = A.apuntar(n, 'x'.repeat(200), '2026-W50');
  assert.equal(largo.t.length, A.LARGO_APUNTE);
  for (let i = 0; n.compraExtra.length < A.MAX_APUNTES; i++) A.apuntar(n, `cosa ${i}`, '2026-W50');
  assert.deepEqual(A.apuntar(n, 'una más', '2026-W50'), { r: 'lleno' });
  assert.equal(new Set(n.compraExtra.map(x => x.id)).size, A.MAX_APUNTES, 'ids únicos');
});

test('tachar, quitar y desmarcar; lo tachado solo vale su semana y lo no tachado pasa a la siguiente', () => {
  const n = base();
  A.apuntar(n, 'Detergente', '2026-W50'); A.apuntar(n, '2 l de leche', '2026-W50');
  const [d, l] = n.compraExtra;
  assert.equal(A.tacharApunte(n, d.id, true, '2026-W50'), true);
  assert.deepEqual(A.apuntesDe(n, '2026-W50').map(x => [x.t, x.on]), [['Detergente', true], ['2 l de leche', false]]);
  // Volver a apuntar algo tachado lo destacha.
  assert.deepEqual(A.apuntar(n, 'detergente', '2026-W50'), { r: 'otraVez', t: 'Detergente' });
  assert.equal(A.apuntesDe(n, '2026-W50')[0].on, false);
  A.tacharApunte(n, d.id, true, '2026-W50');
  // Semana nueva del menú: lo tachado desaparece, lo pendiente sigue (y se limpia al tocar la lista).
  assert.deepEqual(A.apuntesDe(n, '2026-W51').map(x => x.t), ['2 l de leche']);
  A.apuntar(n, 'Detergente', '2026-W51');
  assert.deepEqual(n.compraExtra.map(x => [x.t, !!x.hecho]), [['2 l de leche', false], ['Detergente', false]]);
  // Desmarcar todo: se queda todo, sin tachar.
  A.tacharApunte(n, l.id, true, '2026-W51');
  A.desmarcarApuntes(n, '2026-W51');
  assert.ok(n.compraExtra.every(x => !x.hecho));
  // Quitar
  assert.equal(A.quitarApunte(n, l.id, '2026-W51'), '2 l de leche');
  assert.equal(A.quitarApunte(n, 'noexiste', '2026-W51'), null);
  A.quitarApunte(n, n.compraExtra[0].id, '2026-W51');
  assert.equal('compraExtra' in n, false, 'sin nada, el campo se quita');
  assert.equal(A.tacharApunte(n, 'noexiste', true, '2026-W51'), false);
});

test('normalizador: lo apuntado pasa limpio; lo raro, repetido o de más se quita; sin nada no aparece', () => {
  const n = F.normalizarNutricion({ ...base(), compraExtra: [
    { id: 'a1', t: '  Papel\u0000 de cocina ', hecho: '2026-W50' },
    { id: 'a2', t: 'papel de cocina' },          // repetido
    { id: 'a1', t: 'Otra' },                     // id repetido
    { id: 'MAL', t: 'Id raro' },
    { id: 'a3', t: '' },
    { id: 'a4', t: 42 },
    { id: 'a5', t: '<script>alert(1)</script>', hecho: 'ayer' },
    'suelto', null,
  ] });
  // Sin menú, lo tachado ya se compró: fuera (y ya no choca con los que venían detrás). Un «hecho» que no es una
  // semana cuenta como sin tachar.
  assert.deepEqual(n.compraExtra, [{ id: 'a2', t: 'papel de cocina' }, { id: 'a1', t: 'Otra' }, { id: 'a5', t: '<script>alert(1)</script>' }]);
  const conMenu = F.normalizarNutricion({ ...base(), compraExtra: [{ id: 'a1', t: 'Papel de cocina' }, { id: 'a2', t: 'papel  de cocina' }, { id: 'a1', t: 'Otra' }] }).compraExtra;
  assert.deepEqual(conMenu, [{ id: 'a1', t: 'Papel de cocina' }], 'repetidas e ids repetidos fuera');
  assert.equal('compraExtra' in F.normalizarNutricion({ ...base(), compraExtra: 'papel' }), false);
  assert.equal('compraExtra' in F.normalizarNutricion({ ...base(), compraExtra: [] }), false);
  assert.equal('compraExtra' in F.normalizarNutricion(base()), false);
  const muchos = Array.from({ length: 90 }, (_, i) => ({ id: `x${i}`, t: `cosa ${i}`.padEnd(100, '!') }));
  const m = F.normalizarNutricion({ ...base(), compraExtra: muchos }).compraExtra;
  assert.equal(m.length, A.MAX_APUNTES);
  assert.ok(m.every(x => x.t.length <= A.LARGO_APUNTE));
});

test('normalizador: lo tachado otra semana que la del menú guardado se borra; lo de esa semana y lo pendiente se quedan', () => {
  const nu = F.nutricionVacia();
  const M0 = F.normalizarNutricion({ ...nu, menu: null });
  assert.equal(M0.menu, null);
  const A2 = A.normalizarApuntes([
    { id: 'a1', t: 'Detergente', hecho: '2026-W49' },
    { id: 'a2', t: 'detergente' },               // ya no choca con el tachado viejo
    { id: 'a3', t: 'Pilas', hecho: '2026-W50' },
    { id: 'a4', t: 'Leche' },
  ], '2026-W50');
  assert.deepEqual(A2, [{ id: 'a2', t: 'detergente' }, { id: 'a3', t: 'Pilas', hecho: '2026-W50' }, { id: 'a4', t: 'Leche' }]);
  assert.deepEqual(A.normalizarApuntes([{ id: 'a1', t: 'x', hecho: '2026-W49' }], null), []);
  assert.deepEqual(A.limpiarApunte('\u200B\uFEFF \u2060'), '', 'solo invisibles: vacío');
});

test('restaurar («Deshacer» tras quitar): vuelve a su sitio con su id y su tachado, sin duplicar y con el tope', () => {
  const W = '2026-W50';
  const n = base();
  n.compraExtra = [{ id: 'a1', t: 'Papel' }, { id: 'a2', t: 'Detergente', hecho: W }, { id: 'a3', t: 'Pilas' }];
  assert.equal(A.quitarApunte(n, 'a2', W), 'Detergente');
  assert.deepEqual(A.restaurarApunte(n, { id: 'a2', t: 'Detergente', hecho: W }, 1, W), { r: 'ok', id: 'a2', i: 1 });
  assert.deepEqual(n.compraExtra, [{ id: 'a1', t: 'Papel' }, { id: 'a2', t: 'Detergente', hecho: W }, { id: 'a3', t: 'Pilas' }]);
  // Ya está (doble «Deshacer»): no se toca
  assert.deepEqual(A.restaurarApunte(n, { id: 'a2', t: 'Detergente', hecho: W }, 1, W), { r: 'ya', id: 'a2' });
  assert.equal(n.compraExtra.length, 3);
  // Mientras tanto se apuntó lo mismo (sin mirar mayúsculas): no se duplica
  A.quitarApunte(n, 'a1', W);
  A.apuntar(n, 'PAPEL', W);
  const r = A.restaurarApunte(n, { id: 'a1', t: 'Papel' }, 0, W);
  assert.equal(r.r, 'repetido'); assert.equal(r.t, 'PAPEL');
  assert.equal(n.compraExtra.filter(x => x.t.toLowerCase() === 'papel').length, 1);
  // Lo tachado otra semana ya se compró: no vuelve
  A.quitarApunte(n, 'a3', W);
  assert.deepEqual(A.restaurarApunte(n, { id: 'a3', t: 'Pilas', hecho: '2026-W49' }, 2, W), { r: 'vacio', caducado: true });
  assert.ok(!n.compraExtra.some(x => x.id === 'a3'));
  // Sitio más allá del final: al final
  assert.deepEqual(A.restaurarApunte(n, { id: 'a3', t: 'Pilas' }, 9, W), { r: 'ok', id: 'a3', i: 2 });
  assert.deepEqual(n.compraExtra.at(-1), { id: 'a3', t: 'Pilas' });
  // Texto e id pasan por las reglas del normalizador
  A.quitarApunte(n, 'a3', W);
  const raro = A.restaurarApunte(n, { id: 'MAL ID', t: '  Pilas\u200B ' }, 0, W);
  assert.equal(raro.r, 'ok'); assert.match(raro.id, /^[a-z0-9]{1,12}$/);
  assert.equal(n.compraExtra[0].t, 'Pilas');
  assert.deepEqual(A.restaurarApunte(n, { id: 'zz', t: ' \u200B ' }, 0, W), { r: 'vacio' });
  assert.deepEqual(A.normalizarApuntes(n.compraExtra, W), n.compraExtra, 'lo restaurado ya está normalizado');
  // Tope de 60
  const lleno = base();
  lleno.compraExtra = Array.from({ length: A.MAX_APUNTES }, (_, k) => ({ id: 'b' + k, t: 'Cosa ' + k }));
  assert.deepEqual(A.restaurarApunte(lleno, { id: 'c1', t: 'Otra' }, 0, W), { r: 'lleno' });
  assert.equal(lleno.compraExtra.length, A.MAX_APUNTES);
});
