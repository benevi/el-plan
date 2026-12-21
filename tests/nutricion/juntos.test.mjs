// El menú para los dos (docs/nutricion.md, C-NUT-JUNTOS-*), en node y sin red: lo que se publica (sin salud ni
// cifras, y cabe en el documento cifrado), la resolución simétrica y determinista de los platos comunes, la
// intersección con alergias cruzadas, el riñón y la relación difícil con la comida en uno de los dos, las raciones de
// cada uno con los mismos platos, la elección de la IA, los rechazos y el respaldo con el menú propio.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fijarFecha, modulo } from '../ayuda/comun.mjs';

fijarFecha('2026-12-09T10:00'); // miércoles de la semana 2026-W50
const M = await import(modulo('js/areas/nutricion/motor.js'));
const E = await import(modulo('js/areas/nutricion/energia.js'));
const P = await import(modulo('js/areas/nutricion/propuesta.js'));
const R = await import(modulo('js/areas/nutricion/recetario.js'));
const C = await import(modulo('js/areas/nutricion/comun.js'));
const { RECETAS } = await import(modulo('js/datos/recetas.js'));
const { LIMITE_DOC } = await import(modulo('api/juntos.js'));

const SEMANA = '2026-W50';
const SEMILLA = 123456;
const PERFILES = {
  hombre: { d: { sexo: 'h', peso: 82, altura: 181, edad: 40, dias: 4, objetivos: ['musculo'], nivel: 2 }, n: {} },
  mujer: { d: { sexo: 'm', peso: 58, altura: 163, edad: 38, dias: 3, objetivos: ['perder'], nivel: 1 }, n: {} },
  sinPescado: { d: { sexo: 'm', peso: 60, altura: 165, edad: 35, dias: 3, objetivos: ['salud'], nivel: 1 }, n: { alergias: ['pescado', 'crustaceos', 'moluscos'] } },
  sinHuevo: { d: { sexo: 'h', peso: 75, altura: 178, edad: 33, dias: 4, objetivos: ['fuerza'], nivel: 1 }, n: { alergias: ['huevo', 'crustaceos'] } },
  renal: { d: { sexo: 'h', peso: 76, altura: 176, edad: 61, dias: 2, objetivos: ['salud'], nivel: 1, renal: true }, n: { renal: true } },
  tca: { d: { sexo: 'm', peso: 54, altura: 166, edad: 29, dias: 3, objetivos: ['salud'], nivel: 1, tca: true }, n: { tca: true, comidas: 5 } },
  vegetariana: { d: { sexo: 'm', peso: 61, altura: 167, edad: 36, dias: 3, objetivos: ['salud'], nivel: 1 }, n: { dieta: 'vegetariana' } },
  veganaSinGluten: { d: { sexo: 'm', peso: 61, altura: 167, edad: 36, dias: 3, objetivos: ['salud'], nivel: 1 }, n: { dieta: 'vegana', alergias: ['gluten'] } },
};
// r: la resolución (sus `comunes` y su versión para los dos `s`), como hace ia.contextoMenu.
function ctxDe(x, r = null) {
  const objetivo = E.objetivosDiarios({ falta: [], ...x.d });
  const comunes = Array.isArray(r) ? r : r && r.comunes;
  const s = r && !Array.isArray(r) ? r.s : null;
  return {
    objetivo, nutricion: { comidas: 4, dieta: 'omnivora', alergias: [], evitar: [], gustos: {}, ...x.n }, semana: SEMANA, semilla: 0, anteriores: [],
    ...(comunes ? { comunes } : {}), ...(comunes && s && Object.keys(s).length ? { adJuntos: { s, r: comunes } } : {}),
  };
}
const prefsDe = x => M.prefsDeCtx(ctxDe(x));
// Lo que publica x sin haber visto aún a la pareja (sin filtrar por sus cambios).
const pub = (x, extra = {}) => { const p = prefsDe(x); return C.publicacion({ semana: SEMANA, ids: C.idsPublicables(p), ad: C.adaptacionesDe(p), gu: C.variantesDe(p), ...extra }); };
// Lo que publican x e y después de verse (cada uno filtra sus candidatas con los cambios del otro).
function par(x, y, extraX = {}, extraY = {}) {
  const px = prefsDe(x), py = prefsDe(y);
  const adx = C.adaptacionesDe(px), ady = C.adaptacionesDe(py);
  return [
    C.publicacion({ semana: SEMANA, ids: C.idsPublicables(px, ady), ad: adx, gu: C.variantesDe(px), ...extraX }),
    C.publicacion({ semana: SEMANA, ids: C.idsPublicables(py, adx), ad: ady, gu: C.variantesDe(py), ...extraY }),
  ];
}
const resolver = (x, y, extraX, extraY, semilla = SEMILLA) => { const [a, b] = par(x, y, extraX, extraY); return C.resolverComun(a, b, SEMANA, semilla); };
const menuDe = (x, r, propuesta = null, op = {}) => C.menuDeComun(ctxDe(x, r), r.comun, propuesta, { s: r.s, ...op });
const principales = m => m.dias.map(d => [d.comida.platos.map(y => y.r), d.cena.platos.map(y => y.r)]);
// Lo que el validador de cada uno garantiza: todo es candidato suyo (alergias, dieta, cuidados) y sin repetir.
function deSuCandidatas(menu, x) {
  const ctx = ctxDe(x);
  const cand = M.candidatas(M.prefsDeCtx(ctx));
  for (const d of menu.dias) for (const [c, cm] of Object.entries(d)) {
    const ok = new Set(cand[E.TIPO_COMIDA[c]].map(y => y.rec.id));
    for (const y of cm.platos) assert.ok(ok.has(y.r), `${y.r} no vale para ${c}`);
  }
}

const ALIMENTOS = (await import(modulo('js/datos/alimentos.js'))).ALIMENTOS;
const conGluten = lista => lista.some(([id]) => ALIMENTOS[id] && ALIMENTOS[id].al.includes('gluten'));
const seg = p => ({ ...p, evitar: [] });

test('C-NUT-JUNTOS-2: códigos cortos sin choques, ida y vuelta, y lo publicado cabe en el documento cifrado', () => {
  const cods = RECETAS.map(r => C.codigoReceta(r.id));
  assert.equal(new Set(cods).size, cods.length, 'dos recetas con el mismo código');
  const ca = Object.keys(ALIMENTOS).map(C.codigoAlimento);
  assert.equal(new Set(ca).size, ca.length, 'dos alimentos con el mismo código');
  const ids = C.idsPublicables(prefsDe(PERFILES.hombre));
  assert.deepEqual(C.desempaquetar(C.empaquetar(ids)), [...ids].sort());
  const ad = C.adaptacionesDe(prefsDe(PERFILES.veganaSinGluten));
  assert.deepEqual(C.desempaquetarAd(C.empaquetarAd(ad)), ad);
  // Lo más grande posible: todas las recetas, el máximo de cambios, 12 rechazos y una elección de la IA. El documento
  // lleva además la disponibilidad (unos 400 caracteres) y se cifra en base64url (× 4/3, más 28 bytes de iv y etiqueta).
  const platos = C.eleccionReglas(ids, SEMANA, 1);
  // Y las raciones de los 28 huecos de comida y cena (C-NUT-JUNTOS-11).
  const r = { h: 'zzzzzzzzzzzzzzzz', platos: Array.from({ length: 28 }, (_, k) => ({ d: Math.floor(k / 4), c: k % 4 < 2 ? 'comida' : 'cena', i: k % 2, r: RECETAS[k].id, f: 1.8 })) };
  const grande = C.publicacion({ semana: SEMANA, ids: RECETAS.map(r => r.id), ad, gu: ids, vuelta: 999, no: Array(12).fill('zzzzzzzzzzzzz'), h: 'zzzzzzzzzzzzz', ia: { base: 'abcdefghijklm', platos }, r });
  const cifrado = Math.ceil((JSON.stringify(grande).length + 450 + 28) * 4 / 3);
  assert.ok(cifrado < LIMITE_DOC, `${cifrado} caracteres`);
});

