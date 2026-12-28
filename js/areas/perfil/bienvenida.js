// Primera vez en este móvil: ¿de quién es? Trae su historial de la app anterior si lo hay.
// Versión libre (js/modo.js): la persona escribe su nombre (o un apodo) y elige su color; sin app anterior.

import { rutas, acciones, antesDeCadaRuta, ir } from '../../nucleo/router.js';
import { estado, cambiar, migrarDeViejo, resultadoMigracion, dueñoSoltadoConConfirmacion } from '../../nucleo/estado.js';
import { h, aviso, confirmar, plural, $ } from '../../nucleo/ui.js';
import { PERSONAS } from '../../datos/constantes.js';
import { T1 } from '../entrenador/alarma.js';
import { QUEDA } from './indice.js';
import { esLibre } from '../../modo.js';
import { DUEÑO_LIBRE, COLOR_INICIAL, LARGO_NOMBRE, AVISO_LIBRE, limpiarNombre, colorValido, tieneDueño } from '../../nucleo/persona.js';
import { muestrasColor, marcarMuestra } from './controles.js';

let colorElegido = COLOR_INICIAL;
const vistaLibre = () => `<section class="bienvenida bienvenida-libre" data-color="${h(colorElegido)}">
      <img src="icons/icon.svg" alt="" width="96" height="96" class="logo-grande">
      <h1>Pipos Fitness</h1>
      <p class="lectura">Tu entrenador personal: tu semana, la sesión de cada día y el cronómetro, a tu medida.</p>
      <div class="campo bienvenida-nombre"><label for="b-nombre">¿Cómo te llamas? <small>tu nombre o un apodo</small></label>
        <input id="b-nombre" maxlength="${+LARGO_NOMBRE * 4}" autocomplete="given-name" autocapitalize="words" spellcheck="false" aria-describedby="b-nombre-error">
        <p class="mensaje mensaje--error" id="b-nombre-error" role="alert" hidden>Escribe tu nombre o un apodo para empezar.</p></div>
      <p class="quien" id="b-color-et">Elige tu color</p>
      ${muestrasColor(colorElegido, 'bienvenida.color', 'b-color-et')}
      <button type="button" class="boton boton--ancho bienvenida-empezar" data-act="bienvenida.empezar">Empezar</button>
      <p class="bienvenida-copia">¿Ya la usabas en otro móvil? <button type="button" class="boton boton--texto" data-act="perfil.importar">Cargar copia</button></p>
      <div class="aviso-salud avisos-salud aviso-libre">${T1.map(t => `<p>${h(t)}</p>`).join('')}<p>${h(AVISO_LIBRE[1])}</p></div>
    </section>`;
// Intro en el nombre: como tocar «Empezar».
function montarLibre(raiz) {
  const i = $('#b-nombre', raiz);
  if (!i) return;
  i.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); empezarLibre(); } });
  i.addEventListener('input', () => { const m = $('#b-nombre-error'); if (m && limpiarNombre(i.value)) m.hidden = true; });
}
function empezarLibre() {
  const i = $('#b-nombre'), nombre = limpiarNombre(i && i.value);
  if (!nombre) {
    const m = $('#b-nombre-error'); if (m) m.hidden = false;
    if (i) { i.setAttribute('aria-invalid', 'true'); try { i.focus(); } catch { /* nada */ } }
    return;
  }
  const color = colorValido(colorElegido) ? colorElegido : COLOR_INICIAL;
  cambiar(S => { S.dueño = DUEÑO_LIBRE; S.persona = { nombre, color }; }, 'dueño');
  aDestino();
}

// Un enlace de «Entrenar juntos» abierto en un móvil que aún no tiene dueño (p. ej. el navegador del móvil de la
// pareja, que en iPhone no comparte datos con la app instalada) no se pierde: tras la bienvenida se vuelve a él.
let destinoPendiente = '';
const aDestino = () => { const d = destinoPendiente || 'hoy'; destinoPendiente = ''; ir(d); };
antesDeCadaRuta(r => {
  if (tieneDueño(estado())) return null;
  if (r && r.ruta === 'juntos' && r.params && r.params[0]) destinoPendiente = 'juntos/' + r.params[0];
  return 'bienvenida';
});

rutas({
  bienvenida: {
    titulo: 'Bienvenida', sinNav: true,
    montar: raiz => { if (esLibre()) montarLibre(raiz); },
    vista: () => esLibre() ? vistaLibre() : `<section class="bienvenida">
      <img src="icons/icon.svg" alt="" width="96" height="96" class="logo-grande">
      <h1>Pipos Fitness</h1>
      <p class="lectura">Tu entrenador personal. Cada uno usa su móvil y ve solo lo suyo.</p>
      <p class="quien" id="quien">¿De quién es este móvil?</p>
      <div class="dueños" role="group" aria-labelledby="quien">${Object.entries(PERSONAS).map(([k, p]) => `<span data-persona="${h(k)}"><button type="button" class="boton dueño" data-act="bienvenida.elegir" data-v="${h(k)}">${h(p.nombre)}</button></span>`).join('')}</div>
      <div class="aviso-salud avisos-salud">${T1.map(t => `<p>${h(t)}</p>`).join('')}</div>
    </section>`,
  },
});

acciones({
  'bienvenida.color': el => {
    if (!colorValido(el.dataset.v)) return;
    colorElegido = el.dataset.v;
    marcarMuestra(el);
    const sec = el.closest('.bienvenida'); if (sec) sec.dataset.color = colorElegido;
  },
  'bienvenida.empezar': () => empezarLibre(),
  'bienvenida.elegir': async el => {
    const v = el.dataset.v;
    if (esLibre() || !PERSONAS[v]) return;
    // Lo traído de la app anterior es de la otra persona: se quitará y se traerá lo de esta. Se confirma
    // (salvo si se acaba de confirmar en Perfil → «cambiar»).
    const m = estado().migracion, antes = m && m.dueño;
    if (antes && antes !== v && !dueñoSoltadoConConfirmacion()) {
      const ok = await confirmar(`Lo traído de la app anterior es de ${PERSONAS[antes].nombre}. Si eliges ${PERSONAS[v].nombre}, se quita y se trae lo de ${PERSONAS[v].nombre}. ${QUEDA}`, { si: 'Seguir' });
      if (!ok) return;
    }
    cambiar(S => { S.dueño = v; migrarDeViejo(v); }, 'dueño');
    const r = resultadoMigracion();
    if (r && (r.sesiones || r.descartadas.length)) {
      const partes = [];
      if (r.sesiones) partes.push(`He traído ${plural(r.sesiones, 'sesión', 'sesiones')} de la app anterior`);
      if (r.descartadas.length) partes.push(`No he podido traer ${r.descartadas.join(', ')}`);
      aviso(partes.join('. '), r.descartadas.length ? 'info' : '');
    }
    // Siempre a Hoy (U5): sin perfil, su tarjeta «Cuéntale a tu entrenador quién eres» dice qué hacer y lleva a Perfil.
    aDestino();
  },
});
