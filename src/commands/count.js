const { getActiveUsers, resetCounts, resetAllCounts, getLastReset } = require('../utils/messageCounter');
const { isOwner, isMainOwner, isAdmin, isGroupAdmin, getSender, getTarget, sameUser, soloMiembros } = require('../utils/wa');
const { pickFresh } = require('../utils/helpers');
const { cobrar, textoSinSaldo } = require('../utils/auraCobro');
const { SOLO_ADMINS, SOLO_GRUPOS } = require('../data/avisos');
const { aviso, avisoPermiso } = require('../utils/helpers');

let MEMBER_PHRASES = [
  [
    'Número uno. Si esto fuera una cama, los demás te estarían mirando.',
    'Oro. Escribes más que nadie y encima con gracia. Hay que joderse.',
    'Aquí se viene a leerte a ti. El resto pone los stickers.',
    'Si mañana te callas, esto es un puto cementerio con notificaciones.',
    'Primer puesto. A los demás les dejas el premio a la simpatía, y tampoco.',
    'Tus tonterías se leen enteras. Las cosas serias de los demás, no.',
    'Arriba del todo. Desde ahí les ves la coronilla a todos.',
    'Tema que tocas, tema que se levanta.',
    'Oro. Escribes tú, y a los demás solo les queda poner «jajaja» y callarse.',
    'Oro. Cuélgatelo donde quieras, que a ti te queda bien hasta en pelotas.',
    'Número uno. A ti no te callan ni con la boca llena.',
    'Sueltas una burrada, te vas a cenar y al volver todavía se están pegando por ella.',
    'El trono es tuyo. Los demás, que hagan cola y en silencio.',
    'Oro. A tu lado los demás son teloneros, y ni han afinado.',
    'Primer puesto y sin hacer trampas. Llevo días buscándote una y nada.',
    'Pones un «buenos días» y hay quien se peina antes de contestar.',
    'Escribes tú y hay gente que se pone las gafas.',
    'Oro. Escribes hasta cagando, y se agradece, porque ahí es cuando mejor estás.',
    'Sueltas dos tonterías y el chat se enciende. Con tres habría que llamar a los bomberos.',
    'Si cobraras por mensaje, ya nos estarías escribiendo desde un yate.',
    'En cabeza. Aquí hay gente con pareja que te da las buenas noches a ti antes.',
    'Hablas tú y resucita gente que ya dábamos por muerta.',
    'Oro. Ni los admins mandan tanto, y mira que les gusta mandar.',
    'Número uno. Tatúatelo en una nalga, que quien te la vea sepa con quién está.',
    'Este sitio es tuyo. Los demás mean donde tú les dejas.',
    'Nadie te gana a mensajes y nadie te gana a gracia. Lo segundo es lo que de verdad jode.',
    'Te callas una tarde y alguien pregunta si te has muerto.',
    'Conviertes un «jaja» en tres horas de conversación. Eso es un puto don.',
    'Te lee hasta quien jura que te tiene en silencio.',
    'Primer puesto. Si pides un minuto de silencio, te dan dos.',
  ],
  [
    'Plata. Con el oro te mirarían mal. Así solo te envidian un poco.',
    'Te quedas la plata. Con todo lo que has contado, aquí ya te sabemos hasta la talla.',
    'Plata, y con más gracia tú que la ceremonia entera.',
    'Escribes mucho y todavía quieren más. Así se gana una plata.',
    'Cuando hablas tú, la gente deja lo que estaba haciendo. Y había gente follando.',
    'Tienes la plata y un carisma de oro. El ranking es un poco gilipoyas, no te lo tomes a mal.',
    'Puesto dos. Quien tarda tres días en contestarle a su madre te contesta a ti en dos segundos.',
    'Plata. Con la mitad de lo que sueltas tú, otros se montan un podcast.',
    'Medalla de plata. Empéñala y te pagas una noche de las que luego se niegan.',
    'Te lo digo bajito, con la plata puesta: hay quien te lee con una sola mano.',
    'A ti se te cita con nombre y apellidos, como a los clásicos y a los morosos. Plata.',
    'Cada mensaje que mandas tú vale por tres de los de abajo.',
    'Sueltas una de las tuyas y hay quien escupe el café encima del móvil.',
    'Medalla de plata. Muérdela para la foto y pon cara de que no te importa.',
    'Si el grupo fuera un bar, a ti te pondrían la copa sin preguntar y echarían el cierre contigo dentro.',
    'Sale tu nombre y ya se están riendo, sin leerte. Plata.',
    'Segundo puesto con fans. Hay gente que abre el chat solo para ver qué has dicho tú.',
    'Caes bien hasta cuando insultas. Sobre todo cuando insultas. Plata.',
    'Plata. Pones un emoji y ya hay tres teorías.',
    'Plata. Los de abajo te copian. Se les nota y no les sale.',
    'Cuando arrancas tú un tema, no hay Dios que lo pare.',
    'Segundo puesto. El día que vayas en serio, el oro te lo traen a la cama con el desayuno.',
    'Plata. Cuando te animas tú, hay que ir a por el cargador.',
    'Se te nota que el oro te la suda. Qué clase, y qué plata.',
    'Segundo puesto. Cuentas las cosas tan bien que hasta tus mentiras se agradecen.',
    'Plata. Discutir contigo es perder la discusión y acabar riéndose.',
    'Segundo lugar en el ranking. En las fantasías de esta gente, ni te cuento.',
    'Plata. No sé qué les das, pero vuelven ya con el pantalón desabrochado.',
    'Plata. Escribes tú y se cancelan planes.',
    'Plata, y bien puesta. A ti te queda bien hasta perder.',
  ],
  [
    'Bronce. En la playa se paga por tenerlo y a ti te lo dan por hablar.',
    'Podio. No escribes más que nadie, pero cuando escribes se nota que has llegado.',
    'Podio. Hay quien lleva años aquí y ese sitio solo lo ha visto contigo encima.',
    'Escribes poco para lo bien que lo haces. Más, coño.',
    'En el podio, y encima caes bien. Las dos cosas a la vez dan asco.',
    'Los tríos siempre mejoran contigo dentro. Bronce.',
    'Tercer puesto. Llegas tú y la gente se sienta recta.',
    'Dices dos palabras y alguien se está aguantando la risa en una reunión. Bronce.',
    'Tercer escalón. Hay privados hablando de ti, y en más de uno ya van sin ropa.',
    'Te has metido en el podio sin llamar y sin pantalones. Así me gusta.',
    'Bronce. A ti nadie te deja en visto, y mira que aquí hay costumbre.',
    'Bronce en mensajes y oro haciendo reír. El marcador mide mal.',
    'Podio. En ese escalón cabe más gente, y ya se te están arrimando.',
    'Tercer puesto. Entras a una conversación a medias y acabas siendo la conversación.',
    'Bronce bien ganado. Cuélgalo encima de la cama, que ahí impresiona.',
    'Escribes como se besa bien: sin prisa y sin avisar.',
    'Bronce. Tienes más tirón con veinte mensajes que otros con doscientos.',
    'Bronce. De la mitad de los líos de aquí tienes la culpa, y de la otra mitad, la captura.',
    'Podio y sin hacerle la pelota a nadie. Aquí hay lenguas gastadas que no llegan ni al décimo.',
    'Bronce. Llegas tarde a los temas y aun así te quedas con el mejor chiste.',
    'Tercer puesto en mensajes y primera opción para irse de copas.',
    'Podio. Con lo que sueltas tú en un día otros tienen para un mes de estados.',
    'Puesto tres. En los chistes la gracia llega a la tercera, y contigo también.',
    'Bronce. No te esfuerces mucho más, que das miedo.',
    'Tercera plaza. Entras y alguien escribe «ya estabas tardando».',
    'Tienes la gracia justa: toda. Bronce.',
    'En el podio por méritos tuyos. El enchufe se lo dejamos a los admins.',
    'Tus borderías se recuerdan más que los cumpleaños. Bronce.',
    'Bronce. Escribes «yo no digo nada» y todos saben que ahora viene lo bueno.',
    'Bronce. Te lo cuelgas al cuello y ya hay quien quiere quitártelo con los dientes.',
  ],
];

