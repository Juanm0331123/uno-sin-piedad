import {
  AdditiveBlending, BoxGeometry, BufferAttribute, Color, CylinderGeometry, DirectionalLight, ExtrudeGeometry, Group, HemisphereLight, InstancedBufferAttribute, InstancedMesh, LinearFilter, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  PlaneGeometry, Quaternion, RepeatWrapping, RoundedBoxGeometry, SRGBColorSpace, Scene, ShaderMaterial, ShadowMaterial, Shape, SphereGeometry, Texture, Vector2, Vector3, WebGLRenderTarget, mergeGeometries,
} from './tres.js';

const PI = Math.PI, L = 3.3;
const TINTA = { rojo: '#ff1620', amarillo: '#ffb000', verde: '#0fd04c', azul: '#1566ff' };
const ESQUINERO = ['#cf1226', '#1557d8', '#f2a900', '#0c9443'], CUERDA = ['#1557d8', '#0c9443', '#f2a900', '#cf1226'];
const GENTE = { piel: ['#9c6a4a', '#6d4630', '#c08a68', '#4a2e20'], pelo: ['#15100e', '#241710', '#3d2616', '#59524c'], ropa: ['#3a3a48', '#8d1f22', '#b8ad98', '#22408a', '#a8761c', '#1f6e3c', '#5b2f70', '#17171b'] };
const azar = (a, b) => a + Math.random() * (b - a);
const COLOREAR = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>';

