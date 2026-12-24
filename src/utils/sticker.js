const { spawnSuave, PRIORIDAD_FONDO } = require('./hijos');
const zlib = require('zlib');
const path = require('path');
const { ffmpegPath, ffprobePath } = require('./ffmpeg');
const { spawn } = require('child_process');
const ffmpeg = require('fluent-ffmpeg');
const fs = require('fs-extra');
const { tempFile, cleanTemp, ffmpegSemaphore } = require('./helpers');
const config = require('../config');
const logger = require('./logger');

ffmpeg.setFfmpegPath(ffmpegPath);
ffmpeg.setFfprobePath(ffprobePath);

function detectExt(buffer) {
  if (!buffer || buffer.length < 12) return null;
  if (buffer[0] === 0xFF && buffer[1] === 0xD8) return 'jpg';
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4E && buffer[3] === 0x47) return 'png';
  if (buffer[0] === 0x47 && buffer[1] === 0x49 && buffer[2] === 0x46) return 'gif';
  if (buffer[0] === 0x52 && buffer[1] === 0x49 && buffer.slice(8, 12).toString() === 'WEBP') return 'webp';
  if (buffer.slice(4, 8).toString() === 'ftyp') return 'mp4';
  return null;
}

// Detect animated WebP by searching for the ANIM chunk in the RIFF container.
// WhatsApp needs isAnimated:true in the proto to handle animated stickers correctly —
// without it, the client treats the WebP as static and breaks on save/forward.
function isAnimatedWebP(buf) {
  if (!buf || buf.length < 12) return false;
  if (buf.slice(0, 4).toString() !== 'RIFF') return false;
  if (buf.slice(8, 12).toString() !== 'WEBP') return false;
  let pos = 12;
  while (pos + 8 <= buf.length) {
    const type = buf.slice(pos, pos + 4).toString();
    if (type === 'ANIM') return true;
    const size = buf.readUInt32LE(pos + 4);
    pos += 8 + size + (size % 2);
  }
  return false;
}

// Extract the first ANMF frame from an animated WebP as a minimal static WebP.
// Used to generate a thumbnail without needing ffmpeg's animated WebP decoder.
function extractFirstAnmfFrame(animBuf) {
  if (!animBuf || animBuf.length < 12) return null;
  let pos = 12;
  while (pos + 8 <= animBuf.length) {
    const chunkType = animBuf.slice(pos, pos + 4).toString();
    const chunkSize = animBuf.readUInt32LE(pos + 4);
    if (chunkType === 'ANMF' && chunkSize > 16) {
      const frameChunk = animBuf.slice(pos + 24, pos + 8 + chunkSize);
      const riffSize = 4 + frameChunk.length;
      const out = Buffer.allocUnsafe(8 + riffSize);
      out.write('RIFF', 0, 'ascii');
      out.writeUInt32LE(riffSize, 4);
      out.write('WEBP', 8, 'ascii');
      frameChunk.copy(out, 12);
      return out;
    }
    pos += 8 + chunkSize + (chunkSize % 2);
  }
  return null;
}

// ─── DESMONTAR UN WEBP ANIMADO EN SUS FOTOGRAMAS ────────────────────────────
//
// EXISTE PORQUE FFMPEG NO SABE ABRIRLOS, Y ESO NO TIENE ARREGLO POR FUERA.
// Comprobado con el binario que usa el bot: un WebP ESTATICO lo decodifica sin
// problema, y uno ANIMADO no lo abre de ninguna forma — ni a secas, ni con
// `-f webp_pipe`, ni forzando `-c:v libwebp`. Por eso *!tovid* sobre un sticker
// no ha funcionado nunca, mientras que sobre un video va bien: son dos caminos
// distintos y solo uno pasa por aqui.
//
// La salida es partirlo nosotros. Un WebP animado es un contenedor RIFF con una
// cadena de trozos ANMF, y cada ANMF lleva SU fotograma ya comprimido dentro,
// con su duracion y su posicion. Sacar cada uno y envolverlo en una cabecera
// RIFF minima da un WebP ESTATICO — que es justo lo que ffmpeg si abre.
//
// El fichero ya sabia hacer esto para UN fotograma (`extractFirstAnmfFrame`,
// para la miniatura). Esto es lo mismo para todos, con sus tiempos.
//
// LO QUE NO SE INVENTA: un ANMF puede ser un PARCHE —un trozo mas pequeño que el
// lienzo, colocado en una posicion y mezclado con lo que ya habia— y componer
// eso de verdad exigiria decodificar el VP8 aqui dentro. Cuando el fichero viene
// asi se dice que no y el comando cae a su respaldo de siempre, que es mandar el
// fichero. Mejor eso que un video con los fotogramas descolocados.
function leer24(buf, pos) {
  return buf[pos] | (buf[pos + 1] << 8) | (buf[pos + 2] << 16);
}

function desmontarWebpAnimado(animBuf) {
  if (!animBuf || animBuf.length < 16) return null;
  if (animBuf.slice(0, 4).toString('latin1') !== 'RIFF') return null;
  if (animBuf.slice(8, 12).toString('latin1') !== 'WEBP') return null;

  let ancho = 0;
  let alto = 0;
  const cuadros = [];
  let pos = 12;
  while (pos + 8 <= animBuf.length) {
    const tipo = animBuf.slice(pos, pos + 4).toString('latin1');
    const largo = animBuf.readUInt32LE(pos + 4);
    if (largo < 0 || pos + 8 + largo > animBuf.length) break;

    if (tipo === 'VP8X' && largo >= 10) {
      // El lienzo: tres bytes de ancho y tres de alto, menos uno cada uno.
      ancho = leer24(animBuf, pos + 12) + 1;
      alto = leer24(animBuf, pos + 15) + 1;
    } else if (tipo === 'ANMF' && largo > 16) {
      const x = leer24(animBuf, pos + 8) * 2;
      const y = leer24(animBuf, pos + 11) * 2;
      const w = leer24(animBuf, pos + 14) + 1;
      const h = leer24(animBuf, pos + 17) + 1;
      const ms = leer24(animBuf, pos + 20);
      // El ultimo byte de la cabecera: bit 1, NO mezclar (pisar lo que hay);
      // bit 0, borrar su rectangulo al pasar al siguiente fotograma.
      const banderas = animBuf[pos + 23];
      const cuerpo = animBuf.slice(pos + 24, pos + 8 + largo);
      // CON SU VP8X DELANTE. Un fotograma con transparencia trae un trozo
      // ALPH antes del VP8, y la especificacion solo admite ALPH en el formato
      // extendido: sin VP8X, ffmpeg lo decodifica como si fuera opaco.
      const conAlfa = cuerpo.slice(0, 4).toString('latin1') === 'ALPH';
      const vp8x = Buffer.alloc(18);
      vp8x.write('VP8X', 0, 'latin1');
      vp8x.writeUInt32LE(10, 4);
      vp8x[8] = conAlfa ? 0x10 : 0;
      vp8x.writeUIntLE(w - 1, 12, 3);
      vp8x.writeUIntLE(h - 1, 15, 3);
      const riff = 4 + vp8x.length + cuerpo.length;
      const suelto = Buffer.allocUnsafe(8 + riff);
      suelto.write('RIFF', 0, 'ascii');
      suelto.writeUInt32LE(riff, 4);
      suelto.write('WEBP', 8, 'ascii');
      vp8x.copy(suelto, 12);
      cuerpo.copy(suelto, 12 + vp8x.length);
      cuadros.push({ webp: suelto, ms, x, y, w, h, mezcla: !(banderas & 2), borra: Boolean(banderas & 1) });
    }
    pos += 8 + largo + (largo % 2);
  }

  if (!cuadros.length) return null;
  // Sin lienzo declarado se toma el del primer fotograma, que es lo que hay.
  if (!ancho || !alto) { ancho = cuadros[0].w; alto = cuadros[0].h; }
  // Todos a pantalla completa: es la unica forma en la que ponerlos en fila da
  // el mismo resultado que componerlos.
  const completos = cuadros.every((c) => c.x === 0 && c.y === 0 && c.w === ancho && c.h === alto);
  return { ancho, alto, cuadros, completos };
}