test('C-NUT-JUNTOS-2: nada de salud ni cifras, cada campo a un largo fijo y forma estricta al leer', () => {
  const largos = new Set();
  for (const x of Object.values(PERFILES)) {
    const p = pub(x, { vuelta: 1, no: ['abc'], h: 'h1' });
    assert.deepEqual(Object.keys(p).sort(), ['ad', 'gu', 'h', 'ia', 'ids', 'no', 'r', 'semana', 't', 'v', 'vuelta']);
    assert.match(p.ids, /^[0-9a-z]*-*$/);
    assert.doesNotMatch(JSON.stringify(p), /renal|tca|kcal|prote|peso|embaraz|tension|alerg|gluten|lacteo|vegan|vegetar/i);
    largos.add([p.ids.length, p.ad.length, p.gu.length, p.h.length, p.vuelta.length, JSON.stringify(p.no).length, JSON.stringify(p.ia).length, JSON.stringify(p.r).length].join(','));
  }
  // B3: los rechazos y la elección de la IA, también a un largo fijo: con o sin ellos, el mismo tamaño.
  const pl0 = C.eleccionReglas(C.idsPublicables(prefsDe(PERFILES.hombre)), SEMANA, 1);
  const tam = x => JSON.stringify(C.publicacion({ semana: SEMANA, ids: [], ...x })).length;
  assert.equal(new Set([tam({}), tam({ vuelta: 999 }), tam({ no: ['abc'] }), tam({ no: Array(15).fill('zzzzzzzzzzzzz') }), tam({ ia: { base: 'abcdefghijklm', platos: pl0 } }), tam({ no: ['q'], ia: { base: 'b', platos: pl0 } })]).size, 1);
  // Y se leen igual que sin relleno.
  const ida = C.normalizarMenuJuntos(C.publicacion({ semana: SEMANA, ids: [], no: ['abc', 'de'], ia: { base: 'b1', platos: pl0 } }));
  assert.deepEqual(ida.no, ['abc', 'de']);
  assert.deepEqual(ida.ia, { base: 'b1', platos: pl0 });
  assert.equal(C.normalizarMenuJuntos(C.publicacion({ semana: SEMANA, ids: [] })).ia, undefined, 'sin elección de la IA');
  // B4: el servidor solo ve el tamaño del cifrado: el mismo para todos los perfiles.
  assert.equal(largos.size, 1, [...largos].join(' | '));
  // Lo que llega de la pareja es un dato no fiable: forma estricta.
  const ad = C.empaquetarAd({});
  assert.equal(C.normalizarMenuJuntos({ v: 3, semana: SEMANA, ids: '', ad }), null);
  assert.equal(C.normalizarMenuJuntos({ v: 2, semana: 'ayer', ids: '', ad }), null);
  assert.equal(C.normalizarMenuJuntos({ v: 2, semana: SEMANA, ids: '', ad: 'zzzzzzzzzz' }), null, 'un cambio de ingrediente que no se entiende invalida todo');
  assert.equal(C.normalizarMenuJuntos({ v: 2, semana: SEMANA, ids: '' }), null);
  assert.ok(C.otraVersion({ v: 1, semana: SEMANA }) && !C.otraVersion({ v: 2 }) && !C.otraVersion(null));
  const n = C.normalizarMenuJuntos({ v: 2, semana: SEMANA, ids: C.empaquetar(['lentejas-estofadas']) + 'zzzzz---', ad: ad + '----', vuelta: -3, no: ['<x>', 'ok1'], h: 'h<>', ia: { base: 'b', p: ['basura'] }, salud: { renal: true } });
  assert.deepEqual(n, { v: 2, semana: SEMANA, ids: RECETAS.some(r => r.id === 'lentejas-estofadas') ? ['lentejas-estofadas'] : [], ad: {}, gu: [], vuelta: 0, no: ['ok1'], h: '', t: null });
  // B5: una vuelta enorme se queda en el tope, no vuelve a 0.
  assert.equal(C.normalizarMenuJuntos({ v: 2, semana: SEMANA, ids: '', ad, vuelta: 5000 }).vuelta, C.MAX_VUELTA);
  assert.equal(C.publicacion({ semana: SEMANA, ids: [], vuelta: 5000 }).vuelta, String(C.MAX_VUELTA));
  // B-d: la vuelta, a 4 cifras, y se lee igual.
  assert.equal(C.publicacion({ semana: SEMANA, ids: [], vuelta: 7 }).vuelta, '0007');
  assert.equal(C.normalizarMenuJuntos(C.publicacion({ semana: SEMANA, ids: [], vuelta: 7 })).vuelta, 7);
  assert.equal(C.normalizarMenuJuntos({ v: 2, semana: SEMANA, ids: '', ad, vuelta: '12x' }).vuelta, 0);
  // B7: los platos de una elección de la IA con un código desconocido no se aceptan (ni la elección entera).
  const pl = C.eleccionReglas(C.idsPublicables(prefsDe(PERFILES.hombre)), SEMANA, 1);
  const bien = C.empaquetarPlatos(pl);
  assert.deepEqual(C.desempaquetarPlatos(bien), pl);
  const mal = [...bien]; mal[3] = 'zzzzz|' + mal[3].split('|')[1];
  assert.equal(C.desempaquetarPlatos(mal), null);
  assert.equal(C.normalizarMenuJuntos({ v: 2, semana: SEMANA, ids: '', ad, ia: { base: 'abc', p: mal } }).ia, undefined);
});

// La lista de la compra para los dos (C-NUT-JUNTOS-11): cada uno publica el factor de sus raciones de los platos
// comunes, y la lista suma las del otro.
const gramosDe = l => { const o = {}; for (const s of l.secciones) for (const x of s.items) o[x.id] = x.gramos; return o; };
const estadoLista = x => ({ perfil: {}, medidas: [], nutricion: { comidas: 4, dieta: 'omnivora', alergias: [], evitar: [], gustos: {}, ...x.n } });
test('C-NUT-JUNTOS-11: la lista de la compra suma las raciones de la pareja en la comida y la cena comunes', () => {
  const A = PERFILES.hombre, B = PERFILES.mujer;
  const r = resolver(A, B);
  const ma = menuDe(A, r).menu, mb = menuDe(B, r).menu;
  // Lo que publica él: solo los códigos de sus platos comunes y el factor redondeado a 0,1; y lo lee ella.
  const enviado = C.publicacion({ semana: SEMANA, ids: [], h: ma.juntos.h, r: C.racionesDe(ma) });
  assert.deepEqual(Object.keys(enviado.r).sort(), ['f', 'h', 'v']);
  assert.match(enviado.r.f, /^([0-9a-z]{6}|-{6}){28}$/);
  const llega = C.normalizarMenuJuntos(JSON.parse(JSON.stringify(enviado)));
  const suyas = C.racionesPareja(mb, llega.r);
  const comunes = mb.dias.reduce((n, d) => n + d.comida.platos.length + d.cena.platos.length, 0);
  assert.ok(comunes >= 14);
  assert.equal(suyas.length, comunes, 'todos los platos comunes');
  for (const x of suyas) {
    const f = ma.dias[x.d][x.c].platos[x.i].f;
    assert.equal(x.f, Math.round(Math.min(1.8, Math.max(0.3, f)) * 10) / 10);
    assert.equal(x.r, mb.dias[x.d][x.c].platos[x.i].r);
  }
  // La suma: lo de ella más esos platos con las raciones de él, ingrediente a ingrediente.
  const SB = estadoLista(B);
  const solo = gramosDe(M.listaCompra(mb, SB)), juntos = gramosDe(M.listaCompra(mb, SB, { pareja: suyas }));
  const deEl = structuredClone(mb);
  for (const d of deEl.dias) for (const cm of Object.values(d)) { cm.platos = []; cm.extras = []; }
  for (const x of suyas) deEl.dias[x.d][x.c].platos[x.i] = { r: x.r, f: x.f };
  const suyo = gramosDe(M.listaCompra(deEl, SB));
  for (const id of new Set([...Object.keys(solo), ...Object.keys(suyo)])) {
    assert.ok(Math.abs((juntos[id] || 0) - (solo[id] || 0) - (suyo[id] || 0)) <= 1, `${id}: ${juntos[id]} ≠ ${solo[id]} + ${suyo[id]}`);
  }
  assert.ok(Object.values(juntos).reduce((a, b) => a + b, 0) > Object.values(solo).reduce((a, b) => a + b, 0) * 1.3);
  // Solo los días que cubre la lista.
  const desdeJueves = gramosDe(M.listaCompra(mb, SB, { dias: [3, 4, 5, 6], pareja: suyas }));
  const soloJueves = gramosDe(M.listaCompra(mb, SB, { dias: [3, 4, 5, 6] }));
  const deElJueves = structuredClone(deEl); for (let d = 0; d < 3; d++) for (const cm of Object.values(deElJueves.dias[d])) cm.platos = [];
  const suyoJueves = gramosDe(M.listaCompra(deElJueves, SB));
  for (const id of Object.keys(desdeJueves)) assert.ok(Math.abs(desdeJueves[id] - (soloJueves[id] || 0) - (suyoJueves[id] || 0)) <= 1, id);
  // Un plato común cambiado a mano aquí ya no se suma (ya no es para los dos).
  const cambiado = structuredClone(mb);
  cambiado.dias[2].cena.platos = [{ r: 'tortilla-francesa-ensalada', f: 1 }];
  const sinEse = C.racionesPareja(cambiado, llega.r);
  assert.equal(sinEse.length, comunes - mb.dias[2].cena.platos.length);
  assert.ok(sinEse.every(x => !(x.d === 2 && x.c === 'cena')));
});