let ADMIN_PHRASES = [
  [
    'La placa y el oro. Solo te falta que te abaniquen.',
    'Admin y número uno. Te tienen miedo y ganas a partes iguales.',
    'Primer puesto con placa. Aquí no se mueve un sticker sin que lo sepas.',
    'Si algún día te vas, este grupo se queda mudo y sin ley a la vez.',
    'La placa te la dieron. El primer puesto te lo has follado tú.',
    'Mandas tú y encima das ejemplo, que es lo que más jode a los de abajo.',
    'Admin número uno. Cuando dices algo en serio, el chat deja de hacer el gilipoyas en el acto.',
    'Escribes tú y se borran dos mensajes ajenos, por si acaso.',
    'Tienes el botón de expulsar y lo acaricias. Se nota y funciona.',
    'Mandas con una mano y escribes con la otra. No quiero saber con qué te rascas.',
    'Este grupo tiene unas normas, y son las que a ti te salen de los cojones.',
    'Primer puesto. Lo de tu placa es por si alguien no se había enterado de quién manda.',
    'Quien diga que los admins no hacen nada, que te mire a ti y se calle la puta boca.',
    'Oro con placa. Te ascenderían, pero por encima solo estoy yo.',
    'Admin, y quien más habla. Juzgas, sentencias y haces el resumen.',
    'Con esa placa y esa lengua, ya te han pedido de todo menos matrimonio.',
    'Te ríen las gracias de verdad, y eso que podrían hacerlo por miedo.',
    'Pones orden con una frase y montas el lío con la siguiente. Contigo no se aburre nadie.',
    'Tienes la placa, el oro y la última palabra. Deja algo para los demás.',
    'Admin de guardia y número uno del ranking. Hasta tu ausencia impone, y todavía no la hemos visto.',
    'Oro y placa. Has conseguido que esta gente lea un aviso entero.',
    'Admin en la cima. Te tratan de tú porque les dejas.',
    'Primer puesto y placa. Tú disparas más mensajes que nadie, y encima con permiso de armas.',
    'Hasta la gente que expulsas te echa de menos.',
    'Tienes poder sobre todo el chat, y el chat encantado. Eso no lo consigue ni un político.',
    'Moderas sin que se note y animas sin que te lo pidan. Cobra, coño.',
    'Dices «ya vale» y vale.',
    'Admin en lo alto. Tienes el grupo donde lo quieres: de rodillas y riéndose.',
    'Más poder que tú solo tiene quien da la clave del wifi. Oro con placa.',
    'Oro, placa y una paciencia de cojones. El día que revientes quiero primera fila.',
  ],
  [
    'Contigo no se discute. Se pide hora.',
    'Puesto dos y admin. Cuando hay lío te buscan a ti. Y cuando no lo hay, te lo inventas.',
    'Tienes el cargo, el respeto y la plata. El oro, cuando te apetezca.',
    'Admin número dos. Dices «fuera» al aire y se despiden tres.',
    'Moderas tan bien que le dices a alguien que se calle y te da las gracias.',
    'Segundo puesto con placa. Tú mandas mensajes y mandas a la mierda, y las dos cosas las bordas.',
    'Cuando hablas tú, se acaba el cachondeo y nadie se queja. Plata con placa.',
    'Admin y plata. El cargo te sienta como la lencería cara.',
    'Das más miedo tú con un «ok» que otros a gritos.',
    'Tienes la plata y las llaves de todo. Hasta para mear hay que llevarse bien contigo.',
    'En plata, y aun así quien cierra la puerta por las noches eres tú.',
    'Tú dices «a ver» y se endereza hasta quien estaba dormido.',
    'Plata y placa. Tú avisas una vez. La segunda no la ha visto nadie, y por algo será.',
    'Otros admins borran mensajes. Tú borras sonrisas. Plata.',
    'Medalla de plata con cargo. Si esto fuera una cárcel, el tabaco lo tendrías tú.',
    'Plata con placa. Sales en las pesadillas de unos y en las pajas de otros.',
    'Tu placa no la discute nadie. Tu gusto para los stickers, sí.',
    'Plata con cargo. A ti se te obedece por la placa y se te desobedece por el castigo.',
    'Te hacen caso sin que saques la placa. Si la sacas, se ponen firmes y algo más.',
    'Segundo puesto. Tienes el privado lleno de gente chivándose.',
    'Te hacen la pelota tres, y dos creen que no lo sabes.',
    'Admin y plata. Si un día escribes tus memorias, aquí se divorcian cuatro.',
    'Cuentas un chiste malo y se ríen todos. Eso es poder.',
    'Puesto dos con placa. Contigo hasta las amenazas suenan a invitación.',
    'Contigo delante, cualquier bronca acaba en un pulgar para arriba. Plata.',
    'Admin número dos. Por debajo te temen y por encima te vigilan.',
    'Segunda plaza y placa. Has leído aquí cosas que no se quitan ni con lejía, y sigues viniendo.',
    'Silencias tú a alguien y los demás le dan el pésame.',
    'Admin y plata. Cierras tú un tema y no lo abre ni un cerrajero.',
    'Admin en plata. Si hubiera elecciones, al otro candidato ya lo habrías expulsado tú.',
  ],
  [
    'Bronce con placa. Escribes poco, y cuando escribes alguien recoge sus cosas.',
    'Bronce y admin. Apareces y la gente esconde lo que estaba haciendo.',
    'Los admins que no salen en el podio están buscando una excusa. Tú, a lo tuyo.',
    'Echas las broncas con tanta gracia que hay quien repite. Bronce y cargo.',
    'Cuando escribes tú, hay quien lee el mensaje de pie.',
    'Admin y bronce. Te contestan con ganas y con cuidado, que es como hay que contestarte.',
    'Podio y cargo. Se te nota que disfrutas mandando, y eso pone.',
    'Bronce con placa. Un mensaje tuyo y medio grupo relee lo que ha puesto.',
    'Tercera plaza. Perdonas poco, y cuando perdonas te lo cobras.',
    'Bronce y admin. Eres la única persona con cargo que no llora por el grupo. Aún.',
    'Moderas sin ruido. La gente se entera de que le has borrado algo al día siguiente.',
    'Tercer escalón con placa. Tu «he dicho» va a misa.',
    'Podio con placa. Dejas que se expliquen, y con eso ya se hunden.',
    'Bronce y admin. Separas a los que se pelean cuando ya has cobrado la apuesta.',
    'Puesto tres con cargo. Das los avisos en minúscula y acojonan en mayúscula.',
    'Cuando entras tú, alguien se sube los pantalones.',
    'Podio y placa. Nunca dices «soy admin», y eso es lo que acojona.',
    'Das tú una opinión y medio grupo cambia la suya. Bronce con autoridad.',
    'Eres admin y te escriben por gusto. Lo normal con un admin es cagarse en sus muertos.',
    'Mandas poco, y menos mal, porque cuando mandas hay bajas.',
    'Te llaman cuando hay lío y repartes hostias sin mirar a quién. Eso es justicia.',
    'Admin en el podio. Con esa mano, los azotes los darías tú y harían cola.',
    'Tercer puesto con placa. Si echaras a la gente con las mismas ganas con que escribes, aquí quedábamos tú y yo.',
    'Escribes con cabeza y moderas con mala hostia. El orden perfecto.',
    'Podio con placa. Quien te llevó la contraria ahora solo escribe para felicitar cumpleaños.',
    'Bronce con placa. Echas a alguien y te quedas más a gusto que cagando.',
    'Admin en bronce. A otros les piden permiso. A ti te lo piden por favor.',
    'Admin en el podio. Lo ves todo, lo lees todo y te lo callas todo. De momento.',
    'Tú no levantas la voz. Levantas una ceja y llega el «perdón».',
    'Tercer puesto con cargo: lo justo de esfuerzo y todo el poder. Qué bien te lo montas.',
  ],
];

