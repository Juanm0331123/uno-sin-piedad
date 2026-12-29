import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { qrcode } from './qr.mjs';
import { direcciones, esEstePC, ipsPropias } from './red.js';
import { ErrorDeJuego, METAS, TIEMPOS, Velada } from './velada.js';

const RAIZ = fileURLToPath(new URL('.', import.meta.url));
const PUBLICO = join(RAIZ, 'publico');
const DATOS = process.env.UNO_DATOS ?? join(RAIZ, 'datos');
const PUERTO = Number(process.env.UNO_PUERTO ?? 2416);
if (process.env.UNO_URL && !/^https?:\/\/[^/\s]+\/*$/.test(process.env.UNO_URL)) {
  console.error('UNO_URL debe ser solo la dirección pública, por ejemplo https://mi-pc.ejemplo.net');
  process.exit(1);
}
const ARCHIVO = join(DATOS, 'velada.json');
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json; charset=utf-8', '.bin': 'application/octet-stream',
};

const catalogo = { metas: METAS, tiempos: TIEMPOS };
const publicoConectado = new Map();
const hostsConectados = new Set();
const enviar = (res, evento, datos) => res.write(`event: ${evento}\ndata: ${JSON.stringify(datos)}\n\n`);
const aTodos = (evento, datos) => {
  const mensaje = `event: ${evento}\ndata: ${JSON.stringify(datos)}\n\n`;
  for (const res of [...hostsConectados, ...publicoConectado.keys()]) res.write(mensaje);
};

const PUBLICA = process.env.UNO_URL?.replace(/\/+$/, '');
const buscarRedes = async () => {
  const locales = await direcciones(PUERTO);
  return PUBLICA ? [{ nombre: 'Internet', url: PUBLICA, internet: true }, ...locales] : locales;
};
let redes = await buscarRedes();

// Varios cambios seguidos salen en un solo aviso.
let porAvisar = false;
const avisar = () => {
  porAvisar = false;
  const vista = velada.vista();
  for (const res of hostsConectados) enviar(res, 'estado', { ...vista, redes });
  for (const [res, id] of publicoConectado) {
    const persona = velada.personas.get(id);
    if (persona && persona.clave === res.clave) {
      enviar(res, 'estado', velada.vistaDe(persona, vista));
    } else {
      publicoConectado.delete(res);
      if (persona) persona.conexiones -= 1;
      enviar(res, 'fuera', {});
      res.end();
    }
  }
};
const velada = new Velada({
  rapidez: Number(process.env.UNO_RAPIDEZ ?? 1),
  alCambiar() { if (!porAvisar) { porAvisar = true; setImmediate(() => { if (porAvisar) avisar(); }); } },
  alMover() {
    // Primero se enteran de que empezó la mano y después de lo que pasó en ella.
    if (porAvisar) avisar();
    const deTodos = velada.mesa.vistaDe();
    for (const res of hostsConectados) enviar(res, 'mesa', deTodos);
    for (const [res, id] of publicoConectado) enviar(res, 'mesa', velada.mesa.de(id) ? velada.mesa.vistaDe(id) : deTodos);
  },
  alReaccionar(lote) { aTodos('bulla', lote); },
});

// -- Respaldo en disco -----------------------------------------------------

try {
  velada.restaurar(JSON.parse(await readFile(ARCHIVO, 'utf8')));
  console.log(`Velada recuperada: ${velada.personas.size} personas.`);
} catch (error) {
  if (error.code !== 'ENOENT') console.error('No se pudo leer la velada guardada; empieza una nueva.', error.message);
  velada.vaciar();
}
await mkdir(DATOS, { recursive: true });

let pendiente = null;
const escribir = async () => {
  await writeFile(`${ARCHIVO}.nuevo`, JSON.stringify(velada.aJSON()));
  await rename(`${ARCHIVO}.nuevo`, ARCHIVO);
};
velada.guardar = () => {
  pendiente ??= setTimeout(() => {
    pendiente = null;
    escribir().catch((error) => console.error('No se pudo guardar la velada.', error.message));
  }, 250);
};

// -- Acciones --------------------------------------------------------------

const dePersona = {
  jugar: (p, d) => velada.enMesa(p).jugar(p.id, d),
  tomar: (p) => velada.enMesa(p).tomar(p.id),
  color: (p, d) => velada.enMesa(p).escoger(p.id, d.color),
  uno: (p) => velada.enMesa(p).cantar(p.id),
  pillar: (p, d) => velada.enMesa(p).pillar(p.id, d.a),
  volver: (p) => velada.enMesa(p).despertar(p.id),
  ver: (p, d) => velada.ver(p, d.si),
  reaccionar: (p, d) => velada.reaccionar(p, d),
  salir: (p) => velada.quitar(p.id),
};
const delHost = {
  configurar: (d) => velada.configurar(d),
  pagar: (d) => velada.pagar(d.id, d.pagado === true),
  casa: () => velada.sumarDeLaCasa(),
  empezar: () => velada.empezar(),
  seguir: () => velada.seguir(),
  pausar: (d) => velada.pausar(d.si),
  otra: () => velada.otra(),
  reiniciar: () => velada.reiniciar(),
  quitar: (d) => velada.quitar(d.id),
  liberar: (d) => velada.liberar(d.id),
};

const json = (res, codigo, datos) => {
  res.writeHead(codigo, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(datos ?? {}));
};

async function leerCuerpo(req) {
  let texto = '';
  for await (const trozo of req) {
    texto += trozo;
    if (texto.length > 4096) throw new ErrorDeJuego('El mensaje es demasiado largo.');
  }
  try {
    const datos = JSON.parse(texto || '{}');
    if (datos && typeof datos === 'object' && !Array.isArray(datos)) return datos;
  } catch { /* cae al error de abajo */ }
  throw new ErrorDeJuego('El mensaje no se entiende.');
}

