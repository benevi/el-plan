// Área PERFIL: todo lo que el entrenador necesita saber de la persona, editable en cualquier momento.
// Objetivos (varios), nivel, lesiones y dolor, disponibilidad de la semana, lugares, material de casa,
// datos personales, notas para el entrenador y ajustes del móvil (código de acceso, vibración, copia).

import { rutas, acciones, pestaña, pintar, ir, rutaActual } from '../../nucleo/router.js';
import { estado, cambiar, uid, hoyISO, exportar, importar, marcarCopiaExportada, quitarMarcaDeCarga, infoCopia, usoAlmacen, ErrorCopia,
  infoAntesDeImportar, deshacerImportar, descartarAntesDeImportar, infoApartado, recuperarApartado, descartarApartado, avisoSustituyeApartado, soltarDueño, confirmarSexo, migracionDeOtro, migrarDeViejo, resultadoMigracion } from '../../nucleo/estado.js';
import { esViejo } from '../../nucleo/migracion.js';
import { h, ICONOS, abrirHoja, cerrarHoja, aviso, confirmar, $, num, es, fechaCorta, plural } from '../../nucleo/ui.js';
import { OBJETIVOS, NIVELES, LUGARES, MATERIAL, MATERIAL_CASA, PERSONAS, GUSTOS, LARGO_TEXTO } from '../../datos/constantes.js';
import { ZONAS, ex } from '../../reglas/catalogo.js';
import { medidorNivel } from '../../reglas/contexto.js';
import { tarjetaAnalisis } from '../entrenador/indice.js';
import { versionApp, modoSinConexion, alCambiarModo, reintentarSinConexion } from '../../nucleo/version.js';
import { grupoCopias, avisoNube, siVisible } from './nube.js';
import { grupoSalud } from './salud.js';
import { chip, segmento, selector, alCambiarSelector, devolverFoco, cuenta, muestrasColor, marcarMuestra } from './controles.js';
import { esLibre } from '../../modo.js';
import { LARGO_NOMBRE, AVISO_LIBRE, limpiarNombre, colorValido, nombreDe, tieneDueño } from '../../nucleo/persona.js';
import { GRUPOS, grupoPerfil, ponerGrupo } from './grupo.js';
import './editor.js';
import { tarjetaJuntos } from './juntos.js';

siVisible(() => grupoPerfil() === 'copias');
const TIPOS_LESION = { lesion: 'Lesión diagnosticada', recurrente: 'Dolor que va y viene', puntual: 'Molestia puntual (días)' };
const USO_IA = {
  auto: ['Automático', 'La IA monta la semana y revisa el día solo cuando hace falta (dolor nuevo, una petición, otro lugar, comentarios). Unos 0,25 € por semana y 0,10 € por día revisado.'],
  siempre: ['Siempre', 'La IA rehace cada sesión con tu check-in. Unos 0,10 € por sesión.'],
  ahorro: ['Ahorro', 'La IA solo cuando la pidas para la semana. El día lo ajusta la app.'],
};
const minus = t => String(t || '').toLowerCase();
// En la lista de lesiones, la nota se recorta (M9): entera está en su ficha.
const NOTA_EN_LISTA = 90;
const recortar = (t, n) => { const x = String(t || ''); return x.length > n ? x.slice(0, n - 1).trimEnd() + '…' : x; };
// «Ganar músculo, Salud, movilidad y espalda sana · intermedio · 1 lesión activa»
function resumenPerfil(p) {
  const obj = p.objetivos.length ? p.objetivos.map(o => OBJETIVOS[o].nombre).join(', ') : 'Sin objetivos';
  const act = p.lesiones.filter(l => l.activa).length;
  return `${obj} · ${minus(NIVELES[p.nivel] || NIVELES[1])} · ${act ? cuenta(act, 'lesión activa', 'lesiones activas') : 'sin lesiones activas'}`;
}

function vista() {
  const S = estado(), p = S.perfil, g = grupoPerfil();
  return `
  <h1 class="titulo-pantalla">Tu perfil</h1>
  <p class="tenue perfil-resumen">${h(resumenPerfil(p))}</p>
  ${avisosMigracion(S)}
  ${g !== 'copias' ? avisoNube() : ''}
  <nav class="grupos-perfil" aria-label="Partes del perfil"><ul>${GRUPOS.map(([k, n]) => `<li><button type="button" class="chip" data-act="perfil.grupo" data-v="${k}"${g === k ? ' aria-current="true"' : ''}>${h(n)}</button></li>`).join('')}</ul></nav>
  ${({ objetivos: grupoObjetivos, lesiones: grupoLesiones, salud: grupoSalud, entreno: grupoEntreno, datos: grupoDatos, copias: grupoCopiasYArchivo, ajustes: grupoAjustes }[g] || grupoObjetivos)(S)}`;
}

