import { $, $$, avisador, dinero, el, imagenCarta, lista, pedir, plural, poner, tablaAyuda } from '/comun.js';
import { leer } from '/cartas.js';
import { Chispas } from '/chispas.js';
import { Guia } from '/guia.js';
import { Mano } from '/mano.js';
import { NOMBRE, Pelea } from '/pelea.js';
import { EMOJIS, FRASES, GRACIA_UNO, OBJETOS } from '/ritmo.js';
import { Sonido } from '/sonido.js';

const memoria = {
  get clave() { return localStorage.getItem('uno-clave'); },
  set clave(v) { v ? localStorage.setItem('uno-clave', v) : localStorage.removeItem('uno-clave'); },
};
// El narrador y la música salen del PC del host; aquí solo suena la mesa.
const sonido = new Sonido({ efectos: localStorage.getItem('uno-efectos') !== 'no', voz: false, musica: false });
const chispas = new Chispas($('#chispas'));
const avisar = avisador($('#aviso'), 3200);

let e = null;
let canal = null;
let enviando = false;
let pide = null;
let apunta = null;
let abierta = false;
let miTurno = false;
let activo = false;

const accion = (nombre, datos) => pedir(`/api/${nombre}`, { clave: memoria.clave, ...datos });
const intentar = async (nombre, datos) => { try { return await accion(nombre, datos); } catch (error) { avisar(error.message); return null; } };
// El navegador solo deja vibrar después del primer toque.
const vibrar = (ritmo) => { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(ritmo); };

// -- Entrada ---------------------------------------------------------------------

function mostrarEntrada(texto = '') {
  canal?.close();
  canal = null;
  e = null;
  memoria.clave = null;
  pelea.olvidar();
  pelea.luz(null);
  pelea.enModo('sala');
  for (const id of ['cabeza', 'espera', 'juego', 'animar', 'bulla', 'corte', 'colores']) $(`#${id}`).hidden = true;
  $('#entrada').hidden = false;
  document.body.dataset.estado = 'entrada';
  $('#error').textContent = texto;
  $('#nombre').value = localStorage.getItem('uno-nombre') ?? '';
}
$('#formulario').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const nombre = $('#nombre').value;
  try {
    const { clave } = await pedir('/api/entrar', { nombre });
    memoria.clave = clave;
    localStorage.setItem('uno-nombre', nombre.trim());
    $('#nombre').blur();
    conectar();
  } catch (error) {
    $('#error').textContent = error.message;
    $('#nombre').focus();
  }
});

// Sin HTTPS el navegador no deja usar Wake Lock; un video mudo en bucle mantiene la pantalla encendida.
const video = el('video', { src: '/despierto.mp4', loop: true, playsinline: true, 'aria-hidden': 'true', tabindex: '-1', style: 'position:fixed;width:1px;height:1px;opacity:.01;pointer-events:none' });
document.body.append(video);
const despertar = () => { sonido.activar(); if (e && matchMedia('(pointer: coarse)').matches && video.paused) video.play().catch(() => {}); };
for (const evento of ['pointerup', 'keydown']) addEventListener(evento, despertar, { capture: true });

const pintarSonido = () => $('#sonido').setAttribute('aria-pressed', sonido.activos.efectos);
pintarSonido();
$('#sonido').addEventListener('click', () => {
  sonido.ajustar('efectos', !sonido.activos.efectos);
  localStorage.setItem('uno-efectos', sonido.activos.efectos ? 'si' : 'no');
  pintarSonido();
});
$('#lista-reglas').append(tablaAyuda());
$('#ayuda').addEventListener('click', () => $('#reglas').showModal());

// -- La mano y el ring ----------------------------------------------------------------

const mano = new Mano($('#mano'), { alJugar: (id, no) => (no ? noSirve(id) : jugar(id)), alAlzar: (id) => { if (id) sonido.suena('toque'); explicar(id); } });
const pelea = new Pelea({
  raiz: $('#pelea'), chispas, sonido, mano,
  yo: () => (soyDeLaMesa() ? e.yo.id : null),
  alTocar: tocarRival,
  alContar: (id, c, fuera) => { if (id === e?.yo.id) pintarPeligro(c, fuera); },
  alCambiar: () => pintarTurno(),
});
const guia = new Guia({ dos: () => pelea.sonDos() });
guia.mirarMesa(pelea);
// Con el dedo, la guía se queda un momento después de soltar la carta.
function explicar(id) {
  if (!id) return guia.quitar(conDedo ? 3500 : 0);
  const no = miTurno && mano.sirven && !mano.sirven.has(id);
  return guia.mostrar(id, mano.cajaDe(id), no ? `Ahora no sirve. ${porQueNo()}` : '');
}
let conDedo = false;
addEventListener('pointerdown', (ev) => { conDedo = ev.pointerType !== 'mouse'; }, true);
const soyDeLaMesa = () => Boolean(e && pelea?.ultima?.jugadores.some((j) => j.id === e.yo.id));

