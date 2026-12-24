const axios = require('axios');
// Arma el freno de salidas a redes internas (ver src/utils/redSegura.js).
require('../utils/redSegura');
const { downloadContentFromMessage } = require('@whiskeysockets/baileys');
const {
  getSender, isOwner, isMainOwner, isGroupAdmin, isBotJid, canonicalJid, bareJid, sameUser, fetchAbout, fetchPfpUrl, resolverLid,
} = require('../utils/wa');
const { cobrar, devolver, textoSinSaldo } = require('../utils/auraCobro');
const { streamToBuffer, MAX_MEDIA_BYTES } = require('../utils/helpers');
const { resolveTarget, extractNumber } = require('./pfp');
const { computeHash } = require('../utils/phash');
const { recordAndMatch, matchOnly, markFake } = require('../utils/pfpStore');
const pfpCache = require('../utils/pfpCache');
const { yaMirada, esPasajero } = require('../utils/pfpIndexer');
const { banAccount, unbanAccount, isBanned, vetoDe, banCount, listBanned } = require('../utils/banlist');
const { pullaExpulsion, esperarAntesDeEchar, echarCallado } = require('../utils/pullaExpulsion');
const { businessEvidence } = require('../utils/businessCheck');
const { aplicarAUno } = require('../utils/participantes');
const { recordFacts } = require('../utils/nickStore');
const { isAntiFakeEnabled, toggleAntiFake } = require('../utils/state');
const { faceSearch: lensoSearch, hasKey: lensoEnabled } = require('../utils/lenso');
const { faceSearch: facecheckSearch, hasKey: facecheckEnabled } = require('../utils/facecheck');
const { uploadTemp } = require('../utils/imageHost');
const { shorten } = require('../utils/shorten');
const logger = require('../utils/logger');
const miniatura = require('../utils/miniatura');
const { SOLO_ADMINS, SOLO_GRUPOS } = require('../data/avisos');
const { aviso } = require('../utils/helpers');

const DAY = 86400000;

// ─── helpers compartidos ─────────────────────────────────────────────────────

function shortAcc(acc) {
  const id = String(acc).split('@')[0];
  return (String(acc).endsWith('@lid') ? '@' : '+') + id;
}

// Todas las formas conocidas de una cuenta (id, LID, teléfono) según el meta
// del grupo. Necesario para banear/consultar de forma robusta: la misma persona
// puede aparecer con cualquiera de las tres según el grupo y su privacidad.
function allForms(target, groupMeta) {
  const bare = bareJid(target);
  const forms = new Set([bare, canonicalJid(target)]);
  for (const p of (groupMeta?.participants || [])) {
    if (!p) continue;
    if ([p.id, p.lid, p.phoneNumber].some(f => f && bareJid(f) === bare)) {
      [p.id, p.lid, p.phoneNumber].forEach(f => f && forms.add(bareJid(f)));
      break;
    }
  }
  return [...forms];
}

// Descarga la foto de perfil. Devuelve { url, buf } o null (sin foto/oculta).
// `propia`: la mira el bot solo (el anti-fake al entrar), no la ha pedido nadie.
async function fetchPfp(sock, target, { propia = false } = {}) {
  let url = null, sinSaber = false;
  try { url = await fetchPfpUrl(sock, target, 'image', 1, { propia }); }
  catch (e) { sinSaber = esPasajero(e); }
  if (!url) {
    // Oculta o sin foto: eso ya se sabe, y el índice no la vuelve a pedir
    // cuando esa persona escriba.
    if (propia && !sinSaber) yaMirada(target);
    return null;
  }
  try {
    const res = await axios.get(url, {
      responseType: 'arraybuffer', timeout: 10000,
      maxContentLength: 20 * 1024 * 1024, maxBodyLength: 20 * 1024 * 1024,
    });
    return { url, buf: Buffer.from(res.data) };
  } catch { return null; }
}

// Detecta una imagen/sticker en el mensaje o en el mensaje citado. Devuelve
// { mediaMsg, type, author } o null. `author` es el JID de quien envió la foto
// citada (para mencionarlo), si lo hay.
function findImage(msg) {
  const ctx = msg.message?.extendedTextMessage?.contextInfo;
  const quoted = ctx?.quotedMessage;
  const pick = (m) => {
    if (!m) return null;
    // `dl` es el tipo con el que hay que PEDIR la descarga: la clave de
    // descifrado se deriva de él, así que un adjunto enviado como archivo se
    // baja como 'document' aunque por dentro sea una imagen. Pedirlo como
    // 'image' deriva la clave equivocada y baja basura.
    if (m.imageMessage) return { mediaMsg: m.imageMessage, type: 'image', dl: 'image' };
    if (m.stickerMessage) return { mediaMsg: m.stickerMessage, type: 'sticker', dl: 'sticker' };
    if (m.documentMessage?.mimetype?.startsWith('image/')) return { mediaMsg: m.documentMessage, type: 'image', dl: 'document' };
    const inner = m.viewOnceMessage?.message || m.viewOnceMessageV2?.message || m.viewOnceMessageV2Extension?.message;
    return inner ? pick(inner) : null;
  };
  // Adjunta en el propio mensaje (foto con caption !fk) tiene prioridad; si no,
  // la foto citada al responder.
  const own = pick(msg.message);
  if (own) return { ...own, author: null };
  const q = pick(quoted);
  if (q) return { ...q, author: ctx?.participant || ctx?.mentionedJid?.[0] || null };
  return null;
}

async function downloadImage(found) {
  try {
    const stream = await downloadContentFromMessage(found.mediaMsg, found.dl || (found.type === 'sticker' ? 'sticker' : 'image'));
    const buf = await streamToBuffer(stream, MAX_MEDIA_BYTES);
    return buf && buf.length > 100 ? buf : null;
  } catch { return null; }
}

