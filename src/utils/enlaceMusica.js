'use strict';

// UNA CANCIÓN PEDIDA CON SU ENLACE (24 dic).
//
// *!play* baja de YouTube. Con un enlace de Spotify o de Apple Music buscaba en
// YouTube el propio enlace, y salía «No encontré esa canción» o una cualquiera.
// Los dos dicen qué canción es sin cuenta ni clave: Spotify en la página de su
// reproductor para webs y Apple en su buscador público. Solo se les pregunta
// eso, y lo que dura; el audio sigue saliendo de YouTube, como siempre.
//
// La dirección que se pide la arma el bot con el identificador. Lo que escribe
// la gente no se visita nunca, salvo un spotify.link, que es de Spotify.

const axios = require('axios');
const logger = require('./logger');

const TOPE_MS = 6000;
const MAX_SABIDAS = 300;

const YOUTUBE = /(?:https?:\/\/)?(?:[\w-]+\.)*(?:youtube\.com\/(?:watch\?(?:[^\s]*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)[\w-]{11}/i;
const SPOTIFY = /(?:(?:https?:\/\/)?open\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?|spotify:)(track|album|playlist|artist|episode|show)[/:]([a-z0-9]{22})/i;
const SPOTIFY_CORTO = /(?:https?:\/\/)?spotify\.(?:app\.)?link\/([a-z0-9]{6,20})/i;
const APPLE = /(?:https?:\/\/)?(?:geo\.)?(?:music|itunes)\.apple\.com\/(?:([a-z]{2})\/)?([a-z-]+)\/([\w%.~/-]*)(\?[\w%.~=&-]*)?/i;
// De música, pero no de una canción de las de arriba: una lista de YouTube, o
// una web de la que el bot no sabe leer nada.
const OTRA_WEB = /(?:https?:\/\/)?(?:[\w-]+\.)*(?:youtube\.com|soundcloud\.com|deezer\.com|deezer\.page\.link|tidal\.com|music\.amazon\.[a-z.]{2,6}|shazam\.com)\/[^\s]*/i;

// Qué enlace hay en el texto, o null si no hay ninguno:
//   sitio    'youtube', 'spotify', 'apple', 'otro', o null si no es de música
//   tipo     'cancion', 'corto' (hay que seguirlo) u 'otro' (un disco, una lista…)
//   escrito  el trozo del texto que es el enlace
function enlaceDeMusica(texto) {
  const t = String(texto || '');
  const y = YOUTUBE.exec(t);
  if (y) return { sitio: 'youtube', tipo: 'cancion', id: y[0].slice(-11), escrito: y[0] };
  const s = SPOTIFY.exec(t);
  if (s) return { sitio: 'spotify', tipo: s[1].toLowerCase() === 'track' ? 'cancion' : 'otro', id: s[2], escrito: s[0] };
  const c = SPOTIFY_CORTO.exec(t);
  if (c) return { sitio: 'spotify', tipo: 'corto', id: c[1], escrito: c[0] };
  const a = APPLE.exec(t);
  if (a) {
    // En un disco, la canción es la `i` de detrás; en /song/, el número del final.
    const id = (/[?&]i=(\d{5,})/.exec(a[4] || '') || [])[1]
      || (a[2].toLowerCase() === 'song' ? (/(\d{5,})\/?$/.exec(a[3]) || [])[1] : null);
    return { sitio: 'apple', tipo: id ? 'cancion' : 'otro', id: id || null, pais: (a[1] || 'us').toLowerCase(), escrito: a[0] };
  }
  const o = OTRA_WEB.exec(t);
  if (o) return { sitio: 'otro', tipo: 'otro', id: null, escrito: o[0] };
  const x = /https?:\/\/\S+/i.exec(t);
  return x ? { sitio: null, tipo: 'otro', id: null, escrito: x[0] } : null;
}

// Lo que la gente escribiría: el título a pelo y el primer artista. Fuera los
// colaboradores y «Remastered 2009», que en YouTube no van en el título y
// contarían como palabras que faltan. «Live», «Acoustic» o «Remix» se quedan:
// eso es otra versión, y es la que han pedido.
function consultaDe(titulo, artista) {
  const limpio = String(titulo || '')
    .replace(/\s*[([](?:feat|ft|con|with)\.?\s[^)\]]*[)\]]/gi, '')
    .replace(/\s*[-–([]\s*(?:\d{4}\s+)?(?:digital(?:ly)?\s+)?remaster(?:ed|izado)?(?:\s+version)?(?:\s+\d{4})?\s*[)\]]?\s*$/i, '')
    .replace(/\s+/g, ' ').trim();
  return [limpio || String(titulo || '').trim(), String(artista || '').trim()].filter(Boolean).join(' ').slice(0, 150);
}

