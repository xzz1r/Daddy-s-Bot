'use strict';

// ─── VÍDEOS DE TIKTOK, INSTAGRAM Y PINTEREST, SIN MARCA DE AGUA ─────────────
//
// Tres comandos separados —`!tt`, `!ig`, `!pin`— porque son tres plataformas
// distintas y el dueño las quiere distintas. La tubería sí es una sola: pedir,
// bajar a un temporal, mandar desde disco y borrar.
//
// ─── LO QUE NO SE HACE, Y ES LO QUE LO MANTIENE BARATO ──────────────────────
//
// 1. NO SE TOCA EL VÍDEO. TikTok e Instagram ya entregan H.264 en MP4, que es lo
//    que WhatsApp reproduce. Reencodar el vídeo en el único core de la VPS es lo
//    que convertiría esto en el comando más caro del bot, y no añade nada.
//    Del audio sí se ocupa —viene bajo y en un formato que muchos reproductores
//    decodifican a medias— pero con `-c:v copy`: no se toca un fotograma, y son
//    unos cientos de milisegundos.
//
// 2. NO SE CARGA EN MEMORIA. `!play` lee el fichero entero a un Buffer porque un
//    MP3 son cuatro megas; un reel son veinticinco. Se manda como
//    `{ video: { url: fichero } }`: Baileys abre ahí un createReadStream
//    (Utils/messages-media.js) y la RAM del bot no se entera del tamaño.
//
// 3. NO SE PIDE MINIATURA. Va `jpegThumbnail: null` a propósito. Lo que dispara
//    el ffmpeg interno de Baileys al enviar es `undefined`, no `null`, y ese
//    ffmpeg de más es lo que hacía que subir 13 KB tardara 1699 ms.
//
// ─── Y NO SE GUARDA NADA ────────────────────────────────────────────────────
//
// El fichero se borra en cuanto se manda, en el `finally`, salga bien o mal. Lo
// que se quede atrás por un corte lo barre el barrido horario de temp que ya
// existe (utils/helpers.js). O sea que el bot no acumula vídeos de nadie.
//
// ─── DE DÓNDE SALEN ─────────────────────────────────────────────────────────
//
// Dos vías, en este orden:
//
//   1. La API de esa plataforma en el .env (TIKTOK_API, INSTAGRAM_API,
//      PINTEREST_API, o REDES_API para las tres), si está puesta. Va primero
//      porque descarga en la IP del servicio y no en la nuestra, igual que hace
//      `!play` con RapidAPI: es lo que evita que TikTok e Instagram le cierren
//      la puerta a la IP de un datacenter, que es lo que acaba pasando siempre.
//   2. yt-dlp, si está instalado. Respaldo, y la vía principal de Pinterest.
//
// Las direcciones van en el .env y NO en el repositorio, por lo mismo que
// ACCION_NSFW_API: esto es público y la elección de a qué servicio se conecta el
// bot es del dueño.
//
// Y SI LA API FALLA, NO SE CANTA VICTORIA NI SE MUERE: se apunta en el log y se
// prueba yt-dlp. Un servicio de terceros que se cae un martes no puede dejar el
// comando muerto hasta que alguien mire el .env.
//
// ─── LO DE LA MARCA DE AGUA ─────────────────────────────────────────────────
//
// En TikTok el vídeo limpio y el marcado son dos FORMATOS del mismo enlace: el
// marcado es `download_addr`, el limpio es `play_addr` y sus derivados. yt-dlp
// suele elegir bien por calidad, pero "suele" no es una garantía, así que el
// selector descarta explícitamente cualquier formato cuyo id hable de marca de
// agua, y solo si no queda ninguno cae al mejor a secas.

const { spawnSuave } = require('./hijos');
const miniatura = require('./miniatura');
const fs = require('fs-extra');
const fsp = require('fs').promises;
const path = require('path');
const axios = require('axios');
// Arma el freno de salidas (ver src/utils/redSegura.js): sin esto, una URL
// que devuelva una API de fuera puede apuntar al metadata del VPS.
const { urlSegura, DestinoProhibido } = require('./redSegura');
const { acquireDownloadSlot, releaseDownloadSlot, ytdlp, downloadUrlToFile, hayYtDlp, MAX_BYTES, TEMP_DIR } = require('./downloader');
const { ffmpegSemaphore } = require('./helpers');
const { ffmpegPath } = require('./ffmpeg');
const { spawn } = require('child_process');
const logger = require('./logger');

// UNA API POR PLATAFORMA, y con una comun de respaldo. Es lo que pidio el dueño
// y ademas es lo correcto: el servicio que va bien con TikTok no suele ser el
// mismo que saca reels de Instagram, y atarlas a un solo host obliga a elegir
// cual de las dos funciona peor. Con esto, cada una apunta a lo suyo y Pinterest
// puede quedarse sin ninguna, que es la que menos la necesita.
const API_DE = {
  tiktok: (process.env.TIKTOK_API || process.env.REDES_API || '').trim(),
  instagram: (process.env.INSTAGRAM_API || process.env.REDES_API || '').trim(),
  pinterest: (process.env.PINTEREST_API || process.env.REDES_API || '').trim(),
  // X NO HEREDA `REDES_API`, y es lo unico de esta tabla que no lo hace.
  //
  // REDES_API existe para «lo mismo vale para las tres», y las tres son
  // descargadores de TikTok e Instagram. Mandarle un tuit a uno de esos no es
  // un respaldo: es una peticion que no entiende, que tarda sus veinte segundos
  // de timeout y que se cuela POR DELANTE de la ficha publica de X, que es la
  // que si sabe leer un tuit. Si en el .env hubiera una REDES_API, *!x* se
  // estaria yendo a pedirle tuits a un servicio de TikTok antes de mirar donde
  // tiene que mirar. (Aqui ponia que el dueño tenia INSTAGRAM_API puesta: el
  // 21 oct `npm run enlace` en la VPS dijo que no, y por eso *!ig* no sacaba
  // nada hasta los espejos.)
  //
  // Para X hay que ponerla a proposito: X_API o TWITTER_API, las dos formas
  // porque el sitio cambio de nombre y un .env viejo lleva la otra escrita.
  x: (process.env.X_API || process.env.TWITTER_API || '').trim(),
};
const TIEMPO_MAXIMO = 120000;
// Lo que WhatsApp acepta como video en un mensaje. Por encima, el envio falla o
// le llega roto a quien lo recibe: no es un limite nuestro que podamos subir.
const TOPE_WHATSAPP = 16 * 1024 * 1024;
// LO QUE SE PUEDE BAJAR NO ES LO QUE SE PUEDE MANDAR, y confundirlo era lo que
// hacia que los videos salieran peor de lo que la red los sirve.
//
// WhatsApp no pasa de 16 MB en linea —comprobado, y por encima solo cabe como
// documento—, pero de ahi no se sigue que haya que DESCARTAR la copia buena.
// Se sigue que hay que hacerla caber. Antes, un 1080 de 20 MB se saltaba y se
// mandaba el 480 del mismo video; ahora se baja el bueno y se ajusta.
//
// 40 MB es el techo de la bajada: cubre de sobra un vertical de minuto y medio
// a 1080, y corta los casos absurdos antes de gastar red.
const TOPE_BAJADA = 40 * 1024 * 1024;
// Por encima de esto no se recodifica: en un nucleo, medido, un 1080p de 30 s
// tarda 24 s. Tres minutos serian mas de dos minutos de CPU con el grupo
// esperando y el ffmpeg de los stickers parado detras. Ahi es mejor mandar lo
// que quepa tal cual.
const MAX_SEGUNDOS_RECODIFICAR = 180;

// El id de cada plataforma es el mismo que usa el comando, para que un error no
// tenga que traducirse por el camino.
const PLATAFORMAS = {
  tiktok: {
    nombre: 'TikTok',
    // vm./vt. son los acortadores que reparte la propia app al compartir.
    rx: /https?:\/\/(?:[\w-]+\.)?(?:tiktok\.com|vm\.tiktok\.com|vt\.tiktok\.com)\/\S+/i,
    // Fuera el formato con marca de agua, y al final un `/b` que lo acepta
    // igualmente si no hubiera ninguno limpio: mejor con marca que nada.
    formato: 'b[format_id!*=watermark][format_id!*=download_addr]/bv*+ba/b',
  },
  instagram: {
    nombre: 'Instagram',
    rx: /https?:\/\/(?:www\.)?(?:instagram\.com|instagr\.am)\/\S+/i,
    formato: 'b',
  },
  pinterest: {
    nombre: 'Pinterest',
    // pin.it es el acortador de la app.
    rx: /https?:\/\/(?:[\w-]+\.)?(?:pinterest\.[a-z.]+|pin\.it)\/\S+/i,
    formato: 'b',
  },
  x: {
    nombre: 'X',
    // LOS DOS NOMBRES Y EL ACORTADOR. La red se llama X y el dominio viejo
    // sigue vivo y redirige, asi que quien comparte desde una app antigua pega
    // un twitter.com y quien comparte desde la de ahora pega un x.com. Y t.co
    // es el acortador que la propia red mete en los retuits.
    //
    // Se aceptan tambien los espejos que la gente usa para que el enlace se vea
    // en otras apps (fxtwitter, vxtwitter, fixupx): llegan pegados tal cual y
    // apuntan al mismo tuit.
    rx: /https?:\/\/(?:[\w-]+\.)?(?:twitter\.com|x\.com|t\.co|fxtwitter\.com|vxtwitter\.com|fixupx\.com)\/\S+/i,
    formato: 'b',
    // Un tuit puede ser SOLO fotos, y eso no es un fallo: es la mitad de lo que
    // se comparte. Lo mismo que Pinterest, y por eso las dos lo llevan marcado.
    puedeSerFoto: true,
    // EN X, UN MP4 SIN AUDIO ES UN GIF. Es como los sirve la propia red y por
    // eso alli se ven en bucle. En TikTok o Instagram NO: un video sin musica
    // sigue siendo un video, y mandarlo en bucle y sin boton de play seria
    // cambiarle el comando a alguien que no ha pedido nada.
    //
    // Va como bandera de plataforma porque la heuristica solo es cierta aqui.
    gifsSinAudio: true,
  },
};

// El enlace puede venir suelto o dentro de una frase: se saca el primero que
// case con la plataforma pedida. Pedir `!tt` con un enlace de Instagram tiene
// que fallar diciendo eso, no bajar el de Instagram.
function enlaceDe(texto, plataforma) {
  const p = PLATAFORMAS[plataforma];
  if (!p) return null;
  const m = p.rx.exec(String(texto || ''));
  if (!m) return null;
  const enlace = m[0].replace(/[)\]}.,;]+$/, '');
  return plataforma === 'instagram' ? sinRastro(enlace) : enlace;
}

