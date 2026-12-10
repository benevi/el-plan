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
function ctxDe(x, comunes = null) {
  const objetivo = E.objetivosDiarios({ falta: [], ...x.d });
  return { objetivo, nutricion: { comidas: 4, dieta: 'omnivora', alergias: [], evitar: [], gustos: {}, ...x.n }, semana: SEMANA, semilla: 0, anteriores: [], ...(comunes ? { comunes } : {}) };
}
const prefsDe = x => M.prefsDeCtx(ctxDe(x));
const pub = (x, extra = {}) => C.publicacion({ semana: SEMANA, ids: C.idsPublicables(prefsDe(x)), ...extra });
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

test('C-NUT-JUNTOS-2: códigos cortos sin choques, ida y vuelta, y lo publicado cabe en el documento cifrado', () => {
  const cods = RECETAS.map(r => C.codigoReceta(r.id));
  assert.equal(new Set(cods).size, cods.length, 'dos recetas con el mismo código');
  const ids = C.idsPublicables(prefsDe(PERFILES.hombre));
  assert.deepEqual(C.desempaquetar(C.empaquetar(ids)), [...ids].sort());
  // Lo más grande posible: todas las recetas, 12 rechazos y una elección de la IA. El documento lleva además la
  // disponibilidad (unos 400 caracteres) y se cifra en base64url (× 4/3, más 28 bytes de iv y etiqueta).
  const platos = C.eleccionReglas(ids, SEMANA, 1);
  const grande = C.publicacion({ semana: SEMANA, ids: RECETAS.map(r => r.id), vuelta: 999, no: Array(12).fill('zzzzzzz'), ia: { base: 'abcdefg', platos } });
  const cifrado = Math.ceil((JSON.stringify(grande).length + 450 + 28) * 4 / 3);
  assert.ok(cifrado < LIMITE_DOC, `${cifrado} caracteres`);
});

test('C-NUT-JUNTOS-2: solo candidatas, semana, vuelta, rechazos y la elección de la IA; nada de salud ni cifras', () => {
  for (const x of [PERFILES.renal, PERFILES.tca]) {
    const p = pub(x, { vuelta: 1, no: ['abc'] });
    assert.deepEqual(Object.keys(p).sort(), ['ids', 'no', 'semana', 'v', 'vuelta']);
    assert.match(p.ids, /^[0-9a-z]+$/);
    assert.doesNotMatch(JSON.stringify(p), /renal|tca|kcal|prote|peso|embaraz|tension|alerg/i);
  }
  // Lo que llega de la pareja es un dato no fiable: forma estricta.
  assert.equal(C.normalizarMenuJuntos({ v: 2, semana: SEMANA, ids: '' }), null);
  assert.equal(C.normalizarMenuJuntos({ v: 1, semana: 'ayer', ids: '' }), null);
  const n = C.normalizarMenuJuntos({ v: 1, semana: SEMANA, ids: C.empaquetar(['lentejas-estofadas']) + 'zzzzz', vuelta: -3, no: ['<x>', 'ok1'], ia: { base: 'b', p: ['basura'] }, salud: { renal: true } });
  assert.deepEqual(n, { v: 1, semana: SEMANA, ids: RECETAS.some(r => r.id === 'lentejas-estofadas') ? ['lentejas-estofadas'] : [], vuelta: 0, no: ['ok1'] });
});

test('C-NUT-JUNTOS-3: la resolución es simétrica y determinista (f(a, b) = f(b, a), y lo mismo cada vez)', () => {
  const nombres = Object.keys(PERFILES);
  for (const i of nombres) for (const j of nombres) {
    if (i > j) continue;
    const a = pub(PERFILES[i]), b = pub(PERFILES[j]);
    const r1 = C.resolverComun(a, b, SEMANA, SEMILLA), r2 = C.resolverComun(b, a, SEMANA, SEMILLA);
    assert.deepEqual(r1, r2, `${i} y ${j}`);
    assert.deepEqual(C.resolverComun(a, b, SEMANA, SEMILLA), r1);
  }
  // Otra semilla de pareja u otra vuelta: otros platos.
  const a = pub(PERFILES.hombre), b = pub(PERFILES.mujer);
  const x = C.resolverComun(a, b, SEMANA, SEMILLA), y = C.resolverComun(a, b, SEMANA, SEMILLA + 1), z = C.resolverComun(pub(PERFILES.hombre, { vuelta: 1 }), b, SEMANA, SEMILLA);
  assert.notDeepEqual(x.comun.platos, y.comun.platos);
  assert.notDeepEqual(x.comun.platos, z.comun.platos);
  assert.notEqual(x.comun.huella, z.comun.huella);
});

