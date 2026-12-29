// Comida (nutrición, parte 2 de 3; docs/nutricion.md) en un Chromium de verdad:
// - completa, con las cabeceras de vercel.json (CSP estricta): puesta en marcha (pide el peso), menú del día, otro día
//   de la semana, ficha de receta, cambiar plato, lista de la compra (lo tachado sobrevive a recargar), ajustes (con
//   la búsqueda de alimentos que no quieres) y el menú con nombres adaptados a la alergia a la leche, sin violaciones
//   de CSP y con contraste AA medido en cada pantalla (medir-contraste.mjs, el del sistema);
// - la barra con cinco pestañas a 320 px: cada pestaña y cada día de la semana de Comida, al menos 44 × 44 px, sin
//   cortar los nombres ni desbordar la página;
// - libre, publicada como en GitHub Pages bajo /el-plan/ (CSP en el <meta>): el mismo recorrido, sin IA, sin ninguna
//   petición a /api ni fuera de su carpeta y sin violaciones de CSP.
// Con CAPTURAS_COMIDA=<carpeta> guarda capturas a 390 × 844 (y la barra a 320 px) en esa carpeta.
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { medirEnPagina } from './medir-contraste.mjs';
import { crearServidor, RAIZ } from './servidor.mjs';
import { publicar } from '../../scripts/netlify-publicar.mjs';

const HOY = new Date('2026-12-09T13:30:00+01:00'); // miércoles a mediodía
const LOCALES = ['127.0.0.1', 'localhost'];
const CAPTURAS = process.env.CAPTURAS_COMIDA ? path.resolve(RAIZ, process.env.CAPTURAS_COMIDA) : '';
const PROHIBIDO = /\bIA\b|inteligencia artificial|\bnube\b|c[oó]digo de acceso|V[ií]ctor|Virginia|app anterior/i;

test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });

async function preparar(page, context) {
  await context.route(u => !LOCALES.includes(u.hostname), r => r.fulfill({ status: 204, body: '' }));
  await page.addInitScript(() => {
    window.__csp = [];
    document.addEventListener('securitypolicyviolation', e => window.__csp.push(`${e.violatedDirective} ${e.blockedURI || ''} ${e.sourceFile || ''}:${e.lineNumber || ''}`));
  });
  await page.clock.setFixedTime(HOY);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const errores = [];
  page.on('pageerror', e => errores.push('pageerror: ' + e.message));
  page.on('console', m => { if ((m.type() === 'error' && !/503|404|Failed to load resource/.test(m.text())) || /Content Security Policy|Refused to/.test(m.text())) errores.push('console: ' + m.text()); });
  return errores;
}
// Perfil con todo menos el peso (la puesta en marcha lo pide).
async function sembrar(page, base) {
  await page.evaluate(async b => {
    const e = await import(b + 'js/nucleo/estado.js');
    e.cambiar(S => {
      S.perfil.objetivos = ['musculo', 'salud'];
      S.perfil.datos = { sexo: 'h', altura: 180, nacimiento: '1985' };
      S.perfil.disponibilidad.dias = 4;
    }, 'perfil');
  }, base);
}
async function capturar(page, nombre) {
  if (!CAPTURAS) return;
  fs.mkdirSync(CAPTURAS, { recursive: true });
  await page.evaluate(() => { const a = document.getElementById('aviso'); if (a) a.hidden = true; });
  await page.waitForTimeout(80);
  await page.screenshot({ path: path.join(CAPTURAS, nombre + '.png') });
}
async function contrasteAA(page, donde) {
  await page.waitForTimeout(60);
  const r = await page.evaluate(medirEnPagina, 'body');
  const malos = Object.values(r.muestras).flatMap(x => x.detalle).filter(p => !p.ok).map(p => `${donde}: ${p.tipo} «${p.que}» ${p.fg} sobre ${p.bg}: ${p.r} < ${p.min}`);
  expect(malos).toEqual([]);
  expect(r.resumen.pares).toBeGreaterThan(10);
}
async function sinIA(page, donde) {
  const t = await page.evaluate(() => [document.body.innerText, ...[...document.querySelectorAll('[aria-label],[placeholder],[title]')].map(e => [e.getAttribute('aria-label'), e.getAttribute('placeholder'), e.getAttribute('title')].join(' '))].join('\n'));
  const m = t.match(PROHIBIDO);
  expect(m && `«${m[0]}» en ${donde}: ${t.slice(Math.max(0, m.index - 60), m.index + 60)}`).toBeNull();
}

