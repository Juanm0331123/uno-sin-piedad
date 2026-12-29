import { $, $$, avisador, dinero, el, elegir, imagenCarta, opciones, pedir, plural, poner } from '/comun.js';
import { leer } from '/cartas.js';
import { Chispas } from '/chispas.js';
import { Guia } from '/guia.js';
import { NOMBRE, Pelea } from '/pelea.js';
import { FRASES } from '/ritmo.js';
import { Sonido } from '/sonido.js';

const sonido = new Sonido(JSON.parse(localStorage.getItem('uno-sonido') ?? '{}'));
const chispas = new Chispas($('#chispas'));
const banda = avisador($('#banda'), 4500);
let e = null;
let red = null;
let bulla = 0;

const mandar = async (accion, datos) => { try { return await pedir(`/host/${accion}`, datos); } catch (error) { banda(error.message); return null; } };

// -- Sonido ----------------------------------------------------------------------

for (const boton of $$('[data-ajuste]')) {
  const cual = boton.dataset.ajuste;
  boton.setAttribute('aria-pressed', sonido.activos[cual]);
  boton.addEventListener('click', () => {
    sonido.ajustar(cual, !sonido.activos[cual]);
    boton.setAttribute('aria-pressed', sonido.activos[cual]);
    localStorage.setItem('uno-sonido', JSON.stringify(sonido.activos));
  });
}
for (const evento of ['pointerdown', 'keydown']) addEventListener(evento, () => { sonido.activar(); $('#sin-sonido')?.remove(); }, { capture: true });
addEventListener('click', () => { if (e?.estado === 'sala') setTimeout(() => sonido.decir('hola-0'), 500); }, { once: true });
$('#pantalla').addEventListener('click', () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}));

// -- La pelea ----------------------------------------------------------------------

const pelea = new Pelea({ raiz: $('#pelea'), chispas, sonido, todos: true, alCambiar: (m) => { if (m) { contar(m); $('#en-pausa').hidden = !m.pausada; $('#pausar').textContent = m.pausada ? 'Seguir' : 'Pausar'; } } });

new Guia({ dos: () => pelea.sonDos() }).mirarMesa(pelea);

// Un renglón que dice qué está pasando, para quien llega tarde a mirar.
function contar(m) {
  if (!pelea.quieta || m.fase === 'fin') { $('#cartel').textContent = ''; return; }
  const j = m.jugadores.find((x) => x.id === m.turno);
  if (!j) return;
  const cual = m.castigo ? `Le caen ${m.castigo.total} cartas a ${j.nombre}, si no tiene con qué apilar` : m.fase === 'ruleta' ? `${j.nombre} escoge color para la ruleta` : `Juega ${j.nombre}`;
  if ($('#cartel').textContent !== cual) { $('#cartel').textContent = cual; $('#cartel').style.animation = 'none'; void $('#cartel').offsetWidth; $('#cartel').style.animation = ''; }
}

let dormida = null;
setInterval(() => {
  const m = pelea.ultima;
  bulla = Math.max(0, bulla - .025);
  const tension = m && e?.estado === 'mano' ? Math.min(.2, (m.castigo?.total ?? 0) * .012 + (m.jugadores.some((j) => !j.fuera && j.cuantas === 1) ? .08 : 0)) : 0;
  sonido.murmullo(e?.estado === 'podio' ? .3 : e?.estado === 'mano' ? .06 + tension + bulla * .3 : .05);
  if (e?.estado !== 'mano' || !m || !pelea.quieta || m.pausada || !m.hasta) return;
  const falta = m.hasta - pelea.ahora();
  if (falta < 5000 && falta > 0 && dormida !== m.desde) { dormida = m.desde; if (!sonido.habla && e.tiempo >= 30) sonido.contar('dormido'); }
}, 250);

function reaccionar(lote) {
  for (const r of lote) {
    bulla = Math.min(1, bulla + .07);
    if (r.tipo === 'objeto') { if (e?.estado === 'mano') pelea.tirar(r); continue; }
    sonido.suena('pop');
    pelea.soltar(r, r.tipo === 'emoji' ? el('img', { src: `/emojis/${r.cual}.webp`, alt: '' }) : el('b', {}, FRASES[r.cual]));
  }
}

$('#pausar').addEventListener('click', () => mandar('pausar', { si: !pelea.ultima?.pausada }));
$('#a-sala').addEventListener('click', () => confirmar('¿Volver a la sala?', 'La pelea se corta aquí y nadie se lleva el cinturón. La gente y los pagos se quedan.', 'Volver a la sala', () => mandar('otra'), true));

