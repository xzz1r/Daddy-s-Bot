const { isOwner, isMainOwner, isAdmin, getSender, getTarget, bareJid, sameUser, canonicalJid } = require('../utils/wa');
const { apel } = require('../utils/vocativo');
const { pickFresh, fmt, parseCantidad, resolverCantidad } = require('../utils/helpers');
const { getAura, transferAura } = require('../utils/auraStore');
const { ownerGana } = require('../utils/rigOwner');
const { lineaAura, nombresCortos } = require('../utils/formatoJuego');
const rencor = require('../utils/rencor');

// Resolve a JID to its canonical form (preferring phone-JID) using the group
// participant list. Fixes LID vs phone-JID mismatches in accept/reject checks:
// getTarget() may return a LID while getSender() returns a phone-JID for the
// same person, making bareJid comparisons always fail.
function resolveJid(rawJid, participants) {
  const bare = bareJid(rawJid);
  const canon = canonicalJid(rawJid);
  if (!participants?.length) return canon || bare;
  const p = participants.find(q =>
    [q.id, q.lid, q.phoneNumber].some(f => f && (
      bareJid(f) === bare || canonicalJid(f) === canon
    ))
  );
  if (!p) return bare;
  if (p.phoneNumber) {
    const ph = bareJid(p.phoneNumber);
    if (ph.endsWith('@s.whatsapp.net')) return ph;
  }
  return bareJid(p.id);
}

// A duel is a consented aura bet: challenger stakes an amount, target must
// accept, winner takes the stake from the loser. The accept step is what makes
// it social — it forces a public yes/no instead of a silent dice roll.
//
// La escala vive en utils/economia.js, igual que el robo y los bonos. Antes
// estaba aqui a pelo y se quedo en la escala vieja cuando todo lo demas bajo.
const { DUELO } = require('../utils/economia');
const { A_TI_MISMO, DUELO_AJENO, SOLO_GRUPOS } = require('../data/avisos');
const { aviso } = require('../utils/helpers');
const STAKE_MIN = DUELO.suelo;
const STAKE_DEFAULT = DUELO.porDefecto;
const EXPIRY_MS = 90 * 1000;       // pending challenge dies after 90 s

const pending = new Map();      // groupJid -> { challenger, target, stake, ts }

// Mild rig: the owner has an edge but loses often enough that it's a real
// fight; admins a slighter edge; members 50/50. Returns 'c' or 't'.
function rollWinner(cO, cA, tO, tA) {
  const r = Math.random();
  if (cO && !tO) return r < 0.65 ? 'c' : 't';
  if (tO && !cO) return r < 0.65 ? 't' : 'c';
  if (cA && !tA) return r < 0.58 ? 'c' : 't';
  if (tA && !cA) return r < 0.58 ? 't' : 'c';
  return r < 0.5 ? 'c' : 't';
}

// %W winner, %L loser
let DUEL_WIN = [
  '%L tiró los dados como quien compra un rasca esperando jubilarse. %W le explicó la estadística a hostia limpia y gratis.',
  'Nadie obligó a %L a jugarse el aura contra %W. Ha venido a que le den por culo, y encima paga.',
  '%L entró al duelo sacando pecho y sale arrastrando el culo. %W ni ha tenido que sudar.',
  'Duelo cerrado. %W cobra, %L paga y yo hago captura de la cara que se le ha quedado.',
  'Hay que ser gilipoyas para jugarse el aura contra %W. %L lo ha sido y ahora pone cara de robo.',
  '%W ha ganado con una mano. %L ha perdido con las dos y todavía no entiende cómo.',
  'La próxima vez que %L quiera tirar aura, que la tire por el váter: va más rápido y no la ve nadie.',
  '%L ha puesto el aura en la mesa y %W se la ha llevado sin dar las gracias. A %L le han dado por culo con su propia aura.',
  'Duelo para %W. %L, la excusa de los dados ya está muy usada. Trae otra.',
  '%L se ha jugado el aura y la ha perdido. Hay que ser imbécil para pagar por que te humillen en público.',
  '%W suma y %L resta. Le das un dado a %L y te lo devuelve roto.',
  '%L se ha estrellado contra %W y ha pagado en aura por enterarse de lo que yo ya sabía.',
  'El dado ha hablado y ha dicho %W. A %L le ha dicho que pague, que se calle y que se meta la revancha por el culo.',
  '%W cobra y se va a dormir. %L paga y se queda mirando el techo.',
  '%L ha perdido y ahora tiene dos opciones: pedir la revancha o callarse. Las dos le van a salir mal.',
  '%W gana sin mirar. %L lleva un rato buscando el botón de reclamaciones.',
  '%L vino a por aura y se va sin la suya. Gran negocio de gilipoyas.',
  '%W se ha llevado el aura de %L y encima le ha dicho «bien jugado».',
  '%L dirá que ha sido mala suerte. %W también ha tirado el dado, y mira.',
  '%W gana. %L se ha quedado con la boca abierta, y con lo que ha perdido más le vale usarla.',
  '%L firmó el duelo sin leer. En la letra pequeña ponía que ganaba %W.',
  'Aura de %L al bolsillo de %W. Un comando, una tirada, y %L con el culo al aire. Así da gusto.',
  '%W, con el premio. %L, con la factura y una cara de imbécil que no se le quita en una semana.',
  '%L sale del duelo más pobre y con menos ganas de hablar. Lo segundo es lo único bueno.',
  '%L pidió suerte y le mandaron a %W.',
  '%L quería que se hablara de su duelo. Pues ya está: ha perdido.',
  '%W se lleva lo que %L ha puesto en la mesa. %L mira el saldo con los ojos llorosos y el culo apretado.',
  '%W se va con el premio. %L se va con el saldo más corto y yo descojonándome a su costa.',
  '%L ha perdido tan rápido que el duelo ha durado menos que el reto.',
  '%W gana. %L está escribiendo «revancha», borrándolo y volviéndolo a escribir.',
];


