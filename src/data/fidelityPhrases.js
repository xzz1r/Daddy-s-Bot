'use strict';

// Frases de !fiel e !infiel. Viven fuera de percentLabels.js desde que eran
// seiscientas. Hoy son 45 por comando (25 en la paliza y 10 en cada uno de los
// otros tramos, ver percentLabels.js). [nombre] se sustituye por la mención del
// target.
//
//   FIEL   → goodIsHigh: true.  high = halago, low = brutal.
//   INFIEL → goodIsHigh: false. high = brutal, low = halago.
//
// El pendiente de analogías baratas NO es este fichero. Está en AURA.gain /
// AURA.loss (src/commands/aura.js), el cooldown de !aura y MAL_ESCRITO.
// Brief: PENDIENTE.md.

// ═══════════════════════════════════════════════════════════════════════════
// !fiel — TIER ALTO (65-100%): lealtad real. Halago.
// ═══════════════════════════════════════════════════════════════════════════

const FIEL_HIGH = [
  'Mi colega [nombre] te ayuda a esconder el cadáver, trae su propia pala y no pregunta quién era. A la vuelta te pide los veinte euros que le debes, y para a mear en el hoyo.',
  '[nombre] se lleva la hostia que iba para ti y luego te la cuenta en cada cena, con gestos y enseñando el diente. El diente lo lleva en la cartera, y el que pegó ya no pega.',
  'Si [nombre] dice que viene, viene: con fiebre, con resaca y aunque ya no le quieras allí. Una vez llegó en mitad de tu polvo, saludó, y se sentó a esperar en la cocina.',
  'Eh, corazón, tú le sujetarías el pelo a cualquiera del grupo mientras vomita, y no se lo contarías a nadie. Ni a quien vomitaba, ni de quién eran las bragas que aparecieron dentro.',
  'Das la mitad de tu última cerveza. Aquí por media cerveza se ha vendido a un hermano, a una madre y a un perro, y por el perro todavía regatearon.',
  'Te enseñan una foto en el móvil y no pasas a la siguiente. Eso no lo aguanta ni un cura. La siguiente era un culo, se te notó que lo sabías, y ni pestañeaste.',
  '[nombre] te avisa de que esa persona no te conviene, y viene a recogerte cuando ya te la has follado. Trae agua, unas bragas limpias o unos calzoncillos, y ni un solo «te lo dije».',
  'Joder, colega: vas a todas las mudanzas y encima cargas la lavadora. Alguien se ha mudado dos veces solo por verte sudar en tirantes, y ya está mirando pisos sin ascensor.',
  'Te ponen a tiro a la persona más buena del bar, sin ropa interior y con las llaves en la mano, y te vas a casa a follar con la tuya. Que ya se oye, por cierto.',
  'Te deja tu pareja y [nombre] se planta en tu casa con una botella, un hombro y dos nombres para esa noche. Si fallan los dos, se ofrece, y sin que cambie nada el lunes.',
];

// ═══════════════════════════════════════════════════════════════════════════
// !fiel — TIER MEDIO (31-64%): lealtad con grietas. Ni fiable ni traidor.
// ═══════════════════════════════════════════════════════════════════════════

