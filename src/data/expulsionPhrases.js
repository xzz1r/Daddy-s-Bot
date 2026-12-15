// ─── LA PULLA DE DESPEDIDA EN LOS AVISOS DE EXPULSIÓN ────────────────────────
//
// Lo pidió el dueño (13 dic): «cuando lo saque diga el mismo mensaje y entre
// paréntesis ponga… imagina utilizar una cuenta business en pleno 2027. Tirar
// mierda de esa forma, incluso más fuerte… O decir: oh, te crees importante
// utilizando una cuenta business». El aviso de siempre no cambia: la frase va
// detrás, entre paréntesis, y sale antes de echarle, como en !kick; si no se le
// puede echar, el aviso se borra. Las pone `src/utils/pullaExpulsion.js`.
//
// Un pool por motivo, porque la pulla habla de lo que acaba de hacer: la
// cuenta Business, la historia subida al grupo, los enlaces, el spam de
// mensajes, el de stickers, el de fotos y vídeos, y el veto a mano de !ban.
// !kick no lleva (dueño), ni !p, que habla con las frases de !kick.
//
// Se le habla a quien se va, sin dar por hecho su género, sin amenazas (ya
// está fuera) y sin escudarse en el grupo. Van sin el paréntesis: lo pone el
// motor. Único hueco: %Y, el año en curso (para «en pleno %Y»).
'use strict';

// Anti-empresa: cuenta de WhatsApp Business, echada y vetada. Se ríe de que
// use Business, sin dar por hecho que la cuenta es falsa (dueño, 13 dic:
// «estás directamente asumiendo siempre que son cuentas falsas, y puede que
// no siempre sea así, pero es una medida de seguridad añadida al grupo»).
// Nada de catfish, perfil falso, estafa, foto robada ni a qué venía.
const EMPRESA = [
  'Imagina usar una cuenta Business en pleno %Y para entrar a un grupo a hacer el gilipoyas.',
  '¿Te crees importante con tu cuentita Business? Aquí no te compra nadie, y te echo gratis.',
  'Pedazo de mierda, ¿WhatsApp Business en pleno %Y para hablar en un grupo? Hasta para decir hola necesitas logo.',
  'Te hiciste una cuenta de empresa porque con la normal no te escribía ni Dios. Con esta, tampoco.',
  '¿Qué coño vendes con esa cuenta Business? Aquí nadie te ha pedido el catálogo. A la calle.',
  'Catálogo vacío, cero clientes y horario de atención. Das pena hasta como empresa.',
  '¿Quién coño te dijo que una cuenta de empresa te hacía parecer alguien? Sigues siendo una mierda, ahora con mensaje de bienvenida.',
  'Te paseas por un grupo con cuenta Business. Tu modelo de negocio es dar asco, y te va de puta madre.',
  'Comemierda, aquí a las cuentas de empresa se las echa sin preguntar, y tú no ibas a ser la excepción.',
  'Ahí va tu respuesta automática: aquí no te quiere nadie, y a tu logo de mierda menos.',
  'Usar Business en pleno %Y para estar en un grupo es de rata. Y a las ratas las saco yo.',
  'Lo único profesional de tu cuenta era el nombre de la app. Lo demás daba asco gratis.',
];

// Historia (estado) subida al grupo.
const HISTORIA = [
  'Nadie quiere ver tu puta vida en el grupo. He quitado tu estado y, de paso, a ti.',
  'Tus estados de mierda no los ve ni tu madre, y viniste a meterlos aquí.',
  'Si quisiera ver tus estados te tendría agregado. No te tengo, y no te voy a tener.',
  '¿Quién coño te ha pedido ver tu estado? Nadie. Pues fuera tú y tu estado.',
  'Mendigas visualizaciones en un grupo, comemierda. Ni así te mira nadie.',
  'Subes estados al grupo porque en tu perfil no te los mira ni Dios. Das una pena de cojones.',
  'Has convertido el grupo en tu escaparate de mierda. Escaparate cerrado, y tú a la calle.',
  'Tanta hambre de likes tienes que vienes a mendigarlos aquí. El único que te llevas es una patada.',
  'Subnormal, tu historia iba a durar veinticuatro horas y tú no has durado ni un minuto.',
];

// Enlaces sin permiso (la expulsión al momento y el ban por reincidir). No da
// por hecho qué era el enlace ni quién lo mandó (dueño, 17 nov: «no debe asumir
// nada»): puede ser un vídeo de YouTube de alguien de siempre.
const ENLACE = [
  '¿Quién coño te ha pedido tu enlace? Nadie. Y a ti tampoco te ha pedido nadie.',
  'Tu enlace de mierda lo he borrado, y a ti detrás. Basura con basura.',
  'Imbécil, las normas caben en una línea y ni esa te has leído.',
  'Pegas tu puto enlace sin permiso como si esto fuera tuyo. No lo es, y ahora ni estás.',
  'Si lo más interesante que tenías era un enlace, imagina la mierda que eres tú.',
  '¿Pensabas que alguien iba a pinchar en tu puto enlace? Lo único que se ha abierto es la puerta para echarte.',
  'Pegar enlaces sin permiso es lo más parecido a trabajar que has hecho este año, y hasta eso lo haces mal.',
  'Aquí no se pega mierda sin permiso. Tú la has pegado, así que fuera tú y tu mierda.',
  'Sin permiso no se pega nada, y tú no tienes permiso ni para estar aquí.',
];

