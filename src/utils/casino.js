// Bonos de aura por actividad: premian a los miembros activos cada 200/500/1000
// mensajes del día de calendario (el contador vive en casinoStore.js y es
// independiente del de !count; se reinicia al corte de DIA, así que los hitos
// son una carrera nueva cada día). Tiene estructura de tragaperras (tramos, botes,
// premio variable) pero lo que se reparte es AURA, no fichas de casino.
// Uses variable ratio reinforcement (the most addictive slot mechanic) — the amount
// varies unpredictably within each tier so players never know what they'll get.
// Members with negative aura have an escalating jackpot chance to incentivize
// continued engagement even in the worst slumps.

const { incrementCasinoCount } = require('./casinoStore');
const { anotarMensaje } = require('./rachaStore');
const { getAura, addAura } = require('./auraStore');
const { BONOS, REDENCION, PRIMERA_DEL_DIA, HITOS, RACHA, rango } = require('./economia');
const { hitosCobrados, apuntarHito, flushCasino } = require('./casinoStore');
const { HITO: RACHA_HITO, ROTA: RACHA_ROTA } = require('../data/rachaPhrases');
const { pickFresh, fmt } = require('./helpers');
const { isBotEnabled, isAuraEnabled } = require('./state');


// ─── Phrases ──────────────────────────────────────────────────────────────────