test('C-NUT-JUNTOS-11: lo publicado no delata el riñón ni la relación difícil con la comida', () => {
  const A = PERFILES.hombre, B = PERFILES.mujer;
  const r = resolver(A, B);
  const ma = menuDe(A, r).menu;
  // Platos más pequeños o más grandes de lo normal (como con el riñón, 0,3, o con un suelo de energía): se publican
  // dentro del margen normal de cada plato, nunca por debajo de 0,4.
  const raro = structuredClone(ma);
  raro.dias.forEach((d, k) => { for (const c of ['comida', 'cena']) for (const x of d[c].platos) x.f = k % 2 ? 0.3 : 1.8; });
  const pub = C.racionesDe(raro);
  for (const x of pub.platos) {
    const [, hi] = M.rangoPlato(x.r, x.c);
    assert.ok(x.f >= 0.4 && x.f <= hi + 1e-9, `${x.r} ×${x.f}`);
  }
  const leido = C.leerRaciones(C.escribirRaciones(pub));
  assert.ok(leido.platos.every(x => x.f >= 0.4), 'ningún factor publicado por debajo de 0,4');
  // Y un 0,3 que llegue de fuera no se acepta (solo existiría con el riñón).
  const tres = C.escribirRaciones(pub);
  const k = tres.f.search(/[0-9a-z]{6}/);
  assert.equal(C.leerRaciones({ ...tres, f: tres.f.slice(0, k + 5) + '3' + tres.f.slice(k + 6) }), null);
});

// Con riñón o relación difícil con la comida: se publica lo que racionaría alguien sin ese cuidado con los mismos
// platos (racionesSinCuidado), nunca nada calculado con él. Se compara con quien no lo tiene en muchas semanas.
const sinCuidado = x => ({ d: { ...x.d, renal: false, tca: false }, n: { ...x.n, renal: false, tca: false } });
const huecosBase = pub => {
  const l = C.leerRaciones(C.escribirRaciones(pub));
  return l.platos.filter(x => x.f === Math.round(M.acotarPlato(x.r, x.c, 1) * 10) / 10).length / l.platos.length;
};
test('C-NUT-JUNTOS-11: con el riñón o la relación difícil con la comida, lo publicado se reparte como el de cualquiera', () => {
  const otro = { renal: PERFILES.mujer, tca: PERFILES.hombre };
  for (const cuidado of ['renal', 'tca']) {
    const X = PERFILES[cuidado], gemelo = sinCuidado(X);
    const con = [], sin = [];
    for (let k = 0; k < 8; k++) {
      const semilla = 1000 + k * 7;
      const r = resolver(X, otro[cuidado], {}, {}, semilla), rg = resolver(gemelo, otro[cuidado], {}, {}, semilla);
      const menu = menuDe(X, r).menu, mg = menuDe(gemelo, rg).menu;
      const pub = C.racionesSinCuidado(menu, ctxDe(gemelo));
      assert.ok(pub, `${cuidado}: publica sus raciones`);
      const normal = C.racionesDe(menu);
      assert.equal(pub.h, normal.h);
      assert.deepEqual(pub.platos.map(({ d, c, i, r: id }) => [d, c, i, id]), normal.platos.map(({ d, c, i, r: id }) => [d, c, i, id]), 'los mismos huecos');
      // Nada calculado con el cuidado: cambiar las raciones propias (las del riñón o las de la relación difícil con
      // la comida) no cambia nada de lo publicado.
      const otras = structuredClone(menu);
      for (const d of otras.dias) for (const cm of Object.values(d)) for (const x of cm.platos) x.f = 0.3;
      assert.deepEqual(C.racionesSinCuidado(otras, ctxDe(gemelo)), pub);
      // Si no se puede racionar así (sin contexto, o uno que falla), la misma forma de siempre, con su huella y sus
      // huecos: nunca un `r` vacío que solo publicaría quien tiene el cuidado.
      for (const malo of [null, { ...ctxDe(gemelo), objetivo: { ok: false } }]) {
        const sinCtx = C.racionesSinCuidado(menu, malo);
        assert.equal(sinCtx.h, normal.h);
        assert.deepEqual(sinCtx.platos.map(({ d, c, i, r: id }) => [d, c, i, id]), normal.platos.map(({ d, c, i, r: id }) => [d, c, i, id]));
        assert.ok(C.leerRaciones(C.escribirRaciones(sinCtx)), 'se lee como cualquier otra');
      }
      con.push(huecosBase(pub)); sin.push(huecosBase(C.racionesDe(mg)));
    }
    // Ni todo a la ración base ni una proporción de huecos base distinta de la de quien no tiene ese cuidado.
    const media = v => v.reduce((a, b) => a + b, 0) / v.length;
    assert.ok(con.every(x => x < 1), `${cuidado}: una semana entera a la ración base`);
    assert.ok(media(con) < 0.3, `${cuidado}: ${(100 * media(con)).toFixed(0)} % de huecos a la ración base`);
    assert.ok(Math.abs(media(con) - media(sin)) < 0.1, `${cuidado}: ${(100 * media(con)).toFixed(0)} % frente a ${(100 * media(sin)).toFixed(0)} %`);
  }
});

test('C-NUT-JUNTOS-11: sin las raciones de la pareja, o si no se entienden, la lista lleva solo las propias', () => {
  const A = PERFILES.hombre, B = PERFILES.mujer;
  const r = resolver(A, B);
  const ma = menuDe(A, r).menu, mb = menuDe(B, r).menu;
  const bien = C.publicacion({ semana: SEMANA, ids: [], h: ma.juntos.h, r: C.racionesDe(ma) });
  const leer = rr => { const n = C.normalizarMenuJuntos({ ...bien, r: rr }); assert.ok(n, 'el resto del documento sigue valiendo'); return n.r; };
  // Una versión anterior (sin el campo): el documento vale y no hay raciones.
  const { r: _, ...viejo } = bien;
  assert.equal(C.normalizarMenuJuntos(viejo).r, undefined);
  // Formas raras: el campo entero se ignora.
  const f = bien.r.f;
  const lleno = f.search(/[0-9a-z]{6}/);
  for (const [que, rr] of [
    ['otra versión', { ...bien.r, v: 2 }],
    ['otro largo', { ...bien.r, f: f.slice(6) }],
    ['más largo', { ...bien.r, f: f + '------' }],
    ['código desconocido', { ...bien.r, f: f.slice(0, lleno) + 'zzzzza' + f.slice(lleno + 6) }],
    ['factor enorme', { ...bien.r, f: f.slice(0, lleno + 5) + 'z' + f.slice(lleno + 6) }],
    ['factor 0', { ...bien.r, f: f.slice(0, lleno + 5) + '0' + f.slice(lleno + 6) }],
    ['símbolos', { ...bien.r, f: f.slice(0, lleno) + '<scrip' + f.slice(lleno + 6) }],
    ['huella rara', { ...bien.r, h: '<x>' }],
    ['no es un objeto', 'abc'],
    ['lista', [1, 2]],
  ]) assert.equal(leer(rr), undefined, que);
  // Bien formado pero de otro menú común (otra huella) o con otro plato en un hueco: tampoco se suma nada.
  assert.equal(C.racionesPareja(mb, C.leerRaciones({ ...bien.r, h: C.escribirRaciones({ h: 'otra', platos: [] }).h })), null);
  const otroPlato = C.escribirRaciones({ h: ma.juntos.h, platos: [{ d: 0, c: 'comida', i: 0, r: RECETAS.find(x => x.id !== mb.dias[0].comida.platos[0].r && x.c.includes('comida')).id, f: 1 }] });
  assert.equal(C.racionesPareja(mb, C.leerRaciones(otroPlato)), null);
  assert.equal(C.racionesPareja(mb, null), null);
  // Y la lista con `pareja` nula o vacía es la de siempre.
  const SB = estadoLista(B);
  assert.deepEqual(M.listaCompra(mb, SB, { pareja: null }), M.listaCompra(mb, SB));
  assert.deepEqual(M.listaCompra(mb, SB, { pareja: [] }), M.listaCompra(mb, SB));
  // Sin menú común (menú propio) no se publican raciones: los 28 huecos vacíos, con el mismo largo.
  const propio = M.montarSemana(ctxDe(A));
  assert.equal(C.racionesDe(propio), null);
  const vacio = C.publicacion({ semana: SEMANA, ids: [] }).r;
  assert.equal(JSON.stringify(vacio).length, JSON.stringify(bien.r).length);
  assert.equal(vacio.f, '-'.repeat(6 * 28));
});

