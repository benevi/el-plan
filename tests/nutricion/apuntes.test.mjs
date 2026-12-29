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
  assert.deepEqual(n.compraExtra, [{ id: 'a1', t: 'Papel de cocina', hecho: '2026-W50' }, { id: 'a5', t: '<script>alert(1)</script>' }]);
  assert.equal('compraExtra' in F.normalizarNutricion({ ...base(), compraExtra: 'papel' }), false);
  assert.equal('compraExtra' in F.normalizarNutricion({ ...base(), compraExtra: [] }), false);
  assert.equal('compraExtra' in F.normalizarNutricion(base()), false);
  const muchos = Array.from({ length: 90 }, (_, i) => ({ id: `x${i}`, t: `cosa ${i}`.padEnd(100, '!') }));
  const m = F.normalizarNutricion({ ...base(), compraExtra: muchos }).compraExtra;
  assert.equal(m.length, A.MAX_APUNTES);
  assert.ok(m.every(x => x.t.length <= A.LARGO_APUNTE));
});