// ─── COMPONER UN WEBP ANIMADO, PARCHES INCLUIDOS (25 oct) ───────────────────
//
// El dueño: «Ese sticker animado pesa demasiado para WhatsApp y no se puede
// recomprimir: viene en un formato que el bot no sabe reabrir. Ha pasado con
// múltiples stickers». Casi todos los stickers animados guardan cada
// fotograma como un PARCHE (solo el trozo que cambia, en su posición, mezclado
// con lo de antes): es lo que hace libwebp para ahorrar. Lo de arriba se
// rendía con ellos, así que un sticker de más de 1 MB no había forma de
// bajarlo.
//
// Aquí se compone de verdad, como lo hace cualquier visor: ffmpeg decodifica
// los parches (UNA llamada para todos: con -autoscale 0 cada uno sale con su
// tamaño), y se pegan en un lienzo con su mezcla y su borrado. El resultado va
// a un video sin pérdidas con transparencia (FFV1), y ese video entra en la
// escalera de calidades de siempre, como cualquier otro.
//
// SIN TENER LA ANIMACION EN MEMORIA. 300 fotogramas de 512 son 300 MB en
// crudo, y la máquina tiene 1 GB. Va en tubería: un fotograma decodificado,
// pegado en el lienzo, escrito al video, y el siguiente.
//
// Devuelve la ruta del video (la borra quien llama) o null si no se pudo.
const FPS_COMPUESTO = 24; // el tope de todos los stickers (ver FPS_TOPE)
async function componerWebpAnimado(animBuf) {
  const d = desmontarWebpAnimado(animBuf);
  if (!d || d.cuadros.length < 2) return null;
  const { ancho: W, alto: H } = d;
  if (W > 2048 || H > 2048) return null;
  // Lo que pasa de los diez segundos no entra en el sticker: ni se decodifica.
  // Una duracion de 10 ms o menos la pinta cualquier visor a 100.
  const cuadros = [];
  let total = 0;
  for (const c of d.cuadros) {
    if (total >= TOPE_ANIMADO_S * 1000) break;
    const ms = c.ms > 10 ? c.ms : 100;
    cuadros.push({ ...c, ms, desde: total });
    total += ms;
  }
  // EL RITMO DEL ORIGEN, SI CABE. Con duraciones iguales (lo normal) sale un
  // fotograma por fotograma; si el ritmo pasa de 24, se muestrea a 24, que es
  // lo que la escalera iba a hacer de todos modos.
  const mcd = (a, b) => (b ? mcd(b, a % b) : a);
  const paso = cuadros.reduce((g, c) => mcd(g, c.ms), 0);
  const exacto = paso > 0 && 1000 / paso <= FPS_COMPUESTO;
  const ritmo = exacto ? `1000/${paso}` : String(FPS_COMPUESTO);
  for (const c of cuadros) {
    c.veces = exacto
      ? c.ms / paso
      : Math.ceil(((c.desde + c.ms) * FPS_COMPUESTO) / 1000 - 1e-9) - Math.ceil((c.desde * FPS_COMPUESTO) / 1000 - 1e-9);
  }

  const dir = tempFile('cuadros');
  const salida = tempFile('mkv');
  let dec = null;
  let enc = null;
  let matar = null;
  await ffmpegSemaphore.acquire();
  try {
    await fs.ensureDir(dir);
    for (let i = 0; i < cuadros.length; i++) {
      await fs.writeFile(path.join(dir, `c${String(i).padStart(5, '0')}.webp`), cuadros[i].webp);
    }
    dec = spawnSuave(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-f', 'image2', '-c:v', 'webp',
      '-framerate', '1', '-i', path.join(dir, 'c%05d.webp'), '-autoscale', '0',
      // EL COLOR, COMO LO SACA LIBWEBP. Con el escalado por defecto, el paso de
      // YUV a RGB de ffmpeg se aparta del de libwebp en los bordes de color
      // (24 dB contra Pillow, un 5 % de píxeles a más de 60 niveles); con la
      // croma entera y bicúbica, 37 dB y ninguno. Va en el filtro y no en
      // -sws_flags: los fotogramas con y sin transparencia vienen en formatos
      // distintos, ffmpeg rehace el filtro a cada cambio y ahí -sws_flags se
      // pierde (medido: se quedaba en 24 dB).
      '-vf', 'scale=flags=bicubic+full_chroma_int+accurate_rnd+full_chroma_inp,format=rgba',
      '-f', 'rawvideo', '-pix_fmt', 'rgba', '-']);
    enc = spawnSuave(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgba',
      '-s', `${W}x${H}`, '-framerate', ritmo, '-i', '-', '-c:v', 'ffv1', '-pix_fmt', 'bgra', '-y', salida]);
    const fin = (p) => new Promise((resolve) => {
      p.on('error', () => resolve(-1));
      p.on('close', (c) => resolve(c));
    });
    const finEnc = fin(enc);
    const finDec = fin(dec);
    let errEnc = '';
    enc.stderr?.on('data', (x) => { errEnc += x.toString(); });
    enc.stdin.on('error', () => {});
    matar = setTimeout(() => {
      try { dec.kill('SIGKILL'); } catch {}
      try { enc.kill('SIGKILL'); } catch {}
    }, FFMPEG_TIMEOUT_MS);

    const lienzo = Buffer.alloc(W * H * 4);
    const escribir = (b) => (enc.stdin.write(b) ? null : new Promise((r) => enc.stdin.once('drain', r)));
    let i = 0;
    let cuadro = Buffer.allocUnsafe(cuadros[0].w * cuadros[0].h * 4);
    let lleno = 0;
    const pegar = async (c) => {
      const prev = i > 0 ? cuadros[i - 1] : null;
      if (prev && prev.borra) {
        for (let fila = 0; fila < prev.h && prev.y + fila < H; fila++) {
          const a = ((prev.y + fila) * W + prev.x) * 4;
          lienzo.fill(0, a, a + Math.min(prev.w, W - prev.x) * 4);
        }
      }
      const anchoUtil = Math.min(c.w, W - c.x);
      for (let fila = 0; fila < c.h && c.y + fila < H; fila++) {
        const src = fila * c.w * 4;
        const dst = ((c.y + fila) * W + c.x) * 4;
        if (!c.mezcla) { cuadro.copy(lienzo, dst, src, src + anchoUtil * 4); continue; }
        for (let k = 0; k < anchoUtil * 4; k += 4) {
          const sa = cuadro[src + k + 3];
          if (sa === 255) { cuadro.copy(lienzo, dst + k, src + k, src + k + 4); continue; }
          if (sa === 0) continue;
          const fs1 = sa / 255;
          const fd = (lienzo[dst + k + 3] / 255) * (1 - fs1);
          const fa = fs1 + fd;
          for (let ch = 0; ch < 3; ch++) {
            lienzo[dst + k + ch] = Math.round((cuadro[src + k + ch] * fs1 + lienzo[dst + k + ch] * fd) / fa);
          }
          lienzo[dst + k + 3] = Math.round(fa * 255);
        }
      }
      if (c.veces > 0) {
        // Una copia: lo que espera en la tubería no puede cambiar con el
        // siguiente fotograma.
        const foto = Buffer.from(lienzo);
        for (let v = 0; v < c.veces; v++) await escribir(foto);
      }
    };

    for await (const trozo of dec.stdout) {
      let off = 0;
      while (off < trozo.length && i < cuadros.length) {
        const falta = cuadro.length - lleno;
        const toma = Math.min(falta, trozo.length - off);
        trozo.copy(cuadro, lleno, off, off + toma);
        lleno += toma;
        off += toma;
        if (lleno === cuadro.length) {
          await pegar(cuadros[i]);
          i++;
          lleno = 0;
          if (i < cuadros.length) cuadro = Buffer.allocUnsafe(cuadros[i].w * cuadros[i].h * 4);
        }
      }
      if (i >= cuadros.length) break;
    }
    try { dec.kill('SIGKILL'); } catch {}
    enc.stdin.end();
    const [, codigo] = await Promise.all([finDec, finEnc]);
    if (i < cuadros.length) throw new Error(`solo se decodificaron ${i} de ${cuadros.length} fotogramas`);
    if (codigo !== 0) throw new Error(errEnc.trim().split('\n').pop() || `ffmpeg salió con ${codigo}`);
    return salida;
  } catch (e) {
    logger.unaVez('sticker: componer webp animado', e);
    try { dec?.kill('SIGKILL'); } catch {}
    try { enc?.kill('SIGKILL'); } catch {}
    await cleanTemp(salida);
    return null;
  } finally {
    clearTimeout(matar);
    ffmpegSemaphore.release();
    await fs.remove(dir).catch(() => {});
  }
}

// Thumbnail filter: scale to fit a 96px box keeping the source aspect ratio,
// then center it on a transparent 96x96 canvas. WhatsApp's sticker spec is a
// fixed square canvas — the padding is fully transparent so it's invisible
// (shows the chat background, not a visible bar), and the source is only ever
// scaled down to fit, never stretched or cropped.
const VF_THUMB = `scale=96:96:force_original_aspect_ratio=decrease,pad=96:96:(ow-iw)/2:(oh-ih)/2:color=0x00000000,setsar=1,format=rgba`;

// Generate a small PNG thumbnail from any video/gif that ffmpeg can decode.
// Used for video and gif stickers: the bundled ffmpeg cannot decode its own
// animated WebP output, so generateAnimatedThumb always returned null for those
// cases. Without pngThumbnail WhatsApp composites its own static preview by
// stacking the first two animation frames — producing the "split in two" artifact.
// Calling this on the ORIGINAL source (mp4/gif) before WebP encoding works fine.
// `origen` puede ser el Buffer o la RUTA de un fichero que ya este escrito.
//
// Con el Buffer, esto escribia el medio ENTERO en un temporal solo para sacarle
// un fotograma — y el que lo llama ya habia escrito esos mismos bytes en otro
// temporal para codificar el sticker. Dos copias de hasta 24 MB en una maquina
// de 1 GB, medidas: +54 MB de pico con Buffer contra +19 MB escribiendo una vez.
//
// Cuando llega una ruta, el fichero es del que llama y NO se borra aqui.
async function generateSourceThumb(origen) {
  const esRuta = typeof origen === 'string';
  const ext = esRuta ? (path.extname(origen).slice(1) || 'mp4') : detectExt(origen);
  if (!ext || ext === 'webp') return null;  // can't decode webp, skip
  const inputFile = esRuta ? origen : tempFile(ext);
  const outputFile = tempFile('png');
  if (!esRuta) await fs.writeFile(inputFile, origen);
  try {
    await runFfmpeg(inputFile, outputFile, [
      '-map', '0:v:0',
      '-vframes', '1',
      '-vf', VF_THUMB,
      '-y',
    ], 'image2');
    const buf = await fs.readFile(outputFile);
    return buf.length > 100 ? buf : null;
  } catch {
    return null;
  } finally {
    if (!esRuta) await cleanTemp(inputFile);
    await cleanTemp(outputFile);
  }
}

// Generate a small PNG thumbnail from an animated WebP.
// The bundled ffmpeg cannot decode WebP so we extract the first ANMF frame
// as a raw VP8 bitstream and re-wrap it as a minimal static WebP that ffmpeg
// can potentially decode, then fall back gracefully if that also fails.
// On environments without a WebP-capable ffmpeg this returns null, which is
// fine — generateSourceThumb (called from the original video/gif source) is
// the primary path and handles all normal cases.
async function generateAnimatedThumb(animBuf) {
  const frameBuf = extractFirstAnmfFrame(animBuf);
  if (frameBuf) {
    const inputFile = tempFile('webp');
    const outputFile = tempFile('png');
    await fs.writeFile(inputFile, frameBuf);
    try {
      await runFfmpeg(inputFile, outputFile, [
        '-vframes', '1',
        '-vf', VF_THUMB,
        '-y',
      ], 'image2');
      const buf = await fs.readFile(outputFile);
      if (buf.length > 100) return buf;
    } catch {} finally {
      await cleanTemp(inputFile);
      await cleanTemp(outputFile);
    }
  }
  // Último recurso: un PNG gris liso, para que WhatsApp no apile fotogramas de
  // la animación al fabricarse su propia miniatura (que es lo que produce el
  // efecto partido).
  //
  // Se genera aquí mismo. Antes esto hacía require('jimp'), y jimp no está
  // instalado ni declarado en package.json, así que el "fallback garantizado"
  // devolvía null SIEMPRE. Un PNG en escala de grises de color plano son cuatro
  // trozos y zlib, que viene con Node: sin dependencias no puede fallar.
  return pngGrisLiso(96);
}

// ─── PNG mínimo, sin dependencias ────────────────────────────────────────────

const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c;
  }
  return t;
})();

function crc32(buf) {
  let c = -1;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}

function chunk(tipo, datos) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(datos.length);
  const cuerpo = Buffer.concat([Buffer.from(tipo, 'ascii'), datos]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(cuerpo));
  return Buffer.concat([len, cuerpo, crc]);
}

