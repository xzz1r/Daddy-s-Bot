const { PRIORIDAD_FONDO } = require('../utils/hijos');
const ffmpeg = require('fluent-ffmpeg');
const fs = require('fs-extra');
const { Readable } = require('stream');
const { ffmpegPath } = require('../utils/ffmpeg');
const { tempFile, cleanTemp, ffmpegSemaphore } = require('../utils/helpers');
const { imageToSticker } = require('../utils/sticker');
const { medidorDe, encajar } = require('../utils/medirTexto');
const { getSender } = require('../utils/wa');
const { getName, cargar: cargarNombres } = require('../utils/nombreStore');
const { SIN_SERVICIO } = require('../utils/auraCobro');
const logger = require('../utils/logger');

ffmpeg.setFfmpegPath(ffmpegPath);

// Hard kill a stuck ffmpeg after this long (matches sticker.js).
const FFMPEG_TIMEOUT_MS = 45_000;

// Lo que ocupa el texto dentro del lienzo de 512: 20 de margen por lado, que es
// donde van el borde negro de las letras y lo que el kerning mueva.
const LADO = 472;

// Find a usable TTF/OTF font on the system (Termux/Android first, then Linux)
const FONT_CANDIDATES = [
  '/system/fonts/Roboto-Bold.ttf',
  '/system/fonts/Roboto-Regular.ttf',
  '/system/fonts/DroidSans-Bold.ttf',
  '/system/fonts/DroidSans.ttf',
  '/system/fonts/NotoSans-Bold.ttf',
  '/system/fonts/NotoSans-Regular.ttf',
  '/data/data/com.termux/files/usr/share/fonts/TTF/DejaVuSans-Bold.ttf',
  '/data/data/com.termux/files/usr/share/fonts/TTF/DejaVuSans.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
  '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
];

let FONT_PATH = null;
function detectFont() {
  if (FONT_PATH !== null) return FONT_PATH;
  for (const p of FONT_CANDIDATES) {
    try { if (fs.existsSync(p)) { FONT_PATH = p; return p; } } catch {}
  }
  FONT_PATH = '';
  return '';
}

async function textToStickerBuffer(text) {
  const font = detectFont();
  if (!font) throw new Error('No encontré ninguna fuente del sistema para renderizar texto');

  // EL TAMAÑO LO DECIDE LO QUE MIDE EL TEXTO (24 dic). Eran siempre catorce
  // letras por línea a 80 píxeles: once letras normales ya no caben a ese
  // tamaño y el sticker salía con las dos puntas cortadas. Ahora va lo más
  // grande que cabe entero (ver utils/medirTexto.js).
  const { px, lineas: lines, salto } = encajar(text, medidorDe(font), { lado: LADO });
  const borde = Math.max(3, Math.round(px * 0.055));
  // Cada línea se cuelga de su línea base, no de su letra más alta: con lo
  // segundo, una línea sin letras altas («no me») subía y el interlineado
  // bailaba. Lo que se centra es el bloque: de la mayúscula de arriba (0,73 del
  // tamaño) a la base de la última.
  const primeraBase = Math.round((512 - (lines.length - 1) * salto + px * 0.73) / 2);

  const outputFile = tempFile('webp');
  const lineFiles = [];   // one temp .txt per line — cleaned up in finally

  // try/finally guarantees temp files are removed even when ffmpeg rejects or
  // times out — otherwise every failed encode leaks files into temp/.
  try {
    // Each wrapped line goes to its own temp file referenced via drawtext's
    // textfile= option. This sidesteps ALL of ffmpeg's text= escaping pitfalls:
    // apostrophes ("don't"), colons, %, and backslashes used to terminate the
    // inline text='...' token early and crash the encode. With textfile= the
    // content is read verbatim, so any character the user types renders fine.
    const drawFilters = [];
    for (let idx = 0; idx < lines.length; idx++) {
      const tf = tempFile('txt');
      // UN ESPACIO A CADA LADO. Desde la 6.1 ffmpeg recorta lo que se sale del
      // ancho del texto, y ahí están el borde de la última letra y el gancho de
      // una jota inicial. Con un espacio en cada punta caen dentro, y como van
      // los dos, la línea sigue centrada.
      await fs.writeFile(tf, ` ${lines[idx]} `);
      lineFiles.push(tf);
      const base = primeraBase + idx * salto;
      drawFilters.push(
        `drawtext=fontfile='${font}':textfile='${tf}':expansion=none:fontcolor=white:fontsize=${px}:x=(w-text_w)/2:y=${base}-ascent:borderw=${borde}:bordercolor=black`
      );
    }
    const vf = drawFilters.join(',');

    // 512x512 RGBA transparent frame piped as rawvideo — avoids needing lavfi
    const blankFrame = Buffer.alloc(512 * 512 * 4, 0);
    const inputStream = new Readable({ read() {} });
    // Guard against EPIPE: if ffmpeg exits early (missing binary, filter error),
    // its stdin closes and this stream emits 'error'. Without a handler that's an
    // unhandled stream error → process crash. Swallow it; the ffmpeg 'error'
    // callback below already rejects the promise with the real reason.
    inputStream.on('error', () => {});
    inputStream.push(blankFrame);
    inputStream.push(null);

    await ffmpegSemaphore.acquire();
    try {
      await new Promise((resolve, reject) => {
        let stderr = '';
        let timer = null;
        const cmd = ffmpeg(inputStream).renice(PRIORIDAD_FONDO)
          .setFfmpegPath(ffmpegPath)
          .inputOptions([
            '-f', 'rawvideo',
            '-pixel_format', 'rgba',
            '-video_size', '512x512',
            '-framerate', '1',
          ])
          .outputOptions([
            '-vf', vf,
            '-c:v', 'libwebp',
            '-frames:v', '1',
            '-q:v', '90',
            '-pix_fmt', 'rgba',
            '-an',
            '-y',
          ])
          .toFormat('webp')
          .on('stderr', (l) => { stderr += l + '\n'; })
          .on('error', (err) => {
            if (timer) clearTimeout(timer);
            const last = stderr.trim().split('\n').slice(-4).join(' | ');
            reject(new Error(last || err.message));
          })
          .on('end', () => { if (timer) clearTimeout(timer); resolve(); });
        // Kill a hung encode instead of letting it pin a CPU core forever.
        timer = setTimeout(() => { try { cmd.kill('SIGKILL'); } catch {} reject(new Error('ffmpeg timeout')); }, FFMPEG_TIMEOUT_MS);
        cmd.save(outputFile);
      });
    } finally {
      ffmpegSemaphore.release();
    }

    return await fs.readFile(outputFile);
  } finally {
    await cleanTemp(outputFile);
    await Promise.all(lineFiles.map((f) => cleanTemp(f)));
  }
}