test('C-NUT-JUNTOS-3: la resolución es simétrica y determinista (f(a, b) = f(b, a), y lo mismo cada vez)', () => {
  const nombres = Object.keys(PERFILES);
  for (const i of nombres) for (const j of nombres) {
    if (i > j) continue;
    const [a, b] = par(PERFILES[i], PERFILES[j]);
    const r1 = C.resolverComun(a, b, SEMANA, SEMILLA), r2 = C.resolverComun(b, a, SEMANA, SEMILLA);
    assert.deepEqual(r1, r2, `${i} y ${j}`);
    assert.deepEqual(C.resolverComun(a, b, SEMANA, SEMILLA), r1);
  }
  // Otra semilla de pareja u otra vuelta: otros platos.
  const A = PERFILES.hombre, B = PERFILES.mujer;
  const x = resolver(A, B), y = resolver(A, B, {}, {}, SEMILLA + 1), z = resolver(A, B, { vuelta: 1 });
  assert.notDeepEqual(x.comun.platos, y.comun.platos);
  assert.notDeepEqual(x.comun.platos, z.comun.platos);
  assert.notEqual(x.comun.huella, z.comun.huella);
});

test('C-NUT-JUNTOS-3: alergias cruzadas: los platos comunes valen a los dos y cumplen las frecuencias de AESAN', () => {
  const A = PERFILES.sinPescado, B = PERFILES.sinHuevo;
  const r = resolver(A, B);
  assert.equal(r.estado, 'ok');
  const ids = r.comun.platos.flatMap(d => [...d.comida, ...d.cena]);
  assert.equal(new Set(ids).size, 14 + r.comun.platos.filter(d => d.comida.length > 1).length + r.comun.platos.filter(d => d.cena.length > 1).length, 'sin repetir');
  for (const x of [A, B]) {
    const p = prefsDe(x);
    for (const id of ids) assert.ok(R.adaptarReceta(R.receta(id), p), `${id} no vale para una de las dos personas`);
  }
  assert.ok(C.cumpleComun(r.comun.platos, r.comunes, r.s));
  // Sin pescado en la intersección no se exige pescado; las legumbres, siempre (al menos 4).
  const pN = M.preferencias({ comidas: 3 }, C.NEUTRO);
  const esq = { dias: r.comun.platos.map(d => ({ comida: { platos: d.comida.map(id => ({ r: id, f: 1 })), extras: [] }, cena: { platos: d.cena.map(id => ({ r: id, f: 1 })), extras: [] } })) };
  const f = M.resumenSemana(esq, pN).frecuencias;
  assert.ok(f.legumbre >= 4 && f.pescado === 0 && f.huevo === 0 && f.procesada <= 1 && f.carneRoja <= 1 && f.carne <= 3, JSON.stringify(f));
});

test('C-NUT-JUNTOS-5: los mismos platos en comida y cena, cada uno con sus raciones y su desayuno', () => {
  const A = PERFILES.hombre, B = PERFILES.mujer;
  const r = resolver(A, B);
  const ma = menuDe(A, r), mb = menuDe(B, r);
  assert.ok(ma.ok && mb.ok);
  assert.deepEqual(principales(ma.menu), principales(mb.menu));
  assert.deepEqual(principales(ma.menu), r.comun.platos.map(d => [d.comida, d.cena]));
  // Raciones distintas: él come más que ella con los mismos platos.
  const fa = ma.menu.dias.flatMap(d => [...d.comida.platos, ...d.cena.platos].map(y => y.f));
  const fb = mb.menu.dias.flatMap(d => [...d.comida.platos, ...d.cena.platos].map(y => y.f));
  assert.notDeepEqual(fa, fb);
  const pA = M.prefsDeCtx(ctxDe(A)), pB = M.prefsDeCtx(ctxDe(B));
  const kA = ma.menu.dias.reduce((s, d) => s + M.resumenDia(d, pA).kcal, 0), kB = mb.menu.dias.reduce((s, d) => s + M.resumenDia(d, pB).kcal, 0);
  assert.ok(kA > kB * 1.2, `${kA} frente a ${kB}`);
  // Cada uno, dentro de su objetivo como con su menú propio (C-NUT-MENU-5).
  for (const [x, m] of [[A, ma.menu], [B, mb.menu]]) {
    const ctx = ctxDe(x), p = M.prefsDeCtx(ctx);
    const propio = M.montarSemana(ctx);
    const fuera = mm => mm.dias.filter(d => !M.dentro(M.resumenDia(d, p), ctx.objetivo)).length;
    assert.ok(fuera(m) <= fuera(propio));
    deSuCandidatas(m, x);
    assert.equal(m.juntos.h, r.comun.huella);
    for (let d = 0; d < 7; d++) { assert.ok(C.esComun(m, d, 'comida') && C.esComun(m, d, 'cena')); assert.ok(!C.esComun(m, d, 'desayuno')); }
  }
  // Un hueco cambiado a mano ya no es común (la marca se quita).
  const otro = structuredClone(ma.menu);
  otro.dias[2].cena.platos = [{ r: 'tortilla-francesa-ensalada', f: 1 }];
  assert.ok(!C.esComun(otro, 2, 'cena') && C.esComun(otro, 2, 'comida'));
});

test('C-NUT-JUNTOS-5: el riñón en uno y la relación difícil con la comida en el otro: suelos, techos y sin cifras intactos', () => {
  const A = PERFILES.renal, B = PERFILES.tca;
  const r = resolver(A, B);
  assert.equal(r.estado, 'ok');
  const ma = menuDe(A, r), mb = menuDe(B, r, null, { sinCifras: true });
  assert.ok(ma.ok && mb.ok);
  assert.deepEqual(principales(ma.menu), principales(mb.menu));
  // Riñón (C-NUT-SEG-8): nunca más días que su menú propio por debajo del suelo de energía o por encima del techo de
  // proteína, y los factores hasta 0,3.
  const ctx = ctxDe(A), p = M.prefsDeCtx(ctx), duros = M.limitesDuros(ctx.objetivo);
  const rotos = m => m.dias.filter(d => { const v = M.desvio(M.resumenDia(d, p), ctx.objetivo); return v.k < duros.sueloK - 0.005 || v.p > duros.techoP + 0.005; }).length;
  assert.ok(rotos(ma.menu) <= rotos(M.montarSemana(ctx)));
  assert.deepEqual(ma.menu.seg, ['renal']);
  // Sin cifras (C-NUT-SEG-4): ni textos de la IA ni avisos con energía o proteína.
  assert.equal(mb.menu.fuente, undefined);
  assert.equal(mb.menu.ia, undefined);
  assert.doesNotMatch(JSON.stringify(mb.menu.avisos || []), /kcal|energ|prote/i);
  deSuCandidatas(ma.menu, A); deSuCandidatas(mb.menu, B);
});