// -- Sala ----------------------------------------------------------------------------

function prepararOpciones({ metas, tiempos }) {
  opciones($('#meta'), metas.map((n) => [n, n ? `A ${n.toLocaleString('es-CO')}` : 'Una mano']), (meta) => mandar('configurar', { meta }));
  opciones($('#tiempo'), tiempos.map((n) => [n, n ? `${n} s` : 'Libre']), (tiempo) => mandar('configurar', { tiempo }));
}

function pintarRedes() {
  red = e.redes.find((r) => r.url === red?.url) ?? e.redes[0];
  if (!red) { $('#direccion').textContent = 'Este PC no está en ninguna red'; return; }
  const corta = (url) => url.replace(/^https?:\/\//, '');
  if ($('#qr').dataset.url !== red.url) { $('#qr').dataset.url = red.url; $('#qr').src = `/qr.svg?url=${encodeURIComponent(red.url)}`; }
  $('#direccion').textContent = corta(red.url);
  $('#redes').hidden = e.redes.length < 2;
  poner($('#redes'), e.redes.map((r) => el('button', { type: 'button', 'aria-pressed': String(r.url === red.url), onclick: () => { red = r; pintarRedes(); } }, r.nombre, el('span', {}, corta(r.url)))));
  $('#ayuda-red').textContent = red.internet ? 'Apunta la cámara al código. Sirve desde cualquier red.' : e.redes.length > 1 ? 'Apunta la cámara al código. Si no carga, prueba con la otra dirección.' : 'Apunta la cámara al código. Hay que estar en la misma red de este PC.';
}
$('#copiar').addEventListener('click', async () => {
  const texto = ['¡A jugar Sin Piedad! Entra por la dirección de tu red:', ...e.redes.map((r) => `${r.nombre}: ${r.url}`)].join('\n');
  try { await navigator.clipboard.writeText(texto); banda('Enlaces copiados.'); } catch { banda(e.redes.map((r) => r.url).join('   ')); }
});

// Medido con miles de manos simuladas.
const MINUTOS = { 2: 4, 3: 8, 4: 11, 5: 13, 6: 16, 7: 18, 8: 20, 9: 22, 10: 23, 11: 24, 12: 25 };
function describir() {
  const n = e.inscritos;
  if (n < 2) return 'Pueden pelear de 2 a 12 personas. Los demás animan desde la tribuna.';
  if (n > e.tope) return `Al ring suben ${e.tope}. Pide a ${plural(n - e.tope, 'persona', 'personas')} que pase a la tribuna.`;
  const m = MINUTOS[n];
  if (!e.meta) return `Una sola mano, de unos ${m} minutos. Quien gane se lleva el cinturón.`;
  return `Varias manos de unos ${m} minutos. El primero que sume ${e.meta.toLocaleString('es-CO')} puntos se lleva el cinturón.`;
}

function pintarSala() {
  pintarRedes();
  $('#t-gente').textContent = !e.personas.length ? 'Quién pelea' : e.valor ? 'Marca quién pagó' : plural(e.inscritos, 'pelea', 'pelean');
  $('#casa').hidden = e.valor > 0;
  poner($('#gente'), e.personas.length ? e.personas.map((p) => el('li', { clase: p.viva ? '' : 'fuera' },
    el('button', { type: 'button', clase: 'persona', onclick: () => sobrePersona(p) }, el('b', {}, p.nombre), el('small', {}, e.valor ? '' : p.liberado ? 'puesto libre' : p.casa ? 'de la casa' : !p.viva ? 'ausente' : p.ver ? 'solo mira' : p.cinturones ? plural(p.cinturones, 'cinturón', 'cinturones') : '')),
    e.valor > 0 && el('button', { type: 'button', clase: 'pago', 'aria-pressed': String(p.pagado), 'aria-label': `${p.nombre} pagó`, title: 'Pagó', onclick: () => mandar('pagar', { id: p.id, pagado: !p.pagado }) }))) : el('li', { clase: 'nadie' }, 'Apunten la cámara al código para entrar.'));
  $('#pozo').hidden = !e.valor;
  poner($('#pozo'), el('span', {}, `Bolsa de ${plural(e.personas.filter((p) => p.pagado).length, 'pago', 'pagos')}`), el('span', {}, dinero(e.pozo)));
  elegir($('#meta'), e.meta);
  elegir($('#tiempo'), e.tiempo);
  if (document.activeElement !== $('#valor')) $('#valor').value = e.valor ? dinero(e.valor) : '';
  $('#plan').textContent = describir();
  const listo = e.inscritos >= 2 && e.inscritos <= e.tope;
  $('#empezar').disabled = !listo;
  $('#empezar').textContent = listo ? `Que suene la campana (${e.inscritos})` : e.inscritos > e.tope ? `Caben ${e.tope} en el ring` : e.valor ? 'Marca al menos 2 pagos' : 'Faltan peleadores';
}
$('#valor').addEventListener('change', async (ev) => {
  await mandar('configurar', { valor: Number(ev.target.value.replace(/\D/g, '')) });
  ev.target.blur();
  if (e) $('#valor').value = e.valor ? dinero(e.valor) : '';
});
$('#valor').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') ev.target.blur(); });
$('#casa').addEventListener('click', () => mandar('casa'));
$('#empezar').addEventListener('click', () => {
  const faltan = e.valor ? e.personas.filter((p) => !p.pagado && !p.ver && !p.casa).length : 0;
  if (faltan) confirmar(plural(faltan, 'persona no ha pagado', 'personas no han pagado'), 'Entran a la tribuna: ven y animan, pero no pelean por esta bolsa.', 'Empezar así', () => mandar('empezar'));
  else mandar('empezar');
});
$('#seguir').addEventListener('click', () => mandar('seguir'));
$('#otra').addEventListener('click', () => mandar('otra'));
$('#reiniciar').addEventListener('click', () => confirmar('¿Reiniciar todo?', 'Salen todas las personas, se borran los pagos y los cinturones, y la velada empieza de cero.', 'Reiniciar todo', () => mandar('reiniciar'), true));

function dialogo(...hijos) { poner($('#dialogo-cuerpo'), hijos); $('#dialogo').showModal(); }
function confirmar(titulo, texto, boton, hacer, peligro = false) {
  dialogo(el('h2', {}, titulo), el('p', {}, texto), el('div', { clase: 'botones' }, el('button', { clase: 'boton' }, 'Cancelar'), el('button', { clase: `boton ${peligro ? 'peligro' : ''}`, onclick: hacer }, boton)));
}
function sobrePersona(p) {
  dialogo(el('h2', {}, p.nombre), el('p', {}, p.casa ? 'Es un peleador de la casa: juega solo.' : 'Si cambió de celular, libera su puesto y que entre con el mismo nombre desde el aparato nuevo.'),
    el('div', { clase: 'botones' }, el('button', { clase: 'boton' }, 'Volver'), !p.casa && el('button', { clase: 'boton', onclick: () => mandar('liberar', { id: p.id }) }, p.liberado ? 'Ya no liberar' : 'Liberar su puesto'), el('button', { clase: 'boton peligro', onclick: () => mandar('quitar', { id: p.id }) }, 'Quitar')));
}

// -- Cierre y podio --------------------------------------------------------------------

function filas(tabla) {
  return tabla.map((t, i) => el('li', { clase: t.gano ? 'gano' : '', style: `--i:${i}` }, el('span', { clase: 'puesto' }, String(i + 1)), el('span', { clase: 'quien' }, t.nombre),
    el('span', { clase: 'le-quedo' }, t.gano ? 'Ganó la mano' : t.fuera ? el('span', { clase: 'ko' }, 'Nocaut') : t.cartas.map((c) => imagenCarta(c))),
    el('span', { clase: 'total' }, e.meta ? t.puntos.toLocaleString('es-CO') : t.gano ? '' : t.fuera ? '250' : String(t.suma), el('small', {}, e.meta ? 'puntos' : t.gano ? '' : 'en contra'))));
}
function pintarTabla(caja, tabla, marca) {
  if (caja.dataset.marca === marca) return;
  caja.dataset.marca = marca;
  caja.style.setProperty('--fila', tabla.length > 8 ? '2.6rem' : '3.3rem');
  poner(caja, filas(tabla));
}
function pintarCierre() {
  const gano = e.tabla.find((t) => t.gano);
  $('#t-cierre').textContent = `${gano?.nombre ?? 'Alguien'} ganó la mano ${e.mano}`;
  pintarTabla($('#tabla'), e.tabla, `${e.mano}`);
}
function pintarPodio() {
  const { podio } = e;
  $('#t-podio').textContent = podio.nombre;
  $('#p-podio').textContent = podio.premio ? `Se lleva el cinturón y ${dinero(podio.premio)}` : e.meta ? `Campeón de la velada, con ${podio.puntos.toLocaleString('es-CO')} puntos` : 'Se lleva el cinturón de la velada';
  $('#final').parentElement.classList.toggle('muchos', podio.tabla.length > 6);
  const caja = $('#final');
  if (caja.dataset.marca !== `${podio.id}${e.cinturones.length}`) { caja.dataset.marca = `${podio.id}${e.cinturones.length}`; poner(caja, filas(podio.tabla)); }
  poner($('#historia'), e.cinturones.slice().reverse().map((c) => el('li', {}, c.nombre, el('small', {}, c.premio ? dinero(c.premio) : `entre ${c.personas}`))));
}
setInterval(() => {
  if (e?.estado === 'cierre' && e.hasta) $('#seguir').textContent = `Siguiente mano (${Math.max(0, Math.ceil((e.hasta - e.desfase - Date.now()) / 1000))})`;
}, 200);

// -- Todo junto --------------------------------------------------------------------------

function pintar() {
  document.body.dataset.estado = e.estado;
  for (const id of ['sala', 'mano', 'cierre', 'podio']) $(`#${id}`).hidden = e.estado !== id;
  $('#momento').textContent = e.estado === 'mano' ? (e.meta ? `Mano ${e.mano}, a ${e.meta.toLocaleString('es-CO')} puntos` : 'Por el cinturón') : '';
  $('#pausar').hidden = e.estado !== 'mano';
  $('#a-sala').hidden = !['mano', 'cierre'].includes(e.estado);
  $('#reiniciar').hidden = e.estado === 'mano';
  if (e.estado === 'sala') { pelea.olvidar(); pelea.luz(null); pintarSala(); }
  if (e.estado === 'cierre') pintarCierre();
  if (e.estado === 'podio') pintarPodio();
  if (e.estado !== 'mano') $('#cartel').textContent = '';
  pelea.enModo(e.estado === 'mano' ? 'juego' : e.estado);
  ponerCinturon();
}

// En 3D el cinturón gira de verdad, justo donde iría la imagen.
function ponerCinturon() {
  const caja = e?.estado === 'podio' && pelea.ring.hondo ? $('.campeon img').getBoundingClientRect() : null;
  pelea.ring.cartel?.cinturon(caja);
}
pelea.alMedir = () => setTimeout(ponerCinturon, 60);

let rondaLuces = null;
function novedades(antes) {
  sonido.ambiente({ sala: 'sala', mano: 'juego', cierre: 'cierre', podio: 'podio' }[e.estado]);
  clearInterval(rondaLuces);
  // En la sala y en el podio las luces de la arena van cambiando solas.
  if (e.estado === 'sala' || e.estado === 'podio') { let i = 0; rondaLuces = setInterval(() => pelea.luz([null, 'rojo', 'amarillo', 'verde', 'azul'][(i = (i + 1) % 5)]), e.estado === 'sala' ? 4200 : 1500); }
  if (!antes) return;
  if (e.personas.length > antes.personas.length) sonido.suena('entra');
  if (e.personas.filter((p) => p.pagado).length > antes.personas.filter((p) => p.pagado).length) sonido.suena('caja');
  if (e.estado === antes.estado) return;
  if (e.estado === 'cierre') { sonido.suena('campana'); sonido.decir(sonido.escoger('cierre'), 1.2); }
  if (e.estado === 'podio') {
    sonido.suena('victoria');
    if (!pelea.ring.papelillo(320)) chispas.papelillo(260);
    sonido.decir(sonido.escoger('cinturon'), 1.6);
    for (let i = 0; i < 6; i++) setTimeout(() => chispas.volador(innerWidth * (.08 + Math.random() * .5), innerHeight * (.1 + Math.random() * .4)), 500 + i * 520);
  }
}

const canal = new EventSource('/host/eventos');
canal.addEventListener('catalogo', (ev) => prepararOpciones(JSON.parse(ev.data)));
canal.addEventListener('estado', (ev) => {
  const antes = e;
  e = JSON.parse(ev.data);
  e.desfase = e.ahora - Date.now();
  $('#corte').hidden = true;
  if (!antes || antes.estado !== e.estado || antes.mano !== e.mano) novedades(antes);
  else if (e.personas.length !== antes.personas.length || e.pozo !== antes.pozo) novedades(antes);
  pintar();
});
canal.addEventListener('mesa', (ev) => { if (e && !['sala'].includes(e.estado)) pelea.recibir(JSON.parse(ev.data)); });
canal.addEventListener('bulla', (ev) => reaccionar(JSON.parse(ev.data)));
canal.addEventListener('error', () => { if (e) $('#corte').hidden = false; });
pelea.ring.luz(null, true);
pelea.profundizar();
