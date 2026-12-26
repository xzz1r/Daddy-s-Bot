'use strict';

// !relevancia / !relevance — mide el peso real de alguien en el grupo por la
// cantidad EXACTA de mensajes que lleva enviados (misma fuente que !count).
//
// Tramos:
//   < 300  → parásito: inactivo, mirón, gorrón. Insulto brutal.
//   300-699 → intermedio: está, pero no pesa.
//   700+   → relevante: sostiene el grupo de verdad.
//
// El owner principal es un fantasma para el bot: sus mensajes NO se cuentan
// (messageHandler lo excluye), así que su conteo real es 0. Para no delatarlo
// con un 0 absurdo, se le fuerza el tramo alto con una cifra estable y creíble.

const { getTargetOrSelf, isMainOwner } = require('../utils/wa');
const { pickFresh, fmt } = require('../utils/helpers');
const { getUserCount } = require('../utils/messageCounter');
const { SOLO_GRUPOS } = require('../data/avisos');
const { aviso } = require('../utils/helpers');
const { SIN_SERVICIO } = require('../utils/auraCobro');

const MID_MIN  = 300;
const HIGH_MIN = 700;


// ═══════════════════════════════════════════════════════════════════════════
// TRAMO BAJO — parásito / mirón / gorrón. %N = mención, %MSG = conteo exacto.
// ═══════════════════════════════════════════════════════════════════════════

let PARASITO = [
  '%MSG mensajes, %N. Hay quien escribe más en la puerta de un váter.',
  'Eso lo escribe cualquiera con dos copas en una noche. A ti te ha costado la estancia entera, %N.',
  '%N, tu historial aquí se lee mientras se calienta el café.',
  'Con %MSG mensajes, %N, no te ha insultado nadie todavía. Hasta para eso hay que aparecer.',
  'Si mañana te vas, %N, lo único que cambia es el número de miembros.',
  '%N, %MSG mensajes. Ni quien te añadió se acuerda ya de para qué lo hizo.',
  '%MSG mensajes, %N. Un eructo dura más, y encima alguien se gira.',
  '%N, %MSG mensajes. Hablas tan poco que cuando escribes algo pienso que te han robado el móvil, princesa.',
  'Ocupas el sitio de alguien que hablaría, %N. O que al menos mandaría fotos.',
  '%N, %MSG mensajes. Se leen todos en una meada, y sobra chorro.',
  '%N, si te pierdes, en el cartel van a poner «no sé, hablaba poco».',
  '%MSG mensajes, %N. Te lo lees todo y no dices nada: lo tuyo es de ventana y prismáticos.',
  'Aquí se pelea, se liga y se llora, y tú sigues con la mano en el pomo, %N.',
  '%N, %MSG mensajes. Cuando apareces nadie sabe a qué vienes, y tú tampoco.',
  '%N, te callas para hacerte de rogar y nadie te está rogando.',
  '%MSG mensajes, %N. Estás en el grupo como quien va a una fiesta a no hablar con nadie y a quedarse junto a la comida, pequeña.',
  '%N, he mirado dos veces si seguías en el grupo. Sigues. No sé para qué.',
  '%N con %MSG mensajes. No es timidez: es que no tienes nada que contar y lo sabes.',
  '%MSG mensajes, %N. Si cobrara por mirar, te tendría ya con las tripas empeñadas.',
  '%N, %MSG mensajes. Lo más largo que has escrito aquí es tu nombre de perfil.',
  '%N, ni un tema, ni una bronca, ni una foto del perro. Nada.',
  'Te ríes con lo de todos y no sueltas ni un chiste malo, %N. A eso se le llama gorronear.',
  '%N, te metieron para hacer bulto y en eso has cumplido.',
  '%N, %MSG mensajes. El día que escribas algo, te voy a pedir que te presentes.',
  'Si pagaran por callar, %N, ya tendrías piso en la playa. No pagan.',
  'Mucho mirar y poco mojarte, %N. Así acaba la gente en un coche con los cristales empañados y a solas.',
  '%N, %MSG mensajes. Si te mueres, me entero por la esquela, no porque te eche en falta.',
  '%N, escribes tan poco que el móvil te ha ofrecido desinstalar el teclado.',
  '%N, %MSG mensajes. Te tengo de adorno y ni siquiera te elegí.',
  '%N, vienes, cotilleas y te piras. Un día te vas a llevar hasta el papel del váter.',
];

// ═══════════════════════════════════════════════════════════════════════════
// TRAMO MEDIO — está, pero no pesa. Ni fantasma ni referente.
// ═══════════════════════════════════════════════════════════════════════════

