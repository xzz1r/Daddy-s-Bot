const { downloadAudio, MAX_BYTES } = require('../utils/downloader');
const { cleanTemp } = require('../utils/helpers');
const { incrementStat } = require('../utils/state');
const { getCached, setCached, listCached, clearCache } = require('../utils/musicCache');
const { enlaceDeMusica, cancionDeEnlace, yaSabida } = require('../utils/enlaceMusica');
const { getSender, canonicalJid, isMainOwner } = require('../utils/wa');
const { cobrar, devolver, textoSinSaldo, notaSinCobro, SIN_SERVICIO } = require('../utils/auraCobro');
const { fraseCooldown, PLAY } = require('../data/cooldownPhrases');
const { bloqueCooldown } = require('../utils/formatoJuego');
const logger = require('../utils/logger');
const fs = require('fs-extra');

// Per-user cooldown before starting a FRESH download (cache hits are instant
// and free, so they're exempt) — bounds how fast one person can occupy the
// yt-dlp concurrency/queue slots in utils/downloader.js. 7s matches the
// throttle that downloader.js's own comments already assumed was in place.
const PLAY_COOLDOWN_MS = 7000;
const MAX_COOLDOWN_ENTRIES = 2000;
const lastPlayAt = new Map();

function onPlayCooldown(senderJid) {
  const key = canonicalJid(senderJid);
  const last = lastPlayAt.get(key);
  const now = Date.now();
  if (last && now - last < PLAY_COOLDOWN_MS) return PLAY_COOLDOWN_MS - (now - last);
  if (lastPlayAt.size >= MAX_COOLDOWN_ENTRIES && !lastPlayAt.has(key)) {
    lastPlayAt.delete(lastPlayAt.keys().next().value);
  }
  lastPlayAt.set(key, now);
  return 0;
}

// Un disco, una lista, o una web de la que el bot no sabe leer nada.
const ENLACE_NO_SIRVE = 'Ese enlace no me sirve. Pásame el de una canción de YouTube, Spotify o Apple Music, o escribe su nombre y el artista.';

