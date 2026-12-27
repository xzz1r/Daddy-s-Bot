const { getState, setState, toggleGroup, pausaDeAura } = require('../utils/state');
const { formatUptime, fmt, pickFresh } = require('../utils/helpers');
const { isOwner, isMainOwner, isGroupAdmin, getSender, getTarget, bareJid, canonicalJid, isAdmin, isBotJid, esMiembroActual, participantePorJid, phoneMatch, contactoPublico, sameUser } = require('../utils/wa');
const { getCasinoCount, msUntilReset, tiradasDeHoy, hitosCobrados } = require('../utils/casinoStore');
const { verRacha } = require('../utils/rachaStore');
const { nextMilestone } = require('../utils/casino');
const { PRECIOS, APUESTA, CONTRA, ACTIVIDAD_MSGS, TIRADAS_PAGADAS, RACHA, ADMIN, HITOS } = require('../utils/economia');
const { ACCIONES, ACTIVAS } = require('./acciones');
const { RAFAGA } = require('../utils/auraCobro');
const config = require('../config');
const logger = require('../utils/logger');
const { SOLO_GRUPOS } = require('../data/avisos');
const { aviso, avisoPermiso } = require('../utils/helpers');
const { puedeOculto, respuestaOculta, loLeeOtro } = require('../utils/oculto');

// Captured once at startup (module load ≈ process start). Used for a real
// "uptime" — state.stats.startTime persists across restarts so it measured the
// bot's age, not how long this process has been running.
const PROCESS_START = Date.now();

// !on - turn bot on (in group or globally)
async function cmdOn(sock, msg, groupMeta) {
  const jid = msg.key.remoteJid;
  const sender = getSender(msg);
  const isGroup = jid.endsWith('@g.us');

  if (isGroup) {
    // Solo el owner tier. Antes bastaba con ser admin del grupo, asi que
    // cualquier admin podia apagar el bot entero; ahora encender y apagar es
    // del duenyo, como el resto de interruptores del bot.
    if (!isOwner(sender, msg.key.fromMe, groupMeta)) {
      return sock.sendMessage(jid, { text: avisoPermiso(jid, sender, groupMeta) }, { quoted: msg });
    }
    await toggleGroup(jid, true);
    return sock.sendMessage(jid, { text: 'Bot *activado* en este grupo.' }, { quoted: msg });
  }

  if (!isOwner(sender, msg.key.fromMe, groupMeta)) {
    return sock.sendMessage(jid, { text: avisoPermiso(jid, sender, groupMeta) }, { quoted: msg });
  }

  await setState({ botEnabled: true });
  await sock.sendMessage(jid, { text: 'Bot *activado* globalmente.' }, { quoted: msg });
  logger.success('Bot activado globalmente');
}

// !off - turn bot off (in group or globally)
async function cmdOff(sock, msg, groupMeta) {
  const jid = msg.key.remoteJid;
  const sender = getSender(msg);
  const isGroup = jid.endsWith('@g.us');

  if (isGroup) {
    // Solo el owner tier. Antes bastaba con ser admin del grupo, asi que
    // cualquier admin podia apagar el bot entero; ahora encender y apagar es
    // del duenyo, como el resto de interruptores del bot.
    if (!isOwner(sender, msg.key.fromMe, groupMeta)) {
      return sock.sendMessage(jid, { text: avisoPermiso(jid, sender, groupMeta) }, { quoted: msg });
    }
    await toggleGroup(jid, false);
    return sock.sendMessage(jid, { text: 'Bot *desactivado* en este grupo.' }, { quoted: msg });
  }

  if (!isOwner(sender, msg.key.fromMe, groupMeta)) {
    return sock.sendMessage(jid, { text: avisoPermiso(jid, sender, groupMeta) }, { quoted: msg });
  }

  await setState({ botEnabled: false });
  await sock.sendMessage(jid, { text: 'Bot *desactivado* globalmente.' }, { quoted: msg });
  logger.warn('Bot desactivado globalmente');
}

// !ping - latency check. Uses the WebSocket IQ ping (raw network RTT to
// WhatsApp servers) instead of round-tripping an encrypted message — that
// avoids the 700-1300ms E2E encryption + delivery overhead and gives a
// stable number that actually reflects connection quality.
async function cmdPing(sock, msg) {
  const jid = msg.key.remoteJid;

  // VARIAS MEDIDAS, NO UNA.
  //
  // Antes se mandaba un solo paquete y se cantaba ese numero. Una muestra suelta
  // no dice cual es la latencia: dice lo que tardo ESE paquete, y basta con que
  // uno pille la red en mal momento para que salga 140 en una linea que va a 90.
  // De ahi la sensacion de "siempre esta por encima de 100".
  //
  // Con tres se ve la diferencia entre la latencia de verdad (la mejor, que es
  // el suelo de la linea) y lo que se pierde por congestion (la peor). Si las
  // dos van juntas, ese es tu suelo y no hay nada que tocar; si bailan mucho, es
  // la red del momento.
  const medidas = [];
  if (typeof sock.query === 'function') {
    const pingOnce = async () => {
      const start = process.hrtime.bigint();
      await sock.query({
        tag: 'iq',
        attrs: { to: 's.whatsapp.net', type: 'get', xmlns: 'w:p' },
        content: [{ tag: 'ping', attrs: {} }],
      }, 5000);
      return Math.round(Number(process.hrtime.bigint() - start) / 1e6);
    };
    // UNA DETRAS DE OTRA, NO LAS TRES A LA VEZ. Lanzadas juntas compartian
    // conexion: la segunda y la tercera esperaban a que se atendiera la
    // primera, y lo que median era la cola. Seguidas, cada una mide la linea
    // sola, y con cinco hay mas opciones de pillar el suelo de verdad, que es
    // lo que se enseña. Un ping que se cae a la mitad no tumba los demas.
    for (let i = 0; i < 5; i++) {
      try { medidas.push(await pingOnce()); } catch { /* esa se perdio: van las otras */ }
    }
  }

  // LA CIFRA Y NADA MAS.
  //
  // Se toman cinco medidas y se enseña la mejor, porque una sola puede
  // salir mal por un hipo y dar un numero que no representa nada. Pero eso es
  // cocina: el "_(peor de 3: 118ms)_" que salia al lado no le sirve a nadie —
  // quien escribe *!ping* quiere saber si el bot va rapido, no la dispersion de
  // la muestra.
  //
  // Antes tambien habia un comentario por tramo ("Va fino", "Normal para un
  // servidor lejos de WhatsApp", "Alto. Es la distancia del servidor, no el
  // bot"). Fuera los tres por lo mismo: si el numero es alto se ve, y si es bajo
  // tambien.
  const texto = medidas.length ? `*${Math.min(...medidas)}ms*` : 'Ping';

  // Citado, como todo lo demas. En un grupo rapido un "34ms" suelto no se sabe
  // de que comando venia.
  await sock.sendMessage(jid, { text: texto }, { quoted: msg });
}

