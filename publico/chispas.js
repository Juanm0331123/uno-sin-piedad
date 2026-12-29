import { azar, sinMovimiento } from '/comun.js';

export const TONOS = {
  rojo: ['#ff3b3f', '#ff8a5c', '#ffd9a0'], amarillo: ['#ffb400', '#ffd95a', '#fff3c2'], verde: ['#19c25d', '#7df0a6', '#e2ffd9'], azul: ['#2f7bff', '#84b8ff', '#e4f1ff'],
  oro: ['#ffb52e', '#ffe08a', '#fff7dc'], fuego: ['#ff4a12', '#ff9a1f', '#ffe27a'],
};
const PAPELES = ['#e3182d', '#ffb400', '#0fa04b', '#1163e6', '#fff7e6', '#ffcf5a'];

// Chispas, humo, fuego y papelillo en un solo lienzo. Solo gasta mientras haya algo vivo.
export class Chispas {
  constructor(lienzo) {
    this.lienzo = lienzo;
    this.c = lienzo.getContext('2d');
    this.vivas = [];
    this.escala = Math.min(devicePixelRatio, 1.25);
    this.nube = this.sello(64, [[0, 'rgb(255 255 255 / .5)'], [.5, 'rgb(255 255 255 / .16)'], [1, 'rgb(255 255 255 / 0)']]);
    this.medir();
    addEventListener('resize', () => this.medir());
  }

  medir() { this.lienzo.width = innerWidth * this.escala; this.lienzo.height = innerHeight * this.escala; }

  sello(lado, paradas) {
    const l = document.createElement('canvas');
    l.width = l.height = lado;
    const c = l.getContext('2d'), g = c.createRadialGradient(lado / 2, lado / 2, 0, lado / 2, lado / 2, lado / 2);
    for (const [en, color] of paradas) g.addColorStop(en, color);
    c.fillStyle = g;
    c.fillRect(0, 0, lado, lado);
    return l;
  }
  brillo(color) {
    this.brillos ??= new Map();
    if (!this.brillos.has(color)) this.brillos.set(color, this.sello(48, [[0, '#fff'], [.22, color], [1, 'transparent']]));
    return this.brillos.get(color);
  }

  sumar(lote) {
    if (sinMovimiento() || document.hidden) return;
    const tope = matchMedia('(pointer: coarse)').matches ? 170 : 380;
    this.vivas.push(...lote.slice(0, Math.max(0, tope - this.vivas.length)));
    if (this.andando) return;
    this.andando = true;
    this.antes = performance.now();
    requestAnimationFrame((t) => this.cuadro(t));
  }

  golpe(x, y, tonos = TONOS.oro, fuerza = 1) {
    const n = Math.round(18 + 22 * fuerza);
    this.sumar([
      ...Array.from({ length: n }, () => { const a = azar(0, 6.283), v = azar(260, 900) * (.6 + fuerza * .5); return { tipo: 'raya', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * .72, roce: 4.2, cae: 500, vida: azar(.28, .62), ancho: azar(1.5, 3.6), color: tonos[Math.floor(azar(0, tonos.length))] }; }),
      ...Array.from({ length: Math.round(8 * fuerza) }, () => { const a = azar(0, 6.283), v = azar(40, 240); return { tipo: 'brasa', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 90, roce: 1.4, cae: 240, vida: azar(.5, 1.1), ancho: azar(6, 14), color: tonos[1] }; }),
    ]);
  }
  humo(x, y, n = 10, color = null) {
    this.sumar(Array.from({ length: n }, () => { const a = azar(0, 6.283), v = azar(20, 190); return { tipo: 'humo', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * .55 - 24, roce: 2.2, cae: -36, vida: azar(.7, 1.5), ancho: azar(50, 120), color }; }));
  }
  fuego(x, y, ancho = 120, n = 34) {
    this.sumar(Array.from({ length: n }, () => ({ tipo: 'llama', x: x + azar(-ancho / 2, ancho / 2), y: y + azar(-10, 24), vx: azar(-26, 26), vy: azar(-330, -120), roce: .8, cae: -90, vida: azar(.35, .9), espera: azar(0, .3), ancho: azar(24, 62), color: TONOS.fuego[Math.floor(azar(0, 3))] })));
  }
  estallido(x, y) {
    this.golpe(x, y, TONOS.fuego, 2.4);
    this.fuego(x, y, 260, 46);
    this.humo(x, y, 16);
    this.sumar([{ tipo: 'onda', x, y, vx: 0, vy: 0, roce: 0, cae: 0, vida: .6, ancho: 560, color: '#ffe6b0' }]);
  }
  onda(x, y, color = '#fff', ancho = 420) { this.sumar([{ tipo: 'onda', x, y, vx: 0, vy: 0, roce: 0, cae: 0, vida: .55, ancho, color }]); }
  papelillo(n = 170) {
    this.sumar(Array.from({ length: n }, (_, i) => ({ tipo: 'papel', x: azar(0, innerWidth), y: azar(-innerHeight * .7, -10), vx: azar(-24, 24), vy: azar(120, 280), roce: 0, cae: 14, vida: azar(4.5, 7), ancho: azar(7, 14), giro: azar(0, 6), gira: azar(2, 7), color: PAPELES[i % PAPELES.length] })));
  }
  volador(x, y, tonos = TONOS.oro) {
    this.sumar(Array.from({ length: 46 }, (_, i) => { const a = i / 46 * 6.283, v = azar(200, 430); return { tipo: 'raya', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, roce: 1.7, cae: 190, vida: azar(.7, 1.25), ancho: azar(1.6, 3), color: tonos[i % tonos.length] }; }));
  }