test('C-NUT-JUNTOS-5 (M3): con riñón, los límites duros nunca quedan peor con los platos comunes que con su menú', () => {
  // Riñón, relación difícil con la comida y vegetariana, 48 kg y 151 cm: el caso de la revisión.
  const RTV = { d: { sexo: 'm', peso: 48, altura: 151, edad: 26, dias: 3, objetivos: ['salud'], nivel: 1, renal: true, tca: true }, n: { renal: true, tca: true, dieta: 'vegetariana', comidas: 5 } };
  const SEM = '2026-W51';
  const ctx = (x, r) => ({ ...ctxDe(x, r), semana: SEM });
  const px = M.prefsDeCtx(ctx(RTV)), ax = C.adaptacionesDe(px);
  const propuestaDe = (cx, semilla) => ({ dias: M.montarSemana({ ...cx, semilla }).dias.map((d, i) => ({ dia: i + 1, comidas: Object.entries(d).map(([c, cm]) => ({ comida: c, platos: cm.platos.map(y => y.r) })) })) });
  const resolverCon = (y, semilla) => {
    const py = M.prefsDeCtx(ctx(y)), ay = C.adaptacionesDe(py);
    const a = C.publicacion({ semana: SEM, ids: C.idsPublicables(px, ay), ad: ax }), b = C.publicacion({ semana: SEM, ids: C.idsPublicables(py, ax), ad: ay });
    return C.resolverComun(a, b, SEM, semilla);
  };
  // El propio, comparado consigo mismo, no empeora; con las raciones de un día subidas, sí.
  const propio = ctx(RTV), suyo = M.montarSemana(propio);
  assert.equal(C.peorEnLimitesDuros(suyo, propio), false);
  const inflado = structuredClone(suyo);
  // El día con más proteína (con el riñón los platos pueden ir a 0,3 y el resto lo ponen los complementos).
  const pp = M.prefsDeCtx(propio), dMax = suyo.dias.map(d => M.desvio(M.resumenDia(d, pp), propio.objetivo).p).reduce((b, v, i, a) => (v > a[b] ? i : b), 0);
  for (const cm of Object.values(inflado.dias[dMax])) for (const y of cm.platos) y.f *= 1.8;
  assert.equal(C.peorEnLimitesDuros(inflado, propio), true, 'un día con más proteína tiene que salir peor');
  // Un caso real en que los platos comunes con la elección de la IA lo empeoraban: se rechazan.
  const r = resolverCon(PERFILES.sinHuevo, 13007);
  assert.equal(r.estado, 'ok');
  // Qué elección de la IA lo empeora depende del recetario: se busca entre las primeras semillas de la propuesta.
  let m = null;
  for (let q = 0; q < 60 && !m; q++) { const x = C.menuDeComun(ctx(RTV, r), r.comun, propuestaDe(ctx(RTV, r), q), { s: r.s, sinCifras: true }); if (!x.ok) m = x; }
  assert.ok(m, 'alguna elección de la IA lo empeora');
  assert.match(m.motivo, /límites de seguridad|no cuadraban las raciones/); // se rechaza antes o después de racionar
  // Y en todo lo que se acepta, ningún día pasa del techo de proteína ni baja del suelo de energía más que con el suyo.
  const base = C.excesoDuro(suyo, propio);
  let aceptados = 0;
  for (const [nom, y] of Object.entries({ hombre: PERFILES.hombre, mujer: PERFILES.mujer, sinHuevo: PERFILES.sinHuevo })) for (let k = 0; k < 6; k++) {
    const rr = resolverCon(y, k * 1000 + 7);
    if (rr.estado !== 'ok') continue;
    for (const q of [0, 2]) {
      const cx = ctx(RTV, rr);
      const mm = C.menuDeComun(cx, rr.comun, q ? propuestaDe(cx, q * 31 + 5) : null, { s: rr.s, sinCifras: true });
      if (!mm.ok) continue;
      aceptados++;
      const e = C.excesoDuro(mm.menu, cx), b = base;
      assert.ok(e.dias <= b.dias && e.k <= b.k + 0.001 && e.p <= b.p + 0.001, `${nom} ${k} q${q}: ${JSON.stringify(e)} frente a ${JSON.stringify(base)}`);
    }
  }
  assert.ok(aceptados > 0);
});

test('C-NUT-JUNTOS-5 (M3): la referencia de los límites duros es su menú propio, sin la intersección', () => {
  // Con riñón y una intersección de solo 6-13 platos muy proteicos (con más, el motor ya no pasa del techo), hasta el menú de reglas con esos platos pasa del
  // techo de proteína algún día: comparado con su menú propio (que no pasa), es peor y se rechaza.
  const RTV = { d: { sexo: 'm', peso: 48, altura: 151, edad: 26, dias: 3, objetivos: ['salud'], nivel: 1, renal: true, tca: true }, n: { renal: true, tca: true, dieta: 'vegetariana', comidas: 5 } };
  const p0 = prefsDe(RTV);
  const prot = id => { const pl = R.plato({ r: id, f: 1 }, p0); return pl ? pl.macros.p / Math.max(1, pl.macros.kcal) : 0; };
  const orden = [...C.idsPublicables(p0)].sort((a, b) => prot(b) - prot(a) || (a < b ? -1 : 1));
  // El primer caso (tamaño de intersección y semana) con el que el menú de reglas pasa del techo: depende del afinado y
  // del recetario (sin tofu en la vegetariana, C-NUT-REC-4, los platos muy proteicos son menos).
  const conInter = (k, semana) => ({ ...ctxDe(RTV, orden.slice(0, k)), semana });
  let cx = null;
  busca: for (const semana of [SEMANA, '2026-W10', '2026-W51', '2026-W30']) for (const k of [10, 9, 8, 11, 12, 13, 7, 6]) {
    const c = conInter(k, semana);
    if (C.excesoDuro(M.montarSemana(c), c).p > 0.005) { cx = c; break busca; }
  }
  assert.ok(cx, 'hay un caso que pasa del techo con la intersección');
  const conLosDos = M.montarSemana(cx);
  assert.ok(C.excesoDuro(conLosDos, cx).p > 0.005, 'el caso tiene que pasar del techo con la intersección');
  const propio = { ...ctxDe(RTV), semana: cx.semana };
  assert.deepEqual(C.excesoDuro(M.montarSemana(propio), propio), { dias: 0, k: 0, p: 0 });
  assert.equal(C.peorEnLimitesDuros(conLosDos, cx), true);
  // El propio, memorizado por contexto (B-e): el mismo resultado, sin rehacerlo.
  assert.equal(C.excesoPropio(cx), C.excesoPropio({ ...cx }));
});

test('C-NUT-JUNTOS-5 (M3): con relación difícil con la comida, un día por debajo del suelo de energía es peor', () => {
  // TCA: el suelo de energía es el objetivo (C-NUT-SEG-8). Su menú propio no baja de él ningún día. Un día un poco por
  // debajo (menos que el margen con que se cuentan los días fuera) ya es peor: lo decide el suelo, no la cuenta de días.
  const x = PERFILES.tca, ctx = ctxDe(x), p = M.prefsDeCtx(ctx);
  assert.equal(M.limitesDuros(ctx.objetivo).sueloK, 0);
  const suyo = M.montarSemana(ctx);
  assert.equal(C.peorEnLimitesDuros(suyo, ctx), false);
  // Las raciones van de 0,05 en 0,05: se busca bajar un plato de un día lo justo.
  let m = null;
  busca: for (let d = 0; d < 7; d++) for (const [c, cm] of Object.entries(suyo.dias[d])) for (let i = 0; i < cm.platos.length; i++) for (let paso = 1; paso <= 12; paso++) {
    const prueba = structuredClone(suyo);
    prueba.dias[d][c].platos[i].f = Math.round((cm.platos[i].f - 0.05 * paso) * 100) / 100;
    const kd = M.desvio(M.resumenDia(prueba.dias[d], p), ctx.objetivo).k;
    if (kd < -0.005) break;
    if (kd < -0.001) { m = prueba; break busca; }
  }
  assert.ok(m, 'hay un plato que deja el día justo por debajo del suelo');
  const e = C.excesoDuro(m, ctx);
  assert.equal(e.dias, 0, 'no cuenta como día fuera');
  assert.ok(e.k > 0);
  assert.equal(C.peorEnLimitesDuros(m, ctx), true);
});

test('C-NUT-JUNTOS-5: si un plato común no pasa el validador de alguien, lo rechaza y nunca se le sirve', () => {
  const A = PERFILES.hombre, B = PERFILES.sinPescado;
  const r = C.resolverComun(pub(A), pub(A), SEMANA, SEMILLA); // la elección de A con A: lleva pescado
  const conPescado = r.comun.platos.flatMap(d => [...d.comida, ...d.cena]).some(id => !R.adaptarReceta(R.receta(id), prefsDe(B)));
  assert.ok(conPescado);
  const mb = C.menuDeComun(ctxDe(B), r.comun);
  assert.equal(mb.ok, false);
  // Y los fijos nunca se cambian: o pasan todos tal cual, o el validador los rechaza enteros.
  const v = P.menuConPropuesta(ctxDe(B), { dias: r.comun.platos.map((d, i) => ({ dia: i + 1, comidas: [{ comida: 'comida', platos: d.comida }, { comida: 'cena', platos: d.cena }] })) }, { fijos: ['comida', 'cena'] });
  assert.equal(v.fuente, 'reglas');
  assert.equal(v.comun, false);
});

