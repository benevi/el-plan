// El seguimiento de entrenar juntos (docs/criterio.md C-JUNTOS-9, ampliación; propuesta): mientras la app está a la
// vista y algo está pendiente de cuadrar con la pareja, se sincroniza sola a los 5, 10, 20 y 30 s y luego cada 30 s,
// como mucho 5 minutos. Dos «móviles» en el mismo proceso contra la función real api/juntos.js con un Blob simulado
// (como tests/juntos-sincronizar.test.mjs), con la Comida activa (el menú para los dos, docs/nutricion.md
// C-NUT-JUNTOS-*) y temporizadores simulados: sin tocar nada, el menú común queda cuadrado en los dos en segundos;
// se para al cuadrar, al ocultar la app, en el tope, sin pareja, en la versión libre y con un fallo del servidor;
// nunca hay dos sincronizaciones en vuelo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fijarFecha, modulo } from './ayuda/comun.mjs';
import { est, ponerRed, AlmacenMemoria } from './ayuda/node.mjs';
import { Respuesta, Peticion } from './api/_simulado.mjs';
import { BlobSimulado } from './api/_blob-simulado.mjs';

const reloj = fijarFecha('2026-12-09T10:00'); // miércoles, semana 2026-W50
const SEMANA = '2026-W50';
const handler = (await import(modulo('api/juntos.js'))).default;
const { ponerAlmacen, reiniciar } = await import(modulo('api/juntos.js'));
const JM = await import(modulo('js/areas/entrenador/juntos.js'));
const NJ = await import(modulo('js/areas/nutricion/juntos.js'));
const MO = await import(modulo('js/areas/nutricion/motor.js'));
const { usarModo } = await import(modulo('js/modo.js'));

process.env.APP_CODE = 'secreto';
const blob = new BlobSimulado(); ponerAlmacen(blob); reiniciar();

// ── La red: cuenta las llamadas de cada móvil y cuántas hay en vuelo a la vez ──
let actual = null; // el móvil que está «en la mano» (sus datos son los globales)
let caido = false, enVuelo = 0, maxEnVuelo = 0;
let retenerLectura = null, lecturaRetenida = false;
let retenerEscritura = null, escrituraRetenida = false;
const llamadas = [];
ponerRed(true, async (url, init) => {
  const cuerpo = String(init.body || '');
  llamadas.push({ m: actual && actual.nombre, accion: (/"accion":"(\w+)"/.exec(cuerpo) || [])[1] });
  enVuelo++; maxEnVuelo = Math.max(maxEnVuelo, enVuelo);
  try {
    if (caido) throw new TypeError('Failed to fetch');
    if (retenerLectura && cuerpo.includes('"accion":"leer"')) { lecturaRetenida = true; await retenerLectura; }
    if (retenerEscritura && cuerpo.includes('"accion":"escribir"')) { escrituraRetenida = true; await retenerEscritura; }
    const h = Object.fromEntries(Object.entries(init.headers || {}).map(([k, v]) => [k.toLowerCase(), String(v)]));
    const bytes = Buffer.from(cuerpo);
    h['content-length'] = String(bytes.length);
    const res = new Respuesta();
    await handler(new Peticion(init.method, h, bytes), res);
    return new Response(JSON.stringify(res.cuerpo ?? null), { status: res.codigo, headers: { 'content-type': 'application/json' } });
  } finally { enVuelo--; }
});
const deMovil = m => llamadas.filter(x => x.m === m.nombre).length;

// ── Dos móviles: su pipos4 (con la Comida activa y su menú propio) y su localStorage ──
function movil(nombre, perfil, nutricion = {}) {
  est.guardarYa();
  const pipos = new AlmacenMemoria(), local = new AlmacenMemoria();
  est.usarAlmacen(pipos); const S = est.cargar();
  S.dueño = nombre; S.ajustes.codigo = 'secreto';
  Object.assign(S.perfil, { objetivos: ['musculo', 'salud'], nivel: 1, lugares: ['gym'] }, perfil);
  S.medidas = [{ fecha: '2026-12-01', peso: perfil.datos.sexo === 'h' ? 81 : 60 }];
  S.nutricion = { v: 1, activo: true, comidas: 4, dieta: 'omnivora', sinLactosa: false, alergias: [], evitar: [], gustos: {}, semilla: 0, recientes: [], menu: null, ...nutricion };
  S.nutricion.menu = MO.menuDesdeEstado(S, { semana: SEMANA }).menu;
  est.guardarYa();
  return { nombre, pipos, local, visible: true, rehace: true };
}
function usar(m) { if (actual === m) return; est.guardarYa(); est.usarAlmacen(m.pipos); est.cargar(); globalThis.localStorage = m.local; actual = m; }
const victor = movil('victor', { datos: { sexo: 'h', altura: 180, nacimiento: '1986' }, disponibilidad: { dias: 3, minutos: 60, diasSemana: [1, 3, 5] } });
const virginia = movil('virginia', { datos: { sexo: 'm', altura: 165, nacimiento: '1988' }, disponibilidad: { dias: 3, minutos: 45, diasSemana: [1, 3, 5] } }, { alergias: ['huevo'] });