// Formatea los resultados de una API facial (Lenso/FaceCheck): cada línea es la
// URL de ORIGEN donde apareció la cara (resultado directo) + su score.
function formatFacial(name, result) {
  if (!result) return '';
  if (!result.ok) {
    // Sin el nombre de la variable del .env: eso es de la VPS, no del chat.
    // Se queda en el log, para quien lleva el bot.
    if (result.reason === 'bad-key') {
      logger.warn(`!fk: la clave de ${name} no vale: revisa ${name.toUpperCase()}_API_KEY en el .env`);
      return `\n\n*${name}:* la clave del servicio no vale; hay que cambiarla.`;
    }
    if (result.reason === 'timeout') return `\n\n*${name}:* la búsqueda tardó demasiado, reintenta.`;
    if (result.reason === 'error')   return `\n\n*${name}:* la búsqueda falló (red/límite/créditos).`;
    return ''; // no-key / no-image: silencioso
  }
  if (!result.matches.length) return `\n\n*${name} (auto):* sin coincidencias faciales en la web.`;
  const lines = result.matches.map(m => {
    const sc = m.score != null ? ` (${m.score}%)` : '';
    const ttl = m.title ? `${m.title} — ` : '';
    return `• ${ttl}${m.sourceUrl}${sc}`;
  });
  return `\n\n*${name} (auto) — ${result.matches.length} coincidencia(s):*\n${lines.join('\n')}`;
}

// La mayoría de los fakes roban la foto de una cuenta de Instagram (o de otra
// red). Este bloque resalta, de entre TODAS las coincidencias que ya trajeron
// Lenso/FaceCheck, las que vienen de una red social — con IG arriba del todo,
// porque suele ser la cuenta original de la que sacaron la foto. Sin coste ni
// llamadas extra: filtra lo que ya tenemos.
const SOCIALS = [
  { host: /instagram\.com/i,  label: 'Instagram' },
  { host: /(tiktok\.com)/i,   label: 'TikTok' },
  { host: /(facebook\.com|fb\.com)/i, label: 'Facebook' },
  { host: /(twitter\.com|x\.com)/i,   label: '𝕏 Twitter/X' },
  { host: /(linkedin\.com)/i, label: 'LinkedIn' },
];

function socialHits(...results) {
  const seen = new Set();
  const hits = [];
  for (const r of results) {
    if (!r?.ok || !Array.isArray(r.matches)) continue;
    for (const m of r.matches) {
      const url = m.sourceUrl;
      if (!url || seen.has(url)) continue;
      const net = SOCIALS.find(s => s.host.test(url));
      if (!net) continue;
      seen.add(url);
      hits.push({ label: net.label, url, score: m.score, ig: /instagram/i.test(net.label) });
    }
  }
  // Instagram primero, luego por score.
  hits.sort((a, b) => (b.ig - a.ig) || ((b.score || 0) - (a.score || 0)));
  return hits;
}

// Bloque de búsqueda inversa DIRECTA para una imagen. `imgUrl` es la URL pública
// si ya se tiene (la foto de perfil la trae); si es null, se sube la imagen a un
// host temporal para conseguirla — así Google Lens y TinEye llevan al RESULTADO,
// no a una página vacía, también con imágenes citadas. Lenso y FaceCheck corren
// por API (si hay key) y muestran las URLs donde apareció la cara. Todo en
// paralelo para no encadenar latencias.
async function searchBlock(buf, imgUrl) {
  const [hosted, lenso, fc] = await Promise.all([
    imgUrl ? Promise.resolve(imgUrl) : uploadTemp(buf).catch(() => null),
    lensoEnabled() ? lensoSearch(buf).catch(() => null) : Promise.resolve(null),
    facecheckEnabled() ? facecheckSearch(buf).catch(() => null) : Promise.resolve(null),
  ]);

  let out = '';

  // Lo primero y más útil: ¿la foto aparece en alguna red social? (IG arriba).
  const socials = socialHits(lenso, fc);
  if (socials.length) {
    const lines = socials.slice(0, 5).map(h =>
      `${h.label}: ${h.url}${h.score != null ? ` (${h.score}%)` : ''}`
    );
    out +=
      `*ORIGEN DE LA FOTO (redes):*\n${lines.join('\n')}\n` +
      `_Si sale de un perfil que NO es esta persona → suplantación._\n\n`;
  }

  // Enlaces de búsqueda facial, COMPACTOS (acortados) para no llenar pantalla.
  // Lens y TinEye van directos al resultado (vía la URL del host); PimEyes es la
  // #1 de la comunidad OSINT para cara en toda la web (se sube la foto adjunta).
  const engines = [];
  if (hosted) {
    const u = encodeURIComponent(hosted);
    const [lens, tin] = await Promise.all([
      shorten(`https://lens.google.com/uploadbyurl?url=${u}`),
      shorten(`https://tineye.com/search?url=${u}`),
    ]);
    engines.push(`Lens → ${lens}`, `TinEye → ${tin}`);
  }
  engines.push(`PimEyes → pimeyes.com`); // subir la foto adjunta
  out += `*Buscar la cara:*\n${engines.join('\n')}`;

  out += formatFacial('Lenso', lenso);
  out += formatFacial('FaceCheck', fc);
  return out;
}

// La lectura del "info" vive en utils/wa.js (fetchAbout), compartida con !roast.
// setAt es ORO como proxy de antigüedad: WhatsApp no expone la fecha de
// creación de la cuenta, pero un "info" escrito hace 3 años PRUEBA que la
// cuenta ya existía hace 3 años. Uno de hace 2 días (o nunca escrito) no
// prueba nada por sí solo, pero suma al puntaje.