function noSirve(id) {
  sonido.suena('falla');
  vibrar(30);
  const m = pelea.ultima, y = m?.yo;
  if (!m || m.turno !== e.yo.id || !pelea.quieta) return avisar(m?.turno && m.turno !== e.yo.id ? `Le toca a ${pelea.nombre(m.turno)}.` : 'Espera un segundo.');
  return avisar(porQueNo());
}
function porQueNo() {
  const m = pelea.ultima;
  if (m.yo.forzada) return 'Tienes que jugar la carta que acabas de tomar.';
  if (m.castigo) return `Para apilar necesitas una de +${m.castigo.valor} o más.`;
  const c = leer(m.tiradas.at(-1));
  return `Tiene que ser ${NOMBRE[m.color].toLowerCase()}${c.numero != null ? `, un ${c.numero}` : c.comodin ? '' : ' o la misma acción'}, o una carta negra.`;
}

async function enviar(nombre, datos) {
  if (enviando) return;
  enviando = true;
  guia.quitar();
  mano.permitir(null);
  const listo = await intentar(nombre, datos);
  enviando = false;
  if (!listo) pintarTurno();
}

function jugar(id) {
  if (enviando || !miTurno) return;
  const c = leer(id), otros = pelea.ultima.jugadores.filter((j) => j.id !== e.yo.id && !j.fuera), quedan = mano.cartas.length - 1;
  if (c.comodin && c.tipo !== 'ruleta' && quedan) return pedirColor((color) => enviar('jugar', { carta: id, color }), true);
  if (c.numero === 7 && quedan && otros.length > 1) {
    pide = id;
    apuntar(true);
    return pintarTurno();
  }
  return enviar('jugar', { carta: id, ...(c.comodin && { color: colorComun(id) }), ...(c.numero === 7 && { con: otros[0].id }) });
}
// Cuando el color ya no importa, manda el que más tenga.
function colorComun(id) {
  const cuenta = {};
  for (const x of mano.cartas) if (x !== id && !leer(x).comodin) cuenta[leer(x).color] = (cuenta[leer(x).color] ?? 0) + 1;
  return Object.entries(cuenta).sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'rojo';
}

function pedirColor(hacer, conSalida) {
  guia.quitar();
  $('#colores').hidden = false;
  $('#sin-color').hidden = !conSalida;
  $('#t-colores').textContent = conSalida ? 'Escoge el color' : 'La ruleta: escoge un color';
  for (const b of $$('.gajos button')) b.onclick = () => { cerrarColor(); sonido.suena('toque'); vibrar(15); hacer(b.dataset.color); };
  $('.gajos button').focus({ preventScroll: true });
}
const cerrarColor = () => { $('#colores').hidden = true; };
$('#sin-color').addEventListener('click', cerrarColor);
addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { if (!$('#sin-color').hidden) cerrarColor(); soltarPedido(); } });

function apuntar(si) { $('#pelea').classList.toggle('escogiendo', si); }
function soltarPedido() { if (!pide && !apunta) return; pide = null; apunta = null; apuntar(false); pintarBulla(); pintarTurno(); }

function tocarRival(id) {
  if (pide) { const carta = pide; pide = null; apuntar(false); vibrar(15); return enviar('jugar', { carta, con: id }); }
  if (apunta) return tirar(apunta, id);
  return undefined;
}

// -- Mi turno ----------------------------------------------------------------------------

const boton = (texto, clase, hacer) => el('button', { type: 'button', clase: `boton ${clase}`, onclick: hacer }, texto);