test('C-NUT-JUNTOS-3: alergias cruzadas: los platos comunes valen a los dos y cumplen las frecuencias de AESAN', () => {
  const A = PERFILES.sinPescado, B = PERFILES.sinHuevo;
  const r = C.resolverComun(pub(A), pub(B), SEMANA, SEMILLA);
  assert.equal(r.estado, 'ok');
  const ids = r.comun.platos.flatMap(d => [...d.comida, ...d.cena]);
  assert.equal(new Set(ids).size, 14 + r.comun.platos.filter(d => d.comida.length > 1).length + r.comun.platos.filter(d => d.cena.length > 1).length, 'sin repetir');
  for (const x of [A, B]) {
    const p = prefsDe(x);
    for (const id of ids) assert.ok(R.adaptarReceta(R.receta(id), p), `${id} no vale para una de las dos personas`);
  }
  assert.ok(C.cumpleComun(r.comun.platos, r.comunes));
  // Sin pescado en la intersección no se exige pescado; las legumbres, siempre (al menos 4).
  const pN = M.preferencias({ comidas: 3 }, C.NEUTRO);
  const esq = { dias: r.comun.platos.map(d => ({ comida: { platos: d.comida.map(id => ({ r: id, f: 1 })), extras: [] }, cena: { platos: d.cena.map(id => ({ r: id, f: 1 })), extras: [] } })) };
  const f = M.resumenSemana(esq, pN).frecuencias;
  assert.ok(f.legumbre >= 4 && f.pescado === 0 && f.huevo === 0 && f.procesada <= 1 && f.carneRoja <= 1 && f.carne <= 3, JSON.stringify(f));
});