// ─── !fk — análisis anti-fake con puntaje de riesgo ──────────────────────────

// !fk sobre una imagen suelta (adjunta o citada). No hay cuenta que puntuar:
// se compara la foto contra el historial (¿marcada fake? ¿la usa algún miembro?)
// y se lanza la búsqueda facial de Lenso + los enlaces manuales.
async function fkOnImage(sock, msg, img) {
  const jid = msg.key.remoteJid;
  const buf = await downloadImage(img);
  if (!buf) {
    await sock.sendMessage(jid, { text: 'No pude descargar esa imagen.' }, { quoted: msg });
    return false;
  }

  // Búsqueda inversa en paralelo (sube la imagen al host + APIs faciales).
  const searchPromise = searchBlock(buf, null);

  const lines = [];
  try {
    const hash = await computeHash(buf);
    const matches = await matchOnly(hash);
    const fake = matches.filter(m => m.fake);
    const others = [...new Set(matches.filter(m => !m.fake).map(m => shortAcc(m.account)))];
    if (fake.length) lines.push(`*Esta foto está marcada como FAKE* en el historial.`);
    if (others.length) lines.push(`*Esta foto la usan/usaron:* ${others.join(', ')} → posible suplantación.`);
    if (!fake.length && !others.length) lines.push(`Sin coincidencias en el historial del bot.`);
  } catch (e) {
    logger.warn(`!fk: huella de la imagen: ${e.message}`);
    lines.push('No he podido compararla con el historial.');
  }

  const search = await searchPromise;
  const header = `*ANÁLISIS DE IMAGEN (anti-fake)*\n\n`;
  const footer = `\n\n_Los resultados son indicios, no prueba._`;
  const mentions = img.author ? [img.author] : [];

  await sock.sendMessage(jid, {
    image: buf,
    // Con su miniatura y su tamaño (21 nov, utils/miniatura.js).
    ...(await miniatura.deFoto(buf)),
    caption: header + lines.join('\n') + '\n\n' + search + footer,
    mentions,
  }, { quoted: msg });
  return true;
}

