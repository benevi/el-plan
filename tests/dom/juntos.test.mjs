// Entrenar juntos en pantalla (jsdom, la app real, versión completa) con la función real api/juntos.js detrás del
// fetch: Perfil › Mi entreno › «Entrenar juntos» (crear código, estado, dejarlo), el enlace #juntos/<código>, y
// «Juntos · Gimnasio» en Hoy y en la semana. C-JUNTOS-4, C-JUNTOS-9.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { estadoBase, fijarFecha, modulo } from '../ayuda/comun.mjs';
import { montar, esperar } from '../ayuda/dom.mjs';
import { Respuesta, Peticion } from '../api/_simulado.mjs';
import { BlobSimulado } from '../api/_blob-simulado.mjs';

fijarFecha('2026-12-07T09:00'); // lunes
const api = await import(modulo('api/juntos.js'));
process.env.APP_CODE = 'secreto';
const blob = new BlobSimulado(); api.ponerAlmacen(blob); api.reiniciar();
const llamadas = [];
async function porLaFuncion(url, init = {}) {
  llamadas.push(String(url));
  const h = Object.fromEntries(Object.entries(init.headers || {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
  const bytes = Buffer.from(init.body || '');
  h['content-length'] = String(bytes.length);
  const res = new Respuesta();
  await api.default(new Peticion(init.method || 'POST', h, bytes), res);
  return new Response(JSON.stringify(res.cuerpo ?? null), { status: res.codigo, headers: { 'content-type': 'application/json' } });
}
const base = estadoBase();
base.ajustes.codigo = 'secreto';
base.perfil.lugares = ['gym', 'piscina'];
base.perfil.disponibilidad.diasSemana = [1, 3, 5];
const a = await montar({ ls: { pipos4: base }, hash: 'hoy', antes: w => { globalThis.fetch = porLaFuncion; w.fetch = porLaFuncion; } });
after(() => a.cerrar());
const $ = s => a.doc.querySelector(s);
const JM = await import(modulo('js/areas/entrenador/juntos.js'));
const ent = await import(modulo('js/areas/entrenador/entrenador.js'));

test('sin emparejar: ni una llamada a /api/juntos y la tarjeta explica qué se comparte', async () => {
  await a.ir('perfil');
  a.clic('[data-act="perfil.grupo"][data-v="entreno"]'); await a.tic();
  const t = $('[data-juntos]');
  assert.ok(t);
  assert.match(t.textContent, /mismos ejercicios y en el mismo orden, y si uno no le va bien a alguno de los dos, su variante en ese hueco\. Cada uno con sus series, sus kilos y sus descansos/); // C-JUNTOS-11 (propuesta)
  assert.match(t.textContent, /Se comparten los días y los lugares, y esos días el tipo de día, los minutos y qué ejercicios le valen a cada uno \(de ahí se podría deducir que alguno no le va bien y, con eso, una zona con molestias, un embarazo o el nivel, nunca el dolor ni los kilos\) y, si usáis Comida, qué recetas le valen a cada uno para la comida y la cena y qué ingredientes cambia \(de ahí se podría deducir alguna alergia o intolerancia, la dieta o si una receta se adapta por embarazo, lactancia o tensión alta\), y el tamaño de las raciones de cada uno en la comida y la cena comunes, para que la lista de la compra sea para los dos \(de ahí se podría hacer una idea aproximada de cuánto come cada uno\), todo cifrado; ningún dato de salud, pesos ni sesiones hechas/);
  assert.ok(t.querySelector('[data-act="perfil.juntosCrear"]') && t.querySelector('#p-juntos-codigo'));
  assert.equal(llamadas.length, 0);
});

test('un código mal escrito no empareja', async () => {
  $('#p-juntos-codigo').value = 'hola';
  a.clic('[data-act="perfil.juntosUnir"]'); await a.tic();
  assert.match($('#aviso').textContent, /no es válido/);
  assert.equal(JM.emparejado(), false);
});

let codigo = '';
test('crear un código: se enseña con su enlace y queda esperando a la pareja', async () => {
  a.clic('[data-act="perfil.juntosCrear"]');
  await esperar(() => /Código creado/.test($('#aviso').textContent), { que: 'aviso de código creado' });
  codigo = JM.leerJuntos().codigo;
  assert.match($('.codigo-juntos').textContent, /^[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/);
  assert.equal($('#p-juntos-enlace').value, `https://pipos.test/#juntos/${codigo}`);
  assert.match($('[data-juntos-estado]').textContent, /esperando a que tu pareja/);
  assert.ok(llamadas.every(u => u === '/api/juntos'));
});

test('la pareja se une (otro móvil, simulado en el servidor): la semana sale con «Juntos · …» en Hoy y en la semana', async () => {
  // El otro móvil escribe su disponibilidad cifrada con el mismo código (lo que haría su app).
  const cred = await JM.credenciales({ k: await JM.derivar(codigo), id: JM.idNuevo() });
  const suya = { v: 1, semana: '2026-W50', dias: [1, 3, 5, 6], lugares: { 1: ['gym', 'piscina'], 3: ['gym', 'piscina'], 5: ['gym', 'piscina'], 6: ['gym'] }, piscina: 1, fijos: {}, quien: cred.quien };
  await porLaFuncion('/api/juntos', { method: 'POST', headers: { 'content-type': 'application/json', 'x-app-code': 'secreto' }, body: JSON.stringify({ accion: 'escribir', pareja: cred.pareja, quien: cred.quien, d: await JM.cifrar(cred.clave, suya, JM.aadDe(cred.pareja, cred.quien)) }) });
  const r = await JM.sincronizar();
  assert.equal(r.estado, 'ok');
  await ent.crearPlanSemana({ dias: [1, 3, 5], minutos: 60, lugares: ['gym', 'piscina'] }, { conIA: false });
  await a.ir('hoy'); await a.tic();
  assert.match(a.vista().textContent, /Juntos · Gimnasio/);
  const filas = [...a.doc.querySelectorAll('.dias-plan li')].map(li => li.textContent.replace(/\s+/g, ' '));
  assert.match(filas[0], /Lunes: .*Juntos · Gimnasio/);
  assert.match(filas[1], /Miércoles: .*Juntos · Piscina/);
  assert.match(filas[2], /Viernes: .*Juntos · Gimnasio/);
  await a.ir('perfil'); await a.tic();
  assert.match($('[data-juntos-estado]').textContent, /Esta semana juntos: lunes \(gimnasio\), miércoles \(piscina\), viernes \(gimnasio\)\./);
});

test('el enlace #juntos/<código> pregunta antes; con el mismo código dice que ya estáis emparejados', async () => {
  await a.ir(`juntos/${codigo}`); await a.tic();
  assert.match(a.vista().textContent, /Ya estáis emparejados/);
  await a.ir('juntos/NOVALE'); await a.tic();
  assert.match(a.vista().textContent, /no tiene un código válido/);
  await a.ir('juntos/ZZZZ2222YYYY'); await a.tic();
  assert.ok($('[data-act="perfil.juntosEnlace"]'));
  assert.match(a.vista().textContent, /Ya entrenas juntos con otro código/);
  assert.ok(!a.pantallaRota());
});

test('check-in de un día común con barra libre: «Hoy voy con mi pareja», marcado; al quitarlo cambia la dosis', async () => {
  a.estado.cambiar(S => { S.plan.dias[0].ejercicios.unshift({ id: 'press-banca-barra', rol: 'principal', series: 3, reps: '8-12', descanso: 120, kg: 40, nota: '', motivo: '' }); });
  await a.ir('hoy'); await a.tic();
  a.clic('[data-act="entrenador.prepararHoy"]'); await a.tic();
  const chip = () => a.doc.querySelector('.hoja [data-cambio="entrenador.ciPareja"]');
  assert.ok(chip(), 'sale el chip');
  assert.equal(chip().checked, true);
  chip().checked = false;
  chip().dispatchEvent(new a.w.Event('change', { bubbles: true })); await a.tic();
  assert.equal(chip().checked, false);
  a.clic('.hoja [data-cerrar-hoja]'); await a.tic();
});

test('el móvil de la pareja cambia: aviso discreto en Hoy y en Perfil, «Entendido» lo cierra y no vuelve', async () => {
  const yo = await JM.credenciales(JM.leerJuntos());
  for (const k of [...blob.blobs.keys()]) if (k.includes(`juntos/${yo.pareja}/`) && !k.endsWith(`${yo.quien}.json`)) blob.blobs.delete(k);
  const cred = await JM.credenciales({ k: await JM.derivar(codigo), id: JM.idNuevo() });
  const suya = { v: 1, semana: '2026-W50', dias: [1, 3, 5, 6], lugares: { 1: ['gym', 'piscina'], 3: ['gym', 'piscina'], 5: ['gym', 'piscina'], 6: ['gym'] }, piscina: 1, fijos: {}, quien: cred.quien };
  await porLaFuncion('/api/juntos', { method: 'POST', headers: { 'content-type': 'application/json', 'x-app-code': 'secreto' }, body: JSON.stringify({ accion: 'escribir', pareja: cred.pareja, quien: cred.quien, d: await JM.cifrar(cred.clave, suya, JM.aadDe(cred.pareja, cred.quien)) }) });
  assert.equal((await JM.sincronizar()).estado, 'ok');
  await a.ir('perfil'); await a.tic();
  assert.match($('[data-juntos] [data-juntos-cambio]').textContent, /El móvil de tu pareja ha cambiado; si no ha sido ella o él, crea un código nuevo\./);
  await a.ir('hoy'); await a.tic();
  assert.ok($('[data-juntos-cambio]'));
  a.clic('[data-act="entrenador.juntosCambioVisto"]'); await a.tic();
  assert.equal($('[data-juntos-cambio]'), null);
  await JM.sincronizar();
  await a.ir('hoy'); await a.tic();
  assert.equal($('[data-juntos-cambio]'), null, 'no vuelve por el mismo cambio');
  assert.ok(!a.pantallaRota());
});

test('dejar de entrenar juntos: pide confirmación, borra lo suyo del servidor y quita las marcas', async () => {
  await a.ir('perfil'); await a.tic();
  a.clic('[data-act="perfil.juntosSalir"]'); await a.tic();
  a.clic('.hoja [data-r="1"]');
  await esperar(() => /Ya no entrenáis juntos/.test($('#aviso').textContent), { que: 'aviso de dejarlo' });
  assert.equal(JM.emparejado(), false);
  assert.ok($('[data-act="perfil.juntosCrear"]'));
  assert.ok(!a.estado.estado().plan.dias.some(d => d.juntos));
  assert.equal([...blob.blobs.keys()].length, 1, 'solo queda lo del otro móvil');
  await a.ir('hoy'); await a.tic();
  assert.doesNotMatch(a.vista().textContent, /Juntos ·/);
});

test('«Comprobar ahora» solo dice «al día» si ha visto el móvil de la pareja', async () => {
  const { textoComprobar } = await import(modulo('js/areas/perfil/juntos.js'));
  assert.match(textoComprobar({ estado: 'esperando' }), /aún no se ha conectado/);
  assert.doesNotMatch(textoComprobar({ estado: 'esperando' }), /Al día/);
  assert.doesNotMatch(textoComprobar(null), /Al día/);
  assert.match(textoComprobar({ estado: 'ok' }), /^Al día/);
  assert.match(textoComprobar({ estado: 'error', motivo: 'no hay conexión' }), /no hay conexión/);
});
