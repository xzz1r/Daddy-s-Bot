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
// Cortas y duras (dueño, 15 dic: «se pueden hacer más cortas y más duras»):
// una o dos frases planas, el insulto directo y el golpe al final.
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
  'Imagina tener que usar WhatsApp Business en pleno %Y para que te hablen.',
  '¿Te crees importante con tu cuentita Business? Eres la misma mierda, con logo.',
  '¿Business en pleno %Y para un grupo? Tu horario de atención acaba aquí.',
  'Cuenta de empresa y aun así no te escribe ni Dios.',
  '¿Qué coño vendes? Aquí nadie te ha pedido el puto catálogo.',
  'Tienes catálogo, etiqueta de empresa y ni un puto cliente.',
  'Lo único que te contesta es tu respuesta automática.',
  'Tu modelo de negocio es dar asco, y te va de puta madre.',
  'En tu puta empresa trabajas tú y te llevas mal con la plantilla.',
  'Lo único profesional de tu cuenta era el nombre de la app.',
  'Necesitas Business hasta para decir hola. Qué puto asco das.',
  'Montaste una empresa para hablar en un grupo y ya te la he cerrado.',
];

// Historia (estado) subida al grupo.
const HISTORIA = [
  'Nadie quiere ver tu puta vida en el grupo. Fuera tú y tu estado.',
  'Tus estados no los ve ni tu madre, y viniste a meterlos aquí.',
  'Si quisiera ver tus estados de mierda te tendría agregado.',
  '¿Quién coño te ha pedido ver tu estado? Nadie. Pues fuera.',
  'Mendigas visualizaciones en un grupo. Ni así te mira nadie.',
  'Subes estados al grupo porque en tu perfil no te los mira ni Dios.',
  'Tus estados los silencia hasta tu familia. Yo te silencio a ti.',
  'Vienes a pedir likes a un grupo y te llevas una patada.',
  'Subnormal, tu historia duraba un día y tú no has durado ni un minuto.',
];

// Enlaces sin permiso (la expulsión al momento y el ban por reincidir). No da
// por hecho qué era el enlace ni quién lo mandó (dueño, 17 nov: «no debe asumir
// nada»): puede ser un vídeo de YouTube de alguien de siempre.
const ENLACE = [
  '¿Quién coño te ha pedido tu enlace? Nadie, igual que a ti.',
  'Tu enlace de mierda lo he borrado, y a ti detrás.',
  'Imbécil, las normas caben en una línea y ni esa te has leído.',
  'Pegas tu puto enlace sin permiso como si esto fuera tuyo. No lo es.',
  'Si lo mejor que tenías era un enlace, imagina la mierda que eres tú.',
  'Nadie iba a abrir tu puto enlace. La puerta sí te la abro.',
  'Pegar enlaces es lo más parecido a trabajar que has hecho este año.',
  'Pegaste mierda sin permiso. Fuera tú y tu mierda.',
  'Sin permiso no se pega nada, y tú no tienes permiso ni para estar aquí.',
];

// Spam de mensajes repetidos (el ban del aviso 2 de 2). Sin cifras: los
// umbrales cambian.
const SPAM = [
  'Pegaste la misma mierda en bucle. No tenía gracia ni la primera vez.',
  'Copiar y pegar es lo único que sabes hacer sin ayuda.',
  'Repetías lo mismo para que alguien te contestara. Te contesto yo: fuera.',
  'Spameas porque nadie te contesta, y nadie te contesta porque das asco.',
  'Gilipoyas, buscabas atención y te llevas la última.',
  'Llenaste el chat de tu mierda repetida. Sin ti huele mejor.',
  'Pegabas la misma copia sin parar, y con cada una te tenía más asco.',
  'Spameas para que te miren. Te he mirado, de camino a la puerta.',
  'Tus dedos van más rápido que tu cabeza, y tu cabeza no corre una mierda.',
];

// Spam de stickers después del aviso (también el de quien está silenciado).
const STICKER = [
  'Tus stickers son robados y no tienes ni una puta idea propia.',
  'Hablas en stickers porque una frase entera te viene grande.',
  'Te avisé y seguiste con los putos stickers. Que te los aguante tu madre.',
  '¿Qué coño pretendías con tu ráfaga de stickers? Fuera tú y tus stickers.',
  'Tu paquete de stickers era lo único gracioso que tenías, y ni era tuyo.',
  'Llenaste el chat de stickers de mierda. Los he borrado, y a ti el último.',
  'Un sticker hace gracia. Una ráfaga dice que no tienes vida.',
  'Ninguno de tus stickers tenía gracia, y aun así los mandaste todos.',
  'Te creías el alma del grupo con tus stickers. Eras ruido de mierda.',
];

// Spam de fotos, vídeos o GIF (las fotos y vídeos, sin ver una vez). Sin
// nombrar el tipo: el mismo pool vale para los tres. Y sin dar por hecho qué
// era (dueño, 17 nov): basura, sí; sexual, no.
const MEDIO = [
  'Nadie quiere ver tu puta mierda. Ya la he limpiado, y a ti también.',
  '¿Qué coño es esa puta mierda que has soltado? Fuera ella y fuera tú.',
  'Vaciaste tu galería en el grupo y no le importaba a nadie.',
  'Lo que mandaste lo he borrado uno a uno. A ti, de una vez.',
  'Tu carrete no le interesa a nadie, y lo has soltado entero.',
  'No había un archivo tuyo que mereciera abrirse, y los soltaste todos.',
  'Mandas archivos porque no tienes nada que decir. Con archivos, tampoco.',
  'Llenaste el chat con tu basura. La basura ya está fuera, y tú con ella.',
  'Soltar archivos y salir corriendo. Lo de salir te lo he hecho yo.',
];

// Veto a mano (!ban / !fkban), cuando además se le ha echado.
const BAN = [
  'A la lista negra, el único sitio donde alguien guarda tu número.',
  'Tu número queda vetado para siempre. Es lo único tuyo que va a durar.',
  'Te vas sin que nadie te eche de menos. Es lo único que has hecho bien aquí.',
  'Ahí te quedas, en la lista negra, pudriéndote con el resto de la basura.',
  'Nadie va a preguntar por ti, y si alguien pregunta, eras escoria.',
  'Sacar tu basura del grupo me ha dejado a gusto.',
  'Te apunto en la lista negra. Es la primera lista en la que entras sin suplicar.',
  'Hay que dar mucho asco para que te veten a mano. Tú lo has conseguido.',
];

module.exports = { EMPRESA, HISTORIA, ENLACE, SPAM, STICKER, MEDIO, BAN };