async function cmdFk(sock, msg, args, groupMeta) {
  const jid = msg.key.remoteJid;

  // Modo foto: si el !fk va sobre una imagen (adjunta o citada), analiza ESA
  // imagen — huella contra el historial + búsqueda facial en Lenso + enlaces —
  // en vez de la foto de perfil de una cuenta.
  // El analisis anti-fake mueve huella de imagen, busqueda facial y consultas
  // externas: es caro y se cobra.
  const quienPide = getSender(msg);
  // SOLO ADMINS, por decision del dueño. Antes de cobrar.
  if (!isGroupAdmin(quienPide, msg.key.fromMe, groupMeta)) {
    return sock.sendMessage(jid, { text: aviso(SOLO_ADMINS, jid, 'admins') }, { quoted: msg });
  }
  const pago = await cobrar(jid, quienPide, 'fk', { fromMe: msg.key.fromMe, groupMeta });
  if (!pago.ok) {
    return sock.sendMessage(jid, { text: textoSinSaldo('fk', pago, jid) }, { quoted: msg });
  }
  // Solo se cobra si hay analisis. Si no hay a quien analizar, o si el objetivo
  // es del tier owner (veredicto fijo, sin trabajo detras), se devuelve.
  // CON EL CONCEPTO. Sin el, `devolver` repone el aura pero NO borra el uso,
  // y el uso es lo que encarece la siguiente vez. Tres intentos fallidos
  // —sin cupo, sin red, sin resultado— y el cuarto costaba el doble por
  // comandos que nadie llego a ver. *!tt* ya lo pasaba bien; esto no.
  const reembolsar = () => devolver(jid, quienPide, pago, 'fk').catch((e) => logger.unaVez('fk: devolver', e));

  const img = findImage(msg);
  if (img) {
    const ok = await fkOnImage(sock, msg, img);
    if (!ok) await reembolsar();
    return;
  }

  const { jid: target, error } = await resolveTarget(sock, msg, args);
  if (error) {
    await reembolsar();
    return sock.sendMessage(jid, { text: error }, { quoted: msg });
  }

  // El owner tier —principal Y co-owners— nunca se marca como sospechoso: se
  // devuelve siempre un veredicto limpio, sin puntaje de riesgo ni análisis.
  //
  // isOwner, no isMainOwner: !fkban y el guardia de entradas ya protegían a todo
  // el tier, así que dejar aquí solo al principal era incoherente — cualquier
  // admin podía sacarle un puntaje de riesgo a un co-owner.
  if (isOwner(target, false, groupMeta)) {
    await reembolsar(); // veredicto fijo: no se ha analizado nada
    const num = target.split('@')[0];
    const tag = (target.endsWith('@s.whatsapp.net') ? '+' : '@') + num;
    return sock.sendMessage(jid, {
      text: `*ANÁLISIS ANTI-FAKE* ${tag}\n*Puntaje: 0* → *Sin señales de cuenta falsa.*\n\n` +
        `Cuenta legítima, sin indicios de suplantación.`,
      mentions: [target],
    }, { quoted: msg });
  }

  const now = Date.now();
  const targetAcc = canonicalJid(target);
  const forms = allForms(target, groupMeta);
  const group = jid.endsWith('@g.us') ? jid : null;

  // Señales independientes en paralelo — cada una tolera su propio fallo.
  const [pfp, about, bannedAs, biz] = await Promise.all([
    fetchPfp(sock, target),
    fetchAbout(sock, target),
    isBanned(forms),
    // TRES ESTADOS TAMBIEN EN EL INFORME. Aqui se usaba isBusiness(), que
    // aplana "no he podido comprobarlo" a "no es business" — y el informe se
    // callaba justo en el caso que mas importa: el @lid sin telefono, que es
    // como se presenta un suplantador. Decia lo mismo para "lo he mirado y es
    // una cuenta normal" que para "no he podido mirar".
    (async () => {
      const phone = forms.find(f => f.endsWith('@s.whatsapp.net'));
      if (!phone) return { estado: 'desconocido', fields: [] };
      return businessEvidence(sock, phone).catch(() => ({ estado: 'desconocido', fields: [] }));
    })(),
  ]);

  // Búsqueda inversa en paralelo (Lens/TinEye con la URL pública de la foto +
  // APIs faciales). Arranca ya para solapar su latencia con el resto.
  const searchPromise = pfp ? searchBlock(pfp.buf, pfp.url) : null;

  let score = 0;
  const lines = [];

  // Lista negra: veredicto casi directo.
  if (bannedAs) {
    score += 10;
    lines.push(`*EN LISTA NEGRA* (${shortAcc(bannedAs)}) — ya fue baneado en tus grupos.`);
  }

  // Huella de la foto contra el historial (multicuenta / reciclaje / fake).
  if (pfp) {
    try {
      const hash = await computeHash(pfp.buf);
      // computeHash devuelve null si ffmpeg falla, no lanza. Sin esta guarda el
      // análisis seguía y acababa diciendo "sin coincidencias", presentando un
      // falso negativo como si fuera un resultado limpio.
      if (!hash) throw new Error('sin huella');
      const matches = await recordAndMatch(group, targetAcc, hash, now);
      const presentSet = new Set(
        (groupMeta?.participants || []).flatMap(p =>
          [p?.id, p?.lid, p?.phoneNumber].filter(Boolean).map(canonicalJid)
        )
      );
      // sameUser y no !==: la misma persona puede constar bajo su @lid y bajo su
      // teléfono, y compararlo literalmente la marcaba como otra cuenta.
      const otro = (m) => !sameUser(m.account, targetAcc);
      const presente = (m) => [...presentSet].some(f => sameUser(f, m.account));
      const fake = matches.filter(m => m.fake);
      const live = matches.filter(m => !m.fake && otro(m) && presente(m));
      const past = matches.filter(m => !m.fake && otro(m) && !presente(m));

      if (fake.length) {
        score += 8;
        lines.push(`*Foto marcada como FAKE* anteriormente.`);
      }
      if (live.length) {
        score += 5;
        const who = [...new Set(live.map(m => shortAcc(m.account)))].join(', ');
        lines.push(`*Misma foto que un miembro presente:* ${who} → multicuenta/suplantación.`);
      }
      if (past.length) {
        score += 4;
        const who = [...new Set(past.map(m => shortAcc(m.account)))].join(', ');
        lines.push(`*Foto reciclada:* ya la usó ${who} (cuenta que ya no está) → identidad robada.`);
      }
      if (!fake.length && !live.length && !past.length) {
        lines.push(`Foto sin coincidencias en el historial del bot.`);
      }
    } catch (e) {
      logger.warn(`!fk: huella de la foto: ${e.message}`);
      lines.push('Tiene foto, pero no he podido compararla con el historial.');
    }
  } else {
    score += 2;
    lines.push(`*Sin foto de perfil visible* (o la oculta a desconocidos).`);
  }

  // Proxy de antigüedad vía el "info" del perfil.
  if (about) {
    const age = about.setAt ? now - about.setAt : 0;
    // setAt is either 0 (never written / default "Hey there") or a real epoch
    // ms. `!about.setAt` already covers the "never written" case — the old
    // `about.setAt < DAY` clause compared an epoch against a 1-day span and was
    // never true.
    if (!about.setAt) {
      score += 1;
      lines.push(`Info del perfil nunca escrito (por defecto).`);
    } else if (age < 30 * DAY) {
      score += 2;
      const dias = Math.max(1, Math.round(age / DAY));
      lines.push(`Info del perfil escrito hace ${dias} ${dias === 1 ? 'día' : 'días'} → cuenta posiblemente reciente.`);
    } else if (age > 365 * DAY) {
      score -= 2;
      const anos = Math.round(age / (365 * DAY) * 10) / 10;
      lines.push(`Info escrito hace ${String(anos).replace('.', ',')} ${anos === 1 ? 'año' : 'años'} → cuenta antigua verificable.`);
    }
    if (about.status === '') {
      lines.push(`Info oculto por privacidad.`);
    }
  }

  // Cuenta Business. Solo puntua la prueba; lo desconocido se dice pero no
  // suma, que es la diferencia entre informar y acusar.
  if (biz?.estado === 'biz') {
    score += 2;
    lines.push(`*Cuenta WhatsApp Business* (${biz.fields.join(', ')}).`);
  } else if (biz?.estado === 'desconocido') {
    lines.push(`Business: sin comprobar (no responde o el número está oculto).`);
  }

  // Número oculto (solo LID, sin mapeo a teléfono conocido).
  if (targetAcc.endsWith('@lid')) {
    score += 1;
    lines.push('Número oculto: no se ve ni el teléfono ni el país.');
  }

  // Veredicto por umbrales.
  let verdict;
  if (score >= 8)      verdict = '*RIESGO ALTO — casi seguro fake/multicuenta.*';
  else if (score >= 4) verdict = '*RIESGO MEDIO — verificar manualmente.*';
  else if (score >= 1) verdict = '*Riesgo bajo — señales menores.*';
  else                 verdict = '*Sin señales de cuenta falsa.*';

  const num = target.split('@')[0];
  const tag = (target.endsWith('@s.whatsapp.net') ? '+' : '@') + num;
  const header = `*ANÁLISIS ANTI-FAKE* ${tag}\n*Puntaje: ${score}* → ${verdict}\n\n`;
  const body = lines.join('\n');
  const footer = `\n\n_Los resultados son indicios, no prueba._`;

  const search = searchPromise ? await searchPromise : '';

  if (pfp) {
    await sock.sendMessage(jid, {
      image: pfp.buf,
      ...(await miniatura.deFoto(pfp.buf)),
      caption: header + body + '\n\n' + search + footer,
      mentions: [target],
    }, { quoted: msg });
  } else {
    await sock.sendMessage(jid, {
      text: header + body + footer,
      mentions: [target],
    }, { quoted: msg });
  }
}