// EL ENLACE DE INSTAGRAM, SIN LO QUE LE PEGA LA APP AL COMPARTIR.
//
// La app añade parametros de rastreo que no dicen nada de la publicacion:
// `igsh=` desde hace tiempo y `stkn=` desde hace poco. Paso en el grupo: un
// `instagram.com/p/…/?stkn=…` acabo en «no he podido traerlo de Instagram».
// A yt-dlp le da igual, pero una API de fuera que espera la direccion limpia
// puede no reconocer la publicacion con la cola pegada. Lo que identifica el
// post es la ruta; la consulta y el ancla sobran, asi que se quitan.
function sinRastro(enlace) {
  try {
    const u = new URL(enlace);
    u.search = '';
    u.hash = '';
    return u.toString();
  } catch {
    return String(enlace).replace(/[?#].*$/, '');
  }
}

// LA SESION DE INSTAGRAM, SI EL DUEÑO LA PONE.
//
// Desde la IP de un servidor Instagram ya no suelta nada sin sesion: ni reels
// ni fotos ni la pagina embebida. Comprobado desde un datacenter: «redirected to
// the login page, you have exceeded the rate-limit for accessing posts
// anonymously». Lo publico sale por los espejos (abajo); lo que Instagram
// restringe por audiencia (+18) no lo da NADIE sin una cuenta que lo pueda
// ver (4 dic: ooinstagram, «Instagram restricts this content for the
// requesting audience»; yt-dlp, «empty media response»).
//
// Dos formas, y vale cualquiera: INSTAGRAM_SESSIONID en el .env (la galleta
// `sessionid` de instagram.com, copiada del navegador con la cuenta abierta) o
// data/instagram_cookies.txt (formato Netscape, el que exporta cualquier
// extension de galletas). Mejor de una cuenta secundaria mayor de edad: es una
// sesion, y no tiene por que ser la tuya. Ni el .env ni data/ van al
// repositorio. Solo se usa cuando los espejos no lo dan.
const COOKIES_IG = path.join(__dirname, '../../data/instagram_cookies.txt');
const SESION_IG_ESTADO = path.join(__dirname, '../../data/igSesion.json');
// LO QUE HAY ESCRITO, TAL CUAL. 9 dic, en la VPS: la sesión estaba en el
// .env y el bot no la leía («sesión leída: NO»), y con ella sin leer ningún
// /share/ salía. dotenv se queda con la ÚLTIMA línea que nombra la variable,
// así que una `INSTAGRAM_SESSIONID=` vacía detrás de la buena la borraba (y el
// conteo de `grep '=.'` no la ve). Si del entorno llega vacía, se lee el .env
// y vale la última línea con algo dentro.
const ENV_BOT = path.join(__dirname, '../../.env');
function lineasSesionIg() {
  try {
    return require('fs').readFileSync(ENV_BOT, 'utf8').split(/\r?\n/)
      .map((l) => /^\s*(?:export\s+)?INSTAGRAM_SESSIONID\s*=(.*)$/.exec(l))
      .filter(Boolean).map((m) => m[1].trim());
  } catch { return []; }
}
function valorCrudoSesionIg() {
  const delEntorno = String(process.env.INSTAGRAM_SESSIONID || '');
  if (delEntorno.trim()) return delEntorno;
  const conAlgo = lineasSesionIg().filter(Boolean);
  return conAlgo.length ? conAlgo[conAlgo.length - 1] : '';
}

// EL VALOR, VENGA COMO VENGA. Lo copia una persona de un navegador o de una
// extensión, a veces desde el móvil: comillas, espacios, caracteres
// invisibles, el «sessionid=» delante, la cabecera de galletas entera, el JSON
// que exporta Cookie-Editor o los dos puntos sin codificar (en el navegador
// van como %3A). Lo que queda tiene que parecer una galleta.
const INVISIBLES = /[\u00A0\u200B-\u200D\u2060\uFEFF]/g;
function sesionIgDelEnv() {
  let v = String(valorCrudoSesionIg()).replace(INVISIBLES, '').trim();
  const json = /"name"\s*:\s*"sessionid"[^}]*?"value"\s*:\s*"([^"]+)"/i.exec(v)
    || /"value"\s*:\s*"([^"]+)"[^}]*?"name"\s*:\s*"sessionid"/i.exec(v);
  if (json) v = json[1];
  v = v.replace(/^['"`]+|['"`]+$/g, '').trim();
  const enCabecera = /(?:^|[;\s])sessionid\s*[=:]\s*([^;\s]+)/i.exec(v);
  if (enCabecera) v = enCabecera[1];
  v = v.replace(/;.*$/s, '').replace(/\s+/g, '').replace(/^['"`]+|['"`]+$/g, '');
  if (v.includes(':') && !/%3A/i.test(v)) v = v.replace(/:/g, '%3A');
  return /^[^\s;,"'`\\]{10,}$/.test(v) ? v : '';
}

// Para `npm run estado`: cómo es lo que hay escrito, sin enseñarlo.
function formaSesionIg() {
  const lineas = lineasSesionIg();
  const crudo = valorCrudoSesionIg();
  if (!crudo && !lineas.length) return null;
  const raros = [...new Set(String(crudo).replace(/[\w%.:\-]/g, ''))]
    .map((c) => (/\s/.test(c) ? 'espacios' : c === '"' || c === "'" || c === '`' ? 'comillas'
      : INVISIBLES.test(c) ? 'invisibles' : `«${c}»`));
  INVISIBLES.lastIndex = 0;
  return {
    lineas: lineas.length, conValor: lineas.filter(Boolean).length, largo: String(crudo).length,
    raros: [...new Set(raros)], entendida: !!sesionIgDelEnv(),
  };
}
const hayFicheroIg = () => { try { require('fs').accessSync(COOKIES_IG); return true; } catch { return false; } };
const haySesionIg = () => !!sesionIgDelEnv() || hayFicheroIg();

// UNA COPIA POR LLAMADA. yt-dlp devuelve el tarro de galletas al fichero que
// se le pasa al acabar, y si Instagram le manda a entrar, antes BORRA la sesión
// del tarro: con el fichero bueno, un mal momento dejaba al bot sin sesión para
// siempre. Y puede haber dos bajadas a la vez.
function copiaDeSesionIg() {
  const destino = path.join(TEMP_DIR, `igs_${Date.now()}_${Math.random().toString(36).slice(2)}.txt`);
  try {
    if (hayFicheroIg()) {
      require('fs').copyFileSync(COOKIES_IG, destino);
    } else {
      const valor = sesionIgDelEnv();
      if (!valor) return null;
      const caduca = Math.floor(Date.now() / 1000) + 365 * 86400;
      require('fs').writeFileSync(destino,
        `# Netscape HTTP Cookie File\n.instagram.com\tTRUE\t/\tTRUE\t${caduca}\tsessionid\t${valor}\n`, { mode: 0o600 });
    }
    try { require('fs').chmodSync(destino, 0o600); } catch { /* sin permisos que cambiar */ }
    return destino;
  } catch (e) {
    logger.warn(`redes: no pude preparar la sesión de Instagram (${String(e.code || e.message).slice(0, 40)})`);
    return null;
  }
}

// CÓMO ACABÓ LA ÚLTIMA VEZ QUE SE USÓ, para `npm run estado`. Una sesión
// muerta no siempre se anuncia: si Instagram manda a entrar, yt-dlp avisa
// («cookies are no longer valid») y sigue sin ella; si contesta con la página
// de entrar en vez de la ficha, falla con «Failed to parse JSON» (medido con
// una sesión inventada). Sin esto, lo +18 volvía a fallar sin saber por qué.
function apuntarSesionIg(stderr, codigo) {
  const dicho = String(stderr || '');
  let estado = null;
  if (/cookies are no longer valid/i.test(dicho)) estado = 'caducada';
  else if (codigo !== 0 && /Failed to parse JSON|login required|checkpoint|challenge_required/i.test(dicho)) estado = 'no entra';
  else if (codigo === 0) estado = 'vale';
  if (!estado) return;
  try { require('fs').writeFileSync(SESION_IG_ESTADO, JSON.stringify({ estado, ts: Date.now() })); } catch { /* un cuaderno no tumba nada */ }
}
function estadoSesionIg() {
  try { return JSON.parse(require('fs').readFileSync(SESION_IG_ESTADO, 'utf8')); } catch { return null; }
}

// yt-dlp, con la sesión si es Instagram y la hay. Con sesión se dejan sus
// avisos: el de la sesión muerta es uno de ellos.
async function ytdlpCon(args, url, ms) {
  if (plataformaDe(url) !== 'instagram' || !haySesionIg()) return ytdlp(args, ms);
  const copia = copiaDeSesionIg();
  if (!copia) return ytdlp(args, ms);
  try {
    return await ytdlp(['--cookies', copia, ...args.filter((a) => a !== '--no-warnings')], ms, { alAcabar: apuntarSesionIg });
  } finally {
    await fs.remove(copia).catch(() => {});
  }
}

// ─── INSTAGRAM SIN API NI SESIÓN: LOS ESPEJOS ───────────────────────────────
//
// 21 oct, el dueño: «el bot está teniendo problemas pasando cualquier video de
// !ig». Desde la IP de un servidor Instagram ya no suelta nada sin sesión: a
// yt-dlp le contesta 429 y la página incrustada sale sin el vídeo dentro. Si la
// API se cae, no quedaba nada.
//
// Lo que sí funciona desde un datacenter son los espejos que usan Discord y
// Telegram para previsualizar publicaciones. Piden la publicación por su
// cuenta y dan el fichero del CDN de Instagram, que a un servidor sí se lo
// entrega. Es la misma idea que la ficha pública de *!x*.
//
// 22 oct, el dueño otra vez: «siguen habiendo demasiados errores con Ig, tanto
// en videos normales como fotos». Medido con 119 publicaciones de verdad:
//
//   · LAS FOTOS NO SALÍAN NUNCA. Solo se pedía el vídeo, y lo que llegaba de
//     una publicación de fotos se tiraba por «no era un vídeo».
//   · kkinstagram y eeinstagram son el mismo programa (InstaFix), y a muchos
//     vídeos les dan LA PORTADA en vez del vídeo: 13 de 57 reels y casi todos
//     los vídeos con enlace /p/. Ese era el «vídeo normal» que fallaba.
//   · kkinstagram, sin la cabecera de un bot, salta a una página de anuncios.
//
// ooinstagram es otro programa: da la publicación ENTERA, elemento a elemento
// (?index=0, 1, 2…), cada uno con su tipo, y pasado el último contesta 400.
// Sacó bien todas las que seguían publicadas, carruseles mezclados incluidos.
// Va primero. Detrás, los que solo saben del vídeo (hh, nn) y los InstaFix,
// que aún sirven para las fotos si los demás caen.
//
// Van detrás de la API y delante de yt-dlp, que sin sesión está bloqueado. Lo
// que digan los que fallan sale en `npm run estado`.
const UA_ESPEJO = 'TelegramBot (like TwitterBot)';
const ESPEJOS_IG = [
  // `elemento(código, n)`: el elemento n (desde 1) de la publicación. `fiel`:
  // si dice que es una foto, es una foto. Los InstaFix pueden dar la portada
  // de un vídeo como si lo fuera.
  { host: 'ooinstagram.com', elemento: (c, n) => `https://ooinstagram.com/media/p/${c}/?index=${n - 1}`, fiel: true },
  // `video(código)`: solo saben del vídeo. A una publicación de fotos le dicen
  // que no (404 o una página), y eso ya es una respuesta.
  { host: 'hhinstagram.com', video: (c) => `https://hhinstagram.com/proxy/video/${c}` },
  { host: 'nninstagram.com', video: (c) => `https://nninstagram.com/video/${c}` },
  { host: 'eeinstagram.com', elemento: (c, n) => `https://eeinstagram.com/images/${c}/${n}` },
  { host: 'toinstagram.com', elemento: (c, n) => `https://toinstagram.com/images/${c}/${n}` },
  { host: 'kkinstagram.com', video: (c) => `https://kkinstagram.com/videos/${c}/1` },
];
// Un carrusel puede tener veinte. Diez ya es un álbum largo, y cada una es una
// bajada más con el hueco de descarga cogido.
const TOPE_CARRUSEL_IG = 10;
// Un espejo vivo contesta en menos de un segundo (medido: 0,4 a 1,1 s). Quince
// es de sobra, y con seis espejos uno colgado no se come el minuto entero.
const ESPERA_ESPEJO_MS = 15000;

// EL QUE ACABA DE CAERSE PASA AL FINAL DE LA FILA diez minutos. No se quita:
// si caen todos se prueban igual. Solo se deja de esperarle el primero.
const espejoCaidoHasta = new Map();
const PAUSA_ESPEJO_MS = 10 * 60 * 1000;
function espejosEnOrden() {
  const ahora = Date.now();
  const vivo = (e) => !(espejoCaidoHasta.get(e.host) > ahora);
  return [...ESPEJOS_IG.filter(vivo), ...ESPEJOS_IG.filter((e) => !vivo(e))];
}

// El código de la publicación, que es lo único que piden los espejos. Un
// enlace de compartir (/share/…) no lo lleva: lo de detrás es otra cosa.
function codigoIg(url) {
  const texto = String(url || '');
  if (/\/share\//i.test(texto)) return null;
  const m = /\/(?:p|reels?|tv)\/([\w-]+)/i.exec(texto);
  return m ? m[1] : null;
}

// LOS ENLACES DE COMPARTIR (instagram.com/share/…) SALTAN A LA PUBLICACIÓN,
// pero solo se lo dicen a quien hace vistas previas. 3 dic, el dueño, con
// «no he podido traerlo de Instagram» una y otra vez: «no debería fallar ni
// una sola vez». Se preguntaba como un móvil, y a un móvil Instagram le da una
// página sin la publicación dentro: ningún enlace de compartir llegaba a los
// espejos, y yt-dlp se quedaba con el 429. Medido: como la vista previa de
// Facebook, de WhatsApp o de Telegram contesta 302 a /reel/<código>/; como
// Discord, a la página de entrar (con el propio /share/ en `next=`).
//
// SOLO VALE EL SALTO, SIN SEGUIRLO. Un salto a la página de entrar es «a este
// no se lo digo» y se prueba con el siguiente. Y el código nunca sale de un
// espejo: kkinstagram cambia /share/reel/X por /reel/X sin preguntar, y X no
// es el código. Devuelve { enlace } (reel o p, como diga el salto: un reel del
// que solo sale la portada no se manda) o { motivo }.
const UA_VISTA_PREVIA = [
  'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
  'WhatsApp/2.24.1 A',
  UA_ESPEJO,
];
function publicacionDeDireccion(direccion, base) {
  let u;
  try { u = new URL(String(direccion || ''), base); } catch { return null; }
  if (!/(?:^|\.)instagram\.com$/i.test(u.hostname)) return null;
  const m = /^\/(?:[\w.]+\/)?(reels?|p|tv)\/([\w-]+)/i.exec(u.pathname);
  if (!m || /^\/(?:share|accounts)\//i.test(u.pathname)) return null;
  const tipo = /^reel/i.test(m[1]) ? 'reel' : m[1].toLowerCase();
  return `https://www.instagram.com/${tipo}/${m[2]}/`;
}
// UN SALTO QUE SIGUE EN /share/ SE SIGUE (4 dic: «sigue habiendo errores en
// ese comando»). A `instagram.com/share/BAB24nzA1E`, sin la barra del final,
// la vista previa de Facebook y la de Telegram reciben primero un 302 a la
// misma dirección con la barra, y solo de ahí a la publicación. Se tomaba por
// un «no» y se pasaba a la siguiente.
const SALTOS_COMPARTIR = 3;
function otroCompartir(direccion, base) {
  try {
    const u = new URL(String(direccion || ''), base);
    return /(?:^|\.)instagram\.com$/i.test(u.hostname) && /^\/share\//i.test(u.pathname) && u.href !== base ? u.href : null;
  } catch { return null; }
}
// UN INTENTO: con una forma de preguntar (y la sesión, si va), siguiendo los
// saltos que se quedan en /share/. { enlace } o { motivo, entrar }.
async function seguirCompartido(url, ua, galletas = null) {
  let dir = url;
  try {
    for (let salto = 0; salto <= SALTOS_COMPARTIR; salto++) {
      const r = await axios.get(dir, {
        timeout: 10000, maxRedirects: 0, responseType: 'text',
        headers: { 'User-Agent': ua, ...(galletas ? { Cookie: galletas } : {}) },
        validateStatus: () => true,
      });
      const donde = String(r?.headers?.location || '');
      const pub = publicacionDeDireccion(donde, dir);
      if (pub) return { enlace: pub };
      const siguiente = salto < SALTOS_COMPARTIR && otroCompartir(donde, dir);
      if (siguiente) { dir = siguiente; continue; }
      // Si contesta con la página en vez del salto, la publicación va en su
      // og:url o en su canónica, no en cualquier enlace de la página.
      const m = /(?:og:url|canonical)"[^>]*?content="([^"]+)"|rel="canonical"[^>]*?href="([^"]+)"/i.exec(String(r?.data || ''));
      const dePagina = m && publicacionDeDireccion(m[1] || m[2], dir);
      if (dePagina) return { enlace: dePagina };
      const entrar = /\/accounts\/login/i.test(donde);
      return { motivo: entrar ? 'pide sesión' : `contesta ${r?.status}`, entrar };
    }
    return { motivo: 'demasiados saltos' };
  } catch (e) {
    return { motivo: String(e.message || e).slice(0, 40) };
  }
}

// LA VPS, BLOQUEADA PARA LOS ANÓNIMOS (9 dic: «no funciona con ningún vídeo»).
// Desde la VPS del dueño, a TODA forma de preguntar sin sesión (las tres
// vistas previas, curl, Twitterbot) Instagram contesta lo mismo: a la página
// de entrar con `is_from_rle`, el límite de visitas anónimas pasado. Desde
// otra máquina, el mismo enlace salta a la publicación. Como los enlaces que
// se pegan en el grupo son casi todos de compartir, no salía ningún vídeo.
// Con sesión, Instagram no mira ese límite: se pregunta con la galleta de la
// cuenta del dueño (INSTAGRAM_SESSIONID o data/instagram_cookies.txt), y solo
// cuando los anónimos no pueden. Que la IP está bloqueada se recuerda media
// hora, para no pedir en balde y alargar el bloqueo.
// En una línea: `npm run frases` lee como frases las listas de una por línea.
const UA_NAVEGADOR = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36';
const UA_CON_SESION = ['curl/8.5.0', UA_VISTA_PREVIA[0], UA_NAVEGADOR];
// EL BOT NO ALARGA SU PROPIO BLOQUEO (9 dic, el dueño: «el problema es
// interno, de la VPS»). Cada !ig con /share/ que fallaba le hacía a Instagram
// unas siete peticiones sin sesión desde la VPS (tres para seguir el enlace,
// hasta tres yt-dlp y uno más buscando fotos), y en el grupo se reintenta: el
// límite de visitas anónimas (`is_from_rle`) no se iba nunca. Ahora, en cuanto
// Instagram manda a entrar, el bot deja de preguntarle sin sesión dos horas, y
// solo prueba UNA vez cada media hora si ya se ha levantado. Se guarda en
// data/, que un reinicio no vuelva a empezar a insistir. Los espejos no tocan
// instagram.com desde la VPS: los /reel/ siguen saliendo igual.
const BLOQUEO_ANONIMO_MS = 2 * 60 * 60 * 1000;
const SONDA_IG_MS = 30 * 60 * 1000;
const BLOQUEO_IG = path.join(__dirname, '../../data/igBloqueo.json');
let anonimoBloqueadoHasta = 0;
let ultimaSondaIg = 0;
let bloqueoLeido = false;
function leerBloqueoIg() {
  if (bloqueoLeido) return;
  bloqueoLeido = true;
  try {
    const b = JSON.parse(require('fs').readFileSync(BLOQUEO_IG, 'utf8'));
    anonimoBloqueadoHasta = Number(b.hasta) || 0;
    ultimaSondaIg = Number(b.sonda) || 0;
  } catch { /* sin bloqueo apuntado */ }
}
function guardarBloqueoIg(extra = {}) {
  try {
    require('fs').writeFileSync(BLOQUEO_IG, JSON.stringify({ hasta: anonimoBloqueadoHasta, sonda: ultimaSondaIg, ...extra }));
  } catch { /* un cuaderno no tumba nada */ }
}
function igBloqueado() { leerBloqueoIg(); return Date.now() < anonimoBloqueadoHasta; }
function marcarBloqueoIg(porque) {
  leerBloqueoIg();
  const nuevo = !igBloqueado();
  anonimoBloqueadoHasta = Date.now() + BLOQUEO_ANONIMO_MS;
  if (!ultimaSondaIg || nuevo) ultimaSondaIg = Date.now();
  guardarBloqueoIg({ desde: nuevo ? Date.now() : undefined, porque });
  if (nuevo) logger.warn(`redes: Instagram bloquea al servidor sin sesión (${porque}); no se le pregunta en dos horas`);
}
function levantarBloqueoIg() {
  leerBloqueoIg();
  if (!anonimoBloqueadoHasta) return;
  anonimoBloqueadoHasta = 0;
  guardarBloqueoIg({ levantado: Date.now() });
  logger.info('redes: Instagram vuelve a contestar al servidor sin sesión');
}
function estadoBloqueoIg() {
  try { return JSON.parse(require('fs').readFileSync(BLOQUEO_IG, 'utf8')); } catch { return null; }
}

// Las galletas de Instagram en una cabecera: la del .env, o las de
// instagram.com del fichero Netscape. Nunca van al log.
function galletasIg() {
  const v = sesionIgDelEnv();
  if (v) return `sessionid=${v}`;
  if (!hayFicheroIg()) return null;
  try {
    const pares = require('fs').readFileSync(COOKIES_IG, 'utf8').split('\n')
      .filter((l) => l.trim() && (!l.startsWith('#') || l.startsWith('#HttpOnly_')))
      .map((l) => l.replace(/^#HttpOnly_/, '').split('\t'))
      .filter((c) => c.length >= 7 && /(?:^|\.)instagram\.com$/i.test(c[0].replace(/^\./, '')))
      .map((c) => `${c[5]}=${c[6].trim()}`);
    return pares.length ? pares.join('; ') : null;
  } catch { return null; }
}

async function enlaceDeCompartido(url) {
  const motivos = [];
  const galletas = galletasIg();
  // Bloqueado: sin sesión no se pregunta, salvo la sonda de cada media hora,
  // con una sola forma de preguntar.
  const bloqueado = igBloqueado();
  const tocaSonda = bloqueado && Date.now() - ultimaSondaIg >= SONDA_IG_MS;
  const formas = !bloqueado ? UA_VISTA_PREVIA : tocaSonda ? UA_VISTA_PREVIA.slice(0, 1) : [];
  if (tocaSonda) { ultimaSondaIg = Date.now(); guardarBloqueoIg(); }
  if (!formas.length) motivos.push('Instagram bloquea al servidor sin sesión');
  let todosAEntrar = formas.length > 0;
  for (const ua of formas) {
    const r = await seguirCompartido(url, ua);
    if (r.enlace) { levantarBloqueoIg(); return { enlace: r.enlace }; }
    if (!r.entrar) todosAEntrar = false;
    motivos.push(r.motivo);
  }
  if (todosAEntrar) marcarBloqueoIg('un enlace de compartir manda a entrar');
  const sigueBloqueado = igBloqueado();
  if (!galletas) {
    motivos.push('y no hay sesión de Instagram');
    return { motivo: [...new Set(motivos)].join(', '), sinSesion: true, bloqueado: sigueBloqueado };
  }
  for (const ua of UA_CON_SESION) {
    const r = await seguirCompartido(url, ua, galletas);
    if (r.enlace) return { enlace: r.enlace, conSesion: true };
    motivos.push(`con sesión: ${r.motivo}`);
  }
  return { motivo: [...new Set(motivos)].join(', ') };
}
const codigoDeCompartido = async (url) => codigoIg((await enlaceDeCompartido(url)).enlace);

// Lo que se dice en el grupo de lo que ningún espejo ve. «ya no está» es lo
// que el comando reconoce para decirlo tal cual.
// ─── EL /share/ SIN PREGUNTAR A INSTAGRAM (dueño, 9 dic) ─────────────────
//
// «Mira soluciones a ese error. Si sirve utilizar otra página, aplícalo.» Con
// la VPS bloqueada, Instagram no le dice a nadie sin sesión a dónde lleva un
// /share/ (`is_from_rle`). El móvil de quien pega el enlace sí lo abre para
// hacer la vista previa, y WhatsApp manda en `canonicalUrl` el og:url de lo
// que abrió: si es una publicación, ya está, sin una sola petición desde la
// VPS. Tiene que ser la vista previa de ESTE enlace (su texto lleva el id).
//
// NO VALE KKINSTAGRAM (medido el 9 dic): contesta a `/share/<id>` con un 302 a
// una foto, pero es SIEMPRE la misma (la publicación 52 de Instagram, unos
// tomates), también con un /share/ privado. Ningún otro espejo entiende /share/.
const ID_COMPARTIR = /\/share\/(?:(?:reels?|p|tv)\/)?([\w-]+)/i;
function publicacionDePrevia(url, previas) {
  const m = ID_COMPARTIR.exec(String(url));
  if (!m || !Array.isArray(previas)) return null;
  for (const p of previas) {
    if (!p || !String(p.texto || '').includes(m[1])) continue;
    const pub = publicacionDeDireccion(p.canonica, 'https://www.instagram.com/');
    if (pub) return pub;
  }
  return null;
}
// Lo que trajo la vista previa, para `npm run estado`: con eso se sabe si el
// móvil de quien lo pegó la hizo y qué puso, sin enseñar a nadie.
function resumenPrevia(url, previas) {
  const m = ID_COMPARTIR.exec(String(url));
  const suyas = (Array.isArray(previas) ? previas : []).filter((p) => p && m && String(p.texto || '').includes(m[1]));
  if (!suyas.length) return 'el mensaje no traía vista previa';
  let donde = '';
  try { const u = new URL(String(suyas[0].canonica)); donde = `${u.hostname}${u.pathname.replace(/^(\/[^/]+\/[^/]{0,4}).*/, '$1…')}`; } catch { donde = 'sin dirección'; }
  return `la vista previa apuntaba a ${donde}`;
}

// ─── Y SI NO, LO SIGUE UNA PÁGINA QUE DICE A DÓNDE SALTA UN ENLACE ───────
//
// Lo pidió el dueño (9 dic): «páginas que funcionan explícitamente para eso».
// El /share/ es público: lo sigue la página desde su IP y contesta la
// dirección a la que salta, y lo que se baja sigue siendo cosa de los espejos.
// Medido ese día: redirect-checker.net (JSON) y wheregoes.com (su tabla de
// saltos) dan la publicación del /share/ que la VPS no podía seguir, también
// el `/share/reel/` y sin la barra del final; a un id inventado contestan que
// no salta, sin inventarse nada (kkinstagram daba una foto cualquiera).
// Solo vale una dirección que sea una publicación de instagram.com.
const SALTOS_FUERA = [
  {
    host: 'api.redirect-checker.net',
    async saltos(url) {
      const r = await axios.get(`https://api.redirect-checker.net/?url=${encodeURIComponent(url)}&timeout=5&maxhops=5&meta-refresh=1&format=json`, {
        timeout: 15000, headers: { 'User-Agent': UA_ESCRITORIO_IG }, validateStatus: () => true,
      });
      if (r.status !== 200 || r.data?.result !== 'success' || !Array.isArray(r.data?.data)) throw new Error(`contesta ${r.status}`);
      return r.data.data.map((h) => h?.response?.info?.redirect_url).filter(Boolean);
    },
  },
  {
    host: 'wheregoes.com',
    async saltos(url) {
      const r = await axios.post('https://wheregoes.com/trace/', new URLSearchParams({ url }).toString(), {
        timeout: 20000, responseType: 'text', maxContentLength: 4 * 1024 * 1024, validateStatus: () => true,
        headers: { 'User-Agent': UA_ESCRITORIO_IG, 'Content-Type': 'application/x-www-form-urlencoded' },
      });
      const filas = [...String(r.data || '').matchAll(/class="cell url">(?:\s*<span[^>]*>[^<]*<\/span>)?\s*<a href="([^"]+)"/g)]
        .map((m) => m[1].replace(/&amp;/g, '&'));
      if (r.status !== 200 || !filas.length) throw new Error(`contesta ${r.status}`);
      return filas;
    },
  },
];
const UA_ESCRITORIO_IG = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
async function compartidoDeFuera(url) {
  const motivos = [];
  let noSalta = 0;
  for (const s of SALTOS_FUERA) {
    try {
      const saltos = await s.saltos(url);
      for (const d of saltos) {
        const pub = publicacionDeDireccion(d, url);
        if (pub) return { enlace: pub, por: s.host };
      }
      // Sin salto a ninguna parte (ni a una publicación ni a la de entrar):
      // el enlace no lleva a nada que se vea.
      const aEntrar = saltos.some((d) => /\/accounts\/login/i.test(String(d)));
      if (!aEntrar && saltos.every((d) => ID_COMPARTIR.test(String(d)))) noSalta++;
      motivos.push(`${s.host}: ${aEntrar ? 'le manda a entrar' : 'no salta a una publicación'}`);
    } catch (e) {
      motivos.push(`${s.host}: ${String(e.message || e).slice(0, 40)}`);
    }
  }
  return { motivo: motivos.join(' · '), noSalta: noSalta === SALTOS_FUERA.length };
}

const NO_PUBLICA = 'esa publicación no se puede ver sin cuenta (privada, +18 o ya no está)';
// Y lo que se dice cuando Instagram no deja seguir un enlace de compartir.
const SIN_COMPARTIR = 'Instagram no me deja abrir enlaces de compartir ahora mismo';

// Lo que dice un espejo cuando no da nada: unos KB bastan, que hay páginas de
// medio mega. Nunca lanza.
function leerPoco(flujo, tope = 8192) {
  return new Promise((resolve) => {
    if (!flujo || typeof flujo.on !== 'function') {
      resolve(typeof flujo === 'string' || Buffer.isBuffer(flujo) ? String(flujo).slice(0, tope) : '');
      return;
    }
    let texto = '';
    let hecho = false;
    const fin = () => {
      if (hecho) return;
      hecho = true;
      clearTimeout(reloj);
      try { flujo.destroy?.(); } catch { /* ya cerrado */ }
      resolve(texto);
    };
    const reloj = setTimeout(fin, 3000);
    flujo.on('data', (c) => { texto += Buffer.isBuffer(c) ? c.toString('utf8') : String(c); if (texto.length >= tope) fin(); });
    flujo.on('end', fin);
    flujo.on('error', fin);
  });
}

// EL TIEMPO DE AXIOS SE ACABA CON LAS CABECERAS: con `responseType: 'stream'`
// la promesa se cumple al llegar la respuesta, y a partir de ahí nada corta
// una bajada que se queda muda a medias. Esto la corta si pasan quince
// segundos sin un byte; una lenta pero viva sigue.
// CON LAS MISMAS PALABRAS QUE EL RESTO, que son las que el comando reconoce
// para decirlo en el grupo: «ese vídeo pesa 57 MB y WhatsApp no pasa de 16».
// Con otras, quien pegó el enlace leía «no he podido traerlo» y lo reintentaba.
const pesaDeMas = (mb) => Object.assign(
  new Error(`pesa ${mb} MB y WhatsApp no pasa de ${Math.floor(TOPE_WHATSAPP / 1048576)}`),
  { demasiadoGrande: true },
);

function volcarConTope(flujo, dest, tope) {
  return new Promise((resolve, reject) => {
    const w = fs.createWriteStream(dest);
    let bytes = 0;
    let muda = null;
    const vigilar = () => {
      clearTimeout(muda);
      muda = setTimeout(() => {
        const err = new Error('la bajada se quedó parada');
        err.code = 'ETIMEDOUT';
        fail(err);
      }, ESPERA_ESPEJO_MS);
    };
    const fail = (err) => { clearTimeout(muda); flujo.destroy(); w.destroy(); reject(err); };
    vigilar();
    w.on('finish', () => clearTimeout(muda));
    flujo.on('data', (c) => {
      vigilar();
      bytes += c.length;
      if (bytes > tope) fail(pesaDeMas(`más de ${Math.round(tope / 1048576)}`));
    });
    flujo.on('error', fail);
    w.on('error', fail);
    w.on('finish', resolve);
    flujo.pipe(w);
  });
}

// UNA PETICIÓN A UN ESPEJO. Devuelve lo que hay en esa dirección:
//   { medio } un fichero que de verdad es una foto o un vídeo
//   { fin }   ahí no hay nada: pasado el último elemento, o «eso no es vídeo»
//   { roto }  contestó, pero lo que dio no se puede mandar
// y lanza si el espejo no contesta: caído, colgado o saturado.
//
// EL TIPO LO DICE LA RESPUESTA, NO LA DIRECCIÓN. El CDN sirve fotos con
// `.heic` en el nombre que por dentro son JPEG, y un espejo caído contesta
// 200 con su página de error.
async function pedirAlEspejo(enlace, n = 1) {
  const resp = await axios.get(enlace, {
    responseType: 'stream', timeout: ESPERA_ESPEJO_MS, maxRedirects: 3,
    headers: { 'User-Agent': UA_ESPEJO }, validateStatus: () => true,
  });
  const mime = String(resp.headers?.['content-type'] || '').toLowerCase();
  const video = /^video\//.test(mime);
  const foto = /^image\/(?:jpe?g|png|webp)/.test(mime);
  if (resp.status !== 200 || !(video || foto)) {
    // LOS 5xx SON DEL ESPEJO, NO DE LA PUBLICACIÓN.
    if (resp.status >= 500) {
      resp.data?.destroy?.();
      const e = new Error(`contesta ${resp.status}`);
      e.espejoCaido = true;
      throw e;
    }
    // EL 429 DE OOINSTAGRAM ES DE LA PUBLICACIÓN (3 dic). Medido en la misma
    // tanda: 429 a un reel privado o borrado —y a un código inventado— y 200
    // a otro público justo después. Cada uno de esos lo mandaba al final de la
    // fila diez minutos, y las fotos y los carruseles de esos diez minutos
    // quedaban para los InstaFix. Lo que dice se lee: «could not supply this
    // public link» es que de ahí no sale.
    //
    // Y SU 403 TAMBIÉN (4 dic): «Instagram restricts this content for the
    // requesting audience» es una publicación restringida por audiencia (+18):
    // sin una cuenta que la pueda ver no la da nadie. Se lee la frase, no el
    // número.
    const dice = resp.status === 429 || resp.status === 403 ? await leerPoco(resp.data) : (resp.data?.destroy?.(), '');
    const noLaDa = /could not supply this public link|only public posts|restricts (?:access to )?this content|requesting audience/i.test(dice);
    return { fin: true, estado: resp.status, ...(noLaDa ? { noPublica: true } : {}) };
  }
  // EL PESO VIENE DICHO EN LA CABECERA. Un reel de 115 MB se corta aquí, sin
  // bajarse 40 para tirarlos: no cabe ni ajustándolo.
  const tope = video ? TOPE_BAJADA : TOPE_WHATSAPP;
  const anunciado = Number(resp.headers?.['content-length']) || 0;
  if (anunciado > tope) {
    resp.data?.destroy?.();
    throw pesaDeMas(Math.round(anunciado / 1048576));
  }
  const ext = video ? 'mp4' : /png/.test(mime) ? 'png' : /webp/.test(mime) ? 'webp' : 'jpg';
  // El número va en el nombre: los de una tanda se piden a la vez.
  const fichero = path.join(TEMP_DIR, `red_${Date.now()}_${n}_${Math.random().toString(36).slice(2)}.${ext}`);
  try {
    await volcarConTope(resp.data, fichero, tope);
    const { size } = await fs.stat(fichero);
    if (size < 1024) throw new Error('vacío');
    if (foto) {
      const bordes = await fotoEnteraPorBordes(fichero);
      if (bordes === 'cortada') throw new Error('la foto llegó cortada');
      if (!bordes) {
        const m = await analizarMedio(fichero);
        if (!m.probado || !ESTATICOS.has(m.video)) throw new Error('no era una foto');
      }
      return { medio: { fichero, tipo: 'imagen', ext, bytes: size } };
    }
    const m = await analizarMedio(fichero);
    if (!m.probado || !m.video) throw new Error('no era un vídeo');
    if (ESTATICOS.has(m.video)) {
      // Dice vídeo y es una foto: va como lo que es.
      const comoFoto = fichero.replace(/\.mp4$/, '.jpg');
      await fs.move(fichero, comoFoto, { overwrite: true });
      return { medio: { fichero: comoFoto, tipo: 'imagen', ext: 'jpg', bytes: size } };
    }
    return { medio: { fichero, tipo: 'video', ext, bytes: size } };
  } catch (e) {
    await fs.remove(fichero).catch(() => {});
    if (e.demasiadoGrande || e.isAxiosError || e.code) throw e;
    return { roto: e.message };
  }
}

const borrarMedios = (lista) => Promise.all((lista || []).map((m) => fs.remove(m.fichero).catch(() => {})));

// LA PUBLICACIÓN ENTERA, EN SU ORDEN. De dos en dos y luego de cuatro en
// cuatro: la mayoría es un reel suelto, y para saber que no hay un segundo
// elemento hay que pedirlo. Pasado el último el espejo dice que no hay, y ahí
// se para.
async function publicacionDe(espejo, codigo) {
  const medios = [];
  let grande = null;
  let n = 1;
  try {
    for (const tanda of [2, 4, 4]) {
      const nums = [];
      while (nums.length < tanda && n <= TOPE_CARRUSEL_IG) nums.push(n++);
      if (!nums.length) break;
      const res = await Promise.allSettled(nums.map((k) => pedirAlEspejo(espejo.elemento(codigo, k), k)));
      let acabado = false;
      let caida = null;
      for (let i = 0; i < res.length; i++) {
        const r = res[i];
        const medio = r.status === 'fulfilled' ? r.value.medio : null;
        if (acabado || caida) { if (medio) await fs.remove(medio.fichero).catch(() => {}); continue; }
        if (r.status === 'rejected') {
          // LO QUE PESA DE MÁS ES DEL VÍDEO, NO DEL ESPEJO. En un carrusel se
          // salta y el resto sale; solo si no queda nada lo dice quien llama.
          if (r.reason?.demasiadoGrande) { grande = grande || r.reason; continue; }
          // Sin el primero no hay publicación. Uno de en medio se salta.
          if (nums[i] === 1) { caida = r.reason; continue; }
          logger.info(`redes: ${espejo.host} no dio el elemento ${nums[i]} (${String(r.reason?.message || r.reason).slice(0, 60)})`);
          continue;
        }
        if (r.value.fin) {
          acabado = true;
          // Si ya el primero no está, lo que contestó es el motivo.
          if (nums[i] === 1) { medios.estado = r.value.estado; if (r.value.noPublica) medios.noPublica = true; }
          continue;
        }
        if (r.value.roto) { logger.info(`redes: ${espejo.host}, elemento ${nums[i]}: ${r.value.roto}`); continue; }
        medios.push(medio);
      }
      if (caida) throw caida;
      if (acabado) break;
    }
  } catch (e) {
    await borrarMedios(medios);
    throw e;
  }
  if (!medios.length && grande) throw grande;
  return medios;
}

// Devuelve la ruta de un vídeo, `{ medios }` con las fotos (o el carrusel
// mezclado), o null si el enlace no lleva código.
// El enlace de compartir llega ya seguido: lo sigue `traer`, para que la API,
// los espejos y yt-dlp reciban la publicación y no el /share/.
async function porEspejoIg(url) {
  const codigo = codigoIg(url);
  if (!codigo) return null;
  // UN REEL ES UN VÍDEO. Si de un /reel/ solo sale una foto, es su portada, y
  // mandarla como si fuera la publicación es engañar a quien pegó el enlace.
  const esReel = /\/(?:reels?|tv)\//i.test(String(url));
  const motivos = [];
  // Fotos de un espejo que puede confundir portada y foto: valen si al final
  // nadie da un vídeo.
  let dudosas = null;
  let instafixOido = false;
  // «De aquí no sale» lo dice ooinstagram, y solo se cree si otro espejo que
  // contestó dice lo mismo: hhinstagram, «Video not found».
  let ooNoLaDa = false;
  let hhNoLaDa = false;
  for (const espejo of espejosEnOrden()) {
    const { host } = espejo;
    // Otro InstaFix diría lo mismo que el primero.
    if (instafixOido && espejo.elemento && !espejo.fiel) continue;
    try {
      if (espejo.video) {
        const r = await pedirAlEspejo(espejo.video(codigo));
        if (r.medio?.tipo === 'video') { await borrarMedios(dudosas); return r.medio.fichero; }
        if (r.medio) await fs.remove(r.medio.fichero).catch(() => {});
        if (host === 'hhinstagram.com' && r.estado === 404) hhNoLaDa = true;
        motivos.push(`${host}: ${r.medio ? 'solo da una foto' : r.roto || `contesta ${r.estado}`}`);
        continue;
      }
      const medios = await publicacionDe(espejo, codigo);
      const videos = medios.filter((m) => m.tipo === 'video').length;
      if (medios.length === 1 && videos === 1) { await borrarMedios(dudosas); return medios[0].fichero; }
      if (videos) { await borrarMedios(dudosas); return { medios }; }
      if (!medios.length) {
        if (espejo.fiel && medios.noPublica) ooNoLaDa = true;
        motivos.push(`${host}: ${medios.noPublica ? `dice que no es pública (${medios.estado})` : medios.estado ? `contesta ${medios.estado}` : 'no da nada'}`);
        continue;
      }
      if (!espejo.fiel) instafixOido = true;
      if (esReel) { await borrarMedios(medios); motivos.push(`${host}: solo da la portada`); continue; }
      if (espejo.fiel) { await borrarMedios(dudosas); return { medios }; }
      if (dudosas) await borrarMedios(medios); else dudosas = medios;
    } catch (e) {
      // Que no quepa es del vídeo, no del espejo: otro daría lo mismo.
      if (e.demasiadoGrande) { await borrarMedios(dudosas); throw e; }
      if (e.espejoCaido || !e.response) espejoCaidoHasta.set(host, Date.now() + PAUSA_ESPEJO_MS);
      motivos.push(`${host}: ${String(e.message || e).slice(0, 60)}`);
    }
  }
  if (dudosas) return { medios: dudosas };
  const e = new Error(motivos.join(' · ') || 'ningún espejo contestó');
  // NO SE VE SIN CUENTA: lo que se dice en el grupo (3 dic). Medido: el reel
  // de un /share/ que falló en el grupo da lo mismo que un código inventado,
  // 429 «could not supply this public link» en oo y 404 en hh, y uno público,
  // en la misma tanda, sale. El porqué no se sabe desde aquí (privada, +18 o
  // borrada), y el mensaje dice las tres. Con «no he podido traerlo», quien lo
  // pegó lo reintentaba.
  if (ooNoLaDa && hhNoLaDa) e.noPublica = true;
  throw e;
}

// LAS FOTOS VAN TAL CUAL; LOS VÍDEOS, COMO CUALQUIER OTRO. Un vídeo de un
// carrusel pasa por lo mismo que un reel suelto (que quepa, que se abra y el
// audio nivelado): sin eso, uno que no cabe tumbaba el álbum entero.
async function carruselListo(medios, soltarHueco, avisar) {
  // Lo que queda no toca la red.
  soltarHueco();
  const listos = [];
  for (const m of medios) {
    if (m.tipo !== 'video') { listos.push(m); continue; }
    let f = m.fichero;
    try {
      f = await ajustarParaWhatsApp(f, avisar);
      f = await conAudioNivelado(f);
      const { size } = await fs.stat(f);
      if (size > TOPE_WHATSAPP) throw new Error(`pesa ${Math.round(size / 1048576)} MB`);
      listos.push({ fichero: f, tipo: 'video', ext: extensionDe(f) || 'mp4', bytes: size });
    } catch (e) {
      logger.info(`redes: un vídeo del carrusel se queda fuera (${String(e.message).slice(0, 60)})`);
      await fs.remove(f).catch(() => {});
      await fs.remove(m.fichero).catch(() => {});
    }
  }
  if (!listos.length) throw new Error('nada de esa publicación cabe en WhatsApp');
  return { medios: listos };
}

// ─── UN PERFIL NO ES UNA PUBLICACIÓN ─────────────────────────────────────────
//
// PASO EN EL GRUPO. Alguien pego `!ig https://instagram.com/frndzz_b?stkn=…`
// —la direccion del PERFIL, la que reparte la propia app al compartir una
// cuenta— y el bot lo trago como si fuera un reel: cobraba los 50, se metia en
// la cola de descargas, ocupaba un hueco y a los veinte segundos contestaba que
// no habia podido traerlo. Nada de eso hacia falta: en un perfil no hay ningun
// medio que bajar y se sabe ANTES de tocar la red, leyendo la direccion.
//
// LO QUE SE MIRA ES SI HAY CONTENIDO, no si parece un perfil. Es la unica forma
// que no se rompe sola: las tres redes cambian cada dos por tres el formato del
// nombre de usuario, pero la parte que identifica una publicacion —/p/, /reel/,
// /video/, /status/— lleva años igual porque es la que usan sus propios
// enlaces compartidos.
//
// Y LOS ACORTADORES PASAN SIEMPRE. vm.tiktok.com, vt.tiktok.com y t.co no
// dicen que hay detras: pueden ser un video o un perfil, y solo se sabe
// siguiendo el salto. Rechazarlos por si acaso seria romper la forma mas comun
// de compartir un TikTok.
const PERFILES = {
  instagram: {
    // /p/, /reel/, /reels/, /tv/ y /share/ valen esten donde esten en la ruta:
    // Instagram reparte tanto instagram.com/reel/ID como
    // instagram.com/usuario/reel/ID segun desde donde se comparta.
    contenido: /\/(?:p|reel|reels|tv|share)\/[\w-]+/i,
    // Una historia solo es contenido CON su numero detras. Sin el es la lista
    // de historias de esa cuenta, que es otro perfil con otro nombre.
    ademas: /\/stories\/[^/]+\/\d+/i,
  },
  tiktok: {
    contenido: /\/(?:video|photo|v)\/[\w-]+/i,
    corto: /(?:vm|vt)\.tiktok\.com\/|tiktok\.com\/t\//i,
  },
  x: {
    contenido: /\/status(?:es)?\/\d+/i,
    corto: /\bt\.co\//i,
  },
};

// true = ese enlace no apunta a ninguna publicación (es un perfil, una lista o
// la portada). Solo contesta por las tres redes que lo tienen definido; para
// el resto devuelve false, que es lo que había antes.
function esPerfil(url, plataforma) {
  const reglas = PERFILES[plataforma];
  if (!reglas || !url) return false;
  const u = String(url);
  if (reglas.corto && reglas.corto.test(u)) return false;
  if (reglas.contenido.test(u)) return false;
  if (reglas.ademas && reglas.ademas.test(u)) return false;
  return true;
}

// ¿A qué plataforma pertenece un enlace? Solo para decirle a quien se equivoca
// de comando cuál era el suyo.
function plataformaDe(texto) {
  for (const [k, p] of Object.entries(PLATAFORMAS)) if (p.rx.test(String(texto || ''))) return k;
  return null;
}

// ─── POR QUÉ NO SALIÓ, Y EN CRISTIANO ───────────────────────────────────────
//
// Medido el día del estreno, desde una VPS y con yt-dlp al día:
//
//   TikTok     «Unexpected response from webpage request»  → bloquea al servidor
//   Instagram  «Instagram sent an empty media response»    → pide sesión
//   Pinterest  «No video formats found»                    → es una FOTO
//
// Las dos primeras necesitan un tercero: bloquean a la IP de un datacenter, y
// eso no se arregla con código. La tercera NO, y ahí me equivoqué: ver la nota
// en `porPinterest`. Y el grupo no tiene por qué enterarse de eso
// —al que pega el enlace le basta con «no pude»—, pero el dueño sí, y no puede
// ser a base de bucear en el log. Aquí se guarda el último fallo de cada
// plataforma y `npm run estado` lo traduce.
// EN data/, CON SU RUTA ESCRITA, no colgando de TEMP_DIR. Lo puse como
// `path.join(TEMP_DIR, '..')` dando por hecho que temp vivia dentro de data, y
// no: TEMP_DIR es <repo>/temp, asi que el fichero acababa en la RAIZ del
// repositorio. Y ahi no es que quede feo: `npm run update` se para en seco con
// "hay cambios locales sin guardar" y no vuelve a desplegar nada.
const FALLOS = path.join(__dirname, '../../data/redesFallos.json');

// El mensaje de yt-dlp es un párrafo con enlaces a GitHub. Lo que necesita el
// dueño es qué poner en el .env.
function enCristiano(motivo) {
  const m = String(motivo || '');
  // LO DE LA API, PRIMERO. Cuando hay API el mensaje lleva los dos motivos
  // pegados, y el de yt-dlp habla de bloqueo: mirado en orden de palabras, un
  // «Free Api Limit» se traducia como «la web bloquea al servidor» y mandaba a
  // poner una API que ya estaba puesta.
  if (/no pude bajarlo/i.test(m)) return 'la API dio el enlace pero el vídeo no se deja bajar desde aquí';
  if (/la API dice/i.test(m)) return m.replace(/ · y yt-dlp:.*$/s, '').slice(0, 90);
  if (/la API no devolvió/i.test(m)) return 'la API no devolvió ningún enlace';
  // X: lo que dijeron su ficha y fxtwitter (15 dic), tal cual. Es lo que
  // explica el fallo; lo de yt-dlp detrás casi nunca dice nada nuevo.
  if (/fxtwitter/i.test(m)) return m.replace(/ · y yt-dlp:.*$/s, '').slice(0, 180);
  // INSTAGRAM, POR ETAPAS: el enlace de compartir que no se pudo seguir, la
  // publicación que no es pública y lo que dijo cada espejo. Antes solo
  // quedaba el 429 de yt-dlp, que no decía dónde se había roto.
  if (/no se puede ver sin cuenta/i.test(m)) return 'la publicación no se ve sin cuenta (privada, +18 o ya no está)';
  const sinSeguir = /no pude seguir el enlace de compartir \([^)]*\)/i.exec(m);
  if (sinSeguir) return sinSeguir[0];
  if (/^los espejos: /i.test(m)) return `los espejos no la dan: ${m.replace(/^los espejos: /i, '').replace(/ · y yt-dlp:.*$/s, '')}`.slice(0, 140);
  if (/no se pudo ejecutar|ENOENT|not found/i.test(m)) return 'no encuentro yt-dlp';
  if (/cookies|logged-in|login|empty media response/i.test(m)) return 'pide sesión iniciada';
  if (/Unexpected response|Unsupported URL|403|captcha|blocked|not available/i.test(m)) return 'la web bloquea al servidor';
  if (/timeout/i.test(m)) return 'tardó demasiado';
  return m.slice(0, 80);
}

function apuntarFallo(plataforma, motivo) {
  try {
    let v = {};
    try { v = JSON.parse(fs.readFileSync(FALLOS, 'utf8')) || {}; } catch { /* aún no hay */ }
    v[plataforma] = { ts: Date.now(), motivo: enCristiano(motivo), porApi: !!API_DE[plataforma] };
    fs.writeFileSync(FALLOS, JSON.stringify(v));
  } catch { /* un cuaderno no puede tumbar un comando */ }
}

function ultimosFallos() {
  try { return JSON.parse(fs.readFileSync(FALLOS, 'utf8')) || {}; } catch { return {}; }
}

// ¿Hay por dónde? Sin API para esa plataforma y sin yt-dlp no hay nada que
// intentar: cobrar, esperar veinte segundos y devolver el aura es gastarle el
// tiempo a alguien para acabar donde ya se sabía.
function hayComoTraer(plataforma) {
  // Instagram siempre tiene por dónde: los espejos no piden nada instalado.
  return !!API_DE[plataforma] || plataforma === 'instagram' || hayYtDlp();
}

// La extension REAL de una direccion, sin la interrogacion y sin el ancla. Los
// CDN de Instagram y TikTok cuelgan media docena de parametros detras del
// `.jpg`, asi que partir por el ultimo punto a secas devuelve basura.
function extensionDe(u) {
  const limpio = String(u || '').split('#')[0].split('?')[0];
  const ultimo = limpio.split('/').pop() || '';
  const punto = ultimo.lastIndexOf('.');
  return punto < 0 ? '' : ultimo.slice(punto + 1).toLowerCase();
}

// Un campo de la respuesta puede venir de cuatro formas y las cuatro son
// normales: la direccion a secas, un objeto que la lleva dentro, una lista de
// direcciones o una lista de objetos. Se aceptan todas y se devuelven absolutas.
function comoEnlaces(valor, base) {
  const fuera = [];
  const uno = (v) => {
    const dir = typeof v === 'string'
      ? v
      : (v?.url || v?.link || v?.download_url || v?.src || v?.play || null);
    if (typeof dir !== 'string' || !dir.trim()) return;
    if (/^https?:\/\//i.test(dir)) { fuera.push(dir); return; }
    try { fuera.push(new URL(dir, base).href); } catch { /* ruta imposible */ }
  };
  if (Array.isArray(valor)) for (const v of valor.slice(0, 20)) uno(v);
  else uno(valor);
  return fuera;
}

const esVideo = (ext) => ['mp4', 'mov', 'webm', 'mkv'].includes(ext);
const esImagen = (ext) => ['jpg', 'jpeg', 'png', 'webp'].includes(ext);
const esEnlaceDeImagen = (u) => esImagen(extensionDe(u));
// Los codecs con los que ffmpeg describe una FOTO. Los pone en la misma linea
// de «Video:» que un vídeo de verdad, y por eso hay que nombrarlos: sin esta
// lista, un JPEG bajado con nombre de .mp4 pasa por vídeo.
const ESTATICOS = new Set(['mjpeg', 'png', 'webp', 'bmp', 'tiff']);

// ─── UNA FOTO ENTERA SE RECONOCE POR LOS BORDES, SIN LLAMAR A FFMPEG ────────
//
// Comprobar que una pin es una foto costaba UN FFMPEG POR FOTO. Medido en esta
// maquina con fotos de medio mega: 13 ms cada una, 65 ms las cinco de un *!pin*
// puestas en fila. Y desde que las cinco se bajan a la vez, son cinco procesos
// naciendo a la vez en un nucleo.
//
// Pero lo importante no es el tiempo. Es que ESA COMPROBACION NO COMPRUEBA LO
// QUE PARECE. `analizarMedio` lanza ffmpeg con `-t 0`, o sea que lee la
// cabecera y para. Probado: un JPEG CORTADO AL 40% lo da por bueno, porque su
// cabecera esta perfecta. Eso es justo lo que llega cuando el CDN corta a
// mitad, y es lo que el grupo ve como media foto gris.
//
// Los bordes si lo dicen. Un JPEG entero acaba en FF D9 y un PNG entero acaba
// en su trozo IEND; una descarga cortada no tiene ese final. Son dos lecturas
// de unos pocos bytes: 0,6 ms en vez de 13.
//
// Lo que NO reconoce —webp, gif, cualquier otra cosa— se manda a ffmpeg como
// siempre. Ahi no se gana nada y se perderia criterio: un gif tiene que seguir
// cayendo, y quien sabe decir que un webp es estatico es ffmpeg.
async function fotoEnteraPorBordes(fichero) {
  let fh = null;
  try {
    fh = await fsp.open(fichero, 'r');
    const { size } = await fh.stat();
    if (size < 32) return null;
    const cabeza = Buffer.alloc(8);
    await fh.read(cabeza, 0, 8, 0);
    const cola = Buffer.alloc(12);
    await fh.read(cola, 0, 12, size - 12);

    // JPEG: empieza por FF D8 y termina por FF D9.
    if (cabeza[0] === 0xFF && cabeza[1] === 0xD8) {
      return (cola[10] === 0xFF && cola[11] === 0xD9) ? 'jpg' : 'cortada';
    }
    // PNG: firma de 8 bytes y trozo final IEND.
    if (cabeza[0] === 0x89 && cabeza[1] === 0x50 && cabeza[2] === 0x4E && cabeza[3] === 0x47) {
      return cola.subarray(4, 8).toString('latin1') === 'IEND' ? 'png' : 'cortada';
    }
    return null;   // otra cosa: que lo mire ffmpeg
  } catch {
    return null;   // si no se puede ni abrir, que lo diga ffmpeg
  } finally {
    if (fh) await fh.close().catch(() => {});
  }
}

// ─── LAS PUBLICACIONES DE FOTOS: UN PASE DE IMÁGENES CON SU CANCIÓN ─────────
//
// En TikTok no todo lo que se comparte como «vídeo» es un vídeo. La modalidad
// de FOTOS —varias imágenes pasando sobre una canción— se pega con el mismo
// enlace, sale en la misma pestaña y la gente la manda igual. Pero detrás no
// hay pista de vídeo: el `play` de la API es un MP3.
//
// Hasta ahora eso acababa en «eso no es un vídeo: el enlace solo trae la
// canción». Es verdad y no sirve de nada: quien lo pegó ve una publicación
// normal y el bot le dice que no existe. El dueño lo llamó grave, y lo es —es
// una de cada cuatro publicaciones que se comparten.
//
// Lo que se hace es lo que hace TikTok: montar el pase. Las fotos una detrás de
// otra, encima la canción, y sale un MP4 normal que WhatsApp reproduce sin
// saber que nació de siete JPEG.
//
// DECISIONES, Y POR QUÉ:
//
//   · Se monta SOLO cuando no hay vídeo de verdad. Algunas APIs devuelven un
//     campo `images` con la PORTADA de un vídeo normal, y montar un pase con
//     eso sería cambiar un vídeo que funciona por un montaje. Así que el orden
//     es: primero los candidatos de vídeo; solo si todos resultan ser la
//     canción —o si no había ninguno— se mira si hay fotos.
//   · La canción que ya se bajó se REUTILIZA. Al descartar los candidatos por
//     ser audio, el MP3 ya está en disco: volver a pedirlo sería una petición
//     de más al CDN por nada.
//   · Cada foto dura lo que le toca para que la canción quepa entera, entre 2 y
//     5 segundos. Con `-shortest` acaba el que primero termine, así que ni se
//     corta la última foto a la mitad ni quedan diez segundos de negro.
//   · Lienzo por la PRIMERA foto: si es vertical, 1080x1920; si es apaisada,
//     1920x1080. Las demás se escalan dentro y se rellena el hueco. Un lienzo
//     fijo dejaba las apaisadas como una raya en medio de dos franjas negras.
//   · Y si se pasa de los 16 MB de WhatsApp, se vuelve a montar más pequeño una
//     vez. No hay tercera: a la segunda ya cabe cualquier pase razonable.
const MAX_FOTOS = 20;
const SEG_POR_FOTO_MIN = 2;
const SEG_POR_FOTO_MAX = 5;
const SEG_POR_FOTO_SIN_MUSICA = 2.5;
// Minuto y medio de pase eran once segundos de ffmpeg aqui y bastantes mas en
// el unico core de la VPS, con alguien esperando. Un minuto cubre de sobra
// cualquier publicacion de fotos real y deja el montaje en unos segundos.
const DURACION_TOPE = 60;

// De dónde saca cada servicio la lista de fotos. Son los nombres que usan los
// habituales; una entrada puede ser la dirección a secas o un objeto.
function imagenesDe(d) {
  const crudas = []
    .concat(d?.data?.images || [])
    .concat(d?.images || [])
    .concat(d?.result?.images || [])
    .concat(d?.data?.image_post_info?.images || [])
    .concat(d?.data?.image_data?.no_watermark_image_list || []);
  const vistas = new Set();
  const fuera = [];
  for (const cruda of crudas) {
    const dir = typeof cruda === 'string'
      ? cruda
      : cruda?.display_image?.url_list?.[0] || cruda?.url_list?.[0] || cruda?.url || cruda?.link || null;
    if (typeof dir !== 'string' || !/^https?:\/\//i.test(dir)) continue;
    if (vistas.has(dir)) continue;
    vistas.add(dir);
    fuera.push(dir);
    if (fuera.length >= MAX_FOTOS) break;
  }
  return fuera;
}

// La canción. `play` entra aquí a propósito: en una publicación de fotos ese
// campo NO es el vídeo, es el audio, y es justo el que ya se descartó arriba.
function musicaDe(d) {
  const posibles = [d?.data?.music, d?.music, d?.data?.music_info?.play,
    d?.music_info?.play, d?.data?.play, d?.play];
  for (const p of posibles) {
    if (typeof p === 'string' && /^https?:\/\//i.test(p)) return p;
  }
  return null;
}

// Duración y tamaño en una sola lectura, del propio ffmpeg: no hay ffprobe
// garantizado en la VPS y esto ya se hace así en analizarMedio.
function medirFichero(fichero) {
  return new Promise((resolve) => {
    const proc = spawnSuave(ffmpegPath, ['-hide_banner', '-i', fichero, '-t', '0', '-f', 'null', '-']);
    let texto = '';
    const matar = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} }, 20000);
    proc.stderr?.on('data', (t) => { texto += t.toString(); });
    proc.on('error', () => { clearTimeout(matar); resolve({ segundos: 0, ancho: 0, alto: 0 }); });
    proc.on('close', () => {
      clearTimeout(matar);
      const d = /Duration: (\d+):(\d+):(\d+\.?\d*)/.exec(texto);
      const t = /Stream #\d+:\d+.*: Video:.*?, (\d+)x(\d+)/.exec(texto);
      resolve({
        segundos: d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + Number(d[3]) : 0,
        ancho: t ? Number(t[1]) : 0,
        alto: t ? Number(t[2]) : 0,
      });
    });
  });
}

// EL LIENZO SALE DE LA PRIMERA FOTO, no de una proporcion fija.
//
// Primero fue 9:16 siempre. Va bien con TikTok, que es vertical entero, y mal
// con Instagram, que publica en 4:5: un carrusel de 1080x1350 salia metido en
// 1080x1920 con dos franjas negras que ocupaban un cuarto de la pantalla.
//
// `montarPase` mide la primera foto y pasa aqui el lienzo ya decidido; esta
// funcion solo se encarga de que quepa y de que las medidas sean pares, que
// yuv420p no admite impares y el encoder revienta.
//
// ─── Y POR QUE NO SE USA EL DEMUXER `concat` ────────────────────────────────
//
// Se usaba, y ESE era el «se salta algunas imagenes» que se veia en el grupo.
//
// El demuxer `concat` da por hecho que todas las entradas tienen el mismo
// tamaño: es un pegado a nivel de flujo, no de imagen. Cuando la segunda foto
// mide otra cosa —y en un carrusel de Instagram eso es lo normal, cada una se
// sube como se subio— deja de aceptarlas y se queda con la primera.
//
// Medido, cinco fotos de cinco tamaños distintos: el pase salia de 2,54 s en
// vez de 12,5. O sea, una foto de cinco. No fallaba, no avisaba, y desde fuera
// parecia que «a veces» se saltaba alguna.
//
// Con `filter_complex` cada foto entra como su PROPIA entrada, se escala y se
// rellena hasta el lienzo por separado, y solo despues se pegan. Los tamaños
// distintos dejan de importar porque cuando llegan al pegado ya son iguales.
function montarConFfmpeg(fotos, musica, porFoto, ancho, alto, crf, salida) {
  const par = (n) => (n % 2 ? n + 1 : n);
  const w = par(Math.max(2, ancho));
  const h = par(Math.max(2, alto));
  const dur = porFoto.toFixed(3);

  const args = ['-hide_banner', '-loglevel', 'error', '-y'];
  for (const foto of fotos) args.push('-loop', '1', '-t', dur, '-i', foto);
  if (musica) args.push('-i', musica);

  const encaja = `scale=${w}:${h}:force_original_aspect_ratio=decrease,`
    + `pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1,fps=24`;
  const pasos = fotos.map((_, i) => `[${i}:v]${encaja}[v${i}]`);
  pasos.push(`${fotos.map((_, i) => `[v${i}]`).join('')}concat=n=${fotos.length}:v=1:a=0[v]`);

  args.push('-filter_complex', pasos.join(';'), '-map', '[v]');
  if (musica) args.push('-map', `${fotos.length}:a`, '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-shortest');
  else args.push('-an');
  args.push(
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', String(crf),
    // Baseline y nivel 4.0: lo que abre cualquier telefono, que es el mismo
    // criterio por el que se descarta el HEVC unas lineas mas arriba.
    '-profile:v', 'baseline', '-level', '4.0', '-pix_fmt', 'yuv420p',
    '-movflags', '+faststart', salida,
  );

  return new Promise((resolve) => {
    const proc = spawnSuave(ffmpegPath, args);
    let error = '';
    const matar = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} }, 180000);
    proc.stderr?.on('data', (t) => { error += t.toString(); });
    proc.on('error', () => { clearTimeout(matar); resolve(null); });
    proc.on('close', async (codigo) => {
      clearTimeout(matar);
      if (codigo !== 0) {
        logger.warn(`redes: no pude montar el pase de fotos: ${error.trim().split('\n').pop()?.slice(0, 120)}`);
        await fs.remove(salida).catch(() => {});
        return resolve(null);
      }
      const { size } = await fs.stat(salida).catch(() => ({ size: 0 }));
      if (size < 1024) { await fs.remove(salida).catch(() => {}); return resolve(null); }
      resolve(salida);
    });
  });
}

// ─── VARIAS A LA VEZ, PERO NO TODAS, Y EN SU ORDEN ──────────────────────────
//
// `Promise.all` sobre un mapa entero lanza TODO de golpe: vale para cuatro o
// cinco ficheros, no para veinte en una VPS de un nucleo. Esto mantiene como
// mucho `ancho` en vuelo y va cogiendo el siguiente segun se libera un hueco.
//
// Devuelve en el orden de la lista, NO en el de llegada: cada resultado se
// escribe en su sitio por indice. Eso es lo que hace que un pase de
// diapositivas salga como lo publico quien lo publico.
async function aTandasDe(lista, ancho, hacer) {
  const salida = new Array(lista.length);
  let siguiente = 0;
  const obrero = async () => {
    for (;;) {
      const i = siguiente++;
      if (i >= lista.length) return;
      salida[i] = await hacer(lista[i], i);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(ancho, lista.length)) }, obrero));
  return salida;
}

// `yaNoHaceFaltaLaRed` se llama cuando todas las bajadas han terminado y solo
// queda el trabajo de ffmpeg. Sirve para soltar el hueco de descarga ahi: ver
// la nota de `traer`.
async function montarPase(fotos, musicaUrl, audioYaBajado, yaNoHaceFaltaLaRed = null) {
  if (!fotos.length) return null;
  const basura = [];
  const limpiar = async () => { for (const f of basura) await fs.remove(f).catch(() => {}); };

  try {
    // ─── DE CINCO EN CINCO, Y EN EL ORDEN DE LA PUBLICACION ────────────
    //
    // Perdonando las que fallen: que el CDN tire una de siete no puede costar
    // la publicación entera.
    //
    // Y NO DE UNA EN UNA. Un carrusel llega a veinte fotos, y en fila son
    // veinte viajes al CDN puestos uno detras de otro delante de un solo
    // comando. Pero tampoco las veinte de golpe: esto corre en una VPS de un
    // nucleo y un giga, y veinte descargas abiertas a la vez es justo lo que
    // el tope de plazas existe para evitar. Cinco a la vez es casi toda la
    // ganancia sin abrir la mano.
    //
    // El orden es el de la publicación porque `aTandasDe` escribe cada una en
    // su sitio y no segun quien conteste antes. Aqui se nota el doble: estas
    // fotos se montan en un pase de diapositivas, asi que el orden ES la
    // publicación — barajarlas seria contar la historia al reves.
    const bajadas = await aTandasDe(fotos, 5, async (url, i) => {
      const ext = (String(url).split('?')[0].split('.').pop() || '').toLowerCase();
      const destino = path.join(TEMP_DIR, `pase_${Date.now()}_${i}_${Math.random().toString(36).slice(2)}.${esImagen(ext) ? ext : 'jpg'}`);
      try {
        await downloadUrlToFile(url, destino, TOPE_WHATSAPP);
        const { size } = await fs.stat(destino);
        if (size < 512) throw new Error('vacía');
        return destino;
      } catch {
        await fs.remove(destino).catch(() => {});
        return null;
      }
    });
    const enDisco = [];
    for (const d of bajadas) { if (d) { basura.push(d); enDisco.push(d); } }
    if (!enDisco.length) return null;

    // La canción: la que ya se bajó al descartar los candidatos, o la que diga
    // la API. Si no hay ninguna, el pase sale mudo y sigue siendo la
    // publicación — muda es mejor que nada.
    let musica = null;
    if (audioYaBajado && await fs.pathExists(audioYaBajado)) {
      musica = audioYaBajado;
    } else if (musicaUrl) {
      const destino = path.join(TEMP_DIR, `pase_${Date.now()}_son_${Math.random().toString(36).slice(2)}.mp3`);
      try {
        await downloadUrlToFile(musicaUrl, destino, TOPE_WHATSAPP);
        const { size } = await fs.stat(destino);
        if (size < 1024) throw new Error('vacía');
        basura.push(destino);
        musica = destino;
      } catch {
        await fs.remove(destino).catch(() => {});
      }
    }

    // UNA SOLA FOTO Y SIN CANCIÓN NO ES UN PASE: es una foto. Montar un MP4 de
    // dos segundos con una imagen quieta es peor que mandar la imagen.
    if (enDisco.length === 1 && !musica) {
      const sola = enDisco[0];
      basura.splice(basura.indexOf(sola), 1);
      await limpiar();
      return sola;
    }

    // DE AQUI EN ADELANTE NO SE TOCA LA RED. Todas las fotos y la cancion
    // estan en disco; lo que queda es un x264, que es lo mas caro de CPU que
    // hace el bot. Quien nos llamo puede soltar su hueco de descarga.
    if (yaNoHaceFaltaLaRed) { try { yaNoHaceFaltaLaRed(); } catch { /* que no tumbe el pase */ } }

    await ffmpegSemaphore.acquire();
    try {
      // El lienzo: la proporcion de la primera foto, con el lado largo a 1920
      // como mucho. Si no se pudo medir, vertical 9:16, que es el caso comun.
      const primera = await medirFichero(enDisco[0]);
      const lienzo = (largo) => {
        if (!primera.ancho || !primera.alto) {
          return { ancho: Math.round(largo * 9 / 16), alto: largo };
        }
        const escala = Math.min(1, largo / Math.max(primera.ancho, primera.alto));
        return { ancho: Math.round(primera.ancho * escala), alto: Math.round(primera.alto * escala) };
      };

      let porFoto = SEG_POR_FOTO_SIN_MUSICA;
      if (musica) {
        const son = await medirFichero(musica);
        if (son.segundos > 0) {
          porFoto = Math.min(SEG_POR_FOTO_MAX, Math.max(SEG_POR_FOTO_MIN, son.segundos / enDisco.length));
        }
      }
      // El tope está para el caso de veinte fotos a cinco segundos: un minuto y
      // cuarenta de pase que nadie va a ver y que no cabría en 16 MB.
      if (porFoto * enDisco.length > DURACION_TOPE) porFoto = DURACION_TOPE / enDisco.length;

      const salida = path.join(TEMP_DIR, `red_${Date.now()}_${Math.random().toString(36).slice(2)}.mp4`);
      const grande = lienzo(1920);
      let hecho = await montarConFfmpeg(enDisco, musica, porFoto, grande.ancho, grande.alto, 26, salida);
      if (!hecho) return null;

      const { size } = await fs.stat(hecho).catch(() => ({ size: 0 }));
      if (size > TOPE_WHATSAPP) {
        logger.info(`redes: el pase salió de ${Math.round(size / 1048576)} MB; lo monto más pequeño`);
        await fs.remove(hecho).catch(() => {});
        const segundo = path.join(TEMP_DIR, `red_${Date.now()}_${Math.random().toString(36).slice(2)}.mp4`);
        const chico = lienzo(1280);
        hecho = await montarConFfmpeg(enDisco, musica, porFoto, chico.ancho, chico.alto, 30, segundo);
        if (!hecho) return null;
      }
      await limpiar();
      return hecho;
    } finally {
      ffmpegSemaphore.release();
    }
  } catch (e) {
    logger.warn(`redes: el pase de fotos falló (${e.message})`);
    await limpiar();
    return null;
  }
}

// ── Vía 1: la API del .env ──────────────────────────────────────────────────
async function porApi(url, plataforma, yaNoHaceFaltaLaRed = null) {
  const API = API_DE[plataforma];
  if (!API) return null;
  const destino = API.includes('{url}')
    ? API.replace('{url}', encodeURIComponent(url))
    : `${API}${API.includes('?') ? '&' : '?'}url=${encodeURIComponent(url)}`;

  // UN REINTENTO SI LA API DICE QUE VAS MUY RAPIDO. Las gratuitas suelen
  // limitar a una peticion por segundo, y con dos personas pegando enlaces a la
  // vez eso pasa solo. Rendirse ahi mandaba el comando a yt-dlp —que si esta
  // bloqueado— y el fallo acababa contado como «la web bloquea», que no era.
  let data = null;
  for (let intento = 0; intento < 2; intento++) {
    ({ data } = await axios.get(destino, { timeout: 20000 }));
    const dice = `${data?.msg || data?.message || ''}`;
    if (!/limit|rate|too many|slow down/i.test(dice)) break;
    if (intento === 0) await new Promise((r) => setTimeout(r, 1300));
  }

  // El servicio contesta 200 y dentro dice que no. Sin esto, un «Free Api
  // Limit» se leia como «la API no trae enlace» y se perdia el motivo.
  if (data && (data.code === -1 || data.status === 'error') && (data.msg || data.message)) {
    throw new Error(`la API dice: ${String(data.msg || data.message).slice(0, 90)}`);
  }

  // Cada servicio llama de otra forma al enlace directo. `hdplay` va antes que
  // `play` porque es el mismo video sin marca de agua y en mejor calidad;
  // `wmplay` NO entra en la lista: ese es el que la lleva.
  // EN ORDEN DE CALIDAD. `hdplay` primero, que es el de 1080; `play` despues.
  // Cada servicio usa sus nombres, asi que se aceptan los habituales. `wmplay`
  // NO esta: ese es el que lleva la marca de agua.
  const d = data || {};
  // TODO LO QUE PUEDA SER UN MEDIO, Y DESPUES SE SEPARA.
  //
  // Esta lista solo miraba CADENAS. Y una publicacion de Instagram que no es un
  // reel no trae ningun campo de video: trae la lista de medios del post, que
  // llega como ARRAY —`url: [{url, type}]`, `medias: [...]`, `media: [...]`,
  // segun el servicio— y un array no pasa el `typeof x === 'string'`. O sea que
  // la lista salia vacia, porApi devolvia null sin motivo, el fallo lo acababa
  // dando yt-dlp (que Instagram bloquea desde un datacenter) y en el grupo salia
  // «no he podido traerlo de Instagram» con la API contestando perfectamente.
  //
  // Ahora se recoge todo —cadena, objeto `{url}` o lista de cualquiera de los
  // dos— y se separa por la extension: lo que es foto va al pase, lo demas se
  // prueba como video. El orden de la lista se respeta, que es lo que pone el
  // `hdplay` de TikTok por delante del `play`.
  const bruto = [d.data?.hdplay, d.hdplay, d.url, d.link, d.video, d.download,
    d.data?.play, d.data?.url, d.result?.url,
    d.medias, d.data?.medias, d.media, d.data?.media, d.result?.medias];
  const todos = [];
  for (const campo of bruto) {
    for (const enlace of comoEnlaces(campo, destino)) {
      if (!todos.includes(enlace)) todos.push(enlace);
    }
  }
  const candidatos = todos.filter((u) => !esEnlaceDeImagen(u));

  // Las fotos se miran AQUI pero se usan al final: ver la nota de montarPase.
  // Las que declara la API y, ademas, las que hayan salido de la lista de
  // medios: en un post de fotos de Instagram esas son TODAS las que hay.
  const fotos = [];
  for (const f of [...imagenesDe(d), ...todos.filter(esEnlaceDeImagen)]) {
    if (!fotos.includes(f)) fotos.push(f);
  }
  if (!candidatos.length) {
    return fotos.length ? montarPase(fotos, musicaDe(d), null) : null;
  }

  let ultimoError = null;
  let soloAudio = 0;
  // La canción de una posible publicación de fotos, si aparece por el camino.
  let cancion = null;
  // Y la foto que llegue disfrazada de vídeo, por lo mismo.
  let fotoSuelta = null;
  const tirarCancion = async () => {
    if (!cancion) return;
    const f = cancion; cancion = null;
    await fs.remove(f).catch(() => {});
  };
  // ─── SE PREGUNTA EL PESO ANTES DE BAJAR, Y SE ELIGE LA MEJOR QUE CABE ────
  //
  // ESTO ESTABA BAJANDO CALIDAD SIN QUERER, y es culpa de un arreglo mio. Los
  // candidatos vienen ORDENADOS POR CALIDAD —`hdplay` antes que `play`, que es
  // el mismo video en peor— y el bucle se queda con el primero que baje entero.
  //
  // Al ponerle el tope de WhatsApp a la bajada, un video HD de 18 MB dejo de
  // bajarse entero: aborta a los 16 MB, cae al `continue`, y el siguiente
  // candidato es el de PEOR calidad. O sea que el grupo recibia la version mala
  // despues de haber tirado 16 MB a la basura. Peor y mas lento, las dos cosas
  // a la vez, que es justo lo que noto el dueño.
  //
  // (Antes de aquel arreglo no era mejor, solo distinto: el HD se bajaba entero
  // y despues `traer` lo rechazaba por tamaño. O sea que ese video no llegaba
  // de ninguna manera.)
  //
  // Ahora se pregunta el peso de todos A LA VEZ y se descartan los que no caben
  // ANTES de gastar un byte. Asi se coge el de MEJOR calidad que de verdad
  // quepa, que es lo que habia que hacer desde el principio. Es lo mismo que ya
  // hace *!x* con las variantes de un tuit.
  //
  // El que no dice lo que pesa NO se descarta: se prueba, y el tope de la
  // bajada sigue puesto para cortarlo si se pasa. Descartar a ciegas seria
  // tirar un candidato bueno porque su servidor no puso una cabecera.
  const pesos = await Promise.all(candidatos.map((u) => (esImagen(extensionDe(u) || '') ? null : pesaDe(u))));
  const cabenFuera = pesos.filter((x) => x !== null && x > TOPE_BAJADA).length;
  if (cabenFuera) {
    logger.info(`redes: ${cabenFuera} candidato(s) de ${plataforma} no caben en WhatsApp; voy al mejor que sí`);
  }

  for (let i = 0; i < candidatos.length; i++) {
    // Lo que ya se sabe que no cabe no se baja: son los 16 MB que se tiraban.
    // Se descarta lo que no se puede ni bajar, no lo que no cabe en el envio:
    // eso ultimo se arregla recodificando, y descartarlo era tirar el 1080.
    if (pesos[i] !== null && pesos[i] > TOPE_BAJADA) continue;
    const enlace = candidatos[i];
    const ext = extensionDe(enlace) || 'mp4';
    const fichero = path.join(TEMP_DIR, `red_${Date.now()}_${Math.random().toString(36).slice(2)}.${esImagen(ext) ? ext : 'mp4'}`);
    try {
      await downloadUrlToFile(enlace, fichero, TOPE_BAJADA);
    } catch (e) {
      await fs.remove(fichero).catch(() => {});
      ultimoError = e;
      continue;
    }
    if (!esImagen(ext)) {
      const medio = await analizarMedio(fichero);
      // SIN PISTA DE VIDEO NO HAY VIDEO, y esto se comprueba SIEMPRE, tambien
      // en el ultimo candidato. Antes el ultimo se aceptaba a ciegas, y por ahi
      // se colo un MP3 con nombre de mp4.
      // UNA FOTO CON NOMBRE DE VIDEO. Pasa cuando la direccion no lleva
      // extension —`…/dl?id=123`, que es como entregan varios servicios— y
      // detras hay un JPEG. ffmpeg lo ve como «Video: mjpeg», asi que la guarda
      // de arriba lo daba por bueno y salia un .mp4 que era una foto: WhatsApp
      // contesta que el video esta mal y nadie entiende por que.
      if (medio.probado && ESTATICOS.has(medio.video)) {
        logger.info(`redes: ese enlace era una foto (${medio.video}), no un vídeo; la guardo por si el post es de fotos`);
        const comoFoto = fichero.replace(/\.mp4$/i, '.jpg');
        await fs.move(fichero, comoFoto, { overwrite: true }).catch(() => {});
        if (!fotoSuelta && await fs.pathExists(comoFoto)) fotoSuelta = comoFoto;
        else await fs.remove(comoFoto).catch(() => {});
        continue;
      }
      if (medio.probado && !medio.video) {
        soloAudio++;
        logger.info('redes: ese enlace no trae vídeo, solo audio; pruebo el siguiente');
        // La primera se GUARDA: si esto acaba siendo una publicación de fotos,
        // esa es la canción del pase y ya está bajada. Volver a pedírsela al
        // CDN sería una petición de más para traer los mismos bytes.
        if (!cancion && medio.audio) cancion = fichero;
        else await fs.remove(fichero).catch(() => {});
        continue;
      }
      // El formato que no se reproduce en todos los telefonos solo se descarta
      // si queda alguna opcion detras: mejor uno dudoso que ninguno.
      // AQUI VIVIA EL DESCARTE DEL HEVC, y era de lo que mas calidad costaba.
      //
      // TikTok e Instagram sirven su copia buena en HEVC/H.265 cada vez mas, y
      // ese formato no se abre en todos los telefonos. La respuesta era tirarlo
      // y coger el siguiente candidato, que casi siempre es el de MENOS
      // resolucion: o sea, renunciar al 1080 por un problema de formato.
      //
      // Ahora no se tira: va tal cual, que lo abren los moviles de hoy, o se
      // convierte con REDES_HEVC=0. Ver `ajustarParaWhatsApp`.
      //
      // Y LO QUE NO CABE TAMPOCO SE CAMBIA POR UNA COPIA PEOR: se ajusta. Lo
      // decidio el dueño cuando noto que los videos «habian bajado de calidad»
      // (capa 84), y lo repitio el 12 oct: lo menos comprimido posible. Un 1080
      // ajustado se ve mejor que el 576 de al lado.
    }
    // Se encontró vídeo de verdad: lo que se había guardado por si acaso ya no
    // hace falta.
    await tirarCancion();
    if (fotoSuelta) { await fs.remove(fotoSuelta).catch(() => {}); fotoSuelta = null; }
    return fichero;
  }
  // ─── Y SI NINGUNO CABIA, SE DICE ESO Y NO OTRA COSA ─────────────────────
  //
  // Saltarse todos los candidatos por tamaño y caer al final acabaria en «no
  // pude sacar el vídeo de ahí», que es mentira: se saco perfectamente, lo que
  // pasa es que no cabe en WhatsApp. Es el mismo motivo que ya se dice cuando
  // el video se baja entero y se mide despues, con las mismas palabras.
  //
  // Se nombra el MAS PEQUEÑO de los que no cabian, que es el numero util: dice
  // cuanto se pasa lo mejor que se podia haber mandado.
  const medidos = pesos.filter((x) => x !== null && x > TOPE_WHATSAPP);
  if (medidos.length && medidos.length === pesos.filter((x) => x !== null).length && !fotos.length) {
    const menor = Math.min(...medidos);
    // MARCADO, para que `traer` no lo mezcle con el fallo de yt-dlp ni pierda
    // veinte segundos probando a bajar algo que ya sabemos que no cabe.
    throw Object.assign(
      new Error(`pesa ${Math.round(menor / 1048576)} MB y WhatsApp no pasa de ${Math.floor(TOPE_WHATSAPP / 1048576)}`),
      { demasiadoGrande: true },
    );
  }

  // SI TODOS LOS ENLACES ERAN AUDIO, el motivo no es que la API fallara: es que
  // eso no es un video. Dicho de la otra forma, quien lo pego se queda pensando
  // que el bot esta roto.
  // NINGUN CANDIDATO ERA UN VIDEO. Antes de darse por vencido, el post puede
  // ser de fotos: las que declare la API, o la que haya llegado disfrazada de
  // vídeo. Este es el caso de Instagram, donde un post normal no tiene ningún
  // campo de vídeo y todo lo que hay son imágenes.
  if (fotos.length) {
    const pase = await montarPase(fotos, musicaDe(d), cancion);
    await tirarCancion();
    if (pase) {
      if (fotoSuelta) await fs.remove(fotoSuelta).catch(() => {});
      return pase;
    }
  }
  await tirarCancion();
  if (fotoSuelta) return fotoSuelta;
  if (soloAudio && soloAudio === candidatos.length) {
    // AQUI ESTABA EL «no es un vídeo». Y era verdad, pero quien pegó el enlace
    // ve una publicación normal en su TikTok. El error solo queda para cuando
    // de verdad no hay ni vídeo ni fotos.
    throw new Error('eso no es un vídeo: el enlace solo trae la canción (suele pasar con las publicaciones de fotos)');
  }
  if (ultimoError) {
    // LA API DIO EL ENLACE Y LO QUE FALLO FUE BAJARLO, que son dos problemas
    // distintos: el primero se arregla cambiando de servicio y el segundo no
    // —los bytes vienen del CDN de la plataforma a NUESTRA maquina— asi que
    // confundirlos manda a cambiar lo que funciona.
    throw new Error(`la API dio el enlace pero no pude bajarlo: ${ultimoError.message}`);
  }
  return null;
}

// ─── EL AUDIO, QUE LLEGABA CASI MUDO ────────────────────────────────────────
//
// El dueño: «los vídeos salen con volumen muy bajo». Medido sobre uno real:
//
//   antes   mean -24.2 dB   ·   audio HE-AACv2 a 32 kb/s
//   después mean -15.3 dB   ·   audio AAC-LC  a 128 kb/s
//
// Son dos problemas a la vez, y por eso se notaba tanto:
//
//   1. VIENE BAJO DE ORIGEN. Una media de -24 dB es muy poco; lo normal en
//      contenido nivelado ronda -16. Y queda margen: el pico estaba en -10.9 dB,
//      o sea once decibelios sin usar hasta el techo.
//   2. VIENE EN HE-AACv2, que es AAC comprimido a lo bestia con estéreo
//      paramétrico. Muchos reproductores no lo decodifican entero y se quedan
//      con el núcleo, que suena más flojo y más apagado todavía.
//
// Se arregla lo mismo con las dos: reencodar SOLO el audio a AAC normal y
// nivelarlo. El vídeo se copia tal cual (`-c:v copy`), o sea que no se toca ni
// un fotograma y el coste es el de una pista de audio de veinte segundos: 1,4 s
// aquí, unos pocos en la VPS.
//
// SE NIVELA, NO SE SUBE EL VOLUMEN A PELO. `volume=+9dB` revienta el pico de un
// vídeo que ya venga alto. `loudnorm` es la norma EBU R128: apunta a una
// sonoridad concreta y trae limitador, así que sube lo flojo, baja lo que se
// pase y nada satura. El objetivo -14 LUFS es el que usan las plataformas de
// streaming.
//
// Y SI FALLA, SE MANDA EL ORIGINAL. Un vídeo bajo de volumen es mucho mejor que
// ningún vídeo: esto es una mejora, no un requisito.
// SE MIDE Y SE SUBE LO JUSTO. Nada de filtros dinamicos.
//
// La primera version usaba `loudnorm` (norma EBU R128) y, para los clips
// cortos, `dynaudnorm`. Sonaba PEOR que el original, y el dueño lo noto a la
// primera. Los dos son filtros DINAMICOS: no suben el volumen, comprimen el
// rango. Sobre musica —que es el noventa por ciento de TikTok— eso se oye como
// bombeo, y sobre material ya comprimido como el de estas webs, peor todavia.
// Y `loudnorm` en pasada unica encima necesita varios segundos para medir: por
// debajo devuelve basura sin avisar (un clip de 2 s salia a -50 dB).
//
// Lo que hace falta aqui no es comprimir: es SUBIR. El audio de TikTok viene
// bajo pero intacto, con el pico a -10.9 dB, o sea con once decibelios de sitio
// libre hasta el techo. Se mide el pico, se sube justo hasta dejar 1 dB de
// margen, y ya. Ganancia pura: ni comprime, ni bombea, ni toca la dinamica.
//
//   medir    58 ms   (solo el audio, el video ni se decodifica)
//   aplicar 374 ms   (contra 1400 ms de loudnorm)
//   media   -24.2 dB -> -14.3 dB   ·   pico -10.9 dB -> -1.3 dB
//
// Y funciona con CUALQUIER duracion, asi que desaparece el caso raro de los
// clips cortos y el ffprobe que hacia falta para detectarlos.
const MARGEN_DB = 1;       // lo que se deja libre hasta el techo
const GANANCIA_MAXIMA = 20; // en un clip casi mudo, subir mas es subir el ruido

// LA SONORIDAD, QUE ES LO QUE OYE EL OIDO, y no el pico.
//
// El dueño: «suena mas bajo en WhatsApp que en TikTok». Medido, tenia razon y la
// explicacion no es el fichero:
//
//   reel de Instagram  -14.5 LUFS   el bot NO lo toca, ya venia a nivel
//   TikTok             -23.4 LUFS   el bot le sube 9.9 y lo deja en -13.5
//
// Los dos acaban donde emiten Spotify y YouTube. Lo que pasa es que la app de
// TikTok normaliza al reproducir y WhatsApp no: el fichero es el mismo, quien
// cambia es el reproductor.
//
// Mirar solo el pico tiene un agujero: un audio con el pico ya arriba pero
// flojo de media no recibe nada, por mucho que suene bajo. Asi que se mira
// tambien la sonoridad y se coge la ganancia MENOR de las dos. Con EXTRA en 0
// —lo de serie— el resultado es identico al de antes, porque el pico manda
// siempre; lo que anyade es no pasarse cuando el pico engaña.
const OBJETIVO_LUFS = -11;

// SUBIR MAS QUE ESO YA ES COMPRIMIR, y comprimir es lo que sonaba mal. Aqui se
// dice CUANTOS decibelios de compresion se aceptan, y de serie son cero: el
// audio sale con ganancia pura y nada mas. Medido, tres decibelios de mas
// cuestan alrededor de uno de rango dinamico, que es poco y se nota bastante.
// Es decision del dueño, asi que es un numero del .env y no una constante.
const EXTRA_DB = (() => {
  const n = Number(String(process.env.REDES_AUDIO_EXTRA || '0').replace(',', '.'));
  return Number.isFinite(n) ? Math.max(0, Math.min(6, n)) : 0;
})();

// ─── EL MEJOR VÍDEO QUE WHATSAPP SEPA REPRODUCIR ────────────────────────────
//
// El dueño: «se deben enviar lo más HD posible». Y sí, hay HD: en TikTok el
// mismo enlace tiene dos vídeos, y medidos uno al lado del otro no se parecen:
//
//   normal  576x1024   H.264   1,1 MB
//   HD     1080x1920   HEVC    1,5 MB
//
// Pero el HD viene en HEVC (H.265), y eso NO es intercambiable: WhatsApp
// reproduce H.264 en todas partes y el HEVC se le atraganta según el teléfono.
// Un vídeo de 1080 que a media docena del grupo no se les abre es peor que uno
// de 576 que ve todo el mundo.
//
// Así que se pide el mejor, se mira QUÉ llegó, y si es HEVC se coge el
// siguiente. Recodificar no es opción: pasar 1080x1920 a H.264 en el único core
// de la VPS son decenas de segundos con alguien esperando.
//
// Y SE MIRA TAMBIÉN QUE HAYA VÍDEO, que es el caso que se escapó. Una
// publicación de FOTOS de TikTok tiene enlace de vídeo igual, pero lo que hay
// detrás es la canción: un MP3 de 210 KB. El bot lo guardaba con extensión
// `.mp4` y lo mandaba tan tranquilo, y WhatsApp contestaba «something is wrong
// with the video file» — con razón, porque no era un vídeo.
// ─── UN GIF SIN MINIATURA NI TAMAÑO NO SE DIBUJA ────────────────────────────
//
// Y ESTO ES LO QUE HACIA QUE *!x* BAJARA EL GIF Y EN EL GRUPO NO PASARA NADA.
//
// El bot manda `jpegThumbnail: null` a proposito en todo lo que baja de redes:
// lo que dispara el ffmpeg interno de Baileys es `undefined`, y ese proceso de
// mas en el unico core de la VPS es lo que hacia que subir 13 KB tardara 1699
// ms. Para un video corriente eso no se nota: llega, se descarga y se ve.
//
// Pero mirando Baileys (Utils/messages.js:135) resulta que la miniatura y el
// TAMAÑO salen de la misma puerta:
//
//     requiresThumbnailComputation = typeof uploadData['jpegThumbnail'] === 'undefined'
//     ...
//     if (!uploadData.width && originalImageDimensions) { width = ...; height = ... }
//
// O sea que al pasar `null` se salta las dos cosas, y el mensaje sale sin ancho
// ni alto. Un video normal se dibuja igual —tiene su boton de play y su
// burbuja—, pero un `gifPlayback` se pinta EN LINEA y en bucle: sin relacion de
// aspecto no hay burbuja que dibujar.
//
// Los otros dos sitios del bot que mandan gif —*!acciones* y *!tovid*— pasan su
// propia miniatura hecha a mano, y por eso funcionan. Este era el unico que no.
//
// Asi que se hace igual: un fotograma con ffmpeg, y el tamaño del propio
// analisis que ya se hacia. Un gif son setenta kilobytes, asi que es barato. Y
// si falla, se manda sin ella: una miniatura no vale un comando roto.
//
// (21 nov) Y ya no es solo cosa de los gif: todo lo que manda el bot lleva su
// miniatura, su tamaño y su duracion, y salen del mismo ffmpeg que analiza el
// fichero (utils/miniatura.js, y analizarMedio aqui abajo).
// ─── Y ADEMAS SE REHACE, CON LA RECETA QUE YA FUNCIONA ──────────────────────
//
// Con la miniatura y el tamaño puestos, el gif POR FIN se dibujaba... y seguia
// sin poder bajarse: el dueño le daba a descargar, luego a reproducir, y volvia
// el boton de descarga. El fichero era correcto —faststart, H.264, yuv420p, 4,7
// segundos, los 72.286 bytes que enseñaba la burbuja— asi que lo que no le
// gustaba a WhatsApp no era nada que se viera desde fuera.
//
// En vez de seguir adivinando que campo del contenedor le sienta mal, se hace
// lo unico que hay probado EN ESTE MISMO BOT: la receta de *!acciones*, cuyos
// gif llevan meses reproduciendose en el grupo. Reencoda y de paso normaliza
// todo lo que X mete en sus `tweet_video` y aqui no se ve.
//
// Cuesta un ffmpeg sobre un fichero de setenta kilobytes —medido: menos de
// medio segundo— y solo lo pagan los gif. Si falla, se manda el original: es
// exactamente lo que habia antes y no puede quedar peor.
//
// `-an` porque un gif no suena, y es lo que lo separa de un video en el envio.
// ─── Y NO SE TOCA NI UN FOTOGRAMA NI SE ENCOGE SIN MOTIVO ──────────────────
//
// La receta de *!acciones* venia con dos cosas que alli SI tienen sentido y
// aqui no: encoger a 400 px y `crf 28`. En las acciones el gif se guarda en la
// despensa y se manda cien veces, asi que cada kilobyte cuenta. Aqui se manda
// una vez y se tira.
//
// El dueño lo noto en cuanto funciono: «van a menos FPS que el original». Los
// fotogramas NO se pierden —medido: 47 de 47 en el suyo, y 90 de 90, 150 de
// 150 y 72 de 72 en clips de 30, 50 y 24 fps— pero un `crf 28` con `preset
// veryfast` embarra el movimiento, y eso se ve como tirones.
//
// Medido sobre su gif:
//
//   veryfast crf 28 (lo de antes)    68 KB     66 ms
//   medium   crf 23 (esto)           92 KB    125 ms
//
// Sesenta milisegundos mas y veinte kilobytes en un fichero que se manda una
// vez. Y el tope de ancho pasa de 400 a 720: un gif de 640 se estaba quedando
// en 400 por una razon que aqui no existe.
const GIF_COMPACTO = ["scale='min(400,iw)':-2", '-crf', '28', '-preset', 'veryfast'];
const GIF_FIEL = ["scale='min(720,iw)':-2", '-crf', '23', '-preset', 'medium'];

function rehacerGif(entrada, salida, [escala, ...resto]) {
  return new Promise((resolve, reject) => {
    const ff = spawnSuave(ffmpegPath, ['-y', '-i', entrada,
      '-movflags', 'faststart', '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
      '-vf', escala, ...resto, '-an', salida]);
    const mata = setTimeout(() => { try { ff.kill('SIGKILL'); } catch {} reject(new Error('tiempo agotado')); }, 60000);
    ff.on('error', (e) => { clearTimeout(mata); reject(e); });
    ff.on('close', (c) => { clearTimeout(mata); c === 0 ? resolve() : reject(new Error(`ffmpeg ${c}`)); });
  });
}

async function prepararGif(fichero) {
  const salida = path.join(TEMP_DIR, `gif_${Date.now()}_${Math.random().toString(36).slice(2)}.mp4`);
  try {
    await rehacerGif(fichero, salida, GIF_FIEL);
    let { size } = await fs.stat(salida);
    if (size < 1024) throw new Error('lo que salió está vacío');

    // Y SI SE PASA DE LO QUE ACEPTA WHATSAPP, la compacta. Un gif de X no
    // llega ahi ni de lejos, pero mandar un fichero que no se puede enviar es
    // peor que mandarlo con menos calidad.
    if (size > TOPE_WHATSAPP) {
      logger.info(`redes: el gif fiel pesa ${Math.round(size / 1048576)} MB; lo comprimo`);
      await rehacerGif(fichero, salida, GIF_COMPACTO);
      ({ size } = await fs.stat(salida));
      if (size < 1024) throw new Error('lo que salió está vacío');
    }

    await fs.remove(fichero).catch(() => {});
    return salida;
  } catch (e) {
    logger.info(`redes: no pude rehacer el gif (${String(e.message).slice(0, 50)}); va el original`);
    await fs.remove(salida).catch(() => {});
    return fichero;
  }
}

async function datosDeGif(fichero) {
  // Un solo ffmpeg para la miniatura, el tamaño y la duracion, el mismo que
  // usa todo lo que manda el bot (utils/miniatura.js, 21 nov). Antes eran
  // dos: el analisis y otro aparte para la miniatura.
  const v = await miniatura.deVideo(fichero, {}, { topeMs: 8000 });
  const medio = { ancho: v.width, alto: v.height, segundos: v.seconds };
  const thumb = v.jpegThumbnail || null;
  if (!thumb) logger.info('redes: sin miniatura para el gif');
  // La DURACION tambien va al mensaje. Baileys solo la calcula para el audio
  // (Utils/messages.js:134), asi que un video sale siempre con `seconds` vacio.
  // A uno normal le da igual —tiene su boton de play— pero un gif se pinta en
  // linea y en bucle, y sin saber cuanto dura no hay bucle que montar.
  return {
    thumb,
    ancho: medio.ancho || null,
    alto: medio.alto || null,
    segundos: medio.segundos || null,
  };
}

// UN GIF ES UN VIDEO QUE NO SUENA, y eso es todo lo que lo distingue.
//
// X sirve los GIF como MP4 sin pista de audio —igual que hace su propia app, y
// por eso alli se ven en bucle y sin controles—. La extension no vale para
// separarlos: un .mp4 es un .mp4 en los dos casos.
//
// Vive fuera de `traer` para que se pueda probar contra ficheros de verdad en
// vez de mirando el codigo fuente.
function esAnimado(medio) {
  return Boolean(medio && medio.probado && !medio.audio);
}

// CON LA MINIATURA DE PASO, Y UNA VEZ POR FICHERO (21 nov). Esto era un
// ffmpeg con `-t 0 -f null` solo para leer lo que dice al abrir la entrada. Lo
// hace ahora utils/miniatura.js, que en la misma llamada saca la miniatura del
// mensaje y cuesta menos (57 frente a 74 ms en un MP4 de 12 s), y que guarda lo
// sondeado por fichero: el mismo video se analizaba dos, tres y cuatro veces
// por el camino y ahora una. Lo que se lee de la salida es lo mismo de antes.
async function analizarMedio(fichero) {
  const r = await miniatura.sondear(fichero, { topeMs: 20000 });
  if (!r) return { probado: false, video: null, audio: false };
  const texto = r.info || '';
  // Sin ninguna linea de Stream no es que no haya video: es que ffmpeg no
  // pudo leer el fichero, y eso es otra cosa.
  const probado = /Stream #\d+:\d+/.test(texto);
  const m = /Stream #\d+:\d+.*: Video: (\w+)/.exec(texto);
  // Y EL TAMAÑO. Hace falta para los gif: ver la nota de datosDeGif.
  const d = /Stream #\d+:\d+.*: Video: [^\n]*?[ ,](\d{2,5})x(\d{2,5})/.exec(texto);
  const dur = /Duration: (\d+):(\d\d):(\d\d)\.(\d+)/.exec(texto);
  // LA ETIQUETA DEL HEVC Y LOS FOTOGRAMAS. Los dos hacen falta para mandar
  // el HEVC tal cual: el iPhone solo abre el que va etiquetado `hvc1`, y
  // lo que cuesta recodificar depende de cuantos fotogramas hay que hacer.
  const etiqueta = /Stream #\d+:\d+.*: Video: \w+[^\n]*?\((\w{4}) \/ 0x[0-9a-f]+\)/i.exec(texto);
  const fps = /Stream #\d+:\d+.*: Video: [^\n]*?, ([\d.]+) fps/.exec(texto);
  return {
    probado,
    video: m ? m[1].toLowerCase() : null,
    etiqueta: etiqueta ? etiqueta[1].toLowerCase() : null,
    fps: fps ? Number(fps[1]) : null,
    audio: /: Audio: /.test(texto),
    ancho: d ? Number(d[1]) : null,
    alto: d ? Number(d[2]) : null,
    segundos: dur
      ? Math.max(1, Math.round(Number(dur[1]) * 3600 + Number(dur[2]) * 60 + Number(dur[3]) + Number(`0.${dur[4]}`)))
      : null,
  };
}

// ─── EL HEVC VA TAL CUAL, Y ESO ES LO QUE ARREGLA LA ESPERA ─────────────────
//
// El dueño (12 oct): un *!tt* de 1:57 tardaba tanto que no sabia si el bot se
// habia colgado, y pidio los videos «lo menos comprimidos posible» y «lo menos
// pesados posible». Lo de convertir el HEVC a H.264 fallaba en las tres cosas a
// la vez. Medido en UN nucleo, con verticales 1080 en HEVC como los de TikTok:
//
//              tarda      el fichero              se parece al original
//    30 s      37 s       4,2 MB -> 7,6 MB        SSIM 0,990
//    60 s      63 s       7,2 MB -> 11,6 MB       SSIM 0,990
//    90 s      91 s      11,2 MB -> 14,0 MB       SSIM 0,986
//   117 s     115 s      14,8 MB -> 14,7 MB       SSIM 0,976
//
// O sea: un segundo de CPU por segundo de video —dos minutos para el suyo—,
// hasta un 80 % mas pesado, y peor que lo que manda TikTok. El HEVC gasta la
// mitad de bits que el H.264 para lo mismo: pasarlo a H.264 sin engordarlo es
// apretarlo, y es lo que le pasaba al de 1:57, que salia del mismo peso y con
// la peor nota de la tabla.
//
// Tal cual cuesta 0,2 s y no pierde nada: se cambia la caja (la etiqueta `hvc1`
// que pide el iPhone y el indice al principio) y los fotogramas son los mismos,
// byte a byte. Los moviles de hoy lo abren todos: el iPhone desde el 6s y
// Android lleva decodificador de HEVC en el sistema desde la version 5.
//
// SI ALGUIEN NO PUEDE ABRIRLOS —un movil muy viejo, o WhatsApp Web en un
// ordenador sin HEVC—, REDES_HEVC=0 en el .env vuelve a convertirlos, con lo que
// tarda y lo que pesa. AV1 y VP9 se convierten siempre: esos no los abre la
// mayoria de los iPhone.
function hevcTalCual() {
  return !/^(0|no|false|off)$/i.test(String(process.env.REDES_HEVC || '').trim());
}
const REPRODUCE_BIEN = (codec) => !codec
  || (['hevc', 'h265'].includes(codec) ? hevcTalCual() : !['av1', 'vp9'].includes(codec));

// Pico Y sonoridad, del propio ffmpeg y en UNA pasada. `-vn` es lo que lo hace
// barato: sin eso decodifica el video entero para no mirarlo.
//
// CON `ebur128`, NO CON `loudnorm`. Los dos miden lo mismo —la norma EBU R128,
// con el pico verdadero sobremuestreado— y dan los mismos numeros: medido sobre
// un video de 1:57, -31,6 LUFS y -1,5 dB de pico con los dos. Pero `loudnorm`
// esta hecho para CORREGIR, y medir con el cuesta como corregir: 3,5 s en un
// nucleo contra 0,9 s. Son dos segundos y medio de espera en cada video largo
// para obtener la misma cifra.
//
// `framelog=verbose` manda la linea de cada fotograma de audio (diez por
// segundo) a un nivel de log que no se imprime; el resumen del final si sale.
// Y vale con el ffmpeg empaquetado de 2018, que es el que hay donde no hay otro.
function medirAudio(fichero) {
  return new Promise((resolve) => {
    const proc = spawnSuave(ffmpegPath, ['-hide_banner', '-nostats', '-i', fichero, '-vn',
      '-af', 'ebur128=peak=true:framelog=verbose', '-f', 'null', '-']);
    let texto = '';
    const matar = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} }, 60000);
    proc.stderr?.on('data', (d) => { texto += d.toString(); });
    proc.on('error', () => { clearTimeout(matar); resolve(null); });
    proc.on('close', () => {
      clearTimeout(matar);
      const resumen = texto.slice(texto.lastIndexOf('Summary:'));
      const i = /Integrated loudness:\s+I:\s+(-?[\d.]+|-inf) LUFS/.exec(resumen);
      const p = /True peak:\s+Peak:\s+(-?[\d.]+|-inf) dBFS/.exec(resumen);
      if (!i || !p) return resolve(null);
      const lufs = Number(i[1]);
      const pico = Number(p[1]);
      // Un silencio absoluto sale con el pico en -inf y la sonoridad en -70,
      // que es el suelo de la norma: no hay nada que subir.
      if (!Number.isFinite(lufs) || !Number.isFinite(pico) || lufs <= -70) return resolve(null);
      resolve({ lufs, pico });
    });
  });
}