// El nombre de la dirección también cuenta, contra páginas ajenas que apunten a este PC.
// Lo que llega por un túnel sale de este mismo PC, pero viene reenviado: nunca es el host.
const esHost = (req) => {
  if (['x-forwarded-for', 'x-forwarded-host', 'forwarded', 'cf-connecting-ip'].some((h) => req.headers[h])) return false;
  const nombre = (req.headers.host ?? '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
  return esEstePC(req.socket.remoteAddress) && (nombre === 'localhost' || ipsPropias().has(nombre));
};

async function accion(req, res, ruta) {
  if (req.headers['x-uno'] !== '1') return json(res, 403, { error: 'Petición no permitida.' });
  const [, zona, nombre] = ruta.split('/');
  const datos = await leerCuerpo(req);
  if (zona === 'host') {
    if (!esHost(req)) return json(res, 403, { error: 'Solo el PC del host puede hacer eso.' });
    if (!Object.hasOwn(delHost, nombre)) return json(res, 404, { error: 'Esa acción no existe.' });
    return json(res, 200, delHost[nombre](datos));
  }
  if (nombre === 'entrar') return json(res, 200, { clave: velada.entrar(datos.nombre).clave });
  const persona = velada.porClave(datos.clave);
  if (!persona) return json(res, 401, { error: 'Ya no estás en la velada. Entra de nuevo.' });
  if (!Object.hasOwn(dePersona, nombre)) return json(res, 404, { error: 'Esa acción no existe.' });
  return json(res, 200, dePersona[nombre](persona, datos));
}

// -- Canales en vivo -------------------------------------------------------

const abrirCanal = (res) => {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
  res.write('retry: 1500\n\n');
};

const ponerAlDia = (res, id) => { if (velada.mesa) enviar(res, 'mesa', velada.mesa.vistaDe(id)); };

function canalPersona(req, res, clave) {
  const persona = velada.porClave(clave);
  abrirCanal(res);
  if (!persona) {
    enviar(res, 'fuera', {});
    return res.end();
  }
  res.clave = clave;
  persona.conexiones += 1;
  publicoConectado.set(res, persona.id);
  enviar(res, 'estado', velada.vistaDe(persona));
  ponerAlDia(res, persona.id);
  if (persona.conexiones === 1) {
    velada.alCambiar();
    if (velada.estado === 'mano' && velada.mesa.de(persona.id)) velada.mesa.despertar(persona.id);
  }
  req.on('close', () => {
    if (!publicoConectado.delete(res)) return;
    persona.conexiones -= 1;
    if (persona.conexiones === 0) velada.alCambiar();
  });
}

async function canalHost(req, res) {
  redes = await buscarRedes();
  abrirCanal(res);
  hostsConectados.add(res);
  enviar(res, 'catalogo', catalogo);
  enviar(res, 'estado', { ...velada.vista(), redes });
  ponerAlDia(res);
  req.on('close', () => hostsConectados.delete(res));
}

setInterval(() => {
  for (const res of [...hostsConectados, ...publicoConectado.keys()]) res.write(': sigue\n\n');
}, 15000).unref();

// -- Archivos --------------------------------------------------------------

// Lo pesado se comprime una sola vez y queda en memoria.
const comprimidos = new Map();

async function archivo(req, res, ruta, codigo = 200) {
  const destino = normalize(join(PUBLICO, ruta));
  if (!destino.startsWith(PUBLICO + sep)) return json(res, 404, { error: 'No existe.' });
  try {
    let contenido = await readFile(destino);
    const cabeza = {
      'content-type': TIPOS[extname(destino)] ?? 'text/plain; charset=utf-8',
      'cache-control': /\.(woff2|mp3|mp4|webp|png|bin)$/.test(destino) ? 'max-age=86400' : 'no-cache',
      'x-content-type-options': 'nosniff',
    };
    if (/\.(js|css)$/.test(destino) && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '')) {
      const guardado = comprimidos.get(destino);
      if (!guardado?.original.equals(contenido)) comprimidos.set(destino, { original: contenido, listo: gzipSync(contenido) });
      contenido = comprimidos.get(destino).listo;
      cabeza['content-encoding'] = 'gzip';
      cabeza.vary = 'accept-encoding';
    }
    res.writeHead(codigo, { ...cabeza, 'content-length': contenido.length });
    res.end(contenido);
  } catch {
    json(res, 404, { error: 'No existe.' });
  }
}