test('C-NUT-JUNTOS-5: los mismos platos en comida y cena, cada uno con sus raciones y su desayuno', () => {
  const A = PERFILES.hombre, B = PERFILES.mujer;
  const r = C.resolverComun(pub(A), pub(B), SEMANA, SEMILLA);
  const ma = C.menuDeComun(ctxDe(A, r.comunes), r.comun), mb = C.menuDeComun(ctxDe(B, r.comunes), r.comun);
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
  const r = C.resolverComun(pub(A), pub(B), SEMANA, SEMILLA);
  assert.equal(r.estado, 'ok');
  const ma = C.menuDeComun(ctxDe(A, r.comunes), r.comun), mb = C.menuDeComun(ctxDe(B, r.comunes), r.comun, null, { sinCifras: true });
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

test('C-NUT-JUNTOS-3: un rechazo de cualquiera de los dos descarta esos platos para los dos', () => {
  const A = PERFILES.hombre, B = PERFILES.mujer;
  const r = C.resolverComun(pub(A), pub(B), SEMANA, SEMILLA);
  const con = C.resolverComun(pub(A, { no: [r.comun.huella] }), pub(B), SEMANA, SEMILLA);
  assert.equal(con.estado, 'rechazado');
  assert.deepEqual(C.resolverComun(pub(B), pub(A, { no: [r.comun.huella] }), SEMANA, SEMILLA), con);
});

test('C-NUT-JUNTOS-4: la elección de la IA de un móvil (para la misma base) manda; con dos, la de huella menor', () => {
  const A = PERFILES.hombre, B = PERFILES.mujer;
  const r = C.resolverComun(pub(A), pub(B), SEMANA, SEMILLA);
  // Dos «elecciones de la IA»: las de reglas con otras semillas (cumplen las reglas comunes).
  const ia1 = C.eleccionReglas(r.comunes, SEMANA, 7), ia2 = C.eleccionReglas(r.comunes, SEMANA, 8);
  const a = pub(A, { ia: { base: r.base, platos: ia1 } }), b = pub(B, { ia: { base: r.base, platos: ia2 } });
  const x = C.resolverComun(a, pub(B), SEMANA, SEMILLA);
  assert.equal(x.comun.fuente, 'ia');
  assert.deepEqual(x.comun.platos, ia1);
  const y = C.resolverComun(a, b, SEMANA, SEMILLA), z = C.resolverComun(b, a, SEMANA, SEMILLA);
  assert.deepEqual(y, z);
  const menor = [ia1, ia2].map(pl => ({ pl, h: C.huellaPlatos(r.base, pl) })).sort((u, v) => (u.h < v.h ? -1 : 1))[0];
  assert.deepEqual(y.comun.platos, menor.pl);
  // Para otra base (otra vuelta, otras candidatas) no vale: las reglas.
  const vieja = pub(A, { ia: { base: 'otra', platos: ia1 } });
  assert.equal(C.resolverComun(vieja, pub(B), SEMANA, SEMILLA).comun.fuente, 'reglas');
  // Con un plato que la otra persona no puede comer, tampoco (no está en la intersección).
  const C2 = PERFILES.sinPescado;
  const rr = C.resolverComun(pub(A), pub(C2), SEMANA, SEMILLA);
  const deA = C.resolverComun(pub(A), pub(A), SEMANA, SEMILLA).comun.platos; // con pescado
  assert.equal(C.resolverComun(pub(A, { ia: { base: rr.base, platos: deA } }), pub(C2), SEMANA, SEMILLA).comun.fuente, 'reglas');
  // Y el móvil que propone pasa lo de su IA por su validador con la comida y la cena fijas, con su propia propuesta
  // para el desayuno y la merienda (la del otro móvil, sin ella).
  const ctx = ctxDe(A, r.comunes);
  const suIA = M.montarSemana({ ...ctx, semilla: 9 });
  const propuesta = { resumen: 'Semana de cuchara.', dias: suIA.dias.map((d, i) => ({ dia: i + 1, nota: 'Hoy, cuchara.', comidas: Object.entries(d).map(([c, cm]) => ({ comida: c, platos: cm.platos.map(q => q.r) })) })) };
  const m = C.menuDeComun(ctx, x.comun, propuesta);
  assert.ok(m.ok);
  assert.equal(m.menu.fuente, 'ia');
  assert.equal(m.menu.juntos.ia, true);
  assert.deepEqual(principales(m.menu), ia1.map(d => [d.comida, d.cena]));
});

test('C-NUT-JUNTOS-7: respaldo: sin la pareja, con pocos platos en común o una semana anterior', () => {
  assert.equal(C.resolverComun(pub(PERFILES.hombre), null, SEMANA, SEMILLA).estado, 'esperando');
  assert.equal(C.resolverComun(null, pub(PERFILES.hombre), SEMANA, SEMILLA).estado, 'esperando');
  // Vegana sin gluten con alguien sin gluten ni lácteos: no hay platos para 14 comidas y cenas sin repetir.
  const sinGlutenNiLeche = { d: PERFILES.mujer.d, n: { alergias: ['gluten', 'leche'] } };
  assert.equal(C.resolverComun(pub(PERFILES.veganaSinGluten), pub(sinGlutenNiLeche), SEMANA, SEMILLA).estado, 'pocos');
  const casiNada = C.publicacion({ semana: SEMANA, ids: C.idsPublicables(prefsDe(PERFILES.hombre)).slice(0, 10) });
  assert.equal(C.resolverComun(casiNada, pub(PERFILES.mujer), SEMANA, SEMILLA).estado, 'pocos');
  // La pareja aún no ha abierto la app esta semana: sus candidatas de la anterior valen (supuestas), sin su vuelta.
  const pasada = C.publicacion({ semana: '2026-W49', ids: C.idsPublicables(prefsDe(PERFILES.mujer)), vuelta: 5 });
  const r = C.resolverComun(pub(PERFILES.hombre), pasada, SEMANA, SEMILLA);
  assert.equal(r.estado, 'ok');
  assert.equal(r.supuesta, true);
  assert.equal(r.vuelta, 0);
});

test('C-NUT-JUNTOS-3: vegetariana con quien come de todo: los platos comunes salen con el reparto vegetariano', () => {
  const r = C.resolverComun(pub(PERFILES.vegetariana), pub(PERFILES.hombre), SEMANA, SEMILLA);
  assert.equal(r.estado, 'ok');
  const ma = C.menuDeComun(ctxDe(PERFILES.hombre, r.comunes), r.comun), mb = C.menuDeComun(ctxDe(PERFILES.vegetariana, r.comunes), r.comun);
  assert.ok(ma.ok && mb.ok);
  deSuCandidatas(mb.menu, PERFILES.vegetariana);
});

test('C-NUT-JUNTOS-3: tiempo: resolver y montar el menú de cada uno, rápido', () => {
  const t0 = performance.now();
  const r = C.resolverComun(pub(PERFILES.sinHuevo), pub(PERFILES.tca, { vuelta: 3 }), SEMANA, SEMILLA + 99);
  C.menuDeComun(ctxDe(PERFILES.sinHuevo, r.comunes), r.comun);
  const ms = performance.now() - t0;
  assert.ok(ms < 1500, `${Math.round(ms)} ms`);
});