const nombre = d => (PERSONAS[d] ? PERSONAS[d].nombre : '—');
const SEXO = { h: 'Hombre', m: 'Mujer' };
// Lo más probable para cada persona (se marca, pero se pregunta igual).
const SEXO_PROBABLE = { victor: 'h', virginia: 'm' };
// Lo que quedó pendiente de la migración desde la app anterior: preguntar en vez de adivinar.
// Qué pasa exactamente al cambiar de dueño (js/nucleo/migracion.js: retirar y reponer).
const QUEDA = 'Se queda, para la nueva persona, todo lo hecho en esta app: sesiones, plan, objetivos, nivel, lesiones y medidas apuntadas aquí. Sexo, altura y año de nacimiento se guardan aparte y se reponen si vuelves. ¿Seguir?';
const TEXTO_CAMBIO_DUEÑO = '¿Cambiar de quién es este móvil? Lo traído de la app anterior se guarda aparte (con tus cambios) y se trae lo de la persona que elijas. ' + QUEDA;
export { QUEDA };
function avisosMigracion(S) {
  const m = S.migracion || {};
  const porRevisar = S.perfil.lesiones.filter(l => l.activa && l.dolorRevisar).length;
  return `${m.sexoRevisar ? `<section class="aviso aviso-linea aviso--aviso revisar-sexo" role="group" aria-label="Revisa tu sexo">${ICONOS.alerta}<div class="aviso-texto">
      <p>Al pasar tus datos de la app anterior el sexo pudo quedar cambiado. Ahora pone <b>${h(SEXO[S.perfil.datos.sexo] || 'nada')}</b>. ¿Cuál es el correcto?</p>
      <div class="aviso-acciones">${[['h', 'Hombre'], ['m', 'Mujer']].map(([k, n]) => `<button type="button" class="boton ${k === SEXO_PROBABLE[S.dueño] ? 'probable' : 'boton--secundario'}" data-act="perfil.sexoRevisado" data-v="${k}">${n}</button>`).join('')}</div></div></section>` : ''}
    ${migracionDeOtro() ? `<section class="aviso aviso-linea aviso--aviso migracion-otro" role="group" aria-label="Datos de otra persona">${ICONOS.alerta}<div class="aviso-texto">
      <p>Lo que se trajo de la app anterior es de ${h(nombre(m.dueño))}, no de ${h(nombre(S.dueño))}.</p>
      <div class="aviso-acciones"><button type="button" class="boton boton--secundario" data-act="perfil.rehacerMigracion">Traer lo de ${h(nombre(S.dueño))}</button></div></div></section>` : ''}
    ${porRevisar && grupoPerfil() !== 'lesiones' ? `<div class="aviso aviso-linea aviso--aviso" role="note">${ICONOS.alerta}<div class="aviso-texto"><p>Tienes ${cuenta(porRevisar, 'lesión', 'lesiones')} de la app anterior con el dolor estimado: ¿cuánto te duele normalmente, de 0 a 10? Hasta que lo digas, el plan la trata con prudencia.</p>
      <div class="aviso-acciones"><button type="button" class="boton boton--secundario" data-act="perfil.grupo" data-v="lesiones">Revisar lesiones</button></div></div></div>` : ''}`;
}

const tarjeta = (titulo, cuerpo, { clase = '', id = '', sub = '' } = {}) => {
  const t = id || 'p-' + titulo.toLowerCase().normalize('NFD').replace(/[^a-z]+/g, '-');
  return `<section class="tarjeta perfil-sec ${clase}" aria-labelledby="${t}"><h2 id="${t}">${h(titulo)}${sub ? ` <small>${h(sub)}</small>` : ''}</h2>${cuerpo}</section>`;
};
const interruptor = (act, on, txt, extra = '') => `<label class="interruptor"><input type="checkbox" data-cambio="${act}" ${on ? 'checked' : ''} ${extra}><span>${h(txt)}</span></label>`;

// Medidor de nivel: qué falta para subir (C-NIVEL-1 a 3) y, si toca, la propuesta de cambiar.
function medidor(S) {
  const m = medidorNivel(S);
  return `<div class="medidor">
    ${m.criterios.length ? `<p class="ayuda">Para subir a ${h(minus(NIVELES[m.nivel + 1]))}:</p><ul class="criterios">${m.criterios.map(c => `<li class="${c.ok ? 'ok' : ''}">${c.ok ? ICONOS.check : ICONOS.info}<span>${h(c.que)}<span class="solo-lector">: ${c.ok ? 'cumplido' : 'pendiente'}</span></span><span>${h(c.valor)}</span></li>`).join('')}</ul>` : '<p class="ayuda">Estás en el nivel más alto.</p>'}
    ${m.sugerido !== m.nivel && !S.perfil.nivelAuto ? `<div class="aviso aviso-linea aviso--info" role="note">${ICONOS.info}<div class="aviso-texto"><p>${h(m.motivo)}</p><div class="aviso-acciones"><button type="button" class="boton boton--secundario" data-act="entrenador.aplicarNivel">Pasar a ${h(minus(NIVELES[m.sugerido]))}</button></div></div></div>` : ''}
    ${(S.perfil.nivelCambios || []).slice(-2).map(c => `<p class="ayuda">${h(fechaCorta(c.fecha.slice(0, 10)))}: de ${h(minus(NIVELES[c.de]))} a ${h(minus(NIVELES[c.a]))}. ${h(c.motivo)}</p>`).join('')}
  </div>`;
}

function grupoObjetivos(S) {
  const p = S.perfil;
  // Con varios, manda el primero (C-OBJ-1): se dice cuál y se puede poner otro en su lugar (M12).
  const [manda, ...otros] = p.objetivos.filter(k => OBJETIVOS[k]);
  const orden = otros.length ? `<div class="objetivo-manda"><p class="ayuda" tabindex="-1">Manda <b>${h(OBJETIVOS[manda].nombre)}</b>: marca las series, el volumen y el cardio. ${otros.length === 1 ? 'El otro suma' : 'Los otros suman'} lo suyo.</p>
    <div class="fila-botones">${otros.map(k => `<button type="button" class="boton boton--secundario" data-act="perfil.objetivoPrincipal" data-v="${h(k)}">Que mande ${h(minus(OBJETIVOS[k].nombre))}</button>`).join('')}</div></div>` : '';
  return `${tarjeta('Objetivos', `<div class="chips" role="group" aria-label="Objetivos (puedes marcar varios)">${Object.entries(OBJETIVOS).map(([k, o]) => chip('perfil.objetivo', k, p.objetivos.includes(k), o.nombre)).join('')}</div>${orden}`, { sub: 'puedes marcar varios' })}
  ${tarjeta('Nivel', `${segmento('Nivel', 'perfil.nivel', Object.entries(NIVELES), p.nivel, { ancho: true })}
    ${interruptor('perfil.nivelAuto', p.nivelAuto, 'Que mi progreso me cambie de nivel')}
    ${medidor(S)}`)}
  ${tarjetaAnalisis(S)}`;
}