function pintarTurno() {
  const m = pelea.ultima, y = m?.yo;
  if (!e || e.estado !== 'mano' || !m) { miTurno = false; return; }
  const juego = Boolean(y && soyActivo() && m.fase !== 'fin'), quieta = pelea.quieta, toca = juego && m.turno === e.yo.id && quieta && !m.pausada;
  if (activo !== soyActivo()) { activo = soyActivo(); if (!activo) abierta = false; pintarBulla(); pintarCabeza(); }
  document.body.classList.toggle('sin-mano', !juego);
  mano.sinCartas = !juego;
  if (toca && !miTurno && !enviando) { sonido.suena('turno'); vibrar([30, 50, 30]); }
  miTurno = toca && !enviando;
  document.body.classList.toggle('mi-turno', miTurno);
  if (!toca) { cerrarColor(); if (pide) { pide = null; apuntar(false); } }
  mano.permitir(miTurno && ['turno', 'forzada'].includes(m.fase) ? y.jugables : null);
  if (miTurno && m.fase === 'ruleta' && $('#colores').hidden) pedirColor((color) => enviar('color', { color }), false);
  if (miTurno && y.forzada && leer(y.forzada).comodin && leer(y.forzada).tipo !== 'ruleta' && $('#colores').hidden && mano.cartas.length > 1) pedirColor((color) => enviar('jugar', { carta: y.forzada, color }), true);

  const quien = pelea.nombre(m.turno), sin = miTurno && y.toma;
  let dice = '';
  if (m.pausada) dice = 'El host puso pausa';
  else if (m.fase === 'fin' || !quieta) dice = '';
  else if (pide) dice = 'Toca a quien le quieres quitar la mano';
  else if (miTurno) dice = m.fase === 'ruleta' ? '' : m.castigo ? (y.jugables.length ? `¡Te cae +${m.castigo.total}! Apila o toma` : `¡Te cae +${m.castigo.total}!`) : y.forzada ? 'Salió una que sirve: juégala' : sin ? 'No tienes con qué jugar' : 'Te toca';
  else if (juego && m.turno !== e.yo.id) dice = m.fase === 'ruleta' ? `${quien} escoge el color` : `Juega ${quien}`;
  else if (!juego) dice = m.fase === 'ruleta' ? `${quien} escoge el color` : `Juega ${quien}`;
  $('#estado').textContent = dice;

  const van = [];
  if (pide) van.push(['no', () => boton('Mejor otra carta', '', soltarPedido)]);
  else if (miTurno && y.toma) van.push([`toma${m.castigo?.total ?? ''}`, () => boton(m.castigo ? `Tomar ${m.castigo.total}` : 'Tomar hasta que salga', 'toma', () => enviar('tomar'))]);
  const deboYo = juego && m.jugadores.find((j) => j.id === e.yo.id)?.debe;
  if (juego && (deboYo || (miTurno && y.avisa))) van.push([deboYo ? 'uno!' : 'uno', () => boton('¡Uno!', `grito-uno ${deboYo ? 'urge' : ''}`, () => { vibrar(40); intentar('uno'); })]);
  if (juego && m.jugadores.find((j) => j.id === e.yo.id)?.solo) van.push(['volver', () => boton('Ya volví', '', () => intentar('volver'))]);
  if (juego && y.avisado) van.push(['avisado', () => el('span', { clase: 'dice' }, 'Ya avisaste')]);
  if (juego) for (const j of m.jugadores) if (j.debe && j.id !== e.yo.id) van.push([`p${j.id}`, () => {
    const b = boton(`¡Pillar a ${j.nombre}!`, 'pilla', () => { vibrar(40); intentar('pillar', { a: j.id }); }), falta = j.debe + GRACIA_UNO - pelea.ahora();
    if (falta > 0) { b.disabled = true; setTimeout(() => { b.disabled = false; }, falta); }
    return b;
  }]);
  const caja = $('#acciones'), marca = van.map((v) => v[0]).join('|');
  if (caja.dataset.marca !== marca) { caja.dataset.marca = marca; poner(caja, van.map((v) => v[1]())); }
}

let ultimoTic = 0;
setInterval(() => {
  const m = pelea.ultima, falta = miTurno && m?.hasta ? Math.ceil((m.hasta - pelea.ahora()) / 1000) : 99;
  document.body.classList.toggle('apura', falta <= 5);
  if (falta <= 5 && falta > 0 && falta !== ultimoTic) { sonido.suena('apura'); vibrar(20); }
  ultimoTic = falta;
}, 200);

function pintarPeligro(c, fuera) {
  const caja = $('#peligro');
  caja.classList.toggle('va', !fuera && c >= 13);
  caja.classList.toggle('grave', c >= 20);
  caja.firstElementChild.style.width = `${Math.min(100, c / 25 * 100)}%`;
  caja.lastElementChild.textContent = `${c} de 25`;
}

// -- Animar --------------------------------------------------------------------------------

const abrirBulla = (si) => { abierta = si; pintarBulla(); };
$('#animar').addEventListener('click', () => { apunta = null; apuntar(false); abrirBulla(!abierta); });
addEventListener('pointerdown', (ev) => { if (abierta && soyActivo() && !ev.target.closest('#bulla, #animar')) abrirBulla(false); });
// Cuenta lo que ya se vio en pantalla: la tribuna se abre después del golpe, no antes.
const soyActivo = () => e?.estado === 'mano' && soyDeLaMesa() && !pelea.v.fuera.has(e.yo.id);

