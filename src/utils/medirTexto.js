'use strict';

// CUÁNTO OCUPA UN TEXTO DIBUJADO, SIN DIBUJARLO (24 dic).
//
// *!ttp* partía el texto cada catorce letras y le ponía 80 píxeles, sin saber
// si aquello cabía: «callate ya pesado de los cojones» salía «esado de lo», con
// las dos puntas fuera del sticker, y «ok» salía diminuto en medio. ffmpeg no
// dice lo que mide un texto hasta que lo pinta, así que se lee del propio
// fichero de la fuente: cada letra trae apuntado lo que avanza.
//
// Solo se leen cuatro tablas del TTF y de ellas se guarda lo justo (unas decenas
// de KB), una vez por fuente. Si el fichero no se entiende se devuelve null y
// quien llama mide a ojo.
//
//   head  unidades por cuadratín
//   hhea  cuántas letras traen su avance escrito
//   hmtx  los avances
//   cmap  de cada carácter a su letra

const fs = require('fs');

function tablas(b) {
  const t = {};
  const n = b.readUInt16BE(4);
  for (let i = 0; i < n; i++) {
    const p = 12 + i * 16;
    t[b.toString('latin1', p, p + 4)] = { desde: b.readUInt32BE(p + 8), largo: b.readUInt32BE(p + 12) };
  }
  return t;
}

// De carácter a letra. Formato 4 (los primeros 65.536) y 12 (todos, que es
// donde están los emojis).
function lectorCmap(c) {
  const n = c.readUInt16BE(2);
  let f4 = -1, f12 = -1;
  for (let i = 0; i < n; i++) {
    const plataforma = c.readUInt16BE(4 + i * 8);
    const p = c.readUInt32BE(4 + i * 8 + 4);
    if (plataforma !== 0 && plataforma !== 3) continue;
    const formato = c.readUInt16BE(p);
    if (formato === 4) f4 = p;
    else if (formato === 12) f12 = p;
  }
  if (f12 >= 0) {
    const grupos = c.readUInt32BE(f12 + 12);
    return (cp) => {
      let a = 0, z = grupos - 1;
      while (a <= z) {
        const m = (a + z) >> 1;
        const p = f12 + 16 + m * 12;
        if (cp < c.readUInt32BE(p)) z = m - 1;
        else if (cp > c.readUInt32BE(p + 4)) a = m + 1;
        else return c.readUInt32BE(p + 8) + (cp - c.readUInt32BE(p));
      }
      return 0;
    };
  }
  if (f4 < 0) return null;
  const x2 = c.readUInt16BE(f4 + 6);
  const fin = f4 + 14, ini = fin + x2 + 2, delta = ini + x2, rango = delta + x2;
  return (cp) => {
    if (cp > 0xffff) return 0;
    for (let i = 0; i < x2; i += 2) {
      if (cp > c.readUInt16BE(fin + i)) continue;
      if (cp < c.readUInt16BE(ini + i)) return 0;
      const r = c.readUInt16BE(rango + i);
      if (!r) return (cp + c.readUInt16BE(delta + i)) & 0xffff;
      const g = c.readUInt16BE(rango + i + r + (cp - c.readUInt16BE(ini + i)) * 2);
      return g ? (g + c.readUInt16BE(delta + i)) & 0xffff : 0;
    }
    return 0;
  };
}

const hechos = new Map();

// { ancho(texto) en cuadratines, tiene(carácter) } de esa fuente, o null.
function medidorDe(fuente) {
  if (hechos.has(fuente)) return hechos.get(fuente);
  let m = null;
  try {
    const b = fs.readFileSync(fuente);
    const t = tablas(b);
    const em = b.readUInt16BE(t.head.desde + 18);
    const conAvance = b.readUInt16BE(t.hhea.desde + 34);
    // Copias, no vistas: una vista tendría viva la fuente entera.
    const hmtx = Buffer.from(b.subarray(t.hmtx.desde, t.hmtx.desde + conAvance * 4));
    const letra = lectorCmap(Buffer.from(b.subarray(t.cmap.desde, t.cmap.desde + t.cmap.largo)));
    if (em && conAvance && letra) {
      const avance = (g) => hmtx.readUInt16BE(Math.min(g, conAvance - 1) * 4) / em;
      m = {
        ancho: (texto) => { let s = 0; for (const ch of texto) s += avance(letra(ch.codePointAt(0))); return s; },
        tiene: (ch) => letra(ch.codePointAt(0)) > 0,
      };
      m.ancho('Aa');   // si una tabla está rota, que se vea aquí y no al pintar
    }
  } catch { m = null; }
  hechos.set(fuente, m);
  return m;
}

// Sin fuente que leer, a ojo y por lo ancho: tres cuartos de cuadratín por letra
// es más que la media de una negrita, así que sobra sitio en vez de faltar.
const A_OJO = { ancho: (texto) => [...texto].length * 0.75, tiene: () => true };

// EL TAMAÑO MÁS GRANDE CON EL QUE CABE, y sus líneas.
//
// Se prueba de mayor a menor. Con cada tamaño se llenan las líneas palabra a
// palabra; vale el primero en el que todo entra en el cuadrado. Una palabra no
// se parte mientras quepa entera a `partirDesde` píxeles o más: por debajo se
// leería peor entera y enana que partida.
function encajar(texto, medidor, { lado, maximo = 220, minimo = 26, partirDesde = 44, interlineado = 1.12 }) {
  const m = medidor || A_OJO;
  const palabras = texto.split(/\s+/).filter(Boolean).map((p) => ({ p, w: m.ancho(p) }));
  const hueco = m.ancho(' ');
  const partir = (p, tope) => {
    const trozos = [];
    let t = '';
    for (const ch of p) {
      if (t && m.ancho(t + ch) > tope) { trozos.push(t); t = ''; }
      t += ch;
    }
    if (t) trozos.push(t);
    return trozos.map((x) => ({ p: x, w: m.ancho(x) }));
  };
  const lineasA = (px, forzar) => {
    const tope = lado / px;
    const lineas = [];
    let actual = '', w = 0;
    for (const palabra of palabras) {
      if (palabra.w > tope && px >= partirDesde && !forzar) return null;
      for (const x of (palabra.w > tope ? partir(palabra.p, tope) : [palabra])) {
        if (actual && w + hueco + x.w <= tope) { actual += ` ${x.p}`; w += hueco + x.w; }
        else { if (actual) lineas.push(actual); actual = x.p; w = x.w; }
      }
    }
    if (actual) lineas.push(actual);
    return lineas;
  };
  for (let px = maximo; px >= minimo; px -= 2) {
    const lineas = lineasA(px, false);
    if (lineas && ((lineas.length - 1) * interlineado + 1) * px <= lado) return { px, lineas, salto: Math.round(px * interlineado) };
  }
  return { px: minimo, lineas: lineasA(minimo, true), salto: Math.round(minimo * interlineado) };
}

module.exports = { medidorDe, encajar, A_OJO };