// El recorrido de Comida (igual en los dos modos). `B` es la base del sitio ('/' o '/el-plan/').
async function recorrido(page, B, { libre = false, mirar = async () => {} } = {}) {
  await page.goto(B + '#comida');
  await expect(page.locator('.comida-intro')).toBeVisible();
  await expect(page.locator('.comida-intro .comida-nota')).toContainText('no sustituyen el consejo de un dietista-nutricionista');
  await expect(page.locator('#n-peso')).toBeVisible();
  await expect(page.locator('#n-altura')).toHaveCount(0);
  await mirar('1-puesta-en-marcha');
  await page.fill('#n-peso', '78');
  await page.locator('#n-peso').press('Tab');
  await page.click('[data-act="comida.alergia"][data-v="crustaceos"]');
  await page.click('[data-act="comida.empezar"]');
  await expect(page.locator('.comida-dias')).toBeVisible();
  await expect(page.locator('[data-act="comida.dia"][aria-pressed="true"]')).toHaveAttribute('aria-label', 'Miércoles 9, hoy');
  await expect(page.locator('.comida-comida')).toHaveCount(4);
  if (!libre) await expect(page.locator('.comida-resumen')).toContainText('kcal');
  await page.evaluate(() => window.scrollTo(0, 0));
  await mirar('2-menu-del-dia');
  await page.locator('.comida-comida').nth(1).scrollIntoViewIfNeeded();
  await mirar('2b-menu-del-dia-comidas');
  await page.evaluate(() => window.scrollTo(0, 0));
  // Otro día de la semana
  await page.click('[data-act="comida.dia"][data-v="4"]');
  await expect(page.locator('.comida-dia-t')).toContainText('Viernes 11');
  await mirar('3-semana');
  // Ficha de receta y cambiar plato
  await page.locator('[data-act="comida.receta"][data-s="4.comida.0"]').click();
  await expect(page.locator('.hoja .ingredientes li').first()).toBeVisible();
  await expect(page.locator('.hoja .ficha-alergenos')).toContainText('Alérgenos');
  await mirar('4-ficha-receta');
  await page.locator('.hoja').evaluate(x => { x.scrollTop = x.scrollHeight; });
  await mirar('4b-ficha-receta-final');
  const antes = await page.locator('.hoja h2').textContent();
  await page.click('.hoja [data-act="comida.alternativas"]');
  await expect(page.locator('.hoja [data-act="comida.cambiar"]').first()).toBeVisible();
  await mirar('5-cambiar-plato');
  const nuevo = (await page.locator('.hoja [data-act="comida.cambiar"] b').first().textContent()).trim();
  await page.locator('.hoja [data-act="comida.cambiar"]').first().click();
  await expect(page.locator('.hoja')).toHaveCount(0);
  await expect(page.locator('[data-act="comida.receta"][data-s="4.comida.0"]')).toContainText(nuevo);
  expect(nuevo).not.toBe(antes);
  // Lista de la compra: tachar y que dure al recargar
  await page.click('.comida-acciones a[href="#comida/compra"]');
  await expect(page.locator('.compra-sec').first()).toBeVisible();
  const cajas = page.locator('[data-cambio="comida.tachar"]');
  await cajas.nth(0).check();
  await cajas.nth(2).check();
  await expect(page.locator('#compra-cuenta')).toContainText(/^2 de \d+ tachados$/);
  await expect(page.locator('[data-act="comida.desmarcar"]')).toBeVisible();
  // «Otras cosas» (C-NUT-COMPRA-4): se apunta con Enter, el foco se queda en el campo y cuenta.
  await page.fill('#compra-otra', 'Papel de cocina');
  await page.press('#compra-otra', 'Enter');
  await expect(page.locator('.compra-otra .compra-nombre')).toHaveText(['Papel de cocina']);
  await expect(page.locator('#compra-otra')).toBeFocused();
  await expect(page.locator('#compra-otra')).toHaveValue('');
  // El mismo <input> (sin repintar: en iOS cambiarlo con el teclado abierto lo cierra y lo abre).
  expect(await page.evaluate(() => { const c = document.getElementById('compra-otra'); return c.dataset.marca = 'm', document.activeElement === c; })).toBe(true);
  for (const t of ['Detergente', 'Pilas']) { await page.fill('#compra-otra', t); await page.press('#compra-otra', 'Enter'); }
  expect(await page.evaluate(() => document.getElementById('compra-otra').dataset.marca)).toBe('m');
  await page.waitForTimeout(450);
  // Doble toque en ×: quita una sola cosa, y el foco va a la × de la fila siguiente (no al campo: no abre el teclado).
  await page.locator('.compra-quitar').nth(0).scrollIntoViewIfNeeded();
  await page.locator('.compra-quitar').nth(0).dblclick();
  await expect(page.locator('.compra-otra .compra-nombre')).toHaveText(['Detergente', 'Pilas']);
  expect(await page.evaluate(() => document.activeElement.getAttribute('aria-label'))).toBe('Quitar «Detergente» de la lista');
  await page.waitForTimeout(450);
  // «Deshacer» en el aviso: «Papel de cocina» vuelve a su sitio y el foco va a su ×.
  await expect(page.locator('#aviso')).toContainText('Quitado: Papel de cocina');
  await page.locator('#aviso [data-aviso-accion]').click();
  await expect(page.locator('.compra-otra .compra-nombre')).toHaveText(['Papel de cocina', 'Detergente', 'Pilas']);
  expect(await page.evaluate(() => document.activeElement.getAttribute('aria-label'))).toBe('Quitar «Papel de cocina» de la lista');
  await expect(page.locator('#aviso')).toBeHidden();
  await page.waitForTimeout(450);
  await page.locator('.compra-quitar').nth(0).click();
  await page.waitForTimeout(450);
  for (let i = 0; i < 2; i++) { await page.locator('.compra-quitar').nth(0).click(); await page.waitForTimeout(450); }
  await expect(page.locator('.compra-otra')).toHaveCount(0);
  await expect(page.locator('#c-otras')).toBeFocused();
  // Doble toque en «Añadir»: el segundo toque cae en la fila nueva y no la tacha ni la quita.
  await page.fill('#compra-otra', 'Papel de cocina');
  await page.locator('[data-act="comida.apuntar"]').dblclick();
  await expect(page.locator('.compra-otra .compra-nombre')).toHaveText(['Papel de cocina']);
  await expect(page.locator('[data-cambio="comida.tacharOtra"]:checked')).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await mirar('6-lista-compra');
  await page.reload();
  await expect(page.locator('.compra-sec').first()).toBeVisible();
  await expect(page.locator('[data-cambio="comida.tachar"]:checked')).toHaveCount(2);
  await expect(page.locator('.compra-otra .compra-nombre')).toHaveText(['Papel de cocina']);
  // Ajustes
  await page.goto(B + '#comida/ajustes');
  await expect(page.locator('h1')).toHaveText('Ajustes de comida');
  await expect(page.locator('[data-act="comida.alergia"][data-v="crustaceos"]')).toHaveAttribute('aria-pressed', 'true');
  await mirar('7-ajustes');
  // Alimentos que no quieres: buscar (sin tildes) y ver los resultados.
  await page.fill('#n-evitar', 'champi');
  await expect(page.locator('#n-evitar-res [data-act="comida.evitar"][data-id="champinon"]')).toBeVisible();
  await page.locator('#n-evitar').scrollIntoViewIfNeeded();
  await mirar('7b-ajustes-evitar');
  // Alergia a la leche: los nombres dicen lo que se cambió («Café con bebida de soja», «Con … en vez de …»).
  await page.click('[data-act="comida.alergia"][data-v="lacteos"]');
  await page.goto(B + '#comida');
  await expect(page.locator('.comida-dias')).toBeVisible();
  // Hoy puede no llevar ningún plato con lácteos (es cocina de casa, C-NUT-REC-4): se busca un día que sí.
  for (const dia of await page.locator('.comida-dias button').all()) {
    if (await page.locator('.comida-adaptada').count()) break;
    await dia.click();
  }
  await expect(page.locator('.comida-adaptada').first()).toBeVisible();
  await expect(page.locator('#vista')).not.toContainText(/café con leche/i);
  await page.locator('.comida-adaptada').first().scrollIntoViewIfNeeded();
  await mirar('2c-menu-adaptado');
  // Hoy: la línea discreta
  await page.goto(B + '#hoy');
  await expect(page.locator('.linea-comida')).toContainText('Hoy, comida del mediodía');
  await mirar('8-hoy-con-comida');
}