const FIEL_MID = [
  '[nombre] guarda los nudes de otra gente y dice que es por no perder la copia de seguridad. La copia la repasa los jueves, con crema y el pestillo echado, por si falta alguna.',
  'Esa joya de [nombre] te defiende siempre que no haya nadie delante. Con gente delante asiente, se ríe y añade un dato. El dato era lo de tu gonorrea, y solo se lo habías contado a [nombre].',
  'Fuiste a una boda con alguien y te volviste con otra persona. Eso sí, avisaste por WhatsApp. Pusiste «no me esperes», y era quien daba el discurso.',
  'Mira, colega: eres fiel de lunes a jueves. El viernes ya, según quién salga. El sábado, según quién quede. Y el domingo vas a misa, a comer con tus suegros y a la farmacia.',
  'Eres fiel hasta la cuarta copa. A partir de ahí decide la entrepierna, que no bebe pero es muy sociable, y el lunes le toca al resto del cuerpo pedir perdón.',
  'Contestarías al primer mensaje de un ex «por educación». La educación, en ti, no tiene hora de cierre, manda ubicación, y ha acabado más de una vez a cuatro patas.',
  'Eh, figura, no has hecho nada todavía, pero tienes la excusa redactada, con hora, testigo y tique de parking. Solo te falta con quién. El hotel ya te lo sabes, tiene puerta trasera.',
  'Eres fiel cuando te miran. Cuando no te miran, miras tú, y bastante. A la pareja de tu amigo le has mirado tanto el culo que podrías dibujarlo de memoria, chiquitina.',
  'Ayudas a tus amigos si no hay fútbol, siesta o alguien con quien follar. O sea, algún martes. Se te murió uno un sábado, y mandaste un sticker con una vela.',
  '[nombre] no engaña a nadie porque no le sale ligar. Lo intenta, no te creas. El día que le salga va a llorar de emoción, y a su pareja se lo va a contar enseñando la foto.',
];

// ═══════════════════════════════════════════════════════════════════════════
// !fiel — TIER BAJO (0-30%): cero lealtad. Brutal.
// ═══════════════════════════════════════════════════════════════════════════

const FIEL_LOW = [
  'Eh, cabrón, eres la clase de escoria que vendería a su madre por un kebab con extra de carne, y encima regatearía el precio, pediría salsa y preguntaría si por la abuela entra bebida.',
  'Si hay dinero delante, [nombre] te vende por menos de lo que vales, y mira que vales poco. Por ti pidió treinta euros, le ofrecieron doce, y dijo que te envolvía.',
  'Mi colega [nombre] te dice «cuenta conmigo». Cuentas, y falta dinero, falta el reloj y falta tu novia. [nombre] sigue ahí, con la mano en tu hombro, buscándote la otra cartera.',
  'Si [nombre] te clava un cuchillo en la espalda, luego vuelve a por él, que le hace falta para la cena. A la cena va tu viuda, y la mesa la pagas tú.',
  'Judas por lo menos cobró. Tú lo haces gratis, por gusto y con beso en la boca. Y luego vas a la última cena, repites, y dices que el pan estaba duro.',
  'A [nombre] le pides que te guarde el sitio en la cola y lo vende. Era la cola para donar sangre, y también vendió la tuya diciendo que era cero negativo.',
  'Esa joya de [nombre] te quita la pareja y luego te pide consejo para la relación: qué le gusta, dónde se le toca y cuánto tardabas tú. Cuando se lo dijiste, se rio y tapó el teléfono para contárselo.',
  'Por la mañana [nombre] te delata y por la tarde te lleva tabaco a la cárcel. El tabaco se lo fuma en la visita, te echa el humo en el cristal, y te cuenta que tu cama es muy cómoda.',
  'Cuando se hunde el barco, tú ya vas en el bote con el chaleco salvavidas de un amigo, la manta de otro y dándole con el remo en los nudillos al que intenta subir.',
  'La última vez que fuiste fiel a algo fue a tu mano derecha, y eso porque la izquierda no tenía suficiente técnica. La izquierda aprendió, y ahora la derecha se entera por terceros.',
  'Mira, bicho: guardas un secreto hasta que alguien te invita a una caña. Lo sueltas antes de que baje la espuma. Por dos cañas haces un esquema, y con ración das el teléfono, mi niña.',
  'Te cuentan un secreto y al rato ya lo sabe gente que ni conoce a quien te lo contó. A un tío le dieron el pésame en Murcia por unos cuernos que él todavía no sabía que tenía.',
  '[nombre] dice que ayuda con la mudanza y a esa hora está subiendo historias desde una piscina. A ti se te cayó un armario encima, y [nombre] le dio like a la ambulancia.',
  'Joder, colega: te vas de la cena antes del postre y sin pagar tu parte, y luego preguntas qué tal fue. La cena era tu cumpleaños, y todavía debes la tarta que te comiste en el taxi.',
  'Te dejan vigilando un bolso y al volver faltan el bolso y tú. Apareces a los dos días, con uñas nuevas o reloj nuevo, preguntando si ya se sabe quién fue.',
  'El bicho de [nombre] tiene capturas de todos sus amigos guardadas por si algún día hacen falta. Ya han hecho falta. Con una se pagó el dentista, y con las tuyas se va a hacer el baño.',
  'Celebras tu cumpleaños con la gente que les cae mal a tus amigos, y dejas que se enteren por las historias. En la tercera salías meándote en el regalo que te hicieron ellos.',
  'Prometes que vas y a la hora te inventas una fiebre. La fiebre sale luego en una foto de discoteca, con la lengua fuera, y detrás se ve a la pareja de quien te esperaba.',
  'A ver, figura: te prestan dinero y sigues sin blanca, según tú, brindando en una terraza. Brindaste por quien te lo prestó, le subiste la foto, y la señora estaba pidiendo un adelanto para la dentadura.',
  'Tus amigos te cuentan sus problemas y tú se los cuentas a sus ex, con pausas y en la cama. Las rupturas llevan tu firma, y las reconciliaciones, tu herpes.',
  'Hablas bien de la gente delante y la despellejas en el audio siguiente. Ayer te equivocaste de chat, lo escuchó la despellejada, y le dijiste que era teatro y que ensayabas, princesa.',
  'El amor de persona que es [nombre] te sujeta el pelo mientras vomitas y con la otra mano te graba. Te mueve la cabeza buscando la luz, te pide que lo repitas, y a la mañana siguiente eres un sticker.',
  'Te dejaron el perro una semana y ahora el perro vive con otra gente. Dices que se escapó. Se escapó con cartilla, con pienso y dejándote doscientos euros en la mano.',
  'Juras por tu madre cada vez que mientes. Esa mujer sigue viva de milagro. Va por el tercer infarto, y los médicos no entienden por qué le dan siempre cuando tú llegas tarde a casa.',
  'Escúchame, cabrón: abandonas los grupos de trabajo justo antes de entregar, y luego pones tu nombre en la portada, el primero y en negrita. A quien lo hizo todo le diste las gracias mal escrito.',
];