// ─── !marcarfake — marca la foto actual del objetivo como fake ───────────────

async function cmdMarkFake(sock, msg, args, groupMeta) {
  const jid = msg.key.remoteJid;
  const sender = getSender(msg);
  const allowed = isOwner(sender, msg.key.fromMe, groupMeta)
    || isGroupAdmin(sender, msg.key.fromMe, groupMeta);
  if (!allowed) {
    return sock.sendMessage(jid, { text: aviso(SOLO_ADMINS, jid, 'admins') }, { quoted: msg });
  }

  const { jid: target, error } = await resolveTarget(sock, msg, args);
  if (error) {
    // Aqui no hay nada que devolver: estos comandos no cobran aura. La llamada
    // a reembolsar() que habia era un resto de !fk (el unico que si cobra) y,
    // como esa funcion solo vive dentro de cmdFk, los tres reventaban con
    // ReferenceError en cuanto el objetivo no se resolvia. Justo el caso normal
    // de !fkunban: a quien quieres desbanear ya lo echaste, no esta en el grupo
    // y no lo puedes mencionar, asi que solo queda pasar el numero.
    return sock.sendMessage(jid, { text: error }, { quoted: msg });
  }

  // No se marca como fake a nadie del owner tier, principal o co-owner. Con
  // isMainOwner un admin podía marcar la foto de un co-owner y dejarla en el
  // historial como falsa para siempre, mientras !fkban sí lo protegía.
  // SILENCIO: contestar identifica a quien se acaba de mencionar.
  if (isOwner(target, false, groupMeta)) return;

  const pfp = await fetchPfp(sock, target);
  if (!pfp) {
    return sock.sendMessage(jid, { text: 'No pude obtener la foto de ese usuario.' }, { quoted: msg });
  }

  try {
    const hash = await computeHash(pfp.buf);
    // computeHash devuelve null cuando ffmpeg falla: NO lanza. Sin esta guarda
    // el catch no se ejecutaba, markFake(null) no marcaba nada y el bot
    // anunciaba igualmente "Foto marcada como fake (0 registros)".
    if (!hash) {
      return sock.sendMessage(jid, { text: 'No he podido leer esa foto: no se ha marcado nada.' }, { quoted: msg });
    }
    await recordAndMatch(jid.endsWith('@g.us') ? jid : null, canonicalJid(target), hash);
    const n = await markFake(hash);
    return sock.sendMessage(jid, {
      text: `Foto marcada como fake (${n} registro${n === 1 ? '' : 's'}). Si reaparece con otra cuenta, saltará la alerta.`,
    }, { quoted: msg });
  } catch (e) {
    logger.warn(`!marcarfake: ${e.message}`);
    return sock.sendMessage(jid, { text: 'No he podido leer esa foto: no se ha marcado nada.' }, { quoted: msg });
  }
}

// ─── !fkban / !fkunban — lista negra global (federada entre tus grupos) ──────