poner($('#emojis'), EMOJIS.map((x) => el('button', { type: 'button', 'aria-label': 'Mandar emoji', onclick: () => { vibrar(10); intentar('reaccionar', { tipo: 'emoji', cual: x }); } }, el('img', { src: `/emojis/${x}.webp`, alt: '' }))));
poner($('#frases'), FRASES.map((x, i) => el('button', { type: 'button', onclick: () => { vibrar(10); intentar('reaccionar', { tipo: 'frase', cual: i }); if (soyActivo()) abrirBulla(false); } }, x)));
poner($('#objetos'), OBJETOS.map((x) => el('button', { type: 'button', 'data-cual': x.clave, 'aria-pressed': 'false', onclick: () => (x.atodos ? tirar(x.clave) : apuntarle(x.clave)) }, el('img', { src: `/objetos/${x.clave}.webp`, alt: '' }), x.nombre)));

function apuntarle(cual) {
  apunta = apunta === cual ? null : cual;
  apuntar(Boolean(apunta));
  if (apunta) avisar('Toca a quién se lo tiras.');
  if (apunta && soyActivo()) abierta = false;
  pintarBulla();
}
async function tirar(cual, para) {
  apunta = null;
  apuntar(false);
  vibrar(20);
  const listo = await intentar('reaccionar', { tipo: 'objeto', cual, para });
  if (listo) { for (const b of $$('#objetos button')) b.disabled = true; setTimeout(() => { for (const b of $$('#objetos button')) b.disabled = false; }, 3500); }
  pintarBulla();
}
function pintarBulla() {
  const hay = Boolean(e), mira = hay && e.estado === 'mano' && !soyActivo();
  $('#animar').hidden = !hay || mira;
  $('#bulla').hidden = !hay || !(mira || abierta);
  $('#animar').setAttribute('aria-expanded', String(abierta));
  $('#objetos').hidden = e?.estado !== 'mano';
  for (const b of $$('#objetos button')) b.setAttribute('aria-pressed', String(b.dataset.cual === apunta));
}

function reaccionar(lote) {
  for (const r of lote) {
    if (r.tipo === 'objeto') { if (e?.estado === 'mano') { pelea.tirar(r); if (r.para === e.yo.id) vibrar([60, 30, 60]); } continue; }
    sonido.suena('pop');
    pelea.soltar(r, r.tipo === 'emoji' ? el('img', { src: `/emojis/${r.cual}.webp`, alt: '' }) : el('b', {}, FRASES[r.cual]));
  }
}

// -- Sala, cierre y podio --------------------------------------------------------------------

const franja = (texto) => el('h2', { clase: 'franja' }, texto);
function tablaCorta(tabla) {
  return el('ol', { clase: 'tabla' }, tabla.map((t, i) => el('li', { clase: t.id === e.yo.id ? 'yo' : '' }, String(i + 1), el('span', {}, t.nombre), el('small', {}, e.meta ? `${t.puntos.toLocaleString('es-CO')} puntos` : t.gano ? 'ganó' : t.fuera ? 'nocaut' : plural(t.cartas.length, 'carta', 'cartas')))));
}
function pintarHoja() {
  const { estado, yo } = e, caja = $('#hoja'), hay = estado !== 'mano' || (!soyDeLaMesa() && !pelea.ultima);
  $('#espera').hidden = !hay;
  if (!hay) { caja.dataset.marca = ''; return; }
  const marca = JSON.stringify([estado, e.mano, yo, e.valor, e.meta, estado === 'sala' ? e.personas.map((p) => [p.id, p.ver, p.pagado]) : null, e.podio?.id]);
  if (caja.dataset.marca === marca) return;
  caja.dataset.marca = marca;
  if (estado === 'sala') {
    const falta = e.valor > 0 && !yo.pagado;
    poner(caja, franja(yo.ver ? 'Miras desde la tribuna' : falta ? 'Falta tu inscripción' : '¡Listo para pelear!'), el('div', { clase: 'cuerpo' },
      el('p', {}, yo.ver ? 'Puedes animar, mandar emojis y tirar cosas al ring.' : falta ? `Págale ${dinero(e.valor)} al host. Cuando te marque, quedas adentro.` : 'Espera a que el host haga sonar la campana. Gana quien se quede sin cartas; con 25 en la mano quedas por nocaut.'),
      el('ul', { clase: 'nombres' }, e.personas.map((p) => el('li', { clase: `${p.id === yo.id ? 'yo' : ''} ${p.ver || (e.valor && !p.pagado) ? 'no' : ''}` }, p.nombre))),
      !yo.pagado && el('button', { type: 'button', clase: 'boton', onclick: () => intentar('ver', { si: !yo.ver }) }, yo.ver ? 'Quiero pelear' : 'Prefiero solo mirar')));
  } else if (estado === 'cierre') {
    const gano = e.tabla.find((t) => t.gano);
    poner(caja, franja(gano?.id === yo.id ? '¡Ganaste la mano!' : `Ganó ${gano?.nombre ?? 'alguien'}`), el('div', { clase: 'cuerpo' }, tablaCorta(e.tabla), el('p', {}, `La pelea es a ${e.meta.toLocaleString('es-CO')} puntos. Ya viene la otra mano.`)));
  } else if (estado === 'podio') {
    const { podio } = e, soy = podio.id === yo.id;
    poner(caja, franja(soy ? '¡El cinturón es tuyo!' : `Campeón: ${podio.nombre}`), el('div', { clase: 'cuerpo' }, el('img', { clase: 'cinturon', src: '/ring/cinturon.webp', alt: '', width: 1100, height: 550 }), podio.premio > 0 && el('p', {}, soy ? `Te llevas ${dinero(podio.premio)}.` : `Se lleva ${dinero(podio.premio)}.`), tablaCorta(podio.tabla)));
  } else poner(caja, franja('Ya están peleando'), el('div', { clase: 'cuerpo' }, el('p', {}, 'Entras en la mano siguiente.')));
}