// Spam de mensajes repetidos (el ban del aviso 2 de 2). Sin cifras: los
// umbrales cambian.
const SPAM = [
  'Pegaste la misma mierda en bucle como si tuviera gracia. No la tenía ni la primera vez.',
  'Copiar y pegar es lo único que sabes hacer sin ayuda, y ni eso lo haces con gracia.',
  '¿Esa era toda tu gracia, repetir lo mismo hasta que alguien te hiciera caso? Nadie te lo ha hecho.',
  'Spameas porque nadie te contesta, y nadie te contesta porque das asco. Ahí lo tienes.',
  'Gilipoyas, si buscabas atención, aquí tienes la última que te vas a llevar.',
  'Llenaste el chat de tu mierda repetida. Ya está limpio, y sin ti huele mejor.',
  'Mandabas la misma copia sin parar, y cada una daba asco nuevo. Me he cansado de ti antes de que acabaras.',
  'Spamear para que te miren es de una desesperación que da asco. Te he mirado, sí: de camino a la puerta.',
  'Tus dedos van más rápido que tu cabeza, y tu cabeza no corre una mierda.',
];

// Spam de stickers después del aviso (también el de quien está silenciado).
const STICKER = [
  'Una ráfaga de stickers robados y ni una puta idea propia. Tu personalidad venía en un paquete descargado.',
  'Hablas en stickers porque una frase entera te viene grande. Mándaselos a tu madre, que aquí no los quiere nadie.',
  'Te avisé y seguiste con los putos stickers. O no sabes leer o te la suda, y las dos cosas te sacan de aquí.',
  '¿Qué coño pretendías con esa ráfaga de stickers, que te hicieran caso? Caso hecho: a la calle.',
  'Ese paquete de stickers era lo único gracioso que tenías, y ni siquiera era tuyo.',
  'Llenaste el chat de stickers de mierda. Los he borrado todos, y a ti el último.',
  'Un sticker hace gracia. Una ráfaga dice que no tienes vida, y no la tienes.',
  'Ninguno de tus stickers tenía gracia, y aun así los mandaste todos. Das una vergüenza ajena que no se aguanta.',
  'Te creías el alma del grupo a base de stickers. Eras ruido de mierda, y ya te he apagado.',
];

// Spam de fotos, vídeos o GIF (las fotos y vídeos, sin ver una vez). Sin
// nombrar el tipo: el mismo pool vale para los tres. Y sin dar por hecho qué
// era (dueño, 17 nov): basura, sí; sexual, no.
const MEDIO = [
  'Nadie quiere ver tu puta mierda, y ya me he asegurado de limpiarla. A ti también.',
  '¿Qué coño es esa mierda que has soltado? Fuera ella y fuera tú.',
  'Vaciaste tu galería en el grupo como si a alguien le importara una mierda. A nadie le importaba.',
  'Lo que mandaste lo he borrado uno a uno. A ti te he borrado de una vez.',
  'Tu carrete no le interesa a nadie, y lo has soltado entero. Das asco, así de simple.',
  'No había ni un archivo tuyo que mereciera abrirse, y los soltaste todos de golpe.',
  'Mandas archivos porque con palabras no tienes nada que decir. Con archivos, tampoco.',
  'Llenaste el chat con tu basura. La basura ya está fuera, y tú con ella.',
  '¿Esa era tu forma de participar, soltar archivos y salir corriendo? Lo de salir te lo he hecho yo.',
];

// Veto a mano (!ban / !fkban), cuando además se le ha echado.
const BAN = [
  'Vetado a mano y para siempre. Hay que dar mucho asco para que alguien se moleste en hacerlo.',
  'A la lista negra, que es el único sitio donde alguien te va a tener apuntado.',
  'Tu número queda vetado para siempre. Es lo más duradero que has conseguido en tu puta vida.',
  'Te vas sin que nadie te eche de menos. Es lo único que has hecho bien aquí: irte.',
  'Ahí te quedas, en la lista negra, pudriéndote con el resto de la basura.',
  'Nadie va a preguntar por ti, y si alguien pregunta, le diré que eras escoria.',
  'Te he vetado y me he quedado a gusto. Hacía tiempo que no sacaba basura con tantas ganas.',
  'Tú sumas una cuenta a la lista negra y yo me quito un estorbo de encima.',
];

module.exports = { EMPRESA, HISTORIA, ENLACE, SPAM, STICKER, MEDIO, BAN };
