import { ordenar } from '/cartas.js';
import { azar, el, imagenCarta } from '/comun.js';

// La mano de quien juega. Se toca una carta y sale; si el dedo se desliza, cambia de carta; si baja y se sale, no pasa nada.
// Con el dedo quieto encima se lee qué hace, y al soltarla no se juega.
const LEER = 600;
export class Mano {
  constructor(raiz, { alJugar = () => {}, alAlzar = () => {} } = {}) {
    Object.assign(this, { raiz, alJugar, alAlzar, cartas: [], naipes: new Map(), sirven: null, alzada: null });
    raiz.addEventListener('pointerdown', (ev) => { if (ev.button) return; this.dedo = ev.pointerId; raiz.setPointerCapture(ev.pointerId); this.alzar(this.bajo(ev)); });
    raiz.addEventListener('pointermove', (ev) => {
      if (this.dedo !== undefined && ev.pointerId !== this.dedo) return;
      if (this.dedo === undefined && ev.pointerType !== 'mouse') return;
      // Con el dedo ya puesto, subir la carta hacia el ring no la suelta.
      if (this.dedo !== undefined && this.alzada && ev.clientY < this.techo) return;
      this.alzar(this.bajo(ev));
    });
    raiz.addEventListener('pointerup', (ev) => {
      if (ev.pointerId !== this.dedo) return;
      this.dedo = undefined;
      const id = this.alzada;
      if (ev.pointerType !== 'mouse') this.alzar(null);
      const leia = ev.pointerType !== 'mouse' && ev.clientY >= this.techo && performance.now() - this.desde > LEER;
      if (id && !leia) this.soltar(id);
    });
    raiz.addEventListener('pointercancel', () => { this.dedo = undefined; this.alzar(null); });
    raiz.addEventListener('pointerleave', () => { if (this.dedo === undefined) this.alzar(null); });
    raiz.addEventListener('keydown', (ev) => {
      const paso = { ArrowRight: 1, ArrowLeft: -1 }[ev.key], va = document.activeElement?.dataset?.id;
      if (paso && this.cartas.length) { ev.preventDefault(); const i = this.cartas.indexOf(va); this.naipes.get(this.cartas[(i + paso + this.cartas.length) % this.cartas.length])?.focus(); }
      if (['Enter', ' '].includes(ev.key) && va) { ev.preventDefault(); this.soltar(va); }
    });
    raiz.addEventListener('focusin', (ev) => { if (ev.target.dataset.id && ev.target.matches(':focus-visible')) this.alzar(ev.target.dataset.id); });
    raiz.addEventListener('focusout', () => this.alzar(null));
    raiz.addEventListener('contextmenu', (ev) => ev.preventDefault());
    addEventListener('resize', () => this.acomodar());
  }

  // -- Dónde va cada carta --------------------------------------------------------------

  plano(cartas = this.cartas) {
    const n = cartas.length, caja = this.raiz.getBoundingClientRect(), W = caja.width, H = caja.height, alto = innerWidth / innerHeight < .95;
    const maximo = alto ? 8 : 25, filas = Math.max(1, Math.min(alto ? 3 : 1, Math.ceil(n / maximo)));
    const porFila = Math.ceil(n / filas), sobra = alto ? { 1: 1, 2: .52, 3: .4 }[filas] : 1;
    const ancho = Math.min(alto ? W * .25 : 150, (H - (alto ? 22 : 26)) / 1.5 / (1 + (filas - 1) * sobra), alto ? 120 : 140), lugares = new Map();
    let i = 0;
    for (let f = 0; f < filas; f++) {
      const van = Math.min(porFila, n - i) - (filas > 1 && n - i > porFila && (n - i) % porFila === 1 && filas - f === 2 ? 1 : 0);
      const paso = Math.min(ancho * (alto ? .9 : .84), (W - ancho - 10) / Math.max(1, van - 1)), arco = Math.min(1, 9 / van) * (alto ? .55 : 1);
      for (let c = 0; c < van; c++, i++) {
        const u = c - (van - 1) / 2;
        lugares.set(cartas[i], { x: W / 2 + u * paso, y: H - ancho * .75 - 4 - (filas - 1 - f) * ancho * 1.5 * sobra + (filas === 1 ? u * u * arco * .75 : 0), giro: filas === 1 ? u * arco * 1.35 * Math.PI / 180 : 0, ancho, z: i, fila: f });
      }
    }
    return { lugares, ancho, caja };
  }
  afuera(l, caja) { return { x: caja.left + l.x, y: caja.top + l.y, ancho: l.ancho, giro: l.giro }; }

  acomodar(ya = false) {
    const { lugares, ancho, caja } = this.plano();
    this.lugares = lugares;
    this.caja = caja;
    this.ancho = ancho;
    this.techo = caja.top + 8;
    this.raiz.style.setProperty('--ancho', `${ancho}px`);
    for (const [id, l] of lugares) {
      const n = this.naipes.get(id);
      if (!n) continue;
      if (ya) { n.style.transition = 'none'; requestAnimationFrame(() => { n.style.transition = ''; }); }
      this.situar(n, id, l);
    }
  }
  situar(n, id, l = this.lugares.get(id)) {
    const alzada = this.alzada === id, sirve = this.sirven?.has(id);
    const sube = alzada ? Math.max(l.ancho * .42, 30) : sirve ? l.ancho * .1 : 0;
    n.style.zIndex = alzada ? 99 : l.z;
    n.style.transform = `translate(${l.x.toFixed(1)}px, ${(l.y - sube).toFixed(1)}px) translate(-50%, -50%) rotate(${alzada ? 0 : l.giro.toFixed(4)}rad) scale(${alzada ? 1.24 : 1})`;
  }

