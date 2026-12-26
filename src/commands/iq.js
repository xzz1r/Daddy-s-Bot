// !iq — mide el coeficiente intelectual.
//
// No es un comando de porcentaje. Los de percent.js sacan un 0-100 y lo cuentan
// como "eres un X% de algo"; aquí la gracia está en la CIFRA de IQ, que tiene
// una escala reconocible (100 es la media, 130 es superdotación) y la frase
// puede jugar con la cifra. Lo que ya NO hace es comparar al que la saca con un
// animal o un objeto: el chiste era el objeto y valía para cualquiera. Lo pidió
// el dueño: insulto directo y vulgar, sobre lo que esa persona hace.
//
// TOTALMENTE ALEATORIO: no hay sesgo por rol ni amaño del owner. Aquí a todo el
// mundo le puede caer un 62 o un 141.
//
// Es el unico que queda asi. !linda y !fea lo eran y pasaron a la curva —
// repartian un piropo el 31 % de las veces siendo de los mas usados—, y !fiel e
// !infiel tiran uniforme pero SI llevan el amaño del dueño.

const { getTargetOrSelf } = require('../utils/wa');
const { pickFresh } = require('../utils/helpers');

// Tramos. El reparto está pensado para que lo divertido salga a menudo: casi la
// mitad de las tiradas caen en los dos tramos bajos, que son los que tienen las
// comparaciones. El de genio es raro a propósito — si saliera cada dos por tres
// dejaría de tener gracia que salga.
//
//   abismo   55-74   el hundimiento, a pelo
//   bajo     75-89   por debajo de la media, y se nota en lo que hace
//   medio    90-109  la media: ni frío ni caliente
//   alto    110-129  listo de verdad
//   genio   130-145  otra liga
const TRAMOS = [
  { clave: 'abismo', min: 55,  max: 74,  peso: 0.28 },
  { clave: 'bajo',   min: 75,  max: 89,  peso: 0.24 },
  { clave: 'medio',  min: 90,  max: 109, peso: 0.26 },
  { clave: 'alto',   min: 110, max: 129, peso: 0.16 },
  { clave: 'genio',  min: 130, max: 145, peso: 0.06 },
];

function tirarIQ() {
  let r = Math.random();
  for (const t of TRAMOS) {
    r -= t.peso;
    if (r <= 0) {
      return { clave: t.clave, iq: t.min + Math.floor(Math.random() * (t.max - t.min + 1)) };
    }
  }
  const t = TRAMOS[TRAMOS.length - 1];
  return { clave: t.clave, iq: t.min + Math.floor(Math.random() * (t.max - t.min + 1)) };
}

// %IQ se sustituye por la cifra que salió, para que la frase pueda jugar con
// ella ("tienes 62 y el termostato de tu casa tiene 68").
const ABISMO = [
  'Te preguntan qué día es y miras por la ventana.',
  'Te has alegrado al ver la cifra porque pensabas que era alta.',
  'Tú suspendes hasta un análisis de orina.',
  'Te quedas mirando el microondas hasta que pita, y cada vez te asustas.',
  '%IQ, y tu voto vale lo mismo que el de los demás. Así va el país.',
  'Te dicen que leas entre líneas y acercas la cara al papel.',
  'Tienes la cabeza para llevar el pelo, y algún día ni eso.',
  'Repetiste hasta el recreo.',
  'Te cuesta seguir una conversación de tres personas. Por eso te ríes cuando se ríen los demás, pequeña.',
  'Lo normal es pensar antes de hablar, y tú no haces bien ninguna de las dos cosas.',
  'Si pensar doliera, irías por la vida sin un rasguño.',
  'Necesitas un tutorial para abrir un tutorial.',
  'Eres la razón por la que los productos traen las instrucciones en dibujos.',
  'La frase más compleja que entiendes es «hay comida».',
  'No te estás haciendo gilipoyas. Te hicieron.',
  'Te metes en un pasillo recto y sales por donde has entrado.',
  'Haces las cuentas con los dedos. Te sobran dedos y te falla la cuenta.',
  'Te cuentan un chiste el lunes y te ríes el jueves.',
  'Te pierdes en la conversación en cuanto alguien usa una palabra de tres sílabas.',
  'Pones el GPS para volver a casa y acabas en otra provincia.',
  'Te dieron un test de inteligencia y lo entregaste coloreado.',
  'Confundes tener razón con gritar más. Y ni gritas bien.',
  'Lees un mensaje largo y te quedas en la primera línea con la boca abierta, chiquitina.',
  'Si te pagaran cada vez que no te enteras de algo, tampoco te enterarías.',
  'Cualquier discusión contigo se gana en dos mensajes. El segundo es para que lo entiendas.',
  'Eres de la gente que aplaude cuando aterriza el avión y cree que ha ayudado.',
  'Te hacen una resonancia de la cabeza y solo sale el nombre del hospital.',
  'Opinas de todo con la seguridad que solo da no entender nada.',
  'Tu mejor idea del año la tuvo otra persona y tú la repetiste mal.',
  'En la cama te dijeron «ponte encima» y te subiste al armario.',
];