// Los bonos premian a quien escribe, y por eso PROCLAMAN (GUIA, «A quién pega
// el bot»; lo confirmó el dueño). Antes se reían del que cobraba —«la miseria
// que corresponde a la miseria que aportas»— justo por hacer lo que el bot
// quiere que se haga.
//
// Y SIN VENENO DETRÁS (18 oct). Quedaba la versión disimulada: halagar y
// rematar en la misma frase («te pagan por no tener nada mejor que hacer», «tu
// batería no ha tenido tanta suerte», «el psiquiatra tiene hueco»). El dueño:
// que los halague por su actividad, con carisma y sin ser un lameculos. La
// capa 126 vigila que no vuelva.
const PHRASES = {
  tier1: {
    win: [
      '%M mensajes hoy. Toma, para ti y sin factura.',
      '%M mensajes y subiendo. Los que solo miran te deben una caña.',
      '%M mensajes. Los fantasmas no saben ni que esto existe, y tú ya lo estás cobrando.',
      'Bono por %M. Otros dejan en visto y tú dejas respuesta. Así se cobra.',
      '%M mensajes. Hoy este grupo baila a tu ritmo, y se te da de cojones.',
      'Cobras por %M mensajes. Escribes tú y contesta hasta quien estaba echando la siesta.',
      '%M mensajes hoy. Aquí hay gente que no llega a eso en un año.',
      '%M mensajes y acabas de entrar en calor. Toma, y no me bajes el ritmo.',
      '%M mensajes. Escribes tanto que el corrector ya te tutea.',
      '%M mensajes. Cobra tú, que los mirones ya cobran lo que valen: nada.',
    ],
    bigwin: [
      'Bono gordo por %M mensajes. Cógelo rápido, antes de que me arrepienta.',
      '%M mensajes y el bono viene con propina. Hoy te sale todo de puta madre.',
      '%M mensajes y te pago de más. No se lo digas a los mirones, que luego piden sin dar un palo al agua.',
      'Bono de más para ti. Si alguien se queja, que escriba la mitad que tú y luego hablamos.',
      '%M mensajes y un pellizco extra. En el saldo, que en el culo es otra tarifa.',
      '%M mensajes y bono del bueno. Que te besen el culo por orden de llegada.',
      'Te pago de más y me da igual quién mire. A los que miran no les pago nada.',
      '%M mensajes y bono gordo. Cómprate algo caro y entra al chat oliendo a rico.',
    ],
    jackpot: [
      'Pleno con %M mensajes. Los demás que se jodan, que para eso no escriben.',
      'Pleno a los %M mensajes. Con la suerte que llevas hoy, sal a la calle, que follas.',
      'Pleno con %M. Presume hasta que den ganas de pegarte.',
      'Pleno por %M mensajes. A los mirones les acaba de sentar como una patada en los huevos, reina.',
      'Pleno a los %M mensajes. Me has dejado la caja temblando.',
      'Premio gordo por %M mensajes. Ven a por él con una carretilla.',
    ],
  },
  tier2: {
    win: [
      '%M mensajes. Si hoy no llegas a aparecer, aquí no habla ni Dios.',
      '%M mensajes. Este grupo era un entierro y tú has puesto a bailar al muerto.',
      '%M mensajes hoy, más de lo que han escrito algunos desde que entraron.',
      '%M mensajes. Has dado más conversación hoy que otros en toda su puta vida.',
      'Bono por %M. Esto no lo cobra quien entra a mirar y se va.',
      '%M mensajes. Hay podcasts con menos contenido.',
      '%M mensajes sin despeinarte. A otros mandar un «hola» les da agujetas.',
      '%M mensajes. Tú hablas, los demás te siguen y yo pago. Me parece justo.',
    ],
    bigwin: [
      '%M mensajes y bono alto. Si escribir fuera deporte, te harían mear en un bote.',
      '%M mensajes y pago de más. A quien pregunte por qué tú sí, le mando el contador.',
      '%M mensajes y un pago de los que hacen ruido. Que se enteren los mirones.',
      'Pago generoso por %M. A este chat le has dado de comer tú, y hoy invita la casa.',
      '%M mensajes y bono gordo. Medio grupo te odia y el otro medio quiere que le invites.',
      '%M mensajes y cobras de más. Mañana te quiero aquí otra vez, y no es una pregunta.',
    ],
    jackpot: [
      'Pleno con %M mensajes. Hoy puedes mandar a la mierda a quien quieras y encima te dan las gracias.',
      'Premio máximo por %M mensajes. Que se joda el que dijo que escribir no servía para nada.',
      'Pleno con %M mensajes. Si jugaras así en un casino, te sacarían entre dos gorilas.',
      'Pleno con %M. Si alguien pregunta para qué sirve escribir tanto, que mire tu saldo.',
      'Premio gordo. %M mensajes y te lo llevas todo. A los demás les dejo el ticket, para que lloren.',
      'Pleno por %M mensajes. Gástalo en algo que te dé vergüenza contar.',
    ],
  },
  tier3: {
    win: [
      '%M mensajes en un día. Llevas el grupo entero tú, y lo llevas de puta madre.',
      '%M mensajes en un día. Hay guerras que se han ganado con menos.',
      '%M mensajes. Hoy el grupo eres tú y unos cuantos que te contestan.',
      '%M mensajes. He tenido que recontar, y no había ningún error: eres una puta bestia.',
      '%M mensajes hoy. Se me han acabado los tramos. No esperaba que llegara nadie.',
      '%M mensajes en un día. A los fantasmas de este grupo les ha dado un infarto solo de leerte.',
      '%M mensajes. Mañana vuelve a cero y vuelves a reventarlo, que te conozco.',
      '%M mensajes. Que venga ahora el listo que dice que aquí no escribe nadie, que le meto el número por el culo.',
    ],
    bigwin: [
      '%M mensajes y cobras de más. Hoy te sale bien hasta lo que haces mal.',
      '%M mensajes y bono gordo. Que te pongan una calle ya, y que esté llena de bares.',
      '%M mensajes y pago de más. Con esa labia le sacas la contraseña del móvil a un casado.',
      'Bono gordo por %M mensajes. Cuéntalo dos veces, que la primera no te lo vas a creer.',
      '%M mensajes y bono alto. Ya solo te falta llevarte los muebles.',
      '%M mensajes y cobras de más. Hoy te aplaude hasta quien te tiene manía, con los dientes apretados.',
    ],
    jackpot: [
      'Pleno por %M mensajes. Abrid el jamón bueno, que esto no pasa todos los días.',
      'Premio gordo por %M mensajes. Hoy en el chat no ha quedado nadie en pie.',
      'Pleno con %M mensajes. Aquí no hay quien te tosa.',
      'Premio máximo por %M mensajes. Hoy el puto amo tiene tu foto de perfil.',
      'Pleno con %M mensajes. Que alguien te ponga una corona y otro te lama los pies.',
      'El pleno más gordo que hay, por %M mensajes. No sabía que se pudiera cobrar tanto sin delinquir.',
    ],
  },
  redemption: [
    'Estabas en rojo y has salido a base de escribir. Así se sale de la mierda: pisándola.',
    'Debías aura hasta en el bar y has escrito hasta cobrar. Con dos cojones.',
    'Aura bajo cero y tú dale que te pego al chat. Toma, para que te vistas.',
    'Con el saldo en el subsuelo y escribiendo como si te sobrara. Toma, cabrón, que te lo has ganado.',
    'Bono para ti, que estás en la puta ruina y sigues aquí dando guerra. Eso me gusta.',
    'Estabas con el culo al aire. Toma, tápate, que has escrito para eso y para más.',
    'Te habían enterrado y sigues mandando mensajes. Ahí va un bono, por cojones.',
    'Debajo del cero también se cobra, si se escribe como escribes tú. Arriba, y sin llorar.',
    'Por fin algo de dinero en esa cuenta. Escóndelo rápido, que aquí huelen una moneda a tres calles.',
    'Sin un puto duro y sin cerrar la boca. Me recuerdas a mí de joven, pero con menos aura.',
  ],
};