function subirAudio(entrada, ganancia, conLimitador = false) {
  const salida = entrada.replace(/\.mp4$/i, '') + `_n${Math.random().toString(36).slice(2, 6)}.mp4`;
  return new Promise((resolve) => {
    const proc = spawnSuave(ffmpegPath, [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-i', entrada,
      '-c:v', 'copy',
      // El limitador SOLO cuando se pide subir por encima de lo que aguanta el
      // pico. Sin el, eso saldria distorsionado; con el, se comen los picos y
      // nada mas. Si EXTRA_DB es 0 —lo de serie— esto no se usa nunca.
      //
      // `level=disabled` NO es opcional. Por defecto `alimiter` RENORMALIZA la
      // salida hasta su propio techo, o sea que despues de recortar vuelve a
      // subir: medido, dejaba el pico real en +0.8 dB, que es distorsion. Con
      // esa opcion se queda en -0.1 y el rango dinamico apenas se mueve.
      '-af', conLimitador ? `volume=${ganancia}dB,alimiter=limit=0.85:level=disabled:attack=5:release=250` : `volume=${ganancia}dB`,
      // 128k: la fuente viene en HE-AACv2 a 32-64 kb/s —un formato que muchos
      // reproductores decodifican a medias y suena apagado— asi que pasarla a
      // AAC normal a 128 es transparente de sobra. Estaba en 192 y engordaba el
      // fichero el doble sin que nadie oyera la diferencia, y el tamaño aqui
      // importa: el tope de WhatsApp son 16 MB.
      '-c:a', 'aac', '-b:a', '128k', '-ar', '44100',
      '-movflags', '+faststart',
      salida,
    ]);
    let error = '';
    const matar = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} }, 60000);
    proc.stderr?.on('data', (d) => { error += d.toString(); });
    proc.on('error', () => { clearTimeout(matar); resolve(null); });
    proc.on('close', async (codigo) => {
      clearTimeout(matar);
      if (codigo !== 0) {
        if (error && !/does not contain any stream/i.test(error)) {
          logger.warn(`redes: no pude subir el audio: ${error.trim().split('\n').pop()?.slice(0, 90)}`);
        }
        await fs.remove(salida).catch(() => {});
        return resolve(null);
      }
      const { size } = await fs.stat(salida).catch(() => ({ size: 0 }));
      if (size < 1024) { await fs.remove(salida).catch(() => {}); return resolve(null); }
      resolve(salida);
    });
  });
}