async function cmdFkBan(sock, msg, args, groupMeta) {
  const jid = msg.key.remoteJid;
  const sender = getSender(msg);
  const allowed = isOwner(sender, msg.key.fromMe, groupMeta)
    || isGroupAdmin(sender, msg.key.fromMe, groupMeta);
  if (!allowed) {
    return sock.sendMessage(jid, { text: aviso(SOLO_ADMINS, jid, 'admins') }, { quoted: msg });
  }

  const { jid: target, error } = await resolveTarget(sock, msg, args);
  if (error) {
    // Aqui no hay nada que devolver: estos comandos no cobran aura. La llamada
    // a reembolsar() que habia era un resto de !fk (el unico que si cobra) y,
    // como esa funcion solo vive dentro de cmdFk, los tres reventaban con
    // ReferenceError en cuanto el objetivo no se resolvia. Justo el caso normal
    // de !fkunban: a quien quieres desbanear ya lo echaste, no esta en el grupo
    // y no lo puedes mencionar, asi que solo queda pasar el numero.
    return sock.sendMessage(jid, { text: error }, { quoted: msg });
  }

  // Nunca se banea al owner (principal o co-owner) ni al propio bot: un admin
  // cualquiera no puede meter al dueño en la lista negra global y expulsarlo.
  //
  // Con el bot SÍ se contesta: nadie descubre nada, ya se sabe cuál es. Con el
  // tier owner, silencio: un "a esa cuenta no se le puede" era una respuesta
  // distinta a la de cualquier otro, y probando !fkban por el grupo se sacaba
  // quién es el dueño sin más esfuerzo.
  if (isBotJid(sock, target)) {
    return sock.sendMessage(jid, { text: 'A esa cuenta no. Está por encima de tu lista negra.' }, { quoted: msg });
  }
  if (isOwner(target, false, groupMeta)) return;

  const forms = allForms(target, groupMeta);
  await banAccount(forms, `fkban en ${jid}`, bareJid(sender));

  // Si está en este grupo, además lo expulsa (el guard evita que re-entre).
  const inGroup = jid.endsWith('@g.us')
    ? (groupMeta?.participants || []).find(p =>
      p && [p.id, p.lid, p.phoneNumber].some(f => f && forms.includes(bareJid(f))))
    : null;

  const total = await banCount();
  // Con su @, como todos los avisos de expulsion. `mentions` ya llevaba al
  // objetivo, pero el texto era el numero recortado y WhatsApp no lo pintaba.
  // Si se le echa, el aviso va ANTES, como en !kick (dueño, 13 dic): que lo vea
  // quien se va y lo vean los demás. Si WhatsApp no deja, se quita el «Expulsado».
  const base = `@${String(target).split('@')[0].split(':')[0]} añadido a la lista negra global (${total} cuentas).`;
  const antifake = `\nCon *!antifake on* no podrá entrar a ningún grupo del bot.`;
  const enviado = await sock.sendMessage(jid, {
    text: base + (inGroup ? ` Expulsado.${pullaExpulsion('BAN', jid)}` : '') + antifake,
    mentions: [target],
  }, { quoted: msg });
  if (inGroup) {
    await esperarAntesDeEchar();
    // Por el mismo cerrojo que la moderación automática: si ya la está
    // echando otro camino, no se pide dos veces, y si ya se ha ido, salió.
    const fuera = await echarCallado(sock, jid, inGroup.id,
      () => aplicarAUno(sock, jid, inGroup.id, 'remove', groupMeta), { meta: groupMeta });
    if (!fuera) {
      logger.warn(`fkban: kick no confirmado en ${jid}`);
      // LO QUE NO HA PASADO NO SE QUEDA ESCRITO (dueño, 15 dic: un «No he
      // podido echar» detrás del aviso «está ridiculizando al bot»). El
      // mensaje se corrige y se queda como era antes: sin «Expulsado».
      if (enviado?.key) {
        await sock.sendMessage(jid, { text: base + antifake, mentions: [target], edit: enviado.key }).catch(() => {});
      }
    }
  }
  return enviado;
}

async function cmdFkUnban(sock, msg, args, groupMeta) {
  const jid = msg.key.remoteJid;
  const sender = getSender(msg);
  const allowed = isOwner(sender, msg.key.fromMe, groupMeta)
    || isGroupAdmin(sender, msg.key.fromMe, groupMeta);
  if (!allowed) {
    return sock.sendMessage(jid, { text: aviso(SOLO_ADMINS, jid, 'admins') }, { quoted: msg });
  }

  // Desbanear NO necesita que la cuenta sea localizable, y ese era el segundo
  // motivo por el que no se podia sacar a nadie de la lista negra: resolveTarget
  // pasa por onWhatsApp y devuelve error si el numero no existe o "no es
  // visible", cosa habitual en quien tiene la privacidad cerrada. Para banear
  // tiene sentido exigir una cuenta real; para desbanear no: basta con el numero
  // que aparece en *!fklist*. Si hay digitos, se opera con ellos y punto.
  const { jid: resuelto, error } = await resolveTarget(sock, msg, args);
  const digitos = extractNumber((args || []).join(' '));
  const target = resuelto || (digitos ? `${digitos}@s.whatsapp.net` : null);
  if (!target) {
    return sock.sendMessage(jid, {
      text: error || 'Pasa el número o menciona a quien quieras sacar de la lista negra.',
    }, { quoted: msg });
  }

  // Se prueban todas las formas conocidas MAS la del numero pelado: a quien ya
  // esta fuera del grupo no le queda ficha en la metadata, asi que allForms solo
  // devuelve lo que se pueda reconstruir. unbanAccount completa el resto por su
  // cuenta siguiendo el `aka` que quedo escrito al banear.
  const formas = [...new Set([...allForms(target, groupMeta), bareJid(target)])];
  const n = await unbanAccount(formas);
  const quedan = await banCount();
  return sock.sendMessage(jid, {
    text: n
      ? `${shortAcc(canonicalJid(target))} fuera de la lista negra (${n} ${n === 1 ? 'entrada borrada' : 'entradas borradas'}). Quedan ${quedan}.`
      : `${shortAcc(canonicalJid(target))} no estaba en la lista negra.`,
  }, { quoted: msg });
}

// ─── !fklist — ver la lista negra ────────────────────────────────────────────
//
// Sin esto la lista negra era una via de un solo sentido: se entraba solo (los
// guardias automaticos banean) y para salir habia que acertar de memoria el
// numero exacto de alguien a quien el bot ya habia expulsado. Ahora se puede
// mirar quien esta dentro, por que y desde cuando, que es lo minimo para poder
// corregir un baneo injusto.
// EL MOTIVO, COMO SE LEE (24 dic). Se guarda con el identificador del grupo y
// con quién vetó, que es lo que hace falta para rastrearlo. En el chat no: ni un
// identificador, ni el número de quien lo hizo (el del dueño salía ahí, a la
// vista de cualquier admin), ni el nombre de otro grupo.
function motivoParaLeer(razon, jid) {
  return String(razon || 'sin motivo')
    .replace(/ por \S+@(?:s\.whatsapp\.net|lid)\b/g, '')
    .replace(/(?:al grupo|en) (\S+@g\.us)/g, (_, g) => (g === jid ? 'en este grupo' : 'en otro grupo'));
}