function getPending(jid) {
  const d = pending.get(jid);
  if (!d) return null;
  if (Date.now() - d.ts > EXPIRY_MS) { pending.delete(jid); return null; }
  return d;
}

async function resolveDuel(sock, jid, d, groupMeta) {
  pending.delete(jid);
  const participants = groupMeta?.participants || [];
  const cO = isOwner(d.challenger, false, groupMeta);
  const tO = isOwner(d.target, false, groupMeta);
  const cA = isAdmin(participants, d.challenger);
  const tA = isAdmin(participants, d.target);

  // El owner principal usa ownerGana (DUELO.owner + racha). rollWinner de
  // 0.65 se aplicaba ANTES y se tiraba: un dado muerto. Co-owners/admins
  // siguen por rollWinner.
  let side;
  if (isMainOwner(d.challenger, false, groupMeta)) side = ownerGana(jid, DUELO.owner) ? 'c' : 't';
  else if (isMainOwner(d.target, false, groupMeta)) side = ownerGana(jid, DUELO.owner) ? 't' : 'c';
  else side = rollWinner(cO, cA, tO, tA);
  const winner = side === 'c' ? d.challenger : d.target;
  const loser  = side === 'c' ? d.target : d.challenger;

  // TRANSFERAURA, NO DOS addAura. Un duelo mueve aura de una persona a otra y
  // eso solo tiene una forma correcta de escribirse.
  //
  // Con dos addAura sueltos habia dos problemas de verdad:
  //
  //  · CADA UNO VA POR SU COLA. auraStore serializa por (grupo, persona), asi
  //    que entre comprobar el saldo del perdedor arriba y descontarselo aqui
  //    cabe un !robo, un !dar o una apuesta suya. El duelo cobraba igual y lo
  //    dejaba en NEGATIVO, que es justo lo que SALDO_MINIMO existe para impedir.
  //  · Y si el proceso se cae entre las dos lineas, se ha creado o destruido
  //    aura: uno cobro y el otro no pago. transferAura hace las dos escrituras
  //    dentro del mismo bloque serializado, asi que o pasan las dos o ninguna.
  //
  // Si el perdedor ya no puede cubrirlo, la transferencia no se hace y se dice.
  const mov = await transferAura(jid, loser, winner, d.stake);
  if (!mov.ok) {
    // `pending` ya se limpio al entrar en resolveDuel, asi que aqui no hay nada
    // que borrar: solo avisar y salir sin mover un aura.
    // SIN `quoted`: resolveDuel no recibe msg. Se llama desde el temporizador
    // del duelo, donde no hay ningun mensaje que citar — y el aviso de exito de
    // aqui abajo tampoco cita. Poner `{ quoted: msg }` era un ReferenceError:
    // en vez de "duelo anulado" el grupo veia "Error inesperado: msg is not
    // defined", y justo en el camino de fallo, que es el que menos se prueba.
    return sock.sendMessage(jid, {
      text: `@${loser.split('@')[0]} apostó *${fmt(d.stake)}* y ya no los tiene. Duelo anulado por muerto de hambre.`,
      mentions: [loser],
    });
  }
  const w = { current: mov.toNew };
  const l = { current: mov.fromNew };

  const phrase = pickFresh(DUEL_WIN, `${jid}|duel`)
    .replace(/%W/g, `@${winner.split('@')[0]}`)
    .replace(/%L/g, `@${loser.split('@')[0]}`);

  // Si ya se batieron otro dia, el bot se acuerda (utils/rencor.js).
  const memoria = await rencor.duelo({ grupo: jid, gana: winner, pierde: loser, cifra: d.stake, groupMeta });

  // La frase, intacta y con sus menciones. Los saldos, en una linea y con el
  // nombre corto: eran los que repetian el nombre entero. Ver nombresCortos
  // en utils/formatoJuego.js.
  const [wNom, lNom] = await nombresCortos(winner, loser);
  const text =
    `*DUELO · ${fmt(d.stake)} de aura*\n` +
    `${phrase}` +
    (memoria ? `\n_${memoria}_` : '') +
    `\n${lineaAura(wNom, d.stake, w.current)} · ${lineaAura(lNom, -d.stake, l.current)}`;

  await sock.sendMessage(jid, { text, mentions: [winner, loser] });
}

