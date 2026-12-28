// Perfil › Mi entreno › Entrenar juntos (decisión 30 del 09-12-2026, docs/criterio.md § 24). Solo en la versión
// completa. Emparejar con un código (o con el enlace #juntos/<código>), ver cómo va y dejarlo. La lógica está en
// js/areas/entrenador/juntos.js.
import { rutas, acciones, pintar, ir, rutaActual } from '../../nucleo/router.js';
import { h, ICONOS, aviso, confirmar, $ } from '../../nucleo/ui.js';
import { esLibre } from '../../modo.js';
import { DIAS, LUGARES } from '../../datos/constantes.js';
import { leerJuntos, emparejado, codigoNuevo, leerCodigo, codigoBonito, enlaceDe, emparejar, desemparejar, sincronizar, comunActual, avisoJuntos, avisoCambioPareja, escucharJuntos } from '../entrenador/juntos.js';
import { ponerGrupo } from './grupo.js';
import { avisoCambioJuntos } from '../entrenador/indice.js';
import { QUE_COMPARTE_MENU } from '../nutricion/juntos.js';

// C-JUNTOS-2 y C-JUNTOS-11 (propuesta): lo que se comparte, dicho tal cual.
const QUE = 'Con el mismo código en los dos móviles, los días que coincidís os tocan el mismo día, en el mismo sitio y con la misma sesión: mismos ejercicios y en el mismo orden, y si uno no le va bien a alguno de los dos, su variante en ese hueco. Cada uno con sus series, sus kilos y sus descansos, y su nivel y sus lesiones mandan siempre. Se comparten los días y los lugares, y esos días el tipo de día, los minutos y qué ejercicios le valen a cada uno (de ahí se podría deducir que alguno no le va bien y, con eso, una zona con molestias, un embarazo o el nivel, nunca el dolor ni los kilos)' + QUE_COMPARTE_MENU + ', todo cifrado; ningún dato de salud, pesos ni sesiones hechas.';

// Lo que ya sabe de la semana común, en una línea.
function estadoTexto() {
  const J = leerJuntos(), c = comunActual(J);
  const a = avisoJuntos();
  if (a) return a;
  if (!c || !c.dias.length) return 'Esta semana no coincidís ningún día.';
  return `Esta semana juntos: ${c.dias.map(d => `${DIAS[d.diaSemana].toLowerCase()} (${LUGARES[d.lugar].toLowerCase()})`).join(', ')}.`;
}

export function tarjetaJuntos() {
  if (esLibre()) return '';
  const J = leerJuntos();
  const cuerpo = emparejado()
    ? `<p>Código: <b class="codigo-juntos">${h(codigoBonito(J.codigo))}</b></p>
      <p data-juntos-estado role="status">${h(estadoTexto())}</p>
      ${avisoCambioJuntos()}
      <div class="campo"><label for="p-juntos-enlace">Enlace para tu pareja</label><input id="p-juntos-enlace" type="text" readonly value="${h(enlaceDe(J.codigo))}"></div>
      <div class="fila-botones">${puedeCopiar() ? '<button type="button" class="boton boton--secundario" data-act="perfil.juntosCopiar">Copiar enlace</button>' : ''}${puedeCompartir() ? '<button type="button" class="boton boton--secundario" data-act="perfil.juntosCompartir">Compartir</button>' : ''}</div>
      <div class="fila-botones"><button type="button" class="boton boton--secundario" data-act="perfil.juntosSync">Comprobar ahora</button><button type="button" class="boton boton--texto" data-act="perfil.juntosSalir">Dejar de entrenar juntos</button></div>`
    : `<p>${h(QUE)}</p>
      <div class="fila-botones"><button type="button" class="boton boton--secundario" data-act="perfil.juntosCrear">Crear un código</button></div>
      <div class="campo"><label for="p-juntos-codigo">¿Te ha pasado un código tu pareja?</label><input id="p-juntos-codigo" type="text" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="80" placeholder="XXXX-XXXX-XXXX"></div>
      <div class="fila-botones"><button type="button" class="boton boton--secundario" data-act="perfil.juntosUnir">Unirme</button></div>`;
  return `<section class="tarjeta perfil-sec" aria-labelledby="p-juntos" data-juntos><h2 id="p-juntos">Entrenar juntos</h2>${cuerpo}</section>`;
}