async function cmdFkList(sock, msg, args, groupMeta) {
  const jid = msg.key.remoteJid;
  const sender = getSender(msg);
  const allowed = isOwner(sender, msg.key.fromMe, groupMeta)
    || isGroupAdmin(sender, msg.key.fromMe, groupMeta);
  if (!allowed) {
    return sock.sendMessage(jid, { text: aviso(SOLO_ADMINS, jid, 'admins') }, { quoted: msg });
  }

  const cuentas = await listBanned();
  if (!cuentas.length) {
    return sock.sendMessage(jid, { text: 'La lista negra está vacía.' }, { quoted: msg });
  }

  // Una persona puede tener varias formas baneadas (telefono y LID). Se agrupan
  // por `aka` para no listar a la misma tres veces.
  const vistos = new Set();
  const filas = [];
  for (const c of cuentas) {
    if (vistos.has(c.account)) continue;
    for (const f of (c.aka && c.aka.length ? c.aka : [c.account])) vistos.add(bareJid(f));
    const dias = Math.max(0, Math.floor((Date.now() - (c.at || Date.now())) / DAY));
    const cuando = dias === 0 ? 'hoy' : dias === 1 ? 'ayer' : `hace ${dias} días`;
    filas.push(`${shortAcc(c.account)} — ${c.by === 'auto' ? 'automático' : 'a mano'}, ${cuando}\n  _${motivoParaLeer(c.reason, jid)}_`);
  }

  const MAX = 25;
  const recortado = filas.length > MAX;
  return sock.sendMessage(jid, {
    text: `*LISTA NEGRA* — ${filas.length} ${filas.length === 1 ? 'cuenta' : 'cuentas'}\n` +
      `\n` +
      filas.slice(0, MAX).join('\n\n') +
      (recortado ? `\n\n_y ${filas.length - MAX} más._` : ''),
  }, { quoted: msg });
}

// ─── !antifake on/off — guard preventivo de entradas ─────────────────────────

async function cmdAntiFake(sock, msg, args, groupMeta) {
  const jid = msg.key.remoteJid;
  if (!jid.endsWith('@g.us')) {
    return sock.sendMessage(jid, { text: aviso(SOLO_GRUPOS, jid, 'grupos') }, { quoted: msg });
  }
  const sender = getSender(msg);
  const allowed = isOwner(sender, msg.key.fromMe, groupMeta)
    || isGroupAdmin(sender, msg.key.fromMe, groupMeta);
  if (!allowed) {
    return sock.sendMessage(jid, { text: aviso(SOLO_ADMINS, jid, 'admins') }, { quoted: msg });
  }

  const arg = (args[0] || '').toLowerCase();
  if (arg !== 'on' && arg !== 'off') {
    const cur = isAntiFakeEnabled(jid) ? 'ACTIVADO' : 'desactivado';
    return sock.sendMessage(jid, {
      text: `Anti-fake está *${cur}*. Usa *!antifake on* u *!antifake off*.\n\n` +
        `Con ON, al entrar alguien:\n` +
        `• Lista negra → expulsión automática\n` +
        `• Foto igual a la de otro miembro o marcada fake → alerta`,
    }, { quoted: msg });
  }

  await toggleAntiFake(jid, arg === 'on');
  return sock.sendMessage(jid, {
    text: arg === 'on'
      ? '*Anti-fake ACTIVADO*: lista negra + huella de fotos en cada entrada.'
      : 'Anti-fake desactivado.',
  }, { quoted: msg });
}

// ─── Guard de entradas (llamado desde bot.js en group-participants add) ──────

// ─── LA LISTA NEGRA NO DEPENDE DE NINGUN INTERRUPTOR ────────────────────────
//
// Esto vivia dentro de guardOnJoin, detras de `if (!isAntiFakeEnabled) return`,
// y con el anti-fake apagado un vetado entraba por la puerta y se quedaba. El
// propio joinRequests.js lo tenia escrito: «la unica rendija es tener el
// antifake apagado». Era esta.
//
// Y no es lo mismo que la huella de fotos. La huella es una SOSPECHA —dos
// cuentas con la misma foto— y por eso solo avisa, y por eso tiene sentido
// poder apagarla. Un veto es una DECISION YA TOMADA sobre esa cuenta: o vale
// siempre o no vale para nada. Un interruptor de grupo no puede deshacer lo que
// el dueño decidio para todos sus grupos.
//
// Devuelve el conjunto de los que echo, para que la parte de la huella no
// gaste una consulta de foto en alguien que ya esta fuera.
// ─── UN VETO DEL ANTI-EMPRESA SE VUELVE A MIRAR (22 oct) ────────────────────
//
// El dueño: «hay veces que también expulsa cuentas que no lo son». Una cuenta
// que dejó la app Business (o a la que se fichó por una ficha vieja) es hoy una
// cuenta de WhatsApp normal, y su veto, que vale para todos los grupos, la
// dejaba fuera para siempre.
//
// Así que un veto puesto por el anti-empresa no se cumple a ciegas: se mira su
// perfil otra vez. Si hoy es una cuenta normal, se levanta y se queda dentro.
// Si sigue siendo Business (también con «No es una empresa»), o no se puede
// saber, el veto sigue. Los vetos puestos a mano, o por otra guarda, no se
// tocan.
const { esVetoDeEmpresa } = require('../utils/precisionEmpresa');

async function vetoDeEmpresaSigue(sock, obj, veto, forms) {
  const candidatos = [obj.phoneNumber, ...forms, ...(veto.aka || [])].filter(Boolean).map(bareJid);
  let tel = candidatos.find((f) => f.endsWith('@s.whatsapp.net'));
  if (!tel) tel = await resolverLid(sock, obj.id).catch(() => null);
  if (!tel) return true;
  const ev = await businessEvidence(sock, tel, { propia: true, fondo: true }).catch(() => ({ estado: 'desconocido' }));
  if (ev.estado !== 'personal') return true;
  await unbanAccount([...forms, ...(veto.aka || []), tel]).catch(() => {});
  for (const f of new Set([...forms, tel])) await recordFacts(f, { empresa: false }).catch(() => {});
  logger.info(`Anti-empresa: levanto el veto de ${tel} (${veto.reason}): hoy es una cuenta normal`);
  return false;
}