// ─── LA DISTANCIA REAL CON EL DE ARRIBA ──────────────────────────────────────
//
// Lo pidio el dueño. Las frases del podio decian «por poco» o «te falta un
// empujon» sin mirar cuantos mensajes separaban a nadie: podias ir segundo a
// dos mil del primero y leer que estabas a un paso. Ahora se mide el hueco con
// el de arriba (o, para el primero, con el de abajo) y se elige frase de
// cerca o de lejos. %G es ese hueco, ya escrito («*340 mensajes*»).
const DISTANCIA = {
  primeroJusto: [
    'Vas en cabeza por %G. Te están oliendo la nuca, y les gusta cómo huele.',
    'Arriba del todo, por %G. En tu medalla no pone por cuánto.',
    'Lideras por %G. Como estornudes, te lo quitan.',
    'Oro con %G de ventaja. Tú duerme con la medalla puesta y el móvil en la mano.',
    'Vas arriba por %G. Por menos margen que ese nació más de uno de aquí.',
    'En cabeza por %G. Detrás hay alguien escribiendo ahora mismo. Tú verás.',
    'Tienes %G de margen en lo alto. Es poco. Un orgasmo también dura poco y nadie lo devuelve.',
    'Número uno por %G. Te aprietan por detrás y tú como si nada.',
    'Te llevas el oro por %G. Quien quiera repetir el recuento, que lo haga. Sale lo mismo.',
    'En lo alto por %G. Tú ganas por poco y a ellos les duele mucho.',
  ],
  primeroHolgado: [
    'Le sacas %G a quien va detrás. Eso ya es abuso.',
    'Vas en cabeza con %G de ventaja. Detrás han dejado de contar y han empezado a rezar.',
    'Número uno por %G. Desde ahí arriba no se oye ni cómo te insultan.',
    'Le has metido %G a quien te sigue. Y sin vaselina.',
    'Tienes %G de foso alrededor del trono. Quien quiera tocártelo, que venga en bañador.',
    'Con %G de ventaja tú ya no compites: posas.',
    'Vas %G por delante de quien te sigue. Lo único que te ven es el culo, y no se quejan.',
    'Número uno, con %G de distancia sobre el resto. Podrías escribir con el culo y seguirías arriba.',
    'Llevas %G de ventaja. Si fuera una carrera, ya estarías en el hotel, y no a solas.',
    'En cabeza con %G de colchón. Te da tiempo a follar, ducharte y volver sin perder el puesto.',
  ],
  segundoCerca: [
    'Estás a %G del primer puesto. Con dos copas encima, eso lo escribes tú antes de la tercera.',
    'Plata, a %G del número uno. El oro lo tienes a tiro, así que dispara.',
    'Te quedan %G para pasar a quien va primero. Cuando se duerma, atacas.',
    'Plata a %G del oro. Eso te lo quitas en dos broncas y un cumpleaños.',
    'Estás a %G de quien va primero. Arrímate un poco más y os tienen que casar.',
    'Vas en plata, a %G. A quien lleva el oro ya le sudan las manos.',
    'Te separan %G del oro. Monta una bronca y contéstate tú, que todo suma.',
    'A %G del oro. Se lo estás respirando en la oreja.',
    'Vas en plata, a %G de mandar. Ve eligiendo a quién vas a mirar por encima del hombro.',
    'Tienes la plata, a %G. El trono ya está caliente, solo falta echar a quien lo calienta.',
  ],
  segundoLejos: [
    'Quien va primero te saca %G. Así tienes a alguien a quien amargarle la semana.',
    'Te quedas a %G del oro. Para pillarlo tendrías que dejar de follar, y no compensa.',
    'Segundo puesto, a %G del oro. Sin prisa, que con prisa se acaba antes y se disfruta menos.',
    'Te faltan %G para el primer puesto. El oro pesa y la plata pega con todo, princesa.',
    'Tienes la plata, a %G del oro. Cerca del poder y lejos de las responsabilidades.',
    'Medalla de plata a %G del número uno. Si un día le pasa algo, heredas tú. Ve pensando dónde estabas.',
    'A %G del primer puesto. Mejor para ti: a quien va en cabeza le caen todas las hostias.',
    'Te quedan %G hasta el oro. Ve pidiendo la cena, que esto va para largo.',
    'Estás a %G del primer puesto. Quien lo tiene ni te ve venir, y así es como se apuñala.',
    'Te sacan %G desde el primer puesto. Eso no lo recuperas hoy ni con un perro mordiéndote el culo.',
  ],
  terceroCerca: [
    'Estás a %G de la plata. La hueles desde ahí, y huele a ajeno.',
    'Tienes el bronce, a %G de la plata. Eso se arregla soltando un cotilleo.',
    'Te faltan %G para el segundo puesto. Dos burradas de las tuyas y la plata duerme contigo.',
    'Bronce, a %G de quien va arriba. Con estirar la mano ya le tocas algo.',
    'Te quedas a %G del segundo puesto. Eso te lo haces en la cola del pan.',
    'Bronce, y quien va arriba te saca %G. Dile que vaya haciendo las maletas.',
    'Estás a %G de la plata. Ponte detrás y empuja.',
    'Vas en bronce, a %G de la plata. A ti se te nota el hambre. A quien la lleva, el miedo.',
    'Te separan %G de la plata. Quien la lleva ya la está limpiando para dártela.',
    'Te quedan %G para la plata. Cuando la cojas, póntela y nada más, muñeca.',
  ],
  terceroLejos: [
    'Vas a %G de la plata y en el podio igual. El esfuerzo justo, como debe ser.',
    'Tienes el bronce, a %G de la plata. Arriba se matan y tú aquí, con los pies encima de la mesa.',
    'Te faltan %G para la plata. Que te espere despierta.',
    'Estás a %G de la plata. Escribes menos, y lo tuyo se nota el doble.',
    'Te quedas %G por detrás de la plata. Con el bronce te abres las cervezas, que para eso está.',
    'Tienes el bronce, y la plata a %G. Que suba a por ella quien tenga el culo inquieto. Tú has venido a que te lo miren, reina.',
    'Estás a %G de la plata. Podrías ir a por ella, y también podrías madrugar.',
    'Vas en bronce, a %G de la plata. Si alguien pregunta, la plata la perdiste apostando.',
    'Te sacan %G desde la plata. En una orgía nadie pregunta por el orden.',
    'Bronce a %G de quien va arriba. El bronce también brilla, y a ti con aceite ni te cuento.',
  ],
};