const BAJO = [
  'Opinas y te contestan «¿qué cojones dices?». Y es una pregunta de verdad.',
  'Entiendes los chistes tres segundos después que el resto y aun así te ríes por si acaso.',
  'Te da para una idea. Para dos seguidas hay que sentarte.',
  'Te pasas de parada porque estabas contando las paradas.',
  'Decides rápido, decides mal y lo llamas instinto.',
  'Te cambiaron el icono de una app y estuviste una semana sin entrar.',
  'Juegas al ajedrez y te comes las tuyas.',
  'Entiendes la mitad de las cosas y actúas como si hubieras entendido el doble, princesa.',
  'Contestas «jaja» a una esquela y nadie te corrige, por pena.',
  'Sabes lo justo para meterte en discusiones que no puedes ganar. Y te metes en todas.',
  'No sabes de nada, pero lo explicas muy despacio.',
  'Entiendes las cosas cuando te las dicen dos veces. El problema es que solo se dicen una.',
  'Firmas sin leer y luego preguntas qué has comprado.',
  'Montas un mueble, te sobran nueve tornillos y dices que venían de más.',
  'Llegas a la discusión cuando ya se han dado la mano, y traes un argumento.',
  'Te pasan un audio, lo oyes dos veces y contestas una cosa que en el audio no salía.',
  'Eliges el vino por el dibujo de la etiqueta. Y el voto, igual.',
  'Escribes, borras, vuelves a escribir y sale la misma gilipoyez con una falta nueva.',
  'Te sabes la canción entera y todavía crees que va de amor.',
  'Te preguntan la hora, contestas el tiempo que hace y encima te mosqueas si te corrigen.',
  'Te lo explican con un dibujo y preguntas quién es el del dibujo, mi niña.',
  'En los trabajos en grupo a ti te tocaba la portada.',
  'Con %IQ ya vas a tope. Eso es lo que da pena.',
  'Discutes a gritos y, en cuanto alguien pone el enlace, te callas.',
  'Escribes «haber si quedamos» y te ofendes porque no quedan.',
  'Ves dos párrafos seguidos y ya estás buscando el resumen en los comentarios.',
  'Te falta un hervor y ya te han sacado a la mesa.',
  'Te enteras de los planes cuando ya se han cancelado, chiquitina.',
  'Te dejan ganar las discusiones para poder irse a cenar.',
  'Cometes los mismos errores, cada vez con más confianza.',
];