// Lo que hace la app al llegar algo nuevo de la pareja (nutricion/indice.js, escucharMenuJuntos): si el menú guardado
// ya no es el que toca, lo rehace con las reglas. Con `rehace` en false, la app de ese móvil está cerrada: no lo hace.
function rehacerSiToca() {
  if (!actual || !actual.rehace) return;
  const S = est.estado(), m = S.nutricion.menu;
  if (!NJ.desajusteJuntos(S, m)) return;
  est.cambiar(X => {
    const j = NJ.menuComunPara(X, { semana: SEMANA, semilla: X.nutricion.semilla });
    X.nutricion.menu = j ? j.menu : MO.menuDesdeEstado(X, { semana: SEMANA }).menu;
  }, 'nutricion');
}
// Deja acabar lo que esté en marcha (sincronizaciones, la vuelta de más con setTimeout 0, el aviso de pedirSync).
async function calma() {
  for (let vuelta = 0; vuelta < 2; vuelta++) {
    for (let k = 0, quietas = 0; k < 200 && quietas < 3; k++) {
      const p = JM.sincronizando();
      if (p) { quietas = 0; await p; } else quietas++;
      await new Promise(r => setTimeout(r, 2));
      rehacerSiToca();
    }
    if (!vuelta) await new Promise(r => setTimeout(r, 70)); // el aviso de pedirSync (50 ms) del mismo móvil
  }
}

// ── Temporizadores simulados del seguimiento: una cola con el móvil de cada uno y un reloj virtual ──
let cola = [], ahora = 0, dosDelMismo = 0;
JM.ajustarSeguimiento({
  activo: true,
  visible: () => !!(actual && actual.visible),
  poner: (f, ms) => { if (cola.some(t => t.m === actual)) dosDelMismo++; const t = { f, en: ahora + ms, m: actual }; cola.push(t); return t; },
  quitar: t => { cola = cola.filter(x => x !== t); },
});
const enCola = m => cola.filter(t => t.m === m).length;
// Avanza el reloj `ms`, disparando a su hora los pasos del seguimiento de cada móvil (con sus datos en la mano).
// alCuadrar(): se mira tras cada paso; devuelve el segundo en que se cumplió por primera vez.
async function avanzar(ms, alCuadrar = null) {
  const fin = ahora + ms, desde = ahora;
  let cuando = null;
  for (;;) {
    cola.sort((a, b) => a.en - b.en);
    const t = cola[0];
    if (!t || t.en > fin) break;
    cola.shift();
    reloj.avanzar(t.en - ahora); ahora = t.en;
    usar(t.m);
    await t.f();
    await calma();
    if (alCuadrar && cuando === null && alCuadrar()) cuando = (ahora - desde) / 1000;
  }
  reloj.avanzar(fin - ahora); ahora = fin;
  return cuando;
}
// La línea del menú para los dos en el móvil m.
const linea = m => { usar(m); const S = est.estado(); return NJ.lineaJuntos(S, S.nutricion.menu); };
const cuadrado = () => [victor, virginia].every(m => { const l = linea(m); return l && l.estado === 'ok' && /las mismas para los dos/.test(l.texto); });
const motivo = m => { usar(m); const x = JM.seguimiento(); return x && x.fin ? x.motivo : x ? 'sigue' : null; };

const CODIGO = 'ABCD2345EFGH';