// !play <query> — search and send audio only
async function cmdPlay(sock, msg, args, groupMeta) {
  const jid = msg.key.remoteJid;

  // Callarse aqui no es prudencia, es dejar a la persona sin saber si el bot
  // esta caido o si escribio mal. No cuesta red y no se cobra: el cobro va mas
  // abajo.
  if (!args.length) {
    return sock.sendMessage(jid, { text: 'Uso: *!play <canción>*, con su nombre o con su enlace de YouTube, Spotify o Apple Music.' }, { quoted: msg });
  }

  let query = args.join(' ');
  const quienPide = getSender(msg);

  // ─── CON UN ENLACE (24 dic) ──────────────────────────────────────────────
  //
  // El enlace se borra, como el de *!tt* (dueño: «que no haya links en el
  // grupo»), y lo que sale después no lo cita, que la cita lo volvería a enseñar
  // (dueño, 20 nov): nombra a quien lo pidió. Por eso el antilink lo deja pasar
  // (CMD_REDES en el manejador).
  //
  // El de YouTube se busca por su vídeo y no por cómo venía escrito: el mismo
  // con otro «?si=» detrás se bajaba otra vez. El de Spotify y el de Apple Music
  // dicen qué canción es, y desde ahí es un *!play* con el nombre: comparte
  // caché con quien lo escribió, y el audio sale de YouTube.
  const enlace = enlaceDeMusica(query);
  const borrado = Boolean(enlace?.sitio) && jid.endsWith('@g.us');
  if (borrado) {
    sock.sendMessage(jid, {
      delete: { remoteJid: jid, fromMe: Boolean(msg.key.fromMe), id: msg.key.id, participant: quienPide },
    }).catch(() => {});
  }
  const quien = canonicalJid(quienPide) || quienPide;
  const di = (text) => (borrado
    ? sock.sendMessage(jid, {
      text: `@${quien.split('@')[0]}${text.includes('\n') ? `\n${text}` : ` ${text.replace(/^(?!YouTube)\p{Lu}/u, (l) => l.toLowerCase())}`}`,
      mentions: [quien],
    })
    : sock.sendMessage(jid, { text }, { quoted: msg }));
  if (enlace?.tipo === 'otro') return di(ENLACE_NO_SIRVE);
  let pista = yaSabida(enlace);
  if (pista) query = pista.consulta;

  // Check cache first — hit = instant send, no search message needed
  let result = await getCached(query).catch(() => null);
  let fromCache = !!result;

  // El aura es moneda: una cancion cuesta. Se cobra ANTES de gastar ancho de
  // banda y se devuelve mas abajo si la descarga o el envio fallan, para que
  // nadie pague por una cancion que no llego. Lo que ya esta en cache tambien
  // se cobra: el precio es por el servicio, no por el trafico de esa vez.
  const pago = await cobrar(jid, quienPide, 'play', { fromMe: msg.key.fromMe, groupMeta });
  if (!pago.ok) return di(textoSinSaldo('play', pago, jid));
  // CON EL CONCEPTO. Sin el, `devolver` repone el aura pero NO borra el uso,
  // y el uso es lo que encarece la siguiente vez. Tres intentos fallidos
  // —sin cupo, sin red, sin resultado— y el cuarto costaba el doble por
  // comandos que nadie llego a ver. *!tt* ya lo pasaba bien; esto no.
  const reembolsar = () => devolver(jid, quienPide, pago, 'play').catch((e) => logger.unaVez('play: devolver', e));

  // De lo que cuelga la canción: del comando si sigue ahí; si se ha borrado, del
  // «Buscando...», que lleva el @ de quien la pidió.
  let cita = borrado ? null : msg;
  if (!result) {
    const waitMs = onPlayCooldown(quienPide);
    if (waitMs > 0) {
      await reembolsar();
      // Sin cabecera, esto abria con una pulla y cerraba con un tiempo, y
      // desde fuera no se leia como una espera. Mismo bloque que el resto.
      return di(bloqueCooldown({ que: 'play', frase: fraseCooldown(PLAY, `${canonicalJid(quienPide)}|play`, 0), queda: waitMs }));
    }
    // Fire the "Buscando..." notice without awaiting so yt-dlp starts immediately,
    // overlapping the message's network round-trip with the download.
    // El consejo va aquí y no en un mensaje aparte: es justo el momento en que
    // la persona está esperando y va a leerlo. La mayoría de búsquedas que
    // fallan o traen la canción equivocada son de una palabra suelta.
    di(enlace ? 'Buscando...' : 'Buscando...\n\n_Pon también el artista y acierta a la primera._')
      .then((aviso) => { if (borrado && aviso?.key) cita = aviso; }).catch(() => {});
    if (enlace && !pista) {
      pista = await cancionDeEnlace(enlace);
      if (!pista?.consulta) {
        await reembolsar();
        return di(pista ? ENLACE_NO_SIRVE : 'No he podido leer ese enlace. Escribe el nombre de la canción y el artista.');
      }
      query = pista.consulta;
      result = await getCached(query).catch(() => null);
      fromCache = !!result;
    }
    try {
      if (!result) result = await downloadAudio(query, pista);
    } catch (err) {
      logger.error(`Download error: ${err.message}`);
      // Caso más común: la búsqueda no devolvió resultado. Mensaje
      // claro para el grupo; el detalle técnico queda en el log.
      // POR EL PORQUE, NO POR EL TEXTO. Aqui se adivinaba la causa haciendo
      // un regex sobre el mensaje del error, y el downloader terminaba SIEMPRE
      // con "No se encontró la canción completa" — que casa con ese regex. O
      // sea que con las keys agotadas el grupo leia "no encontré esa canción"
      // y la gente reescribia el nombre contra un cupo inexistente.
      const text = {
        'sin-cuota':     'Me he quedado sin cupo de descargas por ahora. Prueba más tarde.',
        // El servicio pide ir más despacio (15 nov): no es el cupo, y en un
        // minuto suele ir. Antes salía como «sin cupo».
        'ocupado':       'El servicio de descargas va saturado ahora mismo. Prueba en un minuto.',
        'red':           'No pude descargar la canción: fallo de red. Intenta de nuevo.',
        'no-encontrada': 'No encontré esa canción. Prueba con otro nombre o añade el artista.',
        // Encontrada, pero ni ella ni las otras subidas de la misma canción se
        // pudieron bajar (20 nov). Antes salía como «no la encontré», y con
        // «hotline bling» el grupo reescribió el nombre tres veces.
        'no-baja':       'No pude bajar esa canción ahora mismo. Prueba en un rato.',
        // YouTube pide verificar la edad en todas las subidas que se probaron,
        // también en la búsqueda del audio (20 nov). Reintentar no sirve.
        'edad':          'YouTube pide verificar la edad para esa canción y así no la puedo bajar. Prueba con otra versión.',
        // Encontrada, pero WhatsApp no la deja pasar. Decir «no la encontré»
        // aquí manda a la persona a reescribir el nombre contra algo que no se
        // arregla escribiendo.
        'grande':        'Esa canción pesa más de 16 MB y WhatsApp no la deja pasar como audio. Prueba con otra versión.',
        // No es que no exista: es que el bot no tiene por dónde buscarla. Sin
        // esto el grupo reescribe el nombre contra una vía que no está puesta.
        'sin-via':       'El *!play* no está configurado ahora mismo. No es cosa tuya ni del nombre.',
      }[err.causa] || 'No pude descargar la canción en este momento. Intenta de nuevo.';
      await reembolsar();
      return di(text);
    }
  }

  // ─── LA CANCION SE MANDA DESDE EL DISCO, NO DESDE LA RAM ──────────────────
  //
  // Esto leia el fichero ENTERO a un Buffer —hasta 25 MB— solo para pasarselo a
  // Baileys, que lo unico que hace con el es subirlo. Y Baileys sabe leer de una
  // ruta: con `{ audio: { url } }` abre un createReadStream y la RAM del bot no
  // se entera del tamaño. Es exactamente lo que ya hace utils/redes.js con los
  // videos, y por escrito explica por que.
  //
  // En una maquina de 1 GB donde el bot ronda los 140 MB, un pico de 25 MB (mas
  // otros 25 mientras el Buffer se copia) es de las cosas que acaban en un
  // reinicio por tope de memoria.
  //
  // Cuando la cancion viene ya en RAM —la trae asi el proveedor— se manda como
  // estaba: no hay fichero del que leer.
  // EL SOLTAR VA EN UN `finally`, no detras de cada salida. Aqui hay tres
  // maneras de terminar —se manda, pesa demasiado, o el envio revienta— y antes
  // solo una de ellas borraba el fichero: por el camino de «pesa demasiado»
  // se quedaba en temp/ hasta el barrido.
  let audioBuffer = null;
  let salida = null;
  try {
    audioBuffer = result.buffer || null;
    const bytes = audioBuffer
      ? audioBuffer.length
      : await fs.stat(result.filePath).then((x) => x.size).catch(() => 0);

    // 16 MB, NO 25. Es lo que WhatsApp deja pasar como audio en linea; por
    // encima solo va como documento, y un documento no es una cancion que se
    // pueda dar al play en el chat. Los 25 de antes prometian una banda entera
    // —de 16 a 25— en la que el envio fallaba o llegaba roto.
    if (bytes > MAX_BYTES) {
      await reembolsar();
      salida = await di(`Esa canción pesa ${(bytes / 1048576).toFixed(1).replace('.', ',')} MB y WhatsApp no deja pasar de 16 MB.${notaSinCobro()}`);
      return salida;
    }

    // `{ url }` y no el buffer: Baileys abre un createReadStream y la RAM del
    // bot no se entera del tamaño. Si el proveedor trajo los bytes por su
    // cuenta se mandan tal cual, que ahi no hay fichero del que leer.
    //
    // Y LA SUBIDA, CON TOPE DE TIEMPO PARADA. Sin el, Baileys espera lo que
    // tarde el sistema en dar por muerta una conexion que se ha quedado muda —
    // minutos— y la cancion ni llega ni avisa. Un minuto sin mover un byte
    // corta, se prueba otro servidor de WhatsApp y, si tampoco, se devuelve el
    // aura con su aviso. Una subida lenta pero viva sigue.
    //
    // EL MP3 VA TAL CUAL LO DA EL PROVEEDOR. El bot no lo recodifica: pasarlo a
    // otro formato le quitaria calidad, y para pesar menos habria que
    // apretarlo, que es lo mismo dicho al reves.
    await sock.sendMessage(jid, {
      audio: audioBuffer || { url: result.filePath },
      mimetype: result.mimetype || 'audio/mp4',
      fileName: `${result.title}.${result.ext || 'm4a'}`,
      ptt: false,
      // LA DURACION, YA MEDIDA (21 nov). El descargador la mide para tirar los
      // avances de 30 segundos, y la cache la guarda. Si el mensaje no la
      // lleva, Baileys la recalcula, y para eso copia la cancion entera a un
      // temporal antes de subirla: misma cancion, misma calidad, y sale antes.
      ...(Number(result.segundos) > 0 ? { seconds: Math.round(Number(result.segundos)) } : {}),
    }, { ...(cita ? { quoted: cita } : {}), mediaUploadTimeoutMs: 60000 });
    incrementStat('musicPlayed');
  } catch (err) {
    logger.error(`Send audio error: ${err.message}`);
    await reembolsar();
    await di('No pude enviar la canción. Prueba otra vez.');
  } finally {
    // Guardar en cache va ANTES de soltar y solo lo hace quien bajo: mientras
    // el que bajo no suelte, el fichero sigue ahi para copiarlo. Los que se
    // colgaron de su descarga ni lo guardan ni lo borran.
    if (!fromCache && !result.compartido) {
      const requester = isMainOwner(getSender(msg), msg.key.fromMe, groupMeta) ? '' : (msg.pushName || '').trim();
      try { await setCached(query, result.filePath, result.title, result.mimetype, result.ext, audioBuffer, requester, result.segundos); } catch {}
    }
    // Y el ultimo en soltar borra. `soltar` viene de `downloadAudio`; de la
    // cache no viene ninguno, y ese fichero no se toca porque es el de la cache.
    if (!fromCache) {
      if (typeof result.soltar === 'function') await result.soltar();
      else cleanTemp(result.filePath).catch(() => {});
    }
  }

}