// -- Todo junto --------------------------------------------------------------------------------

function pintar() {
  const enRing = e.estado === 'mano';
  document.body.dataset.estado = e.estado;
  $('#entrada').hidden = true;
  $('#cabeza').hidden = false;
  $('#juego').hidden = !enRing;
  pintarCabeza();
  if (e.estado === 'sala') { pelea.olvidar(); pelea.luz(null); mano.poner([]); }
  pelea.enModo(e.estado === 'mano' ? 'juego' : e.estado);
  if (!enRing) { cerrarColor(); document.body.classList.remove('mi-turno', 'apura'); miTurno = false; }
  pintarHoja();
  pintarBulla();
  pintarTurno();
}
function pintarCabeza() {
  const enRing = e.estado === 'mano';
  $('#titulo').textContent = e.yo.nombre;
  const puntos = e.personas.find((p) => p.id === e.yo.id)?.puntos ?? 0;
  $('#pie').textContent = enRing ? (e.meta ? `Mano ${e.mano}, llevas ${puntos.toLocaleString('es-CO')} puntos` : soyActivo() ? 'Por el cinturón' : soyDeLaMesa() ? 'Nocaut: ahora a animar' : 'En la tribuna') : e.estado === 'sala' && e.meta ? `Pelea a ${e.meta.toLocaleString('es-CO')} puntos` : '';
}
function novedades(antes) {
  if (!antes || antes.estado === e.estado) return;
  abierta = false;
  if (e.estado === 'podio' && e.podio.id === e.yo.id) { sonido.suena('victoria'); if (!pelea.ring.papelillo(220)) chispas.papelillo(200); vibrar([100, 80, 100, 80, 300]); }
}

function conectar() {
  canal?.close();
  canal = new EventSource(`/eventos?clave=${encodeURIComponent(memoria.clave)}`);
  canal.addEventListener('estado', (ev) => {
    const antes = e;
    e = JSON.parse(ev.data);
    $('#corte').hidden = true;
    novedades(antes);
    pintar();
  });
  canal.addEventListener('mesa', (ev) => {
    if (!e || e.estado === 'sala') return;
    const m = JSON.parse(ev.data), juego = m.jugadores.some((j) => j.id === e.yo.id), nueva = m.marca !== pelea.marca;
    pelea.todos = !juego;
    pelea.recibir(m);
    if (nueva) { pintarHoja(); pintarBulla(); pintarCabeza(); }
    pintarTurno();
  });
  canal.addEventListener('bulla', (ev) => reaccionar(JSON.parse(ev.data)));
  canal.addEventListener('fuera', () => mostrarEntrada('El host reinició la velada o te pasaste a otro aparato. Entra de nuevo.'));
  canal.addEventListener('error', () => {
    if (e) $('#corte').hidden = false;
    if (canal?.readyState === EventSource.CLOSED) setTimeout(() => { if (memoria.clave && canal?.readyState === EventSource.CLOSED) conectar(); }, 2000);
  });
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (memoria.clave) conectar();
  despertar();
});

pelea.luz(null);
pelea.ring.luz(null, true);
pelea.profundizar();
if (memoria.clave) conectar();
else mostrarEntrada();