function dibujarQR(res, texto) {
  if (!redes.some((r) => r.url === texto)) return json(res, 404, { error: 'No existe.' });
  const qr = qrcode(0, 'M');
  qr.addData(texto);
  qr.make();
  const lado = qr.getModuleCount();
  let trazo = '';
  for (let f = 0; f < lado; f++) for (let c = 0; c < lado; c++) if (qr.isDark(f, c)) trazo += `M${c} ${f}h1v1h-1z`;
  res.writeHead(200, { 'content-type': TIPOS['.svg'], 'cache-control': 'no-store' });
  res.end(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${lado} ${lado}" shape-rendering="crispEdges"><path fill="#14100d" d="${trazo}"/></svg>`);
}

const servidor = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://uno');
    const ruta = decodeURIComponent(url.pathname);
    if (req.method === 'POST') return await accion(req, res, ruta);
    if (req.method !== 'GET') return json(res, 405, { error: 'Método no permitido.' });
    if (ruta === '/') return await archivo(req, res, 'jugador.html');
    if (ruta === '/eventos') return canalPersona(req, res, url.searchParams.get('clave'));
    if (ruta === '/host' || ruta.startsWith('/host/') || ruta === '/qr.svg') {
      if (!esHost(req)) return await archivo(req, res, 'solo-host.html', 403);
      if (ruta === '/host/eventos') return await canalHost(req, res);
      if (ruta === '/qr.svg') return dibujarQR(res, url.searchParams.get('url'));
      return await archivo(req, res, 'host.html');
    }
    return await archivo(req, res, ruta);
  } catch (error) {
    if (res.headersSent) return res.end();
    if (error instanceof ErrorDeJuego) return json(res, 409, { error: error.message });
    if (error instanceof URIError) return json(res, 400, { error: 'La dirección no se entiende.' });
    console.error(error);
    return json(res, 500, { error: 'Algo falló en el servidor.' });
  }
});

const abrirNavegador = (url) => {
  const [programa, ...datos] = { win32: ['cmd', '/c', 'start', '', url], darwin: ['open', url] }[process.platform] ?? ['xdg-open', url];
  spawn(programa, datos, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
};

servidor.on('error', (error) => {
  console.error(error.code === 'EADDRINUSE' ? `El puerto ${PUERTO} ya está ocupado: ¿el juego ya está abierto?` : error.message);
  process.exit(1);
});
servidor.listen(PUERTO, '0.0.0.0', () => {
  console.log(`Host:      http://localhost:${PUERTO}/host`);
  for (const r of redes) console.log(`Jugadores: ${r.url}   ${r.nombre}`);
  if (process.argv.includes('--abrir')) abrirNavegador(`http://localhost:${PUERTO}/host`);
});

for (const senal of ['SIGINT', 'SIGTERM']) {
  process.on(senal, async () => {
    if (pendiente) await escribir().catch(() => {});
    process.exit(0);
  });
}