test.describe('Comida en la versión completa (cabeceras de vercel.json)', () => {
  test('recorrido sin violaciones de CSP y con contraste AA en cada pantalla', async ({ page, context }) => {
    test.setTimeout(120_000);
    const errores = await preparar(page, context);
    await context.route('**/api/**', r => r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"sin IA en la prueba"}' }));
    const r = await page.goto('/');
    expect(r.headers()['content-security-policy']).toContain("style-src 'self'");
    await page.click('[data-act="bienvenida.elegir"][data-v="virginia"]');
    await expect(page.locator('#nav a')).toHaveCount(5);
    await sembrar(page, '/');
    await recorrido(page, '/', { mirar: async n => { await contrasteAA(page, n); await capturar(page, n); } });
    expect(await page.evaluate(() => window.__csp)).toEqual([]);
    expect(errores).toEqual([]);
  });

  test('«Deshacer» en el aviso: los toques en las filas de debajo pasan, y ni el doble toque en una × ni en «Deshacer» se cuelan', async ({ page, context }) => {
    test.setTimeout(60_000);
    const errores = await preparar(page, context);
    await context.route('**/api/**', r => r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
    await page.goto('/');
    await page.click('[data-act="bienvenida.elegir"][data-v="virginia"]');
    await sembrar(page, '/');
    await page.goto('/#comida');
    await page.fill('#n-peso', '78'); await page.locator('#n-peso').press('Tab');
    await page.click('[data-act="comida.empezar"]');
    await expect(page.locator('.comida-dias')).toBeVisible();
    await page.click('.comida-acciones a[href="#comida/compra"]');
    for (const t of ['Uno', 'Dos', 'Tres', 'Cuatro', 'Cinco']) { await page.fill('#compra-otra', t); await page.press('#compra-otra', 'Enter'); }
    await page.locator('#compra-otra').blur();
    await page.waitForTimeout(450);
    const nombres = page.locator('.compra-otra .compra-nombre');
    const centro = async loc => { const b = await loc.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
    // La primera × justo encima de las pestañas, donde sale el aviso
    await page.evaluate(() => { const b = document.querySelector('.compra-quitar'), nav = document.getElementById('nav'); window.scrollBy(0, b.getBoundingClientRect().top - (nav.getBoundingClientRect().top - 60)); });
    let [x, y] = await centro(page.locator('.compra-quitar').nth(0));
    await page.touchscreen.tap(x, y);
    await expect(nombres).toHaveText(['Dos', 'Tres', 'Cuatro', 'Cinco']);
    await expect(page.locator('#aviso [data-aviso-accion]')).toBeVisible();
    // Un toque en una fila que queda debajo del aviso (fuera del botón) llega a la fila: la tacha
    await page.evaluate(() => { const r = document.getElementById('aviso').getBoundingClientRect(), n = document.querySelector('.compra-otra .compra-nombre').getBoundingClientRect(); window.scrollBy(0, (n.top + n.height / 2) - (r.top + r.height / 2)); });
    [x, y] = await centro(page.locator('.compra-otra .compra-nombre').nth(0));
    const av = await page.locator('#aviso').boundingBox(), bt = await page.locator('#aviso [data-aviso-accion]').boundingBox();
    expect(x > av.x && x < av.x + av.width && y > av.y && y < av.y + av.height, 'la fila está debajo del aviso').toBe(true);
    expect(x > bt.x && x < bt.x + bt.width && y > bt.y && y < bt.y + bt.height, 'y no debajo del botón').toBe(false);
    await page.waitForTimeout(450);
    await page.touchscreen.tap(x, y);
    await expect(page.locator('[data-cambio="comida.tacharOtra"]').nth(0)).toBeChecked();
    await expect(page.locator('#aviso [data-aviso-accion]')).toBeVisible();
    await page.touchscreen.tap(x, y); // y se destacha
    await expect(page.locator('[data-cambio="comida.tacharOtra"]').nth(0)).not.toBeChecked();
    // Doble toque en una × justo donde sale «Deshacer»: el segundo toque, recién pintado el aviso, no deshace
    await page.waitForTimeout(450);
    const antes = await nombres.allTextContents();
    const [bx, by] = await centro(page.locator('#aviso [data-aviso-accion]'));
    const fila = await page.evaluate(([x, y]) => { const a = document.getElementById('aviso'); a.hidden = true; const e = document.elementFromPoint(x, y); a.hidden = false; return e && e.closest('.compra-otra') ? e.closest('.compra-otra').querySelector('.compra-quitar').dataset.id : null; }, [bx, by]);
    expect(fila, 'hay una × de «Otras cosas» donde sale «Deshacer»').toBeTruthy();
    await expect(page.locator('#aviso')).toBeHidden({ timeout: 10_000 }); // sin aviso: la × se ve y se toca
    {
      const [qx, qy] = await centro(page.locator(`.compra-quitar[data-id="${fila}"]`));
      await page.touchscreen.tap(qx, qy); await page.waitForTimeout(120); await page.touchscreen.tap(bx, by);
      await page.waitForTimeout(200);
      expect(await nombres.count()).toBe(antes.length - 1);
      await expect(page.locator('#aviso [data-aviso-accion]')).toBeVisible();
    }
    // Doble toque en «Deshacer» con una casilla del menú debajo: deshace una vez y la casilla no se marca
    await page.waitForTimeout(800);
    const n0 = await nombres.count();
    await page.evaluate(() => window.scrollTo(0, 0));
    const cuenta0 = await page.locator('#compra-cuenta').textContent();
    const [dx, dy] = await centro(page.locator('#aviso [data-aviso-accion]'));
    await page.touchscreen.tap(dx, dy); await page.waitForTimeout(120); await page.touchscreen.tap(dx, dy);
    await page.waitForTimeout(300);
    expect(await nombres.count()).toBe(n0 + 1);
    expect(await page.locator('#compra-cuenta').textContent()).toBe(cuenta0.replace(/de (\d+)/, (_, t) => `de ${+t + 1}`));
    await expect(page.locator('[data-cambio="comida.tachar"]:checked')).toHaveCount(0);
    expect(errores).toEqual([]);
  });

  test('a 320 px: cinco pestañas y siete días de al menos 44 × 44 px, sin cortar nombres ni desbordar', async ({ page, context }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    const errores = await preparar(page, context);
    await context.route('**/api/**', r => r.fulfill({ status: 503, contentType: 'application/json', body: '{}' }));
    await page.goto('/');
    await page.click('[data-act="bienvenida.elegir"][data-v="victor"]');
    await sembrar(page, '/');
    await page.evaluate(async () => {
      const e = await import('/js/nucleo/estado.js');
      e.cambiar(S => { S.medidas.push({ fecha: e.hoyISO(), peso: 80 }); }, 'medidas');
    });
    await page.goto('/#comida');
    await page.click('[data-act="comida.empezar"]');
    await expect(page.locator('.comida-dias')).toBeVisible();
    const medidas = await page.evaluate(() => ({
      pestañas: [...document.querySelectorAll('#nav a')].map(a => { const r = a.getBoundingClientRect(), s = a.querySelector('span'); return { t: s.textContent, w: r.width, h: r.height, cortada: s.scrollWidth > s.clientWidth + 0.5 }; }),
      dias: [...document.querySelectorAll('.comida-dia')].map(b => { const r = b.getBoundingClientRect(); return { w: r.width, h: r.height }; }),
      ancho: document.documentElement.scrollWidth,
    }));
    expect(medidas.pestañas.map(p => p.t)).toEqual(['Hoy', 'Progreso', 'Ejercicios', 'Comida', 'Perfil']);
    for (const p of medidas.pestañas) {
      expect(p.w, p.t).toBeGreaterThanOrEqual(44);
      expect(p.h, p.t).toBeGreaterThanOrEqual(44);
      expect(p.cortada, p.t).toBe(false);
    }
    for (const d of medidas.dias) { expect(d.w).toBeGreaterThanOrEqual(44); expect(d.h).toBeGreaterThanOrEqual(44); }
    expect(medidas.ancho).toBeLessThanOrEqual(320);
    await contrasteAA(page, 'menú a 320 px');
    await capturar(page, '9-barra-320');
    expect(await page.evaluate(() => window.__csp)).toEqual([]);
    expect(errores).toEqual([]);
  });
});

test.describe('Comida en la versión libre, como en GitHub Pages (/el-plan/)', () => {
  const PUERTO = (+process.env.PUERTO_COMIDA || 8795) + (+process.env.TEST_PARALLEL_INDEX || 0);
  const B = '/el-plan/';
  test.use({ baseURL: `http://127.0.0.1:${PUERTO}` });
  let srv, tmp;
  test.beforeAll(async () => {
    tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pipos-comida-e2e-'));
    publicar(path.join(tmp, 'sitio'), RAIZ, { modo: 'libre' });
    srv = crearServidor({ raiz: path.join(tmp, 'sitio'), plataforma: 'pages', prefijo: '/el-plan' });
    srv.control.api = (q, s) => { s.writeHead(404, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' }); s.end('Not Found'); };
    await srv.escuchar(PUERTO);
  });
  test.afterAll(async () => {
    if (srv) await srv.cerrar();
    if (tmp) fs.rmSync(tmp, { recursive: true, force: true });
  });

  test('recorrido sin IA, sin /api ni nada fuera de su carpeta y sin violaciones de CSP', async ({ page, context }) => {
    test.setTimeout(120_000);
    const errores = await preparar(page, context);
    srv.control.peticiones = [];
    await page.goto(B);
    await page.fill('#b-nombre', 'Lucía');
    await page.click('[data-act="bienvenida.empezar"]');
    await expect(page.locator('#nav a')).toHaveCount(5);
    await sembrar(page, B);
    await recorrido(page, B, { libre: true, mirar: n => sinIA(page, n) });
    expect(srv.control.peticiones.filter(p => p.startsWith('/api/') || !p.startsWith(B))).toEqual([]);
    expect(await page.evaluate(() => window.__csp)).toEqual([]);
    expect(errores).toEqual([]);
  });
});