// PNG cuadrado de un solo tono, escala de grises de 8 bits (color type 0).
function pngGrisLiso(lado, tono = 0x80) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(lado, 0);
  ihdr.writeUInt32BE(lado, 4);
  ihdr[8] = 8;  // profundidad de bits
  ihdr[9] = 0;  // escala de grises
  // 10-12: compresión, filtro e interlazado, todo 0 (los valores por defecto)

  // Cada línea lleva delante su byte de filtro (0 = sin filtro).
  const linea = Buffer.alloc(lado + 1, tono);
  linea[0] = 0;
  const bruto = Buffer.concat(Array.from({ length: lado }, () => linea));

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(bruto)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// WhatsApp's sticker spec is a FIXED 512x512 canvas — that part is mandatory,
// not optional (a non-square canvas makes WhatsApp's own client mishandle the
// sticker, stretching or duplicating it to force it back into a square slot,
// which is worse than padding it ourselves). What we control is HOW the source
// fits inside that canvas: scaled down to fit (never upscaled, never cropped,
// never stretched) and centered with fully transparent padding — invisible in
// chat, since transparent reveals the wallpaper instead of drawing a bar. The
// shape of the actual visible content is exactly the source's shape; only the
// underlying file canvas is square because WhatsApp requires it to be.
// format=rgba preserves any genuine transparency the source already had.
const VF_STATIC = `scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000,setsar=1,format=rgba`;
// ─── Y EL `fps` SOLO SI HAY QUE BAJARLO, NUNCA PARA SUBIRLO ────────────────
//
// El filtro `fps` no interpola: REPITE. Poner `fps=30` delante de un gif de 12
// no lo hace mas fluido, mete dos copias identicas de cada fotograma. Y el
// codificador de esta tuberia escribe CADA fotograma entero —no guarda
// diferencias— asi que cada copia se paga dos veces: en CPU y en bytes.
//
// Comprobado sacando los treinta primeros fotogramas de un gif de 12 fps
// despues del filtro: solo doce eran distintos, dieciocho eran copias byte a
// byte. Y medido sobre ese mismo gif de tres segundos:
//
//   con fps=30 (lo de antes) : escalera entera 4.348 ms, acaba en q85 y 868 KB
//   con los fps del origen   :   una pasada 921 ms, sale en q95 y 501 KB
//
// O sea tres segundos y medio menos Y mejor calidad, porque al pesar la mitad
// no hace falta bajar de escalon.
//
// Esto no contradice lo de «24-30 fps» que pide el comentario de abajo: hoy no
// hay treinta fotogramas de movimiento, hay doce con marcas de tiempo de
// treinta. Si el origen viene a 60, el filtro sigue bajandolo, a 24 desde el
// 27 nov (ver FPS_TOPE), que es para lo que servia.
//
// ─── LOS FOTOGRAMAS REPETIDOS, UNA SOLA VEZ (25 nov) ────────────────────────
//
// El dueño: «todos pesan más de 1 MB, es demasiado». Un vídeo que es una foto
// fija con sonido (lo normal ahora que los stickers suenan), uno que se congela
// al principio o al final, o un anime que repite dibujo, llegan con el mismo
// fotograma decenas de veces, y este codificador escribe cada uno entero. Con
// `mpdecimate` el repetido no se escribe: el anterior dura más. Medido a q85:
// la foto fija con texto de 6 s, de 1.760 KB a 38 KB; congelado al principio y
// al final, de 1.154 a 440; anime, un 10-20 % menos. Y la calidad, idéntica:
// lo que se ve en cada instante es el mismo fotograma.
//
// EL UMBRAL ES «NADA CAMBIA», NO «CASI NADA». Repetido es que ningún bloque de
// 8x8 cambie más de 64 en total (un nivel por píxel), y en TODA la imagen
// (`frac=0`). Con el `frac` de serie (un tercio de la imagen puede cambiar) se
// tiraba el 60 % de un vídeo de gente andando delante de una cámara fija: la
// gente es poca imagen. Medido en vídeos de cámara de verdad: ningún fotograma
// baja de 128, ni siquiera quietos (el grano del sensor), así que a 64 no se
// toca ni uno.
//
// SOLO CON YUV PLANO. mpdecimate trabaja en YUV: con eso (lo que trae casi todo
// vídeo) no convierte nada. A un GIF (pal8) ffmpeg lo pasaría a gbrp y le
// quitaría la transparencia, y el RGBA lo pasaría a YUV antes de escalar: con
// eso no se usa. Lo decide FORMATOS_SIN_CONVERSION con el formato del origen.
const UMBRAL_REPETIDO = 64;
const QUITA_REPETIDOS = `mpdecimate=hi=${UMBRAL_REPETIDO}:lo=${UMBRAL_REPETIDO}:frac=0`;
const FORMATOS_SIN_CONVERSION = /^yuv[ja]?4(20|22|44)p$/;
const VF_ANIM = (fps, size = 512, fpsOrigen = 0, repetidos = false, salto = null) => {
  const cadena = (repetidos ? `${QUITA_REPETIDOS},` : '')
    // Solo para la cata (ver PARAR A TIEMPO): desde uno, uno de cada tantos.
    + (salto ? `select=gte(n\\,${salto.desde})*not(mod(n-${salto.desde}\\,${salto.cada})),` : '')
    + `scale=${size}:${size}:force_original_aspect_ratio=decrease,`
    + `pad=${size}:${size}:(ow-iw)/2:(oh-ih)/2:color=0x00000000,setsar=1,format=rgba`;
  // Sin saber los fps del origen se deja como estaba: bajarlos de mas seria
  // perder movimiento de verdad, y eso si se ve.
  const sobran = fpsOrigen > 0 && fpsOrigen <= fps + 0.5;
  return sobran ? cadena : `fps=${fps},${cadena}`;
};

// Hard kill if ffmpeg runs longer than this — on Termux a hung encode can
// otherwise pin a CPU core forever and zombie the command.
const FFMPEG_TIMEOUT_MS = 45_000;

// ─── HASTA 20 SEGUNDOS, CON LOS FOTOGRAMAS DE 10 (25 nov) ───────────────────
//
// El dueño: «ahora parece que el bot no hace stickers de más de 5 segundos…
// hay otros bots que hacen stickers de 15 segs o más con buena calidad». Eran
// dos cosas. Un vídeo de más de 10 s se cortaba a 10 (era este tope). Y uno
// con mucho detalle salía de 5 o 6 s aunque durara 10: ni el suelo (384 px a
// q35) cabía en 1 MB a 24 fps, y lo único que quedaba era acortarlo. Medido
// con 10 s de un corto de animación (hierba, pelo): salía de 5,92 s.
//
// Lo que pesa un sticker es lo que pesan sus fotogramas: este codificador
// escribe cada uno entero, así que el peso va con cuántos hay y no con lo que
// dura. Uno de 20 s lleva los mismos 240 fotogramas que uno de 10 s a 24 fps,
// repartidos: 16 fps a los 15 s, 12 fps a los 20. Pesa y se ve, fotograma a
// fotograma, como uno de 10 s, con la escalera de calidad de siempre; lo que
// pierde es fluidez, no nitidez. Hasta 10 s, los 24 fps de siempre.
//
// Y si ni el suelo cabe, se bajan sus fps (hasta 12) antes de acortar: ver
// videoToSticker. Medido, a 10 s de ese corto: 384 px a q35 pesa 1.537 KB a
// 24 fps y 1.025 a 16; a 15 fps sale entero.
const TOPE_ANIMADO_S = 20;
const SIN_BAJAR_FPS_S = 10;
const FOTOGRAMAS_TOPE = 240;
const FPS_MINIMO = 12;

// Los fps más altos que le tocan a un vídeo de `segundos`: sin límite hasta
// 10 s, y de ahí a 20 los que reparten 240 fotogramas (redondeados: uno de
// 10,1 s sigue a 24).
function fpsParaDuracion(segundos) {
  if (!(segundos > SIN_BAJAR_FPS_S)) return Infinity;
  return Math.max(FPS_MINIMO, Math.round(FOTOGRAMAS_TOPE / Math.min(segundos, TOPE_ANIMADO_S)));
}

// Acquires the shared ffmpeg slot before spawning, so e.g. 4 people sending
// !s at once on a 2-core phone run 2-at-a-time instead of all 4 simultaneously.
async function runFfmpeg(inputFile, outputFile, options, format = 'webp') {
  await ffmpegSemaphore.acquire();
  try {
    return await new Promise((resolve, reject) => {
      let stderrBuf = '';
      let timer = null;
      const cmd = ffmpeg(inputFile).renice(PRIORIDAD_FONDO)
        .setFfmpegPath(ffmpegPath)
        .outputOptions(options)
        .toFormat(format)
        .on('stderr', (line) => { stderrBuf += line + '\n'; })
        .on('error', (err) => {
          if (timer) clearTimeout(timer);
          const lastLines = stderrBuf.trim().split('\n').slice(-4).join(' | ');
          reject(new Error(lastLines || err.message));
        })
        .on('end', () => {
          if (timer) clearTimeout(timer);
          resolve();
        });
      timer = setTimeout(() => {
        try { cmd.kill('SIGKILL'); } catch {}
        reject(new Error('ffmpeg timeout'));
      }, FFMPEG_TIMEOUT_MS);
      cmd.save(outputFile);
    });
  } finally {
    ffmpegSemaphore.release();
  }
}

// WhatsApp-specific EXIF: TIFF wrapper with custom tag 0x5741 ('WA' LE) type UNDEFINED (7).
// This is the EXACT 22-byte header that wa-sticker-formatter / node-webpmux emit —
// the format proven to produce saveable stickers across thousands of bots.
//
// Two things that MUST stay as-is (both were bugs that blocked "save to favorites"):
//  1. Value offset = 22 (0x16) with NO trailing "next-IFD offset" field. WhatsApp's
//     parser reads the JSON immediately after the single IFD entry; adding the
//     spec-compliant 4-byte next-IFD terminator (offset 26) breaks it.
//  2. ONLY these 4 JSON fields. The app-store-link / is-avatar-sticker fields make
//     WhatsApp treat the sticker as belonging to a downloadable third-party app pack,
//     which silently disables saving it to personal favorites.
function buildExif(pack, author) {
  const json = JSON.stringify({
    // Sin la cuenta de nadie dentro: este id viaja en el sticker y se lee.
    'sticker-pack-id': 'com.daddysbot.stickers',
    'sticker-pack-name': pack,
    'sticker-pack-publisher': author,
    'emojis': [],
  });
  const data = Buffer.from(json, 'utf-8');

  const header = Buffer.from([
    0x49, 0x49, 0x2A, 0x00,             // TIFF magic (II, little-endian)
    0x08, 0x00, 0x00, 0x00,             // first IFD offset = 8
    0x01, 0x00,                         // 1 IFD entry
    0x41, 0x57,                         // tag 0x5741 ('WA' little-endian) — WhatsApp custom
    0x07, 0x00,                         // type 7 (UNDEFINED)
    0x00, 0x00, 0x00, 0x00,             // count = JSON byte length (filled below)
    0x16, 0x00, 0x00, 0x00,             // data offset = 22 (JSON starts right here)
  ]);
  header.writeUInt32LE(data.length, 14);

  return Buffer.concat([header, data]);
}