// El semáforo es el MISMO que usan los stickers, *!toimg* y *!ttp*, y en la VPS
// tiene una sola plaza porque tiene un solo core. Se coge aquí para que nivelar
// el audio de un TikTok no se ejecute encima del sticker de otro.
// ─── QUE QUEPA, Y SI CABE, QUE NO SE TOQUE ───────────────────────────────────
//
// Lo pidio el dueño asi: calidad maxima, lo menos comprimido y lo menos pesado
// posible. La copia que manda la red es las tres cosas a la vez —cualquier
// recodificado le quita calidad y casi siempre le añade peso— asi que la regla
// es tocarla lo menos posible:
//
//   · Si cabe en los 16 MB y es H.264 o HEVC, va tal cual. Al HEVC solo se le
//     cambia la caja (la etiqueta `hvc1` que pide el iPhone), que son 0,2 s y
//     los mismos fotogramas. Es el caso de casi todo lo que se pide.
//   · Si viene en AV1 o VP9 —o en HEVC con REDES_HEVC=0—, se pasa a H.264.
//   · Si pesa mas de lo que WhatsApp deja mandar, se le pone techo de bitrate
//     calculado a partir de la duracion para que caiga por debajo por
//     construccion, en vez de probar y repetir.
//
// AL APRETAR, LA RESOLUCION SOLO BAJA CUANDO SUBIRLA NO SE VE. Con bits de
// sobra, un 1080 recomprimido se ve mejor que un 720. Con pocos, no: medido
// contra el original, un vertical de 90 s apretado a 16 MB sale igual en 1080
// que en 720 (SSIM 0,986 los dos), y el de 720 pesa 3,3 MB menos y tarda un
// 37 % menos. A esos bits por segundo el 1080 no tiene con que pintar el
// detalle que promete. Por eso baja solo por debajo de TECHO_1080_KBPS, que es
// mas o menos a partir del minuto y cuarto de video.
//
// CRF 23 manda y el techo solo muerde cuando el CRF no basta. Asi un video
// corto sale practicamente igual que la fuente, y uno largo se aprieta lo justo.
const TECHO_1080_KBPS = 1500;
const LADO_CORTO_APRETADO = 720;