// !info - bot status
function numeroDeWhoami(args) {
  const todo = (args || []).join(' ');
  const enlace = todo.match(/(?:wa\.me\/|phone=)(\d{6,15})/i);
  const digitos = enlace ? enlace[1] : todo.replace(/\D/g, '');
  if (digitos.length >= 8 && digitos.length <= 15) return digitos;
  return '';
}

function rangoEnGrupo(sock, persona, groupMeta, elDelBot = false) {
  if (isBotJid(sock, persona)) return 'este bot';
  // EL RANGO DEL BOT NO SALE EN EL GRUPO. NUNCA. NI EL TUYO.
  //
  // ESTO SE VIO EN PRODUCCION Y ES LA PEOR FUGA QUE HA TENIDO EL BOT.
  // Cualquiera podia escribir *!whoami @alguien* y el bot contestaba
  // "*Rango:* dueño" en cuanto acertaba con la cuenta. O sea que averiguar
  // quien manda en el bot costaba probar tres o cuatro menciones — y ni eso,
  // porque escribiendolo el propio dueño en el grupo salia igual.
  //
  // La version anterior cuido la PALABRA —evito escribir "owner" porque
  // "esa palabra es la que delata quien manda"— pero no el DATO, que es lo
  // que delata. Cambiar la etiqueta no cambia lo que se esta diciendo.
  //
  // Aqui se decide por DONDE se pregunta: en el privado del bot solo entra el
  // tier dueño (la puerta del manejador lo cierra al resto). En un grupo no se
  // dice jamas, y quien quiera saber su propio rango lo tiene a un mensaje
  // privado. En el chat de otra persona, desde el numero del bot, tampoco: lo
  // lee ella (27 dic).
  //
  // Y POR PRIVADO, POR QUIEN PREGUNTA (27 dic). El dueño ve el de cualquiera y un
  // co-dueño solo el suyo: probando con cada numero de un grupo, «dueño» le
  // decia cuales son los del dueño.
  if (elDelBot) {
    if (isMainOwner(persona, false, groupMeta)) return 'dueño';
    if (isOwner(persona, false, groupMeta)) return 'co-dueño';
  }
  if (!groupMeta?.participants) return null;
  const p = participantePorJid(groupMeta, bareJid(persona))
    || participantePorJid(groupMeta, canonicalJid(persona));
  if (p) {
    if (p.admin === 'superadmin') return 'creador';
    if (p.admin === 'admin') return 'admin';
    return 'miembro';
  }
  if (isAdmin(groupMeta.participants, persona)) return 'admin';
  // Iban al revés, y a quien no estaba se le daba por miembro (27 dic).
  if (esMiembroActual(groupMeta, persona)) return 'miembro';
  return 'no está en este grupo';
}

// DE QUIÉN ES UN NÚMERO NO LO DICE EL BOT (27 dic). *!whoami <número>* lo puede
// escribir cualquiera, y buscaba ese número en todas las formas de cada miembro:
//   · en un grupo donde cada uno es un @lid, contestaba con el @lid de quien lo
//     tiene y si es admin. Con el número del dueño se sabía qué miembro es;
//   · y al revés: el @lid es el mismo en todas partes, así que con el que se ve en
//     un grupo contestaba, en otro que va por teléfono, con su teléfono.
// Donde los teléfonos no se ven se repite el número y nada más, esté o no esté; y
// donde se ven, se busca solo por el teléfono.
function personaDeWhoami(msg, args, groupMeta) {
  const mencionado = getTarget(msg);
  if (mencionado) return { persona: mencionado };
  const digitos = numeroDeWhoami(args);
  if (!digitos) return { persona: getSender(msg) };
  const gente = (groupMeta?.participants || []).map((p) => String(p?.id || ''));
  const suya = gente.find((id) => id.endsWith('@s.whatsapp.net') && phoneMatch(id.split('@')[0].split(':')[0], digitos));
  return { persona: suya || `${digitos}@s.whatsapp.net`, sinRango: gente.some((id) => id.endsWith('@lid')) };
}