// Inject EXIF chunk directly into WebP binary (RIFF manipulation)
//
// LO AJENO SOLO SE MARCA (25 nov). El dueño: «al inyectar una marca en stickers
// de movimiento, sale con artefactos blancos». Lo de abajo (blend=no en los
// fotogramas que cubren el lienzo, y quitar el flag de alfa) es para los
// stickers QUE HACE EL BOT, que tienen todos sus fotogramas completos. Hay
// stickers de otros que también guardan cada fotograma a lienzo completo, pero
// con lo que no cambia en transparente para que se vea el anterior (conversores
// de GIF, o ffmpeg con -cr_threshold, en bloques de 16x16): con blend=no eso
// queda hueco, y sobre el fondo claro de WhatsApp se ve blanco. Así que a un
// sticker ajeno solo se le cambia el EXIF; `propio` es para los del bot.
function injectExifIntoWebP(webp, exifBuf, { propio = false } = {}) {
  if (webp.slice(0, 4).toString() !== 'RIFF') throw new Error('Not RIFF');
  if (webp.slice(8, 12).toString() !== 'WEBP') throw new Error('Not WebP');

  const chunkType = webp.slice(12, 16).toString();

  // Pad EXIF to even length (RIFF requirement)
  const exifPadded = exifBuf.length % 2 === 0 ? exifBuf : Buffer.concat([exifBuf, Buffer.alloc(1)]);
  const exifChunk = Buffer.alloc(8 + exifPadded.length);
  exifChunk.write('EXIF', 0, 'ascii');
  exifChunk.writeUInt32LE(exifBuf.length, 4);
  exifPadded.copy(exifChunk, 8);

  if (chunkType === 'VP8X') {
    const out = Buffer.from(webp);

    // BLEND=NO SOLO EN LOS FOTOGRAMAS QUE CUBREN EL LIENZO ENTERO.
    //
    // Los que produce nuestro encoder lo cubren siempre (x=0, y=0, w=h=lienzo,
    // se lo garantiza el filtro pad de ffmpeg), y ahi forzar "reemplaza en vez
    // de mezclar" arregla un defecto real: sin eso el renderer de WhatsApp
    // mezcla los pixeles semitransparentes del borde contra lo que dibujo el
    // fotograma ANTERIOR —contenido distinto en cada uno— y deja un fantasma
    // translucido en la costura entre la imagen y el borde transparente.
    //
    // PERO AQUI NO SOLO ENTRAN STICKERS NUESTROS. Un .webp animado que llega
    // hecho por otro —cualquier sticker de otro pack— viene casi siempre con
    // fotogramas PARCIALES: cada uno guarda solo el rectangulo que cambia y el
    // resto se hereda del anterior. A esos, forzarles blend=no les dice al
    // renderer que reemplacen todo el rectangulo, transparencia incluida, en
    // vez de dejar ver lo que habia debajo. El resultado son huecos: manchas
    // blancas donde tendria que seguir viendose el fotograma anterior.
    //
    // Por eso ahora se mira cada fotograma: si cubre el lienzo entero, se le
    // pone blend=no —donde es seguro y donde arregla el fantasma—; si es
    // parcial, se respeta lo que decidio quien lo creo.
    //
    // libwebp ademas siempre marca el flag Alpha (0x10) del VP8X aunque la
    // animacion sea del todo opaca, asi que se comprueba fotograma a fotograma
    // si hay alpha de verdad y solo se deja puesto cuando lo hay.
    const isAnim = !!(out[20] & 0x02); // Animation bit
    if (isAnim && propio) {
      let hasAlpha = false;
      // El lienzo, del propio VP8X: 'VP8X'(4) + tamanyo(4) + flags(4) = 24.
      const lienzoW = out.readUIntLE(24, 3);
      const lienzoH = out.readUIntLE(27, 3);
      let p = 12;
      while (p + 8 <= out.length) {
        const ct = out.slice(p, p + 4).toString();
        const cs = out.readUInt32LE(p + 4);
        if (ct === 'ANMF' && cs > 16) {
          const inner = out.slice(p + 24, p + 28).toString();
          if (inner === 'VP8L' || inner === 'ALPH') hasAlpha = true;
          // ANMF: x(3) y(3) w-1(3) h-1(3) duracion(3) flags(1). Las medidas van
          // guardadas menos uno, igual que las del lienzo, asi que se comparan
          // tal cual sin sumar nada a ninguna de las dos.
          const fx = out.readUIntLE(p + 8, 3);
          const fy = out.readUIntLE(p + 11, 3);
          const fw = out.readUIntLE(p + 14, 3);
          const fh = out.readUIntLE(p + 17, 3);
          if (fx === 0 && fy === 0 && fw === lienzoW && fh === lienzoH) {
            out[p + 23] |= 0x02; // bit 1 = blend=no (reemplaza, no mezcla)
          }
        }
        p += 8 + cs + (cs % 2);
      }
      if (!hasAlpha) out[20] &= ~0x10; // clear incorrect Alpha flag
    }

    out[20] |= 0x08; // set EXIF flag

    // Rebuild the container dropping any pre-existing EXIF chunk before appending
    // the new one. Re-stamping a sticker that already carried pack metadata (e.g.
    // !s replying to someone else's sticker) would otherwise leave TWO EXIF chunks
    // in the file — a malformed WebP that WhatsApp silently refuses to save.
    const head = out.slice(0, 12);   // RIFF + size + WEBP
    const kept = [];
    let pos = 12;
    while (pos + 8 <= out.length) {
      const type = out.slice(pos, pos + 4).toString();
      const size = out.readUInt32LE(pos + 4);
      const total = 8 + size + (size % 2);
      if (type !== 'EXIF') kept.push(out.slice(pos, pos + total));
      pos += total;
    }

    const result = Buffer.concat([head, ...kept, exifChunk]);
    result.writeUInt32LE(result.length - 8, 4);
    return result;
  }

  // VP8 or VP8L: parse dimensions and wrap with VP8X
  let width = 512, height = 512;
  let alphaUsed = false;
  try {
    if (chunkType === 'VP8 ') {
      const scaledW = webp.readUInt16LE(26);
      const scaledH = webp.readUInt16LE(28);
      width = scaledW & 0x3FFF;
      height = scaledH & 0x3FFF;
      // Simple-format 'VP8 ' never carries alpha — leave alphaUsed false.
    } else if (chunkType === 'VP8L') {
      // skip 'VP8L'(4) + size(4) + signature(1) = 21 bytes from file start, then at offset 21
      const bits = webp.readUInt32LE(21);
      width = (bits & 0x3FFF) + 1;
      height = ((bits >> 14) & 0x3FFF) + 1;
      // VP8L's 32-bit header packs width(14) + height(14) + alpha_is_used(1) +
      // version(3) — bit 28 tells us whether this bitstream actually has alpha,
      // so the new VP8X wrapper can set the flag correctly instead of always
      // clearing it (which silently dropped real transparency on bare-VP8L
      // webp re-stamped without ever having had a VP8X header of its own).
      alphaUsed = !!((bits >> 28) & 0x1);
    }
  } catch {}

  // VP8X chunk: 'VP8X' + size(10) + flags(4) + canvas_width_minus_1(3) + canvas_height_minus_1(3)
  const vp8xChunk = Buffer.alloc(18);
  vp8xChunk.write('VP8X', 0, 'ascii');
  vp8xChunk.writeUInt32LE(10, 4);
  vp8xChunk.writeUInt32LE(alphaUsed ? 0x18 : 0x08, 8); // EXIF flag (+ Alpha flag if real)
  // Clamp to ≥1: a crafted/degenerate WebP can decode to width/height 0, which
  // would make (dim-1) === -1 and throw RangeError in writeUIntLE.
  vp8xChunk.writeUIntLE(Math.max(width, 1) - 1, 12, 3);
  vp8xChunk.writeUIntLE(Math.max(height, 1) - 1, 15, 3);

  const originalChunks = webp.slice(12);     // VP8/VP8L chunk onwards
  const body = Buffer.concat([vp8xChunk, originalChunks, exifChunk]);
  const header = Buffer.alloc(12);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(body.length + 4, 4);
  header.write('WEBP', 8, 'ascii');
  return Buffer.concat([header, body]);
}

function addStickerMeta(webpBuffer, author, { propio = false } = {}) {
  const exif = buildExif(config.sticker.pack, author || config.sticker.author);
  // Pure buffer ops — no parsing overhead, no double-load. If it ever throws on
  // a malformed WebP, ship the sticker without pack metadata instead of dragging
  // in a heavy parser as a fallback (node-webpmux used to be that fallback).
  try {
    return injectExifIntoWebP(webpBuffer, exif, { propio });
  } catch (err) {
    logger.warn(`addStickerMeta: binary inject failed, sending without pack: ${err.message}`);
    return webpBuffer;
  }
}

// WhatsApp's documented ceiling for static stickers is ~100KB. Quality is
// dropped step by step only if the previous attempt overshot it — the first
// pass (q=90) is "maximum possible quality" and is kept whenever it fits.
const STATIC_TARGET_BYTES = 100 * 1024;
// Empieza en 100 porque cabe de sobra: una imagen de 512x512 con grano sale a
// 22 KB con q100 contra un tope interno de 100 KB. El escalon de q90 costaba
// calidad para ahorrar ocho kilobytes que nadie estaba pidiendo.
const STATIC_QUALITY_TIERS = [100, 90, 80, 65, 50, 35];

function encodeStaticWebp(inputFile, outputFile, quality, esfuerzo = 4) {
  return runFfmpeg(inputFile, outputFile, [
    '-vf', VF_STATIC,
    '-c:v', 'libwebp',
    '-frames:v', '1',
    '-q:v', String(quality),
    // EL 4 Y NO EL 6 (20 oct). Es el esfuerzo del compresor, no la calidad: la
    // calidad la pone -q:v. Medido en un núcleo con q100 sobre dos fotos de
    // 1080x1350: el 6 tarda 190-240 ms y el 4 tarda 80-135, con el fichero un
    // 2-3 % más grande (19,2 → 19,6 KB y 49,8 → 51,3 KB). Por debajo del 4 ya
    // engorda un 60-80 % y deja de compensar. Y ese 2-3 % no puede costar
    // calidad: si con el 4 no cabe, imageToSticker repite la misma calidad
    // con el 6 antes de bajar un escalón.
    '-compression_level', String(esfuerzo),
    '-an',
    '-y',
  ]);
}

async function imageToSticker(imageBuffer, author) {
  const ext = detectExt(imageBuffer);
  if (!ext) throw new Error('Formato de imagen no reconocido');

  // WebP: inject metadata directly — no ffmpeg needed
  if (ext === 'webp') return addStickerMeta(imageBuffer, author);

  const inputFile = tempFile(ext);
  const outputFile = tempFile('webp');
  await fs.writeFile(inputFile, imageBuffer);

  try {
    let out = null;
    let smallest = null;
    for (const quality of STATIC_QUALITY_TIERS) {
      for (const esfuerzo of [4, 6]) {
        let buf;
        try {
          await encodeStaticWebp(inputFile, outputFile, quality, esfuerzo);
          buf = await fs.readFile(outputFile);
        } catch { continue; }
        if (buf.length < 100) continue;
        if (!smallest || buf.length < smallest.length) smallest = buf;
        if (buf.length <= STATIC_TARGET_BYTES) { out = buf; break; }
      }
      if (out) break;
    }
    const result = out || smallest;
    if (!result) throw new Error('Sticker generado vacío');
    return addStickerMeta(result, author);
  } finally {
    await cleanTemp(inputFile);
    await cleanTemp(outputFile);
  }
}

// WhatsApp's real-world animated sticker limit is ~1MB (its documented 500KB
// guideline is conservative — clients accept up to roughly double that in practice).
const MAX_STICKER_BYTES = 1024 * 1024;

// 24 FPS COMO MUCHO (dueño, 27 nov: «24 FPS es lo usado en cine… como tope de
// FPS. Más allá de eso es ser greedy»). Los dos primeros escalones iban a 30:
// ahora todos van a 24, y el q75 que había entre q85 y q80 solo estaba para
// bajar de 30 a 24 sin tocar la calidad, así que sobra.
const FPS_TOPE = 24;

// Hasta 10 s, los fps son 24 y no bajan: la calidad y, al final, el lienzo son
// lo que se toca para que quepa. Los escalones se prueban en orden
// hasta que uno cabe en MAX_STICKER_BYTES. Desde el 25 nov hay dos salvedades
// (ver TOPE_ANIMADO_S): lo que pasa de 10 s reparte 240 fotogramas, y si ni el
// suelo cabe, se bajan sus fps (hasta 12) antes de acortar.
const ANIM_TIERS = [
  // ARRANCA EN q85, Y NO EN q95 (25 nov). El q95 se puso para gastar el
  // presupuesto entero, y el dueño: «todos pesan más de 1 MB, es demasiado».
  // Medido en doce clips de verdad (cámara, cámara HD y vertical, anime, CGI,
  // meme con texto): q95 pesa el doble que q85 (2,1x de media) y no se ve.
  // En lo normal, SSIM 0,994 contra 0,988, y a doble tamaño el texto y las
  // caras son iguales; solo la textura más fina (suelo, follaje) sale algo más
  // lisa. Un clip corto que pesaba casi 1 MB se queda en la mitad.
  { fps: 24, quality: 85, size: 512 },
  // `desde` marca en que escalon arranca un video segun lo que dure. Va en el
  // propio escalon y no en una tabla de indices aparte: si algún día la
  // escalera vuelve a no bajar de calidad de forma monotona (hasta el 27 nov
  // q80 iba despues de q75, porque bajaba los fps), una regla por numero se
  // equivoca.
  { fps: 24, quality: 80, size: 512, desde: 3 },
  { fps: 24, quality: 70, size: 512, desde: 5 },
  { fps: 24, quality: 60, size: 512, desde: 8 },
  { fps: 24, quality: 50, size: 512 },
  // LOS DE 3 A 10 SEGUNDOS, A 500 KB (25 nov). El dueño: «enfoca la
  // optimización en los de movimiento de 3 a 10 segundos». Un vídeo así no
  // tiene nada repetido que quitar: pesar menos es bajar calidad, y lo que
  // menos se nota es bajarla aquí, a 512 px. Medido en ocho clips contra la
  // misma referencia: q30 a 512 px se ve mejor que q45 a 384 en los ocho, y
  // q60 a 384 pesa más que q30 a 512 sin verse mejor (por eso ya no está). A
  // tamaño de móvil q70 y q30 casi no se distinguen; a doble tamaño, q30
  // alisa algo la textura fina (suelo, grano). Ver OBJETIVO_LIGERO.
  { fps: 24, quality: 40, size: 512 },
  { fps: 24, quality: 30, size: 512, ligero: true },
  { fps: 24, quality: 45, size: 384 },
  // EL SUELO. Por debajo de esto no se baja la calidad (dueño, 25 oct: se
  // añadieron 384 a q25, 320 y 256 px para que un GIF largo cupiera, y «la
  // calidad ha bajado demasiado»). Lo que no quepa aquí se acorta: ver el
  // recorte en videoToSticker.
  { fps: 24, quality: 35, size: 384 },
];