// Frases viejas del podio que dan por hecho una distancia. Las de «cerca» solo
// salen si de verdad estas cerca; las de dominio del primero, solo si va
// sobrado. El resto vale para cualquier hueco.
const SUENA_CERCA = /por poco|empuj|un escal[oó]n|a un puesto|falta un puesto|tenerlo todo|vacaciones|si aflojas|si faltas/i;
const SUENA_SOBRADO = /indiscutible|sin discusi|nadie te lo va a quitar|el resto compite|que descansen/i;

// Cerca = a menos de 15 mensajes o del 10 % de lo que lleva el de arriba.
function estaCerca(gap, arriba) {
  return gap <= Math.max(15, Math.round(arriba * 0.10));
}

const msgsTxt = (n) => `*${n}* ${n === 1 ? 'mensaje' : 'mensajes'}`;

// La frase con el hueco ya puesto. Con uno solo el verbo va en singular: «te
// queda *1* mensaje», no «te quedan *1* mensaje».
const conHueco = (f, gap) => (gap === 1 ? f.replace(/\bTe (queda|falta|separa|saca)n %G/g, 'Te $1 %G') : f)
  .replace(/%G/g, msgsTxt(gap));

// La línea de debajo de la frase: a cuánto está del puesto de al lado. Si la
// frase ya lo dice, no hay línea: «Plata a *59* mensajes del oro» y debajo «A
// *59* mensajes del primero» era lo mismo dos veces seguidas (26 dic).
const lineaDelHueco = (i, gap, frase = '') => {
  if (gap > 0 && frase.includes(msgsTxt(gap))) return '';
  if (gap === 0) return `_Empate con el ${i === 1 ? 'primero' : 'segundo'}._`;
  return i === 0 ? `_Le saca ${msgsTxt(gap)} al segundo._` : `_A ${msgsTxt(gap)} del ${i === 1 ? 'primero' : 'segundo'}._`;
};