// ─── Reward rolling (variable ratio — core casino mechanic) ───────────────────

// Los importes viven en utils/economia.js, que es donde esta fijada la escala
// entera. Antes estaban aqui a pelo (1.000 a 50.000 por tramo) mientras una
// tirada de !aura movia 50-500 y un robo 5-150: el bono diario por escribir
// eclipsaba por completo a las dinamicas, asi que robar o apostar no compensaba.
// Ahora un tier 3 excelente equivale a unas cinco tiradas buenas de !aura.
function rollReward(tier, currentAura) {
  // Redemption check first: negative-aura users get an escalating jackpot chance.
  if (currentAura < 0) {
    const redeemChance = tier === 3 ? 0.15 : tier === 2 ? 0.08 : 0.04;
    if (Math.random() < redeemChance) {
      return { amount: rango(REDENCION[tier]), label: 'redemption' };
    }
  }

  const t = BONOS[tier];
  const r = Math.random();

  // Reparto de etiquetas por tramo: cuanto mas alto el tramo, mas probable es
  // que ademas toque un pago por encima de lo normal.
  let corte;
  if      (tier === 1) corte = [0.60, 0.85, 0.95];
  else if (tier === 2) corte = [0.50, 0.80, 0.95];
  else                 corte = [0.40, 0.70, 0.90];

  if (r < corte[0]) return { amount: rango(t.win),     label: 'win' };
  if (r < corte[1]) return { amount: rango(t.bigwin),  label: 'bigwin' };
  if (r < corte[2]) return { amount: rango(t.jackpot), label: 'jackpot' };
  return { amount: rango(t.mega), label: 'jackpot' };
}

// ─── Next milestone display (near-miss — keeps players counting) ──────────────