let INTERMEDIO = [
  '%N, %MSG putos mensajes. Un polvo regular: pasó, y nadie se lo ha contado a nadie.',
  '%N, llevas aquí lo bastante para tener llaves y todavía llamas al timbre.',
  '%MSG mensajes, %N. Normal de cojones: nadie te señala ni para bien ni para mal, y ahí te pudres.',
  '%N, sales en la foto del grupo, pero en la segunda fila y con los ojos cerrados.',
  '%N, cumples con lo mínimo. Aquí el mínimo es respirar.',
  '%N, %MSG mensajes. Si faltas una semana, alguien lo nota el domingo y se le pasa el lunes.',
  '%N, la gente sabe que existes. Lo que no sabe es para qué.',
  '%N, ni molestas ni sumas. Eres el hilo musical de este grupo.',
  'Con %MSG mensajes, %N, entras en el tema cuando ya está masticado y opinas con la discusión fría, chiquitina.',
  '%N, %MSG mensajes. Opinas, el grupo sigue con lo suyo y tu frase se queda sin un «jaja» debajo.',
  '%MSG mensajes, %N. Apareces, dices algo correcto y te vas. Nadie se ha corrido nunca con algo correcto.',
  '%N, %MSG mensajes. Aquí dentro eres un «ah, sí, también está», y ni eso con seguridad.',
  'Das para un meme al mes, %N, y encima reenviado.',
  '%N, escribes algo y justo entonces alguien manda un gato. Gana el gato.',
  '%N, de todo lo que has escrito aquí, lo más recordado es una errata.',
  '%N, estás a medias: la puntita en el grupo y el resto fuera.',
  '%N, te leo y ni me enfado ni me río. Con lo fácil que es cabrearme.',
  '%MSG mensajes, %N. Justo los que hacen falta para que no te llame fantasma. Se te nota el cálculo.',
  '%N, cuando escribes, alguien contesta. Por educación, pero contesta.',
  '%N, donde los demás ponen una opinión, tú pones un sticker. Y el sticker es malo.',
  '%N, si te callas, te doy tres días hasta que alguien lo note. Y otros tres hasta que le importe.',
  '%MSG mensajes, %N. Del montón, y del montón de en medio.',
  '%N, %MSG mensajes. Te llega el chiste, contestas con un emoji flojo y el grupo ya está en el siguiente, pequeña.',
  '%N, tienes mensajes de sobra y anécdotas ninguna.',
  '%N, se nota que vienes cuando no te contesta nadie en los otros.',
  '%N, %MSG mensajes. Estás justo en medio, donde se queda la mierda que ni flota ni se hunde.',
  '%N con %MSG mensajes. Buen ritmo para no destacar en nada, y lo estás clavando.',
  '%MSG mensajes, %N. Empate a cero, en casa y lloviendo.',
  '%N, %MSG mensajes. Hablas cuando hay tema, pero el tema nunca eres tú.',
  '%N, %MSG mensajes. A los de arriba no les llegas ni al culo, y mira que te esfuerzas en olerlo.',
];

// ═══════════════════════════════════════════════════════════════════════════
// TRAMO ALTO — sostiene el grupo de verdad.
// ═══════════════════════════════════════════════════════════════════════════
//
// Se le halaga, y sin veneno detrás (lo pidió el dueño el 18 oct). Antes cada
// frase le daba el mérito y se lo cobraba en la misma línea: «sostienes el
// grupo con el pulgar y la vida con nada», «fuera no te espera nadie». Quien
// escribe setecientos mensajes es justo lo que el bot quiere, y se le dice con
// carisma, no de rodillas. La capa 126 vigila que no vuelva el veneno.