// !whoami — JID y rango de quien lo pide. Con mención, respuesta o número,
// el de esa cuenta. El rango es el del bot (dueño / co-dueño) y, si no, el
// de WhatsApp en este grupo (creador / admin / miembro). No se escribe
// "owner": esa palabra es la que delata quién manda.
async function cmdWhoami(sock, msg, args, groupMeta) {
  const jid = msg.key.remoteJid;
  const { persona, sinRango } = personaDeWhoami(msg, args, groupMeta);
  const lineas = [`*JID:* ${bareJid(persona)}`];
  const elDelBot = !loLeeOtro(sock, msg) && (puedeOculto('dueño', msg, groupMeta) || sameUser(persona, getSender(msg)));
  const rango = sinRango ? null : rangoEnGrupo(sock, persona, groupMeta, elDelBot);
  if (rango) lineas.push(`*Rango:* ${rango}`);
  await sock.sendMessage(jid, { text: lineas.join('\n') }, { quoted: msg });
}

async function cmdInfo(sock, msg) {
  const jid = msg.key.remoteJid;
  const state = getState();
  const uptime = formatUptime(Date.now() - PROCESS_START);
  const status = state.botEnabled ? 'Activo' : 'Inactivo';

  const text =
`*${config.botName}*

Estado:    ${status}
Uptime:    ${uptime}
Mensajes:  ${state.stats?.messagesReceived || 0}
Comandos:  ${state.stats?.commandsExecuted || 0}
Stickers:  ${state.stats?.stickersCreated || 0}
Musica:    ${state.stats?.musicPlayed || 0}
Prefijo:   ${config.prefijos.join('  ')}`;

  await sock.sendMessage(jid, { text }, { quoted: msg });
}

// Frases sobre el aura que acompañan al progreso diario. Rotan para que el
// comando no cante siempre lo mismo.
const AURA_LINES = [
  'Escribir paga. Poco, como a todo el mundo, pero paga.',
  'Aquí se cuenta todo: lo que escribes, lo que pierdes y las veces que vienes a mirar esto.',
  'Los bonos premian escribir, no respirar. Si crees que por estar en la lista ya te llevas algo, vete a la mierda.',
  'El aura se gana escribiendo. Por leer a escondidas y poner caritas no te cae ni una puta moneda.',
  'El bono es por mensajes, no por pena. Lo digo por si ibas a contarme tu vida.',
  'Escribir es gratis y encima paga. Más fácil no te lo puedo poner sin bajarme los pantalones.',
  'La racha se rompe el día que no llegas al mínimo. Un día de vaguear y vuelves a cero, como en todo lo tuyo.',
  'Lo que ganas escribiendo te lo pueden quitar robando. Guárdalo en el banco o reza.',
  'Apostar es lo que más rápido te deja sin aura. Y vas a apostar, que ya te estoy viendo la cara.',
  'Puedes regalar aura con !dar. No lo vas a hacer, que eres una rata, pero puedes.',
  'El aura no se hereda. Con tus genes, da gracias.',
  'Con mucha aura encima te miran el culo: ahí llevas la cartera.',
  'El top del aura es de quien aparece, no de quien presume. Tú presumes.',
  'Quien no escribe no cobra. Quien escribe y apuesta, tampoco.',
  'Aura suelta, aura que te quitan. Cierra las piernas y abre el banco.',
  'El bote se llena con las multas de los que fallan robando. Tus fracasos también le pagan a alguien.',
  'Cada !aura es una tirada. El número lo pone la suerte y la cara de gilipoyas la pones tú.',
  'Hay hitos de mensajes que pagan extra. Habla más y piensa menos, que lo segundo no paga.',
  'Quien escribe cobra. Quien mira, que se traiga palomitas.',
  'En la tienda hay escudo, ganzúa y cebo. Cómpralos con tu aura, que con la cara no te fían.',
  'Tu saldo lo puede mirar cualquiera con un comando. Métele algo, que da apuro.',
  'Lo que tienes lo has escrito, lo has robado o te ha tocado en los dados. Mérito, lo justo.',
  'Los fantasmas no ven un punto, ni una caña, ni un puto gracias.',
  'Robar sale bien a veces y escribir sale bien siempre. Tú vas a robar igual, porque eres así.',
  'Ahí tienes las cifras de hoy. Míralas otra vez, a ver si suben por pena.',
  'Las excusas no puntúan. Lástima, porque ahí irías en cabeza.',
  'La racha es venir todos los días y cumplir. Justo lo que no has hecho nunca con nadie.',
  'El aura no se puede fingir. Los orgasmos y tu felicidad en las historias, sí.',
  'Puedes ganar aura desde el váter. Es el único sitio donde cagarla sale rentable.',
  'Lo que guardas en el banco no te lo roban en la calle. Ya te robo yo en la ventanilla.',
];

