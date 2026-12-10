// Entrenar juntos en el móvil (js/areas/entrenador/juntos.js) contra la función real api/juntos.js con un Blob
// simulado: dos «móviles» en el mismo proceso (cada uno con su almacén y su localStorage). Emparejar, mismo día y
// mismo sitio en los dos, solo datos cifrados en el servidor, cambio a mitad de semana, servidor caído y
// desemparejar. C-JUNTOS-2, C-JUNTOS-6, C-JUNTOS-9.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fijarFecha, modulo } from './ayuda/comun.mjs';
import { est, ent, ponerRed, AlmacenMemoria } from './ayuda/node.mjs';
import { Respuesta, Peticion } from './api/_simulado.mjs';
import { BlobSimulado } from './api/_blob-simulado.mjs';

fijarFecha('2026-12-07T09:00'); // lunes
const handler = (await import(modulo('api/juntos.js'))).default;
const { ponerAlmacen, reiniciar } = await import(modulo('api/juntos.js'));
const JM = await import(modulo('js/areas/entrenador/juntos.js'));

process.env.APP_CODE = 'secreto';
const blob = new BlobSimulado(); ponerAlmacen(blob); reiniciar();
let caido = false;
const llamadas = [];
ponerRed(true, async (url, init) => {
  llamadas.push(String(url));
  if (caido) throw new TypeError('Failed to fetch');
  const h = Object.fromEntries(Object.entries(init.headers || {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
  const bytes = Buffer.from(init.body || '');
  h['content-length'] = String(bytes.length);
  const res = new Respuesta();
  await handler(new Peticion(init.method, h, bytes), res);
  return new Response(JSON.stringify(res.cuerpo ?? null), { status: res.codigo, headers: { 'content-type': 'application/json' } });
});

// Un móvil: su pipos4 y su localStorage (donde vive 'pipos4-juntos').
function movil(dueño, perfil) {
  const pipos = new AlmacenMemoria(), local = new AlmacenMemoria();
  est.usarAlmacen(pipos); const S = est.cargar();
  S.dueño = dueño; S.ajustes.codigo = 'secreto';
  Object.assign(S.perfil, { objetivos: ['musculo', 'salud'], nivel: 1, lugares: ['gym', 'piscina'] }, perfil);
  est.guardarYa();
  return { pipos, local };
}
function usar(m) { est.guardarYa(); est.usarAlmacen(m.pipos); est.cargar(); globalThis.localStorage = m.local; }
const victor = movil('victor', { disponibilidad: { dias: 3, minutos: 60, diasSemana: [1, 3, 5] } });
const virginia = movil('virginia', { disponibilidad: { dias: 4, minutos: 45, diasSemana: [1, 3, 5, 6] } });
const lugares = () => est.estado().plan.dias.map(d => [d.diaSemana, d.lugar, !!d.juntos]);

test('sin emparejar no llama a nada', async () => {
  usar(victor);
  assert.equal(await JM.sincronizar(), null);
  assert.equal(llamadas.length, 0);
});

test('el código: 12 símbolos sin los que se confunden, y se lee con guiones, minúsculas o el enlace', () => {
  const c = JM.codigoNuevo();
  assert.match(c, /^[2-9A-HJKMNP-Z]{12}$/);
  assert.equal(JM.leerCodigo(JM.codigoBonito(c).toLowerCase()), c);
  assert.equal(JM.leerCodigo(`https://x/#juntos/${c}`), c);
  assert.equal(JM.leerCodigo('ABCD-1234'), '');
});

const CODIGO = 'ABCD2345EFGH';
test('emparejar los dos: los días que coinciden van el mismo día y en el mismo sitio', async () => {
  usar(victor);
  assert.ok(JM.emparejar(CODIGO));
  let r = await JM.sincronizar();
  assert.equal(r.estado, 'esperando');
  assert.match(JM.avisoJuntos(), /esperando a que tu pareja/);

  usar(virginia);
  JM.emparejar(JM.codigoBonito(CODIGO));
  r = await JM.sincronizar();
  assert.equal(r.estado, 'ok');
  assert.deepEqual(r.comun.dias, [{ diaSemana: 1, lugar: 'gym' }, { diaSemana: 3, lugar: 'piscina' }, { diaSemana: 5, lugar: 'gym' }]);
  await ent.crearPlanSemana({ dias: [1, 3, 5, 6], minutos: 45, lugares: ['gym', 'piscina'] }, { conIA: false });
  const deElla = lugares();

  usar(victor);
  r = await JM.sincronizar();
  assert.equal(r.estado, 'ok');
  await ent.crearPlanSemana({ dias: [1, 3, 5], minutos: 60, lugares: ['gym', 'piscina'] }, { conIA: false });
  const deEl = lugares();
  assert.deepEqual(deEl, [[1, 'gym', true], [3, 'piscina', true], [5, 'gym', true]]);
  assert.deepEqual(deElla.filter(d => d[2]), deEl, 'los mismos días y sitios en los dos móviles');
  assert.deepEqual(deElla.find(d => d[0] === 6).slice(2), [false], 'el día de más, por su cuenta');
});

test('en el servidor solo hay texto cifrado: ni días, ni lugares, ni nombres', () => {
  assert.equal(blob.blobs.size, 2);
  for (const [k, v] of blob.blobs) {
    assert.ok(!/victor|virginia|ABCD/i.test(k));
    const t = v.bytes.toString('utf8');
    assert.ok(!/gym|piscina|dias|victor|virginia|epilepsia/i.test(JSON.parse(t).d) && /^\{"d":"[A-Za-z0-9_-]+","t":\d+\}$/.test(t));
  }
});

test('C-JUNTOS-6: a mitad de semana ella cambia de días; el plan de él se ajusta sin tocar lo hecho', async () => {
  fijarFecha('2026-12-09T08:00'); // miércoles
  usar(virginia);
  JM.apuntarPedida([3, 6], ['gym']); // ahora el miércoles solo puede gimnasio y el viernes no va
  const r = await JM.sincronizar({ ajustar: false });
  assert.equal(r.estado, 'ok');
  usar(victor);
  const r2 = await JM.sincronizar();
  assert.deepEqual(r2.comun.dias, [{ diaSemana: 3, lugar: 'gym' }]);
  assert.match(r2.cambio, /miércoles en gimnasio/);
  assert.match(r2.cambio, /El viernes ya no coincide con tu pareja/);
  const l = lugares();
  assert.deepEqual(l.find(d => d[0] === 3), [3, 'gym', true]);
  assert.deepEqual(l.find(d => d[0] === 5), [5, 'gym', false]);
  const d3 = est.estado().plan.dias.find(d => d.diaSemana === 3);
  assert.ok(d3.calentamiento.length && d3.vuelta.length && d3.ejercicios.some(x => x.rol === 'cardio'));
});

test('servidor caído: sigue con su plan y la última semana común, con un aviso discreto', async () => {
  caido = true;
  usar(victor);
  const antes = lugares();
  const r = await JM.sincronizar();
  assert.equal(r.estado, 'error');
  assert.deepEqual(lugares(), antes);
  assert.match(JM.avisoJuntos(), /^No he podido hablar con el móvil de tu pareja: /);
  assert.ok(JM.comunActual());
  caido = false;
});

test('desemparejar: borra lo suyo, quita las marcas, y la pareja lo ve', async () => {
  usar(victor);
  await JM.desemparejar();
  assert.equal(JM.emparejado(), false);
  assert.ok(!est.estado().plan.dias.some(d => d.juntos));
  assert.equal(blob.blobs.size, 1);
  usar(virginia);
  const r = await JM.sincronizar();
  assert.equal(r.estado, 'salio');
  assert.match(JM.avisoJuntos(), /ha dejado de entrenar juntos/);
});