// «Comprobar ahora» dice lo que ha pasado de verdad: «al día» solo si ha visto el móvil de la pareja.
export function textoComprobar(r) {
  const e = r && r.estado;
  if (!e) return 'Ahora no he podido comprobarlo: lo vuelvo a intentar solo.';
  if (e === 'error') return `No he podido hablar con el servidor: ${r.motivo}.`;
  if (e === 'esperando') return 'Tu móvil está listo, pero el de tu pareja aún no se ha conectado con este código. En su móvil: Perfil › Entrenar juntos › pega el código o abre el enlace.';
  if (e === 'salio') return 'Tu pareja ha dejado de entrenar juntos.';
  if (e === 'viejo') return 'Tu pareja no abre la app desde hace más de tres semanas.';
  return e === 'ok' ? 'Al día con el móvil de tu pareja.' : 'Ahora no he podido comprobarlo: lo vuelvo a intentar solo.';
}
const puedeCopiar = () => typeof navigator !== 'undefined' && !!(navigator.clipboard && navigator.clipboard.writeText);
const puedeCompartir = () => typeof navigator !== 'undefined' && typeof navigator.share === 'function';
async function empezar(codigo, { crear = false } = {}) {
  if (!await emparejar(codigo)) { aviso('Ese código no es válido: son 12 letras y números (XXXX-XXXX-XXXX).', 'info'); return; }
  pintar();
  const r = await sincronizar();
  pintar();
  if (r && r.estado === 'error') aviso(`Guardado, pero ahora no puedo hablar con el servidor: ${r.motivo}. Lo vuelvo a intentar solo.`, 'info');
  else aviso(crear ? 'Código creado: pásale el enlace o el código a tu pareja.' : r && r.estado === 'ok' ? 'Emparejados: los días que coincidís van juntos.' : 'Hecho: en cuanto tu pareja abra la app con este código, cuadro la semana.');
}

acciones({
  'perfil.juntosCrear': () => empezar(codigoNuevo(), { crear: true }),
  'perfil.juntosUnir': () => empezar(($('#p-juntos-codigo') || {}).value || ''),
  'perfil.juntosEnlace': el => { const c = leerCodigo('#juntos/' + (el.dataset.v || '')); ponerGrupo('entreno'); ir('perfil'); if (c) empezar(c); },
  'perfil.juntosCopiar': async () => {
    try { await navigator.clipboard.writeText(enlaceDe(leerJuntos().codigo)); aviso('Enlace copiado: mándaselo a tu pareja.'); } catch { aviso('No he podido copiarlo: mantén el dedo sobre el enlace para copiarlo.', 'info'); }
  },
  'perfil.juntosCompartir': async () => {
    const c = leerJuntos().codigo;
    try { await navigator.share({ title: 'Entrenar juntos', text: `Código para entrenar juntos: ${codigoBonito(c)}`, url: enlaceDe(c) }); } catch { /* cancelado: nada */ }
  },
  'perfil.juntosSync': async () => { const r = await sincronizar(); pintar(); aviso(textoComprobar(r), r && r.estado !== 'ok' ? 'info' : ''); },
  'perfil.juntosSalir': async () => {
    if (!await confirmar('¿Dejar de entrenar juntos? Tu plan sigue igual, pero los días dejan de cuadrarse con los de tu pareja.', { si: 'Dejarlo', peligro: true })) return;
    await desemparejar();
    pintar();
    aviso('Ya no entrenáis juntos en la app.', 'info');
  },
});

// El enlace #juntos/<código>: pregunta antes de emparejar (un enlace no cambia nada solo).
function vista(params = []) {
  const c = leerCodigo('#juntos/' + (params[0] || ''));
  if (esLibre()) return '<h1 class="titulo-pantalla">Entrenar juntos</h1><section class="tarjeta"><p>Esta versión de la app no tiene servidor, así que no puede entrenar en pareja.</p><a class="boton boton--secundario" href="#hoy">Volver a Hoy</a></section>';
  if (!c) return '<h1 class="titulo-pantalla">Entrenar juntos</h1><section class="tarjeta"><p>Ese enlace no tiene un código válido. Pídele a tu pareja que te lo vuelva a mandar.</p><a class="boton boton--secundario" href="#hoy">Volver a Hoy</a></section>';
  const J = leerJuntos();
  const yaOtro = emparejado() && J.codigo !== c;
  return `<h1 class="titulo-pantalla">Entrenar juntos</h1>
    <section class="tarjeta"><p>${h(QUE)}</p><p>Código: <b class="codigo-juntos">${h(codigoBonito(c))}</b></p>
    ${yaOtro ? `<p class="aviso aviso-linea aviso--aviso" role="note">${ICONOS.alerta}<span>Ya entrenas juntos con otro código: si sigues, lo cambias por este.</span></p>` : ''}
    <div class="fila-botones">${emparejado() && !yaOtro ? '<a class="boton" href="#perfil">Ya estáis emparejados</a>' : `<button type="button" class="boton" data-act="perfil.juntosEnlace" data-v="${h(c)}">Entrenar juntos</button>`}<a class="boton boton--texto" href="#hoy">Ahora no</a></div></section>`;
}
rutas({ juntos: { titulo: 'Entrenar juntos', vista, pestaña: 'perfil', probar: () => vista([]) } });

// Repintar cuando cambia lo que se enseña (estado o aviso), no en cada escritura: así no se pierde lo que se teclea.
let visto = '';
escucharJuntos(() => {
  const ahora = `${emparejado()}|${avisoJuntos()}|${avisoCambioPareja()}|${JSON.stringify(comunActual())}`;
  if (ahora === visto) return;
  visto = ahora;
  // Solo donde se ve algo de esto (Perfil y Hoy), sin hoja abierta y sin pisar lo que se teclea.
  if (!['perfil', 'hoy'].includes(rutaActual().ruta)) return;
  if (typeof document !== 'undefined' && !document.querySelector('.hoja') && !(document.activeElement && document.activeElement.id === 'p-juntos-codigo')) { try { pintar(); } catch { /* nada */ } }
});