// !cachelist — muestra las canciones guardadas en cache (las que se envían al
// instante y sin gastar cupo de la API). Abierto a todos: es solo lectura.
async function cmdCacheList(sock, msg) {
  const jid = msg.key.remoteJid;
  let list;
  try {
    list = await listCached();
  } catch (err) {
    logger.error(`cachelist: ${err.message}`);
    await sock.sendMessage(jid, { text: 'No pude leer la caché ahora mismo.' }, { quoted: msg });
    return SIN_SERVICIO;
  }
  if (!list.length) {
    await sock.sendMessage(jid, { text: 'No hay canciones guardadas todavía.' }, { quoted: msg });
    return SIN_SERVICIO;
  }
  // Título recortado para que la lista quede legible aunque haya muchos, y el
  // solicitante al lado (vacío si lo pidió el owner o no se registró el nombre).
  const lines = list.map((s, i) => {
    const t = s.title.length > 55 ? s.title.slice(0, 52) + '...' : s.title;
    return s.requester ? `${i + 1}. ${t} — ${s.requester}` : `${i + 1}. ${t}`;
  });
  const text = `*CANCIONES EN CACHE* (${list.length})\n\n` + lines.join('\n');
  await sock.sendMessage(jid, { text }, { quoted: msg });
}

// !clearcache — owner only, deletes all cached songs from RAM and disk
async function cmdClearCache(sock, msg) {
  const jid = msg.key.remoteJid;
  try {
    await clearCache();
    await sock.sendMessage(jid, { text: 'Caché de música borrada.' }, { quoted: msg });
  } catch (err) {
    logger.error(`clearcache: ${err.message}`);
    await sock.sendMessage(jid, { text: 'No pude borrar la caché.' }, { quoted: msg });
  }
}

module.exports = { cmdPlay, cmdCacheList, cmdClearCache };
