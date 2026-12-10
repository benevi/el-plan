// El menú para los dos en pantalla (jsdom, la app real, versión completa) con la función real api/juntos.js detrás
// del fetch y el otro móvil simulado escribiendo su documento cifrado (docs/nutricion.md, C-NUT-JUNTOS-*):
// sin emparejar no se ve nada; emparejados, la comida y la cena comunes con su marca y la línea discreta; lo que se
// publica (sin salud ni cifras); desactivarlo y volverlo a activar; un rechazo de la pareja (cada uno con su menú) y
// dejar de entrenar juntos.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { estadoBase, fijarFecha, modulo } from '../ayuda/comun.mjs';
import { montar, esperar } from '../ayuda/dom.mjs';
import { Respuesta, Peticion } from '../api/_simulado.mjs';
import { BlobSimulado } from '../api/_blob-simulado.mjs';

const reloj = fijarFecha('2026-12-09T13:30'); // miércoles, semana 2026-W50
const SEMANA = '2026-W50';
const api = await import(modulo('api/juntos.js'));
process.env.APP_CODE = 'secreto';
const blob = new BlobSimulado(); api.ponerAlmacen(blob); api.reiniciar();
// La IA del menú: sin responder (sin red) hasta que una prueba la encienda; entonces elige entre los candidatos que
// le llegan (un menú de reglas con otra semilla, solo con ellos).
let iaEncendida = false;
const pedidasIA = [];
const sse = o => 'data: ' + JSON.stringify(o) + '\n\n';
function laIA(init) {
  const cuerpo = JSON.parse(init.body || '{}');
  pedidasIA.push(cuerpo);
  const ids = new Set(cuerpo.menu.candidatos.filter(x => x.c.includes('comida') || x.c.includes('cena')).map(x => x.id));
  const ctx = IA.contextoMenu(S(), { semana: SEMANA, comunes: [...ids] });
  const m = M.montarSemana({ ...ctx, semilla: 77 });
  const fin = { menu: { resumen: 'Semana de cuchara al mediodía.', dias: m.dias.map((d, i) => ({ dia: i + 1, nota: 'Hoy, cuchara.', comidas: Object.entries(d).map(([c, cm]) => ({ comida: c, platos: cm.platos.map(x => x.r) })) })) } };
  return new Response(sse({ t: 'inicio', modo: 'menu' }) + sse({ t: 'fin', ...fin }), { status: 200, headers: { 'content-type': 'text/event-stream' } });
}
async function porLaFuncion(url, init = {}) {
  const u = String(url && url.url ? url.url : url);
  if (iaEncendida && /\/api\/entrenador$/.test(u)) return laIA(init);
  if (u !== '/api/juntos') throw new TypeError('sin red en la prueba'); // la IA no responde: el menú, por reglas
  const h = Object.fromEntries(Object.entries(init.headers || {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
  const bytes = Buffer.from(init.body || '');
  h['content-length'] = String(bytes.length);
  const res = new Respuesta();
  await api.default(new Peticion(init.method || 'POST', h, bytes), res);
  return new Response(JSON.stringify(res.cuerpo ?? null), { status: res.codigo, headers: { 'content-type': 'application/json' } });
}
const base = estadoBase();
base.ajustes.codigo = 'secreto';
base.perfil.datos = { sexo: 'h', altura: 180, nacimiento: '1986' };
base.perfil.objetivos = ['musculo'];
base.medidas = [{ fecha: '2026-12-01', peso: 81 }];
base.nutricion = { v: 1, activo: true, comidas: 4, dieta: 'omnivora', sinLactosa: false, alergias: [], evitar: [], gustos: {}, semilla: 0, recientes: [], menu: null };
const a = await montar({ ls: { pipos4: base }, hash: 'hoy', antes: async w => {
  (await import(modulo('js/modo.js'))).usarModo('completo');
  globalThis.fetch = porLaFuncion; w.fetch = porLaFuncion;
} });
after(() => { reloj.restaurar(); a.cerrar(); });
const $ = s => a.doc.querySelector(s);
const $$ = s => [...a.doc.querySelectorAll(s)];
const JM = await import(modulo('js/areas/entrenador/juntos.js'));
const NJ = await import(modulo('js/areas/nutricion/juntos.js'));
const C = await import(modulo('js/areas/nutricion/comun.js'));
const M = await import(modulo('js/areas/nutricion/motor.js'));
const R = await import(modulo('js/areas/nutricion/recetario.js'));
const IA = await import(modulo('js/areas/nutricion/ia.js'));
const confirmarHoja = async () => { await esperar(() => $('.hoja [data-r="1"]')); a.clic('.hoja [data-r="1"]'); await a.tic(); };
const S = () => a.estado.estado();
const menu = () => S().nutricion.menu;
const principales = m => m.dias.map(d => `${d.comida.platos.map(x => x.r)}|${d.cena.platos.map(x => x.r)}`);

// La pareja (otro móvil): sin huevo ni marisco, escribe su documento cifrado con el mismo código.
const SUS_PREFS = M.preferencias({ comidas: 4, alergias: ['huevo', 'crustaceos', 'moluscos'] }, {});
let cred = null;
async function escribeLaPareja(extra = {}) {
  const menuSuyo = C.publicacion({ semana: SEMANA, ids: C.idsPublicables(SUS_PREFS), ...extra });
  const doc = { v: 1, semana: SEMANA, dias: [1, 3, 5], lugares: { 1: ['gym'], 3: ['gym'], 5: ['gym'] }, piscina: 0, fijos: {}, quien: cred.quien, menu: menuSuyo };
  await porLaFuncion('/api/juntos', { method: 'POST', headers: { 'content-type': 'application/json', 'x-app-code': 'secreto' }, body: JSON.stringify({ accion: 'escribir', pareja: cred.pareja, quien: cred.quien, d: await JM.cifrar(cred.clave, doc, JM.aadDe(cred.pareja, cred.quien)) }) });
  return menuSuyo;
}
// Lo que ha publicado este móvil (descifrado con la clave de la pareja, como lo haría el otro).
async function loMio() {
  const r = await porLaFuncion('/api/juntos', { method: 'POST', headers: { 'content-type': 'application/json', 'x-app-code': 'secreto' }, body: JSON.stringify({ accion: 'leer', pareja: cred.pareja, quien: cred.quien }) }).then(x => x.json());
  const d = r.docs.find(x => x.q !== cred.quien);
  return JM.descifrar(cred.clave, d.d, JM.aadDe(cred.pareja, d.q));
}

test('sin emparejar: el menú es el propio, sin línea ni marcas ni interruptor', async () => {
  await a.ir('comida');
  await esperar(() => menu() && $('.comida-lista'), { max: 8000, que: 'el menú propio' });
  assert.equal(menu().juntos, undefined);
  assert.equal($('.comida-juntos'), null);
  assert.equal($$('.comida-comun').length, 0);
  await a.ir('comida/ajustes');
  assert.equal($('[data-cambio="comida.juntos"]'), null);
});

test('emparejados: la comida y la cena, las mismas que calcula el otro móvil, con su marca y la línea discreta', async () => {
  const codigo = JM.codigoNuevo();
  assert.ok(await JM.emparejar(codigo));
  cred = await JM.credenciales({ k: await JM.derivar(codigo), id: JM.idNuevo() });
  const suyo = await escribeLaPareja();
  const r = await JM.sincronizar();
  assert.equal(r.estado, 'ok');
  await esperar(() => menu().juntos, { max: 8000, que: 'el menú común' });
  await a.ir('comida'); await a.tic();
  assert.match($('.comida-juntos').textContent, /Menú compartido con tu pareja: la comida y la cena son las mismas para los dos, cada uno con sus raciones/);
  assert.equal($$('.comida-comun').length, 2, 'la comida y la cena del día, marcadas');
  assert.match($$('.comida-comun')[0].closest('section').textContent, /Comida/);
  // Lo que ha publicado este móvil: solo sus candidatas (en códigos) y la semana; nada de salud ni cifras.
  const mio = await loMio();
  assert.deepEqual(Object.keys(mio.menu).sort(), ['ids', 'no', 'semana', 'v', 'vuelta']);
  assert.doesNotMatch(JSON.stringify(mio), /kcal|prote|peso|altura|sexo|objetivo|salud/);
  // El otro móvil llega a los mismos platos comunes con lo que tiene (simetría), y no hay nada que no pueda comer.
  const desdeElOtro = C.resolverComun(suyo, mio.menu, SEMANA, NJ.semillaPareja(JM.leerJuntos()));
  assert.equal(desdeElOtro.estado, 'ok');
  assert.deepEqual(principales(menu()), desdeElOtro.comun.platos.map(d => `${d.comida}|${d.cena}`));
  for (const d of desdeElOtro.comun.platos) for (const id of [...d.comida, ...d.cena]) assert.ok(R.adaptarReceta(R.receta(id), SUS_PREFS), `${id} no vale para la pareja`);
  // Cambiar un plato común a mano: se avisa de que el cambio es solo para este móvil y la marca se quita.
  a.clic('[data-act="comida.receta"][data-s="2.cena.0"]'); await a.tic();
  a.clic('[data-act="comida.alternativas"]'); await a.tic();
  assert.match($('.hoja-alternativas').textContent, /Es un plato común con tu pareja: si lo cambias, el cambio es solo para ti/);
  const alt = $('.hoja-alternativas [data-act="comida.cambiar"]');
  assert.ok(alt, "hay alternativas"); {
    a.clic(alt); await a.tic();
    assert.ok(menu().juntos && !C.esComun(menu(), 2, 'cena') && C.esComun(menu(), 2, 'comida'));
    await a.tic();
    assert.equal($$('.comida-comun').length, 1);
  }
});

test('desactivarlo en Ajustes vuelve al menú propio; activarlo, al común', async () => {
  for (let k = 0; k < 3 && $('.hoja'); k++) { a.clic('[data-cerrar-hoja]'); await a.tic(); }
  await a.ir('comida/ajustes');
  const casilla = $('[data-cambio="comida.juntos"]');
  assert.ok(casilla && casilla.checked);
  assert.match($('#n-juntos-ayuda').textContent, /cada uno con sus raciones/);
  casilla.checked = false; casilla.dispatchEvent(new a.w.Event('change', { bubbles: true }));
  await esperar(() => !menu().juntos, { max: 8000, que: 'el menú propio' });
  await a.ir('comida'); await a.tic();
  assert.equal($('.comida-juntos'), null);
  assert.equal($$('.comida-comun').length, 0);
  // Mientras está desactivado no se publica el menú.
  await JM.sincronizar();
  assert.equal((await loMio()).menu, undefined);
  await a.ir('comida/ajustes');
  const otra = $('[data-cambio="comida.juntos"]');
  otra.checked = true; otra.dispatchEvent(new a.w.Event('change', { bubbles: true }));
  await esperar(() => menu().juntos, { max: 8000, que: 'el menú común otra vez' });
});

test('«Otro menú» con la IA: otra vuelta para los dos, la IA elige solo entre lo común y su elección se publica', async () => {
  iaEncendida = true;
  const antes = menu().juntos.h;
  await a.ir('comida/ajustes');
  a.clic('[data-act="comida.otroMenu"]');
  await esperar(() => /cambian también para tu pareja/.test(($('.hoja') || {}).textContent || ''), { que: 'el aviso de que cambia para los dos' });
  await confirmarHoja();
  await esperar(() => menu().juntos && menu().juntos.h !== antes && menu().juntos.ia, { max: 8000, que: 'el menú común de la IA' });
  // A la IA solo le llegan, para comida y cena, los platos que valen a los dos (nada que la pareja no pueda comer).
  const c = pedidasIA.at(-1).menu.candidatos.filter(x => x.c.includes('comida') || x.c.includes('cena'));
  assert.ok(c.length > 20);
  for (const x of c) assert.ok(R.adaptarReceta(R.receta(x.id), SUS_PREFS), `${x.id} le llegó a la IA y la pareja no puede comerlo`);
  // Lo publicado: la vuelta nueva y la elección de la IA (en códigos), que el otro móvil adopta tal cual.
  await JM.sincronizar();
  const mio = (await loMio()).menu;
  assert.equal(mio.vuelta, 1);
  assert.ok(mio.ia && mio.ia.p.length === 7);
  const suyo = C.publicacion({ semana: SEMANA, ids: C.idsPublicables(SUS_PREFS) });
  const desdeElOtro = C.resolverComun(suyo, mio, SEMANA, NJ.semillaPareja(JM.leerJuntos()));
  assert.equal(desdeElOtro.comun.fuente, 'ia');
  assert.deepEqual(principales(menu()), desdeElOtro.comun.platos.map(d => `${d.comida}|${d.cena}`));
  await a.ir('comida'); await a.tic();
  assert.match($('.comida-juntos').textContent, /las mismas para los dos, elegidas por la IA/);
  iaEncendida = false;
});

test('si la pareja rechaza los platos comunes (su validador no los acepta), pasan los de reglas; y si tampoco, cada uno el suyo', async () => {
  const hIA = menu().juntos.h;
  await escribeLaPareja({ vuelta: 1, no: [hIA] });
  await JM.sincronizar();
  await esperar(() => menu().juntos && menu().juntos.h !== hIA && !menu().juntos.ia, { max: 8000, que: 'los platos comunes de reglas' });
  const hReglas = menu().juntos.h;
  await escribeLaPareja({ vuelta: 1, no: [hIA, hReglas] });
  await JM.sincronizar();
  await esperar(() => !menu().juntos, { max: 8000, que: 'el menú propio tras el rechazo' });
  await a.ir('comida'); await a.tic();
  assert.match($('.comida-juntos').textContent, /no hay un menú común que encaje con los dos|no hay bastantes platos/);
  assert.equal($$('.comida-comun').length, 0);
  // El menú propio sigue respetando lo suyo y Hoy enseña la comida del día.
  await a.ir('hoy'); await a.tic();
  assert.match(a.vista().textContent, /de hoy/);
});

test('dejar de entrenar juntos: sin línea ni interruptor, y el menú propio', async () => {
  await escribeLaPareja();
  await JM.sincronizar();
  await esperar(() => menu().juntos, { max: 8000, que: 'el menú común' });
  await JM.desemparejar();
  await esperar(() => !menu().juntos, { max: 8000, que: 'el menú propio al dejarlo' });
  await a.ir('comida'); await a.tic();
  assert.equal($('.comida-juntos'), null);
  await a.ir('comida/ajustes');
  assert.equal($('[data-cambio="comida.juntos"]'), null);
});