// Empirically measured libwebp output-size multipliers per quality/canvas-size,
// relative to q85 @ 512px (benchmarked across multiple unrelated source clips —
// the ratios held within ~1% of each other regardless of content, since they
// mostly track encoder bit-allocation curves rather than scene complexity).
// Lets videoToSticker predict a tier's output size from one real encode of a
// different tier, instead of having to run ffmpeg again just to find out it
// still overshoots — each skipped tier saves a multi-second re-encode.
// Hasta donde llega el modelo de prediccion. Por encima de esta calidad los
// multiplicadores de abajo NO se cumplen —libwebp deja de comprimir de forma
// proporcional— asi que un escalon por encima puede intentarse, pero nunca
// puede servir de REFERENCIA para estimar los demas.
const REF_MAX_QUALITY = 85;
// q40 y q30 (25 nov): medidos a 24 fps en ocho clips, q40 pesa 0,88 de q50 y
// q30 0,75 (de 0,84 a 0,67 según el clip).
const QUALITY_SIZE_FACTOR = { 95: 1.47, 85: 1.0, 80: 0.853, 75: 0.737, 70: 0.704, 60: 0.649, 50: 0.591, 45: 0.558, 40: 0.52, 35: 0.482, 30: 0.44 };

// ─── LOS DE 3 A 10 SEGUNDOS APUNTAN A 500 KB (25 nov) ───────────────────────
//
// Con 3 segundos o más, la escalera no se conforma con caber en 1 MB: busca el
// primer escalón que quepa en 500 KB (lo que WhatsApp pide a los stickers
// animados de sus packs), y para eso baja como mucho hasta el escalón
// `ligero` (q30 a 512 px). Si ni ahí cabe en 500 KB, se queda ese mientras
// quepa en 1 MB; si tampoco, sigue la escalera de siempre hacia 1 MB. Medido:
// un meme de 5 s, de 998 a 641 KB; un vertical de 6 s, de 1.023 a 594; un vídeo
// HD de 5 s, de 985 a 696. Lo que ya pesaba menos de 500 KB no cambia, y los
// de menos de 3 segundos tampoco.
const OBJETIVO_LIGERO = 500 * 1024;
const DESDE_LIGERO_S = 3;
const CANVAS_SIZE_FACTOR = { 512: 1.0, 384: 0.70 };

function predictTierBytes(tier, refTier, refBytes) {
  return refBytes
    * (tier.fps / refTier.fps)
    * (QUALITY_SIZE_FACTOR[tier.quality] / QUALITY_SIZE_FACTOR[refTier.quality])
    * (CANVAS_SIZE_FACTOR[tier.size] / CANVAS_SIZE_FACTOR[refTier.size]);
}

// Probe video duration with ffprobe so we can skip tiers that will obviously
// overshoot 1MB. Returns 0 on error (treated as "unknown / short"). Spawns
// ffprobe directly (instead of fluent-ffmpeg's callback) so the 5s timeout can
// SIGKILL a probe that hangs on a malformed/hostile video — otherwise every
// such request would leak a lingering ffprobe process.
// ─── LA DURACION SE LE PREGUNTA A FFMPEG, NO A FFPROBE ──────────────────────
//
// Esto usaba `ffprobe` y nada mas. Y `ffprobe` PUEDE NO EXISTIR: el paquete
// @ffmpeg-installer solo trae el `ffmpeg`, asi que en una maquina sin ffmpeg de
// sistema la llamada revienta con ENOENT, el `catch` se la traga y devuelve 0.
//
// Cero significa «no se cuanto dura», y `startTierIndex(0)` es 0, o sea que la
// escalera arranca SIEMPRE en el escalon mas caro. Medido en esa situacion: un
// video de 8 segundos son cuatro codificaciones y 22,9 s de un core, cuando
// sabiendo la duracion serian 10,0 s. Trece segundos de core por no saber un
// numero que ya estaba ahi.
//
// En la VPS hoy no pasa —el despliegue borra el ffmpeg empaquetado justo cuando
// el sistema tiene ffmpeg Y ffprobe, asi que alli ffprobe existe— pero es una
// bomba con temporizador para cualquier otra maquina, y una que no deja rastro.
//
// Asi que si ffprobe falla, se le pregunta a ffmpeg, que siempre esta: `ffmpeg
// -i fichero` escupe la duracion y los fps en la primera linea de Stream. Son 9
// ms medidos, y es la misma tecnica que ya usa utils/redes.js.
function porFfmpeg(inputFile) {
  return new Promise((resolve) => {
    let texto = '';
    let proc;
    try { proc = spawnSuave(ffmpegPath, ['-hide_banner', '-i', inputFile, '-t', '0', '-f', 'null', '-']); }
    catch { return resolve({ segundos: 0, fps: 0 }); }
    const t = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} resolve({ segundos: 0, fps: 0 }); }, 8000);
    proc.stderr?.on('data', (d) => { texto += d.toString(); });
    proc.on('error', () => { clearTimeout(t); resolve({ segundos: 0, fps: 0 }); });
    proc.on('close', () => {
      clearTimeout(t);
      const d = /Duration: (\d+):(\d+):(\d+\.?\d*)/.exec(texto);
      const f = /,\s*([\d.]+)\s*fps[,\s]/.exec(texto);
      // El formato de los píxeles: «Video: h264 (High) (avc1 / …), yuv420p(tv, …)».
      const p = /Stream #[^\n]*?Video: [^,\n]+, ([a-z0-9_]+)/.exec(texto);
      resolve({
        segundos: d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : 0,
        fps: f ? Number(f[1]) : 0,
        pixFmt: p ? p[1] : '',
      });
    });
  });
}

// Duracion, fotogramas por segundo y formato de los pixeles del origen, con
// ffprobe si esta y con ffmpeg si no. Los fps hacen falta para no inventarse
// fotogramas (ver VF_ANIM) y el formato, para saber si se pueden quitar los
// repetidos sin convertir nada (FORMATOS_SIN_CONVERSION).
async function medidasDe(inputFile) {
  const porSonda = await getVideoDurationS(inputFile);
  const porFf = await porFfmpeg(inputFile);
  return {
    segundos: porSonda > 0 ? porSonda : porFf.segundos,
    fps: porFf.fps,
    pixFmt: porFf.pixFmt || '',
  };
}

function getVideoDurationS(inputFile) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (v) => { if (settled) return; settled = true; clearTimeout(t); resolve(v); };
    let proc;
    try {
      // La del VÍDEO: el audio puede durar más, y con los repetidos fuera esta
      // cifra es la que dice cuánto dura el último fotograma (completarDuracion).
      proc = spawnSuave(ffprobePath, [
        '-v', 'error',
        '-select_streams', 'v:0',
        '-show_entries', 'stream=duration:format=duration',
        '-of', 'json', inputFile,
      ]);
    } catch { return resolve(0); }
    const t = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} finish(0); }, 5000);
    let out = '';
    proc.stdout.on('data', (d) => { out += d.toString(); });
    proc.on('error', () => finish(0));
    proc.on('close', () => {
      try {
        const j = JSON.parse(out);
        const durs = (j.streams || []).map(s => parseFloat(s.duration)).filter(x => isFinite(x) && x > 0);
        const dur = durs[0] ?? parseFloat(j.format?.duration ?? '0');
        finish(isFinite(dur) && dur > 0 ? dur : 0);
      } catch { finish(0); }
    });
  });
}

// Pick the first tier index likely to produce a file ≤ 1MB without re-encoding.
// Rough estimate, real content varies widely, so stay conservative (prefer one
// re-encode over sending a blurry sticker).
// EL ESCALON DE ARRANQUE LO DICE EL PROPIO ESCALON. Esto devolvia indices a
// pelo —0, 2, 3, 4— y cualquier escalon nuevo al principio de ANIM_TIERS los
// corria todos: un video de seis segundos pasaba a arrancar mas arriba de lo
// previsto y se comia codificaciones de sobra antes de bajar. Con la marca
// `desde` en cada escalon, la escalera puede crecer por arriba sin tocar esto.
function startTierIndex(durationS) {
  const d = durationS || 0;
  let idx = 0;
  ANIM_TIERS.forEach((t, i) => { if (t.desde !== undefined && d >= t.desde) idx = i; });
  return idx;
}

// ─── PARAR A TIEMPO LA PASADA QUE NO VA A CABER (24 dic) ────────────────────
//
// Cada escalón de más es el vídeo entero codificado otra vez, y que no cabía se
// sabía al final: uno de 10 s con mucho detalle hacía cuatro pasadas enteras
// para quedarse con la última. Pero cada fotograma va entero y pesa lo suyo sin
// depender de los demás, y ffmpeg los va escribiendo según salen. Se mira el
// fichero a medias:
//
//   1. Si ya se ha pasado de peso, o lleva casi todo y va camino de pasarse de
//      largo, se para ahí.
//   2. Se cata lo que falta: el mismo escalón, con uno de cada tantos
//      fotogramas. De ahí sale lo que habría pesado COMO POCO.
//   3. Si ni como poco cabe, a otro escalón, que se elige con ese peso. Si
//      podría caber, la pasada se hace entera.
//
// Siempre como poco: pensar que pesa más de lo que pesa saltaría un escalón que
// cabía, y saldría un sticker peor que antes. Quedarse corto solo cuesta tiempo.
// Lo que se manda sale siempre de una pasada entera: es el mismo sticker de
// antes, byte a byte, o alguna vez uno algo mejor. Medido en 93 vídeos con los
// dos ffmpeg, el del sistema y el de GitHub: ver MOTOR.md.
//
// CORTE: se para con 12 fotogramas o más hechos y 36 o más por hacer (menos no
// paga la cata), si pasa del tope, o con el 80 % del tope escrito y camino de
// una vez y media. Cortando antes, a los que empiezan fuerte y luego se calman
// se les paraba para nada.
// CATA: unos 24 fotogramas, y se le quita dos veces y media su error típico, un
// 2 % por lo menos. Al último escalón se va directo con la cata si se espera
// que pase de 1,3 veces el tope.
const CORTE = { desde: 12, quedan: 36, parte: 0.8, sobra: 1.5 };
const CATA = { fotogramas: 24, error: 2.5, minimo: 0.02, directa: 1.3 };
const MIRAR_MS = 150;

// Los fotogramas enteros que hay en un webp, acabado o a medio escribir: lo que
// pesa cada uno y lo que dura. Solo lee las cabeceras, y sigue por donde iba.
async function leerFotogramas(fichero, leidos = { pos: 12, lista: [] }) {
  const fd = await fs.open(fichero, 'r');
  try {
    const { size } = await fs.fstat(fd);
    const cabecera = Buffer.alloc(24);
    while (leidos.pos + 24 <= size) {
      await fs.read(fd, cabecera, 0, 24, leidos.pos);
      const largo = cabecera.readUInt32LE(4);
      const fin = leidos.pos + 8 + largo + (largo % 2);
      if (fin > size) break;
      if (cabecera.toString('latin1', 0, 4) === 'ANMF') {
        leidos.lista.push({ bytes: fin - leidos.pos, ms: cabecera.readUIntLE(20, 3) });
      }
      leidos.pos = fin;
    }
  } finally {
    await fs.close(fd);
  }
  return leidos;
}
const suma = (lista, que) => lista.reduce((total, f) => total + f[que], 0);

