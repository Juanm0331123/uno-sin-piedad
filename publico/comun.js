export const $ = (selector, raiz = document) => raiz.querySelector(selector);
export const $$ = (selector, raiz = document) => [...raiz.querySelectorAll(selector)];
export const plural = (n, uno, varios) => `${n} ${n === 1 ? uno : varios}`;
export const lista = (nombres) => new Intl.ListFormat('es').format(nombres);
export const dinero = (n) => `$${n.toLocaleString('es-CO', { useGrouping: 'always' })}`;
export const sinMovimiento = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const esperar = (ms) => new Promise((listo) => { setTimeout(listo, ms); });
export const azar = (a, b) => a + Math.random() * (b - a);

export function el(etiqueta, atributos = {}, ...hijos) {
  const nodo = document.createElement(etiqueta);
  for (const [clave, valor] of Object.entries(atributos)) {
    if (valor === false || valor == null) continue;
    if (clave.startsWith('on')) nodo.addEventListener(clave.slice(2), valor);
    else if (clave === 'clase') nodo.className = valor;
    else nodo.setAttribute(clave, valor === true ? '' : valor);
  }
  nodo.append(...hijos.flat().filter((h) => h != null && h !== false));
  return nodo;
}
export const poner = (nodo, ...hijos) => nodo.replaceChildren(...hijos.flat().filter((h) => h != null && h !== false));

export async function pedir(ruta, datos = {}) {
  let respuesta;
  try {
    respuesta = await fetch(ruta, { method: 'POST', headers: { 'content-type': 'application/json', 'x-uno': '1' }, body: JSON.stringify(datos) });
  } catch {
    throw new Error('No hay conexión con el PC del juego. Revisa que sigas en la misma red.');
  }
  const cuerpo = await respuesta.json().catch(() => ({}));
  if (!respuesta.ok) throw Object.assign(new Error(cuerpo.error ?? 'No se pudo. Intenta otra vez.'), { codigo: respuesta.status });
  return cuerpo;
}

export const rutaCarta = (clave) => `/cartas/${clave}.webp`;
export const imagenCarta = (id, clase = '') => el('img', { src: rutaCarta(id.split('.')[0]), alt: '', clase, draggable: 'false', width: 240, height: 360 });

// Botones que funcionan como lista de una sola opción, también con flechas.
export function opciones(caja, valores, alElegir) {
  caja.replaceChildren(...valores.map(([valor, texto]) => el('button', { type: 'button', role: 'radio', 'data-valor': String(valor), onclick: () => alElegir(valor) }, texto)));
}
export function elegir(caja, valor) {
  for (const b of caja.children) {
    const si = b.dataset.valor === String(valor);
    b.setAttribute('aria-checked', si);
    b.tabIndex = si ? 0 : -1;
  }
}
document.addEventListener('keydown', (ev) => {
  const salto = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[ev.key];
  if (!salto || ev.target.getAttribute?.('role') !== 'radio') return;
  ev.preventDefault();
  const hermanos = [...ev.target.parentElement.children].filter((b) => !b.disabled);
  const otro = hermanos[(hermanos.indexOf(ev.target) + salto + hermanos.length) % hermanos.length];
  otro.focus();
  otro.click();
});

// Un letrero que se borra solo.
export function avisador(nodo, ms = 3800) {
  let hasta;
  return (texto) => {
    clearTimeout(hasta);
    nodo.textContent = texto;
    nodo.hidden = false;
    hasta = setTimeout(() => { nodo.hidden = true; }, ms);
  };
}

// La barra de vida de los juegos de pelea: se vacía a medida que se llena la mano.
export const vida = (cuantas) => Math.max(0, 1 - cuantas / 25);
export const animo = (cuantas) => (cuantas >= 20 ? 'grave' : cuantas >= 13 ? 'tocado' : 'entero');

// Lo que hace cada carta, para quien no se sabe las reglas.
export const AYUDA = [
  ['azul-mas2', 'Toma 2 y toma 4', 'El siguiente toma y pierde el turno, o apila otra de tomar igual o mayor.'],
  ['negra-mas10', 'Toma 6 y toma 10', 'Escoges el color. También se apilan: el que no tenga con qué, se come la suma.'],
  ['negra-reversa4', 'Reversa toma 4', 'Cambia el sentido y le caen 4 al que venía detrás.'],
  ['negra-ruleta', 'Ruleta de color', 'El siguiente escoge un color y destapa cartas hasta que salga. Se queda con todas.'],
  ['amarillo-tira', 'Tira un color', 'Botas todas tus cartas de ese color.'],
  ['verde-todos', 'Salta a todos', 'Nadie juega: repites turno.'],
  ['rojo-7', 'El 7', 'Cambias tu mano con quien quieras. Es obligatorio.'],
  ['azul-0', 'El 0', 'Todas las manos pasan al vecino, en el sentido del juego.'],
  ['rojo-salta', 'Salta y reversa', 'Salta deja sin turno al siguiente. Reversa cambia el sentido.'],
  ['reves', 'Sin piedad', 'Si no tienes con qué jugar, tomas hasta que salga una que sirva. Con 25 cartas quedas por nocaut.'],
];
export const tablaAyuda = () => el('ul', { clase: 'ayuda-cartas' }, ...AYUDA.map(([carta, titulo, texto]) => el('li', {}, imagenCarta(carta), el('span', {}, el('b', {}, titulo), texto))));

// Los paneles se inclinan un poco hacia donde esté el cursor.
let ultimo = 0;
addEventListener('pointermove', (ev) => {
  if (ev.pointerType !== 'mouse' || ev.timeStamp - ultimo < 30 || sinMovimiento()) return;
  ultimo = ev.timeStamp;
  document.body.style.setProperty('--mx', (ev.clientX / innerWidth - .5).toFixed(3));
  document.body.style.setProperty('--my', (ev.clientY / innerHeight - .5).toFixed(3));
}, { passive: true });