function grupoLesiones(S) {
  const p = S.perfil;
  const lesiones = p.lesiones.slice().sort((a, b) => b.activa - a.activa);
  const detalle = l => { const z = ZONAS[l.zona]; const d = l.detalle && z && z.detalles && z.detalles.opciones[l.detalle]; return d ? minus(d.nombre) : ''; };
  return tarjeta('Lesiones y dolor', `<p>Cambian con el tiempo: apúntalas, ajusta el dolor y desmárcalas cuando se curen. El entrenador quita lo que las carga y añade rehabilitación.</p>
    ${lesiones.some(l => l.activa && l.dolorRevisar) ? `<div class="aviso aviso-linea aviso--aviso" role="note">${ICONOS.alerta}<div class="aviso-texto"><p>El dolor de las lesiones traídas de la app anterior es una estimación. Toca cada una y pon cuánto te duele ahora.</p></div></div>` : ''}
    ${lesiones.length ? `<ul class="lista">${lesiones.map(l => `<li class="${l.activa ? '' : 'apagada'}">
      <button type="button" class="fila" data-act="perfil.lesion" data-id="${h(l.id)}">
        <span class="crece"><b>${h(ZONAS[l.zona] ? ZONAS[l.zona].nombre : l.zona)}</b><span>${[l.activa ? `Dolor ${+l.dolor} de 10${l.dolorRevisar ? ' (estimado: revísalo)' : ''}` : 'Curada', l.tipo ? minus(TIPOS_LESION[l.tipo]) : '', detalle(l), l.desde ? 'desde ' + fechaCorta(l.desde) : '', recortar(l.nota, NOTA_EN_LISTA)].filter(Boolean).map(h).join(', ')}</span></span>
        ${ICONOS.editar}<span class="solo-lector">Editar</span></button></li>`).join('')}</ul>` : '<p class="texto-2">Sin lesiones apuntadas.</p>'}
    <button type="button" class="boton boton--secundario" data-act="perfil.lesion">${ICONOS.mas}<span>Añadir lesión o dolor</span></button>`);
}

function grupoEntreno(S) {
  const p = S.perfil, d = p.disponibilidad;
  const gustos = Object.entries(p.gustos || {}).filter(([id]) => ex(id));
  return `${tarjeta('Disponibilidad habitual', `<p>Cada semana eliges los días al montar la semana; esto es lo habitual.</p>
    <div class="grupo">${selector({ id: 'p-dias', et: 'Días por semana', valor: +d.dias || 3, min: 1, max: 7, paso: 1, unidad: 'días', act: 'perfil.dias', texto: v => cuenta(v, 'día por semana', 'días por semana') })}</div>
    <div class="grupo"><p class="grupo-et" id="p-min-et">Minutos por sesión</p>${segmento('Minutos por sesión', 'perfil.minutos', [30, 45, 60, 75, 90].map(m => [m, String(m), `${m} minutos`]), d.minutos, { ancho: true })}</div>`)}
  ${tarjeta('Dónde entrenas', `<div class="chips" role="group" aria-label="Dónde entrenas">${Object.entries(LUGARES).map(([k, n]) => chip('perfil.lugar', k, p.lugares.includes(k), n)).join('')}</div>
    ${p.lugares.includes('casa') ? `<p class="grupo-et bloque-mini" id="p-mat-et">Material que tienes ahora en casa</p><div class="chips" role="group" aria-labelledby="p-mat-et">${MATERIAL_CASA.map(m => chip('perfil.material', m, p.materialCasa.includes(m), MATERIAL[m])).join('')}</div>` : ''}
    <div class="bloque-mini">${interruptor('perfil.acompañado', p.acompañado, 'Entreno con alguien que puede ayudarme', 'aria-describedby="p-acomp-ayuda"')}
    <p class="ayuda" id="p-acomp-ayuda">Si alguien puede ayudarte con la barra libre pesada, la app te deja trabajar con la dosis normal; sin nadie, deja margen y propone alternativas seguras.${(p.salud || {}).epilepsia ? ' Con epilepsia, la piscina solo si lo marcas.' : ''}</p>
    ${p.lugares.includes('piscina') ? interruptor('perfil.nadar25', p.nadar25, 'Sé nadar 2 × 25 m seguidos') : ''}</div>`)}
  ${tarjetaJuntos()}
  ${tarjeta('Ejercicios que has valorado', gustos.length ? `<ul class="lista">${gustos.map(([id, g]) => `<li><div class="fila fila--quieta"><span class="crece"><b>${h(ex(id).n)}</b><span>${h(GUSTOS[g] ? GUSTOS[g].nombre : '')}</span></span><button type="button" class="boton boton--texto" data-act="perfil.quitarGusto" data-id="${h(id)}" aria-label="Quitar la valoración de ${h(ex(id).n)}">Quitar</button></div></li>`).join('')}</ul>`
    : '<p>Valora los ejercicios en su ficha o durante la sesión (me gusta, no me gusta, no lo quiero) y el entrenador lo tendrá en cuenta.</p>')}
  ${esLibre() ? '' : tarjeta('Entrenador IA', `${segmento('Uso del entrenador IA', 'perfil.usoIA', Object.entries(USO_IA).map(([k, [n]]) => [k, n]), p.usoIA || 'auto', { ancho: true })}
    <p class="ayuda">${h(USO_IA[p.usoIA || 'auto'][1])}</p>`)}`;
}

function grupoDatos(S) {
  const p = S.perfil;
  const año = String(p.datos.nacimiento || '').slice(0, 4);
  return `${tarjeta('Tus datos', `<div class="rejilla-campos">
      <div class="campo"><label for="d-sexo">Sexo</label><select id="d-sexo" data-cambio="perfil.dato" data-k="sexo"><option value="">Sin decir</option><option value="h" ${p.datos.sexo === 'h' ? 'selected' : ''}>Hombre</option><option value="m" ${p.datos.sexo === 'm' ? 'selected' : ''}>Mujer</option></select></div>
      <div class="campo"><label for="d-altura">Altura (cm)</label><input id="d-altura" type="number" inputmode="numeric" min="100" max="230" data-cambio="perfil.dato" data-k="altura" value="${h(p.datos.altura || '')}"></div>
      <div class="campo"><label for="d-nac">Año de nacimiento</label><input id="d-nac" type="number" inputmode="numeric" min="1930" max="2015" placeholder="1985" data-cambio="perfil.dato" data-k="nacimiento" value="${h(año)}"></div>
    </div>
    <p class="ayuda">El sexo y la altura sirven para el índice cintura/altura y el % de grasa; la edad, para la dosis a partir de los 60.</p>`)}
  ${esLibre() ? '' : tarjeta('Para tu entrenador', `<div class="campo"><label for="d-notas">Lo que quieras que tenga en cuenta</label><textarea id="d-notas" rows="3" maxlength="${+LARGO_TEXTO.notasPerfil}" data-cambio="perfil.notas" placeholder="horarios, metas concretas, cosas que no te gustan…">${h(p.notas)}</textarea>
    <p class="ayuda">Lo lee el entrenador IA como información, no como órdenes.</p></div>`)}`;
}