test('C-NUT-JUNTOS-5 (B7): los arreglos de frecuencias solo tocan el desayuno y la merienda, nunca los platos comunes', () => {
  // Semana común con huevo en la comida o la cena del lunes; la «IA» pide huevo en todos los desayunos: sobran huevos
  // y el validador tiene que arreglarlo cambiando desayunos (el primero que encuentra sería la comida del lunes).
  const A = PERFILES.hombre;
  const ids = C.idsPublicables(prefsDe(A));
  const pN = M.preferencias({ comidas: 3 }, C.NEUTRO);
  const huevo = new Set(M.candidatas(pN).comida.concat(M.candidatas(pN).cena).filter(x => x.huevo).map(x => x.rec.id));
  let platos = null;
  for (let s = 1; s < 400 && !platos; s++) { const pl = C.eleccionReglas(ids, SEMANA, s); if (pl && [...pl[0].comida, ...pl[0].cena].some(id => huevo.has(id))) platos = pl; }
  assert.ok(platos, 'una semana común con huevo el lunes');
  const ctx = ctxDe(A, ids);
  const cand = M.candidatas(M.prefsDeCtx(ctx));
  const conHuevo = cand.desayuno.filter(x => x.huevo && x.rec.pl === 'unico').map(x => x.rec.id);
  assert.ok(conHuevo.length >= 2);
  const reglas = M.montarSemana(ctx);
  const dias = platos.map((d, i) => ({
    dia: i + 1,
    comidas: Object.entries(reglas.dias[i]).map(([c, cm]) => ({ comida: c, platos: c === 'desayuno' ? [conHuevo[i % conHuevo.length]] : c === 'comida' ? d.comida : c === 'cena' ? d.cena : cm.platos.map(x => x.r) })),
  }));
  const v = P.menuConPropuesta(ctx, { dias }, { fijos: ['comida', 'cena'] });
  assert.equal(v.fuente, 'ia', v.motivo);
  assert.deepEqual(principales(v.menu), platos.map(d => [d.comida, d.cena]));
  assert.ok(v.menu.ia.ajustados > 0, 'el validador tuvo que arreglar desayunos');
  // Y por la vía de menuDeComun: los platos comunes salen tal cual o se rechazan.
  const m = C.menuDeComun(ctx, { platos, huella: 'x', fuente: 'reglas' }, { dias });
  if (m.ok) assert.deepEqual(principales(m.menu), platos.map(d => [d.comida, d.cena]));
});

test('C-NUT-JUNTOS-3 (B2): un rechazo prueba la semilla siguiente; si se rechazan todas, «rechazado» para los dos', () => {
  const A = PERFILES.hombre, B = PERFILES.mujer;
  const r = resolver(A, B);
  const otra = resolver(A, B, { no: [r.comun.huella] });
  assert.equal(otra.estado, 'ok');
  assert.equal(otra.comun.fuente, 'reglas');
  assert.notEqual(otra.comun.huella, r.comun.huella);
  const [a, b] = par(A, B, { no: [r.comun.huella] });
  assert.deepEqual(C.resolverComun(b, a, SEMANA, SEMILLA), otra);
  // Rechazadas todas las que se prueban: «rechazado» (cada uno, su menú).
  const no = [];
  let x = r;
  for (let i = 0; i <= C.OTRAS_SEMILLAS && x.estado === 'ok'; i++) { no.push(x.comun.huella); x = resolver(A, B, { no: [...no] }); }
  assert.equal(x.estado, 'rechazado');
  // El rechazo de cualquiera de los dos vale para los dos.
  assert.deepEqual(resolver(A, B, {}, { no: [...no] }), x);
});

test('C-NUT-JUNTOS-4: la elección de la IA de un móvil (para la misma base) manda; con dos, la de huella menor', () => {
  const A = PERFILES.hombre, B = PERFILES.mujer;
  const r = resolver(A, B);
  // Dos «elecciones de la IA»: las de reglas con otras semillas (cumplen las reglas comunes).
  const ia1 = C.eleccionReglas(r.comunes, SEMANA, 7, r.s), ia2 = C.eleccionReglas(r.comunes, SEMANA, 8, r.s);
  const x = resolver(A, B, { ia: { base: r.base, platos: ia1 } });
  assert.equal(x.comun.fuente, 'ia');
  assert.deepEqual(x.comun.platos, ia1);
  const y = resolver(A, B, { ia: { base: r.base, platos: ia1 } }, { ia: { base: r.base, platos: ia2 } });
  const z = resolver(B, A, { ia: { base: r.base, platos: ia2 } }, { ia: { base: r.base, platos: ia1 } });
  assert.deepEqual(y, z);
  const menor = [ia1, ia2].map(pl => ({ pl, h: C.huellaPlatos(r.base, pl) })).sort((u, v) => (u.h < v.h ? -1 : 1))[0];
  assert.deepEqual(y.comun.platos, menor.pl);
  // Para otra base (otra vuelta, otras candidatas) no vale: las reglas.
  assert.equal(resolver(A, B, { ia: { base: 'otra', platos: ia1 } }).comun.fuente, 'reglas');
  // Con un plato que la otra persona no puede comer, tampoco (no está en la intersección).
  const C2 = PERFILES.sinPescado;
  const rr = resolver(A, C2);
  const deA = C.resolverComun(pub(A), pub(A), SEMANA, SEMILLA).comun.platos; // con pescado
  assert.equal(resolver(A, C2, { ia: { base: rr.base, platos: deA } }).comun.fuente, 'reglas');
  // Y el móvil que propone pasa lo de su IA por su validador con la comida y la cena fijas, con su propia propuesta
  // para el desayuno y la merienda (la del otro móvil, sin ella).
  const ctx = ctxDe(A, r);
  const suIA = M.montarSemana({ ...ctx, semilla: 9 });
  const conIA1 = suIA.dias.map((d, i) => ({ ...d, comida: { platos: ia1[i].comida.map(id => ({ r: id })) }, cena: { platos: ia1[i].cena.map(id => ({ r: id })) } }));
  const propuesta = { resumen: 'Semana de cuchara.', dias: conIA1.map((d, i) => ({ dia: i + 1, nota: 'Hoy, cuchara.', comidas: Object.entries(d).map(([c, cm]) => ({ comida: c, platos: cm.platos.map(q => q.r) })) })) };
  const m = menuDe(A, x, propuesta);
  assert.ok(m.ok);
  assert.equal(m.menu.fuente, 'ia');
  assert.equal(m.menu.juntos.ia, true);
  assert.deepEqual(principales(m.menu), ia1.map(d => [d.comida, d.cena]));
  // Sus platos son los que eligió: la nota de cada día y el resumen se quedan.
  assert.equal(m.menu.ia.resumen, 'Semana de cuchara.');
  assert.deepEqual(m.menu.ia.dias, Array(7).fill('Hoy, cuchara.'));
});

test('C-NUT-JUNTOS-4 (M1): la nota y el resumen de la IA no se quedan si la comida y la cena finales son otras', () => {
  const A = PERFILES.hombre, B = PERFILES.mujer;
  const r = resolver(A, B);
  const ctx = ctxDe(A, r);
  const suIA = M.montarSemana({ ...ctx, semilla: 9 }); // su IA eligió otras comidas y cenas (p. ej. las de la pareja llegaron antes)
  // El martes, la comida y la cena de la propuesta coinciden con las comunes; el resto de días, no.
  const dias = suIA.dias.map((d, i) => ({
    dia: i + 1, nota: `Hoy la comida es ${d.comida.platos[0].r}.`,
    comidas: Object.entries(d).map(([c, cm]) => ({ comida: c, platos: i === 1 && c === 'comida' ? r.comun.platos[1].comida : i === 1 && c === 'cena' ? r.comun.platos[1].cena : cm.platos.map(q => q.r) })),
  }));
  assert.notDeepEqual(suIA.dias.map(d => d.comida.platos.map(x => x.r)), r.comun.platos.map(d => d.comida));
  const m = menuDe(A, r, { resumen: 'Lentejas el lunes.', dias });
  assert.ok(m.ok);
  assert.equal(m.menu.fuente, 'ia');
  assert.equal(m.menu.ia.resumen, undefined, 'el resumen hablaría de otros platos');
  const notas = m.menu.ia.dias || [];
  assert.equal(notas[1], dias[1].nota, 'el día que coincide conserva su nota');
  for (let i = 0; i < 7; i++) if (i !== 1) assert.ok(!notas[i], `día ${i + 1}: sin nota`);
});