test('C-JUNTOS-9 (ampliación): tras emparejar, el menú común queda cuadrado en los dos móviles en segundos, sin tocar nada', async () => {
  usar(victor);
  assert.ok(await JM.emparejar(CODIGO));
  let r = await JM.sincronizar(); await calma();
  assert.equal(r.estado, 'esperando');
  assert.equal(motivo(victor), 'sigue', 'recién emparejado y sin ver a la pareja: lo sigue');
  // Virginia se empareja 3 s después (mientras, el móvil de Víctor sigue a la vista).
  await avanzar(3000);
  usar(virginia);
  assert.ok(await JM.emparejar(CODIGO));
  r = await JM.sincronizar(); await calma();
  assert.equal(r.estado, 'ok');
  assert.ok(!cuadrado(), 'aún no: cada móvil tiene que ver lo que sirve el otro');
  const n0 = llamadas.length;
  const cuando = await avanzar(5 * 60e3, cuadrado);
  assert.ok(cuando !== null && cuando <= 40, `cuadrado a los ${cuando} s`);
  assert.ok(cuadrado());
  // Y la semana común y la sesión juntos, iguales en los dos.
  usar(victor); const cv = JM.comunActual(); usar(virginia); const cg = JM.comunActual();
  assert.ok(cv && cv.dias.length && cv.huella === cg.huella);
  // Se ha parado solo, cuadrado, en los dos: sin pasos pendientes.
  assert.equal(motivo(victor), 'cuadrado');
  assert.equal(motivo(virginia), 'cuadrado');
  assert.equal(cola.length, 0);
  const total = llamadas.length - n0;
  assert.ok(total <= 16, `${total} llamadas entre los dos hasta cuadrar y parar`);
  assert.equal(dosDelMismo, 0, 'nunca dos pasos programados del mismo móvil');
});

test('C-JUNTOS-9 (ampliación): cuadrado, no vuelve a llamar solo', async () => {
  const n0 = llamadas.length;
  await avanzar(10 * 60e3);
  assert.equal(llamadas.length, n0);
  // Una sincronización normal (al abrir la app) con todo cuadrado no empieza otro seguimiento.
  usar(victor); await JM.sincronizar(); await calma();
  assert.equal(motivo(victor), 'cuadrado');
  assert.equal(enCola(victor), 0);
  assert.ok(!JM.pendienteJuntos());
});

test('C-JUNTOS-9 (ampliación): al ocultar la app el seguimiento espera sin llamar; al volver, sigue y cuadra', async () => {
  reiniciar();
  // Virginia pide «Otro menú»: otra vuelta para los dos. Víctor abre la app y lo ve.
  usar(virginia); virginia.visible = false; virginia.rehace = false; // lo pide y cierra la app
  NJ.otraVuelta(SEMANA); await JM.sincronizar(); await calma();
  assert.equal(enCola(virginia), 0, 'oculta: no empieza a seguir');
  usar(victor); await JM.sincronizar(); await calma();
  assert.ok(JM.pendienteJuntos(), 'su menú común tiene que cambiar y el de ella aún no lo sirve');
  assert.equal(motivo(victor), 'sigue');
  // Víctor bloquea el móvil: ni una llamada suya en 2 minutos.
  victor.visible = false; JM.cambioVisibilidad();
  assert.equal(enCola(victor), 0);
  const n0 = deMovil(victor);
  await avanzar(2 * 60e3);
  assert.equal(deMovil(victor), n0, 'oculta, no llama');
  assert.equal(motivo(victor), 'sigue', 'en pausa, no terminado');
  // Vuelve a la app (dentro de los 5 minutos): sincroniza ya y sigue hasta cuadrar. Virginia, a la vista, también.
  victor.visible = true; usar(victor);
  assert.equal(JM.cambioVisibilidad(), true);
  await calma();
  usar(virginia); virginia.visible = true; virginia.rehace = true; await JM.sincronizar(); await calma(); // ella abre la app
  const cuando = await avanzar(5 * 60e3, cuadrado);
  assert.ok(cuando !== null && cuando <= 40, `cuadrado a los ${cuando} s`);
  assert.equal(motivo(victor), 'cuadrado');
  assert.equal(motivo(virginia), 'cuadrado');
  assert.equal(dosDelMismo, 0);
});