function techoDeBitrate(segundos) {
  // 92 % del tope para dejar sitio a la cabecera y al audio; el audio va aparte.
  const bitsDisponibles = TOPE_WHATSAPP * 8 * 0.92;
  const kbps = Math.floor(bitsDisponibles / Math.max(1, segundos) / 1000) - 128;
  // Suelo y techo: por debajo de 600 kbps no merece la pena mandarlo, y por
  // encima de 8.000 el CRF ya manda solo.
  return Math.max(600, Math.min(8000, kbps));
}

// LO QUE CUESTA RECODIFICAR, para decirle a quien espera cuanto le queda.
//
// Medido en un nucleo con el `veryfast` de abajo, sobre verticales 1080 en
// HEVC de 30, 60, 90 y 117 s: a 1080 sale a algo mas de un segundo de CPU por
// segundo de video (37, 63, 91 y 115 s), y encogido a 720 a unos 0,65 (57 s el
// de 90, 76 el de 117). Leer cuesta poco (0,22 por los pixeles de entrada) y
// escribir casi todo (0,95 por los de salida). Es una estimacion, no un reloj:
// sirve para que el aviso diga «quedan unos 70 s» y no deje a nadie a ciegas.
// En una maquina con mas nucleos tarda menos y el aviso se borra antes.
const PIXELES_1080 = 1080 * 1920;
function salidaDe(medio) {
  const ancho = medio?.ancho || 1080;
  const alto = medio?.alto || 1920;
  const corto = Math.min(ancho, alto);
  const kbps = techoDeBitrate(medio?.segundos || 30);
  // Ver la nota de TECHO_1080_KBPS: con pocos bits, el 1080 no se ve.
  const encoger = kbps < TECHO_1080_KBPS && corto > LADO_CORTO_APRETADO;
  const factor = encoger ? LADO_CORTO_APRETADO / corto : 1;
  return { kbps, encoger, ancho, alto, pixelesSalida: ancho * alto * factor * factor };
}
function segundosDeRecodificar(medio) {
  if (!medio?.segundos) return null;
  const { ancho, alto, pixelesSalida } = salidaDe(medio);
  const fotogramas = medio.segundos * ((medio.fps > 0 && medio.fps <= 120) ? medio.fps / 30 : 1);
  return Math.round(fotogramas * (0.22 * (ancho * alto) / PIXELES_1080 + 0.95 * pixelesSalida / PIXELES_1080));
}

// CAMBIAR LA CAJA SIN TOCAR LO DE DENTRO. El HEVC con etiqueta `hev1` lleva
// las cabeceras del decodificador metidas en el video, y el reproductor del
// iPhone no lo abre; con `hvc1` las lleva en la caja y si. Es el mismo video,
// fotograma a fotograma: ffmpeg copia los bytes y reescribe el contenedor.
// De paso el indice va al principio (`faststart`).
function aHvc1(fichero) {
  const salida = fichero.replace(/\.mp4$/i, '') + `_h${Math.random().toString(36).slice(2, 6)}.mp4`;
  return new Promise((resolve) => {
    const proc = spawnSuave(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-y',
      '-i', fichero, '-map', '0', '-c', 'copy', '-tag:v', 'hvc1', '-movflags', '+faststart', salida]);
    const matar = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} }, 60000);
    proc.on('error', () => { clearTimeout(matar); resolve(null); });
    proc.on('close', async (c) => {
      clearTimeout(matar);
      const { size } = await fs.stat(salida).catch(() => ({ size: 0 }));
      if (c !== 0 || size < 1024) { await fs.remove(salida).catch(() => {}); return resolve(null); }
      resolve(salida);
    });
  });
}

async function ajustarParaWhatsApp(fichero, avisar = null) {
  if (!/\.mp4$/i.test(fichero)) return fichero;
  let datos = null;
  try { datos = await analizarMedio(fichero); } catch { return fichero; }
  if (!datos || !datos.probado) return fichero;

  let peso = 0;
  try { peso = (await fs.stat(fichero)).size; } catch { return fichero; }

  const codecRaro = !REPRODUCE_BIEN(datos.video);
  const noCabe = peso > TOPE_WHATSAPP;
  if (!codecRaro && !noCabe) {
    // Cabe y se abre: va tal cual. Si es un HEVC con la etiqueta que el iPhone
    // no abre, se le cambia la caja y nada mas. Si eso fallara, se manda como
    // venia, que es exactamente lo que habria hecho un bot que no mirara.
    if (['hevc', 'h265'].includes(datos.video) && datos.etiqueta !== 'hvc1') {
      const caja = await aHvc1(fichero);
      if (caja) { await fs.remove(fichero).catch(() => {}); return caja; }
    }
    return fichero;
  }

  // Un clip muy largo cuesta mas CPU de la que hay. Se manda como venga: si no
  // cabe, el que llama ya sabe decirlo.
  if (datos.segundos && datos.segundos > MAX_SEGUNDOS_RECODIFICAR) {
    logger.info(`redes: ${datos.segundos}s es demasiado para recodificar en esta maquina; va tal cual`);
    return fichero;
  }

  const { kbps, encoger, ancho, alto } = salidaDe(datos);
  const salida = fichero.replace(/\.mp4$/i, '') + `_q${Math.random().toString(36).slice(2, 6)}.mp4`;
  const motivo = codecRaro ? `${datos.video} no lo abre todo el mundo` : `${Math.round(peso / 1048576)} MB no caben`;
  // El lado corto a 720 y el largo en proporcion, sea vertical o apaisado.
  const escala = encoger ? ['-vf', ancho <= alto ? `scale=${LADO_CORTO_APRETADO}:-2` : `scale=-2:${LADO_CORTO_APRETADO}`] : [];
  // Quien espera tiene que saber que esto va para rato, y cuanto.
  const estimado = segundosDeRecodificar(datos);
  if (avisar) avisar(noCabe ? 'Ajustando el vídeo para que quepa en WhatsApp' : 'Convirtiendo el vídeo para que se abra en todos los móviles', estimado);

  await ffmpegSemaphore.acquire();
  try {
    const hecho = await new Promise((resolve) => {
      const proc = spawnSuave(ffmpegPath, [
        '-hide_banner', '-loglevel', 'error', '-y',
        '-i', fichero,
        ...escala,
        '-c:v', 'libx264',
        // veryfast y no medium: medido en un nucleo, medium tarda 43 s contra
        // 24 s y el resultado pesa lo mismo. En una maquina de un core, ese
        // rato es el grupo entero esperando.
        '-preset', 'veryfast',
        '-crf', '23',
        '-maxrate', `${kbps}k`, '-bufsize', `${kbps * 2}k`,
        '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '128k',
        '-movflags', '+faststart',
        salida,
      ]);
      const matar = setTimeout(() => { try { proc.kill('SIGKILL'); } catch {} }, 240000);
      proc.on('error', () => { clearTimeout(matar); resolve(false); });
      proc.on('close', (c) => { clearTimeout(matar); resolve(c === 0); });
    });
    if (!hecho) { await fs.remove(salida).catch(() => {}); return fichero; }
    const nuevoPeso = (await fs.stat(salida).catch(() => ({ size: Infinity }))).size;
    // Si el arreglo no arregla —sale igual de grande y ademas recodificado— se
    // tira y se devuelve la fuente. Recodificar para empeorar no tiene sentido.
    if (nuevoPeso > TOPE_WHATSAPP && nuevoPeso >= peso) {
      await fs.remove(salida).catch(() => {});
      return fichero;
    }
    logger.info(`redes: recodificado (${motivo}${encoger ? `, a ${LADO_CORTO_APRETADO}p` : ''}): `
      + `${Math.round(peso / 1048576)} MB → ${Math.round(nuevoPeso / 1048576)} MB`);
    await fs.remove(fichero).catch(() => {});
    return salida;
  } catch {
    await fs.remove(salida).catch(() => {});
    return fichero;
  } finally {
    ffmpegSemaphore.release();
  }
}

async function conAudioNivelado(fichero) {
  if (!/\.mp4$/i.test(fichero)) return fichero;
  await ffmpegSemaphore.acquire();
  try {
    const medida = await medirAudio(fichero);
    // Sin pista de audio no hay nada que medir ni que hacer.
    if (!medida) return fichero;
    // Lo que pide la sonoridad, y lo que deja el pico sin distorsionar.
    const porSonoridad = OBJETIVO_LUFS - medida.lufs;
    const porPico = -MARGEN_DB - medida.pico;
    const ganancia = Math.min(GANANCIA_MAXIMA, porSonoridad, porPico + EXTRA_DB);
    // Medio decibelio no lo oye nadie y cuesta un reencodado.
    if (ganancia < 0.5) return fichero;
    const nuevo = await subirAudio(fichero, Math.round(ganancia * 10) / 10, ganancia > porPico);
    if (!nuevo) return fichero;
    // SUBIR EL AUDIO ENGORDA EL FICHERO, y el tope de WhatsApp se miro ANTES de
    // hacerlo. Un video de 15,8 MB pasaba el control y salia de aqui con 16,5:
    // justo el envio que no llega, y por una mejora de sonido. Si se pasa, se
    // queda el original, que cabia.
    const { size } = await fs.stat(nuevo).catch(() => ({ size: 0 }));
    if (size > TOPE_WHATSAPP) {
      logger.info('redes: el audio subido se pasaba del tope de WhatsApp; mando el original');
      await fs.remove(nuevo).catch(() => {});
      return fichero;
    }
    await fs.remove(fichero).catch(() => {});
    return nuevo;
  } catch {
    return fichero;
  } finally {
    ffmpegSemaphore.release();
  }
}

// ── Vía propia de Pinterest: las etiquetas de la página ─────────────────────
//
// ESTO DESMIENTE LO QUE YO MISMO ESCRIBI AQUI. Di por hecho que Pinterest
// bloqueaba al servidor porque un `pin.it` acababa en la portada. Estaba mal por
// dos motivos, y los dos se ven probando con un enlace vivo:
//
//   1. Aquel enlace estaba muerto. Uno bueno redirige perfectamente al pin, y
//      yt-dlp se baja su JSON sin que nadie le cierre la puerta.
//   2. El error de verdad era otro: `No video formats found`. El extractor de
//      Pinterest de yt-dlp solo entiende pines de VIDEO, y la mayoria de los
//      pines son FOTOS. Con una foto no falla la red: falla el extractor.
//
// La pagina del pin trae la direccion del medio en sus propias etiquetas
// `og:`, que es lo que usa cualquier chat para pintar la previsualizacion.
// Funciona para foto y para video, no necesita API ni login, y es lo que
// deberia haber mirado desde el principio.
const UA_MOVIL = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36';

// ─── !pin CON UN NOMBRE, NO CON UN ENLACE ───────────────────────────────────
//
// Lo pidio el dueño despues de que una del grupo, que usa otros bots, dijera:
// «el comando pin es para que pongas pin y el nombre de lo que quieras buscar,
// no el enlace». Y tiene razon en que es lo natural: a Pinterest se va a buscar
// cosas, no a abrir un pin concreto que ya tienes delante.
//
// El enlace SIGUE funcionando. Son dos usos del mismo comando y se distinguen
// solos: si lo que viene detras es una direccion de Pinterest, se trae ese pin;
// si es texto, se busca.
//
// COMO SE BUSCA, Y POR QUE ASI. La via oficial pide credenciales y su endpoint
// interno contesta 403 desde un servidor (probado). La pagina de busqueda
// normal, en cambio, contesta 200 con las imagenes dentro del HTML: setenta y
// cinco direcciones utiles en una sola peticion, sin clave y sin sesion. Es la
// misma via que ya usa `porPinterest` para un pin suelto, con la misma cabecera
// de movil.
//
// LA MISMA IMAGEN SALE HASTA EN CUATRO TAMAÑOS —originals, 736x, 564x, 474x—
// asi que se agrupan por su huella (el nombre del fichero, que es el mismo en
// todas) y de cada pin se guarda LA MEJOR que aparezca. Sin agrupar, una
// busqueda de cuarenta pines parecia de ciento sesenta y la mitad de las veces
// salia la miniatura.
//
// Las fotos de perfil quedan fuera solas: las suyas llevan `_RS` en el tamaño
// (`75x75_RS`) y el patron no lo acepta.
// Las dos direcciones van en un objeto y no en dos constantes sueltas para que
// el validador pueda apuntarlas a un servidor de mentira y comprobar de cual de
// las dos sale el resultado. Sin eso, el arreglo entero —pedirle los resultados
// al buscador en vez de leer la pagina— se puede deshacer sin que nada falle.
const PIN = {
  pagina: 'https://www.pinterest.com/search/pins/?rs=typed&q=',
  recurso: 'https://www.pinterest.com/resource/BaseSearchResource/get/',
};
// Para el buscador de verdad hace falta parecer un navegador de escritorio: con
// el de movil, Pinterest sirve la pagina ligera y su endpoint contesta 403.
const UA_ESCRITORIO = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const MAX_RESULTADOS = 24;
const RX_PIN = /https:\/\/i\.pinimg\.com\/(originals|\d{2,4}x\d{0,4})\/((?:[0-9a-f]{2}\/){3}[0-9a-f]{16,})\.(jpg|jpeg|png|webp)/gi;
// EL TAMAÑO SE PIDE, NO SE ACEPTA EL QUE VENGA.
//
// La primera version se quedaba con la mejor direccion que apareciera en el
// HTML, y eso daba fotos de 60x60: en la pagina de resultados muchos pines solo
// salen como miniatura. Probado con tres busquedas, dos devolvieron 2 KB.
//
// Pero el tamaño es parte de la RUTA y el resto no cambia, asi que la miniatura
// de un pin dice tambien donde esta el original. Comprobado con el mismo pin:
//
//   originals  141.639 bytes        564x   44.397
//   736x        68.286              474x   33.328
//   60x60        1.620
//
// Asi que de cada pin se guarda su huella y se prueban los tamaños de mayor a
// menor. El primero que baje, ese se manda.
const CALIDAD = ['originals', '736x', '564x', '474x'];
const MAX_PINES = 40;
const INTENTOS_PIN = 6;
const LARGO_BUSQUEDA = 80;

// Palabras que no distinguen una búsqueda de otra. Si entran al marcador,
// «sticker racista Argentina» y «meme de la Argentina» empatan en «de» y
// «la», y el pin genérico sube sin haber dicho sticker ni racista.
const STOP_BUSQUEDA = new Set([
  'de', 'la', 'el', 'los', 'las', 'un', 'una', 'uno', 'unos', 'unas',
  'y', 'o', 'del', 'al', 'en', 'con', 'por', 'para', 'the', 'and', 'or',
  'to', 'in', 'on', 'for', 'of', 'an', 'que', 'qué', 'como', 'más', 'mas',
  'muy', 'sin', 'esto', 'esta', 'este', 'ese', 'esa', 'eso', 'lo',
]);
// Lo que escribe el grupo no es lo que escribe Pinterest en el pin: «gatos»
// sale como «cat», «sticker» como «pegatina», «racista» como «racism». Sin
// esto el marcador mira otra lengua y tira el resultado bueno.
const SINONIMOS = {
  gato: ['gatos', 'gatito', 'gatitos', 'michi', 'michis', 'cat', 'cats', 'kitten', 'kitty'],
  gatos: ['gato', 'gatito', 'gatitos', 'cat', 'cats', 'kitten'],
  sticker: ['stickers', 'stiker', 'stikers', 'pegatina', 'pegatinas', 'calco', 'calcos'],
  stickers: ['sticker', 'stiker', 'pegatina', 'pegatinas', 'calco'],
  racista: ['racist', 'racismo', 'racism'],
  racist: ['racista', 'racismo', 'racism'],
  meme: ['memes', 'humor'],
  memes: ['meme'],
  dibujo: ['dibujos', 'drawing', 'drawings'],
  dibujos: ['dibujo', 'drawing'],
  perro: ['perros', 'dog', 'dogs', 'puppy'],
  perros: ['perro', 'dog', 'dogs'],
};

// Saca de la pagina de resultados un pin por huella, con sus tamaños a probar.
function pinesDe(html) {
  const texto = String(html);
  const pines = new Map();   // huella -> { huella, candidatos: [] }
  for (const m of texto.matchAll(RX_PIN)) {
    const [, , ruta, ext] = m;
    if (pines.has(ruta)) continue;
    // LO QUE ESTA DENTRO DE UN `url(...)` NO ES UN RESULTADO, ES DECORACION.
    //
    // El icono de Instagram vive en una regla de CSS de la propia pagina
    // —`:root{--instagram-background-url:url(https://i.pinimg.com/originals/…)}`—
    // y como estaba antes que cualquier pin, era el primero de la lista. En el
    // grupo salio tal cual: un cuadro con el degradado rosa y naranja como
    // respuesta a una busqueda.
    const antes = texto.slice(Math.max(0, m.index - 5), m.index);
    if (antes.includes('url(')) continue;
    if (pines.size >= MAX_PINES) break;
    pines.set(ruta, {
      huella: ruta,
      candidatos: CALIDAD.map((t) => `https://i.pinimg.com/${t}/${ruta}.${ext}`),
    });
  }
  return [...pines.values()];
}

// ─── DE DONDE SALEN LOS RESULTADOS DE VERDAD ────────────────────────────────
//
// LA PRIMERA VERSION LEIA LA PAGINA A PELO Y DEVOLVIA CUALQUIER COSA. El dueño:
// «busco /pin sticker racista Argentina y me envía cosas random».
//
// Y no era que la pagina trajera otra busqueda. Medido: cuatro busquedas muy
// distintas comparten UNA sola imagen, asi que el contenido si es de cada
// consulta. El problema es con QUE viene mezclado. A una visita anonima
// Pinterest le rellena la pagina con contenido generico y personalizado de
// relleno, y eso entra revuelto con los resultados: de las seis primeras
// imagenes de «gatos», tres eran fotos de uñas. Ademas, la primera de todas no
// era ni un resultado — era el icono de Instagram, metido en una regla de CSS.
//
// Como el bot elegia una al azar entre cuarenta, la mitad de las veces salia
// del relleno. Y con una busqueda concreta —donde los resultados buenos son
// pocos— casi siempre.
//
// LO QUE SI DEVUELVE LOS RESULTADOS es el mismo endpoint que usa la web cuando
// haces scroll. Contesta 403 a secas, y por eso lo descarte la primera vez.
// Pero no pide cuenta: pide lo que pediria un navegador. Se visita la pagina,
// se recogen sus cookies —ahi viene el csrftoken— y con ellas el endpoint
// contesta 200 con los resultados ORDENADOS por relevancia y sin una sola
// imagen de relleno. Comprobado con tres busquedas: «gatos» devuelve gatos,
// «arquitectura brutalista» devuelve edificios, y la que no funcionaba devuelve
// lo que se le pidio.
//
// La pagina se descarga igual, asi que no cuesta una peticion de mas: la
// primera visita hace falta para las cookies, y su HTML se guarda como
// respaldo por si el endpoint deja de contestar algun dia.
function huellaDe(url) {
  const m = /\/(?:originals|\d{2,4}x\d{0,4})\/((?:[0-9a-f]{2}\/){3}[0-9a-f]{16,})\./i.exec(String(url));
  return m ? m[1] : String(url);
}