// ═══════════════════════════════════════════════════════════════════════════
// !infiel — TIER ALTO (65-100%): infiel confirmado. Brutal.
// ═══════════════════════════════════════════════════════════════════════════

const INFIEL_HIGH = [
  'Eres tan infiel que tu entrepierna debería tener su propio DNI y cotizar a la Seguridad Social por horas extras, nocturnidad y desplazamientos. Se jubilaba el mes que viene con honores, muñeca.',
  'Eh, cabrón, dices que te quedas a currar y vuelves con la ropa interior de otra persona, puesta y del revés. Le dijiste a tu pareja que era de empresa.',
  '[nombre] no tiene ex. Tiene gente a la que todavía no se lo ha dicho. Hay una que está eligiendo vajilla, otra que lleva su apellido, y un señor de Cuenca que le espera los jueves.',
  'Quien salga contigo va a tener que agacharse para pasar por las puertas. A tu última pareja le colgaron un abrigo en el teatro, y en el campo la siguió un ciervo.',
  'Mi colega [nombre] pone los cuernos y luego regala flores, con la tarjeta de la víctima. El hotel también iba ahí, y el lubricante sale en el extracto como «ferretería».',
  '[nombre] llega a casa y el perro le huele la entrepierna. Ese perro sabe más que su pareja, ha olido a medio barrio sin salir del salón, y ya mira a la víctima con lástima.',
  'Ese bicho de [nombre] tiene el móvil con tres contraseñas, huella dactilar y borrado automático. Lo que protege no es su intimidad. Es a cuatro personas casadas, a un cuñado y sus dos huevos o lo que se juegue.',
  'Mira, fiera: vas a terapia de pareja y te follas a la terapeuta. Dice que progresas. Tu pareja espera fuera, paga la sesión, y pregunta si es normal que se oigan aplausos.',
  'De la agenda de tu pareja te has follado a la mitad. A la otra mitad le has dado like. Solo has respetado a su dentista, y porque el sillón estaba ocupado por ti con otro.',
  '[nombre] llama «cariño» a todo el mundo para no equivocarse de nombre follando. Se le escapó con el del banco, con su suegra y con una operadora, y con dos de los tres tenía razón.',
  'Ay, criatura: en casa siempre te duele la cabeza. Fuera se te quita y repites. Tu pareja te compró ibuprofeno, te lo tomaste en el motel, y le diste las gracias desde allí.',
  'Eres de esa gente que se descarga Tinder en la boda y lo usa durante la ceremonia. Hiciste match con alguien de la tercera fila, y al «sí, quiero» levantasteis la mano los dos.',
  'Te haces una analítica y te llaman del laboratorio para felicitarte. Han encontrado cosas de cinco países, una que creían extinguida, y quieren ponerle tu apellido.',
  'Joder, colega, engañarías a tu pareja con la misma cara con la que le das los buenos días. De hecho, se los diste esta mañana con el sabor de otra persona en la boca, y te dijo que olías raro.',
  'Te vas de fin de semana «con tus amigos» y tus amigos están en el bar, con tu pareja, preguntándole por ti. Uno la está consolando, y ya va por el segundo botón.',
  'Eres tan infiel que tu funeral va a parecer una reunión de antiguos alumnos, [nombre]: todo el mundo se conoce, nadie dice de qué, y va a haber hostias por el sitio de la viuda.',
  'Guardarías a la pareja como «Casa» y al resto como «Trabajo». Con la cantidad de horas extra que haces, tu pareja cree que diriges un hospital, y alguna enfermera hay.',
  'Corazón mío, dices que vas al gimnasio y vuelves con el pelo mojado y la bolsa sin abrir. Llevas tres años de cuota, no has perdido ni un gramo, y tienes agujetas donde no hay máquina, pequeña.',
  'A ver, figura: tienes dos cargadores, dos móviles y dos versiones del mismo finde. Las dos te salen bien, y eso asusta. En una lloraste por un gatito atropellado, y a esa hora tenías las piernas en el techo de un Seat.',
  'Aparecen unas bragas en tu coche y tu pareja las reconoce. Son de su hermana. En la guantera hay otras, y al verlas tu pareja llamó directamente a su madre.',
  'Esa joya de [nombre] pide perdón con el mismo ramo a parejas distintas. La tarjeta ya viene con el nombre en blanco, y en la floristería también se lo han montado, encima de las coronas.',
  'Quien salga contigo se va a enterar de la mitad. La otra mitad la sabré yo, con capturas, con horas y con ese vídeo en el que se ve la foto de tu boda boca abajo.',
  'Eres capaz de liarte con alguien en una boda mientras tu pareja baila con la abuela. Volviste a la mesa despeinándote al revés, y con la liga de la novia en la muñeca.',
  'Tendrías Tinder con la foto de las vacaciones que te pagó tu pareja. La has recortado, pero se le ve la mano en tu hombro, y a la mano le han pedido el teléfono.',
  'Pondrías «en camino» desde la cama de otra persona. Y sin mentir: te faltaban cinco minutos para llegar, y no era a casa. Luego mandaste un beso, con todo dentro todavía.',
];