// !casino / !aura hoy — progreso diario de aura del que lo pide
async function cmdCasino(sock, msg, groupMeta) {
  const jid = msg.key.remoteJid;
  if (!jid.endsWith('@g.us')) {
    return sock.sendMessage(jid, { text: aviso(SOLO_GRUPOS, jid, 'grupos') }, { quoted: msg });
  }

  const sender = getSender(msg);

  // AL OWNER PRINCIPAL NO SE LE CONTESTA, y aqui la fachada NO vale.
  //
  // Se probo a darle un informe con numeros inventados, como se hace en la
  // tirada y en el contraataque, y esta mal por un motivo que no tienen los
  // otros sitios: este comando entero ES el contador de mensajes. No enseña un
  // dato suyo de paso, enseña mensajes de hoy, hitos que faltan y la racha —
  // cuatro lineas de una mecanica en la que el no participa, porque sus
  // mensajes no se cuentan por diseño.
  //
  // Y lo peor: le anunciaria "faltan 145 msgs para el Tier 1", o sea un bono que
  // NUNCA le va a llegar. Una fachada que promete un premio inexistente es peor
  // que el silencio, porque tarde o temprano el premio no aparece.
  //
  // Asi que se calla, como antes. El silencio no se distingue de un comando que
  // no salio, que es el mismo criterio de !count y !relevancia. La fachada se
  // queda donde si tiene sentido: donde el bot ya iba a enseñar un numero suyo
  // dentro de algo que si le aplica.
  if (isMainOwner(sender, msg.key.fromMe, groupMeta)) return;

  const [count, ms, tiradas, racha, cobrados] = await Promise.all([
    getCasinoCount(jid, sender),
    msUntilReset(jid),
    tiradasDeHoy(jid, sender),
    verRacha(jid, sender),
    hitosCobrados(jid, sender),
  ]);

  // Los hitos cobrados hacen falta aqui igual que en el aviso: sin ellos esto
  // enseñaba el proximo tramo por resto —"Tier 1 (200 msgs)" a alguien que ya
  // llevaba 900— y prometia un bono que no iba a llegar.
  const next = nextMilestone(count, cobrados);
  const lineaBono = next
    ? `Próximo bono: Tier ${next.tier} a los ${fmt(next.hito)} — faltan *${fmt(next.remaining)}* msgs`
    : `Bonos de hoy: *los ${HITOS.length} cobrados*`;

  const hours = Math.floor(ms / 3_600_000);
  const mins  = Math.floor((ms % 3_600_000) / 60_000);
  const resetStr = ms > 0 ? `${hours}h ${mins}min` : 'pronto';

  // Cuántas tiradas de pago le quedan hoy. No se ve en ningún otro sitio hasta
  // que se acaban y el bot lo dice en la propia tirada, así que enseñarlo aquí
  // es lo que evita la sorpresa.
  const quedan = Math.max(0, TIRADAS_PAGADAS - tiradas);

  // La racha se paga en silencio, así que este es el único sitio donde se ve el
  // número antes de llegar a un hito. Y hace falta decir DOS cosas distintas:
  // cuántos días llevas y si el de hoy ya está asegurado — sin lo segundo,
  // alguien con 29 días no sabe si puede irse a dormir tranquilo.
  const lineaRacha = racha.hoyCuenta
    ? `Racha: *${fmt(racha.dias)}* ${racha.dias === 1 ? 'día' : 'días'} — hoy ya cuenta`
    : `Racha: *${fmt(racha.dias)}* ${racha.dias === 1 ? 'día' : 'días'} — te faltan *${fmt(Math.max(0, RACHA.minMensajes - racha.msgs))}* msgs para asegurar hoy`;

  const text =
    `*AURA — HOY*\n\n` +
    `Mensajes hoy: *${fmt(count)}*\n` +
    `Tiradas que pagan: *${fmt(quedan)}* de ${TIRADAS_PAGADAS}, entre todos los grupos\n` +
    `${lineaRacha}\n` +
    `${lineaBono}\n` +
    `${pickFresh(AURA_LINES, `${jid}|auralines`)}\n\n` +
    `_Reset en ${resetStr}_`;

  await sock.sendMessage(jid, { text }, { quoted: msg });
}

// !Commands / !ayuda / !help / !menu
// LA LISTA ENTERA, SOLO SI SE PIDE (*!help todo*).
//
// Aqui si van todos los alias, porque quien llega a esta pantalla ha tenido que
// pedirla: no la va a encontrar de sorpresa ni le va a tapar lo que buscaba.
// Es la diferencia entre una referencia y un muro — la misma informacion, pero
// una la abres tu y la otra te cae encima.
// EL BLOQUE DE ACCIONES SE DIBUJA SOLO, Y SI NO HAY NINGUNA NO SE DIBUJA.
//
// Las frases de estos comandos las escribe Grok, y hasta que un pool no existe
// la accion esta apagada: no tiene handler y no contesta. Escrita a mano, esta
// seccion anunciaria veintiun comandos de los que a lo mejor funcionan tres —que es
// la unica cosa que el menu no puede hacer— asi que se genera de la misma tabla
// de la que sale el dispatcher. Lo que no esta activo, no se nombra; y el dia
// que se activen todas, aparecen aqui solas.
//
// Las dos vistas salen del mismo sitio a proposito: el menu corto da el nombre
// en ingles y *!help todo* da ademas los alias en castellano.
function filas(items, porFila, junta) {
  const out = [];
  for (let i = 0; i < items.length; i += porFila) out.push(items.slice(i, i + porFila).join(junta));
  return out;
}