  bajo(ev) {
    if (!this.lugares) return null;
    const { left, top, height } = this.raiz.getBoundingClientRect(), x = ev.clientX - left, y = ev.clientY - top;
    if (y > height + 6) return null;
    let mejor = null;
    for (const [id, l] of this.lugares) {
      const w = l.ancho / 2, h = l.ancho * .75 + 4;
      if (x > l.x - w && x < l.x + w && y > l.y - h - (this.sirven?.has(id) ? l.ancho * .1 : 0) && y < l.y + h) mejor = id;
    }
    return mejor;
  }

  // Lo que ocupa una carta ya levantada, para poner la guía encima.
  cajaDe(id) {
    const l = this.lugares.get(id), c = this.raiz.getBoundingClientRect();
    return { x: c.left + l.x, arriba: c.top + l.y - Math.max(l.ancho * .42, 30) - l.ancho * .93 };
  }

  alzar(id) {
    if (id === this.alzada) return;
    const antes = this.alzada;
    this.alzada = id;
    if (id) this.desde = performance.now();
    for (const x of [antes, id]) { const n = this.naipes.get(x); if (n && this.lugares.has(x)) { n.classList.toggle('alzada', x === id); this.situar(n, x); } }
    this.alAlzar(id);
  }
  soltar(id) {
    if (!this.naipes.has(id)) return;
    if (this.sirven?.has(id)) this.alJugar(id);
    else {
      this.niega = { id, hasta: performance.now() + 280 };
      this.naipes.get(id).firstElementChild.animate([0, -7, 7, -5, 5, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: 280 });
      this.alJugar(id, true);
    }
  }

  // Cuáles sirven ahora. Con null no es su turno y todas se ven normales.
  permitir(ids) {
    this.sirven = ids && new Set(ids);
    for (const [id, n] of this.naipes) {
      n.classList.toggle('no', Boolean(this.sirven) && !this.sirven.has(id));
      n.classList.toggle('si', Boolean(this.sirven?.has(id)));
      n.setAttribute('aria-disabled', String(!this.sirven?.has(id)));
      if (this.lugares?.has(id)) this.situar(n, id);
    }
  }

  // -- Lo que pide la pelea -----------------------------------------------------------------

  crear(id) {
    const n = el('button', { type: 'button', clase: 'naipe', 'data-id': id, tabindex: '-1' }, el('span', {}, imagenCarta(id)));
    this.naipes.set(id, n);
    this.raiz.append(n);
    return n;
  }
  poner(ids) {
    const van = ordenar(ids), nuevas = new Set(van);
    for (const [id, n] of this.naipes) if (!nuevas.has(id)) { n.remove(); this.naipes.delete(id); }
    this.recien = new Set(van.filter((id) => !this.naipes.has(id)));
    const recien = [...this.recien].map((id) => this.crear(id));
    this.cartas = van;
    if (this.alzada && !nuevas.has(this.alzada)) this.alzar(null);
    for (const n of this.naipes.values()) n.classList.remove('oculta');
    this.acomodar();
    for (const n of recien) n.firstElementChild.animate([{ opacity: 0, transform: 'translateY(-40px) scale(1.1)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: 'ease-out' });
    if (van.length) this.naipes.get(van[0]).tabIndex = 0;
    this.raiz.dataset.cuantas = van.length;
  }
  centro() { const c = this.raiz.getBoundingClientRect(); return { x: c.left + c.width / 2, y: c.top + c.height * .55 }; }
  sacar(id) {
    const l = this.lugares?.get(id), n = this.naipes.get(id);
    if (!l || !n) return null;
    const r = this.afuera(l, this.raiz.getBoundingClientRect());
    n.remove();
    this.naipes.delete(id);
    if (this.alzada === id) this.alzar(null);
    this.cartas = this.cartas.filter((c) => c !== id);
    this.acomodar();
    return r;
  }
  // Abre campo para las que vienen volando y dice dónde va a caer cada una.
  sumar(ids) {
    this.cartas = ordenar([...new Set([...this.cartas, ...ids])]);
    this.recien = new Set();
    for (const id of ids) if (!this.naipes.has(id)) this.crear(id).classList.add('oculta');
    this.acomodar();
    const caja = this.raiz.getBoundingClientRect();
    return new Map(ids.map((id) => [id, this.afuera(this.lugares.get(id), caja)]));
  }
  mostrar(id) { this.naipes.get(id)?.classList.remove('oculta'); }
  recoger() {
    const c = this.raiz.getBoundingClientRect();
    for (const n of this.naipes.values()) { n.style.transform = `translate(${c.width / 2 + azar(-8, 8)}px, ${c.height * .55}px) translate(-50%, -50%) rotate(${azar(-.2, .2)}rad)`; n.classList.add('oculta'); }
    const van = [...this.naipes.values()];
    this.naipes.clear();
    this.cartas = [];
    this.alzar(null);
    this.lugares = new Map();
    setTimeout(() => van.forEach((n) => n.remove()), 300);
  }
}