const MEDIO = [
  'A ti se te pierde de vista en una cola de dos personas.',
  'Con %IQ existes lo justo para salir en la estadística.',
  'Tu color favorito es el azul, tu comida es la pizza y tu opinión es «depende».',
  'Tienes cuatro frases, y una es «ya ves».',
  'Tu contraseña es tu nombre y un 123. Con la primera en mayúscula, por seguridad.',
  'En los restaurantes pides lo mismo que pida el de al lado.',
  'Contestas con el mismo emoji que acaba de poner otro y lo dejas ahí, como si se te hubiera ocurrido a ti.',
  'Piensas lo que piensa todo el mundo, cinco minutos después.',
  'Tienes opiniones de segunda mano y las defiendes como si fueran tuyas.',
  'Nadie en su puta vida te ha pedido copiar un examen.',
  'Te lo explican, dices que sí a todo y al rato preguntas lo mismo sin haberte enterado de una mierda.',
  'Si te fueras del grupo tardaríamos una semana en notarlo y otra en que nos importara.',
  'Sacabas un cinco y lo celebrabas como si hubieras parido.',
  'Te sabes todas las respuestas que ya estaban en el primer resultado de Google.',
  'En las encuestas votas lo que va ganando.',
  'Tu mayor logro intelectual es no estar a la cola del grupo, y por poco.',
  'No te equivocas mucho. Tampoco aciertas nada que no acertara ya cualquiera, princesa.',
  'En las fotos sales al fondo, fuera de foco, y ni Dios se molesta en etiquetarte.',
  'Escribes una bordería, la relees, la borras y mandas un «totalmente».',
  'Repites chistes que ya viste en otro grupo y encima los cuentas peor.',
  'En el Trivial te dejan mover la ficha.',
  'Follas normal, cocinas normal y te van a enterrar en un nicho normal.',
  'Tienes el móvil de todo el mundo, la funda de todo el mundo y la misma foto de un atardecer.',
  'Aprobado raspado, y ya vas por ahí dando consejos.',
  'Cuando hablas no aprende nada nadie, ni siquiera tú.',
  'Pides «lo de siempre» y el camarero no sabe qué es.',
  'No has leído un libro entero desde el colegio y no lo echas de menos.',
  'Pegas un titular que no has leído y esperas el aplauso por algo que ha cagado otro.',
  'Eres de la gente que dice «yo tengo mi propia forma de pensar». No la tienes.',
  'Con %IQ ni das pena ni das envidia. Das los buenos días.',
];

const ALTO = [
  'Podrías estar resolviendo ecuaciones y estás resolviendo si contestar o no a un mensaje con un puto emoji.',
  'Tienes cabeza para cambiar las cosas y el puto culo pegado al sofá, como todos los demás.',
  'Tienes cabeza de verdad. Por eso lees esto y ya estás pensando en qué me he equivocado.',
  'Ves venir las tonterías del grupo antes que nadie. Y aun así te metes, chiquitina.',
  'Tienes de las mejores cabezas de aquí, que con este nivel tampoco es decir mucho.',
  'Piensas rápido, hablas bien y pones punto y coma en un chat. Lo tercero explica por qué no follas.',
  'Con %IQ podrías estar haciendo algo grande. Y aquí estás, preguntándoselo a un bot, reina.',
  'Piensas tan rápido que te ofendes antes de que acaben la frase.',
  '%IQ. Por encima de la media y por debajo de lo que tú te crees.',
  'Lo entiendes todo a la primera y luego te toca explicárselo a estos. Te acompaño en el sentimiento.',
  'Te da la cabeza para entenderlo todo, y lo primero que entendiste es que nadie te aguanta.',
  'Cuando hablas se nota, y cuando te callas se nota el desprecio.',
  'Te sobra cabeza para todo menos para cerrar la boca a tiempo.',
  'Tienes argumentos de sobra, cerebrito, y aquí no te los escucha ni Dios.',
  'Sabes lo que es un agujero negro y no sabes poner una lavadora.',
  'Ganas todas las discusiones del grupo. Te lo dirían si alguien las leyera enteras.',
  'Pensar se te da de puta madre. Hacer algo con eso, ya lo veremos.',
  'En otro sitio serías normal, pero aquí pareces un genio por culpa del grupo.',
  'Tienes razón casi siempre. Y te encanta que se sepa, que es lo que te hace insoportable.',
  'Corriges al profesor, al médico y al GPS. Con razón, que es lo peor.',
  'Te lees los mensajes largos enteros y contestas con otro más largo, que no lee nadie.',
  'Detectas un bulo a la primera. Lo que no detectas es cuándo sobra tu corrección.',
  'Lo sabes todo y lo dices todo, que es justo por lo que no te invitan a nada.',
  'Corriges las faltas de los demás y te crees que eso es tener amigos.',
  'Te enteras de todo antes. Y lo cuentas después, para que se note que ya lo sabías.',
  '%IQ. Buena cifra, y la vas a restregar por todo el chat porque es lo único que tienes.',
  'Con el cerebro fueron generosos. Cuando llegaron a tu cara ya se les había hecho tarde.',
  'Podrías convencer a cualquiera de cualquier cosa. Te conformas con tener razón en el grupo.',
  'Tienes tanta cabeza que hasta follando das explicaciones.',
  'Te sobra cerebro para este grupo y te falta valor para irte a uno mejor.',
];