// Con lo que lleva escrito, ¿se va a pasar de `hasta` bytes, y queda bastante
// como para que parar compense? `cuantos` es cuántos fotogramas tiene en total,
// si ya se sabe por una pasada anterior; si no, se calculan por el tiempo.
function seVaAPasar(escritos, hasta, totalMs, cuantos = 0) {
  const n = escritos.length;
  const ms = suma(escritos, 'ms');
  if (n < CORTE.desde || !ms || !totalMs) return false;
  const todos = cuantos || n * (totalMs / ms);
  if (todos - n < CORTE.quedan) return false;
  const bytes = suma(escritos, 'bytes');
  return bytes > hasta || (bytes > hasta * CORTE.parte && bytes * (todos / n) > hasta * CORTE.sobra);
}

// Uno de cada cuántos coge la cata de los que faltan desde `desde`, para que
// salgan unos veinticuatro. `cuantos` es una cuenta: los repetidos no se
// escriben, y si luego hay más movimiento son más. Salen el triple como mucho.
function saltoDeCata(desde, cuantos, totalMs, fps) {
  const todos = Math.max(1, Math.round((totalMs / 1000) * fps) - desde);
  const faltan = Math.min(todos, Math.max(1, cuantos - desde));
  return Math.max(1, Math.round(faltan / CATA.fotogramas), Math.ceil(todos / (3 * CATA.fotogramas)));
}

// Lo que pesaría COMO POCO la pasada entera: lo ya escrito, más lo que falta según
// la cata, menos lo que la cata se puede equivocar (cuánto cambia el peso de un
// fotograma cogido al siguiente). Cuántos faltan lo dicen los saltos y, para el
// último trozo, el tiempo que queda; si queda más que un salto entero, es que el
// vídeo se congela o se acaba antes, y ese trozo cuenta uno.
function leerCata(escritos, cogidos, cada, totalMs) {
  const n = cogidos.length;
  const antes = suma(escritos, 'ms');
  const hastaElUltimo = suma(cogidos.slice(0, -1), 'ms');
  const enSaltos = (n - 1) * cada;
  const msPorUno = enSaltos ? hastaElUltimo / enSaltos : antes / (escritos.length || 1);
  const cola = msPorUno > 0 ? Math.round((totalMs - antes - hastaElUltimo) / msPorUno) : cada;
  const faltan = enSaltos + (cola > cada + 1 ? 1 : Math.min(cada, Math.max(1, cola)));
  const media = suma(cogidos, 'bytes') / n;
  let cambios = 0;
  for (let i = 1; i < n; i++) cambios += (cogidos[i].bytes - cogidos[i - 1].bytes) ** 2;
  const varianza = n > 1 ? cambios / (2 * (n - 1)) : media ** 2;
  const error = Math.sqrt((varianza / n) * Math.max(0, 1 - n / Math.max(faltan, n))) * faltan;
  const comoPoco = media * faltan - Math.max(CATA.error * error, CATA.minimo * media * faltan);
  return { poco: suma(escritos, 'bytes') + Math.max(0, comoPoco), cuantos: escritos.length + faltan };
}

// Use the plain `libwebp` encoder, NOT `libwebp_anim`. libwebp_anim applies
// inter-frame compression: it emits partial ANMF frames (only the changed
// region, positioned at a Y offset, with blend=yes / dispose=none). Spec-
// compliant decoders reconstruct these fine, but WhatsApp's decoder does not —
// it renders the partial regions stacked, producing the duplicated, pixelated
// "split in two" sticker. Plain `libwebp` emits every frame as a FULL keyframe
// (full canvas, no blending), which WhatsApp renders faithfully. Output is a bit
// larger, which the size-tiering loop in videoToSticker already handles.
//
// Y NO SOLO POR WHATSAPP (medido el 25 nov, decodificando con libwebp). A q85,
// libwebp_anim pesa un 30-58 % menos con cámara fija y un 7 % con cámara en
// movimiento, pero da por iguales los cambios pequeños y la calidad cae: en un
// vídeo de cámara fija, de 47,7 a 40,6 dB. Para pesar menos sin perder nada
// está quitar los fotogramas repetidos de verdad (QUITA_REPETIDOS).
//
// `corta`, si viene, mira lo que ya hay escrito y dice si se para; una pasada
// parada devuelve sus fotogramas, y una entera, null. `salto` es para la cata.
async function encodeAnimWebp(inputFile, outputFile, fps, quality, size = 512, fpsOrigen = 0, segundos = TOPE_ANIMADO_S, repetidos = false, topeMs = FFMPEG_TIMEOUT_MS, { corta = null, salto = null } = {}) {
  await ffmpegSemaphore.acquire();
  try {
    // Todas las pasadas escriben en el mismo fichero: el de la anterior, fuera,
    // o esta se mediría con lo que dejó aquella.
    if (corta || salto) await fs.remove(outputFile);
    return await new Promise((resolve, reject) => {
      let stderrBuf = '';
      let timer = null;
      let vigia = null;
      let acabada = false;
      let parada = null;
      const recoger = () => { acabada = true; clearTimeout(timer); clearTimeout(vigia); };
      const cmd = ffmpeg(inputFile).renice(PRIORIDAD_FONDO)
        .setFfmpegPath(ffmpegPath)
        // ─── EL TOPE DE DURACION, Y VA COMO OPCION DE ENTRADA ────────────────
        //
        // Sin tope, un video largo se codifica ENTERO y varias veces. Medido:
        // uno de quince segundos son tres pasadas y 30,8 s del unico core, y
        // acaba saliendo a 384 px con calidad 35 porque a 512 no cabia. Y peor:
        // el coste es lineal (26,4 ms por fotograma, medido a 4, 8, 15 y 30
        // segundos), asi que por encima de unos 57 segundos TODOS los escalones
        // de 512 revientan por el tope de 45 s, y como el fallo de un escalon
        // solo hace `continue`, se encadenan siete timeouts: cinco minutos de
        // core pinchado por un video que nadie va a ver entero.
        //
        // DIEZ SEGUNDOS, Y ANTES PONIA OCHO. El ocho venia de que «es lo que
        // WhatsApp reproduce de un sticker animado», que es una afirmacion que
        // no trae de donde sale y que desde aqui no se puede comprobar: eso lo
        // decide el telefono que lo recibe, no el que lo hace.
        //
        // Lo que si se puede medir es lo que cuesta, y medido esta. En el
        // escalon donde arranca de verdad un video de ocho segundos o mas
        // —`desde: 8`, o sea 24 fps y q60 a 512 px— contra el tope de 1 MB:
        //
        //   contenido normal  ·  8 s: 132 KB   10 s: 166 KB
        //   contenido dificil ·  8 s: 728 KB   10 s: 898 KB
        //
        // O sea 1,25x exacto, que es lo que crecen los fotogramas: 192 -> 240.
        // Cabe en los dos casos y SIN CAMBIAR DE ESCALON, que es lo que
        // importaba: `desde: 8` ya mete en el mismo peldaño a todo lo que dure
        // ocho segundos o mas, asi que subir el tope no baja la calidad de
        // nadie. Solo son un 25% mas de fotogramas que codificar.
        //
        // Y cortar sigue siendo necesario: el coste es lineal (26,4 ms por
        // fotograma, medido a 4, 8, 15 y 30 segundos), asi que sin tope un
        // video de un minuto revienta el limite de 45 s en todos los escalones
        // de 512 y encadena siete timeouts.
        //
        // Si algun dia se ve que el telefono corta antes, esto es UN NUMERO.
        //
        // VEINTE DESDE EL 25 NOV, con los fotogramas de diez: lo que pasa de
        // 10 s baja los fps (ver TOPE_ANIMADO_S), así que el coste por pasada
        // sigue siendo el de 240 fotogramas, más decodificar el doble.
        //
        // `inputOptions` y no `outputOptions`: como opcion de entrada, ffmpeg
        // deja de LEER al llegar al tope. Puesta a la salida decodifica el
        // video entero y tira lo que sobra.
        .inputOptions(['-t', String(segundos)])
        .outputOptions([
          '-map', '0:v:0',
          '-vf', VF_ANIM(fps, size, fpsOrigen, repetidos, salto),
          '-c:v', 'libwebp',
          '-loop', '0',
          '-an',
          '-q:v', String(quality),
          // EL ESFUERZO ES 4, Y SIN -preset (25 nov). Aquí ponía
          // `-compression_level 2` junto a `-preset default`, y con un preset
          // ffmpeg toma el esfuerzo del preset (4) y tira el que se le pasa:
          // el 2 no se aplicó nunca (mismo fichero byte a byte con 2 que con 6).
          // Se deja el 4, que es lo que salía, escrito como lo que es: el 5
          // ahorra un 2 % y tarda un 12 % más, y el 6 un 4 % por siete veces
          // el tiempo. Ojo: con -preset también se ignora `-lossless`.
          '-compression_level', '4',
          '-y',
        ])
        .toFormat('webp')
        .on('stderr', (line) => { stderrBuf += line + '\n'; })
        .on('error', () => {
          recoger();
          if (parada) return resolve(parada);
          const lastLines = stderrBuf.trim().split('\n').slice(-4).join(' | ');
          reject(new Error(lastLines || 'ffmpeg error'));
        })
        .on('end', () => {
          recoger();
          resolve(null);
        })
        .save(outputFile);
      const leidos = { pos: 12, lista: [] };
      const mirar = async () => {
        await leerFotogramas(outputFile, leidos).catch(() => {}); // aún no existe
        if (acabada) return;
        if (!corta(leidos.lista)) { vigia = setTimeout(mirar, MIRAR_MS); return; }
        parada = leidos.lista;
        try { cmd.kill('SIGKILL'); } catch {}
      };
      if (corta) vigia = setTimeout(mirar, MIRAR_MS);
      timer = setTimeout(() => {
        try { cmd.kill('SIGKILL'); } catch {}
        reject(new Error('ffmpeg timeout'));
      }, topeMs);
    });
  } finally {
    ffmpegSemaphore.release();
  }
}

// ─── EL ÚLTIMO FOTOGRAMA DURA LO QUE QUEDA ──────────────────────────────────
//
// Sin los repetidos, cada fotograma dura hasta el siguiente que cambia, salvo
// el último: el muxer de ffmpeg le pone un solo periodo (33 ms). Una foto fija
// de 6 s salía como dos fotogramas que duraban 166 ms en total, y un vídeo que
// se congela al final perdía la pausa antes de volver a empezar. Aquí el
// último se alarga hasta `objetivoMs`, lo que dura el vídeo (con su tope). Solo
// alarga, y solo si falta más de un fotograma: lo demás no se toca.
function completarDuracion(webp, objetivoMs) {
  if (!webp || webp.length < 16 || !(objetivoMs > 0)) return webp;
  let pos = 12;
  let total = 0;
  let ultimo = -1;
  while (pos + 8 <= webp.length) {
    const largo = webp.readUInt32LE(pos + 4);
    if (webp.slice(pos, pos + 4).toString('latin1') === 'ANMF' && largo >= 16) {
      total += webp.readUIntLE(pos + 20, 3);
      ultimo = pos;
    }
    pos += 8 + largo + (largo % 2);
  }
  if (ultimo < 0) return webp;
  const dura = webp.readUIntLE(ultimo + 20, 3);
  const falta = Math.round(objetivoMs) - total;
  if (falta <= Math.max(dura, 40)) return webp;
  const out = Buffer.from(webp);
  out.writeUIntLE(Math.min(dura + falta, 0xFFFFFF), ultimo + 20, 3);
  return out;
}

