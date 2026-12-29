import { explica } from '/cartas.js';
import { el } from '/comun.js';

// La guía: al pasar el mouse por una carta, o al tocarla en el celular, dice qué hace.
export class Guia {
  constructor({ dos = () => false } = {}) {
    this.dos = dos;
    this.nodo = el('div', { clase: 'guia', id: 'guia', role: 'tooltip', hidden: true });
    document.body.append(this.nodo);
  }
  // `caja` es la carta en la pantalla: el letrero va encima, sin tapar los botones ni salirse.
  mostrar(id, caja, nota = '') {
    clearTimeout(this.reloj);
    const { titulo, texto, va } = explica(id, { dos: this.dos() }), n = this.nodo;
    n.dataset.color = id.split('-')[0];
    n.replaceChildren(el('b', {}, titulo), el('span', {}, texto), el('small', {}, nota || va));
    n.hidden = false;
    const w = n.offsetWidth, h = n.offsetHeight, x = Math.min(innerWidth - w - 8, Math.max(8, caja.x - w / 2));
    let y = caja.arriba;
    for (const m of document.querySelectorAll('#estado:not(:empty), #acciones > *')) {
      const r = m.getBoundingClientRect();
      if (r.width && r.left < x + w && r.right > x && r.top < y && r.bottom > y - h - 12) y = r.top;
    }
    n.style.transform = `translate(${x.toFixed(0)}px, ${Math.max(8, y - h - 10).toFixed(0)}px)`;
  }
  quitar(ms = 0) {
    clearTimeout(this.reloj);
    if (ms) this.reloj = setTimeout(() => this.quitar(), ms);
    else this.nodo.hidden = true;
  }

  // La última carta jugada también se explica.
  mirarMesa(pelea) {
    let encima = false;
    const ver = (ev) => {
      const id = pelea.modo === 'juego' && !ev.target.closest?.('.mano, button, dialog, .bulla, .colores') && pelea.v.tiradas.at(-1), caja = id && pelea.cajaTope();
      const esta = Boolean(caja) && ev.clientX > caja.izquierda && ev.clientX < caja.derecha && ev.clientY > caja.arriba && ev.clientY < caja.abajo;
      if (esta) this.mostrar(id, caja, 'Es la última que jugaron.');
      else if (encima) this.quitar();
      encima = esta;
      if (esta && ev.pointerType !== 'mouse') this.quitar(4000);
    };
    addEventListener('pointerdown', ver);
    addEventListener('pointermove', (ev) => { if (ev.pointerType === 'mouse' && !ev.buttons) ver(ev); }, { passive: true });
  }
}