// LOS HITOS SON TRES UMBRALES DEL DIA, no un resto.
//
// Estaban puestos con modulo —`count % 200 === 0`— y eso no es un hito diario,
// es un peaje cada 200 mensajes: a los 200, 400, 600, 800 y 1.200 saltaba el
// mismo aviso, siempre con la cabecera "200 MENSAJES" (que no miraba el
// contador, escribia el tamaño del tramo), y a partir del primero pagaban 8-14.
// Cinco avisos identicos al dia por calderilla: parecia un bucle porque en la
// practica lo era.
//
// El contador ya es de 24 h. Con umbrales, cada uno se cruza UNA vez por
// ventana y se acabo: 200, 500 y 1.000.
// El proximo umbral que le queda por cobrar hoy. `cobrados` es la lista que
// guarda casinoStore; sin ella se supone que no ha cobrado ninguno.
//
// Devuelve null cuando ya estan los tres: antes esto era imposible —siempre
// habia un "proximo" porque el modulo no se acaba nunca— y el mensaje prometia
// un bono mas que ya no existe.
function nextMilestone(count, cobrados = []) {
  const pend = HITOS.filter((h) => !cobrados.includes(h.n) && h.n > count);
  if (!pend.length) return null;
  const h = pend[0];
  return { tier: h.tier, hito: h.n, remaining: h.n - count };
}

// ─── La racha de dias seguidos ───────────────────────────────────────────────
//
// Paga siempre; habla casi nunca. El aviso sale como mucho una vez por hito
// (7, 15, 30, 50, 100, 200, 365 dias) y cuando alguien vuelve tras cargarse una
// racha de una semana o mas.
//
// Los gates son los mismos que los del bono: con el bot apagado o la dinamica
// de aura en pausa se sigue cobrando y no se dice nada.
async function avisarRacha(sock, jid, sender) {
  const r = await anotarMensaje(jid, sender);
  if (!r.evento) return;

  // El goteo diario, y ADEMAS el premio gordo si hoy toca hito. El premio es de
  // una sola vez: r.hito solo trae numero el dia exacto en que se alcanza.
  const premio = (r.hito && RACHA.premioHito[r.hito]) || 0;
  await addAura(jid, sender, r.pago + premio);
  if (!isBotEnabled(jid) || !isAuraEnabled(jid)) return;
  if (r.evento === 'sube' && !r.hito) return;

  const userTag = `@${sender.split('@')[0]}`;
  const texto = r.evento === 'rompe'
    ? pickFresh(RACHA_ROTA, `${jid}|racha|rota`)
        .replace(/%N/g, userTag).replace(/%P/g, fmt(r.perdidos))
    : `*RACHA DE ${r.dias} DÍAS*\n\n` +
      pickFresh(RACHA_HITO, `${jid}|racha|hito`)
        .replace(/%N/g, userTag).replace(/%D/g, fmt(r.dias)) +
      (premio ? `\n\n*+${fmt(premio)} de aura* por llegar a los ${r.dias} días.` : '') +
      `\n\n_+${fmt(r.pago)} de aura al día mientras no falles. Tope en ${RACHA.tope} días._`;

  await sock.sendMessage(jid, { text: texto, mentions: [sender] });
}

// ─── Main hook (called on every group message, non-blocking) ──────────────────

