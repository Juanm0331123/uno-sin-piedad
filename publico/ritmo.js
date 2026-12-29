import { leer } from './cartas.js';

// Cuánto dura en pantalla cada cosa que pasa. El servidor espera lo mismo que tardan las animaciones.
export const VENTANA_UNO = 2600;
export const GRACIA_UNO = 1000;

const entre = (n, a, b) => Math.min(b, Math.max(a, n));
export const RITMO = {
  vuelo: 520,
  tomar: (n) => entre(1300 / n, 70, 260),
  tirar: (n) => entre(900 / n, 60, 170),
  revelar: (n) => entre(5200 / n, 260, 620),
};

export function dura(s) {
  switch (s.tipo) {
    case 'reparte': return 1900 + s.quienes.length * 7 * 34;
    case 'abre': return 1300 + s.cartas.length * 520;
    case 'juega': return { 10: 1900, 6: 1500, 4: 1150, 2: 850 }[leer(s.carta).mas] ?? 620;
    case 'tira': return 700 + s.cartas.length * RITMO.tirar(s.cartas.length);
    case 'toma': return 480 + s.cuantas * RITMO.tomar(s.cuantas) + (s.castigo ? 500 : 0);
    case 'salta': return 620;
    case 'todos': return 1050;
    case 'reversa': return 780;
    case 'cambio': return 1500;
    case 'pasan': return 1500;
    case 'gira': return 1500;
    case 'ruleta': return 900 + s.cartas.length * RITMO.revelar(s.cartas.length) + 900;
    case 'baraja': return 1100;
    case 'uno': return 0;
    case 'pillado': return 1100;
    case 'fuera': return 2900;
    case 'gana': return 5200;
    default: return 0;
  }
}

export const EMOJIS = ['1f602', '1f525', '1f44f', '1f62d', '1f621', '1f60e', '1f64f', '1f631', '1f389', '1f480', '1f4a9', '1f340', '1f92f', '2764', '1f44e', '1f4aa'];
export const FRASES = ['¡Sin piedad!', '¡Métale el más diez!', '¡Uyyy!', '¡Eso dolió!', '¡Qué suerte!', '¡Pilas ahí!', '¡Al piso!', '¡Hágale pues!'];
// Lo que se tira al ring: todo va contra alguien, menos la campana.
export const OBJETOS = [
  { clave: 'tomate', nombre: 'Tomate' }, { clave: 'silla', nombre: 'Silla' }, { clave: 'guante', nombre: 'Guante' },
  { clave: 'flores', nombre: 'Flores' }, { clave: 'chancla', nombre: 'Chancla' }, { clave: 'campana', nombre: 'Campana', atodos: true },
];