test('C-NUT-JUNTOS-7 (B2): respaldo: sin la pareja, con pocos platos en común, sin semana que cuadre o de una semana anterior', () => {
  assert.equal(C.resolverComun(pub(PERFILES.hombre), null, SEMANA, SEMILLA).estado, 'esperando');
  assert.equal(C.resolverComun(null, pub(PERFILES.hombre), SEMANA, SEMILLA).estado, 'esperando');
  // B7: con 13 en común, «pocos» (no se intenta); con 14, se intenta (y con estos no cuadra: «nocuadra»).
  const ids = C.idsPublicables(prefsDe(PERFILES.hombre));
  const conN = n => C.resolverComun(C.publicacion({ semana: SEMANA, ids: ids.slice(0, n) }), pub(PERFILES.mujer), SEMANA, SEMILLA);
  assert.equal(conN(13).estado, 'pocos');
  assert.equal(conN(13).comunes.length, 13);
  assert.equal(conN(14).estado, 'nocuadra');
  assert.equal(conN(10).estado, 'pocos');
  // La pareja aún no ha abierto la app esta semana: sus candidatas de la anterior valen (supuestas), sin su vuelta.
  const pasada = C.publicacion({ semana: '2026-W49', ids: C.idsPublicables(prefsDe(PERFILES.mujer)), vuelta: 5, h: 'deantes' });
  const r = C.resolverComun(pub(PERFILES.hombre), pasada, SEMANA, SEMILLA);
  assert.equal(r.estado, 'ok');
  assert.equal(r.supuesta, true);
  assert.equal(r.vuelta, 0);
});

test('C-NUT-JUNTOS-3: vegetariana con quien come de todo: los platos comunes salen con el reparto vegetariano', () => {
  const r = resolver(PERFILES.vegetariana, PERFILES.hombre);
  assert.equal(r.estado, 'ok');
  const ma = menuDe(PERFILES.hombre, r), mb = menuDe(PERFILES.vegetariana, r);
  assert.ok(ma.ok && mb.ok);
  deSuCandidatas(mb.menu, PERFILES.vegetariana);
});

test('C-NUT-JUNTOS-10 (M4): con celiaquía en uno, los dos ven la versión sin gluten de los platos comunes', async () => {
  const A = { d: PERFILES.mujer.d, n: { alergias: ['gluten'] } }, B = PERFILES.hombre;
  const r = resolver(A, B);
  assert.equal(r.estado, 'ok');
  assert.ok(Object.keys(r.s).length, 'hay cambios para los dos');
  // Algún plato común con gluten en la receta original (pasta, pan…): para los dos sale sin gluten.
  const ids = r.comun.platos.flatMap(d => [...d.comida, ...d.cena]);
  const adaptados = ids.filter(id => conGluten(R.receta(id).i));
  const ma = menuDe(A, r), mb = menuDe(B, r);
  assert.ok(ma.ok && mb.ok);
  assert.ok(mb.menu.juntos.a && Object.keys(mb.menu.juntos.a).length);
  for (const [x, m] of [[A, ma.menu], [B, mb.menu]]) {
    // Las pantallas usan preferencias(estado, menu): la versión para los dos sale del menú guardado.
    const ctx = ctxDe(x), p = M.preferencias({ ...ctx.nutricion, menu: m }, ctx.objetivo);
    for (const d of m.dias) for (const c of ['comida', 'cena']) for (const y of d[c].platos) {
      const pl = R.plato(y, p);
      assert.ok(pl, `${y.r} sin versión`);
      assert.ok(!conGluten(pl.i), `${y.r} con gluten para ${x === A ? 'quien es celíaca' : 'su pareja'}`);
    }
  }
  // Los mismos ingredientes para los dos en cada plato común (se cocina una vez); solo cambian las cantidades.
  const ingr = (x, m) => { const ctx = ctxDe(x), p = M.preferencias({ ...ctx.nutricion, menu: m }, ctx.objetivo); return m.dias.flatMap(d => ['comida', 'cena'].flatMap(c => d[c].platos.map(y => R.plato(y, p).i.map(([id]) => id).join(',')))); };
  assert.deepEqual(ingr(A, ma.menu), ingr(B, mb.menu));
  // Un plato de la intersección con gluten en la receta: al montar, también para él sale sin gluten, y el cambio va
  // marcado como de los dos (la receta dice «Versión para los dos», sin el motivo).
  const conG = adaptados[0] || r.comunes.find(id => conGluten(R.receta(id).i));
  assert.ok(conG);
  const plB = R.plato({ r: conG, f: 1 }, M.prefsDeCtx(ctxDe(B, r)));
  assert.ok(!conGluten(plB.i) && plB.cambios.length && plB.cambios.every(x => x.pareja));
  // Se guarda con el menú (C-NUT-JUNTOS-8): el normalizador lo conserva y quita lo que no tiene forma.
  const F = await import(modulo('js/areas/nutricion/forma.js'));
  const guardado = F.normalizarMenu(structuredClone(mb.menu));
  assert.deepEqual(guardado.juntos.a, mb.menu.juntos.a);
  const raro = structuredClone(mb.menu); raro.juntos.a = { 'pasta': '<script>', 'x y': 'pasta', ok: '' };
  assert.deepEqual(F.normalizarMenu(raro).juntos.a, { ok: '' });
  // Su menú propio (sin el común) no cambia por la pareja.
  const propio = M.montarSemana(ctxDe(B));
  const pB = M.prefsDeCtx(ctxDe(B));
  assert.ok(propio.dias.some(d => ['comida', 'cena'].some(c => d[c].platos.some(y => conGluten(R.plato(y, pB).i)))));
});

test('C-NUT-JUNTOS-10 (M4): un cambio de seguridad que no vale al otro, o dos cambios distintos del mismo alimento: ese plato no es común', () => {
  const lacteos = { d: PERFILES.mujer.d, n: { alergias: ['lacteos'] } };
  const soja = { d: PERFILES.hombre.d, n: { alergias: ['soja'] } };
  const pL = prefsDe(lacteos), pS = prefsDe(soja);
  const adL = C.adaptacionesDe(pL), adS = C.adaptacionesDe(pS);
  assert.equal(adL['leche-semi'], 'bebida-soja');
  // Quien tiene alergia a la soja quita de lo suyo los platos con leche (en la versión común llevarían bebida de soja).
  const conLeche = C.idsPublicables(pS).filter(id => R.receta(id).i.some(([x]) => x === 'leche-semi'));
  assert.ok(conLeche.length);
  const suyos = new Set(C.idsPublicables(pS, adL));
  for (const id of conLeche) assert.ok(!suyos.has(id), id);
  // Y lo que queda en común es seguro para los dos en su versión común.
  const r = resolver(lacteos, soja);
  const mez = C.mezclarAd(adL, adS);
  for (const id of r.comunes) {
    const i = C.versionComun(R.receta(id), mez);
    for (const p of [pL, pS]) assert.ok(i.every(([x]) => R.vale(x, seg(p))), `${id}`);
  }
  // Dos cambios distintos del mismo alimento (leche sin lactosa frente a bebida de soja): choque, fuera para los dos.
  const sinLactosaSoja = { d: PERFILES.hombre.d, n: { sinLactosa: true, alergias: ['soja'] } };
  const pX = prefsDe(sinLactosaSoja), adX = C.adaptacionesDe(pX);
  assert.equal(adX['leche-semi'], 'leche-sin-lactosa');
  const m2 = C.mezclarAd(adL, adX);
  assert.ok(m2.choque.has('leche-semi'));
  assert.deepEqual(C.mezclarAd(adX, adL), m2);
  const r2 = resolver(lacteos, sinLactosaSoja);
  assert.ok(r2.comunes.every(id => !R.receta(id).i.some(([x]) => x === 'leche-semi')));
});