test('C-JUNTOS-9 (ampliación): nunca dos sincronizaciones en vuelo, aunque se pidan a la vez', async () => {
  reiniciar();
  usar(virginia); virginia.visible = false; virginia.rehace = false; // pide «Otro menú» y cierra la app
  NJ.otraVuelta(SEMANA); await calma();
  usar(victor); await JM.sincronizar(); await calma();
  assert.equal(motivo(victor), 'sigue');
  // La lectura del paso siguiente se queda en vuelo; mientras, llegan otras peticiones (volver a la app, un cambio).
  maxEnVuelo = 0;
  let soltar; retenerLectura = new Promise(r => { soltar = r; }); lecturaRetenida = false;
  const t = cola.find(x => x.m === victor); cola = cola.filter(x => x !== t);
  const p = t.f();
  for (let k = 0; k < 100 && !lecturaRetenida; k++) await new Promise(r => setTimeout(r, 2));
  assert.ok(lecturaRetenida);
  JM.cambioVisibilidad(); JM.sincronizar(); JM.sincronizar();
  assert.equal(enCola(victor), 0, 'sin otro paso programado mientras hay una en vuelo');
  retenerLectura = null; soltar();
  await p; await calma();
  assert.equal(maxEnVuelo, 1, 'una sola llamada en vuelo cada vez');
  assert.ok(enCola(victor) <= 1);
  usar(virginia); virginia.visible = true; virginia.rehace = true; await JM.sincronizar(); await calma(); // ella abre la app
  await avanzar(5 * 60e3, cuadrado);
  assert.ok(cuadrado());
  assert.equal(maxEnVuelo, 1);
  assert.equal(dosDelMismo, 0);
});

test('C-JUNTOS-9 (ampliación): con la pareja sin abrir la app, como mucho 5 minutos y su tope de llamadas; luego no vuelve a empezar mientras nada cambie', async () => {
  reiniciar();
  await avanzar(11 * 60e3); // las llamadas de las pruebas de antes, fuera de la ventana de 10 minutos
  usar(virginia); virginia.visible = false; virginia.rehace = false; // pide «Otro menú» y cierra la app
  NJ.otraVuelta(SEMANA); await calma();
  // Ella no vuelve a abrir la app: él lo ve y espera a que sirva el mismo menú común.
  usar(victor); await JM.sincronizar(); await calma();
  assert.equal(motivo(victor), 'sigue');
  const n0 = deMovil(victor), d0 = ahora;
  await avanzar(10 * 60e3);
  const hechas = deMovil(victor) - n0;
  assert.equal(motivo(victor), 'tope');
  assert.ok(hechas <= JM.MAX_LLAMADAS_SEGUIMIENTO, `${hechas} llamadas`);
  // 5, 10, 20, 30 y luego cada 30 s hasta los 5 minutos: 11 pasos, una lectura cada uno, más subir su menú nuevo.
  assert.ok(hechas >= 9 && hechas <= 14, `${hechas} llamadas en el seguimiento`);
  assert.ok(ahora - d0 >= JM.TOPE_SEGUIMIENTO);
  assert.equal(enCola(victor), 0);
  // Las sincronizaciones normales (volver a la app cada 10 minutos, con la app a la vista) no vuelven a empezar el
  // seguimiento mientras ni su documento ni el de ella cambien: en una hora, solo esas.
  const n1 = deMovil(victor);
  for (let k = 0; k < 6; k++) { await avanzar(10 * 60e3); usar(victor); await JM.sincronizar(); await calma(); assert.equal(enCola(victor), 0); }
  assert.equal(motivo(victor), 'tope');
  assert.ok(deMovil(victor) - n1 <= 6, `${deMovil(victor) - n1} llamadas en una hora`);
  // Ella vuelve: los dos cuadran (él, con su siguiente sincronización normal; aquí, al abrir la app).
  usar(virginia); virginia.visible = true; virginia.rehace = true; await JM.sincronizar(); await calma();
  await avanzar(60e3);
  usar(victor); await JM.sincronizar(); await calma();
  await avanzar(60e3);
  assert.ok(cuadrado());
});

test('C-JUNTOS-9 (ampliación): un fallo del servidor para el seguimiento y no acelera nada', async () => {
  reiniciar();
  await avanzar(11 * 60e3);
  usar(virginia); virginia.visible = false; virginia.rehace = false; // pide «Otro menú» y cierra la app
  NJ.otraVuelta(SEMANA); await calma();
  usar(victor); await JM.sincronizar(); await calma();
  assert.equal(motivo(victor), 'sigue');
  caido = true;
  const n0 = deMovil(victor);
  await avanzar(40e3);
  assert.equal(deMovil(victor) - n0, 1, 'un solo intento: el siguiente paso no llega');
  assert.equal(motivo(victor), 'error');
  assert.equal(enCola(victor), 0);
  caido = false;
  // Lo siguiente lo dicen los reintentos de siempre (al volver a la app, con red, un cambio): aquí, una sincronización
  // a los 40 s, que ya va bien, no vuelve a acelerar hasta pasados 2 minutos del fallo.
  usar(victor); await JM.sincronizar(); await calma();
  assert.equal(enCola(victor), 0, 'dentro de la pausa tras el fallo');
  await avanzar(3 * 60e3);
  usar(victor); await JM.sincronizar(); await calma();
  // Pasada la pausa, con algo aún por cuadrar, vuelve a seguir con su ritmo normal (5 s el primero).
  assert.ok(enCola(victor) <= 1);
  usar(virginia); virginia.visible = true; virginia.rehace = true; await JM.sincronizar(); await calma();
  await avanzar(5 * 60e3, cuadrado);
  assert.ok(cuadrado());
});