function textura(ruta, color = true) {
  const t = new Texture(), i = new Image();
  t.lista = new Promise((si, no) => { i.onload = () => { t.image = i; t.needsUpdate = true; si(t); }; i.onerror = () => no(new Error(ruta)); });
  i.src = ruta;
  if (color) t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function pintada(g, color, { en = [0, 0, 0], giro = [0, 0, 0] } = {}) {
  const x = g.index ? g.toNonIndexed() : g, c = new Color(color), n = x.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  x.setAttribute('color', new BufferAttribute(a, 3));
  x.deleteAttribute('uv');
  x.rotateX(giro[0]).rotateY(giro[1]).rotateZ(giro[2]).translate(...en);
  return x;
}

// El ring, sus luces y la gente. Todo se tiñe con el color que esté en juego.
export class Arena {
  constructor(escena, nivel) {
    Object.assign(this, { escena, nivel, t: 0, emocion: .1, emocionBase: .1, vibra: 0, faltaGiro: 0 });
    this.color = { actual: new Color('#ffffff'), quiere: new Color('#ffffff'), k: 0, quiereK: 0 };
    this.tono = { value: new Color(1, 1, 1) };
    this.tiempo = { value: 0 };
    this.uTinta = { value: new Color(1, 1, 1) };
    this.uK = { value: 0 };
    this.grupo = new Group();
    escena.add(this.grupo);
    this.lona();
    this.tarima();
    this.luces();
    this.sentido();
    this.haces();
    this.gradas();
  }

  tenido(opciones) {
    const m = new MeshStandardMaterial(opciones);
    m.onBeforeCompile = (s) => {
      s.uniforms.uTono = this.tono;
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uTono;').replace('#include <opaque_fragment>', 'outgoingLight *= uTono;\n#include <opaque_fragment>');
    };
    return m;
  }

  lona() {
    const lado = 2 * L + .5, tela = textura('/ring/lona.webp'), luz = textura('/ring/luz.webp', false);
    this.esperan = [tela.lista, luz.lista];
    const piso = new Mesh(new PlaneGeometry(lado, lado), new ShaderMaterial({
      uniforms: { tela: { value: tela }, luz: { value: luz }, uTinta: this.uTinta, uK: this.uK },
      vertexShader: 'varying vec2 vP; void main() { vP = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform sampler2D tela, luz; uniform vec3 uTinta; uniform float uK; varying vec2 vP;
        float ruido(vec2 p) { return fract(sin(dot(floor(p), vec2(12.9, 78.2))) * 43758.5); }
        void main() { vec3 c = texture2D(tela, vP).rgb; vec2 l = texture2D(luz, vP).rg; l *= l;
          float trama = .97 + .03 * sin(vP.x * 2600.) * sin(vP.y * 2600.);
          vec3 cae = l.r * vec3(1.02, .97, .88) * mix(1.02, .34, uK) + l.g * uTinta * uK * .95 + .02;
          gl_FragColor = vec4(c * cae * trama, 1.);${COLOREAR} }`,
    }));
    const sombra = new Mesh(new PlaneGeometry(lado, lado), new ShadowMaterial({ opacity: .5, transparent: true }));
    sombra.position.z = .004;
    sombra.receiveShadow = true;
    sombra.renderOrder = 1;
    this.grupo.add(piso, sombra);
  }

  tarima() {
    const g = this.grupo, q = L + .3, fal = textura('/ring/faldon.webp');
    this.esperan.push(fal.lista);
    const partes = [pintada(new RoundedBoxGeometry(2 * L + .62, 2 * L + .62, .1, 2, .03), '#141318', { en: [0, 0, -.071] })], cuerdas = [];
    [[-1, 1], [1, 1], [1, -1], [-1, -1]].forEach(([sx, sy], i) => {
      const x = sx * (L + .02), y = sy * (L + .02);
      partes.push(pintada(new CylinderGeometry(.075, .075, 2.72, 14), '#a9a8b0', { en: [x + sx * .13, y + sy * .13, .26], giro: [PI / 2, 0, 0] }));
      partes.push(pintada(new SphereGeometry(.105, 16, 10), '#c9c8d0', { en: [x + sx * .13, y + sy * .13, 1.66] }));
      partes.push(pintada(new RoundedBoxGeometry(.4, .22, 1.3, 4, .09), ESQUINERO[i], { en: [x - sx * .1, y - sy * .1, .86], giro: [0, 0, Math.atan2(sy, sx) + PI / 2] }));
    });
    const e = [[-L, -L], [L, -L], [L, L], [-L, L]];
    for (let k = 0; k < 4; k++) for (let lado = 0; lado < 4; lado++) {
      const c = new CylinderGeometry(.036, .036, 2 * L - .3, 7, 14, true), pos = c.attributes.position, largo = new Float32Array(pos.count);
      for (let i = 0; i < pos.count; i++) { const u = pos.getY(i) / (2 * L) + .5; largo[i] = 4 * u * (1 - u); }
      c.setAttribute('largo', new BufferAttribute(largo, 1));
      const [ax, ay] = e[lado], [bx, by] = e[(lado + 1) % 4], tira = pintada(c, CUERDA[k], { giro: ax === bx ? [0, 0, 0] : [0, 0, PI / 2], en: [(ax + bx) / 2, (ay + by) / 2, .38 + k * .34] });
      cuerdas.push(tira);
      if (k === 0) for (const t of [.33, .67]) partes.push(pintada(new CylinderGeometry(.02, .02, 1.1, 6), '#e5dfd0', { en: [ax + (bx - ax) * t, ay + (by - ay) * t, .89], giro: [PI / 2, 0, 0] }));
    }
    const cuerpo = new Mesh(mergeGeometries(partes), this.tenido({ vertexColors: true, roughness: .34, envMapIntensity: .8 }));
    const mc = this.tenido({ vertexColors: true, roughness: .42, envMapIntensity: .7 }), antes = mc.onBeforeCompile;
    this.uVibra = { value: 0 };
    mc.onBeforeCompile = (s) => {
      antes(s);
      Object.assign(s.uniforms, { uVibra: this.uVibra, uT: this.tiempo });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float largo; uniform float uVibra, uT;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.z += -.035 * largo + sin(uT * 46. + position.z * 9.) * largo * uVibra * .09;');
    };
    g.add(cuerpo, new Mesh(mergeGeometries(cuerdas), mc));

    fal.wrapS = RepeatWrapping;
    const mf = this.tenido({ map: fal, roughness: .6, envMapIntensity: .3 });
    this.led = new MeshBasicMaterial({ color: '#fff' });
    this.brillo = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { uTinta: this.uTinta, uK: this.uK },
      vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform vec3 uTinta; uniform float uK; varying vec2 vP; void main() { vec2 q = abs(vP) - ${(L + .32).toFixed(2)}; float d = length(max(q, 0.)) + min(max(q.x, q.y), 0.); float a = exp(-abs(d) * 5.5) * .55 + exp(-abs(d) * 1.5) * .16; gl_FragColor = vec4(uTinta * a * (.16 + uK), 1.); }`,
    });
    const halo = new Mesh(new PlaneGeometry(2 * L + 5, 2 * L + 5), this.brillo);
    halo.position.z = -.13;
    g.add(halo);
    for (let i = 0; i < 4; i++) {
      const a = i * PI / 2, tela = new Mesh(new PlaneGeometry(2 * L + .6, 1), mf), tubo = new Mesh(new BoxGeometry(2 * L + .66, .035, .05), this.led);
      tela.rotation.set(PI / 2, a, 0);
      tela.rotation.order = 'XYZ';
      tela.quaternion.setFromAxisAngle(new Vector3(0, 0, 1), a).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), PI / 2));
      tela.position.set(q * Math.sin(a), -q * Math.cos(a), -.62);
      tubo.position.set((q + .025) * Math.sin(a), -(q + .025) * Math.cos(a), -.045);
      tubo.rotation.z = a;
      g.add(tela, tubo);
    }
  }

  luces() {
    this.sol = new DirectionalLight('#fff4e0', 2.5);
    this.sol.position.set(-1.7, 2, 9);
    this.sol.castShadow = this.nivel.sombra > 0;
    this.sol.shadow.mapSize.setScalar(this.nivel.sombra || 512);
    Object.assign(this.sol.shadow.camera, { left: -4.4, right: 4.4, top: 4.4, bottom: -4.4, near: 3, far: 14 });
    this.sol.shadow.bias = -.0006;
    this.sol.shadow.radius = 3;
    const cielo = new HemisphereLight('#fff6ea', '#5a4a58', 1.35);
    cielo.position.set(0, 0, 1);
    this.escena.add(this.sol, this.sol.target, cielo);
  }

  // Las dos flechas del sentido. Con una reversa, se voltean en el aire.
  sentido() {
    const flecha = (giro) => {
      const f = new Shape(), a0 = giro + 1.72, a1 = giro + .55, punto = (r, a) => [r * Math.cos(a), r * Math.sin(a)], n = 26;
      for (let i = 0; i <= n; i++) f[i ? 'lineTo' : 'moveTo'](...punto(1.97, a0 + (a1 - a0) * i / n));
      f.lineTo(...punto(2.17, a1)); f.lineTo(...punto(1.89, a1 - .235)); f.lineTo(...punto(1.61, a1));
      for (let i = n; i >= 0; i--) f.lineTo(...punto(1.81, a0 + (a1 - a0) * i / n));
      return new ExtrudeGeometry(f, { depth: .05, bevelThickness: .018, bevelSize: .018, bevelSegments: 2, curveSegments: 2 }).translate(0, 0, -.025);
    };
    const m = new MeshStandardMaterial({ color: '#fff3d8', roughness: .4, emissive: '#fff0cc', emissiveIntensity: .22 });
    this.ronda = new Mesh(mergeGeometries([flecha(.7), flecha(.7 + PI)]), m);
    this.ronda.castShadow = true;
    this.vuelta = new Group();
    this.vuelta.add(this.ronda);
    this.vuelta.position.z = .075;
    this.giro = { x: 0, v: 0, quiere: 0 };
    this.grupo.add(this.vuelta);
  }

  // El reflector que apunta a quien tiene el turno, y los haces que barren la arena.
  haces() {
    this.uAng = { value: 0 };
    this.uSenala = { value: 0 };
    this.senal = new Mesh(new PlaneGeometry(6.6, 6.6), new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { uAng: this.uAng, uSenala: this.uSenala },
      vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform float uAng, uSenala; varying vec2 vP; void main() { float r = length(vP), a = atan(vP.y, vP.x) - uAng; a = abs(mod(a + 3.14159, 6.28318) - 3.14159); float f = smoothstep(.4, .06, a) * smoothstep(.95, 1.45, r) * smoothstep(3.25, 2.3, r); gl_FragColor = vec4(vec3(1., .92, .68) * f * .42 * uSenala, 1.); }',
    }));
    this.senal.position.z = .012;
    this.senal.renderOrder = 2;
    const cono = new CylinderGeometry(.1, 1, 1, 28, 1, true).translate(0, -.5, 0), rayo = () => new Mesh(cono, new ShaderMaterial({
      transparent: true, depthWrite: false, side: 2, blending: AdditiveBlending, uniforms: { c: { value: new Color('#fff') }, k: { value: 0 } },
      vertexShader: 'varying float vL; varying vec3 vN, vE; void main() { vL = -position.y; vec4 p = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * vec3(position.x, 0., position.z)); vE = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform vec3 c; uniform float k; varying float vL; varying vec3 vN, vE; void main() { float f = pow(abs(dot(normalize(vN), normalize(vE))), 1.8); gl_FragColor = vec4(c * k * f * smoothstep(0., .12, vL) * (1. - vL) , 1.); }',
    }));
    this.foco = rayo();
    this.focoEn = new Vector3();
    this.moviles = Array.from({ length: this.nivel.haces }, (_, i) => { const r = rayo(); r.fase = i * 1.7; r.position.set([-6.5, 6.5, -3.4, 3.4][i], [5.4, 5.4, 8, 8][i], 8.5); r.material.uniforms.k.value = .16; return r; });
    this.grupo.add(this.senal, this.foco, ...this.moviles);
    this.foco.visible = false;
  }
  tender(rayo, hacia, ancho) {
    const d = hacia.clone().sub(rayo.position), largo = d.length();
    rayo.quaternion.setFromUnitVectors(new Vector3(0, -1, 0), d.normalize());
    rayo.scale.set(ancho, largo, ancho);
  }

  // El público va en su propia escena: se dibuja chico y desenfocado, como lo vería una cámara de televisión.
  gradas() {
    this.detras = new Scene();
    const { filas, salto } = this.nivel, bola = (r, en, parte) => { const g = new SphereGeometry(1, 8, 6).scale(...r).translate(...en); g.setAttribute('parte', new BufferAttribute(new Float32Array(g.attributes.position.count).fill(parte), 1)); g.deleteAttribute('uv'); return g; };
    const cuerpo = [bola([.105, .088, .128], [0, 0, .98], 0), bola([.113, .1, .112], [-.024, 0, 1.03], 1), bola([.125, .235, .13], [-.02, 0, .7], 2), bola([.14, .19, .3], [0, 0, .45], 2)];
    const brazo = (l) => [bola([.05, .05, .2], [.05, l * .27, .92], 2), bola([.04, .04, .17], [.1, l * .26, 1.22], 0), bola([.052, .045, .06], [.1, l * .25, 1.4], 0)];
    const van = [[], []];
    this.porFila = [[], []];
    for (let f = 0; f < filas; f++) {
      const r = 5.35 + f * .84, z = -1.1 + f * .37, n = Math.floor(2 * PI * r / salto);
      for (let i = 0; i < n; i++) {
        if (Math.random() < .05) continue;
        const a = 2 * PI * (i + azar(-.18, .18) + (f % 2) * .5) / n, q = r / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) ** .55;
        van[Math.random() < .3 ? 1 : 0].push([q * Math.cos(a), q * Math.sin(a), z + azar(-.06, .1), a + PI + azar(-.25, .25)]);
      }
      van.forEach((x, i) => this.porFila[i].push(x.length));
    }
    this.uGente = { uT: this.tiempo, uEmocion: { value: .1 }, uTinta: this.uTinta, uK: this.uK, uOjo: { value: new Vector2(0, -1) } };
    const material = new ShaderMaterial({
      uniforms: this.uGente,
      vertexShader: `attribute float parte; attribute vec4 aSitio; attribute vec3 aPiel, aPelo, aRopa; attribute float aFase; uniform float uT, uEmocion, uK; uniform vec3 uTinta; uniform vec2 uOjo; varying vec3 vC;
        void main() { float c = cos(aSitio.w), s = sin(aSitio.w); mat2 g = mat2(c, s, -s, c);
          float cerca = smoothstep(.45, .62, dot(normalize(aSitio.xy), uOjo));
          vec3 p = position; float brinca = abs(sin(uT * (5. + aFase * 2.6) + aFase * 40.)) * uEmocion * (.35 + aFase);
          p.x += sin(uT * (1.4 + aFase) + aFase * 30.) * .03 * p.z; p.y += sin(uT * (1.1 + aFase * 2.) + aFase * 9.) * .035 * p.z; p.z += brinca * .34;
          p.xy = g * p.xy; p = p * (1. - cerca) + aSitio.xyz; vec3 n = normal; n.xy = g * n.xy;
          vec3 l = vec3(0., 0., 1.6) - p; float d = length(l); float dif = max(0., dot(n, l / d)) / (1. + d * d * .012), borde = max(0., n.z) * .13;
          vec3 base = parte < .5 ? aPiel : parte < 1.5 ? aPelo : aRopa;
          vec3 luz = vec3(1., .93, .84) * dif * mix(1.25, .3, uK) + uTinta * uK * dif * 1.5 + vec3(.55, .65, 1.) * borde * mix(1., .4, uK) + uTinta * uK * borde;
          vC = base * luz * smoothstep(17., 6., length(aSitio.xy)); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
      fragmentShader: 'varying vec3 vC; void main() { gl_FragColor = vec4(sqrt(vC), 1.); }',
    });
    this.gente = van.map((lista, k) => {
      const g = mergeGeometries(k ? [...cuerpo, ...brazo(1), ...brazo(-1)] : cuerpo), m = new InstancedMesh(g, material, lista.length), col = (nombre, de) => { const a = new Float32Array(lista.length * 3), c = new Color(); lista.forEach((_, i) => { c.set(de[Math.floor(Math.random() * de.length)]).multiplyScalar(azar(.75, 1.2)); a.set([c.r, c.g, c.b], i * 3); }); g.setAttribute(nombre, new InstancedBufferAttribute(a, 3)); };
      g.setAttribute('aSitio', new InstancedBufferAttribute(new Float32Array(lista.flat()), 4));
      g.setAttribute('aFase', new InstancedBufferAttribute(new Float32Array(lista.map(() => Math.random())), 1));
      col('aPiel', GENTE.piel); col('aPelo', GENTE.pelo); col('aRopa', GENTE.ropa);
      for (let i = 0; i < lista.length; i++) m.setMatrixAt(i, new Matrix4());
      m.frustumCulled = false;
      this.detras.add(m);
      return m;
    });
    // Los flashes de las cámaras
    const todos = van.flat().filter((_, i) => i % 7 === 0), fg = new PlaneGeometry(.17, .17);
    fg.setAttribute('aSitio', new InstancedBufferAttribute(new Float32Array(todos.flatMap(([x, y, z]) => [x, y, z + 1.1, Math.random()])), 4));
    const flashes = new InstancedMesh(fg, new ShaderMaterial({
      uniforms: { uT: this.tiempo, uEmocion: this.uGente.uEmocion, uOjo: this.uGente.uOjo }, transparent: true, depthWrite: false, blending: AdditiveBlending,
      vertexShader: 'attribute vec4 aSitio; uniform float uT, uEmocion; uniform vec2 uOjo; varying float vB; varying vec2 vP; void main() { vP = position.xy / .085; float c = fract(uT * (.11 + uEmocion * .25) + aSitio.w * 7.); vB = smoothstep(.035, .0, c) * step(dot(normalize(aSitio.xy), uOjo), .4); vec4 p = viewMatrix * vec4(aSitio.xyz, 1.); p.xy += position.xy * (vB > .01 ? 1. : 0.); gl_Position = projectionMatrix * p; }',
      fragmentShader: 'varying float vB; varying vec2 vP; void main() { gl_FragColor = vec4(vec3(1., .97, .92) * vB * smoothstep(1., .5, length(vP)), 1.); }',
    }), todos.length);
    for (let i = 0; i < todos.length; i++) flashes.setMatrixAt(i, new Matrix4());
    flashes.frustumCulled = false;
    this.detras.add(flashes);

    // Tarea de desenfoque y el fondo de toda la pantalla
    const lienzo = () => { const r = new WebGLRenderTarget(8, 8, { minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: true }); r.texture.generateMipmaps = false; return r; };
    this.crudo = lienzo();
    this.blando = lienzo();
    this.blando.depthBuffer = false;
    const pleno = 'varying vec2 vP; void main() { vP = uv; gl_Position = vec4(position.xy * 2., .9999, 1.); }';
    this.lente = new Mesh(new PlaneGeometry(1, 1), new ShaderMaterial({
      depthTest: false, depthWrite: false, uniforms: { t: { value: this.crudo.texture }, px: { value: new Vector2() } }, vertexShader: pleno,
      fragmentShader: `uniform sampler2D t; uniform vec2 px; varying vec2 vP; void main() { vec3 s = vec3(0.); float w = 0.;
        for (int i = 0; i < 26; i++) { float r = sqrt((float(i) + .5) / 26.) * 3.7, a = float(i) * 2.39996; vec3 c = texture2D(t, vP + vec2(cos(a), sin(a)) * r * px).rgb; c *= c; float l = max(c.r, max(c.g, c.b)), q = 1. + l * l * 14.; s += c * q; w += q; }
        gl_FragColor = vec4(sqrt(s / w), 1.); }`,
    }));
    this.lente.frustumCulled = false;
    this.escenaLente = new Scene();
    this.escenaLente.add(this.lente);
    const telon = new Mesh(new PlaneGeometry(1, 1), new ShaderMaterial({
      depthTest: false, depthWrite: false, uniforms: { t: { value: this.blando.texture }, uTinta: this.uTinta, uK: this.uK }, vertexShader: pleno,
      fragmentShader: `uniform sampler2D t; uniform vec3 uTinta; uniform float uK; varying vec2 vP; void main() { vec3 c = texture2D(t, vP).rgb; c *= c; vec2 q = vP - .5; float v = 1. - dot(q, q) * 1.1; gl_FragColor = vec4((c * 1.25 + vec3(.0035, .0028, .005) + uTinta * uK * .006) * v, 1.);${COLOREAR} }`,
    }));
    telon.frustumCulled = false;
    telon.renderOrder = -100;
    this.escena.add(telon);
  }

  medir(ancho, alto) {
    const e = this.nivel.fondo, w = Math.max(64, Math.round(ancho * e)), h = Math.max(64, Math.round(alto * e));
    this.crudo.setSize(w, h);
    this.blando.setSize(w, h);
    this.lente.material.uniforms.px.value.set(Math.max(w, h) / 640 / w, Math.max(w, h) / 640 / h);
  }

  // -- Órdenes -----------------------------------------------------------------------

  luz(color, ya) {
    this.color.quiereK = color ? 1 : 0;
    if (color) this.color.quiere.set(TINTA[color]);
    if (ya) { this.color.k = this.color.quiereK; this.color.actual.copy(this.color.quiere); }
    else this.vibra = Math.max(this.vibra, .12);
  }
  senalar(punto) {
    this.quiereSenal = punto ? 1 : 0;
    if (!punto) return;
    let a = Math.atan2(punto.y, punto.x);
    if (this.angulo != null) a += Math.round((this.angulo - a) / (2 * PI)) * 2 * PI;
    this.angulo = a;
    this.focoQuiere = punto.clone();
  }
  voltear(sentido) { this.giro.quiere = sentido < 0 ? PI : 0; }
  animar(cuanto) { this.emocion = Math.min(1, Math.max(this.emocion, cuanto)); }

  cuadro(dt, camara, cuadros, render) {
    this.t += dt;
    this.tiempo.value = this.t % 1000;
    const c = this.color, va = 1 - Math.exp(-dt * 5.5);
    c.k += (c.quiereK - c.k) * va;
    c.actual.lerp(c.quiere, va);
    this.uTinta.value.copy(c.actual);
    this.uK.value = c.k;
    // Las piezas del ring toman el color, pero sin perder el suyo.
    this.tono.value.setRGB(1, 1, 1).lerp(new Color(c.actual.r * .9 + .22, c.actual.g * .9 + .22, c.actual.b * .9 + .22), c.k * .72);
    this.led.color.setRGB(.55, .52, .6).lerp(c.actual.clone().lerp(new Color(1, 1, 1), .35).multiplyScalar(1.7), c.k);
    this.emocion += (this.emocionBase - this.emocion) * (1 - Math.exp(-dt * .9));
    this.uGente.uEmocion.value = this.emocion;
    this.vibra *= Math.exp(-dt * 3.2);
    this.uVibra.value = this.vibra;

    const g = this.giro;
    g.v += ((g.quiere - g.x) * 46 - g.v * 8.5) * dt;
    g.x += g.v * dt;
    this.vuelta.rotation.x = g.x;
    this.vuelta.position.z = .075 + Math.abs(Math.sin(g.x)) * 1.9;
    this.ronda.rotation.z -= dt * (.34 + Math.abs(g.v) * .5);

    this.uSenala.value += ((this.quiereSenal ?? 0) - this.uSenala.value) * va;
    if (this.angulo != null) this.uAng.value += (this.angulo - this.uAng.value) * (1 - Math.exp(-dt * 7));
    this.foco.visible = this.uSenala.value > .02 && Boolean(this.focoQuiere);
    if (this.foco.visible) {
      this.focoEn.lerp(this.focoQuiere, 1 - Math.exp(-dt * 6));
      this.foco.position.set(this.focoEn.x * .35, this.focoEn.y * .35 + .8, 9.5);
      this.tender(this.foco, this.focoEn, .95);
      this.foco.material.uniforms.k.value = .2 * this.uSenala.value;
      this.foco.material.uniforms.c.value.set('#ffe9b8');
    }
    this.moviles.forEach((r, i) => {
      const f = this.t * (.35 + this.emocion * .8) + r.fase;
      this.tender(r, new Vector3(Math.sin(f) * 3.4, 1.6 + Math.cos(f * .8) * 2.4, 0), .85);
      r.material.uniforms.c.value.set('#ffe7c4').lerp(c.actual, c.k * .9);
      r.material.uniforms.k.value = (.1 + this.emocion * .16) * (i < 2 ? 1 : .8);
    });

    if (cuadros % this.nivel.cada === 0) {
      this.uGente.uOjo.value.set(camara.position.x, camara.position.y).normalize();
      render.setRenderTarget(this.crudo);
      render.setClearColor(0x000000, 1);
      render.clear();
      render.render(this.detras, camara);
      render.setRenderTarget(this.blando);
      render.render(this.escenaLente, camara);
      render.setRenderTarget(null);
    }
  }
}
