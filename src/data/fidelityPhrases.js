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
  '[nombre] te ayuda a esconder el cadáver y a la vuelta te pide los veinte euros que le debes.',
  '[nombre] se lleva la hostia que iba para ti y luego te la cuenta en cada cena, con gestos.',
  'Si [nombre] dice que viene, viene: con fiebre, con resaca y aunque ya no le quieras allí.',
  'Tú le sujetarías el pelo a cualquiera del grupo mientras vomita, y no se lo contarías a nadie. Ni a quien vomitaba.',
  'Das la mitad de tu última cerveza. Aquí por media cerveza se ha vendido a un hermano.',
  'Te enseñan una foto en el móvil y no pasas a la siguiente. Eso no lo aguanta ni un cura.',
  '[nombre] te avisa de que esa persona no te conviene, y viene a recogerte cuando ya te la has follado.',
  'Vas a todas las mudanzas. Alguien se ha mudado dos veces solo por verte cargar la lavadora.',
  'Te ponen a tiro a la persona más buena del bar y te vas a casa a ver una serie.',
  'Te deja tu pareja y [nombre] se planta en tu casa con una botella, un hombro y dos nombres para esa noche.',
];

// ═══════════════════════════════════════════════════════════════════════════
// !fiel — TIER MEDIO (31-64%): lealtad con grietas. Ni fiable ni traidor.
// ═══════════════════════════════════════════════════════════════════════════

const FIEL_MID = [
  '[nombre] guarda los nudes de otra gente. Dice que es por no perder la copia de seguridad.',
  '[nombre] te defiende siempre que no haya nadie delante.',
  'Fuiste a una boda con alguien y te volviste con otra persona. Eso sí, avisaste por WhatsApp.',
  'Eres fiel de lunes a jueves. El viernes ya, según quién salga.',
  'Eres fiel hasta la cuarta copa. A partir de ahí decide la entrepierna.',
  'Contestarías al primer mensaje de un ex «por educación». La educación, en ti, no tiene hora de cierre.',
  'No has hecho nada todavía, pero tienes la excusa redactada por si acaso.',
  'Eres fiel cuando te miran. Cuando no te miran, miras tú, y bastante, chiquitina.',
  'Ayudas a tus amigos si no hay fútbol, siesta o alguien con quien follar. O sea, algún martes.',
  '[nombre] no engaña a nadie porque no le sale ligar. El día que le salga, tengo tema para un año.',
];

// ═══════════════════════════════════════════════════════════════════════════
// !fiel — TIER BAJO (0-30%): cero lealtad. Brutal.
// ═══════════════════════════════════════════════════════════════════════════

const FIEL_LOW = [
  'Eres la clase de escoria que vendería a su madre por un kebab con extra de carne, y encima regatearía el precio.',
  'Si hay dinero delante, [nombre] te vende por menos de lo que vales, y mira que vales poco.',
  '[nombre] te dice «cuenta conmigo». Cuentas, y falta dinero.',
  'Si [nombre] te clava un cuchillo en la espalda, luego vuelve a por él, que le hace falta para la cena.',
  'Judas por lo menos cobró. Tú lo haces gratis y por gusto.',
  'A [nombre] le pides que te guarde el sitio en la cola y lo vende.',
  '[nombre] te quita la pareja y luego te pide consejo para la relación.',
  'Por la mañana [nombre] te delata y por la tarde te lleva tabaco a la cárcel.',
  'Cuando se hunde el barco, tú ya vas en el bote con el chaleco salvavidas de un amigo.',
  'La última vez que fuiste fiel a algo fue a tu mano derecha, y eso porque la izquierda no tenía suficiente técnica.',
  'Guardas un secreto hasta que alguien te invita a una caña. Lo sueltas antes de que baje la espuma, mi niña.',
  'Te cuentan un secreto y al rato ya lo sabe gente que ni conoce a quien te lo contó.',
  '[nombre] dice que ayuda con la mudanza y a esa hora está subiendo historias desde una piscina.',
  'Te vas de la cena antes del postre y sin pagar tu parte, y luego preguntas qué tal fue.',
  'Te dejan vigilando un bolso y al volver faltan el bolso y tú.',
  '[nombre] tiene capturas de todos sus amigos guardadas por si algún día hacen falta. Ya han hecho falta.',
  'Celebras tu cumpleaños con la gente que les cae mal a tus amigos, y dejas que se enteren por las historias.',
  'Prometes que vas y a la hora te inventas una fiebre. La fiebre sale luego en una foto de discoteca.',
  'Te prestan dinero y sigues sin blanca, según tú, brindando en una terraza.',
  'Tus amigos te cuentan sus problemas y tú se los cuentas a sus ex. Las rupturas llevan tu firma.',
  'Hablas bien de la gente delante y la despellejas en el audio siguiente, y a veces te equivocas de chat, princesa.',
  '[nombre] te sujeta el pelo mientras vomitas y con la otra mano te graba.',
  'Te dejaron el perro una semana y ahora el perro vive con otra gente.',
  'Juras por tu madre cada vez que mientes. Esa mujer sigue viva de milagro.',
  'Abandonas los grupos de trabajo justo antes de entregar, y luego pones tu nombre en la portada.',
];

