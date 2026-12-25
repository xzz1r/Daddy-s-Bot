'use strict';

const { isOwner, isMainOwner, isAdmin, getSender, sameUser } = require('../utils/wa');
const { pickFresh } = require('../utils/helpers');
const { ownerGana } = require('../utils/rigOwner');
const { A_TI_MISMO, SOLO_GRUPOS } = require('../data/avisos');
const { aviso } = require('../utils/helpers');
const { SIN_SERVICIO } = require('../utils/auraCobro');
const rencor = require('../utils/rencor');

// Rigged by role, but not blatantly: the owner has a real edge yet can still
// lose, admins have a slighter edge, members fight on equal ground.
function rollMog(aIsOwner, aIsAdmin, bIsOwner, bIsAdmin) {
  const r = Math.random();
  if (aIsOwner && !bIsOwner) return r < 0.70 ? 'a' : 'b';
  if (bIsOwner && !aIsOwner) return r < 0.70 ? 'b' : 'a';
  if (aIsAdmin && !bIsAdmin) return r < 0.60 ? 'a' : 'b';
  if (bIsAdmin && !aIsAdmin) return r < 0.60 ? 'b' : 'a';
  return r < 0.5 ? 'a' : 'b';
}

// %M = mogger (winner), %L = mogged (loser)
let MOG_PHRASES = [
  '%M sale en la foto. %L sale en el «bórrala, por favor».',
  '%M enseña el perfil y la nariz baja recta. %L se gira y el tabique torcido le jode hasta el DNI.',
  '%L creyó que tenía alguna oportunidad, y ese fue su primer error. El segundo, nacer con esa cara. %M ni sudó.',
  '%M aprieta la mandíbula y se le marca. %L aprieta y le tiembla la papada, que es lo único que %L tiene marcado.',
  'A %M le perdonan todo por la cara. A %L le cobran hasta lo que no ha hecho, por la misma razón.',
  'La cara de %M es simétrica. La de %L parece montada con piezas de dos personas, y las dos feas.',
  'A %M le piden el número. A %L le piden que se aparte un poco.',
  'En la lotería genética %M se llevó el bote. A %L le tocó la deformidad de consolación.',
  'Canthal tilt negativo, mandíbula en paradero desconocido y una frente de dos carriles. Todo eso es %L. %M solo ha venido a mirar.',
  '%M abre un botellín con la mandíbula. %L la tiene de adorno, y ni adorna.',
  '%M tiene pómulos. %L tiene mofletes con problemas.',
  'De perfil, %M parece una moneda. De perfil, %L parece que está pidiendo perdón.',
  '%M se afeita y se le marca todo. %L se afeita y hay que volver a presentarse.',
  '%M se hace la foto desde abajo y sale bien igual. %L lo intenta y la cámara le hace un TAC de las fosas nasales.',
  'A %M le invita la camarera. A %L, la misma camarera le trae la cuenta y el datáfono.',
  '%M tiene mirada de follar. %L tiene mirada de pedir la vez en la carnicería.',
  '%L tiene los ojos tan caídos que parece que siempre le acaban de dar una mala noticia. La mala noticia es %M.',
  'La cara de %M la pondrían en un billete. La de %L, en el cajero, para que nadie se quede mucho rato.',
  'Altura y espalda se las llevó %M. A %L le queda decir que tiene buena personalidad.',
  'A %M le queda bien hasta un saco. A %L también, si se lo pone en la cabeza.',
  '%L necesita rinoplastia, genioplastia, lefort III y un milagro para llegar a donde %M empieza recién levantado.',
  'A %M le aguantan la mirada por gusto. A %L se la apartan a la primera, por higiene.',
  '%L probó seis filtros y acabó poniendo una foto de su perro. %M subió la primera que salió.',
  '%L es la razón por la que existe la palabra subhuman, y %M, la de Chad.',
  '%M ni ha mirado. %L ya se está buscando la cara buena en el móvil apagado.',
  'Si %M y %L tuvieran un crío, el hospital entero rezaría para que saliera a %M.',
  '%L puede ir al gym, leer libros y trabajar la actitud. Seguiría siendo %L. El óseo no se levanta a press.',
  '%L cree que juega en otra liga. %L ni juega: le dejan pintar las rayas del campo.',
  '%M entra en un bar y se callan. %L entra en un bar y le dicen que el baño es solo para clientes.',
  'A %M le dicen «¿nos conocemos?». A %L le dicen «no llevo suelto».',
];

async function cmdMog(sock, msg, groupMeta) {
  const jid = msg.key.remoteJid;
  if (!jid.endsWith('@g.us')) {
    return sock.sendMessage(jid, { text: aviso(SOLO_GRUPOS, jid, 'grupos') }, { quoted: msg });
  }

  const sender = getSender(msg);

  const mentioned = msg.message?.extendedTextMessage?.contextInfo?.mentionedJid || [];

  let a, b;
  if (mentioned.length >= 2) [a, b] = mentioned.slice(0, 2);
  else if (mentioned.length === 1) { a = sender; b = mentioned[0]; }
  else {
    await sock.sendMessage(jid, {
      text: 'Menciona a dos: *!mog @uno @otro*',
    }, { quoted: msg });
    return SIN_SERVICIO;
  }

  if (sameUser(a, b)) {
    await sock.sendMessage(jid, { text: aviso(A_TI_MISMO, jid, 'yo') }, { quoted: msg });
    return SIN_SERVICIO;
  }

  const participants = groupMeta?.participants || [];
  const aIsOwner = isOwner(a, false, groupMeta);
  const bIsOwner = isOwner(b, false, groupMeta);
  const aIsAdmin = isAdmin(participants, a);
  const bIsAdmin = isAdmin(participants, b);

  let side = rollMog(aIsOwner, aIsAdmin, bIsOwner, bIsAdmin);
  // El owner principal ya no moggea SIEMPRE.
  //
  // Estaba en 100 % literal y es de los sitios que mas cantan: el mog va cara a
  // cara y con nombre, asi que ganar todas contra todo el mundo se nota sin que
  // nadie lleve la cuenta. Ahora es 0,72 y cuenta para la MISMA racha que el
  // robo, el contraataque, el atraco y el duelo, porque el grupo ve todo eso en
  // el mismo chat y no distingue de que comando venia cada victoria.
  if (isMainOwner(a, false, groupMeta)) side = ownerGana(msg.key.remoteJid, 0.72) ? 'a' : 'b';
  else if (isMainOwner(b, false, groupMeta)) side = ownerGana(msg.key.remoteJid, 0.72) ? 'b' : 'a';
  const mogger = side === 'a' ? a : b;
  const mogged  = side === 'a' ? b : a;
  const numM = mogger.split('@')[0];
  const numL = mogged.split('@')[0];
  const numA = a.split('@')[0];
  const numB = b.split('@')[0];

  const phrase = pickFresh(MOG_PHRASES, `${jid}|mog`)
    .replace(/%M/g, `@${numM}`)
    .replace(/%L/g, `@${numL}`);

  // Si estos dos ya se midieron otro dia, el bot se acuerda (utils/rencor.js).
  const memoria = await rencor.mog({ grupo: jid, gana: mogger, pierde: mogged, groupMeta });

  const text =
    `*MOG CHECK*\n\n` +
    `@${numA} *vs* @${numB}\n\n` +
    `@${numM} *moggea* a @${numL}\n` +
    `${phrase}` +
    (memoria ? `\n\n_${memoria}_` : '');

  await sock.sendMessage(jid, { text, mentions: [a, b] }, { quoted: msg });
}

module.exports = { cmdMog };