// ═══════════════════════════════════════════════════════════════════════════
// !infiel — TIER MEDIO (31-64%): zona gris. Ni limpio ni pillado.
// ═══════════════════════════════════════════════════════════════════════════

const INFIEL_MID = [
  'Mi colega [nombre] no engaña. Tiene a tres en el banquillo calentando, por si acaso. Les pregunta si han comido, les manda fotos del gimnasio, y a una ya le ha dado dorsal.',
  '[nombre] no ha cruzado la línea, pero ha meado justo al borde. No es faltar, pero los zapatos se mojan, la pareja huele algo, y [nombre] dice que ha llovido.',
  '[nombre] no engaña, pero baja la basura con un condón en la cartera, colonia nueva y el pelo hecho. Tarda cuarenta minutos, y el contenedor está en la puerta.',
  'Esa joya de [nombre] tiene la coartada lista y todavía no ha hecho nada. Está ensayando. La dijo delante del espejo, se puso a llorar en el momento justo, y se perdonó.',
  'Mira, bicho: aparece un pelo en tu sofá y dices que es del gato. No tienes gato. El pelo es rubio, mide cuarenta centímetros, y ese gato te ha dejado un chupetón en la ingle.',
  'A [nombre] le piden el móvil y dice que no tiene batería. La pantalla marca ochenta. Luego se lo mete en la boca, y dice que es para darle calor.',
  'No has sido infiel todavía, pero dejas el móvil boca abajo hasta para ir a mear. Vibró en la mesa, te tiraste encima como si fuera una granada, y era tu abuela.',
  'Eh, cabrón: sales a por tabaco y vuelves con perfume nuevo, los labios hinchados y sin tabaco. Tú ni fumas. Tu pareja te ha comprado chicles de nicotina, y está orgullosísima de ti.',
  'Tienes un contacto guardado como «Fontanero» al que se escribe cuando el resto duerme. Dice que sigue pensando en tu tubería, y firma con una berenjena, pequeña.',
  'Juras que solo es amistad. Para ver a esa amistad te depilas, estrenas ropa interior y te tomas un caramelo de menta. A tus otras amistades las ves en chándal y con el sobaco abierto.',
];