// Perfil › Copias: la de la nube y, debajo, la copia en un archivo, con lo de antes de cargar una copia y lo
// apartado (decisión de Víctor sobre M19: las copias, en un solo sitio).
// Versión libre: solo la copia en un archivo (sin nube ni código de acceso).
function grupoCopiasYArchivo(S) {
  return `${esLibre() ? '' : grupoCopias(S)}
  ${tarjeta('Copia en un archivo', `<div class="aviso aviso-linea aviso--aviso aviso-salud" role="note">${ICONOS.alerta}<div class="aviso-texto"><b>Lleva tus datos de salud</b><p>Lesiones, dolor, medidas y entrenos${esLibre() ? '' : ' (sin el código de acceso)'}. Guárdala en un sitio privado.</p></div></div>
    ${esLibre() ? '<p class="ayuda">Tus datos solo están en este móvil: guarda una copia de vez en cuando. Con ella puedes pasarlos a otro móvil (en esta misma app, «Cargar copia»).</p>' : ''}
    <div class="fila-botones"><button type="button" class="boton boton--secundario" data-act="perfil.exportar">Guardar copia</button><button type="button" class="boton boton--secundario" data-act="perfil.importar">Cargar copia</button></div>
    ${puedeCompartirArchivos() ? '<button type="button" class="boton boton--texto" data-act="perfil.compartir">Enviar la copia a otra app (Archivos, Drive…)</button>' : ''}
    ${bloqueCopia()}
    ${bloqueDeshacer()}
    ${bloqueApartado()}`)}`;
}