// LO QUE SE VA A DIBUJAR, que no siempre es lo escrito.
//
// Una mención llega como «@34600…»: el nombre lo pone cada teléfono al leer, y
// en un dibujo no lo pone nadie. Va el nombre con el que esa persona firma y, si
// no se sabe, nada: un número en un sticker no lo quiere nadie.
//
// Y lo que la fuente no sabe dibujar sale como un cuadrado vacío: una letra de
// adorno (𝓱𝓸𝓵𝓪) se cambia por la suya de siempre, y el emoji que no trae, se quita.
async function loQueSeDibuja(texto, msg) {
  let t = String(texto || '').normalize('NFC');   // una «é» en dos piezas, en una
  const citados = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];
  if (citados.length) await cargarNombres().catch(() => {});
  for (const j of citados) {
    const num = String(j).split('@')[0].split(':')[0];
    if (num) t = t.split(`@${num}`).join(getName(j) || '');
  }
  const m = medidorDe(detectFont());
  const sabe = (ch) => /\s/.test(ch) || !m || m.tiene(ch);
  const dibujable = [...t].map((ch) => (sabe(ch) ? ch : [...ch.normalize('NFKC')].filter(sabe).join(''))).join('');
  return {
    texto: dibujable.replace(/[\u200B-\u200F\uFE00-\uFE0F\u2060]/g, '').replace(/\s+/g, ' ').trim(),
    soloEmojis: Boolean(t.trim()) && !dibujable.trim(),
  };
}

async function cmdTtp(sock, msg, args) {
  const jid = msg.key.remoteJid;
  const { texto: text, soloEmojis } = await loQueSeDibuja((args || []).join(' '), msg);

  if (soloEmojis) {
    await sock.sendMessage(jid, { text: 'Eso no lo sé dibujar. Ponle letras.' }, { quoted: msg });
    return SIN_SERVICIO;
  }
  if (!text) {
    // Antes se volvia en silencio. Quien escribe *!ttp* a secas se queda sin
    // saber si el comando existe, si fallo o si el bot esta muerto, y la
    // mayoria no lo vuelve a intentar.
    await sock.sendMessage(jid, { text: 'Dime qué poner: *!ttp tu texto*' }, { quoted: msg });
    return SIN_SERVICIO;
  }
  if (text.length > 120) {
    await sock.sendMessage(jid, { text: 'Máximo 120 caracteres.' }, { quoted: msg });
    return SIN_SERVICIO;
  }

  try {
    const senderJid = getSender(msg);
    const author = msg.pushName?.trim() || senderJid.split('@')[0].split(':')[0] || 'Anonimo';
    const buffer = await textToStickerBuffer(text);
    // Run through addStickerMeta by piping as WebP into imageToSticker (it'll hit the WebP bypass)
    const stickerBuffer = await imageToSticker(buffer, author);
    await sock.sendMessage(jid, { sticker: stickerBuffer }, { quoted: msg });
  } catch (err) {
    logger.error(`TTP error: ${err.message}`);
    await sock.sendMessage(jid, { text: 'No pude crear el sticker. Prueba con menos texto o más tarde.' }, { quoted: msg });
    return SIN_SERVICIO;
  }
}

module.exports = { cmdTtp, _loQueSeDibuja: loQueSeDibuja, _fuente: detectFont, _LADO: LADO };