// ═══════════════════════════════════════════════════════════════════════════
// !infiel — TIER BAJO (0-30%): nada que reprochar. Halago.
// ═══════════════════════════════════════════════════════════════════════════

const INFIEL_LOW = [
  'Esa alma de Dios de [nombre] no engaña ni en sueños. En los sueños guarros sale su pareja, con pijama, y encima paran a mitad para hablar de la derrama del ascensor.',
  'Ay, corazón: te mandan a una despedida en Benidorm y vuelves con un imán para la nevera. Los demás volvieron con ladillas, un tatuaje y una denuncia, y tú con el precio de los imanes.',
  '[nombre] deja el móvil desbloqueado encima de la mesa y se va a cagar. Así de poco tiene que esconder. Lo miraron entero, y lo más duro que había era una receta de turrón.',
  'Te meten la lengua en la oreja y tú sacas la foto de tu pareja. Luego sacas la del perro, la del coche, y a los diez minutos se está tomando una tila quien te chupaba la oreja.',
  'Te dejan las llaves del coche, la tarjeta y la pareja en pelotas, y no tocas nada. Le echaste una manta por encima, le hiciste una sopa, y devolviste el coche lavado.',
  '[nombre] no ha mandado una foto en pelotas en su vida. Su pareja le pidió una para el cumpleaños, y le mandó el recibo de la caldera porque le pareció más romántico.',
  'Tus colegas te usan de coartada cuando sus parejas sospechan: contigo nunca pasa nada. Según las cuentas, este mes has cenado con nueve personas a la vez y en tres provincias.',
  'Lo más cerca que has estado tú de unos cuernos fue comiendo caracoles, y pediste permiso antes de sacar el primero. Contigo follan poco los demás y mucho tu pareja.',
  'Eh, criatura: eres tan fiel que das asco. Te tocan el culo en un bar y pides perdón por estorbar. Te lo vuelven a tocar, y preguntas si buscaban a alguien y si pueden esperarle sentados.',
  'Si alguien te revisara el móvil, se aburriría. Lo más turbio que tienes es el grupo de la familia, y ahí el único que manda poyas es tu tío, sin querer y con el dedo en la foto.',
];

module.exports = {
  FIEL_HIGH, FIEL_MID, FIEL_LOW,
  INFIEL_HIGH, INFIEL_MID, INFIEL_LOW,
};