// ─── LO QUE ENTIENDE EL BOT Y LO QUE ENSEÑA EL MENU NO SON LO MISMO ─────────
//
// El dispatcher quita tildes y eñes antes de comparar (normalizarComando), asi
// que un `case` con eñe no se alcanza jamas y el alias tiene que guardarse como
// *punetazo*. Eso funciona: quien escribe "puñetazo" llega igual.
//
// Lo que no vale es ENSEÑARLO asi. El menu es el unico sitio donde el bot
// documenta su propio idioma, y ahi salia *!punetazo*, *!coscorron*, *!reirse*,
// *!musica* y *!cancion*. Cinco faltas de ortografia en la pantalla que explica
// como se le habla, y en un bot cuya regla numero uno es no parecer una maquina.
//
// Las dos formas funcionan al escribirlas, asi que ensenyar la buena no rompe nada:
// solo deja de dar la impresion de que el bot no sabe escribir.
//
// El menu CORTO de las acciones ya lo resolvia por su cuenta con el campo `es`
// de la tabla de acciones. Esta tabla es para todo lo demas, y `npm run check`
// comprueba las dos cosas: que cada clave sea un comando de verdad, y que al
// normalizar el valor salga exactamente la clave — o sea, que lo que se enseña
// se pueda escribir.
const COMO_SE_ESCRIBE = {
  punetazo: 'puñetazo',
  coscorron: 'coscorrón',
  reirse: 'reírse',
  musica: 'música',
  cancion: 'canción',
  verguenza: 'vergüenza',
};
const comoSeEscribe = (x) => COMO_SE_ESCRIBE[x] || x;

// La lista entera, con todos los alias: dos acciones por linea.
function bloqueAccionesTodo(p) {
  if (!ACTIVAS.length) return '';
  const cada = ACTIVAS.map((n) => ACCIONES[n].cmds.map((x) => `${p}${comoSeEscribe(x)}`).join(' · '));
  return `\n*ACCIONES*\n${filas(cada, 2, '  ·  ').join('\n')}\n`;
}

// El menu corto: cada accion por su nombre en castellano, y el precio pegado al
// que cuesta el doble.
function bloqueAcciones(p, c) {
  if (!ACTIVAS.length) return '';
  // EL NOMBRE EN CASTELLANO, Y SOLO ESE (25 nov). Iba «*!hug* _abrazo_»: el
  // ingles como comando y el castellano como explicacion, dos palabras por
  // accion y once lineas. El dueño: «ajusta la lista; más corta, coherente».
  // El castellano YA es un comando (*!abrazo*, *!puñetazo*…) y se entiende
  // solo, asi que va el, sin glosa. El ingles sigue funcionando y sale en la
  // lista larga (*!help todo*), como todos los alias.
  // Si la glosa no es un comando («de la mano», «dar de comer»), va el ingles
  // con su glosa: *!comer* se leeria como otra cosa.
  const sinTilde = (x) => String(x).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const nombre = (n) => {
    const a = ACCIONES[n];
    const es = a.es && a.cmds.find((x) => sinTilde(x) === sinTilde(a.es));
    return es ? `*${p}${comoSeEscribe(es)}*` : `*${p}${a.cmds[0]}*${a.es ? ` _${a.es}_` : ''}`;
  };
  const sfw = ACTIVAS.filter((n) => !ACCIONES[n].nsfw);
  const nsfw = ACTIVAS.filter((n) => ACCIONES[n].nsfw);
  const lineas = [];
  if (sfw.length) {
    // EL RECARGO SE DICE AQUI, en la unica linea donde alguien mira el precio
    // antes de gastar. Un precio que sube sin avisar se lee como un fallo.
    lineas.push(pausaDeAura()
      ? '_Sobre alguien. En inglés también valen._'
      : `_Sobre alguien, ${c('accion')} cada una (de la ${RAFAGA.gratis + 1}ª del día, el doble). En inglés también valen._`);
    lineas.push(...filas(sfw.map(nombre), 6, ' · '));
  }
  // El precio delante y para las cuatro: pegado detras de *!azote* se leia
  // como el precio de esa sola.
  if (nsfw.length) lineas.push(`_Las explícitas${pausaDeAura() ? '' : `, ${c('accionNsfw')} cada una`}:_ ${nsfw.map(nombre).join(' · ')}`);
  return `\n*ACCIONES*\n${lineas.join('\n')}\n`;
}

// LO QUE SOLO PUEDE EL TIER DUEÑO, en corto y con todas sus formas. Sale en el
// menú por privado; en un grupo le llega aparte, a su privado (ver cmdHelp).
const loDelTier = (p, enPausa) => `*${p}demote* ·${enPausa ? '' : ` *${p}resetaura* ·`} *${p}resetcount* · *${p}on*/*${p}off* · *${p}clearcache* · *${p}diag*
*${p}listanegra* — ver, meter y sacar números de la lista negra global
*${p}inactivos purge* — echa a los de *${p}inactivos* (pide confirmar)
_on/off:_ *${p}antiadmin* *${p}antilink* *${p}antiempresa* *${p}antifoto* *${p}adminmode*${enPausa ? '' : ` *${p}aura*`}
`;
const loDelTierTodo = (p, enPausa) => `${p}on  ·  ${p}off  ·  ${p}demote · ${p}degradar
${p}listanegra  ·  ${p}inactivos purge
${p}antilink  ·  ${p}antifoto  ·  ${p}antiempresa · ${p}antibusiness  ·  ${p}antiadmin
${p}adminmode · ${p}soloadmins · ${p}soloadmin${enPausa ? '' : `  ·  ${p}aura on/off`}
${p}resetcount · ${p}resetconteo${enPausa ? '' : `  ·  ${p}resetaura`}
${p}clearcache · ${p}borracache  ·  ${p}diag
`;