test('C-JUNTOS-9 (ampliación): sin pareja, al dejarlo y en la versión libre no sigue ni llama', async () => {
  reiniciar();
  // Con un seguimiento en marcha, dejarlo lo para.
  usar(virginia); virginia.visible = false; virginia.rehace = false; // pide «Otro menú» y cierra la app
  NJ.otraVuelta(SEMANA); await calma();
  virginia.visible = true; virginia.rehace = true;
  usar(victor); await JM.sincronizar(); await calma();
  assert.equal(motivo(victor), 'sigue');
  await JM.desemparejar(); await calma();
  assert.equal(enCola(victor), 0);
  const n0 = llamadas.filter(x => x.m === 'victor' && x.accion !== 'borrar').length;
  assert.equal(await JM.sincronizar(), null);
  assert.equal(JM.cambioVisibilidad(), false);
  assert.ok(!JM.pendienteJuntos());
  await avanzar(10 * 60e3);
  assert.equal(llamadas.filter(x => x.m === 'victor' && x.accion !== 'borrar').length, n0, 'sin pareja: ni una llamada');
  // Versión libre: emparejado() es false aunque haya un código guardado; nunca llama.
  usar(virginia);
  usarModo('libre');
  try {
    const n1 = llamadas.length;
    assert.equal(await JM.sincronizar(), null);
    assert.equal(JM.cambioVisibilidad(), false);
    assert.ok(!JM.pendienteJuntos());
    await avanzar(10 * 60e3);
    assert.equal(llamadas.length, n1);
    assert.equal(enCola(virginia), 0);
  } finally { usarModo('completo'); }
});

// ── Dejarlo o emparejar con otro código con una sincronización en vuelo (C-JUNTOS-9) ──
// Lo que vuelve de una llamada de un emparejamiento que ya no es el de ahora no toca nada: ni lo guardado, ni el plan,
// ni el servidor; y el borrado del documento va siempre detrás de su última escritura.
const ent = await import(modulo('js/areas/entrenador/entrenador.js'));
const marcas = () => est.estado().plan.dias.filter(d => d.juntos).map(d => d.diaSemana);
const blobsDe = async m => { usar(m); const { pareja, quien } = await JM.credenciales(JM.leerJuntos()); return [...blob.blobs.keys()].filter(k => k.includes(pareja)).map(k => k.includes(quien)); };
async function emparejarLosDos(codigo) {
  reiniciar();
  await avanzar(11 * 60e3);
  for (const m of [victor, virginia]) { usar(m); m.visible = true; m.rehace = true; if (JM.emparejado()) { await JM.desemparejar(); await calma(); } }
  usar(victor); assert.ok(await JM.emparejar(codigo)); await JM.sincronizar(); await calma();
  usar(virginia); assert.ok(await JM.emparejar(codigo)); await JM.sincronizar(); await calma();
  usar(victor); await JM.sincronizar(); await calma();
  await ent.crearPlanSemana({ dias: [1, 3, 5], minutos: 60, lugares: ['gym'] }, { conIA: false });
  await JM.sincronizar(); await calma();
  assert.ok(marcas().length, 'días comunes en su plan');
  assert.deepEqual((await blobsDe(victor)).sort(), [false, true]);
  usar(victor);
}
// Cambia lo que comparte (sus días): la próxima sincronización tiene que escribir.
const otrosDias = () => est.cambiar(S => { const d = S.perfil.disponibilidad; d.diasSemana = String(d.diasSemana) === '1,3' ? [1, 5] : [1, 3]; d.dias = 2; }, 'perfil');
const esperarA = async f => { for (let k = 0; k < 300 && !f(); k++) await new Promise(r => setTimeout(r, 2)); assert.ok(f()); };

