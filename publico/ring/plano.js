import { Camara } from '/camara.js';
import { azar, el, imagenCarta, sinMovimiento } from '/comun.js';

// El ring en imagen, para mientras carga el 3D y para equipos sin aceleración gráfica.
export class Plano {
  constructor(raiz) {
    this.raiz = raiz;
    this.cam = new Camara();
    this.fondos = el('div', { clase: 'fondos' });
    this.mundo = el('div', { clase: 'mundo' });
    this.vuelo = el('div', { clase: 'mundo vuelo' });
    this.rueda = el('div', { clase: 'plano rueda' }, el('img', { src: '/ring/sentido.svg', alt: '' }));
    this.haz = el('div', { clase: 'plano haz', hidden: true }, el('i'));
    this.pila = el('div', { clase: 'monton' });
    this.tirada = el('div', { clase: 'tirada' });
    this.mundo.append(this.haz, this.rueda, this.pila, this.tirada);
    this.capas = [this.fondos, this.mundo, this.vuelo];
    this.sitios = new Map();
    this.altoPila = .17;
  }
  encender() {}
  apagar() { for (const c of this.capas) c.remove(); }
  poner() {}

  get forma() { return this.cam.forma; }
  get k() { return this.cam.k; }
  get carta() { return this.cam.carta; }
  medir() {
    const c = this.cam.medir(), { cam, k, cx, cy, f } = c;
    Object.assign(this, { ancho: c.ancho, alto: c.alto, cx, cy });
    for (const m of [this.mundo, this.vuelo]) { m.style.perspective = `${f}px`; m.style.perspectiveOrigin = `${cx}px ${cy}px`; m.style.setProperty('--cx', `${cx}px`); m.style.setProperty('--cy', `${cy}px`); }
    this.fondos.style.cssText = `left:${cx - cam.ancho * k / 2}px;top:${cy - cam.alto * k / 2}px;width:${cam.ancho * k}px;height:${cam.alto * k}px`;
    this.rueda.style.transform = c.matriz(c.suelo(0, 0, { ancho: 5.1, base: 1000 }));
    this.haz.style.transform = c.matriz(c.suelo(0, 0, { ancho: 6.4, base: 1000 }));
    if (this.fondo) this.luz(this.fondo === 'neutro' ? null : this.fondo, true);
    return this;
  }
  ve(...p) { return this.cam.ve(...p); }
  pisa(x, y) { return this.cam.pisa(x, y); }
  suelo(x, y, o) { return this.cam.suelo(x, y, o); }
  pantalla(x, y, ancho, o) { return this.cam.pantalla(x, y, ancho, o); }
  poseDe(id, giro = 0) { const s = this.sitios.get(id) ?? { x: this.cx, y: this.alto }; return this.pantalla(s.x, s.y, 46 * Math.max(.62, this.k), { abajo: true, giro }); }

  luz(color, ya = false) {
    const cual = color ?? 'neutro';
    if (!ya && this.fondo === cual) return;
    this.fondo = cual;
    const nueva = el('img', { src: `/ring/${this.forma}-${cual}.webp`, alt: '' });
    const cambiar = () => {
      if (this.fondo !== cual) return;
      this.fondos.append(nueva);
      const va = nueva.animate([{ opacity: 0 }, { opacity: 1 }], { duration: ya || sinMovimiento() ? 1 : 480, easing: 'ease-out' });
      va.finished.then(() => { while (this.fondos.firstChild !== nueva && this.fondos.contains(nueva)) this.fondos.firstChild.remove(); }).catch(() => {});
    };
    nueva.decode().then(cambiar, cambiar);
  }
  tiradas(van) {
    const hay = new Map([...this.tirada.children].map((n) => [n.dataset.id, n]));
    this.tirada.replaceChildren(...van.map(({ id, pose }) => {
      const n = hay.get(id) ?? el('div', { clase: 'carta quieta', 'data-id': id }, imagenCarta(id, 'cara'));
      n.style.transform = this.cam.matriz(pose);
      return n;
    }));
  }
  monton(cuantas, lugar) {
    const capas = Math.max(cuantas ? 1 : 0, Math.min(9, Math.ceil(cuantas / 14))), marca = `${capas}${this.k}${this.forma}`;
    if (this.marca === marca) return;
    this.marca = marca;
    this.pila.replaceChildren(...Array.from({ length: capas }, (_, i) => el('div', { clase: `carta quieta${i === capas - 1 ? ' encima' : ' canto'}`, style: `transform:${this.cam.matriz(this.suelo(...lugar, { z: .02 * i, giro: .03 }))}` }, imagenCarta('reves', 'cara'))));
  }
  sentido(s, visible = true, brilla = false) {
    this.rueda.classList.toggle('reves', s < 0);
    this.rueda.hidden = !visible;
    if (brilla) this.rueda.animate([{ opacity: 1, filter: 'brightness(3)' }, { opacity: 1, filter: 'none' }], { duration: 700 });
  }
  senalar(id, soy) {
    this.haz.hidden = !id;
    if (!id) return;
    const s = soy ? { x: this.cx, y: this.alto } : this.sitios.get(id);
    if (!s) return;
    const [x, y] = this.pisa(s.x, Math.min(s.y, this.alto * .98));
    let g = Math.atan2(-y, x) * 180 / Math.PI + 90;
    if (this.giro != null) g += Math.round((this.giro - g) / 360) * 360;
    this.giro = g;
    this.haz.firstChild.style.transform = `rotate(${g.toFixed(1)}deg)`;
  }

  suelta(id, pose) {
    const nodo = el('div', { clase: 'carta vuela' }, imagenCarta(id, 'cara'), imagenCarta('reves', 'reves'));
    let en = pose;
    this.vuelo.append(nodo);
    return {
      ir: (hasta, { ms, retardo = 0, ...o }) => {
        const va = nodo.animate(this.cam.camino(en, hasta, o), { duration: sinMovimiento() ? 1 : ms, delay: retardo, fill: 'both' });
        en = hasta;
        return va.finished.catch(() => {});
      },
      quitar: () => nodo.remove(),
    };
  }
  limpiar() { this.vuelo.replaceChildren(); }

  peleadores(van) { this.sitios = new Map(van.map((x) => [x.id, { x: x.x, y: x.y }])); }
  color() { return null; }
  miColor() {}
  ponerDe() {}
  sitio(id) { return this.sitios.get(id) ?? null; }
  enPantalla(id) { return this.sitios.get(id) ?? null; }
  golpe() {}
  celebrar() {}
  acercar() {}
  presentar() {}
  gritar() { return false; }
  castigo() { return false; }
  papelillo() { return false; }
  sacudir(fuerza = 1) {
    if (sinMovimiento()) return;
    const n = 9, pasos = Array.from({ length: n }, (_, i) => { const q = (1 - i / n) * 15 * fuerza; return { transform: `translate(${azar(-q, q).toFixed(1)}px, ${azar(-q, q).toFixed(1)}px) scale(${(1 + .012 * fuerza * (1 - i / n)).toFixed(4)})` }; });
    for (const capa of [this.fondos, this.mundo]) capa.animate([...pasos, { transform: 'none' }], { duration: 300 + 220 * fuerza, easing: 'linear' });
  }
}