function normalizarBusqueda(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function tokensDe(s) {
  return normalizarBusqueda(s).split(/\s+/).filter((t) => t.length >= 3 && !STOP_BUSQUEDA.has(t));
}

function raizDe(t) {
  let r = String(t || '');
  if (r.length >= 6 && /(aciones|acion|ciones|cion)$/.test(r)) r = r.replace(/(aciones|acion|ciones|cion)$/, '');
  else if (r.length >= 5 && /(amente|mente)$/.test(r)) r = r.replace(/(amente|mente)$/, '');
  else if (r.length >= 5 && /(es|as|os)$/.test(r)) r = r.slice(0, -2);
  else if (r.length >= 4 && r.endsWith('s')) r = r.slice(0, -1);
  if (r.length >= 5 && /[ao]$/.test(r)) r = r.slice(0, -1);
  return r;
}

function variantesDe(tok) {
  const out = new Set([tok]);
  if (tok.endsWith('s') && tok.length > 4) out.add(tok.slice(0, -1));
  else out.add(`${tok}s`);
  const r = raizDe(tok);
  if (r.length >= 4) out.add(r);
  for (const s of SINONIMOS[tok] || []) out.add(s);
  return [...out];
}

// El titulo, el alt automatico y el tablero. Ahi es donde se ve si el pin
// ES lo que se pidio. Las «busquedas relacionadas» van aparte: en un gato
// argentino Pinterest cuelga «Harry Potter» y «Ninjago», y si eso cuenta
// igual que el titulo, una busqueda de Harry Potter saca el gato.
function partesDePin(p) {
  if (!p) return { fuerte: '', extra: '' };
  if (typeof p.texto === 'string' && !p.images) {
    return { fuerte: p.texto, extra: typeof p.extra === 'string' ? p.extra : '' };
  }
  const board = p.board && typeof p.board === 'object' ? p.board : {};
  const join = p.pin_join && typeof p.pin_join === 'object' ? p.pin_join : {};
  const anns = Array.isArray(join.visual_annotation)
    ? join.visual_annotation.filter((x) => typeof x === 'string').join(' ')
    : (typeof join.visual_annotation === 'string' ? join.visual_annotation : '');
  const resumen = p.rich_summary && typeof p.rich_summary === 'object' ? p.rich_summary : {};
  const limpio = (xs) => xs.filter((x) => typeof x === 'string' && x.trim() && x.trim() !== '.').join(' ');
  return {
    fuerte: limpio([
      p.grid_title, p.title, p.description, p.seo_alt_text, p.alt_text,
      p.auto_alt_text, p.closeup_unified_description, p.grid_description, p.seo_title,
      resumen.display_name, resumen.excerpt,
    ]),
    extra: limpio([board.name, anns]),
  };
}

function textoDePin(p) {
  if (!p) return '';
  if (typeof p.texto === 'string') {
    return p.extra ? `${p.texto} ${p.extra}` : p.texto;
  }
  const { fuerte, extra } = partesDePin(p);
  return `${fuerte} ${extra}`.trim();
}

function cubreToken(tok, fuerte, extra) {
  const vars = variantesDe(tok);
  if (vars.some((v) => v.length >= 3 && fuerte.includes(v))) return 'fuerte';
  if (vars.some((v) => v.length >= 3 && extra.includes(v))) return 'extra';
  const r = raizDe(tok);
  if (r.length >= 5) {
    const encaja = (w) => {
      if (w.length < 4) return false;
      const rw = raizDe(w);
      return rw === r || rw.startsWith(r) || r.startsWith(rw);
    };
    if (fuerte.split(' ').some(encaja)) return 'fuerte';
    if (extra.split(' ').some(encaja)) return 'extra';
  }
  return '';
}

function puntuar(consulta, pin, pos = 0) {
  const qTokens = tokensDe(consulta);
  const frase = normalizarBusqueda(consulta);
  const { fuerte: fRaw, extra: eRaw } = partesDePin(pin);
  const fuerte = normalizarBusqueda(fRaw);
  const extra = normalizarBusqueda(eRaw);
  let pts = Math.max(0, 12 - pos);
  let cubiertos = 0;
  if (frase && fuerte.includes(frase)) pts += 80;
  else if (frase && extra.includes(frase)) pts += 25;
  for (const tok of qTokens) {
    const donde = cubreToken(tok, fuerte, extra);
    if (donde === 'fuerte') { pts += 18; cubiertos++; }
    else if (donde === 'extra') { pts += 7; cubiertos++; }
  }
  for (let i = 0; i < qTokens.length - 1; i++) {
    const bi = `${qTokens[i]} ${qTokens[i + 1]}`;
    if (fuerte.includes(bi)) pts += 25;
    else if (extra.includes(bi)) pts += 8;
  }
  if (qTokens.length) pts += Math.round(30 * cubiertos / qTokens.length);
  return { pts, cubiertos, qlen: qTokens.length };
}

// Reordena por lo que el pin DICE, no por el sitio en el que Pinterest lo
// colgó. Medido con «sticker racista Argentina»: el primero del buscador era
// un cartel en una fachada (cero palabras de la consulta) y el sticker
// argentino iba tercero. El bot sorteaba entre los cinco primeros, así que
// cuatro de cada cinco veces salía basura. Ahora el que cubre más palabras
// va primero, y el que no cubre ninguna se cae si hay otros que sí.
function ordenarPines(pines, consulta) {
  if (!Array.isArray(pines) || pines.length <= 1) return pines || [];
  const anotados = pines.map((p, i) => {
    const pos = p.pos != null ? p.pos : i;
    return { pin: p, pos, ...puntuar(consulta, p, pos) };
  });
  anotados.sort((a, b) => b.pts - a.pts || a.pos - b.pos);
  const qlen = tokensDe(consulta).length;
  let lista = anotados;
  if (qlen >= 2) {
    const maxC = Math.max(0, ...anotados.map((x) => x.cubiertos));
    if (maxC > 0) {
      let minimo = maxC;
      let buenos = anotados.filter((x) => x.cubiertos >= minimo);
      if (buenos.length < 3 && minimo > 1) {
        minimo -= 1;
        buenos = anotados.filter((x) => x.cubiertos >= minimo);
      }
      if (buenos.length >= 2) lista = buenos;
    }
  }
  return lista.map((x) => x.pin);
}

function pinesDeResultados(crudos) {
  const pines = [];
  for (const p of crudos) {
    // Los anuncios fuera: nadie ha pedido un anuncio.
    if (!p || p.is_promoted || p.promoted_is_removable) continue;
    // «otras búsquedas», usuarios, tableros: no son un pin.
    if (p.type && p.type !== 'pin') continue;
    const im = p.images || {};
    // De mayor a menor, y `orig` es como llama este endpoint al original.
    const candidatos = ['orig', '736x', '564x', '474x', '236x']
      .map((k) => im[k]?.url)
      .filter((u) => typeof u === 'string' && /^https?:\/\//i.test(u));
    // Entre los resultados vienen modulos que no son pines —«otras busquedas»,
    // por ejemplo— y esos no traen imagenes. Sin esta linea, el primero de
    // «gatos» era uno de ellos.
    if (!candidatos.length) continue;
    const { fuerte, extra } = partesDePin(p);
    pines.push({ huella: huellaDe(candidatos[0]), candidatos, texto: fuerte, extra });
    if (pines.length >= MAX_RESULTADOS) break;
  }
  return pines;
}

// Lo que ya se mandó de esa búsqueda en ese grupo. No es pickFresh: aquel
// sortea entre los que quedan, y eso es justo lo que hacía que *!next*
// saltara a un pin mediocre en vez de bajar al siguiente más concreto.
const MAX_VISTOS = 500;
const vistosPorClave = new Map();

function vistosDe(clave) {
  if (!clave) return new Set();
  return new Set(vistosPorClave.get(clave) || []);
}

function marcarVisto(clave, huella) {
  if (!clave || !huella) return;
  let hist = vistosPorClave.get(clave);
  if (vistosPorClave.has(clave)) vistosPorClave.delete(clave);
  else if (vistosPorClave.size >= MAX_VISTOS) vistosPorClave.delete(vistosPorClave.keys().next().value);
  if (!hist) hist = [];
  hist.push(huella);
  if (hist.length > 40) hist.shift();
  vistosPorClave.set(clave, hist);
}

function siguientePin(pines, clave, { reciclar = false } = {}) {
  if (!Array.isArray(pines) || !pines.length) return null;
  if (!clave) return pines[0];
  const vistos = vistosDe(clave);
  const next = pines.find((p) => !vistos.has(p.huella));
  if (next) return next;
  if (!reciclar) return null;
  vistosPorClave.delete(clave);
  return pines[0];
}

// ─── LAS COOKIES SE GUARDAN: NO SON DE LA BUSQUEDA, SON DE LA SESION ────────
//
// La visita a la pagina existe SOLO para recoger el csrftoken, y esa pagina pesa
// un mega. Medido: 865 ms y 1.038 KB para leer dos cabeceras.
//
// Y las mismas cookies valen para OTRA busqueda distinta: comprobado, se pidio
// «gatos», se guardaron sus cookies y con ellas «naruto» contesto 200 con sus
// dieciocho pines. No son de la consulta, son de la sesion anonima.
//
// Asi que se guardan media hora. La primera busqueda tras arrancar paga la
// pagina; las demas van directas al buscador: de 2.259 ms a 1.394, y sin
// bajarse un mega cada vez, que en una VPS con datos contados tampoco da igual.
//
// Si el buscador contesta 403 con las cookies guardadas —han caducado o
// Pinterest las ha invalidado— se tiran y se vuelve a por la pagina UNA vez. Sin
// eso, media hora de busquedas rotas por una cookie vieja.
const GALLETAS_MS = 30 * 60_000;
let galletasGuardadas = null;   // { cookie, csrf, ts }

async function traerGalletas(pagina, comun, forzar = false) {
  if (!forzar && galletasGuardadas && Date.now() - galletasGuardadas.ts < GALLETAS_MS) {
    return { ...galletasGuardadas, html: '' };
  }
  const portada = await axios.get(pagina, {
    timeout: 20000, headers: comun, maxRedirects: 5, validateStatus: () => true,
  });
  const html = String(portada.data || '');
  const cookie = (portada.headers['set-cookie'] || []).map((c) => c.split(';')[0]).join('; ');
  const csrf = (/csrftoken=([^;]+)/.exec(cookie) || [])[1];
  if (cookie) galletasGuardadas = { cookie, csrf, ts: Date.now() };
  return { cookie, csrf, html };
}

// Lo que manda la web cuando TÚ escribes la consulta. Sin `rs=typed` y sin
// `term_meta[]=palabra|typed`, Pinterest trata la petición como sugerencia
// y mezcla pines «parecidos». El HTML de la página ya llevaba `rs=typed`;
// el endpoint, no — y el endpoint es del que salen los resultados.
function sourceUrlDe(consulta) {
  const q = encodeURIComponent(consulta);
  const terms = String(consulta).trim().split(/\s+/).filter(Boolean)
    .map((p) => `term_meta[]=${encodeURIComponent(p)}|typed`)
    .join('&');
  return `/search/pins/?q=${q}&rs=typed${terms ? `&${terms}` : ''}`;
}

async function pedirAPinterest(consulta, bookmark = '') {
  const pagina = PIN.pagina + encodeURIComponent(consulta);
  const comun = { 'User-Agent': UA_ESCRITORIO, 'Accept-Language': 'es-ES,es;q=0.9,en;q=0.8' };
  let { cookie: galletas, csrf, html } = await traerGalletas(pagina, comun);
  if (!galletas) return { pines: [], html, contesto: false, bookmark: '' };

  const sourceUrl = sourceUrlDe(consulta);
  const cuerpo = {
    options: {
      query: consulta,
      scope: 'pins',
      rs: 'typed',
      page_size: 25,
      auto_correction_disabled: false,
      redux_normalize_feed: true,
      bookmarks: [bookmark || ''],
    },
    context: {},
  };
  const destino = PIN.recurso
    + `?source_url=${encodeURIComponent(sourceUrl)}`
    + `&data=${encodeURIComponent(JSON.stringify(cuerpo))}`;
  const preguntar = async () => axios.get(destino, {
    timeout: 20000, validateStatus: () => true,
    headers: {
      ...comun,
      Accept: 'application/json, text/javascript, */*; q=0.01',
      'X-Requested-With': 'XMLHttpRequest',
      'X-APP-VERSION': 'ba7f6d6',
      'X-Pinterest-AppState': 'active',
      'X-Pinterest-Source-Url': sourceUrl,
      'X-Pinterest-PWS-Handler': 'www/search/[scope].js',
      Referer: pagina,
      Cookie: galletas,
      ...(csrf ? { 'X-CSRFToken': csrf } : {}),
    },
  });

  try {
    let r = await preguntar();
    // Cookie caducada: se tira la guardada, se vuelve a por la pagina y se
    // pregunta otra vez. Una sola vez, que si tampoco vale no es la cookie.
    if (r.status === 403 || r.status === 401) {
      galletasGuardadas = null;
      ({ cookie: galletas, csrf, html } = await traerGalletas(pagina, comun, true));
      if (galletas) r = await preguntar();
    }
    const crudos = r.data?.resource_response?.data?.results;
    const siguiente = r.data?.resource_response?.bookmark
      || (Array.isArray(r.data?.resource_response?.bookmarks) ? r.data.resource_response.bookmarks[0] : '')
      || '';
    // `contesto` distingue dos cosas que antes se confundian, y la confusion se
    // vio en el grupo: el buscador que NO responde (403, red, cambio de nombre)
    // y el buscador que responde «de eso no tengo nada». En el primer caso vale
    // la pena leer la pagina; en el segundo NO, porque la pagina siempre trae
    // relleno y lo unico que se consigue es mandar cualquier cosa como si fuera
    // el resultado. Asi salio el icono de Instagram en el grupo.
    if (Array.isArray(crudos)) {
      return {
        pines: pinesDeResultados(crudos),
        html,
        contesto: true,
        bookmark: siguiente && siguiente !== '-end-' ? siguiente : '',
      };
    }
    logger.info(`redes: el buscador de Pinterest contestó ${r.status} sin resultados; tiro de la página`);
  } catch (e) {
    logger.info(`redes: el buscador de Pinterest falló (${e.message.slice(0, 60)}); tiro de la página`);
  }
  return { pines: [], html, contesto: false, bookmark: '' };
}

// Busca y devuelve la imagen ya en disco, con la misma forma que `traer`.
// `clave` es para no repetir: la misma busqueda en el mismo grupo no saca la
// misma foto dos veces seguidas. `pinesDados` es la lista ya ranqueada de un
// *!next*: no se vuelve a preguntar a Pinterest, se baja el siguiente.
// ─── VARIOS PINES DE UNA VEZ ────────────────────────────────────────────────
//
// *!pin* mandaba uno. El dueño lo vio en otros bots —«envian mas de 10 fotos al
// mismo tiempo»— y pidio cinco, que es bastante menos spam y sigue dando de
// donde elegir.
//
// Un solo `acquireDownloadSlot` para las cinco, no uno por foto: el tope de
// descargas simultaneas existe para que una VPS de un core no se atragante, y
// pedir cinco plazas por comando lo vacia en cuanto dos personas escriben a la
// vez. Dentro se bajan una detras de otra.
//
// El presupuesto de intentos sube con lo que se pide: no todos los pines bajan
// —miniaturas, paginas de error con nombre de jpg— y con el presupuesto de uno
// solo se conseguirian dos o tres.
//
// Devuelve las que HAYA podido bajar, aunque sean menos de las pedidas. Cuatro
// fotos son un buen resultado; fallar entero por la quinta, no.
async function buscarVarios(texto, clave, pinesDados = null, cuantos = 1) {
  const consulta = String(texto || '').replace(/\s+/g, ' ').trim().slice(0, LARGO_BUSQUEDA);
  if (!consulta) throw new Error('dime qué buscar');
  await acquireDownloadSlot();
  // Fuera del try A PROPOSITO: si algo revienta a mitad de la tanda, el catch
  // tiene que poder borrar lo que ya se bajo. Declarado dentro, el catch no lo
  // ve —es otro bloque— y esos ficheros se quedaban en temp/ hasta el barrido.
  const medios = [];
  try {
    let pines = Array.isArray(pinesDados) && pinesDados.length ? pinesDados : null;
    let html = '';
    let contesto = false;
    if (!pines) {
      try {
        const uno = await pedirAPinterest(consulta);
        pines = uno.pines;
        html = uno.html;
        contesto = uno.contesto;
        // ─── SI LA PRIMERA PAGINA NO DICE LO QUE SE PIDIO, LA SEGUNDA ────
        //
        // Pinterest recorta consultas feas («racista») y rellena la primera
        // pagina con pines que solo comparten UNA palabra. Medido: de diez,
        // el tope era «sticker»+«argentina» y «racista» no aparecia. En la
        // pagina siguiente si salian pines que hablaban de racismo. Una
        // sola pagina de mas, y solo cuando faltan palabras, no siempre.
        const qlen = tokensDe(consulta).length;
        const maxC = Math.max(0, ...pines.map((p, i) => puntuar(consulta, p, i).cubiertos));
        if (contesto && qlen >= 2 && maxC < qlen && uno.bookmark) {
          const dos = await pedirAPinterest(consulta, uno.bookmark);
          if (dos.contesto && dos.pines.length) {
            const visto = new Set(pines.map((p) => p.huella));
            for (const p of dos.pines) if (!visto.has(p.huella)) pines.push(p);
          }
        }
      } catch (e) {
        throw new Error(`Pinterest no contestó (${e.response?.status || e.code || e.message})`);
      }
      // El respaldo SOLO si el buscador no contesto. Si contesto y no trajo nada,
      // es que no hay nada: leer la pagina entonces es mandar su relleno como si
      // fuera el resultado.
      if (!contesto) pines = pinesDe(html);
      pines = ordenarPines(pines, consulta);
    }
    if (!pines.length) throw new Error(`no encontré nada con «${consulta}»`);

    // ─── EL MAS CONCRETO QUE AUN NO SALIO, NO UN SORTEO ENTRE LOS CINCO ──
    //
    // El dueño: «sigue sin encontrar memes racistas» y «el buscador es una
    // porquería». El arreglo anterior sorteaba entre los cinco primeros del
    // buscador. Eso asume que Pinterest ordena bien —y a una visita anónima
    // no le ordena: el #1 de «sticker racista Argentina» era un cartel en
    // una fachada, sin sticker, sin racista y sin Argentina.
    //
    // Ahora se reordena por las palabras de la consulta (titulo + alt) y se
    // baja por esa lista. *!next* es el siguiente, no otro al azar.
    const intentados = new Set();
    let ultimo = null;
    const tope = INTENTOS_PIN + Math.max(0, cuantos - 1) * 2;

    // ─── UNA PIN ENTERA, DE PRINCIPIO A FIN ──────────────────────────────
    //
    // Cada pin trae varios candidatos —la misma foto en varios tamaños— y esos
    // SI van en fila: son la misma foto, y en cuanto una baja las demas sobran.
    // Lo que no tenia por que ir en fila son las pins entre si.
    //
    // No lanza nunca: una pin que no baja es un `null`, no un roto. Asi la
    // tanda entera siempre termina y no se queda ningun fichero a medias por
    // ahi cuando otra falla.
    const bajarPin = async (pin, i) => {
      for (const url of pin.candidatos) {
        const ext = extensionDe(url) || 'jpg';
        // EL NUMERO DE LA TANDA, NO LA HUELLA. La huella de una pin es su ruta
        // —con sus barras y sus dos puntos— y metida en el nombre del fichero
        // apunta a carpetas que no existen. Aqui solo hace falta que dos
        // bajadas de la misma tanda no se llamen igual.
        const suyo = path.join(TEMP_DIR, `red_${Date.now()}_${i}_${Math.random().toString(36).slice(2)}.${ext}`);
        try {
          await downloadUrlToFile(url, suyo, TOPE_WHATSAPP);
          const { size } = await fs.stat(suyo);
          if (size < 2048) throw new Error('llegó una miniatura');
          if (size > TOPE_WHATSAPP) throw new Error('pesa demasiado');
          // Que sea una foto DE VERDAD y no una pagina de error con nombre de
          // jpg. Por los bordes si se puede decidir —y de paso caza la cortada
          // a medias, que ffmpeg da por buena—; si no, que lo mire ffmpeg.
          const porBordes = await fotoEnteraPorBordes(suyo);
          if (porBordes === 'cortada') throw new Error('llegó a medias');
          if (porBordes === null) {
            const medio = await analizarMedio(suyo);
            if (!medio.probado || !ESTATICOS.has(medio.video)) throw new Error('no es una imagen');
          }
          return { fichero: suyo, tipo: 'imagen', ext, bytes: size };
        } catch (e) {
          ultimo = e;
          await fs.remove(suyo).catch(() => {});
        }
      }
      return null;
    };

    // ─── LAS CINCO A LA VEZ, POR TANDAS, Y EN EL ORDEN DEL BUSCADOR ──────
    //
    // Cinco fotos eran cinco viajes al CDN puestos uno detras de otro. Medido
    // con 250 ms de latencia por foto: 1317 ms para cinco, 264 ms para una.
    // O sea que *!pin* de cinco costaba cinco veces lo que uno, y no porque
    // hubiera que pensar nada entre foto y foto.
    //
    // Por tandas y no todas de golpe porque no todas bajan —miniaturas,
    // paginas de error con nombre de jpg— y hay un presupuesto de intentos:
    // se piden las que faltan, se mira cuantas cayeron, y si faltan se pide
    // otra tanda mientras quede presupuesto. En el caso normal es UNA tanda.
    //
    // EL ORDEN ES EL DEL BUSCADOR, y aqui eso importa mas que en ningun otro
    // sitio: `ordenarPines` ya las ha puesto de mas a menos concreta, asi que
    // la primera es la que mejor responde a lo que se pidio. `Promise.all`
    // devuelve en el orden del mapa y las tandas se van pegando detras, asi
    // que lo que sale es la lista ordenada, no el orden en que contesto el CDN.
    //
    // `siguientePin` y `marcarVisto` se llaman al ARMAR la tanda, uno detras de
    // otro como siempre: son los que hacen que *!next* sea el siguiente y no
    // otro al azar, y eso no se puede hacer a la vez sin barajar la cuenta.
    // ─── SI YA SE HAN ENSEÑADO TODAS, SE DICE ────────────────────────────
    //
    // `siguientePin` con `reciclar` vuelve a la primera cuando ya no quedan sin
    // ver. Eso esta bien —mejor volver a empezar que no dar nada— pero se hacia
    // EN SILENCIO: alguien escribia *!next* esperando otra y recibia la misma
    // de hace cinco, sin ninguna señal de que la lista se habia acabado. Pidio
    // otra, no las de antes otra vez.
    //
    // Se mira ANTES de gastar nada, porque en cuanto empieza la tanda se marcan
    // como vistas y ya no se puede saber.
    const yaVistas = vistosDe(clave);
    const seAcabaron = !!clave && pines.length > 0 && pines.every((p) => yaVistas.has(p.huella));

    let gastados = 0;
    while (medios.length < cuantos && gastados < tope) {
      const tanda = [];
      while (tanda.length < cuantos - medios.length && gastados < tope) {
        const pin = siguientePin(pines, clave, { reciclar: gastados === 0 });
        if (!pin || intentados.has(pin.huella)) break;
        intentados.add(pin.huella);
        marcarVisto(clave, pin.huella);
        tanda.push(pin);
        gastados++;
      }
      if (!tanda.length) break;
      for (const salida of await Promise.all(tanda.map(bajarPin))) {
        if (salida) medios.push(salida);
      }
    }
    if (medios.length) return { medios, pines, seAcabaron };
    throw new Error(`encontré pines pero no pude bajar ninguno (${ultimo?.message || 'sin motivo'})`);
  } catch (e) {
    // Lo a medias lo borra cada pin en su propio catch; aqui solo queda lo que
    // SI bajo, y tambien se tira: nadie lo va a mandar.
    for (const m of medios) await fs.remove(m.fichero).catch(() => {});
    apuntarFallo('pinterest', e.message);
    throw e;
  } finally {
    releaseDownloadSlot();
  }
}


// La de siempre, para quien solo quiere una: *!next* y los enlaces sueltos. Se
// mantiene la forma exacta que devolvia antes —un objeto plano con `fichero`—
// para no tocar a quien ya la llamaba.
async function buscar(texto, clave, pinesDados = null) {
  const { medios, pines } = await buscarVarios(texto, clave, pinesDados, 1);
  return { ...medios[0], pines };
}

// Las dos ordenes posibles del atributo. En la pagina de Pinterest el `content`
// va ANTES que el `property`, asi que una expresion sola no las caza: lo
// comprobe mirando el HTML de verdad.
function metaDe(html, prop) {
  const a = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*content=["']([^"']+)["']`, 'i').exec(html);
  if (a) return a[1];
  const b = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:property|name)=["']${prop}["']`, 'i').exec(html);
  return b ? b[1] : null;
}

async function porPinterest(url) {
  const { data: html } = await axios.get(url, {
    timeout: 20000, maxRedirects: 5, responseType: 'text',
    headers: { 'User-Agent': UA_MOVIL, 'Accept-Language': 'es-ES,es;q=0.9' },
  });
  if (typeof html !== 'string') return null;

  const video = metaDe(html, 'og:video:secure_url') || metaDe(html, 'og:video');
  const imagen = metaDe(html, 'og:image');
  const enlace = video || imagen;
  if (!enlace) return null;

  const ext = video ? 'mp4' : ((enlace.split('?')[0].split('.').pop() || 'jpg').toLowerCase());
  const fichero = path.join(TEMP_DIR, `red_${Date.now()}_${Math.random().toString(36).slice(2)}.${esImagen(ext) || video ? ext : 'jpg'}`);

  // La foto viene en la version de 736 px. La original esta en la misma ruta con
  // `originals` en vez del tamaño; si no existe, se queda la que dio la pagina.
  if (!video && /\/\d+x\//.test(enlace)) {
    try {
      await downloadUrlToFile(enlace.replace(/\/\d+x\//, '/originals/'), fichero, TOPE_WHATSAPP);
      return fichero;
    } catch { /* no habia original: se sigue con la que vino */ }
  }
  await downloadUrlToFile(enlace, fichero, TOPE_WHATSAPP);
  return fichero;
}

// ── Vía 2: yt-dlp ───────────────────────────────────────────────────────────
//
// La salida NO se adivina por el nombre: se le da una plantilla con %(ext)s y
// después se busca qué dejó. Preguntarle a yt-dlp cómo se llamó el fichero
// necesita `--print after_move:filepath`, que no está en las versiones viejas, y
// esto tiene que funcionar con la que haya instalada en la máquina.
// ─── SIN API, LAS FOTOS TAMBIEN SE SACAN CON YT-DLP ─────────────────────────
//
// EL CASO REAL, Y POR QUE NO BASTABA CON LO DE ANTES. Todo el trabajo de las
// publicaciones de fotos estaba en la via de la API. Y en la VPS no hay API de
// Instagram puesta —`npm run enlace` lo dice en su primera linea: «API puesta
// para Instagram: no»— asi que ese camino no se recorre nunca y el enlace acaba
// entero en yt-dlp.
//
// Ahi yt-dlp contesta «No video formats found!». Y tiene razon: no las hay. El
// post son tres FOTOS, y el selector le esta pidiendo el mejor VIDEO.
//
// Lo importante de ese error es lo que descarta: Instagram NO esta bloqueando
// al servidor. yt-dlp entro, resolvio el post y enumero sus tres partes. Lo
// unico que falta es pedirle las imagenes en vez de un video.
//
// Y se le piden con `--ignore-no-formats-error`, que es la opcion que hace que
// no tire la entrada entera cuando no encuentra formatos: sin ella el JSON trae
// tres entradas VACIAS (comprobado), y con ella cada una llega con sus trece
// tamaños de la misma foto. El ultimo es el original, sin recorte de tamaño en
// los parametros. Medido: 2,2 s de metadatos y la foto entera detras.
const TOPE_FOTOS_YTDLP = 20;

// QUE ERRORES SIGNIFICAN «ESTO NO ES UN VIDEO» Y CUALES NO.
//
// La diferencia importa y no es de matiz. «No video formats found» quiere decir
// que el enlace es bueno, yt-dlp entro y lo que hay dentro no es un video: ahi
// toca pedir las fotos. «Instagram sent an empty media response» quiere decir
// que la IP va estrangulada y hay que REINTENTAR: pedirle las fotos a eso seria
// cambiar un reel que habria salido por un pase que no existe.
const esSinVideo = (mensaje) => /no video formats?|requested format/i.test(String(mensaje || ''));

function fotosDeFicha(ficha) {
  const trozos = Array.isArray(ficha?.entries) && ficha.entries.length ? ficha.entries : [ficha];
  const fuera = [];
  for (const t of trozos) {
    if (!t) continue;
    // Las miniaturas van de peor a mejor, asi que la ultima es la buena. Si no
    // hay lista, vale `thumbnail` a secas.
    const lista = Array.isArray(t.thumbnails) ? t.thumbnails : [];
    const mejor = lista.length ? lista[lista.length - 1]?.url : t.thumbnail;
    if (typeof mejor === 'string' && /^https?:\/\//i.test(mejor) && !fuera.includes(mejor)) {
      fuera.push(mejor);
      if (fuera.length >= TOPE_FOTOS_YTDLP) break;
    }
  }
  return fuera;
}

// ─── X: LA FICHA PUBLICA DEL TUIT ───────────────────────────────────────────
//
// ESTO EXISTE PORQUE LO OTRO NO FUNCIONABA, y lo comprobe tarde. El camino de
// fotos se apoyaba en las miniaturas que describe yt-dlp, y en X NO LAS HAY:
// medido contra un tuit con foto de verdad, `yt-dlp -J` contesta
//
//     thumbnails: 0   ·   thumbnail: false   ·   formats: 0
//
// O sea que un tuit de fotos no daba error por ningun sitio: daba una lista
// vacia, y el comando contestaba «no he podido traerlo» con la foto ahi puesta.
// Es lo que vio el dueño: «no envio ninguna».
//
// La ficha publica de X si las da, todas, y sin clave ninguna: es el mismo sitio
// del que tiran las tarjetas de tuit incrustadas en cualquier pagina. Devuelve
//
//   · `mediaDetails[]`  — cada medio con su TIPO: photo, video o animated_gif
//   · `photos[]`        — las fotos, hasta las cuatro que deja poner un tuit
//   · `text`            — el texto del tuit
//   · `quoted_tweet`    — el tuit citado, con su texto y sus medios
//
// El TIPO que viene aqui manda sobre la heuristica del audio: un animated_gif es
// un gif porque lo dice X, no porque no suene.
//
// Y NO ES UN SERVICIO DE TERCEROS: es el dominio de la propia red, igual que
// `porPinterest` lee la pagina de Pinterest. Por eso va en el codigo y no en el
// .env — lo que va al .env es la eleccion de a que PROVEEDOR se conecta el bot,
// y aqui no hay proveedor que elegir.
// El id, sin minimo de cifras. Lo puse en cinco por costumbre y el primer tuit
// de la historia —jack/status/20— se quedaba fuera: el comando se iba a yt-dlp
// y contestaba otra cosa. Los ids de hoy son de diecinueve, pero poner un suelo
// que no hace falta solo sirve para que algo se caiga por debajo.
const RX_ID_X = /(?:twitter\.com|x\.com|fxtwitter\.com|vxtwitter\.com|fixupx\.com)\/[^/]+\/status(?:es)?\/(\d{1,25})/i;
const FICHA_X = 'https://cdn.syndication.twimg.com/tweet-result';
// Un tuit no deja poner mas de cuatro imagenes.
const TOPE_FOTOS_X = 4;

// t.co no lleva el id dentro: hay que preguntarle a donde va.
async function resolverAcortadorX(url) {
  if (!/\/\/(?:[\w-]+\.)?t\.co\//i.test(url)) return url;
  try {
    const r = await axios.get(url, {
      timeout: 15000, maxRedirects: 5, responseType: 'text',
      headers: { 'User-Agent': UA_MOVIL },
      validateStatus: () => true,
    });
    const final = r?.request?.res?.responseUrl || r?.request?.responseUrl;
    return typeof final === 'string' && final ? final : url;
  } catch { return url; }
}

// El texto del tuit, sin la coletilla del propio enlace de la foto.
//
// `display_text_range` dice donde acaba lo que la persona escribio: detras va el
// `https://t.co/...` que X mete solo para la imagen, y ese no lo escribio nadie.
// Se cuenta en PUNTOS DE CODIGO, no en bytes ni en unidades UTF-16: con un emoji
// delante, cortar por indice de cadena parte el emoji por la mitad.
//
// LOS ENLACES DEL TEXTO, ENTEROS (3 dic). X cambia cada enlace por un
// `https://t.co/…`, y en el texto que se manda solo (un tuit sin foto ni vídeo)
// eso no dice adónde lleva: se pone el de verdad, que viene en `entities.urls`.
// Y un post largo (más de 280) llega recortado en `text`; si la ficha trae el
// entero (`note_tweet`), va ese.
function textoDeTuit(ficha) {
  const largo = ficha?.note_tweet?.note_tweet_results?.result?.text || ficha?.note_tweet?.text;
  // Las entidades HTML se deshacen ANTES de cortar: X cuenta el rango sobre el
  // texto ya deshecho («&amp;» es un carácter), y cortado antes se comía letras.
  const bruto = String(largo || ficha?.text || '')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  if (!bruto) return '';
  const r = ficha?.display_text_range;
  let texto = bruto;
  if (!largo && Array.isArray(r) && Number.isInteger(r[1])) {
    texto = [...bruto].slice(r[0] || 0, r[1]).join('');
  }
  // El t.co del final se quita solo si es el de la foto (no está entre los
  // enlaces que escribió la persona): un enlace suyo al final es parte del texto.
  const urls = Array.isArray(ficha?.entities?.urls) ? ficha.entities.urls : [];
  texto = texto.replace(/\s*(https?:\/\/t\.co\/\w+)\s*$/i, (todo, u) => (urls.some((x) => x?.url === u) ? todo : '')).trim();
  for (const u of urls) {
    if (u?.url && u?.expanded_url) texto = texto.split(u.url).join(u.expanded_url);
  }
  return texto.trim();
}

// ─── LOS POSTS LARGOS, ENTEROS ──────────────────────────────────────────────
//
// 4 dic, el dueño, con un post largo cortado a media frase: «no sale completo
// el tuit». La ficha pública de X da de un post de más de 280 solo los primeros
// 275 caracteres en `text`, y de `note_tweet` el identificador, sin el texto
// (medido con ese post: 275 de 1.526). El entero lo da api.fxtwitter.com, el
// que usan las vistas previas de Discord, con los enlaces ya enteros. Si no
// contesta, sale lo que hay con «…» detrás, que se vea que sigue.
const ESPERA_TEXTO_ENTERO_MS = 8000;
const postLargoSinTexto = (f) => !!(f && f.note_tweet
  && !(f.note_tweet.note_tweet_results?.result?.text || f.note_tweet.text));
async function textoEnteroDeX(id) {
  const r = await axios.get(`https://api.fxtwitter.com/status/${id}`, {
    timeout: ESPERA_TEXTO_ENTERO_MS, headers: { 'User-Agent': UA_ESPEJO }, validateStatus: () => true,
  });
  const t = r?.data?.tweet;
  if (r?.status !== 200 || !t || typeof t.text !== 'string' || !t.text.trim()) throw new Error(`contesta ${r?.status}`);
  return t.text;
}
async function textoCompletoDeTuit(ficha) {
  const recortado = textoDeTuit(ficha);
  if (!postLargoSinTexto(ficha)) return recortado;
  try {
    const entero = await textoEnteroDeX(ficha.id_str);
    const completo = textoDeTuit({ ...ficha, note_tweet: { text: entero } });
    if ([...completo].length > [...recortado].length) return completo;
  } catch (e) {
    logger.warn(`redes: el post largo de X no vino entero (${String(e.message || e).slice(0, 60)}); va recortado`);
  }
  return recortado ? `${recortado}…` : recortado;
}

// Quién lo escribió: el nombre y la cuenta, para el tuit que va solo en texto.
function autorDeTuit(ficha) {
  const u = ficha?.user || {};
  const nombre = String(u.name || '').trim();
  const usuario = String(u.screen_name || '').trim();
  return nombre || usuario ? { nombre, usuario } : null;
}

// Todas las mp4 de un video, de mejor a peor. El m3u8 queda fuera a proposito:
// es una lista de reproduccion, no un fichero, y WhatsApp no la acepta.
function variantesMp4(detalle) {
  const v = detalle?.video_info?.variants;
  if (!Array.isArray(v)) return [];
  return v
    .filter((x) => x && typeof x.url === 'string' && /mp4/i.test(x.content_type || ''))
    .sort((a, b) => (Number(b.bitrate) || 0) - (Number(a.bitrate) || 0))
    .map((x) => x.url);
}

// El mejor mp4 a secas. Vale para los gif, que traen una sola variante.
function mejorVariante(detalle) {
  return variantesMp4(detalle)[0] || null;
}

// ─── UN VIDEO LARGO NO CABE EN EL DE MAS CALIDAD ────────────────────────────
//
// X publica el mismo video en varias calidades. Coger siempre la mejor esta
// bien para un clip de diez segundos y esta MAL para uno largo: a partir de
// unos minutos, la de arriba se pasa de los 16 MB que acepta WhatsApp y el
// comando contestaba «pesa 23 MB» — con la de en medio ahi al lado, cabiendo
// de sobra y con calidad de sobra tambien. Es lo que el dueño llamo «da
// errores con videos largos».
//
// Se pregunta cuanto pesa cada una y se coge la MEJOR QUE QUEPA. Preguntar es
// una peticion de cabecera, sin cuerpo: no se baja nada para averiguarlo.
//
// Y NO SE CALCULA CON EL BITRATE, que era lo primero que probe. El numero que
// publica X es el de pico: para un video de 73 segundos daba 19 MB y el
// fichero de verdad pesaba 5. Con esa cuenta se descarta la buena calidad por
// nada.
async function pesaDe(url) {
  try {
    const r = await axios.head(url, { timeout: 12000, maxRedirects: 5, headers: { 'User-Agent': UA_MOVIL } });
    const n = Number(r?.headers?.['content-length']);
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch { return null; }
}

async function varianteQueCabe(detalle) {
  const urls = variantesMp4(detalle);
  if (urls.length <= 1) return urls[0] || null;
  // LOS TRES PESOS A LA VEZ. Preguntados en fila son tres viajes de ida y
  // vuelta puestos uno detras de otro —unos cientos de milisegundos— delante
  // de cada video, y no dependen unos de otros: son tres preguntas sueltas al
  // mismo servidor.
  const pesos = await Promise.all(urls.map((u) => pesaDe(u)));
  for (let i = 0; i < urls.length; i++) {
    // Si el servidor no dice cuanto pesa, se prueba esta: el tope de mas abajo
    // sigue puesto y dira lo que hay. Es mejor que descartarla a ciegas.
    if (pesos[i] === null || pesos[i] <= TOPE_WHATSAPP) return urls[i];
  }
  // Ninguna cabe. Se coge la mas pequeña para que el aviso diga un peso real y
  // no el de la que nadie iba a mandar.
  return urls[urls.length - 1];
}

// ─── EL TOKEN NO ES UNA LETRA CUALQUIERA: SALE DEL ID ───────────────────────
//
// Puse `token: 'a'` porque contestaba, y contesta. Pero el widget de verdad
// —el que usa cualquier pagina con un tuit incrustado— lo CALCULA a partir del
// id, y esa es la unica entrada que syndication trata como suya. Con una letra
// suelta el servidor puede contestar vacio o 404 segun desde donde se pregunte
// y segun el dia; y cuando eso pasa, *!x* se cae a yt-dlp, que en un tuit de
// FOTOS no trae nada. El grupo lee «no he podido traerlo» con la foto delante.
//
// Que a mi me funcionara en local no dice nada: `npm run x` existe justamente
// porque esto ya fallo en la VPS y no aqui.
function tokenDeX(id) {
  return ((Number(id) / 1e15) * Math.PI)
    .toString(36)
    .replace(/(0+|\.)/g, '');
}

async function pedirFichaX(id) {
  const { data } = await axios.get(FICHA_X, {
    timeout: 20000,
    params: { id, token: tokenDeX(id), lang: 'es' },
    headers: { 'User-Agent': UA_MOVIL, Accept: 'application/json' },
  });
  return (data && typeof data === 'object') ? data : null;
}

// ─── LO QUE X TAPA, POR FXTWITTER (15 dic) ──────────────────────────────────
//
// El dueño, con dos *!x* contestados «ese tuit ya no está»: «Eso es
// simplemente falso». Y lo era. Medido ese día contra la ficha pública: a un
// tuit +18 X ya no le da su ficha a quien no ha iniciado sesión, y contesta
// 200 con `TweetTombstone` y el `tombstone` VACÍO, sin motivo. Uno borrado de
// verdad trae el motivo escrito («El autor de este post lo eliminó»). Probado
// con tres +18 que siguen publicados (un gif y dos vídeos) y tres borrados.
//
// Así que una ficha tapada se le pide a api.fxtwitter.com, la misma que ya da
// el texto entero de los posts largos: la pide desde su IP y la da con los
// vídeos y las fotos. Y también cuando la ficha no contesta, que desde una VPS
// pasa.
//
// «YA NO ESTÁ», SOLO CON EL MOTIVO DE X. Que fxtwitter no lo encuentre no
// basta: con un +18 de las pruebas de yt-dlp dijo 404 y horas después lo dio.
// Si nadie lo da, sale el «no he podido traerlo» de siempre, y lo que contestó
// cada uno queda para `npm run estado`.
const ESPERA_FX_MS = 10000;

function motivoDeTombstone(ficha) {
  return String(ficha?.tombstone?.text?.text || '')
    .replace(/\s*Más información\s*$/i, '')
    .replace(/\s*Learn more\s*$/i, '')
    .trim()
    // Sin el punto final: va detras de dos puntos en una frase que ya acaba.
    .replace(/\.$/, '');
}

// fxtwitter da el texto con los enlaces ya enteros y sin el t.co de la foto,
// pero con las menciones de una respuesta delante: X las deja fuera de lo que
// se ve (`display_text_range`), y aquí también.
function textoDeFx(t) {
  let texto = typeof t?.text === 'string' ? t.text : '';
  const crudo = typeof t?.raw_text?.text === 'string' ? t.raw_text.text : '';
  const desde = Number(t?.raw_text?.display_text_range?.[0]) || 0;
  if (desde > 0 && crudo) {
    const delante = [...crudo].slice(0, desde).join('');
    if (delante && texto.startsWith(delante)) texto = texto.slice(delante.length);
  }
  return texto.trim();
}

// Un medio de fxtwitter con la forma de `mediaDetails`, para que lo de abajo
// (elegir calidad, bajar, marcar el gif) sea el mismo camino. Las variantes ya
// vienen como las de X. La foto de la tarjeta de un enlace (`card_img`) no es
// del tuit: la ficha de X no la da y aquí tampoco.
function medioDeFx(x) {
  const tipo = String(x?.type || '').toLowerCase();
  const url = typeof x?.url === 'string' ? x.url : '';
  if (tipo === 'photo') return url && !/\/card_img\//i.test(url) ? { type: 'photo', media_url_https: url } : null;
  if (tipo !== 'video' && tipo !== 'gif') return null;
  let variants = Array.isArray(x.variants) ? x.variants.filter((v) => v && typeof v.url === 'string') : [];
  if (!variants.some((v) => /mp4/i.test(v.content_type || '')) && /\.mp4(?:[?#]|$)/i.test(url)) {
    variants = [...variants, { content_type: 'video/mp4', bitrate: 0, url }];
  }
  return { type: tipo === 'gif' ? 'animated_gif' : 'video', media_url_https: x.thumbnail_url || null, video_info: { variants } };
}

// El tuit de fxtwitter con la forma de la ficha de X: el autor va en `user` y
// el citado en `quoted_tweet`, y el resto de `porX` no se entera de dónde vino.
function fichaDeFx(t, conCitado = true) {
  if (!t || typeof t !== 'object') return null;
  const a = t.author || {};
  return {
    __typename: 'Tweet',
    id_str: String(t.id || ''),
    text: textoDeFx(t),
    user: { name: String(a.name || ''), screen_name: String(a.screen_name || '') },
    mediaDetails: (Array.isArray(t.media?.all) ? t.media.all : []).map(medioDeFx).filter(Boolean),
    ...(conCitado && t.quote ? { quoted_tweet: fichaDeFx(t.quote, false) } : {}),
  };
}

// { ficha } si lo trae; { fuera: 'privada' } o { fuera: 'no lo encuentra' } si
// lo dice con todas las letras. Lo demás (un 5xx, un 429, una página, un tuit
// vacío) es que no ha contestado: se prueba otra vez y, si sigue, lanza. Manda
// el código del CUERPO, que es el suyo: el de HTTP puede ponerlo alguien de por
// medio. Un tiempo agotado no se repite: serían otros diez segundos de espera.
async function tuitDeFx(id) {
  let ultimo = null;
  for (let intento = 0; intento < 2; intento++) {
    if (intento) await new Promise((r) => setTimeout(r, 1000));
    try {
      const r = await axios.get(`https://api.fxtwitter.com/status/${id}`, {
        timeout: ESPERA_FX_MS, headers: { 'User-Agent': UA_ESPEJO }, validateStatus: () => true,
      });
      const d = r?.data && typeof r.data === 'object' ? r.data : null;
      const dice = String(d?.message || '');
      if (Number(d?.code) === 200 && d.tweet && typeof d.tweet === 'object') return { ficha: fichaDeFx(d.tweet) };
      if (Number(d?.code) === 401 && /PRIVATE/i.test(dice)) return { fuera: 'privada' };
      if (Number(d?.code) === 404 && /NOT_FOUND/i.test(dice)) return { fuera: 'no lo encuentra' };
      ultimo = new Error(`contesta ${d?.code || r?.status}${dice ? ` ${dice.slice(0, 30)}` : ''}`);
    } catch (e) {
      ultimo = e;
      if (e?.code === 'ECONNABORTED' || /timeout/i.test(String(e?.message || ''))) break;
    }
  }
  throw ultimo || new Error('no contesta');
}

// Devuelve { medios, texto } o null si ahi no habia nada que traer.
async function porX(url) {
  const directa = await resolverAcortadorX(url);
  const m = RX_ID_X.exec(directa);
  if (!m) return null;

  let ficha = null;
  let deX = '';
  // Si salió por fxtwitter, lo que dijo X (para «npm run x»).
  let porFx = null;
  try {
    ficha = await pedirFichaX(m[1]);
    if (!ficha) deX = 'la ficha de X llegó vacía';
  } catch (e) {
    deX = `la ficha de X no contestó (${String(e.message || e).slice(0, 80)})`;
    logger.warn(`redes: ${deX}`);
  }

  // ─── UN TUIT BORRADO CONTESTA 200, NO 404 ──────────────────────────────
  //
  // Probado contra el servidor de verdad: un tuit que ya no existe devuelve
  // 200 con `__typename: "TweetTombstone"` y el motivo escrito dentro, en el
  // idioma que se pidio («El autor de este post lo eliminó»). Sin medios y sin
  // texto. Y un +18 que sigue publicado, lo mismo SIN motivo (ver arriba).
  //
  // Tratado como una ficha normal, eso acababa en «no he podido traerlo», que
  // le echa la culpa al bot de algo que no es suyo: el tuit no esta. Peor, el
  // que lo pego se queda pensando que el comando esta roto y lo repite.
  //
  // Antes de decir nada se le pide a fxtwitter: si lo da, sale. Si no, el
  // motivo del propio X se lanza para que `traer` lo suba tal cual.
  if (!ficha || ficha.__typename === 'TweetTombstone') {
    const motivo = ficha ? motivoDeTombstone(ficha) : '';
    if (ficha) deX = motivo ? `X lo da por retirado (${motivo})` : 'X no enseña el tuit sin cuenta (lo hace con los +18)';
    let fx = null;
    let deFx = '';
    try { fx = await tuitDeFx(m[1]); } catch (e) { deFx = `fxtwitter no contestó (${String(e?.message || e).slice(0, 60)})`; }
    if (fx?.ficha) {
      logger.info(`redes: ${deX}; fxtwitter lo trae`);
      ficha = fx.ficha;
      porFx = deX;
    } else if (fx?.fuera === 'privada') {
      logger.info(`redes: ${deX}; fxtwitter dice que es de una cuenta privada`);
      throw Object.assign(new Error('ese tuit es de una cuenta privada'), { tuitFuera: true });
    } else if (motivo) {
      logger.info(`redes: el tuit ya no esta (${motivo})`);
      // Con marca, no solo con texto: el motivo lo escribe X en el idioma que
      // se pidio y no se le puede poner una expresion regular encima sin atarse
      // a como lo redacte hoy. La marca es lo que `traer` mira para dejarlo pasar.
      throw Object.assign(new Error(`ese tuit ya no está: ${motivo.toLowerCase()}`), { tuitFuera: true });
    } else {
      // Ni la ficha ni fxtwitter: NO se dice «ya no está». Lanza sin marca, así
      // que `traer` lo apunta y prueba yt-dlp como antes.
      throw new Error(`${deX}; ${deFx || `fxtwitter ${fx?.fuera || 'no lo da'}`}`);
    }
  }

  let detalles = Array.isArray(ficha.mediaDetails) ? ficha.mediaDetails : [];
  // El suyo y el del citado, a la vez: cualquiera de los dos puede ser largo.
  const [textoPropio, textoCitado] = await Promise.all([
    textoCompletoDeTuit(ficha),
    ficha.quoted_tweet ? textoCompletoDeTuit(ficha.quoted_tweet) : '',
  ]);
  let texto = textoPropio;
  const autor = autorDeTuit(ficha);

  // ── UN TUIT QUE CITA A OTRO ────────────────────────────────────────────
  //
  // Es la mitad de lo que se comparte, y visto desde fuera ES una imagen: lo
  // que se ve debajo del texto es el tuit citado. Si el de arriba no lleva
  // medios propios, se traen los del citado, porque es lo que la persona que
  // pego el enlace tenia delante.
  if (!detalles.length && Array.isArray(ficha.quoted_tweet?.mediaDetails) && ficha.quoted_tweet.mediaDetails.length) {
    detalles = ficha.quoted_tweet.mediaDetails;
    const citado = textoCitado;
    const quien = ficha.quoted_tweet?.user?.screen_name;
    if (citado) texto = `${texto}\n\n↪ ${quien ? `@${quien}: ` : ''}${citado}`.trim();
  }

  // Un tuit de solo texto que cita a otro de solo texto: van los dos.
  if (!detalles.length && ficha.quoted_tweet && !/\n\n↪ /.test(texto)) {
    const citado = textoCitado;
    const quien = ficha.quoted_tweet?.user?.screen_name;
    if (citado) texto = `${texto}\n\n↪ ${quien ? `@${quien}: ` : ''}${citado}`.trim();
  }

  if (!detalles.length) return { medios: [], texto, autor, ...(porFx ? { porFx } : {}) };

  // ─── LAS CUATRO A LA VEZ, Y EN SU ORDEN ────────────────────────────────
  //
  // Bajadas en fila son cuatro viajes de ida y vuelta puestos uno detras de
  // otro. Medido con un tuit de cuatro fotos del CDN de X: 964, 988 y 1348 ms,
  // unos 250 ms por foto, y ninguna depende de la anterior.
  //
  // El orden se respeta porque `Promise.all` devuelve en el orden del mapa, no
  // en el de llegada — y el orden de un tuit de fotos no es un detalle: es el
  // que eligio quien lo publico, y a menudo es la gracia (un antes y un
  // despues, una secuencia, un remate). Aqui no se reordena por nada.
  //
  // Va dentro del hueco de descarga que `traer` ya tiene cogido: son cuatro
  // ficheros de un mismo comando, no cuatro comandos.
  const bajados = await Promise.all(detalles.slice(0, TOPE_FOTOS_X).map(async (d, i) => {
    const tipo = String(d?.type || '').toLowerCase();
    const esVideo = tipo === 'video' || tipo === 'animated_gif';
    // Un gif trae una sola variante y pesa lo que pesa: no hay nada que elegir.
    const enlace = esVideo
      ? (tipo === 'animated_gif' ? mejorVariante(d) : await varianteQueCabe(d))
      : d?.media_url_https;
    if (typeof enlace !== 'string' || !/^https?:\/\//i.test(enlace)) return null;

    // Las fotos se piden en su tamaño original: sin esto llegan recortadas a la
    // version que usa la tarjeta incrustada.
    // fxtwitter ya las da con `name=orig`: pedirlo dos veces no hace falta.
    const pedir = esVideo || /[?&]name=/i.test(enlace) ? enlace : `${enlace}${enlace.includes('?') ? '&' : '?'}name=orig`;
    const ext = esVideo ? 'mp4' : (extensionDe(enlace) || 'jpg');
    // EL NUMERO VA EN EL NOMBRE. Bajando las cuatro a la vez, `Date.now()` es
    // el mismo para todas y lo unico que las separaria seria el azar. Con el
    // puesto, dos ficheros de una misma tanda no pueden llamarse igual ni
    // aunque el azar repita.
    const fichero = path.join(TEMP_DIR, `red_${Date.now()}_${i}_${Math.random().toString(36).slice(2)}.${ext}`);
    try {
      await downloadUrlToFile(pedir, fichero, TOPE_WHATSAPP);
      const { size } = await fs.stat(fichero);
      if (size < 1024) { await fs.remove(fichero).catch(() => {}); return null; }
      if (size > TOPE_WHATSAPP) {
        await fs.remove(fichero).catch(() => {});
        logger.info(`redes: un medio del tuit pesa ${Math.round(size / 1048576)} MB y se queda fuera`);
        return null;
      }
      return {
        fichero,
        tipo: esVideo ? 'video' : 'imagen',
        ext,
        bytes: size,
        // EL TIPO LO DICE X, no el audio. `animated_gif` es exactamente lo que
        // la red llama gif, asi que no hace falta adivinarlo por la pista de
        // sonido: eso se queda para lo que llegue por yt-dlp.
        ...(tipo === 'animated_gif' ? { animado: true } : {}),
      };
    } catch (e) {
      logger.info(`redes: no pude bajar un medio del tuit (${e.message.slice(0, 60)})`);
      await fs.remove(fichero).catch(() => {});
      return null;
    }
  }));
  const medios = bajados.filter(Boolean);
  return { medios, texto, ...(porFx ? { porFx } : {}) };
}

// ─── UN TUIT DE FOTOS SON FOTOS, NO UN PASE ─────────────────────────────────
//
// `porYtDlpFotos` monta un video-pase con las fotos encadenadas, y eso esta
// bien para una publicacion de Instagram con musica: la cancion es la mitad de
// lo que se comparte. En X no hay cancion, y un tuit con dos fotos convertido
// en un video de dos diapositivas es peor que las dos fotos.
//
// Asi que aqui se bajan tal cual y se devuelven como una lista. El comando ya
// sabe mandar varias en un album —lo hace con *!pin*— y una sola sale como una
// foto normal.
async function porFotosSueltas(url) {
  let crudo = null;
  try {
    crudo = await ytdlpCon(['-J', '--no-warnings', '--ignore-no-formats-error', url], url, 60000);
  } catch (e) {
    logger.info(`redes: yt-dlp no supo describir el enlace (${e.message.slice(0, 80)})`);
    return null;
  }
  let ficha = null;
  try { ficha = JSON.parse(crudo); } catch { return null; }
  const fotos = fotosDeFicha(ficha);
  if (!fotos.length) return null;

  // A la vez y en su orden, por lo mismo que en `porX`: son fotos sueltas de
  // una misma publicacion, ninguna depende de la anterior, y el orden es el de
  // quien la publico.
  const bajadas = await Promise.all(fotos.slice(0, TOPE_FOTOS_X).map(async (enlace, i) => {
    const ext = extensionDe(enlace);
    const fichero = path.join(TEMP_DIR, `red_${Date.now()}_${i}_${Math.random().toString(36).slice(2)}.${esImagen(ext) ? ext : 'jpg'}`);
    try {
      await downloadUrlToFile(enlace, fichero, TOPE_WHATSAPP);
      const { size } = await fs.stat(fichero);
      // Una miniatura de 3 KB no es la foto del tuit: es el icono de la cuenta.
      if (size < 4096) { await fs.remove(fichero).catch(() => {}); return null; }
      if (size > TOPE_WHATSAPP) { await fs.remove(fichero).catch(() => {}); return null; }
      return { fichero, tipo: 'imagen', ext: extensionDe(fichero) || 'jpg', bytes: size };
    } catch (e) {
      logger.info(`redes: no pude bajar una foto del tuit (${e.message.slice(0, 60)})`);
      await fs.remove(fichero).catch(() => {});
      return null;
    }
  }));
  const medios = bajadas.filter(Boolean);
  if (!medios.length) return null;
  logger.info(`redes: el enlace no traia video, son ${medios.length} foto(s)`);
  return medios;
}

// Devuelve el pase ya montado, o null si ahi no habia fotos tampoco.
// `cancion` es el fichero de audio que ya se hubiera bajado, si lo hay.
async function porYtDlpFotos(url, cancion = null, yaNoHaceFaltaLaRed = null) {
  let crudo = null;
  try {
    crudo = await ytdlpCon(['-J', '--no-warnings', '--ignore-no-formats-error', url], url, 60000);
  } catch (e) {
    logger.info(`redes: yt-dlp no supo describir el enlace (${e.message.slice(0, 80)})`);
    return null;
  }
  let ficha = null;
  try { ficha = JSON.parse(crudo); } catch { return null; }
  const fotos = fotosDeFicha(ficha);
  if (!fotos.length) return null;
  logger.info(`redes: no era un vídeo, son ${fotos.length} foto(s); monto el pase`);
  return montarPase(fotos, null, cancion, yaNoHaceFaltaLaRed);
}

// `soltarHueco` llega de `traer`, que es quien tiene cogido el hueco de
// descarga: el pase de fotos lo suelta en cuanto ya no hace falta la red. Aqui
// se usaba sin recibirlo, y un carrusel de fotos de Instagram o TikTok que
// yt-dlp no veia como video reventaba con «soltarHueco is not defined» en vez
// de montar el pase.
async function porYtDlp(url, plataforma, soltarHueco = null) {
  const base = path.join(TEMP_DIR, `red_${Date.now()}_${Math.random().toString(36).slice(2)}`);
  // EL MEJOR, AUNQUE NO QUEPA: SE AJUSTA DESPUES. El tope era el de WhatsApp
  // (16 MB) y yt-dlp ABORTABA en cuanto el mejor formato se pasaba: ni bajaba
  // nada ni dejaba nada que ajustar, y el *!ig* de un reel largo contestaba «no
  // he podido traerlo» con el reel ahi. Ahora el tope es el de la bajada (40
  // MB) y lo que no quepa lo ajusta `ajustarParaWhatsApp`, igual que lo que
  // llega por la API. No se pide un formato peor que quepa: es la misma copia
  // peor que el dueño no quiere (capa 84).
  const args = [
    '-f', PLATAFORMAS[plataforma].formato,
    '--no-playlist', '--no-warnings', '--no-progress',
    // CUATRO TROZOS A LA VEZ (20 oct). Lo que piden X y Pinterest suele ser
    // HLS: el vídeo llega en decenas de trozos y yt-dlp los baja de uno en uno,
    // pagando el viaje de ida y vuelta en cada uno. Con cuatro en paralelo,
    // como hace un navegador, el viaje se solapa. Un fichero entero (TikTok)
    // no tiene trozos y no cambia nada.
    '--concurrent-fragments', '4',
    // El tope va aquí y no después de bajar: cortar a los 40 MB cuando ya están
    // en disco es gastar el ancho de banda igual.
    '--max-filesize', `${Math.floor(TOPE_BAJADA / 1048576)}M`,
    '-o', `${base}.%(ext)s`,
    url,
  ];
  // INSTAGRAM NO BLOQUEA: ESTRANGULA. Y esa diferencia lo es todo.
  //
  // Probado con tres reels reales, seguidos: el primero salio, los otros dos
  // fallaron con «Instagram sent an empty media response», que su propio mensaje
  // atribuye a falta de sesion. No era eso. Repetidos unos segundos despues, los
  // dos salieron a la primera. Lo que hay es un limite por IP y por rato, no una
  // puerta cerrada — y explica lo que veia el dueño: «hay videos de IG que no
  // envia», unos si y otros no, sin patron aparente.
  //
  // Asi que se reintenta con espera creciente en vez de rendirse. Ocupa el hueco
  // de descarga unos segundos mas; la alternativa es contestar que no a algo que
  // habria salido.
  const REINTENTOS = [0, 4000, 9000];
  let ultimo = null;
  for (const espera of REINTENTOS) {
    if (espera) await new Promise((r) => setTimeout(r, espera));
    try { await ytdlpCon(args, url, TIEMPO_MAXIMO); ultimo = null; break; } catch (e) {
      ultimo = e;
      const estrangulado = /empty media response|rate.?limit|429|too many|temporarily/i.test(e.message || '');
      if (!estrangulado) break;
    }
  }
  if (ultimo) {
    // «No video formats found» no es un fallo de red ni un bloqueo: es que eso
    // no es un video. Antes de rendirse, se le piden las fotos.
    //
    // PERO NO A TODAS LAS PLATAFORMAS IGUAL. Esto monta un PASE: un video con
    // las fotos encadenadas, que es lo correcto para una publicacion de
    // Instagram —la cancion es la mitad de lo que se comparte— y lo incorrecto
    // para un tuit, donde no hay cancion y dos fotos convertidas en un video de
    // dos diapositivas se ven peor que las dos fotos.
    //
    // Las plataformas marcadas `puedeSerFoto` dejan pasar el error a proposito:
    // `traer` lo recoge y baja las fotos sueltas, que es lo que hay que mandar.
    // Sin esta linea el rescate de `traer` no llega a ejecutarse nunca.
    if (esSinVideo(ultimo.message) && !PLATAFORMAS[plataforma]?.puedeSerFoto) {
      const pase = await porYtDlpFotos(url, null, soltarHueco);
      if (pase) return pase;
    }
    throw ultimo;
  }

  const dir = path.dirname(base);
  const prefijo = path.basename(base);
  const dejados = (await fs.readdir(dir)).filter((f) => f.startsWith(prefijo));
  if (!dejados.length) return null;
  // Si dejó varios (vídeo y audio sin juntar), el bueno es el más grande.
  let elegido = null;
  let mayor = -1;
  for (const f of dejados) {
    const lleno = path.join(dir, f);
    const { size } = await fs.stat(lleno).catch(() => ({ size: 0 }));
    if (size > mayor) { mayor = size; elegido = lleno; }
  }
  // Y lo que no se eligió no se queda ocupando disco hasta el barrido.
  for (const f of dejados) {
    const lleno = path.join(dir, f);
    if (lleno !== elegido) await fs.remove(lleno).catch(() => {});
  }
  return elegido;
}

// Devuelve { fichero, tipo } o lanza con un motivo que se le puede enseñar a
// alguien. El hueco de descarga es el MISMO que usa !play a propósito: son dos
// a la vez para todo el bot, y eso es lo que impide que cuatro enlaces seguidos
// dejen la máquina sin ancho de banda ni RAM.
// `avisar(texto, segundos)` es para quien espera: se llama cuando empieza algo
// que va para rato (recodificar), con lo que se calcula que tardara.
async function traer(url, plataforma, { avisar = null, vistaPrevia = null } = {}) {
  await acquireDownloadSlot();

  // ─── EL HUECO ES PARA LA RED, NO PARA EL FFMPEG ────────────────────────
  //
  // Hay DOS huecos de descarga para todo el bot, y existen para que cuatro
  // enlaces seguidos no dejen la maquina sin ancho de banda. Pero se soltaban
  // al final del todo, y por el camino quedaba dentro el trabajo de CPU:
  //
  //   · `conAudioNivelado`, que mide y reencodea el audio. Medido con un clip
  //     de 20 s: 517 ms — y eso en una maquina de CUATRO nucleos, no en la de
  //     uno que lo va a correr de verdad.
  //   · el x264 del pase de diapositivas, que es lo mas caro que hace el bot.
  //
  // Medio segundo largo de hueco ocupado sin mover un byte. Y como *!play* usa
  // ESTOS MISMOS dos huecos, un *!tt* nivelando audio era un *!play* que ni
  // siquiera podia empezar a bajar.
  //
  // Asi que se suelta en cuanto los bytes estan en disco. Lo que viene despues
  // no toca la red; y lo que si la toca —el pase, que baja sus propias fotos—
  // avisa por `yaNoHaceFaltaLaRed` cuando termina de bajarlas, y suelta ahi.
  //
  // La marca no es un detalle: soltar dos veces devolveria un hueco que no se
  // tiene y el tope dejaria de ser un tope. El `finally` sigue puesto como red
  // de seguridad para las salidas por error.
  let hueco = true;
  const soltarHueco = () => { if (hueco) { hueco = false; releaseDownloadSlot(); } };

  let fichero = null;
  // Lo que contestaron X y fxtwitter cuando un tuit no sale por la ficha.
  let previoX = null;
  try {
    // EL ENLACE DE COMPARTIR SE SIGUE UNA VEZ, AQUÍ, y lo que viene detrás
    // —la API, los espejos y yt-dlp— recibe la publicación (ver
    // enlaceDeCompartido). A yt-dlp el /share/ le llegaba tal cual y lo
    // trataba como una página cualquiera: «[generic] … HTTP Error 429».
    let compartido = null;
    if (plataforma === 'instagram' && /\/share\//i.test(String(url))) {
      const dePrevia = publicacionDePrevia(url, vistaPrevia);
      const seguido = dePrevia ? { enlace: dePrevia } : await enlaceDeCompartido(url);
      if (dePrevia) logger.info('redes: el /share/ sale de la vista previa del mensaje');
      const fuera = seguido.enlace ? null : await compartidoDeFuera(url);
      if (fuera?.enlace) logger.info(`redes: el /share/ lo sigue ${fuera.por}`);
      if (seguido.enlace || fuera?.enlace) url = seguido.enlace || fuera.enlace;
      else {
        compartido = `no pude seguir el enlace de compartir (${seguido.motivo || 'no salta'}; ${fuera.motivo}; ${resumenPrevia(url, vistaPrevia)})`;
        logger.warn(`redes: ${compartido}`);
        // Las páginas lo siguieron y no lleva a ninguna publicación: privada,
        // borrada o mal copiada. Eso se dice, no «no he podido».
        if (fuera.noSalta) throw Object.assign(new Error(NO_PUBLICA), { noPublica: true, detalle: compartido });
        // Sin el código ningún espejo puede, y yt-dlp solo alargaría el
        // bloqueo: se dice en el grupo y no se insiste.
        if (seguido.bloqueado && seguido.sinSesion) {
          throw Object.assign(new Error(SIN_COMPARTIR), { compartidoBloqueado: true, detalle: compartido });
        }
      }
    }
    let fallaApi = null;
    try {
      fichero = await porApi(url, plataforma, soltarHueco);
      if (!fichero && API_DE[plataforma]) fallaApi = 'la API no devolvió ningún enlace';
    } catch (e) {
      // QUE NO QUEPA NO ES QUE LA API FALLARA. Sale entero y se corta aqui:
      // yt-dlp lleva el MISMO tope, asi que probarlo es esperar veinte segundos
      // para decir lo mismo peor — y con el mensaje de yt-dlp pegado detras,
      // que a quien pego el enlace no le dice nada.
      if (e.demasiadoGrande) throw e;
      fallaApi = e.message;
      logger.warn(`redes: la API falló para ${plataforma}: ${e.message}`);
    }
    // ─── X VA POR SU FICHA PUBLICA, Y VA ANTES QUE YT-DLP ────────────────
    //
    // yt-dlp saca el video de un tuit, pero NO las fotos: contra un tuit con
    // foto contesta cero formatos y cero miniaturas, asi que el comando decia
    // «no he podido traerlo» con la foto delante. La ficha publica las da
    // todas, dice de que tipo es cada medio, y de paso trae el texto.
    //
    // Se devuelve aqui mismo porque un tuit puede traer VARIOS medios, y eso no
    // cabe en el `fichero` suelto con el que sigue el resto de la funcion.
    if (!fichero && plataforma === 'x') {
      try {
        const tuit = await porX(url);
        if (tuit && tuit.medios.length) return tuit;
        // EL TUIT DE SOLO TEXTO SE MANDA COMO TEXTO (dueño, 3 dic: «haz que el
        // comando /x pueda pasar textos de tweets»). Antes se contestaba «ese
        // tuit no trae ni fotos ni vídeo». Sin texto tampoco, eso sigue.
        if (tuit && tuit.texto) return { medios: [], texto: tuit.texto, autor: tuit.autor || null, soloTexto: true };
        if (tuit) throw new Error('ese tuit no trae ni fotos ni vídeo');
      } catch (e) {
        // El tuit borrado sale entero: probar yt-dlp contra algo que no existe
        // es esperar veinte segundos para decir lo mismo peor.
        if (/no trae ni fotos/.test(e.message) || e.tuitFuera) throw e;
        // SE APUNTA, no solo se loguea. Si la ficha no contesta —X estrangula
        // a las IP de datacenter, y una VPS es exactamente eso— lo unico que
        // queda es yt-dlp, que para X necesita pedirle un permiso a la MISMA
        // puerta y se lo encuentra igual de cerrada. El grupo ve «no he podido
        // traerlo» y el dueño no tiene forma de saber por que.
        //
        // Con esto sale en `npm run estado` con el motivo textual, que es donde
        // ya salen los de TikTok, Instagram y Pinterest. Y se guarda para el
        // apunte del final: si yt-dlp tampoco puede, su error no tapa lo que
        // dijeron X y fxtwitter (15 dic).
        previoX = String(e.message || e);
        apuntarFallo('x', previoX);
        logger.warn(`redes: ${previoX.slice(0, 160)}; pruebo con yt-dlp`);
      }
    }

    // Pinterest tiene via propia y va ANTES que yt-dlp: yt-dlp solo entiende
    // pines de video, y la mayoria son fotos.
    if (!fichero && plataforma === 'pinterest') {
      try {
        fichero = await porPinterest(url);
      } catch (e) {
        logger.warn(`redes: pinterest por etiquetas falló: ${e.message}`);
      }
    }
    // Instagram por los espejos, y antes que yt-dlp: desde un servidor y sin
    // sesión, a yt-dlp Instagram le contesta 429 (ver porEspejoIg). Lo que
    // digan va en el motivo final: `npm run estado` solo guarda el último.
    //
    // Un vídeo suelto sigue por aquí abajo como el de cualquier red. Las fotos
    // y los carruseles vuelven en lista, como un tuit, y salen en álbum.
    let fallaEspejos = null;
    let noPublica = false;
    let carrusel = null;
    if (!fichero && plataforma === 'instagram') {
      try {
        const espejo = await porEspejoIg(url);
        if (espejo && espejo.medios) carrusel = espejo.medios;
        else fichero = espejo;
      } catch (e) {
        if (e.demasiadoGrande) throw e;
        fallaEspejos = e.message;
        noPublica = e.noPublica === true;
        if (!noPublica || haySesionIg()) logger.warn(`redes: los espejos de Instagram fallaron (${e.message.slice(0, 80)}); pruebo con yt-dlp`);
      }
    }
    if (carrusel) return await carruselListo(carrusel, soltarHueco, avisar);
    // PRIVADA O BORRADA Y SIN SESIÓN, YT-DLP NO SE PRUEBA: sin sesión
    // Instagram le manda a entrar, y eran veinte segundos (medido: 19) para
    // acabar diciendo lo mismo. Con la sesión del dueño sí, que igual la ve.
    if (!fichero && noPublica && !haySesionIg()) {
      logger.warn(`redes: instagram, no se ve sin cuenta: ${String(fallaEspejos).slice(0, 300)}`);
      throw Object.assign(new Error(NO_PUBLICA), { noPublica: true });
    }
    // EL MOTIVO DE LA API NO LO TAPA EL DE YT-DLP. Con una API puesta, el fallo
    // que importa es el suyo: yt-dlp es el respaldo y se sabe que esta
    // bloqueado, asi que contar SOLO su mensaje decia «la web bloquea al
    // servidor» cuando lo que habia pasado era otra cosa, y mandaba a arreglar
    // donde no era.
    // Con Instagram bloqueando al servidor y sin sesión, yt-dlp no se lanza:
    // le preguntaría a instagram.com y alargaría el bloqueo.
    if (!fichero && plataforma === 'instagram' && !haySesionIg() && igBloqueado()) {
      const antes = [compartido, fallaApi, fallaEspejos && `los espejos: ${fallaEspejos}`].filter(Boolean).join(' · ');
      throw new Error(`${antes ? `${antes} · ` : ''}y yt-dlp no se prueba: Instagram bloquea al servidor sin sesión`);
    }
    try {
      if (!fichero) fichero = await porYtDlp(url, plataforma, soltarHueco);
    } catch (e) {
      // Si Instagram le manda a entrar o le corta por exceso, queda apuntado.
      if (plataforma === 'instagram' && !haySesionIg() && /login page|rate.?limit|HTTP Error 429|Too Many Requests/i.test(String(e.message || ''))) {
        marcarBloqueoIg('yt-dlp: ' + String(e.message).slice(0, 60));
      }
      // UN TUIT DE FOTOS NO ES UN FALLO. yt-dlp contesta «No video formats
      // found» y hasta aqui eso moria como error, asi que *!x* con un tuit de
      // fotos —la mitad de lo que se comparte— decia «no he podido traerlo».
      // Se le vuelve a preguntar por las imagenes antes de darlo por perdido.
      if (PLATAFORMAS[plataforma]?.puedeSerFoto) {
        const fotos = await porFotosSueltas(url).catch(() => null);
        if (fotos) return { medios: fotos };
      }
      const antes = [compartido, fallaApi, fallaEspejos && `los espejos: ${fallaEspejos}`].filter(Boolean).join(' · ');
      const todo = antes ? `${antes} · y yt-dlp: ${e.message}` : e.message;
      // Lo que no se ve sin cuenta se dice en el grupo con esas palabras, y el
      // detalle se queda en el log.
      if (noPublica) {
        logger.warn(`redes: instagram, no se ve sin cuenta: ${todo.slice(0, 300)}`);
        throw Object.assign(new Error(NO_PUBLICA), { noPublica: true });
      }
      throw new Error(todo);
    }
    if (!fichero) throw new Error(fallaApi || 'no pude sacar el vídeo de ahí');

    const { size } = await fs.stat(fichero);
    if (size < 1024) throw new Error('lo que bajó está vacío');
    // EL TOPE ES EL DE WHATSAPP. MAX_BYTES son los mismos 16 MB y viene de
    // !play, donde el limite es el ancho de banda. Aqui manda otra cosa: el
    // cliente de WhatsApp no acepta video por encima de 16 MB, asi que mandar
    // 20 no es «un poco grande», es un envio que falla o que a la otra persona
    // no le llega. Mas alla de ese numero no sirve de nada.
    //
    // Y A UN VIDEO SE LE MIRA DESPUES DE AJUSTARLO, NO ANTES. Estaba aqui
    // arriba para todo, y entonces el ajuste que hace caber un video grande no
    // llegaba a ejecutarse nunca: la API bajaba el 1080 de 22 MB —hasta 40, a
    // proposito, para ajustarlo— y esta linea lo tiraba con un «pesa 22 MB».
    const pesaDemasiado = (bytes) => new Error(`pesa ${Math.round(bytes / 1048576)} MB y WhatsApp no pasa de ${Math.floor(TOPE_WHATSAPP / 1048576)}`);

    let ext = extensionDe(fichero) || (fichero.split('.').pop() || '').toLowerCase();
    let tipo = esImagen(ext) ? 'imagen' : 'video';
    if (tipo !== 'video' && size > TOPE_WHATSAPP) throw pesaDemasiado(size);

    if (tipo === 'video') {
      // ULTIMA RED: venga de la API, de yt-dlp o de donde sea, lo que se manda
      // como video tiene que TENER video. WhatsApp contesta «something is wrong
      // with the video file» y quien lo pego no se entera de por que.
      const medio = await analizarMedio(fichero);
      if (medio.probado && !medio.video) {
        // EL OTRO CAMINO DE UNA PUBLICACION DE FOTOS, y estaba abierto.
        //
        // Cuando no hay API, yt-dlp baja lo unico que encuentra: la cancion. No
        // da error —el fichero existe y es valido— asi que la rama de «no video
        // formats» no se enteraba y esto acababa aqui, en un mensaje que dice
        // la verdad y deja al que pego el enlace sin su publicacion. Se le
        // vuelve a preguntar por las fotos, y la cancion ya bajada es la del
        // pase: no se pide dos veces.
        const pase = await porYtDlpFotos(url, medio.audio ? fichero : null, soltarHueco);
        if (pase) {
          await fs.remove(fichero).catch(() => {});
          fichero = pase;
          ext = extensionDe(fichero) || 'mp4';
          tipo = esImagen(ext) ? 'imagen' : 'video';
          const s3 = await fs.stat(fichero);
          if (s3.size > TOPE_WHATSAPP) throw new Error(`pesa ${Math.round(s3.size / 1048576)} MB y WhatsApp no pasa de ${Math.floor(TOPE_WHATSAPP / 1048576)}`);
          return { fichero, tipo, ext, bytes: s3.size };
        }
        throw new Error(medio.audio
          ? 'eso no es un vídeo: el enlace solo trae la canción (suele pasar con las publicaciones de fotos)'
          : 'eso no trae vídeo');
      }
      // ─── UN GIF NO ES UN VIDEO MUDO, Y WHATSAPP NO LO SABE SOLO ───────
      //
      // X sirve los GIF como MP4 sin pista de audio: es lo mismo que hace la
      // propia app y por eso alli se ven en bucle y sin controles. Mandado como
      // video corriente llega como un clip mudo con su boton de play, que es
      // justo lo que el dueño no pidio cuando dijo «la foto, gif o video de X».
      //
      // `gifPlayback` es lo que le dice a WhatsApp que lo trate como GIF. No
      // convierte nada: los bytes son los mismos, y el propio bot ya lo usa en
      // las acciones y en *!tovid* por este mismo motivo.
      //
      // Se decide por la AUSENCIA DE AUDIO y no por la extension: un .mp4 es un
      // .mp4 en los dos casos, y lo unico que de verdad separa un GIF de un
      // video corto es que el GIF no suena.
      // SOLO DONDE LA REGLA ES CIERTA. Esta marca la puse para X y la escribi
      // en la rama generica, asi que se la estaba aplicando tambien a *!tt*,
      // *!ig* y *!pin*: un TikTok sin musica pasaba a mandarse en bucle y sin
      // boton de play. Nadie pidio eso y antes no pasaba.
      //
      // En X la regla es de la propia red —sus gif son mp4 mudos— y ademas solo
      // hace falta cuando la ficha publica no contesta y hay que tirar de
      // yt-dlp: por la ficha el tipo viene dicho y no hay que adivinarlo.
      const animado = PLATAFORMAS[plataforma]?.gifsSinAudio ? esAnimado(medio) : false;

      // Y sin audio no hay nada que nivelar: el nivelador arranca un ffmpeg
      // para no tocar nada.
      if (animado) {
        if (size > TOPE_WHATSAPP) throw pesaDemasiado(size);
        return { fichero, tipo, ext, bytes: size, animado: true };
      }

      // AQUI SE SUELTA, Y NO ANTES. Lo tuve un rato justo despues de la bajada
      // y estaba mal: por encima queda el camino del pase de fotos, que vuelve
      // a bajar —las fotos del carrusel— y se habria quedado sin hueco, que es
      // justo lo que el tope existe para evitar. Ese camino trae su propio
      // aviso y suelta cuando termina de bajar.
      //
      // De esta linea en adelante no se toca la red: lo que queda —ajustar y
      // nivelar— trabaja sobre un fichero que ya esta en disco. Antes era medio
      // segundo; desde que el ajuste puede recodificar un 1080, pueden ser
      // veinticinco. Razon de mas para soltar el hueco aqui: mientras uno
      // recodifica, otro puede estar bajando.
      soltarHueco();

      // PRIMERO SE HACE QUE QUEPA, DESPUES SE NIVELA EL AUDIO. En ese orden
      // por dos razones: el ajuste ya reencodea el audio a 128k, asi que
      // nivelar antes seria trabajo tirado; y el nivelado copia el video tal
      // cual, o sea que no deshace lo que el ajuste acaba de hacer.
      //
      // `fichero` se va actualizando paso a paso: cada paso borra lo que
      // recibe cuando saca uno nuevo, y si algo falla despues, el `catch` de
      // abajo tiene que borrar el que existe, no uno que ya no esta.
      fichero = await ajustarParaWhatsApp(fichero, avisar);
      fichero = await conAudioNivelado(fichero);
      ext = extensionDe(fichero) || 'mp4';
      const { size: final } = await fs.stat(fichero).catch(() => ({ size }));
      if (final > TOPE_WHATSAPP) throw pesaDemasiado(final);
      return { fichero, tipo, ext, bytes: final };
    }
    return { fichero, tipo, ext, bytes: size };
  } catch (e) {
    if (fichero) await fs.remove(fichero).catch(() => {});
    const motivo = e.detalle ? `${e.message} (${e.detalle})` : e.message;
    apuntarFallo(plataforma, previoX ? `${previoX} · y yt-dlp: ${motivo}` : motivo);
    throw e;
  } finally {
    // Red de seguridad: si se sale por error antes de llegar a donde se suelta,
    // el hueco vuelve igual. La marca impide que se devuelva dos veces.
    soltarHueco();
  }
}

// `hayApi` lo usa `npm run estado` para no pedir yt-dlp a quien ya tiene las
// tres plataformas resueltas por fuera.
const hayApi = (plataforma) => !!API_DE[plataforma];

module.exports = {
  _ajustarParaWhatsApp: ajustarParaWhatsApp,
  _techoDeBitrate: techoDeBitrate,
  _segundosDeRecodificar: segundosDeRecodificar,
  _salidaDe: salidaDe,
  _REPRODUCE_BIEN: REPRODUCE_BIEN,
  _TOPE_WHATSAPP: TOPE_WHATSAPP,
  _TOPE_BAJADA: TOPE_BAJADA,
  esPerfil, traer, buscar, _aTandasDe: aTandasDe, _fotoEnteraPorBordes: fotoEnteraPorBordes, _tokenDeX: tokenDeX, buscarVarios, datosDeGif, prepararGif, _porFotosSueltas: porFotosSueltas, esAnimado, _porX: porX, _fichaDeFx: fichaDeFx, _tuitDeFx: tuitDeFx, _textoDeTuit: textoDeTuit, _textoCompletoDeTuit: textoCompletoDeTuit, _mejorVariante: mejorVariante, _variantesMp4: variantesMp4, _varianteQueCabe: varianteQueCabe, _pinesDe: pinesDe, _pinesDeResultados: pinesDeResultados, _huellaDe: huellaDe, _PIN: PIN, _olvidarGalletas: () => { galletasGuardadas = null; }, _ordenarPines: ordenarPines, _siguientePin: siguientePin, _puntuar: puntuar, _textoDePin: textoDePin, _olvidarVistos: () => { vistosPorClave.clear(); }, _marcarVisto: marcarVisto, enlaceDe, plataformaDe, hayApi, hayComoTraer, ultimosFallos, PLATAFORMAS, _porYtDlp: porYtDlp, _porApi: porApi, _porPinterest: porPinterest, _conAudioNivelado: conAudioNivelado, _medirAudio: medirAudio, _analizarMedio: analizarMedio, _API_DE: API_DE,
  _porEspejoIg: porEspejoIg, _codigoIg: codigoIg, _codigoDeCompartido: codigoDeCompartido, _publicacionDePrevia: publicacionDePrevia, _compartidoDeFuera: compartidoDeFuera, haySesionIg, estadoSesionIg, formaSesionIg, estadoBloqueoIg, _sesionIgDelEnv: sesionIgDelEnv, _olvidarBloqueoIg: () => { anonimoBloqueadoHasta = 0; ultimaSondaIg = 0; bloqueoLeido = true; try { require('fs').rmSync(BLOQUEO_IG, { force: true }); } catch {} }, _tocaSondaIg: () => { ultimaSondaIg = 0; }, _olvidarEspejosCaidos: () => { espejoCaidoHasta.clear(); }, ESPEJOS_IG, TOPE_CARRUSEL_IG,
  _montarPase: montarPase, _comoEnlaces: comoEnlaces, _porYtDlpFotos: porYtDlpFotos, _fotosDeFicha: fotosDeFicha, _esSinVideo: esSinVideo, _extensionDe: extensionDe, _imagenesDe: imagenesDe, _musicaDe: musicaDe, _medirFichero: medirFichero };