// ═══════════════════════════════════════════════════════════════════════════
// !infiel — TIER ALTO (65-100%): infiel confirmado. Brutal.
// ═══════════════════════════════════════════════════════════════════════════

const INFIEL_HIGH = [
  'Eres tan infiel que tu entrepierna debería tener su propio DNI y cotizar a la Seguridad Social por horas extras, muñeca.',
  'Dices que te quedas a currar y vuelves con la ropa interior de otra persona.',
  '[nombre] no tiene ex. Tiene gente a la que todavía no se lo ha dicho.',
  'Quien salga contigo va a tener que agacharse para pasar por las puertas.',
  '[nombre] pone los cuernos y luego regala flores. Con la tarjeta de la víctima.',
  '[nombre] llega a casa y el perro le huele la entrepierna. Ese perro sabe más que su pareja.',
  '[nombre] tiene el móvil con tres contraseñas, huella dactilar y borrado automático. Lo que protege no es su intimidad.',
  'Vas a terapia de pareja y te follas a la terapeuta. Dice que progresas.',
  'De la agenda de tu pareja te has follado a la mitad. A la otra mitad le has dado like.',
  '[nombre] llama «cariño» a todo el mundo para no equivocarse de nombre follando.',
  'En casa siempre te duele la cabeza. Fuera se te quita y repites.',
  'Eres de esa gente que se descarga Tinder en la boda y lo usa durante la ceremonia.',
  'Te haces una analítica y te llaman del laboratorio para felicitarte.',
  'Engañarías a tu pareja con la misma cara con la que le das los buenos días.',
  'Te vas de fin de semana «con tus amigos» y tus amigos están en el bar.',
  '[nombre], eres tan infiel que tu funeral va a parecer una reunión de antiguos alumnos: todo el mundo se conoce y nadie dice de qué.',
  'Guardarías a la pareja como «Casa» y al resto como «Trabajo».',
  'Dices que vas al gimnasio y vuelves con el pelo mojado y la bolsa sin abrir, pequeña.',
  'Tienes dos cargadores, dos móviles y dos versiones del mismo finde. Las dos te salen bien, y eso asusta.',
  'Aparecen unas bragas en tu coche y tu pareja las reconoce. Son de su hermana.',
  '[nombre] pide perdón con el mismo ramo a parejas distintas. En la floristería ya le conocen.',
  'Quien salga contigo se va a enterar de la mitad. La otra mitad la sabré yo, con capturas.',
  'Eres capaz de liarte con alguien en una boda mientras tu pareja baila con la abuela.',
  'Tendrías Tinder con la foto de las vacaciones que te pagó tu pareja.',
  'Pondrías «en camino» desde la cama de otra persona.',
];

// ═══════════════════════════════════════════════════════════════════════════
// !infiel — TIER MEDIO (31-64%): zona gris. Ni limpio ni pillado.
// ═══════════════════════════════════════════════════════════════════════════

const INFIEL_MID = [
  '[nombre] no engaña. Tiene a tres en el banquillo calentando, por si acaso.',
  '[nombre] no ha cruzado la línea, pero ha meado justo al borde. No es faltar, pero los zapatos se mojan.',
  '[nombre] no engaña, pero baja la basura con un condón en la cartera.',
  '[nombre] tiene la coartada lista y todavía no ha hecho nada. Está ensayando.',
  'Aparece un pelo en tu sofá y dices que es del gato. No tienes gato.',
  'A [nombre] le piden el móvil y dice que no tiene batería. La pantalla marca ochenta.',
  'No has sido infiel todavía, pero dejas el móvil boca abajo hasta para ir a mear.',
  'Sales a por tabaco y vuelves con perfume nuevo, y tú ni fumas.',
  'Tienes un contacto guardado como «Fontanero» al que se escribe cuando el resto duerme, pequeña.',
  'Juras que solo es amistad. Para ver a esa amistad te depilas.',
];

// ═══════════════════════════════════════════════════════════════════════════
// !infiel — TIER BAJO (0-30%): nada que reprochar. Halago.
// ═══════════════════════════════════════════════════════════════════════════

const INFIEL_LOW = [
  '[nombre] no engaña ni en sueños. En los sueños guarros sale su pareja, y con pijama.',
  'Te mandan a una despedida de soltero en Benidorm y vuelves con un imán para la nevera.',
  '[nombre] deja el móvil desbloqueado encima de la mesa y se va a cagar. Así de poco tiene que esconder.',
  'Te meten la lengua en la oreja y tú sacas la foto de tu pareja.',
  'Te dejan las llaves del coche, la tarjeta y la pareja, y no tocas nada. Bueno, el coche quizá.',
  '[nombre] no ha mandado una foto en pelotas en su vida. Tampoco se la ha pedido nadie.',
  'Tus colegas te usan de coartada cuando sus parejas sospechan: contigo nunca pasa nada.',
  'Lo más cerca que has estado tú de unos cuernos fue comiendo caracoles.',
  'Eres tan fiel que das asco. Te tocan el culo en un bar y pides perdón por estorbar.',
  'Si alguien te revisara el móvil, se aburriría. Lo más turbio que tienes es el grupo de la familia.',
];

module.exports = {
  FIEL_HIGH, FIEL_MID, FIEL_LOW,
  INFIEL_HIGH, INFIEL_MID, INFIEL_LOW,
};