async function checkCasinoMilestone(sock, jid, sender) {
  const count = await incrementCasinoCount(jid, sender);

  // Aqui vivio un SUELDO que pagaba cada 10 mensajes en silencio. Se quito por
  // decision del owner: multiplicaba por cinco y medio el ingreso de un miembro
  // normal y volvia calderilla unos precios que se acababan de subir aposta.
  // Lo que premia escribir ahora es el bono de veterania de !aura, que sube la
  // suerte de tus tiradas con cada mil mensajes y no reparte nada de fondo.

  // La racha va aparte y no depende de los hitos: mide DIAS SEGUIDOS, no
  // volumen. Se cobra en silencio todos los dias y solo habla en dos momentos
  // (un hito redondo y volver despues de romper una racha larga), que es lo que
  // la distingue del sueldo — aquel pagaba callado y no daba nada que contar.
  await avisarRacha(sock, jid, sender).catch(() => {});

  // EL UMBRAL MAS BAJO QUE YA SE HA CRUZADO Y AUN NO SE HA COBRADO HOY.
  //
  // El mas bajo y no el mas alto a proposito: si el contador da un salto —
  // al juntar dos formas de la misma persona de golpe— pueden quedar dos
  // umbrales cruzados a la vez. Cobrando el mas bajo primero no se pierde
  // ninguno; el siguiente mensaje cobra el otro. Quedarse con el mas alto
  // regalaria el de abajo, y saltar los dos de una vez soltaria dos avisos
  // seguidos en el grupo.
  const cobrados = await hitosCobrados(jid, sender);
  const toca = HITOS.find((h) => count >= h.n && !cobrados.includes(h.n));
  if (!toca) return;

  // Y se apunta ANTES de pagar. apuntarHito devuelve false si otro mensaje se
  // adelanto: los mensajes se procesan en paralelo y dos que crucen el umbral a
  // la vez cobrarian los dos el bono. Esta es la unica linea que lo impide.
  if (!(await apuntarHito(jid, sender, toca.n))) return;

  // LA MARCA VA AL DISCO ANTES QUE EL DINERO, y esto no es un lujo.
  //
  // La marca vive en casino.json y el pago en aura.json, y cada fichero tiene su
  // propia ventana de guardado: 15 s el primero, 8 s el segundo. O sea que entre
  // los 8 y los 15 segundos el disco dice «ya cobro el bono» y a la vez «no ha
  // cobrado ningun hito». Reproducido leyendo los dos ficheros a los 4, 10 y 16
  // segundos de un hito: a los 10 el aura estaba puesta y la marca no.
  //
  // Un reinicio en esa ventana —y el guardian reinicia por tope de RAM, que es
  // justo un corte sin aviso— vuelve a pagar el hito entero al arrancar. Aura
  // creada de la nada y sin una linea en el log.
  //
  // Con el volcado aqui, el unico desenlace malo posible es el contrario: la
  // marca puesta y el pago perdido, o sea alguien que se queda SIN su bono. Eso
  // se ve y se puede arreglar; el dinero inventado no se ve.
  //
  // Cuesta una escritura de 0,44 ms y ocurre como mucho cinco veces al dia por
  // persona.
  await flushCasino().catch(() => {});

  const tier = toca.tier;
  const currentAura = await getAura(jid, sender);
  const { amount: base, label } = rollReward(tier, currentAura);

  // EL PRIMER HITO DEL DIA PAGA UN EXTRA PLANO, y solo el primero.
  //
  // Es el de 200, que ahora se cruza UNA vez al dia por persona: el que escribe
  // 200 lo cobra igual que el que escribe 1.200. Por eso no compounda con el
  // volumen, que es lo que hacia imposible subir el importe del tramo sin
  // inflar a los que mas escriben.
  const extraPrimera = toca.n === 200 ? PRIMERA_DEL_DIA : 0;
  const amount = base + extraPrimera;
  const { current } = await addAura(jid, sender, amount);

  const phrasePool = label === 'redemption'
    ? PHRASES.redemption
    : PHRASES[`tier${tier}`][label];
  // %M ES EL HITO QUE SE ACABA DE CRUZAR, y va aqui por lo mismo que la
  // cabecera: escrito a mano se separa del hito y miente.
  //
  // PASO DE VERDAD Y SALIO EN EL GRUPO. Tier 1 tiene TRES hitos —50, 100 y
  // 200— y diecisiete de sus veinticuatro frases llevaban "200 mensajes"
  // escrito dentro. Asi que al cruzar los 100 el mensaje decia a la vez
  // "TIER 1 · 100 MENSAJES" en la cabecera y "200 mensajes" en el cuerpo, y
  // debajo "faltan 100 para el siguiente". Tres cifras que no cuadraban entre
  // si en cinco lineas, y dos de cada tres bonos de tier 1 salian asi.
  //
  // La cabecera ya se habia arreglado antes por este mismo motivo. Las frases
  // se quedaron con el numero viejo dentro, que es justo el error que este
  // fichero ya habia cometido una vez.
  const phrase = pickFresh(phrasePool, `${jid}|casino|${label}|${tier}`)
    .replace(/%M/g, fmt(toca.n));

  // ─── ¿Se anuncia, o se cobra y punto? ──────────────────────────────────────
  //
  // El aura SE PAGA SIEMPRE. Lo que se puede callar es el aviso, y hay dos
  // motivos para callarlo. Los dos eran agujeros:
  //
  //  · CON EL BOT APAGADO (*!off*). Esta función se llama desde el pipeline de
  //    mensajes ANTES del gate de isBotEnabled, así que el grupo seguía
  //    recibiendo avisos de bono de un bot supuestamente apagado. Apagar el bot
  //    significa que no habla, sin excepciones.
  //  · CON LA DINÁMICA DE AURA APAGADA (*!aura off*). El interruptor se pidió
  //    porque el juego se hacía pesado, y estos avisos son de lo más ruidoso
  //    que tiene: uno por persona y por hito, en un grupo activo son decenas al
  //    día. Apagar la dinámica y seguir recibiéndolos deja el interruptor a
  //    medias, que es peor que no tenerlo.
  //
  // Cobrar sin avisar es exactamente el contrato que ya tiene el interruptor
  // ("apaga el juego, no la moneda") y el mismo que usa el sueldo, que nunca
  // dice nada. El saldo se mira en *!aura*.
  if (!isBotEnabled(jid) || !isAuraEnabled(jid)) return;

  const userTag   = `@${sender.split('@')[0]}`;
  // Cabecera de aura, no de casino: el sistema tiene estructura de tramos y
  // botes, pero lo que se reparte es aura y el título lo deja claro.
  //
  // Sin emojis, como el resto del bot. Este fichero era el ÚNICO de todo src/
  // que sacaba emojis por WhatsApp (doce líneas), y cantaba: el bot escribe en
  // texto pelado en los otros ciento y pico sitios.
  // La cabecera dice EL UMBRAL QUE SE ACABA DE CRUZAR. Estaba escrita a mano
  // por tramo, asi que a los 600 mensajes seguia diciendo "200 MENSAJES" — el
  // mismo cartel cinco veces al dia, que es lo que hacia parecer que el bono se
  // repetia. Ahora sale del hito, y no puede volver a separarse de el.
  const tierHdr   = `*BONO DE AURA · TIER ${tier} · ${fmt(toca.n)} MENSAJES*`;
  const next      = nextMilestone(count, await hitosCobrados(jid, sender));
  // La etiqueta decia el TAMAÑO del tramo, no donde esta el proximo bono. Justo
  // despues de cobrar el de 200 salia "Proximo bono: Tier 1 (200 msgs)", que se
  // lee como que el siguiente vuelve a ser a los 200 — el que se acaba de dar.
  // Ahora dice el numero al que hay que llegar.
  // Y cuando ya no queda ninguno, se dice eso y no un hito inventado.
  const lineaProx = next
    ? `_Próximo bono: Tier ${next.tier} a los ${fmt(next.hito)} — faltan ${fmt(next.remaining)} mensajes_`
    : '_Ya has cobrado los tres bonos de hoy. Vuelven al reiniciarse el contador._';

  // La cifra salia TRES veces en cinco lineas: en la cabecera, en el "lleva X
  // mensajes hoy" y otra vez dentro de la frase. Con la cabecera basta.
  const text =
    `${tierHdr}\n\n` +
    `${userTag}\n\n` +
    `${phrase}\n\n` +
    `${userTag}  +${fmt(amount)} de aura → *${fmt(current)}*\n\n` +
    lineaProx;

  // Solo se menciona a quien cobra el bono, y únicamente para que su nombre se
  // renderice en el mensaje. Antes esto hacía un tagall invisible que notificaba
  // al grupo entero en cada hito: en un grupo activo eso es un bombardeo
  // constante de notificaciones y resulta pesado. El resto no recibe nada.
  await sock.sendMessage(jid, { text, mentions: [sender] });
}

module.exports = { checkCasinoMilestone, nextMilestone, HITOS, _PHRASES: PHRASES };