const RELEVANTE = [
  '%N, %MSG mensajes. Este grupo lo llevas tú y yo solo vengo a cobrar.',
  '%MSG mensajes, %N. Con eso otros escriben un libro, y peor.',
  '%N, hablas tú y acaban contestándose dos que llevaban un mes sin hablarse.',
  'Con %MSG mensajes, %N, si te quitan a ti se cae el techo.',
  '%N, no hay conversación buena en la que no aparezcas. Ni bronca en la que no tengas la culpa.',
  '%MSG mensajes, %N. Cuando hablas, el resto contesta. Cuando te callas, el resto se preocupa.',
  '%N con %MSG mensajes. Sueltas lo que otros solo se atreven a pensar, y encima te ríen la gracia, mi niña.',
  '%MSG mensajes, %N. Con esa constancia se levantan catedrales. Tú has levantado este antro, que tiene más mérito.',
  '%N, abres un tema y se apunta hasta quien no sabe de qué va.',
  '%N, te sigue el juego todo el mundo. Abusa, que para eso está.',
  '%N, el día que te calles vamos a oír la nevera.',
  '%MSG mensajes, %N. Repartidos, daban para resucitar a todos los fantasmas de aquí.',
  '%N con %MSG mensajes. Dices «hola» y se te echan todos encima, y no todos con la ropa puesta.',
  'Con %MSG mensajes, %N, la foto de este grupo tendrías que ser tú. En pelotas, a ser posible.',
  '%N, cantidad y calidad. Lo promete todo el mundo y lo das tú.',
  '%N con %MSG mensajes. Vas a un ritmo que a los demás les da flato.',
  '%N, %MSG mensajes. Sin ti, esto es un grupo de mirones mirándose entre ellos.',
  'Con %MSG mensajes, %N, sueltas una burrada y ya te están pidiendo otra, reina.',
  '%N, %MSG mensajes. Tienes prohibido irte, morirte y quedarte sin datos.',
  '%N, si un día no escribes, aquí la gente acaba hablando con su familia.',
  '%N, tienes a medio grupo contestándote y al otro medio pensando qué contestarte.',
  '%MSG mensajes, %N. Tú haces más por este grupo que la descripción, que no la ha leído nadie.',
  'Con %MSG mensajes, %N, has puesto el listón tan alto que los demás pasan por debajo y ni lo ven.',
  '%N, llegas tú y esto se pone cachondo.',
  'Con %MSG mensajes, %N, tú arrancas esto y los demás se suben en marcha, sin billete y con los pies sucios.',
  '%N, el resto deja en visto. Tú dejas a la gente contestando a las tantas.',
  '%N, %MSG mensajes. Este grupo tiene pulso porque se lo das tú con los dedos, muñeca.',
  '%MSG mensajes, %N. Reparte un poco de esa gracia y aquí folla hasta el más feo.',
  '%N, cuando aquí se lía, la has liado tú. No pares.',
  '%N, se borra a todos los demás y el chat se sigue entendiendo.',
];

// ═══════════════════════════════════════════════════════════════════════════
// COMANDO
// ═══════════════════════════════════════════════════════════════════════════

async function cmdRelevance(sock, msg, groupMeta) {
  const jid = msg.key.remoteJid;
  if (!jid.endsWith('@g.us')) {
    return sock.sendMessage(jid, { text: aviso(SOLO_GRUPOS, jid, 'grupos') }, { quoted: msg });
  }

  const target = getTargetOrSelf(msg);

  // Del owner principal NO se contesta. Ni una cifra, ni un veredicto, ni un
  // "no hay datos": silencio.
  //
  // Antes se le fabricaba un conteo verosímil (1.400-2.300 y subiendo tres al
  // día) para que no cantara que es el dueño. El problema es que ese número
  // contradecía al resto del bot: sus mensajes no se cuentan, así que no sale
  // en *!count*, no sale en los tops y no sale en *!vs* — pero *!relevancia* le
  // atribuía casi dos mil. Cualquiera que compare las dos cosas ve que ahí pasa
  // algo. Un dato inventado que choca con los demás delata más que no responder.
  if (isMainOwner(target, false, groupMeta)) return SIN_SERVICIO;

  const count = await getUserCount(jid, target);

  const pool =
    count >= HIGH_MIN ? RELEVANTE :
    count >= MID_MIN  ? INTERMEDIO :
                        PARASITO;
  const tierKey =
    pool === RELEVANTE ? 'alto' : pool === INTERMEDIO ? 'medio' : 'bajo';

  const num = target.split('@')[0].split(':')[0];
  const nm = `@${num}`;
  const label = count === 1 ? '1 mensaje' : `${fmt(count)} mensajes`;
  // "%MSG mensajes" se sustituye entero por la etiqueta ya concordada: si no, con
  // exactamente 1 mensaje la cabecera decia "1 mensaje" y la frase, dos lineas
  // mas abajo, "1 mensajes".
  const phrase = pickFresh(pool, `${jid}|relevancia|${tierKey}`)
    .replace(/%N/g, nm)
    .replace(/%MSG mensajes/g, label)
    // %MSG Y NO %C, Y EL CAMBIO TIENE MOTIVO.
    // 
    // %C significaba DOS COSAS distintas en el bot: aqui, el numero de mensajes; y
    // en robo.js, aura.js y sus pools, una cantidad de aura. Las dos se pintan con
    // fmt(), asi que una frase movida de una familia a la otra imprimia un numero
    // perfectamente creible y completamente equivocado — una apuesta donde tocaba
    // un conteo— sin fallar ni avisar. `npm run placeholders` no lo podia cazar
    // porque las dos familias declaraban %C como valido.
    // 
    // Con un nombre propio, ese error deja de ser silencioso: una frase en el sitio
    // equivocado saca un %MSG o un %C literal y el validador lo caza al instante.
    .replace(/%MSG/g, fmt(count));

  const text =
    `*RELEVANCIA EN EL GRUPO*\n` +
    `\n` +
    `${nm} — *${label}*\n\n` +
    `${phrase}`;

  await sock.sendMessage(jid, { text, mentions: [target] }, { quoted: msg });
}

module.exports = { cmdRelevance, _RELEVANTE: RELEVANTE };