test('C-JUNTOS-9: dejarlo con la lectura en vuelo: el plan queda sin marcas y su documento borrado', async () => {
  await emparejarLosDos('JKMN2345PQRS');
  const pareja = (await JM.credenciales(JM.leerJuntos())).pareja;
  let soltar; retenerLectura = new Promise(r => { soltar = r; }); lecturaRetenida = false;
  const p = JM.sincronizar();
  await esperarA(() => lecturaRetenida);
  const dejar = JM.desemparejar();
  assert.deepEqual(marcas(), [], 'la pantalla ya lo dice');
  retenerLectura = null; soltar();
  await p; await dejar; await calma();
  assert.equal(JM.emparejado(), false);
  assert.deepEqual(marcas(), [], 'la lectura que vuelve no pone las marcas otra vez');
  assert.deepEqual(Object.keys(JM.leerJuntos()).sort(), ['id', 'v']);
  assert.equal([...blob.blobs.keys()].filter(k => k.includes(pareja)).length, 1, 'solo queda el de ella');
  usar(virginia);
  const r = await JM.sincronizar(); await calma();
  assert.equal(r.estado, 'salio');
  assert.match(JM.avisoJuntos(), /Tu pareja ha dejado de entrenar juntos/);
});

test('C-JUNTOS-9: dejarlo con la escritura en vuelo: el borrado va detrás y no queda un documento fantasma', async () => {
  await emparejarLosDos('TUVW2345XYZA');
  const pareja = (await JM.credenciales(JM.leerJuntos())).pareja;
  otrosDias();
  let soltar; retenerEscritura = new Promise(r => { soltar = r; }); escrituraRetenida = false;
  const p = JM.sincronizar();
  await esperarA(() => escrituraRetenida);
  await JM.desemparejar(); // con una en vuelo no espera: la pantalla se actualiza ya
  assert.deepEqual(marcas(), []);
  retenerEscritura = null; soltar();
  await p; await calma();
  for (let k = 0; k < 50 && JM.leerJuntos().borrar; k++) await new Promise(r => setTimeout(r, 5));
  assert.equal(JM.leerJuntos().borrar, undefined, 'el borrado ha llegado');
  assert.equal([...blob.blobs.keys()].filter(k => k.includes(pareja)).length, 1, 'su documento no vuelve después del borrado');
  assert.deepEqual(marcas(), []);
  usar(virginia);
  const r = await JM.sincronizar(); await calma();
  assert.equal(r.estado, 'salio');
  assert.match(JM.avisoJuntos(), /Tu pareja ha dejado de entrenar juntos/);
});

test('C-JUNTOS-9: dejarlo y emparejar con un código nuevo con una escritura en vuelo: el nuevo empieza esperando', async () => {
  await emparejarLosDos('BCDE6789FGHJ');
  otrosDias();
  let soltar; retenerEscritura = new Promise(r => { soltar = r; }); escrituraRetenida = false;
  const p = JM.sincronizar();
  await esperarA(() => escrituraRetenida);
  await JM.desemparejar();
  assert.ok(await JM.emparejar('KMNP6789QRST'));
  const r0 = JM.sincronizar(); // la del código nuevo, detrás de la que está en vuelo
  retenerEscritura = null; soltar();
  await p; const r1 = await r0; await calma();
  assert.equal(r1.estado, 'esperando');
  const J = JM.leerJuntos();
  assert.ok(!J.vistoPareja && !J.salio && !J.ultima.comun, 'nada del emparejamiento de antes');
  assert.match(JM.avisoJuntos(), /esperando a que tu pareja abra la app/);
  assert.deepEqual(marcas(), []);
  const r = await JM.sincronizar(); await calma();
  assert.equal(r.estado, 'esperando');
});

test('C-JUNTOS-9 (ampliación): el seguimiento no da un paso si el móvil ya lleva MAX_LLAMADAS_VENTANA llamadas en 10 minutos', async () => {
  await emparejarLosDos('CDEF2345GHJK');
  usar(virginia); virginia.visible = false; virginia.rehace = false;
  NJ.otraVuelta(SEMANA); await calma();
  usar(victor);
  await avanzar(11 * 60e3);
  // Muchas sincronizaciones normales seguidas (cada una, una lectura): el seguimiento se para antes de pasar del tope.
  for (let k = 0; k < JM.MAX_LLAMADAS_VENTANA; k++) { await JM.sincronizar(); await calma(); }
  assert.ok(JM.llamadasRecientes() + 3 > JM.MAX_LLAMADAS_VENTANA);
  const n0 = deMovil(victor);
  await avanzar(60e3);
  assert.equal(deMovil(victor), n0, 'ni un paso más');
  assert.equal(enCola(victor), 0);
  assert.equal(JM.cambioVisibilidad(), false);
  virginia.visible = true; virginia.rehace = true;
});