const GENIO = [
  'Un cerebro así, y lo tienes aquí viendo stickers de culos.',
  'Podrías estar en cualquier sitio y has elegido esto. Es la mayor tontería que has hecho en tu vida.',
  'Con %IQ te puedes cagar en todos por orden alfabético y en latín.',
  'Te sobra cerebro para cuatro. Reparte, coño, que aquí hay gente con la cabeza hueca y el wifi puesto.',
  'Ves las cosas antes de que pasen. Lo de este grupo no hacía falta verlo venir.',
  'Juegas en otra liga, y aun así pierdes las tardes aquí con nosotros. Muy listo no es eso.',
  'Lo tuyo es de nacimiento, lo sabes y lo sabemos todos. Qué asco.',
  'Les terminas las frases a los demás, cabrón, y encima se las corriges.',
  'Entiendes cosas que el resto no sabe ni pronunciar. Y aun así te ríes con memes de perros, pequeña.',
  '%IQ. Eso en otra cabeza curaba el cáncer. En la tuya discute sobre la pizza con piña.',
  'La gente te pide opinión y luego hace lo contrario. Y siempre se equivoca.',
  'Acabas el examen en diez minutos y te pasas los otros cincuenta mirando a los demás con pena.',
  '%IQ. Genio certificado, aunque no calculaste bien en qué grupo te ibas a meter.',
  'Te sobra cabeza para dirigir esto y te faltan ganas de hacerlo. Menos mal para todos, mi niña.',
  'Tienes una mente privilegiada y la gastas ganando discusiones a las tres de la mañana en este grupo de mierda.',
  'Podrías cambiar el mundo. Cambias de conversación cuando se pone aburrida, que es siempre.',
  'Tienes tanta cabeza que da miedo contradecirte, cabrón, y encima lo disfrutas.',
  '%IQ. La media del grupo sube cuando entras y baja cuando te vas, y te encargas de que se note.',
  'Ganas cualquier discusión en una frase, y te pasas tres más restregándolo como un cabrón.',
  'Con %IQ hasta tus pajas mentales llevan bibliografía.',
];

// Los tramos no se ordenan: la eleccion es plana (ver helpers.js). En los
// peyorativos eso significa que la comparacion mas floja sale tanto como la mas
// humillante, asi que el pool no puede llevar relleno.
const POOLS = {
  abismo: ABISMO,
  bajo:   BAJO,
  medio:  MEDIO,
  alto:   ALTO,
  genio:  GENIO,
};

// Etiqueta corta que acompaña a la cifra, para que se lea como un informe.
const ETIQUETA = {
  abismo: 'Deficiencia severa',
  bajo:   'Por debajo de la media',
  medio:  'Media',
  alto:   'Por encima de la media',
  genio:  'Superdotación',
};

async function cmdIQ(sock, msg) {
  const jid = msg.key.remoteJid;
  const target = getTargetOrSelf(msg);

  const { clave, iq } = tirarIQ();
  const nm = `@${target.split('@')[0]}`;
  const frase = pickFresh(POOLS[clave], `${jid}|iq|${clave}`)
    .replace(/%IQ/g, String(iq))
    .replace(/\[nombre\]/g, nm);

  const text =
    `*${nm} tiene ${iq} de IQ*\n` +
    `_${ETIQUETA[clave]}_\n\n` +
    `${frase}`;

  await sock.sendMessage(jid, { text, mentions: [target] }, { quoted: msg });
}

module.exports = { cmdIQ, tirarIQ, TRAMOS, POOLS };
