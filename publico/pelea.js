import { COLORES, leer } from '/cartas.js';
import { TONOS } from '/chispas.js';
import { animo, azar, el, esperar, imagenCarta, sinMovimiento, vida } from '/comun.js';
import { Plano } from '/ring/plano.js';
import { RITMO, dura } from '/ritmo.js';

const PILA = [-.86, .02], TOPE = [.56, .02], TOPE_V = [.72, .02], PILA_V = [-.72, .02];
const semilla = (id) => { let h = 7; for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (n) => ((Math.imul(h ^ n, 2654435761) >>> 0) / 2 ** 32) * 2 - 1; };
export const NOMBRE = { rojo: 'Rojo', amarillo: 'Amarillo', verde: 'Verde', azul: 'Azul' };

// Todo lo que se ve del ring. Recibe el estado del servidor y muestra, una por una, las cosas que pasaron.
export class Pelea {
  constructor({ raiz, chispas, sonido, yo = () => null, mano = null, alContar = () => {}, alCambiar = () => {}, alTocar = null, todos = false }) {
    Object.assign(this, { raiz, chispas, sonido, yo, mano, alContar, alCambiar, alTocar, todos });
    this.esquinas = el('div', { clase: 'esquinas' });
    this.gritos = el('div', { clase: 'gritos', 'aria-hidden': 'true' });
    this.castigo = el('div', { clase: 'castigo', hidden: true }, el('strong'), el('span'));
    this.letrero = el('p', { clase: 'color-juego', hidden: true });
    this.ring = new Plano(raiz);
    raiz.append(...this.ring.capas.slice(0, 2), this.esquinas, this.castigo, this.letrero, this.ring.capas[2]);
    document.body.append(this.gritos);
    this.olvidar();
    this.medir();
    addEventListener('resize', () => { this.medir(); this.poner(this.ultima); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden && this.ultima) this.saltar(); });
    for (const c of ['reves', ...COLORES.flatMap((x) => [...'0123456789', 'salta', 'reversa', 'mas2', 'tira', 'mas4', 'todos'].map((t) => `${x}-${t}`)), 'negra-reversa4', 'negra-mas6', 'negra-mas10', 'negra-ruleta']) { const i = new Image(); i.src = `/cartas/${c}.webp`; (this.guardadas ??= []).push(i); }
  }

  // Cuando el 3D ya está listo, reemplaza a la imagen sin cortar la partida.
  async profundizar() {
    const viejo = this.ring;
    try {
      const { Hondo } = await import('/ring/hondo.js'), ring = new Hondo(this.raiz, { mano: this.mano, alCuadro: () => this.seguir(), alRendirse: () => this.aplanar() });
      await ring.cargar();
      ring.lienzo.style.opacity = 0;
      this.raiz.prepend(ring.lienzo);
      ring.encender();
      this.cambiarRing(ring);
      ring.lienzo.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, fill: 'forwards' });
      viejo.apagar();
    } catch (error) { console.info('Sin 3D en vivo:', error.message); }
  }
  aplanar() {
    const viejo = this.ring, ring = new Plano(this.raiz);
    this.raiz.prepend(...ring.capas.slice(0, 2));
    this.raiz.append(ring.capas[2]);
    this.cambiarRing(ring);
    viejo.lienzo?.remove();
  }
  cambiarRing(ring) {
    this.ring = ring;
    this.raiz.classList.toggle('es-hondo', Boolean(ring.hondo));
    document.body.classList.toggle('hondo', Boolean(ring.hondo));
    ring.poner(this.modo ?? 'sala');
    this.medir();
    ring.luz(this.fondo ?? null, true);
    if (this.ultima) this.saltar();
  }
  enModo(modo) {
    // Los letreros son del ring: no pasan a la tabla ni al podio.
    if (modo !== 'juego' && this.modo === 'juego') { this.gritos.querySelectorAll('.pie-grito, .grito').forEach((n) => n.remove()); this.ring.callar?.(); }
    this.modo = modo;
    this.ring.poner(modo);
  }

  olvidar() {
    Object.assign(this, { ultima: null, marca: null, visto: 0, cola: [], corriendo: false, desfase: 0, nodos: new Map() });
    this.v = { cuantas: {}, fuera: new Set(), tiradas: [], color: null, sentido: 1, castigo: null, turno: null };
    this.esquinas.replaceChildren();
    this.ring.limpiar();
    this.ring.tiradas([]);
    this.ring.peleadores([]);
    this.ring.celebrar(null);
    this.ring.castigo(0);
    this.gritos.replaceChildren();
    this.castigo.hidden = this.letrero.hidden = true;
    this.raiz.classList.remove('jugando');
    this.ring.senalar(null);
  }

  get quieta() { return !this.corriendo && !this.cola.length; }
  ahora() { return Date.now() + this.desfase; }
  nombre(id) { return this.ultima?.jugadores.find((j) => j.id === id)?.nombre ?? ''; }

  // -- Medidas ---------------------------------------------------------------------

  medir() {
    const r = this.ring.medir(), { k, cx } = r, alta = r.forma === 'h';
    this.raiz.style.setProperty('--k', k.toFixed(4));
    this.raiz.dataset.forma = r.forma;
    this.letra = Math.min(24, Math.max(11.5, k * (this.todos ? 20 : 17)));
    this.raiz.style.setProperty('--letra', `${this.letra.toFixed(2)}px`);
    [this.pila, this.tope] = alta ? [PILA, TOPE] : [PILA_V, TOPE_V];
    // El castigo va detrás de las cartas, para no taparlas.
    this.casaCastigo = r.hondo ? r.enBase(0, alta ? 1.42 : 1.75, .3) : { x: cx, y: r.ve(this.pila[0], this.pila[1] + r.carta * .95).y };
    this.castigo.style.transform = `translate(${this.casaCastigo.x}px, ${this.casaCastigo.y}px) translate(-50%, ${r.hondo ? '-50%' : '-100%'})`;
    this.ubicarLetrero();
    this.alMedir?.();
  }

  sonDos() { return (this.ultima?.jugadores.filter((j) => !j.fuera).length ?? 0) === 2; }
  // Dónde se ve en la pantalla la última carta jugada.
  cajaTope() {
    const [x, y] = this.tope, w = this.ring.carta * .55, a = this.ring.ve(x - w, y + w * 1.5), b = this.ring.ve(x + w, y - w * 1.5);
    return { x: (a.x + b.x) / 2, izquierda: Math.min(a.x, b.x), derecha: Math.max(a.x, b.x), arriba: Math.min(a.y, b.y), abajo: Math.max(a.y, b.y) };
  }
  ubicarLetrero() { const t = this.ring.ve(this.tope[0], this.tope[1] - this.ring.carta * .98); this.letrero.style.transform = `translate(${t.x.toFixed(1)}px, ${t.y.toFixed(1)}px) translate(-50%, 0)`; }
  // En 3D la cámara se mueve: las placas siguen a sus dueños en cada cuadro.
  seguir() {
    if (!this.ultima || this.modo !== 'juego') return;
    const medio = this.letra * (this.ring.forma === 'v' ? 4.45 : 5), { ancho, alto } = this.ring, cabe = (v, a, b) => Math.min(b, Math.max(a, v));
    for (const [id, n] of this.nodos) {
      const p = this.ring.enPantalla(id);
      if (!p) continue;
      n.x = cabe(p.x, medio, ancho - medio);
      n.y = cabe(p.y, 60, alto - 30);
      const t = `translate(${n.x.toFixed(1)}px, ${n.y.toFixed(1)}px) translate(-50%, -50%)`;
      if (n.puesto !== t) { n.puesto = t; n.nodo.style.transform = t; }
    }
    if (!this.letrero.hidden) this.ubicarLetrero();
  }

  // Los demás van alrededor del ring: el que sigue queda a la izquierda, como en una mesa de verdad.
  puestos(n) {
    const { k, cx, cy, forma, ancho, hondo } = this.ring;
    const [W, H] = forma === 'h' ? [1600, 900] : [900, 1700];
    const p = (x, y) => ({ x: cx + (x - W / 2) * k, y: cy + (y - H / 2) * k });
    if (forma === 'h') {
      const rx = Math.min(690 * Math.min(1.25, ancho / k / 1600), ancho / k / 2 - (this.letra * 4.9 + 14) / k);
      if (this.todos) return Array.from({ length: n }, (_, i) => { const a = Math.PI / 2 + (i + .5) / n * 2 * Math.PI, c = Math.cos(a), s = Math.sin(a), q = (z) => Math.sign(z) * Math.abs(z) ** .8; return p(800 + rx * q(c), (hondo ? 512 : 486) + (hondo ? 314 : 334) * q(s)); });
      return Array.from({ length: n }, (_, i) => { const g = (207 - (i + .5) / n * 234) * Math.PI / 180, q = (z) => Math.sign(z) * Math.abs(z) ** .82; return p(800 + rx * q(Math.cos(g)), (hondo ? 438 : 392) - (hondo ? 300 : 318) * q(Math.sin(g))); });
    }
    // En vertical: uno en el centro si son impares y el resto en dos columnas, pegadas a los bordes.
    const arriba = 218, lados = Math.floor(n / 2), borde = (this.letra * 4.35 + 7 - cx) / k + W / 2;
    const paso = Math.min(this.todos ? 175 : 150, (this.todos ? 860 : 700) / Math.max(1, lados - 1));
    const col = (x) => Array.from({ length: lados }, (_, i) => p(x, arriba + (n % 2 ? 26 : 0) + i * paso));
    return [...col(borde).reverse(), ...(n % 2 ? [p(450, arriba)] : []), ...col(W - borde)].map((q) => ({ x: q.x, y: Math.max(q.y, hondo ? 110 : 84) }));
  }

  sitio(id) {
    if (id === this.yo() && this.mano) return this.mano.centro();
    return this.ring.sitio(id) ?? { x: this.ring.cx, y: this.ring.alto };
  }
  poseDe(id, { giro = 0 } = {}) {
    if (id !== this.yo() || !this.mano) return this.ring.poseDe(id, giro);
    const s = this.mano.centro();
    return this.ring.pantalla(s.x, s.y, 96 * Math.max(.62, this.ring.k), { abajo: true, giro });
  }
  poseTope(id, i = this.v.tiradas.length) {
    const r = semilla(id);
    return this.ring.suelo(this.tope[0] + r(1) * .1, this.tope[1] + r(2) * .1, { giro: r(3) * .24, z: .014 * Math.min(14, i) });
  }
  posePila() { return this.ring.suelo(...this.pila, { abajo: true, z: this.ring.altoPila, giro: .03 }); }

  // -- Estado quieto -----------------------------------------------------------------

  luz(color) {
    if (this.fondo === color) return;
    this.fondo = color;
    this.raiz.dataset.color = color ?? 'neutro';
    this.ring.luz(color);
  }

  ponerTiradas() { this.ring.tiradas(this.v.tiradas.slice(-(this.ring.hondo ? 14 : 9)).map((id, i) => ({ id, pose: this.poseTope(id, i) }))); }
  ponerMonton(cuantas) { this.ring.monton(cuantas, this.pila); }
  golpe(id, tipo, f) { this.ring.golpe(id, tipo, f, id === this.yo() && Boolean(this.mano)); }

  ponerEsquinas(m) {
    const yo = m.jugadores.findIndex((j) => j.id === this.yo()), aparte = yo >= 0 && !this.todos;
    const van = aparte ? [...m.jugadores.slice(yo + 1), ...m.jugadores.slice(0, yo)] : m.jugadores;
    const donde = this.puestos(van.length), silla = new Map(m.jugadores.map((j, i) => [j.id, i]));
    this.ring.peleadores(van.map((j, i) => ({ id: j.id, i: silla.get(j.id), ...donde[i] })), this.letra * (van.length > 8 ? .92 : 1));
    if (aparte) this.ring.miColor(yo);
    this.esquinas.dataset.muchos = van.length > 8 ? 'si' : 'no';
    for (const id of this.nodos.keys()) if (!van.some((j) => j.id === id)) { this.nodos.get(id).nodo.remove(); this.nodos.delete(id); }
    van.forEach((j, i) => {
      let n = this.nodos.get(j.id);
      if (!n) {
        const abanico = el('span', { clase: 'abanico' }), cuantas = el('b', { clase: 'cuantas' }), barra = el('i');
        const nodo = el(this.alTocar ? 'button' : 'div', { clase: 'esquina', 'data-id': j.id, ...(this.alTocar && { type: 'button', onclick: () => this.alTocar(j.id) }) },
          abanico, el('span', { clase: 'placa' }, el('span', { clase: `nombre ${j.nombre.length > 11 ? 'largo' : ''}` }, j.nombre), cuantas, el('span', { clase: 'vida' }, barra), el('i', { clase: 'plazo', hidden: true })), el('span', { clase: 'sello' }));
        n = { nodo, abanico, cuantas, barra };
        this.nodos.set(j.id, n);
        this.esquinas.append(nodo);
      }
      Object.assign(n, donde[i]);
      n.nodo.style.transform = n.puesto = `translate(${n.x}px, ${n.y}px) translate(-50%, -50%)`;
      n.nodo.style.setProperty('--suyo', this.ring.color(silla.get(j.id)) ?? 'transparent');
      n.nodo.classList.toggle('ausente', !j.viva);
      this.pintarEsquina(j.id);
    });
  }

  pintarEsquina(id) {
    const n = this.nodos.get(id), c = this.v.cuantas[id] ?? 0, fuera = this.v.fuera.has(id);
    this.alContar(id, c, fuera);
    this.ring.ponerDe(id, { cuantas: fuera ? 0 : c, fuera });
    if (!n) return;
    n.cuantas.textContent = fuera ? 'KO' : c;
    n.nodo.dataset.animo = fuera ? 'fuera' : animo(c);
    n.barra.style.transform = `scaleX(${fuera ? 0 : vida(c)})`;
    n.nodo.setAttribute('aria-label', `${this.nombre(id)}, ${fuera ? 'por fuera' : `${c} cartas`}`);
    const se = fuera ? 0 : Math.min(c, 9);
    if (n.abanico.children.length !== se) n.abanico.replaceChildren(...Array.from({ length: se }, (_, i) => el('img', { src: '/cartas/reves.webp', alt: '', style: `--g:${((i - (se - 1) / 2) * Math.min(11, 62 / se)).toFixed(1)}deg` })));
  }

  contar(id, c) { this.v.cuantas[id] = c; this.pintarEsquina(id); }

  ponerCastigo(total, valor) {
    this.castigo.hidden = !total;
    this.castigo.classList.toggle('macizo', this.ring.castigo(total, this.casaCastigo.x, this.casaCastigo.y - this.letra * 1.35));
    if (!total) return;
    const [numero, pie] = this.castigo.children;
    if (numero.textContent !== `+${total}`) {
      numero.textContent = `+${total}`;
      numero.style.setProperty('--t', Math.min(1.7, .8 + total / 24));
      numero.animate([{ transform: 'scale(2.1) rotate(-7deg)' }, { transform: 'scale(.92) rotate(2deg)' }, { transform: 'none' }], { duration: 380, easing: 'ease-out' });
    }
    pie.textContent = valor ? (valor === 10 ? 'Solo lo para otro +10' : `Se para con +${valor} o más`) : '';
  }

  ponerColor(color) {
    this.v.color = color;
    this.luz(color);
    this.letrero.hidden = !color;
    if (color) { this.letrero.textContent = NOMBRE[color]; this.letrero.dataset.color = color; }
  }

  apuntar() {
    const m = this.ultima, id = this.v.turno;
    for (const [k, n] of this.nodos) n.nodo.classList.toggle('turno', k === id && m?.fase !== 'fin');
    for (const j of m?.jugadores ?? []) this.ring.ponerDe(j.id, { turno: j.id === id && m.fase !== 'fin' });
    this.ring.senalar(m?.fase === 'fin' ? null : id, id === this.yo() && Boolean(this.mano));
  }

  poner(m) {
    if (!m) return;
    this.ultima = m;
    const v = this.v;
    v.cuantas = Object.fromEntries(m.jugadores.map((j) => [j.id, j.cuantas]));
    v.fuera = new Set(m.jugadores.filter((j) => j.fuera).map((j) => j.id));
    Object.assign(v, { tiradas: [...m.tiradas], sentido: m.sentido, castigo: m.castigo, turno: m.turno });
    this.raiz.classList.add('jugando');
    this.ponerEsquinas(m);
    this.ponerTiradas();
    this.ponerMonton(m.pila);
    this.ponerColor(m.fase === 'ruleta' ? v.color ?? m.color : m.color);
    this.ponerCastigo(m.castigo?.total ?? 0, m.castigo?.valor);
    this.ring.sentido(m.sentido, m.fase !== 'fin');
    this.apuntar();
    if (this.mano && m.yo) this.mano.poner(m.yo.mano);
    this.relojes(m);
    this.alCambiar(m);
  }

  // La cuenta regresiva de quien tiene el turno.
  relojes(m) {
    for (const [id, n] of this.nodos) {
      const barra = n.nodo.querySelector('.plazo');
      barra.getAnimations().forEach((a) => a.cancel());
      if (id !== m.turno || !m.hasta || m.pausada) { barra.hidden = true; continue; }
      const total = m.hasta - m.desde, falta = Math.max(0, m.hasta - this.ahora());
      barra.hidden = false;
      barra.animate([{ transform: `scaleX(${Math.min(1, falta / total)})` }, { transform: 'scaleX(0)' }], { duration: falta, fill: 'forwards' });
    }
  }

  // -- Lo que va pasando ---------------------------------------------------------------

  recibir(m) {
    const brecha = m.ahora - Date.now();
    if (!this.ultima || Math.abs(brecha - this.desfase) > 40) this.desfase = brecha;
    const nueva = m.marca !== this.marca;
    if (nueva) { this.olvidar(); this.marca = m.marca; this.desfase = brecha; }
    const van = m.sucesos.filter((s) => s.n > this.visto);
    // Quien llega con la mano empezada, o se perdió algo, ve de una cómo va todo.
    const tarde = nueva ? van[0]?.tipo !== 'reparte' || m.ahora > m.desde : van.length < m.n - this.visto;
    this.visto = m.n;
    if (tarde || document.hidden) { this.ultima = m; this.saltar(); return; }
    const antes = this.ultima;
    this.ultima = m;
    if (nueva) {
      this.v.cuantas = Object.fromEntries(m.jugadores.map((j) => [j.id, 0]));
      this.raiz.classList.add('jugando');
      this.luz(null);
      this.ponerEsquinas(m);
      this.ponerMonton(168);
      this.ring.presentar();
      this.mano?.poner([]);
    }
    this.cola.push(...van);
    if (this.cola.length) this.correr();
    else if (this.quieta) { if (antes) this.poner(m); }
  }

  saltar() { this.cola = []; this.vuelta = (this.vuelta ?? 0) + 1; this.corriendo = false; this.ring.limpiar(); this.poner(this.ultima); }

  async correr() {
    if (this.corriendo) return;
    this.corriendo = true;
    const vuelta = this.vuelta = (this.vuelta ?? 0) + 1;
    this.alCambiar(this.ultima);
    while (this.cola.length) {
      const s = this.cola.shift();
      // Si se fue quedando atrás, acelera hasta alcanzar la mesa.
      const atraso = this.cola.reduce((t, x) => t + dura(x), 0) + dura(s) - (this.ultima.desde - this.ahora());
      this.prisa = atraso > 2500 ? .35 : atraso > 900 ? .65 : 1;
      try { await this[`_${s.tipo}`]?.(s); } catch (error) { console.warn(s.tipo, error); }
      if (vuelta !== this.vuelta) return;
    }
    this.corriendo = false;
    this.poner(this.ultima);
  }

  pausa(ms) { return esperar(ms * (this.prisa ?? 1)); }

  volar(id, desde, hasta, { ms = RITMO.vuelo, arco = .9, retardo = 0, ...o } = {}) {
    const p = this.prisa ?? 1;
    if (sinMovimiento()) return esperar(ms * p);
    const c = this.ring.suelta(id, desde);
    return c.ir(hasta, { ms: ms * p, retardo: retardo * p, arco, ...o }).then(() => c.quitar());
  }

  sacudir(fuerza = 1) {
    this.ring.sacudir(fuerza);
    if (sinMovimiento() || this.ring.hondo) return;
    this.esquinas.animate(Array.from({ length: 9 }, (_, i) => { const q = (1 - i / 9) * 13 * fuerza; return { transform: `translate(${azar(-q, q).toFixed(1)}px, ${azar(-q, q).toFixed(1)}px)` }; }).concat({ transform: 'none' }), { duration: 300 + 220 * fuerza });
  }
  destello(color = '#fff', cuanto = .7) {
    if (sinMovimiento()) return;
    const n = el('i', { clase: 'destello', style: `background:${color}` });
    this.gritos.append(n);
    n.animate([{ opacity: cuanto }, { opacity: 0 }], { duration: 420, easing: 'ease-out' }).finished.then(() => n.remove());
  }
  // Letrero grande, como de cartel de pelea.
  gritar(texto, { pie = '', tono = 'rojo', ms = 1300, clase = '' } = {}) {
    if (this.modo && this.modo !== 'juego') return;
    this.gritos.querySelectorAll('.grito, .pie-grito').forEach((n) => n.remove());
    const macizo = this.ring.gritar(texto, { tono, ms, clase });
    if (macizo && !pie) return;
    if (macizo) return this.ponerPie(pie, macizo, ms);
    const n = el('div', { clase: `grito ${clase} ${macizo ? 'macizo' : ''}`, 'data-tono': tono, style: `--dura:${ms}ms` }, el('i', { clase: 'golpe' }), el('strong', {}, texto), pie && el('span', {}, pie));
    this.gritos.append(n);
    setTimeout(() => n.remove(), ms);
  }
  ponerPie(pie, { x, y }, ms) {
    const n = el('div', { clase: 'pie-grito', style: `left:${x}px;top:${y}px;--dura:${ms}ms` }, el('span', {}, pie));
    this.gritos.append(n);
    setTimeout(() => n.remove(), ms);
  }
  sellar(id, texto, clase = '') {
    const n = this.nodos.get(id), caja = n?.nodo.querySelector('.sello');
    if (!caja) return;
    caja.textContent = texto;
    caja.className = `sello ${clase}`;
    void caja.offsetWidth;
    caja.classList.add('va');
  }
  temblar(id, fuerza = 1) {
    this.golpe(id, 'recibe', fuerza);
    const nodo = this.nodos.get(id)?.nodo.querySelector('.placa');
    nodo?.animate(Array.from({ length: 8 }, (_, i) => ({ transform: `translate(${(i % 2 ? 1 : -1) * 9 * fuerza * (1 - i / 8)}px, 0) rotate(${(i % 2 ? 3 : -3) * fuerza * (1 - i / 8)}deg)` })), { duration: 420 });
  }
  enTope() { return this.ring.ve(...this.tope, .1); }

  async _reparte(s) {
    this.sonido.suena('baraja');
    this.v.cuantas = Object.fromEntries(s.quienes.map((id) => [id, 0]));
    this.sonido.contar('empieza', s);
    const paso = 34, total = s.quienes.length * 7;
    let k = 0;
    this.mano?.poner([]);
    const mias = s.mano ?? [];
    for (let v = 0; v < 7; v++) for (const id of s.quienes) {
      const retardo = 500 + k++ * paso, soy = id === this.yo() && this.mano;
      this.volar('reves', this.posePila(), this.poseDe(id, { giro: azar(-.5, .5) }), { ms: 430, arco: .7, retardo }).then(() => { this.contar(id, v + 1); if (soy) this.mano.poner(mias.slice(0, v + 1)); });
      if (k % 2) setTimeout(() => this.sonido.suena('reparte'), retardo * this.prisa);
    }
    await this.pausa(500 + total * paso + 460);
    s.quienes.forEach((id) => this.contar(id, 7));
    this.mano?.poner(mias);
    await this.pausa(700);
  }

  async _abre(s) {
    await this.pausa(250);
    for (const id of s.cartas) {
      this.sonido.suena('desliza');
      await this.volar(id, this.posePila(), this.poseTope(id), { ms: 460, arco: 1.1 });
      this.v.tiradas.push(id);
      this.ponerTiradas();
      this.sonido.suena('pone');
    }
    const c = leer(s.cartas.at(-1)), p = this.enTope();
    this.ponerColor(c.color);
    this.chispas.golpe(p.x, p.y, TONOS[c.color], .8);
    this.sonido.suena('campana');
    await this.pausa(700);
  }

  async _juega(s) {
    const c = leer(s.carta), soy = s.quien === this.yo(), rect = soy ? this.mano?.sacar(s.carta) : null;
    const desde = rect ? this.ring.pantalla(rect.x, rect.y, rect.ancho, { giro: rect.giro }) : this.poseDe(s.quien);
    const pesada = c.mas >= 4 || c.tipo === 'ruleta', ms = pesada ? 620 : RITMO.vuelo - 60;
    this.contar(s.quien, s.quedan);
    this.golpe(s.quien, 'lanza', pesada ? 1.5 : 1);
    this.sonido.suena('desliza');
    if (c.mas === 10) this.sonido.suena('silba');
    await this.volar(s.carta, desde, this.poseTope(s.carta), { ms, arco: pesada ? 2.3 : 1.1, giros: c.mas === 10 ? 1 : 0, ritmo: pesada ? (t) => t * t * (2.2 - 1.2 * t) : undefined });
    this.v.tiradas.push(s.carta);
    this.ponerTiradas();
    const p = this.enTope(), tonos = TONOS[s.color] ?? TONOS.oro;
    if (s.color) this.ponerColor(s.color);
    this.sonido.contar('juega', s);
    if (c.mas) {
      this.ponerCastigo(s.total, c.mas);
      const f = { 2: .6, 4: 1, 6: 1.6, 10: 2.4 }[c.mas];
      this.sacudir(f);
      this.sonido.suena('golpe', f);
      if (c.mas === 10) { this.chispas.estallido(p.x, p.y); this.destello('#fff3d0', .85); this.gritar('+10', { pie: 'Sin piedad', tono: 'fuego', ms: 1500 }); this.sonido.suena('explota'); }
      else if (c.mas === 6) { this.chispas.golpe(p.x, p.y, TONOS.fuego, 1.7); this.chispas.fuego(p.x, p.y, 170, 34); this.destello('#ffb14a', .5); this.gritar('+6', { tono: 'fuego', ms: 1150 }); }
      else if (c.mas === 4) { this.chispas.golpe(p.x, p.y, tonos, 1.2); this.gritar(c.tipo === 'reversa4' ? '¡Reversa +4!' : '+4', { tono: s.color, ms: 900 }); }
      else { this.chispas.golpe(p.x, p.y, tonos, .8); this.gritar('+2', { tono: s.color, ms: 700, clase: 'chico' }); }
      if (s.total > c.mas) setTimeout(() => this.chispas.fuego(p.x, p.y, 130, Math.min(50, s.total * 2)), 160);
      await this.pausa(dura(s) - ms);
    } else {
      this.sonido.suena('pone');
      if (c.tipo === 'ruleta') { this.chispas.onda(p.x, p.y, '#fff'); for (const [i, k] of COLORES.entries()) setTimeout(() => this.chispas.golpe(p.x, p.y, TONOS[k], .5), i * 60); this.gritar('Ruleta', { tono: 'negra', ms: 1000 }); this.sonido.suena('gira'); } else this.chispas.golpe(p.x, p.y, tonos, c.tipo === 'numero' ? .3 : .7);
      await this.pausa(120);
    }
  }

  async _tira(s) {
    const n = s.cartas.length, paso = RITMO.tirar(n), soy = s.quien === this.yo();
    this.gritar(`Tira ${NOMBRE[s.color].toLowerCase()}`, { tono: s.color, ms: 1000 + n * paso, clase: 'chico' });
    this.sonido.contar('tira', s);
    const van = s.cartas.map((id, i) => {
      const r = soy ? this.mano?.sacar(id) : null, desde = r ? this.ring.pantalla(r.x, r.y, r.ancho, { giro: r.giro }) : this.poseDe(s.quien, { giro: azar(-.6, .6) });
      setTimeout(() => { this.sonido.suena('desliza'); this.contar(s.quien, Math.max(0, (this.v.cuantas[s.quien] ?? 0) - 1)); }, i * paso * this.prisa);
      return this.volar(id, desde, this.poseTope(id, 4), { ms: 420, arco: 1.3, retardo: i * paso }).then(() => { this.v.tiradas.splice(-1, 0, id); this.ponerTiradas(); if (i % 2 === 0) this.sonido.suena('pone'); });
    });
    await Promise.all(van);
    const p = this.enTope();
    this.chispas.golpe(p.x, p.y, TONOS[s.color], Math.min(2, .8 + n * .2));
    this.sacudir(Math.min(1.2, .3 + n * .12));
    this.sonido.suena('golpe', .8);
    await this.pausa(230);
  }

  async _toma(s) {
    const n = s.cuantas, paso = RITMO.tomar(n), soy = s.quien === this.yo() && this.mano;
    if (s.castigo) {
      const q = this.sitio(s.quien), p = this.castigo.getBoundingClientRect();
      this.ring.cartel?.lanzarCastigo(q.x, q.y, 340 * this.prisa);
      this.sonido.contar('come', s);
      if (!this.castigo.hidden && !sinMovimiento()) await this.castigo.animate([{ translate: '0 0', scale: 1, opacity: 1 }, { translate: `${(q.x - p.x - p.width / 2) * .85}px ${(q.y - p.y - p.height / 2) * .85}px`, scale: .5, opacity: .9 }], { duration: 340 * this.prisa, easing: 'cubic-bezier(.6,0,.9,.4)' }).finished;
      this.ponerCastigo(0);
      this.temblar(s.quien, Math.min(2, .7 + n / 10));
      this.sacudir(Math.min(1.8, n / 9));
      this.chispas.golpe(q.x, q.y, TONOS.fuego, Math.min(2, .7 + n / 10));
      this.sonido.suena('golpe', Math.min(2, n / 7));
      this.sellar(s.quien, `+${n}`, 'malo');
    }
    const base = this.v.cuantas[s.quien] ?? 0, final = soy ? this.mano.sumar(s.cartas) : null, van = [];
    for (let i = 0; i < n; i++) {
      const id = soy ? s.cartas[i] : 'reves', r = final?.get(id), hasta = r ? this.ring.pantalla(r.x, r.y, r.ancho, { giro: r.giro }) : this.poseDe(s.quien, { giro: azar(-.5, .5) });
      van.push(this.volar(id, this.posePila(), hasta, { ms: 440, arco: 1, retardo: i * paso }).then(() => { this.contar(s.quien, base + i + 1); if (soy) this.mano.mostrar(id); }));
      setTimeout(() => this.sonido.suena('roba', i), i * paso * this.prisa);
    }
    await Promise.all(van);
    if (base < 20 && base + n >= 20 && base + n < 25) this.sonido.contar('peligro', s);
  }

  async _salta(s) {
    this.sonido.suena('salta');
    this.sonido.contar('salta', s);
    this.sellar(s.quien, 'Salta', 'salta');
    this.temblar(s.quien, .6);
    const q = this.sitio(s.quien);
    this.chispas.onda(q.x, q.y, '#ff5a52', 110);
    if (s.quien === this.yo()) this.gritar('Te saltaron', { tono: this.v.color, ms: 900, clase: 'chico' });
    await this.pausa(560);
  }
  async _todos(s) {
    const p = this.enTope();
    this.sonido.suena('campana');
    this.sonido.contar('todos', s);
    this.chispas.onda(p.x, p.y, '#fff7e6', 760);
    this.gritar('Salta a todos', { pie: `${this.nombre(s.quien)} repite`, tono: this.v.color, ms: 1050, clase: 'chico' });
    for (const id of this.nodos.keys()) if (id !== s.quien && !this.v.fuera.has(id)) this.sellar(id, 'Salta', 'salta');
    this.sacudir(.7);
    await this.pausa(980);
  }
  async _reversa(s) {
    this.v.sentido = s.sentido;
    this.sonido.suena('reversa');
    this.sonido.contar('reversa', s);
    this.ring.sentido(s.sentido, true, true);
    this.gritar('Reversa', { tono: this.v.color, ms: 760, clase: 'chico' });
    await this.pausa(700);
  }

  async bulto(de, a, n, arco, retardo = 0) {
    const cuantas = Math.max(1, Math.min(6, n));
    await Promise.all(Array.from({ length: cuantas }, (_, i) => this.volar('reves', this.poseDe(de, { giro: (i - cuantas / 2) * .16 }), this.poseDe(a, { giro: (i - cuantas / 2) * .16 }), { ms: 860, arco, retardo: retardo + i * 34, ritmo: (t) => (t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2) })));
  }
  async _cambio(s) {
    const v = this.v.cuantas, a = v[s.quien], b = v[s.con], mia = [s.quien, s.con].includes(this.yo());
    this.gritar('Cambio de manos', { pie: `${this.nombre(s.quien)} y ${this.nombre(s.con)}`, tono: this.v.color, ms: 1450, clase: 'chico' });
    this.sonido.suena('cambio');
    this.sonido.contar('cambio', s);
    if (mia) this.mano?.recoger();
    this.contar(s.quien, 0);
    this.contar(s.con, 0);
    await Promise.all([this.bulto(s.quien, s.con, a, 2.2), this.bulto(s.con, s.quien, b, .7)]);
    this.contar(s.quien, s.cuantas[s.quien]);
    this.contar(s.con, s.cuantas[s.con]);
    if (mia) this.mano?.poner(s.mano);
    this.sonido.suena('pone');
    await this.pausa(280);
  }
  async _pasan(s) {
    const vivos = this.ultima.jugadores.map((j) => j.id).filter((id) => !this.v.fuera.has(id)), v = { ...this.v.cuantas };
    this.gritar('Pasen las manos', { pie: 'Todas van al vecino', tono: this.v.color, ms: 1450, clase: 'chico' });
    this.sonido.suena('cambio');
    this.sonido.contar('pasan', s);
    this.mano?.recoger();
    vivos.forEach((id) => this.contar(id, 0));
    await Promise.all(vivos.map((id, i) => this.bulto(id, vivos[(i + s.sentido + vivos.length) % vivos.length], Math.min(4, v[id]), 1)));
    vivos.forEach((id) => this.contar(id, s.cuantas[id]));
    if (s.mano) this.mano?.poner(s.mano);
    this.sonido.suena('pone');
    await this.pausa(280);
  }

  async _ruleta(s) {
    const n = s.cartas.length, paso = RITMO.revelar(n), soy = s.quien === this.yo(), { forma, carta } = this.ring;
    this.ponerColor(s.color);
    this.gritar(NOMBRE[s.color], { pie: soy ? 'Hasta que salga…' : `${this.nombre(s.quien)} destapa hasta que salga`, tono: s.color, ms: 1000, clase: 'chico' });
    this.sonido.contar('ruleta', s);
    await this.pausa(760);
    // Las cartas se van destapando en abanico frente al ring.
    const porFila = forma === 'h' ? 9 : 5, ancho = carta * (n > porFila ? .72 : .86), puestas = [];
    for (let i = 0; i < n; i++) {
      const fila = Math.floor(i / porFila) % 2, en = i % porFila, cols = Math.min(n, porFila);
      const x = (en - (cols - 1) / 2) * Math.min(ancho * 1.05, (forma === 'h' ? 5 : 3.9) / cols), y = -.62 - fila * .5 + .25 * (n > porFila);
      const suelta = this.ring.suelta(s.cartas[i], this.posePila());
      suelta.ir(this.ring.suelo(x, y, { z: .5 + i * .02, ancho, giro: (en - (cols - 1) / 2) * -.03 }), { ms: Math.min(paso * .9, 420) * this.prisa, arco: .8 });
      this.sonido.suena('tic', i / n);
      puestas.push(suelta);
      await this.pausa(paso);
    }
    const p = this.ring.ve(0, -.6, .5);
    this.chispas.golpe(p.x, p.y, TONOS[s.color], 1.2);
    this.sonido.suena('golpe', .9);
    await this.pausa(260);
    const base = this.v.cuantas[s.quien] ?? 0, final = soy ? this.mano?.sumar(s.cartas) : null;
    await Promise.all(puestas.map((suelta, i) => {
      const r = final?.get(s.cartas[i]), hasta = r ? this.ring.pantalla(r.x, r.y, r.ancho, { giro: r.giro }) : this.poseDe(s.quien);
      return suelta.ir(hasta, { ms: 430 * this.prisa, retardo: i * 14, arco: .4 }).then(() => { suelta.quitar(); if (soy) this.mano?.mostrar(s.cartas[i]); });
    }));
    this.contar(s.quien, base + n);
    this.temblar(s.quien);
    this.sellar(s.quien, `+${n}`, 'malo');
  }

  async _baraja() {
    this.sonido.suena('baraja');
    this.sonido.contar('baraja');
    const van = this.v.tiradas.splice(0, this.v.tiradas.length - 1).slice(-9);
    this.ponerTiradas();
    await Promise.all(van.map((id, i) => this.volar(id, this.poseTope(id), this.posePila(), { ms: 520, arco: 1, retardo: i * 40 })));
    this.ponerMonton(150);
  }

  async _uno(s) {
    this.sonido.contar('uno', s);
    this.sonido.suena('uno');
    this.sellar(s.quien, '¡Uno!', 'uno');
    this.golpe(s.quien, 'alza', 1.3);
    const q = this.sitio(s.quien);
    this.chispas.volador(q.x, q.y);
    this.gritar('¡Uno!', { pie: s.quien === this.yo() ? 'Te queda una' : this.nombre(s.quien), tono: 'oro', ms: 1200 });
  }
  async _pillado(s) {
    this.sonido.contar('pillado', s);
    this.sonido.suena('silbato');
    this.sellar(s.quien, 'Pillado', 'malo');
    this.temblar(s.quien, 1.4);
    this.gritar('¡Pillado!', { pie: `${this.nombre(s.por)} pilló a ${this.nombre(s.quien)}: toma 2`, tono: 'rojo', ms: 1400 });
    await this.pausa(900);
  }

  async _fuera(s) {
    const q = this.sitio(s.quien), soy = s.quien === this.yo();
    this.sonido.contar('fuera', s);
    this.sonido.suena('nocaut');
    this.destello('#fff', .8);
    this.sacudir(2.4);
    this.temblar(s.quien, 2.4);
    this.golpe(s.quien, 'cae');
    this.ring.acercar(s.quien, 1700);
    this.chispas.golpe(q.x, q.y, TONOS.fuego, 2.4);
    this.chispas.humo(q.x, q.y, 16);
    this.gritar('¡Nocaut!', { pie: soy ? `Llegaste a ${s.cuantas} cartas` : `${this.nombre(s.quien)} llegó a ${s.cuantas} cartas`, tono: 'rojo', ms: 2700 });
    // Su mano sale volando fuera del ring.
    if (soy) this.mano?.recoger();
    for (let i = 0; i < 14; i++) {
      const a = azar(0, 6.283), lejos = azar(.55, 1.1) * Math.max(this.ring.ancho, this.ring.alto);
      this.volar('reves', this.poseDe(s.quien), this.ring.pantalla(q.x + Math.cos(a) * lejos, q.y + Math.sin(a) * lejos + 200, azar(50, 110), { giro: azar(-9, 9), z: azar(0, 260) }), { ms: azar(900, 1700), arco: azar(.4, 2), vueltas: azar(.5, 2) });
    }
    this.v.fuera.add(s.quien);
    this.contar(s.quien, 0);
    this.sellar(s.quien, 'Nocaut', 'ko');
    await this.pausa(2600);
  }

  async _gana(s) {
    const soy = s.quien === this.yo(), q = this.sitio(s.quien);
    this.ring.senalar(null);
    this.letrero.hidden = true;
    this.ring.sentido(this.v.sentido, false);
    this.ring.celebrar(soy && this.mano ? 'yo' : s.quien);
    if (!soy) this.ring.acercar(s.quien, 4200);
    this.ponerCastigo(0);
    this.sonido.contar('gana', s);
    this.sonido.suena('victoria');
    this.luz(null);
    this.gritar(soy ? '¡Ganaste!' : `Gana ${this.nombre(s.quien)}`, { pie: s.nocaut ? 'Fue el último en pie' : 'Se quedó sin cartas', tono: 'oro', ms: 4900, clase: 'gana' });
    this.chispas.volador(q.x, q.y);
    if (!this.ring.papelillo(soy || this.todos ? 260 : 120)) this.chispas.papelillo(soy || this.todos ? 220 : 90);
    for (let i = 0; i < 5; i++) setTimeout(() => this.chispas.volador(azar(.15, .85) * innerWidth, azar(.12, .5) * innerHeight, TONOS[COLORES[i % 4]]), 500 + i * 520);
    await this.pausa(4900);
  }

  // -- La tribuna ----------------------------------------------------------------------

  // Un objeto cruza el ring y le pega a alguien.
  tirar({ cual, para, de }) {
    if (cual === 'campana') { this.sonido.suena('campana'); this.sacudir(.4); return; }
    const a = this.sitio(para), b = this.nodos.has(de) || de === this.yo() ? this.sitio(de) : { x: azar(0, 1) * innerWidth, y: innerHeight + 60 };
    if (sinMovimiento()) return;
    const n = el('img', { clase: 'objeto', src: `/objetos/${cual}.webp`, alt: '' }), alto = Math.max(140, Math.abs(a.x - b.x) * .32);
    this.gritos.append(n);
    this.sonido.suena('lanza');
    const giro = cual === 'flores' ? 40 : azar(500, 900) * (a.x > b.x ? 1 : -1);
    n.animate(Array.from({ length: 13 }, (_, i) => { const t = i / 12; return { transform: `translate(${b.x + (a.x - b.x) * t}px, ${b.y + (a.y - b.y) * t - 4 * t * (1 - t) * alto}px) translate(-50%,-50%) rotate(${giro * t}deg) scale(${1.5 - .6 * t})` }; }), { duration: 640, fill: 'both' }).finished.then(() => {
      this.sonido.suena(cual === 'flores' ? 'flores' : cual === 'tomate' ? 'tomate' : 'porrazo');
      if (cual === 'flores') this.chispas.volador(a.x, a.y, ['#ff8fb8', '#ffd1e3', '#ffe08a']);
      else { this.temblar(para, 1.3); this.chispas.golpe(a.x, a.y, cual === 'tomate' ? ['#ff2d1a', '#c41208', '#ff8a6a'] : TONOS.oro, .7); }
      if (cual === 'tomate') { const m = el('i', { clase: 'mancha', style: `left:${a.x}px;top:${a.y}px;--g:${azar(0, 360)}deg` }); this.gritos.append(m); setTimeout(() => m.remove(), 2600); }
      n.animate([{ opacity: 1 }, { opacity: 0, transform: `translate(${a.x + azar(-40, 40)}px, ${a.y + 130}px) translate(-50%,-50%) rotate(${giro * 1.4}deg) scale(.8)` }], { duration: cual === 'tomate' ? 60 : 420, easing: 'ease-in' }).finished.then(() => n.remove());
    }).catch(() => n.remove());
  }

  // Un emoji o una frase sube desde donde está quien lo mandó.
  soltar(r, contenido) {
    if (this.gritos.querySelectorAll('.flota').length > 26) return;
    const p = this.nodos.has(r.de) || r.de === this.yo() ? this.sitio(r.de) : { x: azar(.12, .88) * innerWidth, y: innerHeight * .86 };
    const n = el('span', { clase: 'flota', style: `left:${p.x + azar(-22, 22)}px;top:${p.y - 26}px;--x:${azar(-50, 50)}px;--g:${azar(-14, 14)}deg` }, contenido, el('small', {}, r.nombre));
    this.gritos.append(n);
    setTimeout(() => n.remove(), 3000);
  }
}
