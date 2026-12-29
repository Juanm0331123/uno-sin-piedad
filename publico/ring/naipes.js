import {
  AddEquation, BufferAttribute, BufferGeometry, CanvasTexture, CustomBlending, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, LinearMipmapLinearFilter, Matrix4, MeshStandardMaterial, OneFactor, OneMinusSrcAlphaFactor,
  PlaneGeometry, Quaternion, SRGBColorSpace, ShaderMaterial, Vector3,
} from './tres.js';
import { COLORES } from '/cartas.js';

export const PROPORCION = 1.5;
const GRUESO = .013, COLS = 8, CELDA = [248, 368], CARAS = [...COLORES.flatMap((c) => [...'0123456789', 'salta', 'reversa', 'mas2', 'tira', 'mas4', 'todos'].map((t) => `${c}-${t}`)), 'negra-reversa4', 'negra-mas6', 'negra-mas10', 'negra-ruleta', 'reves'];
const DONDE = new Map(CARAS.map((c, i) => [c, i]));
export const cara = (id) => DONDE.get(id.split('.')[0]);
const DORSO = DONDE.get('reves');

// Una carta de verdad: esquinas redondas, canto y suficientes tiras para poderla doblar.
function geometria() {
  const w = .5, h = PROPORCION / 2, r = .078, g = GRUESO / 2, filas = [];
  for (let i = 0; i <= 5; i++) { const a = i / 5 * Math.PI / 2; filas.push([-h + r - r * Math.cos(a), w - r + r * Math.sin(a)]); }
  for (let i = 1; i < 8; i++) filas.push([-h + r + (2 * h - 2 * r) * i / 8, w]);
  for (let i = 5; i >= 0; i--) { const a = i / 5 * Math.PI / 2; filas.push([h - r + r * Math.cos(a), w - r + r * Math.sin(a)]); }
  const p = [], n = [], uv = [], lado = [], ix = [];
  const punto = (x, y, z, nx, ny, nz, l) => { p.push(x, y, z); n.push(nx, ny, nz); uv.push(l === 1 ? .5 - x : x + .5, y / PROPORCION + .5); lado.push(l); return lado.length - 1; };
  for (const l of [0, 1]) {
    const z = l ? -g : g, van = filas.map(([y, x]) => [punto(-x, y, z, 0, 0, l ? -1 : 1, l), punto(x, y, z, 0, 0, l ? -1 : 1, l)]);
    for (let i = 1; i < van.length; i++) { const [a, b] = van[i - 1], [c, d] = van[i]; ix.push(...(l ? [a, d, b, a, c, d] : [a, b, d, a, d, c])); }
  }
  const borde = [...filas.map(([y, x]) => [x, y]), ...filas.map(([y, x]) => [-x, y]).reverse()];
  borde.forEach(([x, y], i) => {
    const [X, Y] = borde[(i + 1) % borde.length], d = Math.hypot(X - x, Y - y) || 1, nx = (Y - y) / d, ny = -(X - x) / d;
    const a = punto(x, y, g, nx, ny, 0, 2), b = punto(x, y, -g, nx, ny, 0, 2), c = punto(X, Y, g, nx, ny, 0, 2), e = punto(X, Y, -g, nx, ny, 0, 2);
    ix.push(a, b, e, a, e, c);
  });
  const q = new BufferGeometry();
  q.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
  q.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3));
  q.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  q.setAttribute('lado', new BufferAttribute(new Float32Array(lado), 1));
  q.setIndex(ix);
  return q;
}

// Todas las caras en una sola imagen: así las cartas de la pantalla salen en un solo dibujo.
export async function cargarCaras(anisotropia) {
  const filas = Math.ceil(CARAS.length / COLS), l = document.createElement('canvas');
  l.width = 2048;
  l.height = filas * CELDA[1];
  const c = l.getContext('2d');
  await Promise.all(CARAS.map(async (cual, i) => {
    const img = new Image();
    img.src = `/cartas/${cual}.webp`;
    await img.decode();
    const x = (i % COLS) * CELDA[0], y = Math.floor(i / COLS) * CELDA[1];
    c.fillStyle = cual === 'reves' ? '#fbf3df' : '#fff8ea';
    c.fillRect(x, y, ...CELDA);
    c.drawImage(img, x + 4, y + 4, 240, 360);
  }));
  const t = new CanvasTexture(l);
  t.colorSpace = SRGBColorSpace;
  t.minFilter = LinearMipmapLinearFilter;
  t.anisotropy = anisotropia;
  t.flipY = false;
  t.medidas = [(CELDA[0]) / l.width, CELDA[1] / l.height, 4 / l.width, 4 / l.height, 240 / l.width, 360 / l.height];
  return t;
}

const TOPE = 460;
const m4 = new Matrix4(), esc = new Vector3();