// La ficha que va dentro de open.spotify.com/embed/track/<id>.
function leerSpotify(html) {
  const m = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(String(html || ''));
  if (!m) return null;
  const e = JSON.parse(m[1])?.props?.pageProps?.state?.data?.entity;
  if (!e?.name || e.type !== 'track') return null;
  return { consulta: consultaDe(e.name, e.artists?.[0]?.name), segundos: Math.round(Number(e.duration) / 1000) || null };
}

// Lo que contesta itunes.apple.com/lookup.
function leerApple(datos) {
  const d = typeof datos === 'string' ? JSON.parse(datos) : datos;
  const x = (d?.results || []).find((r) => r.trackName && (r.kind === 'song' || r.wrapperType === 'track'));
  if (!x) return null;
  return { consulta: consultaDe(x.trackName, x.artistName), segundos: Math.round(Number(x.trackTimeMillis) / 1000) || null };
}

const pedir = async (url, tipo) => (await axios.get(url, {
  timeout: TOPE_MS,
  maxContentLength: 2 * 1024 * 1024,
  maxRedirects: 0,
  validateStatus: (s) => s < 400,
  responseType: tipo,
  headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)', 'Accept-Language': 'es' },
}));

const sabidas = new Map();   // sitio:id -> { consulta, segundos }
const claveDe = (e) => `${e.sitio}:${e.id}`;

// Lo que ya se sabe sin salir a la red: un vídeo de YouTube es su propia
// consulta, y una canción ya leída se recuerda.
function yaSabida(e) {
  if (e?.sitio === 'youtube' && e.id) return { consulta: `https://youtu.be/${e.id}`, segundos: null };
  return (e && sabidas.get(claveDe(e))) || null;
}

// Qué canción es: { consulta, segundos }; { otro: true } si el enlace corto
// resulta ser de una lista o de un disco; null si no se ha podido saber.
async function cancionDeEnlace(enlace) {
  if (yaSabida(enlace)) return yaSabida(enlace);
  let pista = null;
  try {
    let e = enlace;
    if (e.tipo === 'corto') {
      // A quien pide la vista previa le da una página con el enlace de verdad, o
      // un salto a él.
      const r = await pedir(`https://spotify.link/${e.id}`, 'text');
      e = enlaceDeMusica(`${r.headers?.location || ''} ${r.data || ''}`);
      if (e?.sitio !== 'spotify' || e.tipo === 'corto') return null;
      if (e.tipo !== 'cancion') return { otro: true };
    }
    const tienda = async (pais) => leerApple((await pedir(`https://itunes.apple.com/lookup?id=${e.id}&country=${pais}`, 'json')).data);
    pista = e.sitio === 'spotify'
      ? leerSpotify((await pedir(`https://open.spotify.com/embed/track/${e.id}`, 'text')).data)
      // Si no sale en la tienda de su país, en la de Estados Unidos.
      : (await tienda(e.pais)) || (e.pais === 'us' ? null : await tienda('us'));
  } catch (err) {
    logger.warn(`!play: no pude leer el enlace de ${enlace.sitio} (${String(err.message).slice(0, 80)})`);
    return null;
  }
  if (!pista?.consulta) return null;
  if (sabidas.size >= MAX_SABIDAS) sabidas.delete(sabidas.keys().next().value);
  sabidas.set(claveDe(enlace), pista);
  return pista;
}

module.exports = { enlaceDeMusica, cancionDeEnlace, yaSabida, _consultaDe: consultaDe };
