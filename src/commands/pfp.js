const axios = require('axios');
// Arma el freno de salidas a redes internas (ver src/utils/redSegura.js).
require('../utils/redSegura');
const logger = require('../utils/logger');
const { getTarget, getSender, canonicalJid, fetchPfpUrl, isGroupAdmin, resolverLid } = require('../utils/wa');
const { SOLO_ADMINS } = require('../data/avisos');
const { aviso } = require('../utils/helpers');
const { cobrar, devolver, textoSinSaldo } = require('../utils/auraCobro');
const { computeHash } = require('../utils/phash');
const { recordAndMatch } = require('../utils/pfpStore');
const pfpCache = require('../utils/pfpCache');
// La foto sale con su miniatura y su tamaño (21 nov, ver utils/miniatura.js).
const miniatura = require('../utils/miniatura');
// Tope a onWhatsApp: un WebSocket colgado no lanza, se queda, y sin tope *!pfp*
// se quedaba sin contestar para siempre.
const { withTimeout } = require('../utils/helpers');

function fechaCorta(ts) {
  if (!ts) return '';
  try { return new Date(ts).toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' }); }
  catch { return ''; }
}

// Extrae un número de teléfono de texto libre: acepta wa.me/<num>,
// https://wa.me/<num>, api.whatsapp.com/send?phone=<num>, +34 600..., o el
// número pelado con espacios/guiones. Devuelve solo los dígitos, o null si no
// hay un número plausible (mínimo 7 dígitos, para no tragar basura).
function extractNumber(raw) {
  if (!raw) return null;
  let s = String(raw).trim();
  // phone= de los enlaces api.whatsapp.com/send?phone=...
  const phoneParam = s.match(/[?&]phone=(\d[\d\s\-+]*)/i);
  if (phoneParam) s = phoneParam[1];
  const digits = s.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return null;
  return digits;
}

// Resuelve el objetivo del !pfp a un JID. Prioridad:
//   1) mención o respuesta (lo más fiable: ya viene con el JID real).
//   2) número / enlace wa.me en el texto → valida con onWhatsApp para obtener
//      el JID canónico (y confirmar que la cuenta existe).
// Devuelve { jid, error }. Si error viene con texto, es un mensaje ya listo
// para enviar al usuario.
async function resolveTarget(sock, msg, args) {
  const mentioned = getTarget(msg);
  if (mentioned) return { jid: mentioned };

  const raw = (args || []).join(' ').trim();
  if (!raw) {
    return {
      error:
        'Uso: menciona o responde a alguien, o pasa un número/enlace.\n\n' +
        'Ejemplos:\n' +
        '`!pfp @usuario`\n' +
        '`!pfp wa.me/34600095001`\n' +
        '`!pfp +34 600 00 00 00`',
    };
  }

  // Un @username de WhatsApp que NO es un contacto/mención real no se puede
  // resolver por API todavía (Baileys aún no expone la búsqueda por username).
  // Si llega como texto suelto tipo "@algo" sin dígitos, avisamos claro.
  if (/^@?[a-z][a-z0-9._]*$/i.test(raw) && !/\d{7,}/.test(raw)) {
    return {
      error:
        'Por el @usuario no puedo buscarlo.\n' +
        'Menciona a esa persona, o pasa su número o su enlace wa.me:\n' +
        '`!pfp wa.me/34600095001`',
    };
  }

  const digits = extractNumber(raw);
  if (!digits) {
    return { error: 'No reconocí un número válido ahí. Prueba `!pfp wa.me/34600095001`.' };
  }

  // onWhatsApp confirma que el número tiene cuenta y devuelve su JID canónico.
  try {
    const res = await withTimeout(sock.onWhatsApp(`${digits}@s.whatsapp.net`), 8000);
    const hit = Array.isArray(res) ? res.find(r => r?.exists) : null;
    if (hit?.jid) return { jid: hit.jid };
    return { error: `El número +${digits} no tiene cuenta de WhatsApp (o no es visible).` };
  } catch {
    // Si onWhatsApp falla (red, rate-limit), intentamos igual con el JID crudo;
    // profilePictureUrl dará su propio error si no existe.
    return { jid: `${digits}@s.whatsapp.net` };
  }
}

// Descarga los bytes de una URL de foto de perfil. null si falla.
async function downloadPfp(url) {
  try {
    const res = await axios.get(url, {
      responseType: 'arraybuffer',
      timeout: 10000,
      maxContentLength: 20 * 1024 * 1024,
      maxBodyLength: 20 * 1024 * 1024,
    });
    return Buffer.from(res.data);
  } catch { return null; }
}

// !pfp @user | !pfp wa.me/<num> | !pfp <num> | !pfp (a ti mismo) — trae la foto
// de perfil. Si está oculta/no visible, cae a la última foto conocida guardada
// en caché (de cuando el bot la vio en algún momento).
async function cmdPfp(sock, msg, args, groupMeta) {
  const jid = msg.key.remoteJid;

  // Consultar la foto de otro cuesta aura: cada !pfp es una peticion a los
  // servidores de WhatsApp y era el comando mas facil de disparar en bucle.
  const quienPide = getSender(msg);
  // SOLO ADMINS, por decision del dueño. Se mira ANTES de cobrar: al que no
  // puede usarlo no se le toca el saldo. isGroupAdmin ya incluye al dueño.
  if (!isGroupAdmin(quienPide, msg.key.fromMe, groupMeta)) {
    return sock.sendMessage(jid, { text: aviso(SOLO_ADMINS, jid, 'admins') }, { quoted: msg });
  }
  const pago = await cobrar(jid, quienPide, 'pfp', { fromMe: msg.key.fromMe, groupMeta });
  if (!pago.ok) {
    return sock.sendMessage(jid, { text: textoSinSaldo('pfp', pago, jid) }, { quoted: msg });
  }
  // Se cobra al entrar, pero solo se cobra de verdad si el bot entrega algo.
  // Si no hay a quien mirar, o si la consulta falla por red, se devuelve: nadie
  // paga por un mensaje de error que ademas le va a obligar a repetir.
  const reembolsar = () => devolver(jid, quienPide, pago, 'pfp')
    .catch((e) => logger.unaVez('devolver aura (pfp)', e));

  // Sin mención ni argumentos → tu propia foto.
  const hasMention = !!getTarget(msg);
  const hasArgs = !!((args || []).join(' ').trim());
  let target, error;
  if (!hasMention && !hasArgs) {
    target = getSender(msg);
  } else {
    ({ jid: target, error } = await resolveTarget(sock, msg, args));
    if (error) {
      await reembolsar();
      return sock.sendMessage(jid, { text: error }, { quoted: msg });
    }
  }

  // Un @lid sin traducir se traduce con la sesion antes de nada: la foto se
  // pide primero por el telefono (ver fetchPfpUrl), y sin el solo queda la
  // forma @lid, que WhatsApp contesta peor.
  if (target.endsWith('@lid')) await resolverLid(sock, target);

  const num = target.split('@')[0];
  const isPhone = target.endsWith('@s.whatsapp.net');
  const tag = isPhone ? `+${num}` : `@${num}`;
  const acc = canonicalJid(target);

  // 1) Intento la foto actual.
  //
  // `fetchPfpUrl` distingue "confirmado sin foto" (devuelve null) de un fallo
  // pasajero de red/límite de peticiones (lanza). Antes cualquier hipo se
  // trataba igual que "no tiene foto" y el bot afirmaba con seguridad algo que
  // en realidad no había podido comprobar — de ahí que pareciera fallar al
  // azar con cuentas que sí tenían foto visible.
  let imageBuffer = null;
  let falloPasajero = false;
  let restringida = false;
  let tope = null;
  try {
    const url = await fetchPfpUrl(sock, target, 'image');
    if (url) {
      imageBuffer = await downloadPfp(url);
      // WhatsApp confirmó que la foto existe (devolvió una URL real); si la
      // descarga en sí falla, eso tampoco es "sin foto".
      if (!imageBuffer) falloPasajero = true;
    }
  } catch (err) {
    // Tres casos, no dos. La foto limitada a contactos NO es un hipo de red:
    // decirle a alguien que reintente contra una restricción de privacidad es
    // mandarlo a chocar contra la misma pared cada rato.
    if (err?.restringida) restringida = true;
    else if (err?.code === 'TOPE_HORA' || err?.code === 'TOPE_DIARIO') { falloPasajero = true; tope = err.code; }
    else {
      falloPasajero = true;
      // Se deja el código en el log. Cuando esto vuelva a fallar con una cuenta
      // que sí tiene foto, el log dice por qué en vez de obligar a adivinar.
      logger.warn(`!pfp: ${target} fallo no clasificado (data=${err?.data}, msg=${err?.message})`);
    }
  }

  if (imageBuffer) {
    // Alimenta el historial de huellas y, SOLO si la cuenta es sospechosa o muy
    // activa, guarda la foto reducida en caché (para mostrarla si luego la
    // ocultan). Todo en segundo plano, sin bloquear la respuesta.
    const group = jid.endsWith('@g.us') ? jid : null;
    computeHash(imageBuffer)
      .then(hash => recordAndMatch(group, acc, hash))
      .then(matches => pfpCache.maybeStore({ group, rawJid: target, account: acc, matches }, imageBuffer))
      .catch(() => {});
    return sock.sendMessage(jid, {
      image: imageBuffer,
      ...(await miniatura.deFoto(imageBuffer)),
      caption: tag,
      mentions: [target],
    }, { quoted: msg });
  }

  // 2) Sin foto actual → última conocida en caché. La leyenda dice la verdad
  // según el caso: si fue un fallo pasajero, no se afirma que esté oculta.
  const cached = await pfpCache.get(acc).catch(() => null);
  if (cached?.buf?.length) {
    return sock.sendMessage(jid, {
      image: cached.buf,
      ...(await miniatura.deFoto(cached.buf)),
      caption: restringida
        ? `${tag}\n_Tiene la foto limitada a sus contactos — esta es la última que el bot llegó a ver, del ${fechaCorta(cached.lastSeen)}._`
        : falloPasajero
        ? `${tag}\n_No pude comprobar la foto actual ahora mismo — esta es la última que se conoce, del ${fechaCorta(cached.lastSeen)}._`
        : `${tag}\n_Foto oculta ahora — última vista el ${fechaCorta(cached.lastSeen)}._`,
      mentions: [target],
    }, { quoted: msg });
  }

  // 3) Nada guardado. SIN FOTO NO SE COBRA, y da igual el motivo.
  //
  // Antes solo se devolvia el fallo pasajero: un "no tiene foto" confirmado se
  // cobraba porque el bot habia hecho el trabajo y dado una respuesta. El
  // argumento era razonable con el comando a 25; a 80 ya no. Quien escribe
  // *!pfp* viene a por una imagen, no a por un dictamen sobre si existe, y
  // cobrarle el precio mas alto del bot por un "pues no" es cobrarle por nada.
  //
  // Las dos mitades de la regla se sostienen juntas: el precio es alto para que
  // el rastreo de fotos no salga gratis, y solo se cobra cuando la foto llega.
  //
  // Y NO SE JURA QUE NO LA HA VISTO (27 dic). Decía «yo no le he visto ninguna antes»,
  // y casi nunca se guarda: con quien se la había enseñado ayer a todo el grupo, era
  // mentira. Con el dueño, siempre.
  await reembolsar();
  return sock.sendMessage(jid, {
    text: restringida
      ? `${tag} solo enseña la foto a sus contactos, y yo no estoy entre ellos. Por mucho que insistas, no va a salir.`
      : tope === 'TOPE_DIARIO'
      ? `Por hoy he llegado al tope de fotos. La de ${tag}, mañana.`
      : tope
      ? `He llegado al tope de fotos de esta hora. La de ${tag}, dentro de un rato.`
      : falloPasajero
      ? `No pude comprobar la foto de ${tag} ahora mismo (fallo de red). Prueba otra vez en un rato.`
      : `${tag} no tiene foto a la vista, y yo no tengo ninguna suya guardada.`,
    mentions: [target],
  }, { quoted: msg });
}

module.exports = { cmdPfp, resolveTarget, extractNumber };
