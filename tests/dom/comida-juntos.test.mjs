// El menú para los dos en pantalla (jsdom, la app real, versión completa) con la función real api/juntos.js detrás
// del fetch y el otro móvil simulado escribiendo su documento cifrado (docs/nutricion.md, C-NUT-JUNTOS-*):
// sin emparejar no se ve nada; emparejados, la comida y la cena comunes con su marca y la línea discreta; lo que se
// publica (sin salud ni cifras); «las mismas para los dos» solo cuando el otro móvil sirve lo mismo; la versión para
// los dos y la variante de gusto en la receta; desactivarlo y volverlo a activar; otra vuelta; un rechazo de la pareja
// (cada uno con su menú); otra versión de la app y dejar de entrenar juntos.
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
const E = await import(modulo('js/areas/nutricion/energia.js'));
const R = await import(modulo('js/areas/nutricion/recetario.js'));
const IA = await import(modulo('js/areas/nutricion/ia.js'));
const NI = await import(modulo('js/areas/nutricion/indice.js'));
const { huella } = await import(modulo('js/reglas/juntos.js'));
const guardado = () => JSON.parse(a.w.localStorage.getItem(NJ.CLAVE_MENU_JUNTOS));
const confirmarHoja = async () => { await esperar(() => $('.hoja [data-r="1"]')); a.clic('.hoja [data-r="1"]'); await a.tic(); };
const S = () => a.estado.estado();
const menu = () => S().nutricion.menu;
const principales = m => m.dias.map(d => `${d.comida.platos.map(x => x.r)}|${d.cena.platos.map(x => x.r)}`);