export class Naipes {
  constructor(atlas) {
    const g = geometria();
    this.celda = new InstancedBufferAttribute(new Float32Array(TOPE * 2), 2).setUsage(DynamicDrawUsage);
    this.modo = new InstancedBufferAttribute(new Float32Array(TOPE * 4), 4).setUsage(DynamicDrawUsage);
    g.setAttribute('aCelda', this.celda);
    g.setAttribute('aModo', this.modo);
    const [w, h, bx, by, cw, ch] = atlas.medidas;
    this.lugares = CARAS.map((_, i) => [(i % COLS) * w + bx, Math.floor(i / COLS) * h + by]);
    const mat = new MeshStandardMaterial({ roughness: .36, metalness: 0, envMapIntensity: .55 });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uCaras: { value: atlas }, uTam: { value: [cw, ch] }, uDorso: { value: this.lugares[DORSO] } });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float lado; attribute vec2 aCelda; attribute vec4 aModo; uniform vec2 uTam, uDorso; varying vec2 vCara; varying vec4 vModo; varying float vLado;')
        // La carta se dobla a lo largo, como cuando se lanza.
        .replace('#include <beginnormal_vertex>', 'float dob = position.y * aModo.x; vec3 objectNormal = vec3(normal.x, normal.y * cos(dob) - normal.z * sin(dob), normal.y * sin(dob) + normal.z * cos(dob));')
        .replace('#include <begin_vertex>', 'vec3 transformed = position; if (abs(aModo.x) > .001) { transformed.y = sin(dob) / aModo.x - position.z * sin(dob); transformed.z = position.z * cos(dob) + (1. - cos(dob)) / aModo.x; } vLado = lado; vModo = aModo; vCara = (lado > .5 && lado < 1.5 ? uDorso : aCelda) + vec2(uv.x, 1. - uv.y) * uTam;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uCaras; varying vec2 vCara; varying vec4 vModo; varying float vLado;')
        .replace('#include <map_fragment>', 'diffuseColor.rgb = vLado > 1.5 ? vec3(.78, .72, .6) : texture2D(uCaras, vCara).rgb;')
        // Las que van en la mano se ven con su color propio y solo toman el brillo de la escena.
        .replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, diffuseColor.rgb * (.8 + .2 * abs(normalize(vNormal).z)) + totalSpecular * .5, vModo.w); outgoingLight = outgoingLight * (1. - vModo.y) + vec3(1., .84, .5) * vModo.z;\n#include <opaque_fragment>');
    };
    this.malla = new InstancedMesh(g, mat, TOPE);
    this.malla.instanceMatrix.setUsage(DynamicDrawUsage);
    this.malla.frustumCulled = false;
    this.malla.castShadow = this.malla.receiveShadow = true;
    this.crearSellos();
    this.van = this.sellan = 0;
  }

  // Sombras blandas y halos detrás de cada carta de la mano.
  crearSellos() {
    const g = new PlaneGeometry(1, 1);
    this.tinta = new InstancedBufferAttribute(new Float32Array(TOPE * 4), 4).setUsage(DynamicDrawUsage);
    g.setAttribute('aTinta', this.tinta);
    this.sellos = new InstancedMesh(g, new ShaderMaterial({
      transparent: true, depthWrite: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneMinusSrcAlphaFactor,
      vertexShader: 'attribute vec4 aTinta; varying vec4 vT; varying vec2 vP; void main() { vT = aTinta; vP = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec4 vT; varying vec2 vP; void main() { vec2 q = max(abs(vP) - vec2(.58, .7), 0.) / vec2(.42, .3); float a = pow(max(0., 1. - length(q)), 1.7); gl_FragColor = vec4(vT.rgb * a, vT.a * a); }',
    }), TOPE);
    this.sellos.instanceMatrix.setUsage(DynamicDrawUsage);
    this.sellos.frustumCulled = false;
    this.sellos.renderOrder = 5;
  }

  empezar() { this.van = this.sellan = 0; }
  // Dibuja una carta: dónde, cómo va girada, su ancho y cuatro perillas (doblez, apagada, encendida, luz propia).
  poner(cual, p, q, s, doblez = 0, apaga = 0, brilla = 0, propia = 0) {
    if (this.van >= TOPE) return;
    const i = this.van++, [u, v] = this.lugares[cual ?? DORSO];
    this.malla.setMatrixAt(i, m4.compose(p, q, esc.setScalar(s)));
    this.celda.array[i * 2] = u;
    this.celda.array[i * 2 + 1] = v;
    this.modo.array.set([doblez, apaga, brilla, propia], i * 4);
  }
  sello(p, q, ancho, alto, r, g, b, a) {
    if (this.sellan >= TOPE) return;
    const i = this.sellan++;
    this.sellos.setMatrixAt(i, m4.compose(p, q, esc.set(ancho, alto, 1)));
    this.tinta.array.set([r, g, b, a], i * 4);
  }
  acabar() {
    this.malla.count = this.van;
    this.sellos.count = this.sellan;
    this.sellos.visible = this.sellan > 0;
    for (const a of [this.malla.instanceMatrix, this.celda, this.modo, this.sellos.instanceMatrix, this.tinta]) a.needsUpdate = true;
  }
}
export const quieta = new Quaternion();