async function vetadosAlEntrar(sock, groupJid, joiners, groupMeta) {
  const echados = new Set();
  for (const p of joiners) {
    const obj = typeof p === 'string' ? { id: p } : (p || {});
    if (!obj.id) continue;
    if (isBotJid(sock, obj.id) ||
        isOwner(obj.id, false, groupMeta) ||
        (obj.lid && isOwner(obj.lid, false, groupMeta)) ||
        (obj.phoneNumber && isOwner(obj.phoneNumber, false, groupMeta))) {
      continue;
    }
    const forms = [obj.id, obj.lid, obj.phoneNumber].filter(Boolean).map(bareJid);
    forms.push(canonicalJid(obj.id));

    const bannedAs = await isBanned(forms).catch(() => null);
    if (!bannedAs) continue;
    const veto = await vetoDe(forms).catch(() => null);
    if (esVetoDeEmpresa(veto) && !await vetoDeEmpresaSigue(sock, obj, veto, forms).catch(() => true)) continue;
    echados.add(obj.id);
    // ─── Y SE VA SIN QUE NADIE SE ENTERE ──────────────────────────────────
    //
    // Aqui se anunciaba «fulano esta vetado, expulsado», con mencion incluida.
    // El dueño lo corto y tiene razon: a quien ya esta tachado no se le dedica
    // un mensaje en el grupo. Lo unico que hacia el aviso era dar conversacion
    // —y un @ — a alguien que entro para nada, y dejar en el chat el rastro de
    // que estuvo.
    //
    // Queda en el log, que es donde tiene que estar: ahi sirve para saber que
    // paso si alguien pregunta, y no le da a nadie un minuto de fama.
    if (await aplicarAUno(sock, groupJid, obj.id, 'remove', groupMeta)) {
      logger.info(`lista negra: ${obj.id} entro en ${groupJid} y se fue (vetado como ${shortAcc(bannedAs)})`);
    } else {
      logger.warn(`lista negra: kick de vetado no confirmado en ${groupJid}`);
    }
  }
  return echados;
}

async function guardOnJoin(sock, groupJid, joiners, groupMeta) {
  // Primero el veto, y este va SIEMPRE, encendido o apagado el anti-fake.
  const yaFuera = await vetadosAlEntrar(sock, groupJid, joiners, groupMeta)
    .catch((e) => { logger.warn(`lista negra al entrar: ${e.message}`); return new Set(); });

  if (!isAntiFakeEnabled(groupJid)) return;
  const now = Date.now();

  // Y la huella de la foto, que es una sospecha y por eso si se puede apagar.
  for (const p of joiners) {
    const obj = typeof p === 'string' ? { id: p } : (p || {});
    if (!obj.id) continue;
    // El anti-fake nunca actúa contra el owner (principal o co-owner) ni contra
    // el propio bot: ni kick ni alerta.
    if (isBotJid(sock, obj.id) ||
        isOwner(obj.id, false, groupMeta) ||
        (obj.lid && isOwner(obj.lid, false, groupMeta)) ||
        (obj.phoneNumber && isOwner(obj.phoneNumber, false, groupMeta))) {
      continue;
    }
    // Al que ya echo el veto no se le mira la foto: no esta.
    if (yaFuera.has(obj.id)) continue;

    // Huella de la foto en segundo plano: no bloquea el resto de entradas.
    (async () => {
      const pfp = await fetchPfp(sock, obj.id, { propia: true });
      if (!pfp) return;
      const hash = await computeHash(pfp.buf);
      const acc = canonicalJid(obj.id);
      const matches = await recordAndMatch(groupJid, acc, hash, now);
      // Y CUENTA COMO INDEXADA (22 dic). Con el anti-fake encendido, a quien
      // entraba se le pedía la foto dos veces: aquí y en el índice. El índice
      // ya no la pide (ver la entrada en bot.js), así que lo que él hacía con
      // ella —guardar la de quien da sospecha— se hace aquí.
      yaMirada(obj.id);
      pfpCache.maybeStore({ group: groupJid, rawJid: obj.id, account: acc, matches }, pfp.buf).catch(() => {});
      if (!matches.length) return;

      const presentSet = new Set(
        (groupMeta?.participants || []).flatMap(q =>
          [q?.id, q?.lid, q?.phoneNumber].filter(Boolean).map(canonicalJid)
        )
      );
      const fake = matches.some(m => m.fake);
      const dupes = [...new Set(
        matches.filter(m => m.account !== acc).map(m => shortAcc(m.account))
      )];
      if (!fake && !dupes.length) return;

      const numTag = `@${String(obj.id).split('@')[0]}`;
      const motivo = fake
        ? 'su foto está *marcada como FAKE*'
        : `su foto es la misma que la de ${dupes.join(', ')}${matches.some(m => presentSet.has(m.account)) ? ' (presente en el grupo)' : ''}`;
      await sock.sendMessage(groupJid, {
        text: `*Anti-fake:* ${numTag} acaba de entrar y ${motivo}. Revisadlo con *!fk ${numTag}*.`,
        mentions: [obj.id],
      });
    })().catch(e => logger.warn(`anti-fake: chequeo de foto falló: ${e.message}`));
  }
}

module.exports = { cmdFk, cmdMarkFake, cmdFkBan, cmdFkUnban, cmdFkList, cmdAntiFake, guardOnJoin, vetadosAlEntrar, allForms, shortAcc, esVetoDeEmpresa };