// !duel @user [cantidad]      -> challenge
// !duel aceptar | ato        -> target accepts, fight resolves
// !duel rechazar | cancelar   -> target declines / challenger cancels
async function cmdDuel(sock, msg, args, groupMeta) {
  const jid = msg.key.remoteJid;
  if (!jid.endsWith('@g.us')) {
    return sock.sendMessage(jid, { text: aviso(SOLO_GRUPOS, jid, 'grupos') }, { quoted: msg });
  }

  const sender = getSender(msg);
  const sub = (args && args[0] ? args[0] : '').toLowerCase();

  // --- accept ---
  if (['aceptar', 'acepto', 'accept', 'ok', 'si', 'sí', 'vamos', 'dale'].includes(sub)) {
    const d = getPending(jid);
    if (!d) return sock.sendMessage(jid, { text: 'No hay ningún duelo que aceptar. A ti no te ha retado nadie.' }, { quoted: msg });
    const resolvedSender = resolveJid(sender, groupMeta?.participants);
    // El que retó no es un intruso: DUELO_AJENO le diría «a ti no te han
    // llamado» a quien abrió el duelo.
    if (sameUser(resolvedSender, d.challenger)) {
      return sock.sendMessage(jid, {
        text: `El reto es tuyo. Aceptar le toca a @${d.target.split('@')[0]}, y si le da miedo, que lo diga.`,
        mentions: [d.target],
      }, { quoted: msg });
    }
    if (!sameUser(resolvedSender, d.target)) {
      return sock.sendMessage(jid, { text: aviso(DUELO_AJENO, jid, 'duelo') }, { quoted: msg });
    }
    // Claim the duel atomically BEFORE any await. Two concurrent "aceptar"
    // messages (or a WhatsApp redelivery — the handler has no msg-id dedup)
    // would otherwise both pass the checks below and pay out twice. Deleting the
    // pending slot synchronously here means the second one sees no pending duel.
    pending.delete(jid);
    const [auraT, auraC] = await Promise.all([
      getAura(jid, d.target),
      getAura(jid, d.challenger),
    ]);
    if (auraT < d.stake) {
      pending.delete(jid);
      return sock.sendMessage(jid, {
        text: `@${d.target.split('@')[0]} no tiene *${fmt(d.stake)}* de aura (tiene *${fmt(auraT)}*). Duelo cancelado por insolvente.`,
        mentions: [d.target],
      }, { quoted: msg });
    }
    // The challenger may have lost aura elsewhere (another duel/robo/!aura) since
    // issuing the challenge — re-verify so the bet can't drive them arbitrarily
    // negative on a loss.
    if (auraC < d.stake) {
      pending.delete(jid);
      return sock.sendMessage(jid, {
        text: `@${d.challenger.split('@')[0]} retó por *${fmt(d.stake)}* y ahora tiene *${fmt(auraC)}*. Duelo cancelado por insolvente.`,
        mentions: [d.challenger],
      }, { quoted: msg });
    }
    return resolveDuel(sock, jid, d, groupMeta);
  }

  // --- decline / cancel ---
  if (['rechazar', 'rechazo', 'no', 'cancelar', 'cancel', 'decline', 'paso'].includes(sub)) {
    const d = getPending(jid);
    if (!d) return sock.sendMessage(jid, { text: 'No hay ningún duelo que rechazar. A ti no te ha retado nadie.' }, { quoted: msg });
    const resolvedSender2 = resolveJid(sender, groupMeta?.participants);
    const isTarget = sameUser(resolvedSender2, d.target);
    const isChallenger = sameUser(resolvedSender2, d.challenger);
    if (!isTarget && !isChallenger) {
      return sock.sendMessage(jid, { text: aviso(DUELO_AJENO, jid, 'duelo') }, { quoted: msg });
    }
    pending.delete(jid);
    if (isTarget) {
      // Al tier dueño no se le dice que se caga encima, y sin que se note: las
      // otras dos le salen a cualquiera (27 dic). Una frase que solo le tocaba a
      // él decía quién era.
      const quien = `@${d.target.split('@')[0]}`;
      const reto = `@${d.challenger.split('@')[0]}`;
      const salidas = [
        `${quien} pasa del duelo de ${reto}. Ni para eso le vale.`,
        `${quien} lee el reto de ${reto}, bosteza y lo rechaza.`,
        ...(isOwner(d.target, false, groupMeta) ? [] : [`${quien} se caga encima y rechaza el duelo de ${reto}.`]),
      ];
      return sock.sendMessage(jid, {
        text: salidas[Math.floor(Math.random() * salidas.length)],
        mentions: [d.target, d.challenger],
      }, { quoted: msg });
    }
    return sock.sendMessage(jid, {
      text: `@${d.challenger.split('@')[0]} se raja de su propio reto. No ha hecho falta ni pegarle.`,
      mentions: [d.challenger],
    }, { quoted: msg });
  }

  // --- new challenge ---
  const target = getTarget(msg);
  if (!target) return sock.sendMessage(jid, {
    text: 'Reta a alguien: *!duel @alguien 100*',
  }, { quoted: msg });
  if (sameUser(target, sender)) {
    return sock.sendMessage(jid, { text: aviso(A_TI_MISMO, jid, 'yo') }, { quoted: msg });
  }

  const yaPendiente = (d) => sock.sendMessage(jid, {
    text: `Ya hay un duelo pendiente: @${d.challenger.split('@')[0]} vs @${d.target.split('@')[0]}. Espera a que se resuelva${apel('muñeca')}.`,
    mentions: [d.challenger, d.target],
  }, { quoted: msg });
  const existing = getPending(jid);
  if (existing) return yaPendiente(existing);

  // Apuesta: primer argumento numerico despues de la mencion. Mismo parser
  // que el robo: si no, un telefono sin @ o una marca bidi se comen la cifra.
  const parsed = parseCantidad(args);

  // El tope se calcula con el saldo de LOS DOS, no solo con el del retador.
  // Antes solo se miraba al que lanzaba, asi que se podia retar por 500 a
  // alguien con 60: el duelo moria al aceptar, con un mensaje publico
  // llamandole insolvente. Ahora la cifra se ajusta sola y nadie queda expuesto.
  const [auraC, auraT] = await Promise.all([
    getAura(jid, sender),
    getAura(jid, target),
  ]);
  const pobre = Math.min(auraC, auraT);
  const maxStake = Math.max(
    STAKE_MIN,
    Math.min(DUELO.techo, Math.floor(pobre * DUELO.fraccionRival)),
  );
  const { stake, pedido, recortado } = resolverCantidad(parsed, {
    max: maxStake,
    suelo: STAKE_MIN,
    porDefecto: Math.min(STAKE_DEFAULT, maxStake),
  });

  if (auraC < stake || auraT < stake) {
    return sock.sendMessage(jid, {
      text: `Con ese saldo no te da para un duelo${apel('pequeña')}.`,
    }, { quoted: msg });
  }

  // Y OTRA VEZ, JUSTO ANTES DE APUNTARLO (20 oct). Entre la mirada de arriba y
  // esta línea se leen dos saldos, y en esa espera se colaba otro reto del
  // mismo grupo: cinco *!duel* a la vez lanzaban cuatro duelos, y el último
  // pisaba a los demás. Sin un await por medio, ya no se puede pisar.
  const seColo = getPending(jid);
  if (seColo) return yaPendiente(seColo);

  // Store canonical (phone-JID) forms so accept/reject comparisons work in
  // LID groups where getTarget() and getSender() may return different JID formats.
  const participants = groupMeta?.participants;
  pending.set(jid, {
    challenger: resolveJid(sender, participants),
    target:     resolveJid(target, participants),
    stake,
    ts: Date.now(),
  });

  // EL PRECEDENTE, si ya se batieron otro dia. Va al lanzarlo, que es cuando
  // el retado decide: saber que la ultima vez perdio 200 es parte de decidir.
  const precedente = await rencor.precedenteDuelo({
    grupo: jid, retador: pending.get(jid).challenger, retado: pending.get(jid).target, groupMeta,
  });

  await sock.sendMessage(jid, {
    text:
      `*DUELO LANZADO*\n\n` +
      `@${sender.split('@')[0]} reta a @${target.split('@')[0]} por *${fmt(stake)}* de aura.\n` +
      (recortado ? `_Tope entre los dos: ${fmt(maxStake)}_\n` : '') +
      (precedente ? `_${precedente}_\n` : '') +
      `\n@${target.split('@')[0]} · *!duel aceptar* o *!duel rechazar*\n` +
      `_(expira en 90s)_`,
    mentions: [sender, target],
  }, { quoted: msg });
}


// El reset del aura (utils/reinicioEconomia.js): un duelo lanzado antes se
// jugaba con saldos que ya no existen.
function olvidarDuelos() { pending.clear(); }

module.exports = { cmdDuel, olvidarDuelos };
