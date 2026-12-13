// ─── LA PULLA DE DESPEDIDA EN LOS AVISOS DE EXPULSIÓN ────────────────────────
//
// Lo pidió el dueño (13 dic): «cuando lo saque diga el mismo mensaje y entre
// paréntesis ponga… imagina utilizar una cuenta business en pleno 2027. Tirar
// mierda de esa forma, incluso más fuerte… O decir: oh, te crees importante
// utilizando una cuenta business». El aviso de siempre no cambia: la frase va
// detrás, entre paréntesis, solo cuando la persona ha salido de verdad del
// grupo. Las pone `src/utils/pullaExpulsion.js`.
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

// Anti-empresa: cuenta de WhatsApp Business, echada y vetada.
const EMPRESA = [
  'Imagina usar una cuenta Business en pleno %Y para entrar a un grupo a hacer el gilipoyas.',
  '¿Te creías importante con tu cuentita Business? Aquí no vendes nada, y menos a ti.',
  'Te hiciste una cuenta de empresa para hablar en un grupo. Ni tu madre te compraría lo que ofreces.',
  'Catálogo vacío, horario de atención y cero clientes. Tu cuenta Business es lo más triste que ha entrado hoy.',
  'Abriste una cuenta de empresa sin tener empresa. Hasta tu perfil miente mejor que tú.',
  'Una cuenta Business para ligar en un grupo. Tu modelo de negocio es dar asco, y te va de puta madre.',
  '¿Quién te vendió que una cuenta de empresa te hacía parecer alguien? Te timaron, y el cliente fuiste tú.',
  'Tienes más horario de apertura que vida social. Cierra la tienda, que aquí no entra nadie.',
  'Lo único profesional de tu cuenta era la pinta de estafa.',
  'Te montaste un negocio para hablar con desconocidos en un grupo. Eso tiene un nombre, y no es emprender.',
  'WhatsApp Business en pleno %Y para catfishear: hasta para mentir lo haces con logo.',
  'Respuestas automáticas, mensaje de bienvenida y ni un amigo. Tu perfil de empresa te retrata sin ayuda.',
];

// Historia (estado) subida al grupo.
const HISTORIA = [
  'Tus historias no las ve ni tu ex, y viniste a colarlas aquí.',
  'Si quisiera ver tus estados te tendría agregado. No te tengo, por algo será.',
  'Tanta hambre de visualizaciones tienes que subes tus historias a un grupo. Vergüenza ajena.',
  'Has confundido un grupo con tu escaparate. Aquí no se viene a que te den like.',
  'Subir estados al grupo es lo que hace quien no tiene a quién enseñárselos. Tú, por ejemplo.',
  'Lo único que se ha visto de tu historia es cómo te ibas.',
  'Querías público para tu estado y te has quedado sin el público y sin el grupo.',
  'Veinticuatro horas iba a durar tu historia. Tú has durado menos.',
];

// Enlaces sin permiso (la expulsión al momento y el ban por reincidir). No da
// por hecho qué era el enlace ni quién lo mandó (dueño, 17 nov: «no debe asumir
// nada»): puede ser un vídeo de YouTube de alguien de siempre.
const ENLACE = [
  'Las normas de aquí caben en una línea y ni esa te leíste.',
  '¿De verdad pensaste que alguien iba a pinchar en tu enlace? Lo único que has abierto es la puerta de salida.',
  'Te has ido por un enlace. Ojalá lo que había detrás mereciera la pena, porque te ha costado el grupo.',
  'Tanto enlace y ni una frase tuya que valga la pena leer. Hablar por ti no se te da.',
  'Pegar enlaces sin permiso es lo más parecido a trabajar que has hecho este año.',
  'Compartir es bonito cuando alguien te lo pide. A ti no te lo pidió nadie.',
  'Quien solo habla con enlaces no tiene nada que decir, y tú lo has demostrado con cada uno.',
  'Tu enlace lo he borrado yo, y a ti también. Hoy limpio a fondo.',
];

// Spam de mensajes repetidos (el ban del aviso 2 de 2). Sin cifras: los
// umbrales cambian.
const SPAM = [
  'Repetir lo mismo en bucle no lo hace más interesante. Lo hace más tuyo, que es peor.',
  'Spameas como quien no tiene a nadie que le conteste. Y ahora tampoco tienes grupo.',
  'Mandaste el mismo mensaje en bucle y ninguno merecía leerse ni una vez.',
  'Si buscabas atención, enhorabuena: es la última que te llevas de aquí.',
  'Copiar y pegar es lo único que sabes hacer sin ayuda, y ni eso con gracia.',
  'Tus dedos van más rápido que tu cabeza, y tu cabeza no corre nada.',
  'Spamear para que te contesten es pura desesperación. La tuya, y con pruebas.',
  'Cada copia que mandaste te restaba un punto de dignidad. Te has ido en negativo.',
];

// Spam de stickers después del aviso (también el de quien está silenciado).
const STICKER = [
  'Una ráfaga de stickers y ni una idea propia. Tu personalidad venía en un paquete descargado.',
  'Hablas en stickers porque escribir te da para poco. Se notaba.',
  'Ese paquete de stickers era lo único gracioso de ti, y no era tuyo.',
  'Te pusiste a tirar stickers como quien tira confeti en un funeral. No se reía nadie.',
  'Tu sentido del humor cabe en una ráfaga de stickers robados. Ya ves para lo que da.',
  'Seguiste con los stickers después del aviso. Leer tampoco es lo tuyo.',
  'Te creías el alma del grupo a base de stickers. Eras el ruido de fondo.',
  'Un sticker hace gracia. Una ráfaga dice mucho de ti, y nada bueno.',
];

// Spam de fotos, vídeos o GIF (las fotos y vídeos, sin ver una vez). Sin
// nombrar el tipo: el mismo pool vale para los tres.
const MEDIO = [
  'Vaciaste tu galería en el grupo como si alguien la hubiera pedido.',
  'Tu carrete no le interesa a nadie, y lo mandaste entero.',
  'Soltaste la ráfaga entera sin pensar en quién tenía que tragársela. Pensar nunca ha sido lo tuyo.',
  'Tanto archivo y ni uno que valiera la pena abrir. Te vas sin dejar nada bueno.',
  'Mandas archivos porque con palabras no tienes nada que decir. Se notaba en cada uno.',
  'Querías que todo el grupo viera lo tuyo. Ahora no ves ni el grupo.',
  'Lo que mandaste lo he ido borrando uno a uno. A ti, de una vez.',
  'Confundiste el grupo con tu nube. Aquí no se le hacen copias de seguridad a tu vida.',
];

// Veto a mano (!ban / !fkban), cuando además se le ha echado.
const BAN = [
  'Te vas con el veto puesto. Te lo has currado, eso sí.',
  'Hay quien deja huella. Tú dejas un número vetado.',
  'Tu número queda apuntado para siempre. Es lo más duradero que has conseguido aquí.',
  'Alguien se ha tomado la molestia de vetarte a mano. Es la única atención personal que te llevas.',
  'Te has ido como llegaste: sin que nadie te eche de menos.',
  'Hay que esforzarse para que te veten a mano. Para algo te has esforzado, por fin.',
  'Tú sumas una cuenta a la lista negra y el grupo resta un problema.',
  'Ahí te quedas, en la lista negra, de donde no se vuelve. Te pega el sitio.',
];

module.exports = { EMPRESA, HISTORIA, ENLACE, SPAM, STICKER, MEDIO, BAN };