// LA LISTA ENTERA, CON LAS MISMAS SECCIONES Y EN EL MISMO ORDEN QUE EL MENU
// CORTO (25 nov: «coherencia»). Solo nombres: lo que hace cada uno lo dice el
// menu corto. « · » une las formas de un mismo comando; «  ·  », comandos
// distintos.
//
// EN LA PAUSA DEL AURA, SIN LO DEL AURA (dueño, 23 dic: «callada por completo»):
// esos comandos no contestan en un grupo, y anunciarlos seria mandar a la gente
// a hablarle a la pared.
function textoCompleto(p, c, esAdmin, conLoSuyo, enPausa) {
  return `*TODOS LOS COMANDOS*
_Cada comando, con todas sus formas. Cualquiera vale._

*HERRAMIENTAS*
${p}play · ${p}música · ${p}canción · ${p}song · ${p}playsong · ${p}playaudio
${p}tt · ${p}tiktok  ·  ${p}ig · ${p}insta · ${p}instagram  ·  ${p}pin · ${p}pinterest
${p}x · ${p}twitter · ${p}tuit · ${p}tweet
${p}next · ${p}otra · ${p}siguiente
${p}s · ${p}sticker · ${p}stk  ·  ${p}s2
${p}toimg · ${p}stimg  ·  ${p}tovid  ·  ${p}ttp · ${p}texto
${p}cachelist · ${p}listacache · ${p}cache

*DINÁMICAS*
${p}roast · ${p}quemar · ${p}destruir · ${p}flamear
${p}mog · ${p}moggear  ·  ${p}ship  ·  ${p}rizz  ·  ${p}piropo  ·  ${p}wingman
${p}top5  ·  ${p}top10
${p}puta ${p}guarra ${p}maricon ${p}incel ${p}gay ${p}femboy ${p}cerdo ${p}rata
${p}simp ${p}friki ${p}inutil ${p}perdedor · ${p}l  ·  ${p}fea ${p}gorda ${p}infiel ${p}iq
${p}feminidad ${p}masculinidad ${p}linda ${p}lindo ${p}hot ${p}sexy ${p}fiel ${p}crack ${p}ganador
${bloqueAccionesTodo(p)}
${enPausa ? '' : `*AURA Y ROBO*
${p}aura  ·  ${p}saldo · ${p}miaura  ·  ${p}ranking · ${p}auratop · ${p}top
${p}hoy · ${p}casino  ·  ${p}guia · ${p}aurahelp · ${p}guiaaura
${p}apostar · ${p}apuesta · ${p}apuestas  ·  ${p}duel · ${p}duelo · ${p}1v1
${p}dar · ${p}regalar · ${p}transferir · ${p}pagar · ${p}donar
${p}tienda · ${p}shop  ·  ${p}comprar  ·  ${p}bote  ·  ${p}caja · ${p}registradora
${p}robo · ${p}robar  ·  ${p}quienmerobo · ${p}robados
${p}contrarobo · ${p}contraataque · ${p}contraatacar · ${p}vengarse
${p}buscados · ${p}cartel · ${p}wanted · ${p}mostwanted · ${p}recompensas
${p}asalto · ${p}asaltar  ·  ${p}atraco · ${p}atracar
${p}banco · ${p}vault · ${p}safe  ·  ${p}lock · ${p}stash  ·  ${p}unlock  ·  ${p}robarbanco

`}*ACTIVIDAD*
${p}relevancia · ${p}importancia · ${p}relevance
${p}caso · ${p}expediente
${p}vs · ${p}versus  ·  ${p}fantasmas · ${p}fantasma · ${p}muertos
${esAdmin ? `
*ADMINS*
${p}kick · ${p}expulsar · ${p}sacar · ${p}echar
${p}del · ${p}borrar · ${p}delete  ·  ${p}mute · ${p}silenciar · ${p}callar
${p}unmute · ${p}desmute  ·  ${p}tagall · ${p}todos · ${p}all · ${p}everyone
${p}close · ${p}cerrar  ·  ${p}open · ${p}abrir  ·  ${p}count · ${p}conteo
${p}inactivos · ${p}inactivo
${p}promote · ${p}ascender  ·  ${p}allow · ${p}permitir  ·  ${p}r · ${p}presentarse · ${p}presentacion
${p}scan · ${p}escanear  ·  ${p}marcarfake · ${p}fake
${p}fkban · ${p}banear · ${p}ban  ·  ${p}fkunban · ${p}desbanear · ${p}unban
${p}fklist  ·  ${p}antifake · ${p}antifk
${p}pfp · ${p}foto  ·  ${p}fk · ${p}verificar · ${p}verify · ${p}check
${p}notifadmin  ·  ${p}autoaccept · ${p}autoaceptar · ${p}autoapprove · ${p}autoaprobar
` : ''}${enPausa && !conLoSuyo ? '' : `
*ADMINS PREMIUM*
`}${enPausa ? '' : `${p}premiar · ${p}bonificar · ${p}otorgar
`}${conLoSuyo ? loDelTierTodo(p, enPausa) : ''}
${p}ping  ·  ${p}info · ${p}estado · ${p}status  ·  ${p}whoami
${p}help · ${p}ayuda · ${p}menu · ${p}commands`;
}