function contarFotogramas(webp) {
  let pos = 12;
  let n = 0;
  while (webp && pos + 8 <= webp.length) {
    const largo = webp.readUInt32LE(pos + 4);
    if (webp.slice(pos, pos + 4).toString('latin1') === 'ANMF') n++;
    pos += 8 + largo + (largo % 2);
  }
  return n;
}

// Lo que dura la animación: la suma de lo que dura cada fotograma.
function duracionMs(webp) {
  let pos = 12;
  let total = 0;
  while (webp && pos + 8 <= webp.length) {
    const largo = webp.readUInt32LE(pos + 4);
    if (webp.slice(pos, pos + 4).toString('latin1') === 'ANMF' && largo >= 16) total += webp.readUIntLE(pos + 20, 3);
    pos += 8 + largo + (largo % 2);
  }
  return total;
}

// ─── LO QUE SALIÓ DE CADA STICKER ANIMADO (25 nov) ──────────────────────────
//
// El dueño: «parece que el bot no hace stickers de más de 5 segundos». Desde
// el grupo no se sabe si el bot lo hizo corto o si es el teléfono el que lo
// corta. Cada sticker animado sale con su ficha: lo que duraba el vídeo, lo
// que dura el sticker, sus fotogramas y fps, la calidad y el lienzo, el peso,
// las pasadas de ffmpeg y lo que tardó, y si se bajaron fps o se acortó. El
// comando la apunta y `npm run estado` enseña la última.
const INFO = new WeakMap();
function infoDe(buf) {
  return (buf && typeof buf === 'object' && INFO.get(buf)) || null;
}

// `rutaOrigen`: si el que llama ya escribio el medio en un temporal, se usa ese
// y no se escribe una segunda copia. El fichero sigue siendo suyo y lo borra el.
async function videoToSticker(videoBuffer, author, rutaOrigen = null) {
  const detected = videoBuffer ? detectExt(videoBuffer) : null;

  if (detected === 'webp') {
    // Un sticker animado que ya cabe se re-sella tal cual: recodificarlo solo
    // lo empeoraría. El que no cabe se compone y baja por la escalera de
    // siempre (ver componerWebpAnimado). Si no se puede componer, se re-sella
    // y el comando dice que pesa demasiado, como antes.
    if (videoBuffer.length <= MAX_STICKER_BYTES - 4096 || !isAnimatedWebP(videoBuffer)) {
      return addStickerMeta(videoBuffer, author);
    }
    const compuesto = await componerWebpAnimado(videoBuffer);
    if (!compuesto) return addStickerMeta(videoBuffer, author);
    try {
      return await videoToSticker(null, author, compuesto);
    } finally {
      await cleanTemp(compuesto);
    }
  }

  const t0 = Date.now();
  const ext = detected || 'mp4';
  const inputFile = rutaOrigen || tempFile(ext);
  const outputFile = tempFile('webp');
  if (!rutaOrigen) await fs.writeFile(inputFile, videoBuffer);

  try {
    const medidas = await medidasDe(inputFile);
    const durationS = medidas.segundos;
    const fpsOrigen = medidas.fps;
    const startIdx = startTierIndex(durationS);
    // Los repetidos fuera solo si el origen es YUV plano: ver QUITA_REPETIDOS.
    const repetidos = FORMATOS_SIN_CONVERSION.test(medidas.pixFmt || '');
    // HASTA 20 S, CON LOS FOTOGRAMAS DE 10 (25 nov, ver TOPE_ANIMADO_S): lo que
    // pasa de 10 s baja los fps de toda la escalera, y la calidad y el lienzo
    // de cada escalón son los de siempre. Sin saber lo que dura, como antes:
    // los diez primeros segundos.
    const leer = durationS > 0 ? TOPE_ANIMADO_S : SIN_BAJAR_FPS_S;
    const fpsTope = fpsParaDuracion(durationS);
    const escalera = ANIM_TIERS.map((t) => (t.fps > fpsTope ? { ...t, fps: fpsTope } : t));
    // Lo que tiene que durar la animación con un tope de `seg` segundos.
    const objetivoMs = (seg) => (durationS > 0 ? Math.min(durationS, seg) * 1000 : 0);
    // EL 1 MB ES CON LA MARCA DENTRO (25 nov). La marca (EXIF) se pone al
    // final y suma unos cientos de bytes, así que un sticker que entraba
    // justo salía por encima de 1 MB y el comando contestaba que pesaba
    // demasiado. Con 20 s de un vídeo vertical quedaban 378 bytes de margen.
    const limite = MAX_STICKER_BYTES - (buildExif(config.sticker.pack, author || config.sticker.author).length + 64);
    // Cada pasada de ffmpeg pasa por aquí: se cuenta, se le alarga el último
    // fotograma si hace falta y se apunta con qué salió (para infoDe). Los fps
    // son los que salen de verdad: el filtro no sube los del origen.
    // Con `hasta` (bytes), la pasada se para en cuanto se ve que no va a caber:
    // devuelve null, y lo que dejó escrito queda en `aMedias` para la cata.
    const fpsReales = (fps) => (fpsOrigen > 0 ? Math.min(fpsOrigen, fps) : fps);
    const totalMs = objetivoMs(leer);
    let pasadas = 0;
    let cortadas = 0;
    let aMedias = null;
    let cuantos = 0; // los fotogramas que tiene en total, cuando se sabe
    const hechoCon = new Map();
    const codificar = async (fps, quality, size, segundos, hasta = 0) => {
      const corta = hasta && totalMs ? (escritos) => seVaAPasar(escritos, hasta, totalMs, cuantos) : null;
      aMedias = await encodeAnimWebp(inputFile, outputFile, fps, quality, size, fpsOrigen, segundos, repetidos, FFMPEG_TIMEOUT_MS, { corta });
      if (aMedias) {
        cortadas++;
        if (!cuantos) cuantos = Math.round(aMedias.length * (totalMs / suma(aMedias, 'ms')));
        return null;
      }
      pasadas++;
      let b = await fs.readFile(outputFile);
      if (repetidos) b = completarDuracion(b, objetivoMs(segundos));
      hechoCon.set(b, { fps: fpsReales(fps), quality, size });
      cuantos = contarFotogramas(b);
      return b;
    };
    // LA CATA: lo que pesaría como poco, entera, una pasada de ese escalón que
    // se ha parado con `escritos` hechos (ninguno si ni se empezó). Si no se
    // puede saber, cero, y se hace entera: con un solo fotograma cogido sale una
    // imagen fija, y si el vídeo dura menos de lo que dice, puede no salir nada.
    const catar = async ({ fps, quality, size }, escritos) => {
      const cada = saltoDeCata(escritos.length, cuantos, totalMs, fpsReales(fps));
      try {
        await encodeAnimWebp(inputFile, outputFile, fps, quality, size, fpsOrigen, leer, repetidos, FFMPEG_TIMEOUT_MS, { salto: { desde: escritos.length, cada } });
        const { lista: cogidos } = await leerFotogramas(outputFile);
        if (!cogidos.length) return 0;
        const cata = leerCata(escritos, cogidos, cada, totalMs);
        cuantos = cata.cuantos;
        return cata.poco;
      } catch (e) {
        logger.unaVez('sticker animado: la cata', e);
        return 0;
      }
    };
    // Lo que puede pesar el escalón i: con 3 s o más, 500 KB hasta el escalón
    // ligero (OBJETIVO_LIGERO); en lo demás, 1 MB.
    const iLigero = ANIM_TIERS.findIndex((t) => t.ligero);
    const tope = (i, segundos) => (segundos >= DESDE_LIGERO_S && i <= iLigero ? OBJETIVO_LIGERO : limite);
    const ligero = durationS >= DESDE_LIGERO_S;

    let buf = null;
    let smallest = null;   // keep the lightest valid encode as a fallback
    let refBytes = null, refTier = null; // last real encode, feeds predictTierBytes
    let cupo = -1;         // el escalón donde cupo
    let ultimo = 0;        // lo que pesa el último probado, que es el más ligero
    const noCabe = () => ultimo > limite && !(smallest && smallest.length <= limite);
    for (let i = startIdx; i < escalera.length; i++) {
      const tier = escalera[i];
      // Skip a tier predicted to still overshoot — never skip the last tier, so
      // there's always a final real encode to fall back to. 8% headroom on the
      // cap absorbs the small variance the benchmark showed across content types.
      // Hacia los 500 KB, sin holgura: cada intento de más es una codificación
      // entera (un meme de 6 s pasaba de 3,8 a 10 s por uno que se quedó en
      // 504 KB). Y con 3 s o más, el escalón ligero no se salta mientras pueda
      // caber en 1 MB: lo que pese de verdad decide si se queda él.
      const meta = tope(i, durationS);
      if (refBytes !== null && i < escalera.length - 1) {
        const prevision = predictTierBytes(tier, refTier, refBytes);
        const sobra = ligero && i === iLigero
          ? prevision > limite * 1.08
          : prevision > meta * (meta === OBJETIVO_LIGERO ? 1 : 1.08);
        if (sobra) continue;
      }
      const { fps, quality, size } = tier;
      // Lo que puede pesar para quedarse aquí: el ligero vale hasta 1 MB.
      const hasta = ligero && i === iLigero ? limite : meta;
      // Al último se llega siempre, se espere lo que se espere; si es que se va a
      // pasar de largo, no se empieza: basta la cata, y de su peso salen los fps.
      const directa = refBytes !== null && i === escalera.length - 1
        && predictTierBytes(tier, refTier, refBytes) > hasta * CATA.directa;
      let peso = 0;
      try {
        buf = directa ? null : await codificar(fps, quality, size, leer, hasta);
        if (!buf) peso = await catar(tier, directa ? [] : aMedias);
        // Empezaba fuerte y luego se calma: puede que quepa, y se hace entera.
        if (!buf && peso <= hasta) buf = await codificar(fps, quality, size, leer);
      } catch (e) {
        // UN ESCALON QUE FALLA DEJA RASTRO. Este catch estaba mudo, y con el
        // mudo la unica señal de que la escalera entera se cae es un «sticker
        // animado vacio» al final, que no dice nada de por que. Se cuenta una
        // vez por motivo, que es lo que hace logger.unaVez.
        logger.unaVez(`sticker animado q${tier.quality}@${tier.size}`, e);
        continue;
      }
      if (buf && buf.length < 100) continue;
      if (buf) peso = buf.length;
      ultimo = peso;
      // EL ESCALON DE ARRIBA NO SIRVE PARA PREDECIR NADA.
      //
      // Los multiplicadores de QUALITY_SIZE_FACTOR se midieron de q85 hacia
      // abajo, y ahi se cumplen. Por encima de q85 libwebp deja de comprimir de
      // forma proporcional: en un GIF de colores planos, q95 pesa OCHO veces lo
      // que q85, no 1,47. Tomandolo como referencia, la prediccion daba por
      // imposibles TODOS los escalones de 512 px y el sticker terminaba a 384 —
      // peor de lo que salia antes de tocar nada.
      //
      // Asi que un escalon por encima de q85 que no cabe se descarta y ya esta:
      // el siguiente se codifica de verdad y es ese el que queda de referencia.
      // Hoy la escalera arranca en q85 (ver ANIM_TIERS) y no hay ninguno por
      // encima, pero la regla se queda por si vuelve alguno.
      if (tier.quality <= REF_MAX_QUALITY) { refBytes = peso; refTier = tier; }
      if (!buf) continue;
      if (buf.length <= meta) { smallest = buf; cupo = i; break; }
      // EL ESCALÓN LIGERO: si ni ahí cabe en 500 KB, se queda él mientras
      // quepa en 1 MB. Bajar más para los 500 KB ya se vería.
      if (ligero && i === iLigero && buf.length <= limite) { smallest = buf; cupo = i; break; }
      if (!smallest || buf.length < smallest.length) smallest = buf;
    }
    // SUBIR SI LOS REPETIDOS DEJARON SITIO (25 nov). El escalón de arranque
    // sale de lo que dura el vídeo, y una foto fija de diez segundos arrancaba
    // en q60 como si fueran 240 fotogramas distintos, cuando son dos. Si cupo
    // a la primera, con lo que de verdad quedó (los fotogramas que hay, a sus
    // fps) se mira qué escalón le tocaría; si es mejor y se espera que quepa,
    // una codificación más, que con pocos fotogramas es corta. Si no cabe, se
    // queda el de antes. Un vídeo sin repetidos no sube: dura lo mismo.
    if (repetidos && cupo > 0 && cupo === startIdx && buf) {
      const de = escalera[cupo];
      const fpsHechos = fpsOrigen > 0 ? Math.min(fpsOrigen, de.fps) : de.fps;
      const efectivos = contarFotogramas(buf) / fpsHechos;
      for (let j = startTierIndex(efectivos); j < cupo; j++) {
        const t = escalera[j];
        const metaJ = tope(j, efectivos);
        if (predictTierBytes(t, de, buf.length) > metaJ) continue;
        try {
          const mejor = await codificar(t.fps, t.quality, t.size, leer);
          if (mejor.length >= 100 && mejor.length <= metaJ) { buf = mejor; smallest = mejor; }
        } catch (e) {
          logger.unaVez('sticker animado: subir de escalón', e);
        }
        break;
      }
    }
    // SI NI EL SUELO CABE, PRIMERO SE BAJAN SUS FPS (25 nov). La calidad no
    // baja del suelo (dueño, 25 oct), y hasta hoy lo siguiente era acortar: un
    // vídeo de 10 s con mucho detalle salía de 5 o 6, y el dueño: «el bot no
    // hace stickers de más de 5 segundos». Ahora se quitan fotogramas antes
    // que segundos: los fps que caben, con el peso del suelo y margen, sin
    // bajar de 12. Medido con 10 s de un corto de animación: el suelo a 24 fps
    // pesa 1.537 KB, a 16 fps 1.025, y a 15 sale entero por debajo de 1 MB.
    // Lo que no está en el suelo no cambia: lo que ya cabía sigue a sus 24 fps.
    // Dos pasadas como mucho, la segunda corrigiendo con lo que pesó la primera.
    const ult = escalera[escalera.length - 1];
    let fpsSuelo = fpsOrigen > 0 ? Math.min(fpsOrigen, ult.fps) : ult.fps;
    let fpsBajados = false;
    for (let pasada = 0; pasada < 2 && noCabe() && fpsSuelo > FPS_MINIMO; pasada++) {
      const fps = Math.max(FPS_MINIMO, Math.floor(fpsSuelo * (limite / ultimo) * 0.95));
      // Medio fotograma por segundo no lo nota el filtro: los del origen se dejan.
      if (fps > fpsSuelo - 0.5) break;
      try {
        const menos = await codificar(fps, ult.quality, ult.size, leer);
        if (menos.length < 100) break;
        fpsSuelo = fps;
        fpsBajados = true;
        smallest = menos;
        ultimo = menos.length;
        if (menos.length <= limite) buf = menos;
      } catch (e) {
        logger.unaVez('sticker animado: bajar fps', e);
        break;
      }
    }
    // Y SI NI A 12 FPS CABE, SE ACORTA (25 oct), en vez de rendirse o bajar de
    // calidad. Se calcula cuánto cabe con el peso del más ligero, con margen, y
    // se codifica una vez más con el último escalón a los fps a los que llegó.
    // Un sticker de siete segundos bien visto es un sticker; uno de diez
    // emborronado, o un «no he podido», no.
    // Dos pasadas: la primera estima con el peso del suelo a duracion entera,
    // y si el contenido no se reparte igual a lo largo del clip, la segunda
    // corrige con lo que de verdad pesó la primera.
    let largo = Math.min(durationS > 0 ? durationS : leer, leer);
    let recortado = false;
    for (let pasada = 0; pasada < 2 && noCabe(); pasada++) {
      const cabe = Math.floor(largo * (limite / ultimo) * 0.9 * 10) / 10;
      if (cabe < 0.5) break;
      try {
        const corto = await codificar(fpsSuelo, ult.quality, ult.size, cabe);
        logger.info(`sticker animado: no cabía ni a ${Math.round(fpsSuelo)} fps; recortado a ${cabe} s (${Math.round(corto.length / 1024)} KB)`);
        if (corto.length < 100) break;
        smallest = corto;
        ultimo = corto.length;
        largo = cabe;
        recortado = true;
        if (corto.length <= limite) buf = corto;
      } catch (e) {
        logger.unaVez('sticker animado recortado', e);
        break;
      }
    }
    // If no tier fit the cap, ship the smallest we produced (most likely to be
    // accepted/saveable) rather than whatever the last tier happened to output.
    const out = (buf && buf.length >= 100 && buf.length <= limite) ? buf : smallest;
    if (!out || out.length < 100) throw new Error('Sticker animado vacío');
    // Hecho aquí, con todos sus fotogramas completos: lleva el arreglo del
    // fantasma (ver injectExifIntoWebP).
    const final = addStickerMeta(out, author, { propio: true });
    const con = hechoCon.get(out) || {};
    INFO.set(final, {
      entra: durationS > 0 ? Math.round(durationS * 10) / 10 : null,
      sale: Math.round(duracionMs(out) / 100) / 10,
      fotogramas: contarFotogramas(out),
      fps: con.fps ? Math.round(con.fps * 10) / 10 : null,
      q: con.quality ?? null,
      px: con.size ?? null,
      kb: Math.round(final.length / 1024),
      pasadas,
      cortadas,
      ms: Date.now() - t0,
      fpsBajados,
      recortado,
    });
    return final;
  } finally {
    // El temporal solo se borra si lo hemos creado aqui: cuando llega por
    // `rutaOrigen` es del que llama, y borrarlo le quitaria de debajo el fichero
    // que la miniatura esta usando en paralelo.
    if (!rutaOrigen) await cleanTemp(inputFile);
    await cleanTemp(outputFile);
  }
}