  cuadro(ahora) {
    const dt = Math.min(.05, Math.max(0, (ahora - this.antes) / 1000)), { c, escala } = this;
    this.antes = ahora;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.lienzo.width, this.lienzo.height);
    c.scale(escala, escala);
    this.vivas = this.vivas.filter((p) => {
      if (p.espera > 0) { p.espera -= dt; return true; }
      p.va = (p.va ?? 0) + dt / p.vida;
      if (p.va >= 1 || p.y > innerHeight + 60) return false;
      const freno = Math.exp(-p.roce * dt);
      p.vx *= freno;
      p.vy = p.vy * freno + p.cae * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const queda = 1 - p.va;
      if (p.tipo === 'papel') {
        p.giro += p.gira * dt;
        c.globalCompositeOperation = 'source-over';
        c.globalAlpha = Math.min(1, queda * 4);
        c.fillStyle = p.color;
        c.save();
        c.translate(p.x + Math.sin(p.giro) * 14, p.y);
        c.rotate(p.giro * .6);
        c.scale(1, Math.cos(p.giro * 1.3));
        c.fillRect(-p.ancho / 2, -p.ancho * .34, p.ancho, p.ancho * .68);
        c.restore();
      } else if (p.tipo === 'humo') {
        const d = p.ancho * (.6 + p.va * 1.5);
        c.globalCompositeOperation = 'source-over';
        c.globalAlpha = queda * .5;
        c.drawImage(this.nube, p.x - d / 2, p.y - d / 2, d, d);
      } else if (p.tipo === 'onda') {
        c.globalCompositeOperation = 'lighter';
        c.globalAlpha = queda * .8;
        c.strokeStyle = p.color;
        c.lineWidth = 26 * queda;
        c.beginPath();
        const r = p.ancho * (1 - (1 - p.va) ** 3);
        c.ellipse(p.x, p.y, r, r * .66, 0, 0, 7);
        c.stroke();
      } else if (p.tipo === 'raya') {
        c.globalCompositeOperation = 'lighter';
        c.globalAlpha = Math.min(1, queda * 1.8);
        c.strokeStyle = p.color;
        c.lineWidth = p.ancho * queda + .5;
        c.lineCap = 'round';
        c.beginPath();
        c.moveTo(p.x, p.y);
        c.lineTo(p.x - p.vx * .035, p.y - p.vy * .035);
        c.stroke();
      } else {
        const d = p.ancho * (p.tipo === 'llama' ? .5 + queda : queda) ;
        c.globalCompositeOperation = 'lighter';
        c.globalAlpha = queda * (p.tipo === 'llama' ? .75 : 1);
        c.drawImage(this.brillo(p.color), p.x - d / 2, p.y - d / 2, d, d);
      }
      return true;
    });
    c.globalAlpha = 1;
    if (this.vivas.length) requestAnimationFrame((t) => this.cuadro(t));
    else { this.andando = false; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.lienzo.width, this.lienzo.height); }
  }
}