test('C-NUT-JUNTOS-10 (M1): solo valen los cambios que el recetario haría; uno inventado invalida todo el documento', () => {
  // «Chocolate en vez de merluza» no está en SUSTITUTOS: un documento manipulado no puede servirlo.
  assert.equal(C.cambioPosible('merluza', 'chocolate-negro'), false);
  assert.equal(C.cambioPosible('nueces', 'almendras'), true);
  assert.equal(C.cambioPosible('apio', ''), true);
  assert.equal(C.cambioPosible('pasta', ''), false, 'quitar la pasta no es un cambio del recetario');
  const malo = C.empaquetarAd({ merluza: 'chocolate-negro' });
  assert.equal(C.desempaquetarAd(malo), null);
  assert.equal(C.normalizarMenuJuntos({ v: 2, semana: SEMANA, ids: C.empaquetar(['lentejas-estofadas']), ad: malo }), null);
  assert.equal(C.normalizarMenuJuntos({ v: 2, semana: SEMANA, ids: '', ad: C.empaquetarAd({ nueces: 'almendras', merluza: 'chocolate-negro' }) }), null, 'uno malo entre buenos también');
  assert.deepEqual(C.normalizarMenuJuntos({ v: 2, semana: SEMANA, ids: '', ad: C.empaquetarAd({ nueces: 'almendras' }) }).ad, { nueces: 'almendras' });
  // Y si llegara a mezclarse, choca: ninguna receta con merluza es común.
  const mz = C.mezclarAd({ merluza: 'chocolate-negro' }, {});
  assert.ok(mz.choque.has('merluza') && !('merluza' in mz.s));
  const conMerluza = RECETAS.find(r => r.i.some(([id]) => id === 'merluza'));
  assert.equal(C.versionComun(conMerluza, mz), null);
});

test('C-NUT-JUNTOS-10 (B5): un alimento que choca deja la receta fuera, y en un plato común van los cambios de los dos y los suyos', () => {
  const conNueces = RECETAS.find(r => r.i.some(([id]) => id === 'nueces'));
  assert.ok(conNueces);
  const mz = C.mezclarAd({ nueces: 'almendras' }, { nueces: 'pipas-calabaza' });
  assert.ok(mz.choque.has('nueces'));
  assert.equal(C.versionComun(conNueces, mz), null);
  assert.ok(C.versionComun(conNueces, C.mezclarAd({ nueces: 'almendras' }, {})).some(([id]) => id === 'almendras'));
  // Sopa de verduras común con la pasta sin gluten de la pareja; quien es alérgica al apio, además, sin apio.
  const sopa = RECETAS.find(r => r.id === 'sopa-verduras');
  assert.ok(sopa && sopa.i.some(([id]) => id === 'apio'));
  const x = { d: PERFILES.mujer.d, n: { alergias: ['apio'] } };
  const p = M.prefsDeCtx({ ...ctxDe(x), comunes: [sopa.id], adJuntos: { s: { pasta: 'pasta-sin-gluten' }, r: [sopa.id] } });
  const v = R.adaptarReceta(sopa, p);
  const ids = v.i.map(([id]) => id);
  assert.ok(ids.includes('pasta-sin-gluten') && !ids.includes('pasta'), 'el cambio de los dos');
  assert.ok(!ids.includes('apio'), 'su propio cambio de seguridad');
  assert.ok(v.cambios.some(c => c.de === 'pasta' && c.pareja) && v.cambios.some(c => c.de === 'apio' && !c.pareja));
});

test('C-NUT-JUNTOS-10 (M4): una variante de gusto («No lo quiero») es de cada uno, y a la pareja solo le llega que la hay', () => {
  const A = { d: PERFILES.mujer.d, n: { evitar: ['curry'] } }, B = PERFILES.hombre;
  const pA = prefsDe(A);
  assert.equal(C.adaptacionesDe(pA).curry, undefined, 'no es un cambio para los dos');
  const gu = C.variantesDe(pA);
  assert.ok(gu.length && gu.every(id => R.receta(id).i.some(([x]) => x === 'curry')));
  const [a] = par(A, B);
  assert.deepEqual(C.normalizarMenuJuntos(a).gu, [...gu].sort());
  assert.doesNotMatch(JSON.stringify(a), /curry|curcuma/);
  // Con un plato común con curry: ella lo ve con cúrcuma, él con curry.
  const r = resolver(A, B);
  const conCurry = r.comunes.find(id => gu.includes(id));
  assert.ok(conCurry);
  {
    const ctxA = ctxDe(A, r), ctxB = ctxDe(B, r);
    const iA = R.plato({ r: conCurry, f: 1 }, M.prefsDeCtx(ctxA)).i.map(([x]) => x), iB = R.plato({ r: conCurry, f: 1 }, M.prefsDeCtx(ctxB)).i.map(([x]) => x);
    assert.ok(iA.includes('curcuma') && !iA.includes('curry'));
    assert.ok(iB.includes('curry'));
  }
});

test('C-NUT-JUNTOS-3 (B7): el tope de un plato con huevo al día y el de procesada en la semana', () => {
  const ids = C.idsPublicables(prefsDe(PERFILES.hombre));
  const r = C.resolverComun(C.publicacion({ semana: SEMANA, ids }), C.publicacion({ semana: SEMANA, ids }), SEMANA, SEMILLA);
  assert.equal(r.estado, 'ok');
  assert.equal(C.motivoNoComun(r.comun.platos, ids), '');
  const pN = M.preferencias({ comidas: 3 }, C.NEUTRO);
  const info = new Map([...M.candidatas(pN).comida, ...M.candidatas(pN).cena].map(x => [x.rec.id, x]));
  // Dos platos con huevo el mismo día: se cambian de sitio las cenas de dos días (mismas frecuencias, sin repetir).
  const huevo = d => [...d.comida, ...d.cena].filter(id => info.get(id).huevo).length;
  let probado = false;
  for (let i = 0; i < 7 && !probado; i++) for (let j = 0; j < 7 && !probado; j++) {
    if (i === j) continue;
    const pl = structuredClone(r.comun.platos);
    [pl[i].cena, pl[j].cena] = [pl[j].cena, pl[i].cena];
    if (huevo(pl[i]) > 1 || huevo(pl[j]) > 1) {
      const m = C.motivoNoComun(pl, ids);
      if (m === 'huevo-dia') probado = true;
    }
  }
  // Si esta semana no tiene dos con huevo que juntar, se busca otra.
  for (let s = 1; s < 300 && !probado; s++) {
    const base = C.eleccionReglas(ids, SEMANA, s);
    if (!base) continue;
    for (let i = 0; i < 7 && !probado; i++) for (let j = 0; j < 7 && !probado; j++) {
      if (i === j) continue;
      const pl = structuredClone(base);
      [pl[i].cena, pl[j].cena] = [pl[j].cena, pl[i].cena];
      if ((huevo(pl[i]) > 1 || huevo(pl[j]) > 1) && C.motivoNoComun(pl, ids) === 'huevo-dia') probado = true;
    }
  }
  assert.ok(probado, 'un día con dos platos con huevo se rechaza por eso');
  // Procesada: cambiar un plato único sin procesada por otro único con procesada de los mismos grupos, sin repetir.
  let proc = false;
  for (let s = 1; s < 300 && !proc; s++) {
    const base = C.eleccionReglas(ids, SEMANA, s);
    if (!base) continue;
    const usados = new Set(base.flatMap(d => [...d.comida, ...d.cena]));
    const procesadas = [...info.values()].filter(x => x.procesada && x.rec.pl === 'unico' && ids.includes(x.rec.id) && !usados.has(x.rec.id));
    for (let d = 0; d < 7 && !proc; d++) for (const c of ['comida', 'cena']) {
      if (proc || base[d][c].length !== 1 || info.get(base[d][c][0]).procesada) continue;
      const x0 = info.get(base[d][c][0]);
      for (const y of procesadas) {
        if (!y.rec.c.includes(c) || y.grupos.join() !== x0.grupos.join() || !!y.huevo !== !!x0.huevo) continue;
        const pl = structuredClone(base); pl[d][c] = [y.rec.id];
        const n = pl.flatMap(dd => [...dd.comida, ...dd.cena]).filter(id => info.get(id).procesada).length;
        if (n > 1 && C.motivoNoComun(pl, ids) === 'procesada') { proc = true; break; }
      }
    }
  }
  assert.ok(proc, 'dos platos con procesada en la semana se rechazan por eso');
});

test('C-NUT-JUNTOS-3: tiempo: resolver y montar el menú de cada uno, rápido', () => {
  const t0 = performance.now();
  const r = resolver(PERFILES.sinHuevo, PERFILES.tca, {}, { vuelta: 3 }, SEMILLA + 99);
  menuDe(PERFILES.sinHuevo, r);
  const ms = performance.now() - t0;
  assert.ok(ms < 1500, `${Math.round(ms)} ms`);
});