async function cmdHelp(sock, msg, groupMeta, args = []) {
  const jid = msg.key.remoteJid;
  const p = config.prefix;
  // "*!* o */*", sacado de la lista. Escrito a mano, el dia que se anyada o se
  // quite un prefijo la cabecera del menu se queda mintiendo, que es la unica
  // linea del bot que explica como se le habla.
  const PREFIJOS = config.prefijos.map((x) => `*${x}*`).join(' o ');

  // EL MENU SE ADAPTA A QUIEN LO PIDE. Antes era uno solo y le enseñaba a
  // cualquier miembro las cuatro lineas de ADMIN, las cinco de SISTEMA y un
  // !count marcado "(admins)": mas de veinte comandos que, si los escribe, le
  // van a rebotar. Eso no es informar, es ruido con formato — y encima empuja
  // hacia abajo lo que si puede usar, que es justo lo que se lee en un movil.
  //
  // Un admin lo sigue viendo entero. Ver de mas es su trabajo; ver de mas sin
  // poder tocarlo no le sirve a nadie.
  // isGroupAdmin ya cubre al owner, y aguanta groupMeta undefined (un DM), donde
  // solo el owner pasa el filtro. Eso hoy es cinturon de seguridad y no la
  // puerta: al privado del bot ya no llega nadie que no sea del tier owner
  // (ver ownerEnPrivado en messageHandler). Se deja porque una puerta que
  // depende de otra puerta se rompe el dia que mueven la de arriba.
  // TRES NIVELES, NO DOS. El corte anterior era admin/miembro y le enseñaba al
  // admin trece comandos que le rebotan: los interruptores del grupo, el
  // degradado, los resets y !on/!off son isOwner, no isGroupAdmin.
  //
  // El reparto esta leido de la guarda de CADA comando, uno por uno, no
  // deducido del nombre — y hace falta leerla entera, porque dos formas de
  // mirarla por encima dan respuestas falsas:
  //
  //   · !roast, !ship, !mog, !relevancia, !fantasmas y !s llaman a isOwner por
  //     dentro, pero para EXIMIR al dueño (no se le puede rostear ni sacar en
  //     el ranking de fantasmas), no para cerrar la puerta. Son de todos.
  //   · !scan, !marcarfake, !fkban, !fkunban, !fklist y !antifake se escriben
  //     "isOwner(...) || isGroupAdmin(...)": el primer simbolo es isOwner y
  //     parecen del dueño, pero son de admins.
  //
  // Lo que decide es si un admin entra, y eso solo lo dice la expresion entera.
  const quien = getSender(msg);
  const esOwner = isOwner(quien, msg.key.fromMe, groupMeta);

  // EN UN GRUPO, EL MENU DEL TIER DUEÑO ES EL DE LOS DEMAS (27 dic). Salia con
  // sus comandos debajo, delante de todos: pedirlo una vez decia quien es y que
  // puede hacer. Y a quien del tier no es admin de ese grupo le salia la lista
  // de los admins. Ahora en el grupo manda lo que se ve en el grupo —si es admin
  // ahi o no— y lo suyo le llega a el, al privado. Por privado sale entero, menos
  // desde el numero del bot en el chat de otra persona, que lo lee ella.
  const enGrupo = jid.endsWith('@g.us');
  const aLaVista = loLeeOtro(sock, msg);
  const esAdmin = aLaVista ? isAdmin(groupMeta?.participants, quien) : isGroupAdmin(quien, msg.key.fromMe, groupMeta);
  const conLoSuyo = esOwner && !aLaVista;

  // El menu se lee en un movil, de una sentada. Cada linea que sobra empuja
  // hacia abajo la que alguien necesitaba, asi que va condensado a proposito:
  //
  //  · musica, stickers y perfil se juntan en HERRAMIENTAS, que es lo que
  //    son (antes eran cuatro cabeceras para ocho comandos);
  //  · WINGMAN cae dentro de DINAMICAS: eran tres comandos con su propia
  //    cabecera y su propia nota repetida, y funcionan igual que el resto;
  //  · el precio va PEGADO al comando que cuesta. Antes habia una lista suelta
  //    al final del bloque de aura que obligaba a buscar el comando dos veces;
  //  · lo que vale para toda una seccion (lo del @) se dice una vez, no dos.
  //
  // Los precios NO se escriben a mano: salen de utils/economia.js. Escritos a
  // mano se desincronizan solos y el bot acaba cobrando una cifra y anunciando
  // otra. Hay un test que compara este menu con la tabla real.
  //
  // EN LA PAUSA DEL AURA NO SE COBRA, ASI QUE NO SE ANUNCIA NINGUN PRECIO
  // (dueño, 22 dic). Y del aura no sale NADA, ni que esta en pausa (23 dic:
  // «debería estar callada por completo, no enviar un aviso»).
  const enPausa = Boolean(pausaDeAura());
  const c = (n) => (enPausa ? '' : `\`${PRECIOS[n]}\``);

  // EL MENU CORTO ES EL MENU. La lista completa vive en *!help todo*.
  //
  // La version anterior listaba los 190 comandos con todos sus alias y salian
  // 89 lineas. Un menu de 89 lineas no se lee: se cierra. Y un menu que se
  // cierra no informa de nada, asi que "estan todos" dejaba de ser una virtud y
  // pasaba a ser el problema.
  //
  // Aqui va UNA linea por familia y el nombre canonico a secas. Los alias no
  // hacen falta para descubrir nada: el bot los acepta igual, y quien se
  // equivoque tiene el "¿querias decir...?" detras. Quien quiera la lista
  // entera la pide, y entonces si la lee porque la ha buscado.
  const completo = ['todo', 'todos', 'all', 'completo', 'full'].includes(String(args[0] || '').toLowerCase());

  const text = completo ? textoCompleto(p, c, esAdmin, conLoSuyo, enPausa) :
`*${config.botName}*
${enPausa
    ? `_Con ${PREFIJOS} delante._`
    : `_Con ${PREFIJOS} delante. El número es lo que cuesta; sin número, gratis._`}

*HERRAMIENTAS*
*${p}play* ${c('play')} <canción> — te mando el audio
*${p}tt* ${c('redes')} · *${p}ig* ${c('redes')} · *${p}x* ${c('redes')} <enlace> — el vídeo o las fotos de esa publicación, sin marca de agua
*${p}pin* ${c('redes')} <qué buscar> — fotos de Pinterest; *${p}next*, otra
*${p}s* ${c('sticker')} — foto o vídeo a sticker · *${p}s2* ${c('sticker')} — con su sonido
*${p}toimg* ${c('toimg')} — sticker a foto · *${p}tovid* ${c('tovid')} — sticker animado a vídeo
*${p}ttp* ${c('ttp')} <texto> — texto a sticker

*DINÁMICAS*
_Sin @ va sobre ti; con @, sobre esa persona._
*${p}roast* ${c('roast')} · *${p}mog* ${c('mog')} @a @b · *${p}ship* ${c('ship')} @a @b
*${p}top5* ${c('top5')} · *${p}top10* ${c('top10')} <tema> · *${p}rizz* ${c('rizz')} · *${p}piropo* ${c('piropo')} · *${p}wingman* ${c('wingman')}
_Porcentajes${enPausa ? '' : `, ${c('percent')} cada uno`}:_ *${p}puta ${p}guarra ${p}maricon ${p}incel ${p}gay ${p}femboy ${p}cerdo ${p}rata ${p}simp ${p}friki ${p}inutil ${p}perdedor*
*${p}fea ${p}gorda ${p}infiel ${p}iq ${p}feminidad ${p}masculinidad ${p}linda ${p}lindo ${p}hot ${p}sexy ${p}fiel ${p}crack ${p}ganador*
${bloqueAcciones(p, c)}
${enPausa ? ''
    : `*AURA Y ROBO*
*${p}aura* — tu tirada · *${p}saldo* · *${p}ranking* · *${p}hoy* · *${p}guia*
*${p}apostar* mitad/todo/2k · *${p}duel* @user · *${p}dar* @user <cant.>
*${p}tienda* · *${p}comprar* <objeto> · *${p}bote* · *${p}caja*
*${p}robo* @user <cant.> · *${p}contrarobo* · *${p}buscados* · *${p}quienmerobo*
*${p}asalto* · *${p}atraco* — contra la casa, no contra nadie
*${p}banco* · *${p}lock* · *${p}unlock* <cant.> — a salvo del *${p}robo*, no del *${p}robarbanco* @user

`}*ACTIVIDAD*
*${p}fantasmas* ${c('fantasmas')} · *${p}relevancia* ${c('relevancia')} · *${p}vs* ${c('vs')} @a @b
*${p}caso* ${c('caso')} @user — su expediente: mensajes${enPausa ? '' : ', aura, robos'} y cuánto lleva callado
${esAdmin ? `
*ADMINS*
*${p}kick* · *${p}del* · *${p}tagall* · *${p}allow* · *${p}close* · *${p}open* · *${p}promote*
*${p}mute* ${c('mute')} @user <tiempo> — le borro todo lo que escriba (*60s*, *60m*, *60h*, *7d*) · *${p}unmute*
*${p}count* ${c('count')} · *${p}inactivos* ${c('inactivos')} · *${p}pfp* ${c('pfp')} @user — su foto de perfil
*${p}fk* ${c('fk')} @user — ¿cuenta falsa? · *${p}fkban* · *${p}fkunban* · *${p}marcarfake* · *${p}fklist* · *${p}scan*
*${p}r* ${c('presentarse')} — pide a los nuevos que se presenten, sin un @ a la vista
*${p}antifake* · *${p}notifadmin* · *${p}autoaccept* — on/off
${enPausa ? '' : `_Por ser admin pagas un *${Math.round(ADMIN.descuento * 100)} %* menos en todo, salvo *${p}r*._
`}` : ''}
${enPausa && !conLoSuyo ? '' : `*ADMINS PREMIUM*
`}${enPausa ? '' : `*${p}premiar* @user <cant.> — regalan aura nueva, sin quitársela a nadie
`}${conLoSuyo ? loDelTier(p, enPausa) : ''}
_${p}ping · ${p}info · ${p}whoami · *${p}help todo*: la lista entera_${contactoPublico() ? `
_Contacto: wa.me/${contactoPublico()}_` : ''}`;

  // Donde iba un precio, o una seccion que en la pausa no sale, queda un hueco:
  // se cierra. Solo en el corto: la lista entera separa los comandos con dos
  // espacios a proposito.
  const final = enPausa && !completo
    ? text.replace(/ {2,}/g, ' ').replace(/ +$/gm, '').replace(/\n{3,}/g, '\n\n')
    : text;
  await sock.sendMessage(jid, { text: final }, { quoted: msg });
  if (esOwner && aLaVista) {
    await respuestaOculta(sock, msg, groupMeta, { borrar: false })(
      `*LO TUYO, QUE EN ${enGrupo ? 'EL GRUPO' : 'ESE CHAT'} NO SALE*\n${(completo ? loDelTierTodo : loDelTier)(p, enPausa)}\n`
      + `_El menú entero, con todo junto: escríbeme *${p}menu* por aquí._`);
  }
}

module.exports = { cmdOn, cmdOff, cmdPing, cmdInfo, cmdHelp, cmdCasino, cmdWhoami };