// Versión libre: tu nombre y tu color, los ajustes de la sesión y la nota de salud y datos (sin código ni dueños).
function grupoAjustesLibre(S) {
  const p = S.persona || {};
  return `${tarjeta('Tú', `<div class="campo"><label for="a-nombre">Nombre <small>o apodo</small></label><input id="a-nombre" maxlength="${+LARGO_NOMBRE * 4}" autocomplete="given-name" autocapitalize="words" spellcheck="false" data-cambio="perfil.nombre" value="${h(p.nombre || '')}"></div>
    <p class="grupo-et" id="a-color-et">Tu color</p>${muestrasColor(colorValido(p.color) ? p.color : 'lima', 'perfil.color', 'a-color-et')}`, { clase: 'persona-libre' })}
  ${tarjeta('Ajustes del móvil', `${interruptor('perfil.ajuste', S.ajustes.vibrar, 'Vibrar al acabar el descanso', 'data-k="vibrar"')}
    ${interruptor('perfil.ajuste', S.ajustes.sonido, 'Pitido al acabar el descanso', 'data-k="sonido"')}`)}
  ${tarjeta('Este móvil', `<div class="aviso-libre-ajustes">${AVISO_LIBRE.map(t => `<p>${h(t)}</p>`).join('')}</div>
    <p class="meta version-app">Versión de la app: <span class="cifra" data-version-app>${h(versionApp() || '—')}</span></p>
    ${lineaSinConexion()}`)}`;
}
function grupoAjustes(S) {
  if (esLibre()) return grupoAjustesLibre(S);
  return `${tarjeta('Ajustes del móvil', `<div class="campo"><label for="a-codigo">Código de acceso a la IA</label><input id="a-codigo" type="password" autocomplete="off" data-cambio="perfil.codigo" value="${h(S.ajustes.codigo)}" aria-describedby="a-codigo-ayuda">
      <p class="ayuda" id="a-codigo-ayuda">El mismo que te ha dado Víctor para usar el entrenador IA. Sin él, la app monta tus sesiones con sus reglas.</p></div>
    <div class="bloque-mini">${interruptor('perfil.ajuste', S.ajustes.vibrar, 'Vibrar al acabar el descanso', 'data-k="vibrar"')}
    ${interruptor('perfil.ajuste', S.ajustes.sonido, 'Pitido al acabar el descanso', 'data-k="sonido"')}</div>`)}
  ${tarjeta('Este móvil', `<p>Móvil de ${h(nombre(S.dueño))}.</p>
    <button type="button" class="boton boton--texto" data-act="perfil.cambiarDueño">Cambiar de quién es</button>
    <p class="meta version-app">Versión de la app: <span class="cifra" data-version-app>${h(versionApp() || '—')}</span></p>
    ${lineaSinConexion()}`)}`;
}
// Modo sin conexión (D5): solo se dice si hay service worker; si no llegó a instalarse, con «Reintentar».
const MODOS = { listo: 'listo', instalando: 'instalándose…', 'no-instalado': 'no instalado' };
function lineaSinConexion() {
  const m = modoSinConexion();
  if (!m) return '';
  return `<p class="meta" data-modo-sin-conexion="${h(m)}">Modo sin conexión: ${h(MODOS[m])}</p>
    ${m === 'no-instalado' ? '<p class="ayuda">La app funciona, pero sin conexión podría no abrir con esta versión.</p><button type="button" class="boton boton--secundario" data-act="perfil.reintentarSinConexion">Reintentar</button>' : ''}`;
}
alCambiarModo(() => { if (/^#perfil/.test(location.hash) && grupoPerfil() === 'ajustes') pintar(); });

// Uso del almacenamiento y última copia exportada (los datos solo viven en este móvil).
const tamaño = b => b < 1024 ? b + ' B' : b < 1024 * 1024 ? es(b / 1024, 0) + ' KB' : es(b / 1024 / 1024, 1) + ' MB';
// Hoy enseña también el aviso de la nube; en Perfil ya va arriba (salvo en Copias, que tiene el suyo) (M19).
export function recordatorioCopia({ conNube = true } = {}) {
  const c = infoCopia(), nube = conNube ? avisoNube() : '';
  if (!c.toca) return nube;
  return nube + `<div class="aviso aviso-linea aviso--aviso recordatorio-copia" role="note">${ICONOS.alerta}<div class="aviso-texto"><p>Llevas ${plural(+c.sesionesDesde, 'sesión', 'sesiones')} sin guardar una copia. Tus datos solo están en este móvil.</p>
    <div class="aviso-acciones"><button type="button" class="boton boton--secundario" data-act="perfil.exportar">Guardar copia</button></div></div></div>`;
}
function bloqueCopia() {
  const u = usoAlmacen(), c = infoCopia();
  const pct = u.porcentaje < 1 ? 'menos del 1 %' : `${es(u.porcentaje, 0)} %`;
  return `<p class="ayuda uso-almacen">Tus datos ocupan ${tamaño(u.bytes)}, ${pct} de unos 5 MB que deja el navegador.</p>
    <p class="ayuda ultima-copia">${c.fecha ? `Última copia guardada: ${h(fechaCorta(c.fecha))}.` : 'Aún no has guardado ninguna copia.'}</p>
    ${recordatorioCopia({ conNube: false })}`;
}

function bloqueDeshacer() {
  const a = infoAntesDeImportar();
  if (!a) return '';
  return `<div class="aviso aviso-linea aviso--info deshacer-importar" role="note">${ICONOS.info}<div class="aviso-texto"><p>Antes de cargar la última copia (${h(fechaCorta(a.fecha))}) tus datos quedaron apartados. Se borran solos a los 7 días.</p>
    <div class="aviso-acciones"><button type="button" class="boton boton--secundario" data-act="perfil.deshacerImportar">Volver a ellos</button><button type="button" class="boton boton--texto" data-act="perfil.descartarAntes">Descartar</button></div></div></div>`;
}

// Lo apartado (D5): cambios de otra ventana que no se pudieron juntar, o lo que había al cargar otra copia.
function bloqueApartado() {
  const a = infoApartado();
  if (!a) return '';
  const de = a.dueño && a.dueño !== estado().dueño ? ` de ${h(nombre(a.dueño))}` : '';
  return `<div class="aviso aviso-linea aviso--info apartado" role="note">${ICONOS.info}<div class="aviso-texto"><p>Hay unos datos apartados${de}${a.fecha ? ` del ${h(fechaCorta(a.fecha))}` : ''} (${plural(+a.sesiones, 'sesión hecha', 'sesiones hechas')}): cambios de otra ventana que no se pudieron juntar, o lo que tenías al cargar otra copia.</p>
    <div class="aviso-acciones"><button type="button" class="boton boton--secundario" data-act="perfil.recuperarApartado">Recuperarlos</button><button type="button" class="boton boton--texto" data-act="perfil.descartarApartado">Descartar</button></div></div></div>`;
}

// ── Guardar y cargar copias ──
const tipoJSON = 'application/json';
function archivoCopia() {
  const nombreArchivo = `pipos-fitness-${estado().dueño}-${hoyISO()}.json`;
  const txt = exportar();
  return { nombreArchivo, txt, archivo: typeof File === 'function' ? new File([txt], nombreArchivo, { type: tipoJSON }) : null };
}
function puedeCompartirArchivos() {
  try { return typeof navigator.share === 'function' && typeof navigator.canShare === 'function' && typeof File === 'function' && navigator.canShare({ files: [new File(['{}'], 'x.json', { type: tipoJSON })] }); } catch { return false; }
}
// iPhone con la app instalada en la pantalla de inicio: ahí la descarga con a.download no funciona.
const iPhoneInstalada = () => /iPad|iPhone|iPod/.test(navigator.userAgent || '') && (navigator.standalone === true || (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches));
// Devuelve 'compartida' o 'descargada' si se completó, null si la persona lo canceló. Lanza si no se pudo.
async function compartir(c) {
  try { await navigator.share({ files: [c.archivo], title: c.nombreArchivo }); return 'compartida'; } catch (e) {
    if (e && e.name === 'AbortError') return null;
    throw e;
  }
}
async function guardarArchivo({ forzarCompartir = false } = {}) {
  const c = archivoCopia();
  const share = puedeCompartirArchivos();
  const descarga = 'download' in document.createElement('a');
  if (share && (forzarCompartir || !descarga || iPhoneInstalada())) {
    try { return await compartir(c); } catch (e) { if (forzarCompartir || !descarga) throw e; /* si no, se prueba la descarga */ }
  }
  if (!descarga) throw new Error('este navegador no deja descargar archivos');
  try {
    const url = URL.createObjectURL(new Blob([c.txt], { type: tipoJSON }));
    const a = document.createElement('a');
    a.href = url; a.download = c.nombreArchivo; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    return 'descargada';
  } catch (e) {
    if (share) return compartir(c);
    throw e;
  }
}
async function exportarCopia(opciones) {
  let r;
  try { r = await guardarArchivo(opciones); } catch (e) {
    console.error('No se pudo guardar la copia', e);
    aviso('No se ha podido guardar la copia en este móvil. Prueba con «Enviar la copia a otra app».', 'error');
    return;
  }
  if (!r) return; // cancelado: no cuenta como copia hecha
  marcarCopiaExportada();
  pintar();
  aviso(r === 'compartida' ? 'Copia enviada. Lleva tus datos de salud: guárdala en un sitio privado.' : 'Copia guardada en Descargas. Lleva tus datos de salud: guárdala en un sitio privado.');
}

function avisoCargada(r) {
  const base = r.tipo === 'anterior'
    ? (r.sesiones ? `He traído ${plural(r.sesiones, 'sesión', 'sesiones')} de la copia de la app anterior` : 'La copia de la app anterior no traía nada nuevo')
    : 'Copia cargada';
  aviso(r.avisos && r.avisos.length ? `${base}. ${r.avisos.join('. ')}.` : base, r.avisos && r.avisos.length ? 'info' : '');
}
async function cargarCopia(txt, opciones = {}) {
  try {
    const r = importar(txt, opciones);
    // Lo que hay ahora en el móvil está entero en el archivo que se acaba de cargar: cuenta como copia guardada
    // y no se pide guardar otra por esas sesiones (M17). La de la app anterior se suma a lo que había: esa no.
    // Con la fecha de la última sesión hecha que trae (no «hoy»: la copia puede ser vieja).
    if (r.tipo !== 'anterior') {
      const ultima = Object.values(estado().sesiones).filter(x => x.estado === 'hecha').map(x => String(x.terminada || x.fecha || '')).sort().pop();
      const d = ultima && new Date(ultima.length === 10 ? ultima + 'T23:59:59' : ultima);
      if (d && !isNaN(d)) { marcarCopiaExportada(d, { porCarga: true }); pintar(); }
    }
    avisoCargada(r);
    // Desde la bienvenida de la versión libre (móvil nuevo): la copia trae el nombre y el color, a Hoy.
    if (rutaActual().ruta === 'bienvenida' && tieneDueño(estado())) ir('hoy');
  } catch (e) {
    if (e instanceof ErrorCopia && e.codigo === 'otra-persona') {
      const de = esLibre() ? e.info.nombre || 'otra persona' : nombre(e.info.dueño);
      if (await confirmar(`${e.message} ¿Seguro que quieres cargarla?`, { si: `Sí, el móvil es de ${de}`, peligro: true })) return cargarCopia(txt, { ...opciones, otraPersona: true });
      return;
    }
    if (!(e instanceof ErrorCopia)) console.error(e);
    aviso(e instanceof ErrorCopia ? e.message : 'No se ha podido cargar la copia. Tus datos siguen como estaban.', 'error');
  }
}
function esCopiaVieja(txt) { try { return esViejo(JSON.parse(txt)); } catch { return false; } }

// Detalle opcional de la zona (esguince, fascitis…): un desplegable por zona y solo se ve el de la elegida.
// Sin detalle, el entrenador aplica lo más prudente.
function detallesLesion(l) {
  return Object.entries(ZONAS).filter(([, z]) => z.detalles).map(([k, z]) => {
    const irradia = l.zona === k && l.detalle && (z.detalles.opciones[l.detalle] || {}).irradiado;
    return `<div class="campo" data-detalle="${h(k)}" ${k === l.zona ? '' : 'hidden'}>
      <label for="l-detalle-${h(k)}">Detalle <small>opcional; si no lo sabes, la app elige lo más prudente</small></label>
      <select id="l-detalle-${h(k)}" data-cambio="perfil.lesionDetalle"><option value="">No lo sé</option>${Object.entries(z.detalles.opciones).map(([o, d]) => `<option value="${h(o)}" data-irradia="${d.irradiado ? '1' : ''}" ${l.zona === k && l.detalle === o ? 'selected' : ''}>${h(d.nombre)}</option>`).join('')}</select>
      ${z.detalles.ayuda ? `<p class="ayuda">${h(z.detalles.ayuda)}</p>` : ''}
      <p class="mensaje mensaje--error" data-a4="${h(k)}" role="alert" ${irradia ? '' : 'hidden'}>${h(AVISO_IRRADIADO)}</p></div>`;
  }).join('');
}
// Dolor que baja por el brazo o la pierna (A4 de docs/criterio.md).
const AVISO_IRRADIADO = 'Si es nuevo o va a más, no entrenes y consulta.';

function hojaLesion(l) {
  const nueva = !l;
  l = l || { zona: Object.keys(ZONAS)[0], dolor: 3, desde: hoyISO(), nota: '', activa: true };
  const tipo = l.tipo || 'lesion';
  abrirHoja(`<h2>${nueva ? 'Nueva lesión o dolor' : 'Editar lesión'}</h2>
    <div class="campo"><label for="l-zona">Zona</label><select id="l-zona" data-cambio="perfil.lesionZona">${Object.entries(ZONAS).map(([k, z]) => `<option value="${k}" ${k === l.zona ? 'selected' : ''}>${h(z.nombre)}</option>`).join('')}</select></div>
    ${detallesLesion(l)}
    <div class="grupo">${selector({ id: 'l-dolor', et: 'Dolor habitual', valor: Math.max(0, Math.min(10, +l.dolor || 0)), min: 0, max: 10, paso: 1, unidad: 'de 10', act: 'perfil.lesionDolor', texto: v => `${v} de 10` })}</div>
    <div class="grupo"><p class="grupo-et" id="l-tipo-et">Qué es</p><div class="chips" id="l-tipo" role="group" aria-labelledby="l-tipo-et" data-elige-uno>${Object.entries(TIPOS_LESION).map(([k, n]) => `<button type="button" class="chip ${tipo === k ? 'on' : ''}" data-v="${k}" aria-pressed="${tipo === k}">${ICONOS.check}<span>${h(n)}</span></button>`).join('')}</div></div>
    <div class="campo"><label for="l-desde">Desde</label><input type="date" id="l-desde" value="${h(l.desde || '')}"></div>
    <div class="campo"><label for="l-nota">Nota <small>qué movimientos duelen, diagnóstico…</small></label><textarea id="l-nota" rows="2" maxlength="${+LARGO_TEXTO.notaLesion}">${h(l.nota)}</textarea></div>
    ${nueva ? '' : `<label class="interruptor"><input type="checkbox" id="l-activa" ${l.activa ? 'checked' : ''}><span>Sigue activa</span></label>`}
    <div class="fila-botones">${nueva ? '' : `<button type="button" class="boton boton--peligro" data-act="perfil.borrarLesion" data-id="${h(l.id)}">Borrar lesión</button>`}<button type="button" class="boton" data-act="perfil.guardarLesion" data-id="${h(l.id || '')}">Guardar lesión</button></div>`, { clase: 'hoja-pf' });
  $('#l-zona').dataset.noFoco = '1';
}

const alternar = (lista, v) => { const i = lista.indexOf(v); if (i >= 0) lista.splice(i, 1); else lista.push(v); };

acciones({
  'perfil.grupo': el => { ponerGrupo(el.dataset.v); pintar(); window.scrollTo(0, 0); const b = $(`[data-act="perfil.grupo"][data-v="${el.dataset.v}"]`); if (b && el.closest('.grupos-perfil')) b.focus({ preventScroll: true }); },
  // Desde otras pantallas (p. ej. la nota «el código de acceso no es correcto»): Perfil › Ajustes.
  'perfil.irAjustes': () => { ponerGrupo('ajustes'); cerrarHoja(); ir('perfil'); window.scrollTo(0, 0); },
  'perfil.irLesiones': () => { ponerGrupo('lesiones'); cerrarHoja(); ir('perfil'); window.scrollTo(0, 0); },
  'perfil.acompañado': el => cambiar(S => { S.perfil.acompañado = el.checked; }, 'perfil-silencio'),
  'perfil.nadar25': el => cambiar(S => { if (el.checked) S.perfil.nadar25 = true; else delete S.perfil.nadar25; }, 'perfil'),
  'perfil.usoIA': el => cambiar(S => { S.perfil.usoIA = el.dataset.v; }, 'perfil'),
  'perfil.quitarGusto': el => cambiar(S => { delete S.perfil.gustos[el.dataset.id]; }, 'perfil'),
  'perfil.objetivo': el => cambiar(S => alternar(S.perfil.objetivos, el.dataset.v), 'perfil'),
  // El botón desaparece al repintar: el foco va al texto «Manda …», que dice el cambio (M12).
  'perfil.objetivoPrincipal': el => {
    cambiar(S => { const o = S.perfil.objetivos, i = o.indexOf(el.dataset.v); if (i > 0) o.unshift(...o.splice(i, 1)); }, 'perfil');
    pintar();
    const t = $('#vista .objetivo-manda .ayuda'); try { t && t.focus({ preventScroll: true }); } catch { /* nada */ }
  },
  // El cambio a mano queda apuntado: la bajada de C-NIVEL-3 no lo pisa (revisión del PR #45, G2).
  'perfil.nivel': el => cambiar(S => {
    const de = +S.perfil.nivel || 1, a = +el.dataset.v; S.perfil.nivel = a;
    if (de !== a) S.perfil.nivelCambios = [...(S.perfil.nivelCambios || []), { fecha: new Date().toISOString(), de, a, motivo: 'Lo cambias tú.' }].slice(-20);
  }, 'perfil'),
  'perfil.nivelAuto': el => cambiar(S => { S.perfil.nivelAuto = el.checked; }, 'perfil'),
  'perfil.diaSemana': el => cambiar(S => { alternar(S.perfil.disponibilidad.diasSemana, +el.dataset.v); S.perfil.disponibilidad.diasSemana.sort(); if (S.perfil.disponibilidad.diasSemana.length) S.perfil.disponibilidad.dias = S.perfil.disponibilidad.diasSemana.length; }, 'perfil'),
  'perfil.minutos': el => cambiar(S => { S.perfil.disponibilidad.minutos = +el.dataset.v; }, 'perfil'),
  'perfil.lugar': el => cambiar(S => { alternar(S.perfil.lugares, el.dataset.v); if (!S.perfil.lugares.length) S.perfil.lugares.push('gym'); }, 'perfil'),
  'perfil.material': el => cambiar(S => alternar(S.perfil.materialCasa, el.dataset.v), 'perfil'),
  'perfil.dato': el => cambiar(S => { const k = el.dataset.k; S.perfil.datos[k] = k === 'altura' ? num(el.value) : k === 'nacimiento' ? String(el.value || '').slice(0, 4) : el.value; }, 'perfil-silencio'),
  'perfil.notas': el => cambiar(S => { S.perfil.notas = el.value.trim(); }, 'perfil-silencio'),
  // Versión libre: nombre y color de la persona (S.persona, js/nucleo/persona.js).
  'perfil.nombre': el => {
    const n = limpiarNombre(el.value);
    if (!n) { el.value = nombreDe(estado()); aviso('El nombre no puede quedar vacío.', 'error'); return; }
    cambiar(S => { if (S.persona) S.persona.nombre = n; }, 'perfil-silencio');
    el.value = n;
  },
  'perfil.color': el => {
    if (!colorValido(el.dataset.v)) return;
    marcarMuestra(el);
    cambiar(S => { if (S.persona) S.persona.color = el.dataset.v; }, 'persona');
  },
  'perfil.codigo': el => { cambiar(S => { S.ajustes.codigo = el.value.trim(); }, 'perfil-silencio'); aviso('Código guardado'); },
  'perfil.reintentarSinConexion': async () => {
    if (!await reintentarSinConexion()) aviso('No se ha podido: comprueba la conexión y vuelve a intentarlo', 'info');
  },
  'perfil.ajuste': el => cambiar(S => { S.ajustes[el.dataset.k] = el.checked; }, 'perfil-silencio'),
  'perfil.lesionDetalle': el => {
    const a4 = document.querySelector(`[data-a4="${el.id.replace('l-detalle-', '')}"]`);
    if (a4) a4.hidden = !(el.selectedOptions[0] && el.selectedOptions[0].dataset.irradia);
  },
  'perfil.lesionZona': el => document.querySelectorAll('[data-detalle]').forEach(c => { c.hidden = c.dataset.detalle !== el.value; }),
  'perfil.lesion': el => hojaLesion(el.dataset.id ? estado().perfil.lesiones.find(l => l.id === el.dataset.id) : null),
  'perfil.guardarLesion': el => {
    const datos = { tipo: ($('#l-tipo .chip[aria-pressed="true"]') || { dataset: { v: 'lesion' } }).dataset.v, zona: $('#l-zona').value, dolor: +$('#l-dolor').getAttribute('aria-valuenow'), desde: $('#l-desde').value, nota: $('#l-nota').value.trim(), activa: $('#l-activa') ? $('#l-activa').checked : true };
    const detalle = $(`#l-detalle-${datos.zona}`);
    if (detalle && detalle.value) datos.detalle = detalle.value;
    cambiar(S => {
      const l = el.dataset.id && S.perfil.lesiones.find(x => x.id === el.dataset.id);
      if (l) { Object.assign(l, datos); delete l.dolorRevisar; if (!datos.detalle) delete l.detalle; } else S.perfil.lesiones.push({ id: uid(), ...datos });
      S.dolor.push({ fecha: hoyISO(), zona: datos.zona, dolor: datos.dolor, momento: 'perfil' });
    }, 'perfil');
    cerrarHoja();
  },
  'perfil.borrarLesion': async el => {
    const l = estado().perfil.lesiones.find(x => x.id === el.dataset.id); if (!l) return;
    const zona = ZONAS[l.zona] ? ZONAS[l.zona].nombre : l.zona;
    if (!await confirmar(`¿Borrar la lesión de ${minus(zona)}? Si ya está curada, mejor desmarca «Sigue activa» para que el entrenador lo sepa.`, { si: 'Borrar lesión', peligro: true })) return;
    cambiar(S => { S.perfil.lesiones = S.perfil.lesiones.filter(l => l.id !== el.dataset.id); }, 'perfil');
  },
  'perfil.exportar': () => exportarCopia(),
  'perfil.compartir': () => exportarCopia({ forzarCompartir: true }),
  'perfil.importar': () => {
    const i = document.createElement('input'); i.type = 'file'; i.accept = 'application/json,.json';
    i.onchange = async () => {
      const f = i.files && i.files[0]; if (!f) return;
      let txt;
      try { txt = await f.text(); } catch { aviso('No he podido leer el archivo', 'error'); return; }
      const vieja = !esLibre() && esCopiaVieja(txt); // la versión libre no carga copias de la app anterior
      const pregunta = vieja
        ? `Es una copia de la app anterior: traeré lo de ${nombre(estado().dueño)} que aún no esté en este móvil. ¿Seguir?`
        : `Esto sustituye todos los datos de este móvil por los de la copia (lo de ahora queda apartado y puedes volver a ello).${avisoSustituyeApartado()} ¿Seguir?`;
      // Versión libre, en un móvil sin datos (la bienvenida): no hay nada que sustituir, no se pregunta.
      if ((!esLibre() || tieneDueño(estado())) && !await confirmar(pregunta, { si: 'Cargar copia' })) return;
      await cargarCopia(txt);
    };
    i.click();
  },
  'perfil.deshacerImportar': async () => {
    const a = infoAntesDeImportar(); if (!a) return;
    if (!await confirmar(`¿Volver a los datos que había antes de cargar la última copia (${fechaCorta(a.fecha)})? Lo de ahora queda apartado en su lugar.`, { si: 'Volver a ellos' })) return;
    try { deshacerImportar(); quitarMarcaDeCarga(); aviso('Has vuelto a los datos de antes'); } catch (e) { aviso(e.message, 'error'); }
  },
  'perfil.recuperarApartado': async () => {
    const a = infoApartado(); if (!a) return;
    if (!await confirmar(`¿Cambiar los datos de ahora por los apartados (${plural(+a.sesiones, 'sesión hecha', 'sesiones hechas')})? Lo de ahora queda apartado en su lugar y puedes volver a ello.`, { si: 'Recuperarlos' })) return;
    try { await recuperarApartado(); quitarMarcaDeCarga(); aviso('Has recuperado los datos apartados'); } catch (e) { aviso(e.message, 'error'); }
    pintar();
  },
  'perfil.descartarApartado': async () => {
    if (!await confirmar('¿Descartar los datos apartados? Ya no podrás recuperarlos.', { si: 'Descartar', peligro: true })) return;
    await descartarApartado(); pintar();
  },
  'perfil.descartarAntes': async () => {
    if (!await confirmar('¿Descartar los datos de antes de la última copia? Ya no podrás volver a ellos.', { si: 'Descartar', peligro: true })) return;
    descartarAntesDeImportar(); pintar();
  },
  'perfil.cambiarDueño': async () => {
    if (!await confirmar(TEXTO_CAMBIO_DUEÑO, { si: 'Cambiar' })) return;
    soltarDueño();
  },
  'perfil.sexoRevisado': el => { confirmarSexo(el.dataset.v); aviso('Gracias, apuntado'); },
  'perfil.rehacerMigracion': async () => {
    const S = estado();
    if (!await confirmar(`Se quitará lo traído de la app anterior de ${nombre(S.migracion.dueño)} y se traerá lo de ${nombre(S.dueño)}. ${QUEDA}`, { si: 'Seguir' })) return;
    cambiar(X => { migrarDeViejo(X.dueño); }, 'perfil');
    const r = resultadoMigracion();
    aviso(`He traído ${plural(r ? r.sesiones : 0, 'sesión', 'sesiones')} de la app anterior`);
  },
});

// Días por semana (selector ±): se guarda al momento.
alCambiarSelector({
  'perfil.dias': sel => cambiar(S => { S.perfil.disponibilidad.dias = Math.max(1, Math.min(7, +sel.dataset.valor)); }, 'perfil'),
  'perfil.lesionDolor': () => {}, // se lee al guardar la lesión
});

// Prueba de pintado de una copia (router.probarPantallas): todas las partes del perfil.
function probar() {
  const antes = grupoPerfil();
  try { for (const [k] of GRUPOS) { ponerGrupo(k); vista(); } } finally { ponerGrupo(antes); }
}
const montar = raiz => devolverFoco(raiz);
rutas({ perfil: { titulo: 'Perfil', vista, montar, probar } });
pestaña({ ruta: 'perfil', nombre: 'Perfil', icono: ICONOS.perfil, orden: 40 });
export { vista };