// La frase de un puesto del podio, mirando el hueco real.
function fraseDelPodio(jid, i, admin, gap, arriba) {
  const cerca = estaCerca(gap, arriba);
  const clave = i === 0 ? (cerca ? 'primeroJusto' : 'primeroHolgado')
    : i === 1 ? (cerca ? 'segundoCerca' : 'segundoLejos')
    : (cerca ? 'terceroCerca' : 'terceroLejos');
  const viejas = (admin ? ADMIN_PHRASES[i] : MEMBER_PHRASES[i]).filter((f) => {
    if (i === 0) return cerca ? !SUENA_SOBRADO.test(f) : true;
    return cerca ? true : !SUENA_CERCA.test(f);
  });
  // Mitad y mitad: la distancia se dice siempre una vez, en la frase o en la
  // linea de abajo.
  // Con un empate no hay distancia que contar: «estás a *0* mensajes del oro».
  if (gap > 0 && (Math.random() < 0.5 || !viejas.length)) {
    return conHueco(pickFresh(DISTANCIA[clave], `${jid}|count|dist|${clave}`), gap);
  }
  return pickFresh(viejas, `${jid}|count|${i}|${admin ? 'a' : 'm'}|${cerca ? 'c' : 'l'}`);
}

// Fecha del ultimo reseteo, en formato corto. Se calcula a mano en vez de con
// toLocaleDateString porque el locale del servidor no es fiable y en la VPS
// salia en ingles.
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function fechaCorta(ms) {
  const d = new Date(ms);
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${dd} ${MESES[d.getMonth()]} ${d.getFullYear()}, ${hh}:${mm}`;
}

// Pie del ranking con el origen de los datos: sin esto, un ranking recien
// reseteado parece que el grupo lleva dos dias muerto.
async function pieDeReset(jid) {
  const ts = await getLastReset(jid).catch(() => null);
  if (!ts) return '\n\n_Contando desde el primer mensaje registrado._';
  // Math.max(0, ...) por si el reloj del servidor se movio hacia atras: sin el,
  // una marca "del futuro" imprimia "hace -1 dias".
  const dias = Math.max(0, Math.floor((Date.now() - ts) / 86400000));
  const desde = dias === 0 ? 'hoy' : dias === 1 ? 'ayer' : `hace ${dias} días`;
  return `\n\n_Último reset: ${fechaCorta(ts)} (${desde})._`;
}

// Ranking canónico compartido por el board y por "!count @user": solo miembros
// actuales (cruzado con sameUser para puentear LID↔teléfono), sin el owner
// principal (invisible en toda salida), ordenado de más a menos mensajes. Si no
// hay metadata (fetch falló), no se filtra por miembros para no vaciar el top.
function rankedUsers(users, groupMeta) {
  let out = soloMiembros(users, groupMeta);
  out = out.filter(u => !isMainOwner(u.jid, false, groupMeta));
  return out.slice().sort((a, b) => b.count - a.count);
}

async function cmdCount(sock, msg, groupMeta, args) {
  const jid = msg.key.remoteJid;

  if (!jid.endsWith('@g.us')) {
    return sock.sendMessage(jid, { text: aviso(SOLO_GRUPOS, jid, 'grupos') }, { quoted: msg });
  }

  // Solo admins y owner tier. Se cerró por pedido expreso: el ranking de
  // actividad expone el conteo de todo el grupo y no tiene por qué poder
  // sacarlo cualquiera. Resetearlo sigue siendo solo del owner (destructivo).
  const quien = getSender(msg);
  if (!isGroupAdmin(quien, msg.key.fromMe, groupMeta)) {
    return sock.sendMessage(jid, { text: aviso(SOLO_ADMINS, jid, 'admins') }, { quoted: msg });
  }

  // EL COBRO VA AQUI, DESPUES DEL PERMISO, y no en la tabla central.
  //
  // Estaba en COBRO_CENTRAL, que corre ANTES del comando: a un miembro se le
  // cobraban 25 y justo despues le llegaba el "solo los admins". Pagaba por un
  // rechazo. Y el catch del handler solo devuelve el aura cuando salta una
  // excepcion — un `return` no lo es, asi que ese aura no volvia.
  //
  // El orden correcto es permiso -> cobro -> ejecucion, y el unico sitio donde
  // se puede hacer es dentro del comando, que es quien conoce su propio gate.
  // Del owner principal no se contesta nada. Decir "no tiene mensajes
  // registrados" era señalarlo igual: es la única persona del grupo de la que
  // el bot da esa respuesta, así que preguntarlo dos veces bastaba para
  // deducirlo. El silencio no distingue al owner de un comando que no salió. Y
  // va antes de cobrar (27 dic): se cobraba y no se contestaba nada.
  const apuntado = getTarget(msg);
  if (apuntado && isMainOwner(apuntado, false, groupMeta)) return;

  const pago = await cobrar(jid, quien, 'count', { fromMe: msg.key.fromMe, groupMeta });
  if (!pago.ok) {
    return sock.sendMessage(jid, { text: textoSinSaldo('count', pago, jid) }, { quoted: msg });
  }

  // !count @mention — o RESPONDIENDO a un mensaje suyo, que es lo natural.
  //
  // Antes solo miraba `mentionedJid`, así que citar el mensaje de alguien y
  // escribir !count encima sacaba el ranking entero como si no hubieras
  // apuntado a nadie. Responder a un mensaje es la forma cómoda de señalar a
  // una persona en WhatsApp — no hay que buscarla en la lista de contactos — y
  // el resto del bot ya la acepta.
  //
  // `getTarget` resuelve las dos: la mención real (mentionedJid, la única
  // fiable, porque un "@numero" escrito a mano no cuadra con los LID de los
  // grupos modernos) y el autor del mensaje citado (contextInfo.participant).
  const mentioned = getTarget(msg);

  if (mentioned) {
    // Se calcula el puesto sobre EXACTAMENTE el mismo ranking que muestra el
    // board (!count): miembros actuales y sin el owner. Si no, el número de
    // puesto de "!count @user" no cuadraría con la tabla (contaría ex-miembros
    // y al owner en el orden).
    const sorted = rankedUsers(await getActiveUsers(jid, 1), groupMeta);
    // sameUser bridges LID↔phone: the mention may be a phone JID while the stored
    // key is the sender's @lid (or vice versa). A plain bareJid compare would miss
    // and wrongly report "0 mensajes" for an active member in a LID group.
    const rankIdx = sorted.findIndex(u => sameUser(u.jid, mentioned));
    const count = rankIdx >= 0 ? sorted[rankIdx].count : 0;
    const phone = mentioned.split('@')[0];
    const msgs = count === 1 ? '1 mensaje' : `${count} mensajes`;
    const rankStr = rankIdx >= 0 ? ` — puesto #${rankIdx + 1}` : '';
    // Y a cuanto esta del de arriba, que es lo que de verdad quiere saber
    // quien pregunta por alguien.
    const arriba = rankIdx > 0 ? sorted[rankIdx - 1] : null;
    const hueco = arriba ? arriba.count - count : 0;
    const huecoStr = !arriba ? '' : hueco === 0 ? `\n_Empate con el puesto #${rankIdx}._` : `\n_A ${msgsTxt(hueco)} del puesto #${rankIdx}._`;
    return sock.sendMessage(jid, {
      text: `@${phone} tiene *${msgs}* en este grupo${rankStr}.` + huecoStr + await pieDeReset(jid),
      mentions: [mentioned],
    }, { quoted: msg });
  }

  // !count — top 10 ranking
  const users = rankedUsers(await getActiveUsers(jid, 1), groupMeta);
  if (!users.length) {
    return sock.sendMessage(jid, { text: 'Aquí no hay ni un mensaje contado todavía.' }, { quoted: msg });
  }

  const top = users.slice(0, 10);
  const mentions = top.map(u => u.jid);
  let text = `*RANKING DE ACTIVIDAD*\n\n`;

  top.forEach((u, i) => {
    const phone = u.jid.split('@')[0];
    const msgs = u.count === 1 ? '1 mensaje' : `${u.count} mensajes`;
    const pos = `*${i + 1}.*`; // numeración clara y consistente del 1 al 10

    if (i < 3) {
      const admin = isAdmin(groupMeta?.participants, u.jid);
      // El hueco: el primero contra el segundo; el resto, contra el de arriba.
      const ref = i === 0 ? top[1] : top[i - 1];
      const gap = ref ? Math.abs(ref.count - u.count) : 0;
      const phrase = ref
        ? fraseDelPodio(jid, i, admin, gap, i === 0 ? u.count : ref.count)
        : pickFresh(admin ? ADMIN_PHRASES[i] : MEMBER_PHRASES[i], `${jid}|count|${i}|${admin ? 'a' : 'm'}`);
      const linea = ref ? lineaDelHueco(i, gap, phrase) : '';
      text += `${pos} *@${phone}* — ${msgs}\n`;
      text += `${phrase}\n${linea ? `${linea}\n` : ''}\n`;
    } else {
      text += `${pos} @${phone} — ${msgs}\n`;
    }
  });

  await sock.sendMessage(jid, { text: text.trimEnd() + await pieDeReset(jid), mentions }, { quoted: msg });
}

// !resetcount — owner only: clears message ranking for this group
async function cmdResetCount(sock, msg, groupMeta) {
  const jid = msg.key.remoteJid;
  const sender = getSender(msg);

  if (!isOwner(sender, msg.key.fromMe, groupMeta)) {
    return sock.sendMessage(jid, { text: avisoPermiso(jid, sender, groupMeta) }, { quoted: msg });
  }

  // En privado no hay grupo que resetear, así que se borra todo. Antes se
  // llamaba a resetCounts(null), que lanza a propósito para que un null
  // accidental no arrase con los datos: el owner recibía un error interno y el
  // mensaje de "reseteo global" era inalcanzable.
  const scope = jid.endsWith('@g.us') ? jid : null;
  if (scope) await resetCounts(scope);
  else await resetAllCounts();
  await sock.sendMessage(jid, {
    text: scope
      ? 'Contador de mensajes de este grupo reseteado.'
      : 'Contador de mensajes global reseteado (todos los grupos).',
  }, { quoted: msg });
}

module.exports = { cmdCount, cmdResetCount, MEMBER_PHRASES, ADMIN_PHRASES, DISTANCIA, estaCerca, fechaCorta, rankedUsers, fraseDelPodio, conHueco, lineaDelHueco };