// La pareja (otro móvil): sin huevo ni marisco, escribe su documento cifrado con el mismo código.
const SUS_PREFS = M.preferencias({ comidas: 4, alergias: ['huevo', 'crustaceos', 'moluscos'] }, {});
let cred = null;
const CODIGO = '6F3HKN9T6G49'; // de JM.codigoNuevo()
// Lo que publicaría el otro móvil, ya visto lo de este (filtra sus candidatas con los cambios de este; C-NUT-JUNTOS-10).
const misPrefs = () => M.preferencias({ ...S(), nutricion: { ...S().nutricion, menu: null } });
const suPublicacion = (extra = {}) => C.publicacion({ semana: SEMANA, ids: C.idsPublicables(SUS_PREFS, C.adaptacionesDe(misPrefs())), ad: C.adaptacionesDe(SUS_PREFS), gu: C.variantesDe(SUS_PREFS), ...extra });
async function escribeLaPareja(extra = {}, crudo = null) {
  const menuSuyo = crudo || suPublicacion(extra);
  const doc = { v: 1, semana: SEMANA, dias: [1, 3, 5], lugares: { 1: ['gym'], 3: ['gym'], 5: ['gym'] }, piscina: 0, fijos: {}, quien: cred.quien, menu: menuSuyo };
  await porLaFuncion('/api/juntos', { method: 'POST', headers: { 'content-type': 'application/json', 'x-app-code': 'secreto' }, body: JSON.stringify({ accion: 'escribir', pareja: cred.pareja, quien: cred.quien, d: await JM.cifrar(cred.clave, doc, JM.aadDe(cred.pareja, cred.quien)) }) });
  return menuSuyo;
}
// Espera a que no quede ninguna sincronización en marcha ni pendiente: si lo propio cambió durante una, la app hace
// otra vuelta (`otraVez`, en un setTimeout) que publica y relee. Sin esto, una de esas vueltas de la prueba anterior
// podía pisar lo que una prueba acaba de preparar.
async function calma() {
  for (let k = 0; k < 10; k++) {
    const r = await JM.sincronizar();
    await new Promise(res => setTimeout(res, 0)); await a.tic();
    if (!r || !r.otraVez) return;
  }
  throw new Error('la sincronización no se calma');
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
  // Un código fijo: de él salen la clave y la semilla de la pareja (semillaPareja), y con ellas los platos comunes.
  // Con uno nuevo en cada ejecución, cada vez salía otra semana (a veces sin semana común) y las pruebas cambiaban.
  const codigo = CODIGO;
  assert.ok(await JM.emparejar(codigo));
  cred = await JM.credenciales({ k: await JM.derivar(codigo), id: JM.idNuevo() });
  const suyo = await escribeLaPareja();
  const r = await JM.sincronizar();
  assert.equal(r.estado, 'ok');
  await esperar(() => menu().juntos, { max: 8000, que: 'el menú común' });
  // M3: el cálculo queda guardado (no se repite en cada arranque) y la línea de Hoy no espera a nada.
  const guardado = JSON.parse(a.w.localStorage.getItem(NJ.CLAVE_MENU_JUNTOS));
  assert.ok(guardado.res && guardado.res.k && guardado.res.r.estado === 'ok' && guardado.pub && guardado.pub.k);
  assert.equal(NJ.comunDeseado(S(), SEMANA, { rapido: true }).comun.huella, menu().juntos.h);
  await a.ir('comida'); await a.tic();
  // M2: mientras el otro móvil no diga que sirve el mismo menú común, no se dice que son «las mismas».
  assert.match($('.comida-juntos').textContent, /actualizando con el móvil de tu pareja/);
  await escribeLaPareja({ h: 'otrocualquiera' });
  await JM.sincronizar(); await a.tic();
  assert.match($('.comida-juntos').textContent, /actualizando con el móvil de tu pareja/);
  await escribeLaPareja({ h: menu().juntos.h });
  await JM.sincronizar();
  // Llega lo de la pareja: la línea se repinta sola.
  await esperar(() => /las mismas para los dos, cada uno con sus raciones/.test(($('.comida-juntos') || {}).textContent || ''), { que: 'la línea de «las mismas»' });
  assert.match($('.comida-juntos').textContent, /Menú compartido con tu pareja: la comida y la cena son las mismas para los dos, cada uno con sus raciones/);
  assert.equal($$('.comida-comun').length, 2, 'la comida y la cena del día, marcadas');
  assert.match($$('.comida-comun')[0].closest('section').textContent, /Comida/);
  // Lo que ha publicado este móvil: solo sus candidatas (en códigos) y la semana; nada de salud ni cifras.
  const mio = await loMio();
  assert.deepEqual(Object.keys(mio.menu).sort(), ['ad', 'gu', 'h', 'ia', 'ids', 'no', 'r', 'semana', 't', 'v', 'vuelta']);
  // C-NUT-JUNTOS-12: de las cenas en tupper, solo la máscara de 7 cifras (aquí, sin tuppers, todo ceros).
  assert.equal(mio.menu.t, '0000000');
  // C-NUT-JUNTOS-11: las raciones de los platos comunes que sirve (solo códigos y factores), las mismas que tiene.
  assert.deepEqual(Object.keys(mio.menu.r).sort(), ['f', 'h', 'v']);
  assert.deepEqual(C.leerRaciones(mio.menu.r), C.leerRaciones(C.escribirRaciones(C.racionesDe(menu()))));
  assert.equal(C.normalizarMenuJuntos(mio.menu).h, menu().juntos.h, 'publica la huella del menú común que sirve');
  assert.doesNotMatch(JSON.stringify(mio), /kcal|prote|peso|altura|sexo|objetivo|salud/);
  // El otro móvil llega a los mismos platos comunes con lo que tiene (simetría), y no hay nada que no pueda comer.
  const desdeElOtro = C.resolverComun(suyo, mio.menu, SEMANA, NJ.semillaPareja(JM.leerJuntos()));
  assert.equal(desdeElOtro.estado, 'ok');
  assert.deepEqual(principales(menu()), desdeElOtro.comun.platos.map(d => `${d.comida}|${d.cena}`));
  for (const d of desdeElOtro.comun.platos) for (const id of [...d.comida, ...d.cena]) assert.ok(R.adaptarReceta(R.receta(id), SUS_PREFS), `${id} no vale para la pareja`);
  // M4: si la pareja toma un plato común con otra variante de gusto, la receta lo dice (sin decir cuál ni por qué).
  const comunHoy = menu().dias[2].comida.platos[0].r;
  await escribeLaPareja({ h: menu().juntos.h, gu: [comunHoy] });
  await JM.sincronizar(); await a.tic();
  a.clic('[data-act="comida.receta"][data-s="2.comida.0"]'); await a.tic();
  assert.match($('.hoja').textContent, /Tu pareja lo toma con otra variante/);
  a.clic('[data-cerrar-hoja]'); await a.tic();
  a.clic('[data-act="comida.receta"][data-s="2.desayuno.0"]'); await a.tic();
  assert.doesNotMatch($('.hoja').textContent, /otra variante/, 'no en lo que no es común');
  a.clic('[data-cerrar-hoja]'); await a.tic();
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

test('C-NUT-JUNTOS-11: la lista de la compra de la comida y la cena comunes, para los dos', async () => {
  api.reiniciar(); // muchas sincronizaciones seguidas: sin el límite de ritmo de la función (no es lo que se prueba)
  for (let k = 0; k < 3 && $('.hoja'); k++) { a.clic('[data-cerrar-hoja]'); await a.tic(); }
  const cantidades = () => $$('.compra-sec li').map(x => x.textContent.replace(/\s+/g, ' ').trim()).join('|');
  // La pareja aún no publica sus raciones (una versión anterior): solo las propias, y se dice.
  await escribeLaPareja({ h: menu().juntos.h });
  await JM.sincronizar();
  await a.ir('hoy'); await a.ir('comida/compra'); await a.tic();
  assert.match($('.compra-juntos').textContent, /Los platos de la comida y la cena comunes son para los dos, pero aún no tengo las raciones de tu pareja: la lista lleva solo las tuyas/);
  const soloMias = cantidades();
  // Las publica: la lista las suma y lo dice.
  const suyas = C.racionesDe(menu());
  suyas.platos = suyas.platos.map(x => ({ ...x, f: 0.8 }));
  await escribeLaPareja({ h: menu().juntos.h, r: suyas });
  await JM.sincronizar();
  await a.ir('hoy'); await a.ir('comida/compra'); await a.tic();
  assert.match($('.compra-juntos').textContent, /Los platos de la comida y la cena comunes van para los dos: la lista suma tus raciones y las de tu pareja\. Lo demás es solo tuyo/);
  // Lo apuntado a mano no va en el documento de la pareja (C-NUT-COMPRA-4), y la lista lo dice en una línea.
  assert.match($('.compra-otras').textContent, /Lo que apuntas aquí está solo en tu móvil; compártelo con el botón de abajo\./);
  assert.notEqual(cantidades(), soloMias, 'la lista cambia con las raciones de la pareja');
  // Unas raciones que no se entienden (un factor fuera de rango): otra vez solo las propias.
  const malas = C.escribirRaciones(suyas);
  const k = malas.f.search(/[0-9a-z]{6}/);
  malas.f = malas.f.slice(0, k + 5) + 'z' + malas.f.slice(k + 6);
  const doc = suPublicacion({ h: menu().juntos.h }); doc.r = malas;
  await escribeLaPareja({}, doc);
  await JM.sincronizar();
  await a.ir('hoy'); await a.ir('comida/compra'); await a.tic();
  assert.match($('.compra-juntos').textContent, /aún no tengo las raciones de tu pareja/);
  assert.equal(cantidades(), soloMias);
  // B1: la pareja publica sus raciones pero ninguno de sus huecos es común aquí (los cambió todos a mano): sí las
  // tengo, no hay nada que sumar; no se dice que falten.
  await escribeLaPareja({ h: menu().juntos.h, r: { h: menu().juntos.h, platos: [] } });
  await JM.sincronizar();
  await a.ir('hoy'); await a.ir('comida/compra'); await a.tic();
  assert.match($('.compra-juntos').textContent, /van para los dos/);
  assert.equal(cantidades(), soloMias);
  // A1/M1: con relación difícil con la comida, lo publicado es lo que racionaría alguien sin ese cuidado con los mismos
  // platos (con la huella y los mismos huecos que cualquiera): no dice nada de lo que come.
  // Hay que esperar a dos cosas, o la prueba falla según cuándo pasen: a que se rehaga el menú con ese cuidado (sus
  // motivos lo dicen; el de antes también tiene `juntos`, con un plato común cambiado a mano) y a que lo publicado sea
  // el de ese menú (una sincronización que ya estaba en marcha publica el documento de antes, y la app lo corrige en
  // la vuelta siguiente, `otraVez`).
  a.estado.cambiar(X => { X.nutricion.tca = true; }, 'nutricion');
  await a.ir('hoy'); await a.ir('comida'); await a.tic();
  await esperar(() => menu() && menu().juntos && (menu().motivos || []).includes('tca'), { max: 8000, que: 'el menú común con TCA' });
  const est = S(), n = { ...est.nutricion, tca: false, renal: false, menu: null };
  const ctx = { objetivo: E.objetivosDiarios(E.datosNutricion({ ...est, nutricion: n })), nutricion: n, semana: menu().semana, semilla: 0, anteriores: [] };
  const esperado = C.leerRaciones(C.escribirRaciones(C.racionesSinCuidado(menu(), ctx)));
  await calma();
  const leido = C.leerRaciones((await loMio()).menu.r);
  assert.equal(leido.h, menu().juntos.h);
  assert.deepEqual(leido, esperado);
  assert.ok(leido.platos.length > 0 && !leido.platos.every(x => x.f === Math.round(M.acotarPlato(x.r, x.c, 1) * 10) / 10), 'no todo a la ración base');
  a.estado.cambiar(X => { delete X.nutricion.tca; }, 'nutricion');
  await a.ir('hoy'); await a.ir('comida'); await a.tic();
  await esperar(() => menu() && menu().juntos && !(menu().motivos || []).includes('tca'), { max: 8000, que: 'el menú común otra vez' });
  await calma();
  api.reiniciar();
  await a.ir('comida');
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
  await esperar(() => /cambian también para tu pareja/.test(($('.hoja') || {}).textContent || ''), { max: 8000, que: 'el aviso de que cambia para los dos' });
  await confirmarHoja();
  await esperar(() => menu().juntos && menu().juntos.h !== antes && menu().juntos.ia, { max: 8000, que: 'el menú común de la IA' });
  // A la IA solo le llegan, para comida y cena, los platos que valen a los dos (nada que la pareja no pueda comer).
  const c = pedidasIA.at(-1).menu.candidatos.filter(x => x.c.includes('comida') || x.c.includes('cena'));
  assert.ok(c.length > 20);
  for (const x of c) assert.ok(R.adaptarReceta(R.receta(x.id), SUS_PREFS), `${x.id} le llegó a la IA y la pareja no puede comerlo`);
  // Lo publicado: la vuelta nueva y la elección de la IA (en códigos), que el otro móvil adopta tal cual.
  // (con la máquina cargada, una sincronización que ya iba en marcha puede llevar aún lo de antes: se repite)
  let mio = null;
  for (let i = 0; i < 20 && !(mio && mio.vuelta === '0001' && mio.ia); i++) { await JM.sincronizar(); mio = (await loMio()).menu; if (mio.vuelta !== '0001') await new Promise(r => setTimeout(r, 50)); }
  assert.equal(mio.vuelta, '0001');
  assert.ok(mio.ia && mio.ia.p.length === 7);
  const desdeElOtro = C.resolverComun(suPublicacion(), mio, SEMANA, NJ.semillaPareja(JM.leerJuntos()));
  assert.equal(desdeElOtro.comun.fuente, 'ia');
  assert.deepEqual(principales(menu()), desdeElOtro.comun.platos.map(d => `${d.comida}|${d.cena}`));
  await escribeLaPareja({ vuelta: 1, h: menu().juntos.h });
  await JM.sincronizar();
  await a.ir('comida');
  await esperar(() => /las mismas para los dos, elegidas por la IA/.test(($('.comida-juntos') || {}).textContent || ''), { max: 8000, que: 'la línea de la IA' });
  iaEncendida = false;
});

test('«Otro menú» sube la vuelta por encima de la de la pareja (manda la mayor)', async () => {
  await escribeLaPareja({ vuelta: 5 });
  await JM.sincronizar();
  NJ.otraVuelta(SEMANA);
  assert.equal(JSON.parse(a.w.localStorage.getItem(NJ.CLAVE_MENU_JUNTOS)).mio.vuelta, 6);
  await escribeLaPareja({ vuelta: 6 });
  await JM.sincronizar();
  await esperar(() => menu().juntos && !menu().juntos.ia, { max: 8000, que: 'el menú común de la vuelta 6' });
});

test('si la pareja rechaza los platos comunes (su validador no los acepta), pasan los de reglas con otras semillas; y si tampoco, cada uno el suyo', async () => {
  const no = [];
  for (let i = 0; i < C.OTRAS_SEMILLAS + 3 && menu().juntos; i++) {
    const h = menu().juntos.h;
    no.push(h);
    await escribeLaPareja({ vuelta: 6, no: [...no] });
    await JM.sincronizar();
    await esperar(() => !menu().juntos || menu().juntos.h !== h, { max: 8000, que: 'otros platos comunes o el menú propio' });
  }
  assert.ok(no.length >= 2, 'tras el primer rechazo hubo otra semana común');
  await esperar(() => !menu().juntos, { max: 8000, que: 'el menú propio tras los rechazos' });
  await a.ir('comida'); await a.tic();
  assert.match($('.comida-juntos').textContent, /no hay un menú común que encaje con los dos/);
  assert.equal($$('.comida-comun').length, 0);
  // El menú propio sigue respetando lo suyo y Hoy enseña la comida del día.
  await a.ir('hoy'); await a.tic();
  assert.match(a.vista().textContent, /Hoy, /);
});

test('si el otro móvil tiene otra versión del menú para los dos: se dice, y cada uno su menú', async () => {
  await escribeLaPareja({}, { v: 1, semana: SEMANA, ids: '', vuelta: 0, no: [] });
  await JM.sincronizar();
  await esperar(() => !menu().juntos, { max: 8000, que: 'el menú propio' });
  await a.ir('comida'); await a.tic();
  assert.match($('.comida-juntos').textContent, /tenéis versiones distintas de la app; actualizad las dos/);
});

test('M1: un cambio de ingrediente que el recetario no haría (merluza por chocolate): el documento entero no vale', async () => {
  await escribeLaPareja();
  await JM.sincronizar();
  await esperar(() => menu().juntos, { max: 8000, que: 'el menú común' });
  await a.ir('comida'); await a.tic();
  assert.doesNotMatch($('.comida-juntos').textContent, /versiones distintas/);
  await escribeLaPareja({ ad: { ...C.adaptacionesDe(SUS_PREFS), merluza: 'chocolate-negro' } });
  await JM.sincronizar();
  await esperar(() => !menu().juntos, { max: 8000, que: 'el menú propio' });
  await esperar(() => /tenéis versiones distintas de la app; actualizad las dos/.test(($('.comida-juntos') || {}).textContent || ''), { que: 'la línea de versiones distintas' });
});

test('B5: lo publicado mira los cambios de la pareja, la clave lleva el recetario, y Hoy no calcula en el arranque', async () => {
  // Alérgica a la soja aquí; la pareja cambia la salsa de soja por tamari (también soja): esas recetas no se publican.
  a.estado.cambiar(X => { X.nutricion.alergias = ['soja']; }, 'nutricion');
  const suAd = { ...C.adaptacionesDe(SUS_PREFS), 'salsa-soja': 'tamari' };
  const sinVer = C.idsPublicables(misPrefs()), viendo = C.idsPublicables(misPrefs(), suAd);
  assert.notDeepEqual(sinVer, viendo, 'el caso tiene que distinguirlos');
  await escribeLaPareja({ ad: suAd });
  await JM.sincronizar(); await a.tic(); await JM.sincronizar();
  assert.deepEqual(C.normalizarMenuJuntos((await loMio()).menu).ids, viendo);
  // La clave de lo guardado lleva el recetario (otra versión de la app no reutiliza cálculos viejos).
  const suyo = guardado().suyo.doc;
  assert.equal(guardado().pub.k, huella([NJ.claveRecetario(), JSON.stringify(misPrefs()), C.normalizarMenuJuntos(suyo).ad]));
  const sinH = d => ({ ...d, h: '', r: undefined }); // lo servido y sus raciones no cuentan
  await esperar(() => guardado().res && guardado().res.k === huella([NJ.claveRecetario(), SEMANA, NJ.semillaPareja(JM.leerJuntos()), sinH(NJ.miPublicacion(S(), SEMANA)), sinH(suyo)]), { que: 'la resolución guardada con su clave' });
  // Llega algo nuevo de la pareja (otra vuelta y otro cambio): la línea de Hoy no lo calcula al momento…
  await calma();
  const antes = guardado();
  const x = guardado(); x.suyo.doc = suPublicacion({ vuelta: 9, ad: { ...suAd, 'caldo-pollo': 'agua' } });
  a.w.localStorage.setItem(NJ.CLAVE_MENU_JUNTOS, JSON.stringify(x));
  assert.equal(NJ.comunDeseado(S(), SEMANA, { rapido: true }), undefined);
  NI.lineaHoy(S());
  assert.equal(guardado().pub.k, antes.pub.k, 'Hoy no recalcula lo publicado');
  assert.equal(guardado().res.k, antes.res.k, 'Hoy no recalcula la resolución');
  // …se hace justo después.
  await esperar(() => guardado().res.k !== antes.res.k && guardado().pub.k !== antes.pub.k, { max: 8000, que: 'el cálculo aplazado' });
  a.estado.cambiar(X => { X.nutricion.alergias = []; }, 'nutricion');
});

test('B-c: la clave de lo guardado cambia con la versión de la app y con los sustitutos (otra versión no reutiliza nada)', async () => {
  const { SUSTITUTOS } = await import(modulo('js/datos/alimentos.js'));
  await escribeLaPareja();
  await JM.sincronizar();
  await esperar(() => menu().juntos && guardado().res, { max: 8000, que: 'el menú común' });
  const k1 = NJ.claveRecetario(), res1 = guardado().res.k, pub1 = guardado().pub.k;
  const meta = a.doc.querySelector('meta[name="pipos-version"]');
  assert.ok(meta && meta.content);
  const antes = meta.content;
  meta.content = antes + '-nueva';
  const k2 = NJ.claveRecetario();
  assert.notEqual(k2, k1, 'otra versión de la app, otra clave');
  // Lo guardado con la clave vieja no se reutiliza: se vuelve a calcular y se guarda con la nueva.
  NJ.comunDeseado(S(), SEMANA);
  assert.notEqual(guardado().res.k, res1);
  assert.notEqual(guardado().pub.k, pub1);
  // Tocar los sustitutos también la cambia.
  SUSTITUTOS['alimento-de-prueba'] = [null];
  NJ.olvidarDatosRecetario();
  const k3 = NJ.claveRecetario();
  delete SUSTITUTOS['alimento-de-prueba'];
  NJ.olvidarDatosRecetario();
  assert.notEqual(k3, k2);
  assert.equal(NJ.claveRecetario(), k2);
  meta.content = antes;
  assert.equal(NJ.claveRecetario(), k1);
  NJ.comunDeseado(S(), SEMANA);
  assert.equal(guardado().pub.k, pub1, 'con la versión de antes, la misma clave');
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