// ─── LA ANATOMÍA DE UN WEBP QUE LLEGA (27 nov) ──────────────────────────────
//
// El dueño, con la grabación de un sticker con sonido que en WhatsApp dura al
// menos 24,8 s y va fluido: «verifica cómo es posible hacerlos». Lo que de
// verdad lo dice es el fichero: lo que pesa, su lienzo, cuántos fotogramas y
// cuánto duran, si son enteros o parches (solo el trozo que cambia), cuántos
// se mezclan con el anterior llevando transparencia y lo que pesa cada uno.
// Solo lee las cabeceras: no decodifica nada. Lo usa el comando al bajar un
// sticker, antes de tocarlo.
function anatomiaWebp(buf) {
  if (!buf || buf.length < 16) return null;
  if (buf.slice(0, 4).toString('latin1') !== 'RIFF' || buf.slice(8, 12).toString('latin1') !== 'WEBP') return null;
  let ancho = 0, alto = 0, fotogramas = 0, ms = 0, parches = 0, mezclaConAlfa = 0, conAlfa = 0, sinPerdida = 0;
  let msMin = Infinity, msMax = 0, exif = false;
  const veces = new Map();
  let pos = 12;
  while (pos + 8 <= buf.length) {
    const tipo = buf.slice(pos, pos + 4).toString('latin1');
    const largo = buf.readUInt32LE(pos + 4);
    if (pos + 8 + largo > buf.length) break;
    if (tipo === 'VP8X' && largo >= 10) {
      ancho = leer24(buf, pos + 12) + 1;
      alto = leer24(buf, pos + 15) + 1;
    } else if (tipo === 'EXIF') {
      exif = true;
    } else if (tipo === 'ANMF' && largo >= 16) {
      fotogramas++;
      const x = leer24(buf, pos + 8) * 2;
      const y = leer24(buf, pos + 11) * 2;
      const w = leer24(buf, pos + 14) + 1;
      const h = leer24(buf, pos + 17) + 1;
      const d = leer24(buf, pos + 20);
      ms += d;
      msMin = Math.min(msMin, d);
      msMax = Math.max(msMax, d);
      veces.set(d, (veces.get(d) || 0) + 1);
      if (x !== 0 || y !== 0 || (ancho && (w !== ancho || h !== alto))) parches++;
      const sub = buf.slice(pos + 24, pos + 28).toString('latin1');
      const alfa = sub === 'ALPH' || sub === 'VP8L';
      if (sub === 'ALPH') conAlfa++;
      if (sub === 'VP8L') sinPerdida++;
      // Bit 1 a cero: se mezcla con lo de antes. Solo cuenta si lleva alfa:
      // es lo que deja ver el fotograma anterior por lo que no cambia.
      if (!(buf[pos + 23] & 2) && alfa) mezclaConAlfa++;
    }
    pos += 8 + largo + (largo % 2);
  }
  const masComun = [...veces.entries()].sort((a, b) => b[1] - a[1])[0];
  return {
    bytes: buf.length,
    ancho,
    alto,
    animado: fotogramas > 0,
    fotogramas,
    seg: Math.round(ms / 100) / 10,
    fps: ms > 0 ? Math.round((fotogramas / (ms / 1000)) * 10) / 10 : null,
    msFotograma: masComun ? masComun[0] : null,
    msMin: fotogramas ? msMin : null,
    msMax: fotogramas ? msMax : null,
    parches,
    mezclaConAlfa,
    conAlfa,
    sinPerdida,
    exif,
    kbPorFotograma: fotogramas ? Math.round((buf.length / fotogramas / 1024) * 10) / 10 : null,
  };
}

// Raw GIF (image/gif attachment) → animated sticker. detectExt sees 'gif',
// so videoToSticker writes a .gif temp file and ffmpeg reads it once through
// with the same square-fit tiers — no separate code path needed.
async function gifToSticker(gifBuffer, author, rutaOrigen = null) {
  return videoToSticker(gifBuffer, author, rutaOrigen);
}

module.exports = { FPS_TOPE, componerWebpAnimado, CANVAS_SIZE_FACTOR, _VF_ANIM: VF_ANIM, FFMPEG_TIMEOUT_MS, TOPE_ANIMADO_S, SIN_BAJAR_FPS_S, FOTOGRAMAS_TOPE, FPS_MINIMO, fpsParaDuracion, infoDe, _duracionMs: duracionMs, _leerFotogramas: leerFotogramas, _seVaAPasar: seVaAPasar, _saltoDeCata: saltoDeCata, _leerCata: leerCata, anatomiaWebp, detectExt, desmontarWebpAnimado, ANIM_TIERS, QUALITY_SIZE_FACTOR, REF_MAX_QUALITY, imageToSticker, videoToSticker, gifToSticker, generateAnimatedThumb, generateSourceThumb, isAnimatedWebP, extractFirstAnmfFrame, MAX_STICKER_BYTES, VF_STATIC, UMBRAL_REPETIDO, FORMATOS_SIN_CONVERSION, OBJETIVO_LIGERO, DESDE_LIGERO_S, _completarDuracion: completarDuracion, _contarFotogramas: contarFotogramas };
