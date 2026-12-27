// ─── LO QUE DICE EL BOT CUANDO ALGO NO SE PUEDE ──────────────────────────────
//
// Eran setenta y cinco frases sueltas repartidas por veinte ficheros, y las
// cuatro mas usadas —"Solo en grupos.", "No tienes permiso para usar esto.",
// "Solo admins pueden usar este comando."— salian sesenta veces entre todas.
// Escritas asi, cada una en su sitio, pasan dos cosas: suenan a formulario de
// banco en un bot que insulta, y se desincronizan solas en cuanto alguien
// reescribe una y no las demas.
//
// EL TONO NO ES EL MISMO PARA TODAS, Y ESO ES LO QUE MAS IMPORTA AQUI.
//
// Depende de QUIEN las lee, no de lo que dicen:
//
//   · SOLO_GRUPOS solo puede verlo el tier owner. Desde que el privado del bot
//     esta cerrado (ver ownerEnPrivado), a nadie mas le llega una respuesta
//     escribiendo por privado. Meterle ahi un insulto seria insultar al dueño
//     cada vez que se equivoca de chat. Van secas y cortas.
//
//   · SIN_PERMISO, SOLO_ADMINS y A_TI_MISMO se leen EN EL GRUPO, delante de
//     todos. Ahi el bot es el que es.
//
// Todas dicen lo mismo que decian: lo que no se puede y, cuando hace falta,
// donde si. Un aviso que solo insulta y no informa es peor que el aburrido.
'use strict';

// Se ha escrito al privado del bot un comando que necesita grupo. Lo lee el
// owner tier y nadie mas: seco, corto y sin sangre.
const SOLO_GRUPOS = [
  'Eso en el grupo. Aquí solo estamos tú y yo, y yo no me lo hago a mí mismo.',
  'Esto en privado es hacerte una paja. En el grupo, al menos, participan.',
  'Aquí no. Humillar a alguien sin testigos es tirar el dinero.',
  'Lo de los grupos se hace en los grupos. Aquí, como mucho, me cuentas tu día.',
  'Aquí solo te leo yo, y yo no me chivo. Para que corra la voz, al grupo.',
  'El grupo es donde se cobra, se roba y se llora. Esto es la sala de espera.',
  'Al grupo con eso. Aquí ni te hacen capturas ni te montan un drama.',
  'Eso es de grupo. Aquí lo más fuerte que puede pasar es que me pongas un corazón.',
  'Aquí no. Si nadie del grupo va a acabar llorando, ¿para qué lo quieres?',
  'Tus víctimas están en el grupo. Aquí solo quedo yo, y no me dejo.',
  'Aquí no hay a quién apuntar. El grupo está lleno de candidatos.',
  'Por privado no sale. En el grupo sale, y encima duele.',
  'Lo que se hace a solas se limpia con un kleenex. Esto se hace en el grupo.',
  'Eso pide grupo. Conmigo a solas solo puedes hablar, y tampoco mucho.',
  'Llévalo al grupo. Aquí quedas siempre en primer puesto: no hay nadie más.',
  'Este chat es para lo que no se dice delante de todos. Eso sí se dice: al grupo.',
  'Las fichas, los robos y las broncas están en el grupo. Aquí no se juega.',
  'Sal al grupo con eso. En privado le das y le das, y no se corre nadie.',
  'Eso es de grupo. Aquí no tengo a quién enseñárselo.',
  'En el grupo tienes dónde elegir. Aquí solo quedo yo, y no se me levanta.',
  'En el grupo, que es donde aplauden. Aquí, a lo sumo, un visto.',
  'La mesa está montada en el grupo. Aquí no hay partida.',
  'Lo que no se ve no cuenta, y en privado no se ve. Al grupo.',
  'Para eso hacen falta más de dos, y aquí no llegamos ni a trío. Al grupo.',
  'En el grupo funciona. Aquí le estás mandando una foto en pelotas a la pared.',
  'Eso es de grupo. Aquí tienes toda mi atención y a nadie a quien joder.',
  'Hazlo en el grupo. Aquí no se entera ni el vecino del quinto.',
  'Esto en privado no luce. En el grupo, sí.',
  'Al grupo, que hay carne fresca. Aquí no queda ni el hueso.',
  'Al grupo, que ahí se lía parda. Aquí no se lía ni un cigarro.',
];

// LO MISMO UN ESCALON MAS ARRIBA: salta cuando un miembro toca algo del tier de
// owner. La cabecera dice "Solo admins superiores" y no "solo el dueño", que es
// como lo llama el menu: nombrar a un dueño en un aviso que lee todo el grupo
// es señalar a una persona, y eso no lo hace el bot en ningun sitio.
const SIN_PERMISO = [
  'Eso es de otro nivel. Al tuyo solo llegan la humedad y las cucarachas.',
  'Eso es de quien paga la fiesta. Tú, comemierda, solo vienes a limpiar las vomitonas.',
  'Ese permiso lo tiene quien decide. Tú no decides ni cuándo te limpias el culo.',
  'Te falta rango y te sobra cara. Con la que te sobra se forra un sofá.',
  'Eso lo tocan los de arriba. Tú, si acaso, les sujetas el papel mientras cagan.',
  'Ni rezando de rodillas. Y de rodillas ya veo que te manejas.',
  'Te has intentado colar delante de todos y se te ha caído el pantalón.',
  'No, gilipoyas. Eso está tan arriba que desde donde estás ni me ves los huevos.',
  'Ese permiso es para gente de fiar. Tu madre cuenta los billetes cuando te vas.',
  'Te dejan entrar en casa y ya preguntas por la caja fuerte. Al felpudo.',
  'Ni con diez copas encima te dejaría tocar eso, pequeña.',
  'Se te ha subido el grupo a la cabeza, y mira que había sitio.',
  'A ti no te fían ni una barra de pan, y vienes a por las llaves de todo.',
  'Por encima de ti hay mucha gente. Por debajo, solo lo que pisas.',
  'Eso se lo dejan a gente seria. A ti no te dejan ni el mechero.',
  'Eso es para quien vale algo, y tú no vales ni lo que cuesta mandarte a la mierda.',
];

// El mismo aviso cuando quien lo toca SÍ es admin. Estas le echan en cara el
// rango que tiene y que no le alcanza; a un miembro sin rango le estarían
// llamando admin delante de todos, que es mentira. Quien llama elige el pool
// mirando al que escribe (avisoPermiso en helpers).
const SIN_PERMISO_ADMIN = [
  'Ser admin no te hace importante, imbécil. Te hace útil, y ni eso cumples.',
  'Te han dado una escoba y te crees con las llaves del piso. Barre.',
  'Te queda grande hasta lo de admin, que es poner normas y echar pesados.',
  'Te hicieron admin y te has corrido del gusto. Límpiate, que aquí mando yo.',
  'Te dan admin y ya vienes a por los botones gordos, con esos deditos.',
  'Tienes rango y sigues sin ser nadie. Hace falta ser muy mierda para conseguirlo.',
  'Tienes la placa de admin de juguete. Coge la pistola de agua y vete a patrullar.',
  'Creías que con el rango venía todo incluido. Te ha tocado media pensión.',
  'Vas de jefe y el rango te lo han dejado para carnaval. Devuélvelo limpio.',
  'Eres admin de adorno, como el bidé: todos saben que está y nadie lo usa.',
  'Tu rango da para borrar stickers, gilipoyas. Esto queda muy por encima.',
  'Esto no te viene con el rango. Con el rango te vienen los marrones y las quejas.',
  'Ni siendo admin puedes. Ni siendo admin dos veces.',
  'Eres admin de la última fila, y los de delante se limpian el culo con tus avisos.',
  'Para esto no basta con ser admin. Ni con lamerme el culo, pero tú sigue.',
  'Te han hecho admin y sigues oliendo a miembro raso.',
  'Te dieron admin de milagro, comemierda, y ya quieres el segundo milagro.',
  'Tu cargo sirve para mandar callar, subnormal, y aquí te mandan callar a ti.',
  'Eres admin de guardería. Tu poder acaba donde empieza la siesta.',
  'Esto es la mesa de los mayores. La tuya tiene mantel de papel y pajitas.',
  'Tu rango no te convierte en alguien, solo te da botones. Y ni esos sabes usar.',
  'Un admin, aquí, es un becario con corbata. Tú, además, sin corbata.',
  'Con tu rango te mando a por tabaco. A esto, no.',
  'Con rango o sin él, das la misma puta pena. Y esto no es para ti, reina.',
];

// UN MIEMBRO ACABA DE TOCAR UN COMANDO DE ADMIN, Y LO HA VISTO EL GRUPO.
//
// El aviso va en dos partes: una cabecera fija que DICE de quien es el comando,
// y debajo el remate. Antes la etiqueta iba dentro de cada frase —"De admins."
// mas un empujoncito— y eso costaba las dos cosas: media frase se gastaba en
// repetir lo mismo, y quien lo leia con prisa se quedaba en el empujoncito sin
// enterarse de por que no habia funcionado.
//
// Partido, la cabecera informa siempre y el remate puede dedicarse entero a lo
// suyo. Es el mismo arreglo que en !r con `Aviso:`, y por el mismo motivo.
//
// EL ATAQUE VA AL RANGO, no a la persona. No es "eres tonto", que no dice nada:
// es que llevas aqui el mismo tiempo que ellos y sigues sin ser admin, que nadie
// va a proponer tu nombre, que el comando no ha fallado — te ha reconocido y
// por eso no hace nada. Eso escuece mas que un insulto porque es verificable.
//
// EL TONO QUE LE MOLA AL DUEÑO (20 oct): la que sube a los admins y deja abajo
// a quien lo intenta. «Te dejan escribir aquí de milagro. Mandar, ni en tus
// putos sueños mojados.» Las demás se quedan; si entra una nueva, que vaya así.
const SOLO_ADMINS = [
  'Nadie te ha hecho admin en todo este tiempo porque eres un puto cero a la izquierda.',
  'Tú no mandas ni en tu puta casa, comemierda, y vienes a mandar aquí.',
  '¿Tú admin? Antes le dan el rango a una rata con sarna que a ti, pequeña.',
  'Los admins están cenando y tú metes la mano en el plato. Al suelo, con el perro.',
  'Tu único cargo aquí es el de chupapoyas oficial, y ese sí te lo ganaste.',
  'No eres admin, y no por falta de sitio: por exceso de gilipoyas.',
  'Sin rango no tocas nada. Bueno, sí: las palmas, cuando pasa un admin.',
  'Ni chupándole la polla a cada admin te darían el rango, y seguro que lo has pensado.',
  'Has intentado mandar sin rango. Eso es follar sin quitarse los pantalones.',
  'Tú no eres admin. Eres el puto felpudo donde los admins se limpian los pies.',
  'Querías mandar. Los admins mandan, tú haces cola para el baño.',
  'El rango no te lo dan ni por pena, y mira que la das a paladas.',
  'Los admins deciden quién se queda. Tú decides si lo lees de pie o cagando.',
  'Te soporto como a una diarrea, y a una diarrea no se la hace admin.',
  'Eres miembro raso porque nadie se fía de ti ni para sujetar el puto móvil.',
  'Te dejan escribir aquí de milagro. Mandar, ni en tus putos sueños mojados.',
  'A ti no te hacen admin ni aunque te mueras y lo pidan en tu funeral.',
  'Te has creído admin un segundo. Habrá sido tu mejor polvo en años.',
  'He mirado la lista de admins dos veces. La segunda, por reírme.',
  'Aquí manda quien tiene rango. Tú manda audios, que tampoco los escucha nadie.',
  '¿Mandar tú? Si no te contesta ni tu puta madre al primer mensaje.',
  'Lo de mandar te lo metes por el culo, que es donde te cabe el rango que tienes.',
  'El botón es de los admins. Tú, a tocarte lo tuyo, que práctica tienes.',
  'Para admin hay que abrir la boca y que salga algo. A ti te salen eructos.',
  'Para admin no das. Para que se rían los admins, de puta madre.',
  'Un admin te calla con un dedo. Tú no callas ni a tu estómago.',
  'Ni lamiendo culos llegas a admin, y mira que tienes la lengua entrenada.',
  'No eres admin ni lo vas a ser. Haz el duelo rapidito, que molesta.',
  'Tocar lo de los admins es lo más cerca que vas a estar de tocar a alguien.',
  'Das órdenes sin rango y los admins se parten el culo contigo. Sigue, que es gratis.',
  'Para mandar hay que dar miedo o dar ejemplo. Tú das asco.',
  'Aquí el rango se gana, y tú no has ganado ni una puta discusión en tu vida.',
  'Has llamado a la puerta de los admins. Se han hecho los dormidos.',
  'Eso es cosa de admins. Lo tuyo es hacer bulto en la lista de participantes.',
  'Puedes llorarles a los admins por privado. Se lo enseñan unos a otros.',
  'Pintas menos que los que se piraron del grupo y vienes a dar órdenes de mierda.',
  'No tienes rango, NPC de mierda. Tienes un móvil y la cara dura de intentarlo.',
  'Para esto hace falta rango, y te falta eso, cerebro y un puto amigo en el grupo.',
  'Te dejan estar. No confundas que te dejen estar con que te quieran.',
  'Con ganas no se manda. Con ganas se mea, y para eso tienes el baño.',
];

// Se ha puesto a si mismo de objetivo. Se lee en el grupo.
const A_TI_MISMO = [
  'Te eliges a ti. Ni enemigos has sabido hacer.',
  'Contra ti no. Ya te hizo tu madre y mira cómo quedó la cosa.',
  'A ti no. Métete con alguien que te conteste, si es que alguien te habla, pequeña.',
  'Elige a otra persona. Alguna quedará que no te haya bloqueado.',
  'Eso es cosa de dos. Tú y tu mano no contáis.',
  'No. Ni yo quiero ver cómo te haces una paja delante del espejo.',
  'Contra ti no. Bastante tienes con aguantarte las veinticuatro horas.',
  'Ponerte de objetivo a ti. Esto en el psicólogo son tres sesiones.',
  'No se puede. Ni para darte por culo a ti te bastas.',
  'Tú contra ti. Pierdes igual.',
  'Elige a otra persona. A ti ya te conoces, y sabes que no vales una mierda.',
  'Si tanto te odias, ponte a la cola. Somos muchos y hemos llegado antes.',
  'Deja de mirarte el ombligo, que de ahí para abajo tampoco hay nada que ver.',
  'Dispararte en el pie ya lo haces hablando. Elige a otra persona.',
  'No te lo vas a hacer a ti. Ni aunque te lo merezcas, que te lo mereces de cojones.',
  'Te has apuntado a ti. Con esa puntería no me extraña cómo dejas el váter.',
  'Contigo no se juega. Bastante te la juegas tú en cuanto hablas, mi niña.',
  '¿Contigo? Eso se hace en el baño y con el pestillo echado.',
  'A ti no. No me gusta pegar a quien ya viene así de casa.',
  'Los dos papeles los haces tú. Se nota que al casting no vino nadie más.',
  'No se puede. Y gracias, porque ganarías y no habría quien te aguantara.',
  'Un poco de amor propio, y no digo del que te das en la ducha.',
  'Te has elegido a ti. Alguna vez tenía que elegirte alguien.',
  'Contigo no salen dos bandos. Sale medio, y desertando.',
  'Eres la única persona que no te ha dicho que no, y aun así no te sale.',
  'Menciona a otra persona. A ti no te quiero ni para insultarte.',
  'Eso va para otra persona. Tú ya te jodes sin ayuda.',
  'Contra ti no. Si quieres que te duela, relee lo que escribes.',
  'Te quieres dar caña a ti. Normal: eres lo único que se deja tocar por ti.',
  'A ti no. Ya te dio la vida lo tuyo, y se quedó a gusto.',
];

// Alguien le ha lanzado al BOT un comando que va contra otra persona: casi
// siempre porque ha respondido a un mensaje del bot en vez de al de quien
// queria. Lo pidio el dueño: que el bot no se insulte ni se robe a si mismo,
// y que en vez de eso se le ataque la inteligencia al que no sabe mencionar.
// Van detras de su @. En baraja: salen todas antes de repetir ninguna.
//
// CLARAS Y A LA CABEZA (dueño, 20 oct): «no son lo suficientemente claras ni
// hacen ataques directos; ni atacan la inteligencia de forma directa ni
// vulgar». Cada frase dice lo que ha hecho y le da en la inteligencia sin
// rodeos. Responder al mensaje del bot y mencionarlo son dos despistes
// distintos, y por eso dos pools: «has respondido al bot» a quien lo ha
// mencionado no se entiende. «A mí no, retrasado de mierda» es del dueño y
// se queda tal cual.
const AL_BOT = [
  'A mí no, retrasado de mierda. Menciona a quien querías, si te acuerdas de quién era.',
  'Has respondido a un mensaje del bot, gilipoyas. Responde al de la persona.',
  'Le has respondido al bot, pedazo de imbécil. El comando es para una persona, no para mí.',
  'Respondes a mi mensaje para darle a otra persona. Así de mierda te funciona la cabeza.',
  'Con todo el chat para elegir, has respondido al mío. Subnormal con puntería.',
  'Has respondido a mi mensaje. El cerebro lo llevas de adorno, y ni combina.',
  'Me has respondido a mí. La persona está en otro mensaje y tu cerebro, en otro planeta.',
  'El mensaje al que respondes es mío, imbécil. Ni leer de quién es te da el cerebro.',
  'Respondiste al bot, anormal. Hasta el comando sabe que no iba para mí, y tú no.',
  'Responder al mensaje equivocado es de subnormal. Tú has respondido al bot: de premio.',
  'Tu cerebro de mierda le ha respondido al bot. Responde a la persona que querías.',
  'Has respondido al bot. Con otra neurona lo ves, pero ya tenías las dos ocupadas.',
  'A mi mensaje no, subnormal: responde al de la persona. Ni eso te entra en la puta cabeza.',
  'Respondes al bot sin mencionar a nadie, idiota. ¿A quién le querías dar, al aire?',
  'Me has respondido a mí, que soy el bot. Tienes el puto cerebro apagado, pequeña.',
];

// El mismo aviso cuando lo que ha hecho es MENCIONAR al bot.
const AL_BOT_MENCION = [
  'Has mencionado al bot, subnormal. Menciona a la persona, que no tiene ciencia.',
  'La mención era para otra persona y me la has hecho a mí. Tienes el cerebro de mierda.',
  'Un grupo entero para mencionar y me mencionas a mí. Imbécil hasta para elegir.',
  'Mencionas al bot para darle a otra persona. Esa puta neurona tuya no da para más.',
  'Has puesto mi nombre en la mención, gilipoyas. Al bot no se le tiran comandos.',
  'Solo tenías que mencionar a alguien, anormal, y vas y mencionas al puto bot.',
  'Me mencionas a mí, que soy el bot. Ni el nombre de quien querías te cabe en el cerebro.',
  'Has mencionado al bot. Con medio cerebro habrías elegido bien, y ni medio tienes.',
  'A mí no me menciones, imbécil de mierda. Menciona a quien querías darle.',
  'Mención equivocada. El cerebro te lo dieron de muestra y no volviste a por el bueno.',
];

// El objetivo es un admin y quien lo intenta no llega. Se lee en el grupo, y
// delante del propio admin, que es la mitad de la gracia.
const CONTRA_UN_ADMIN = [
  'A un admin no, gilipoyas. Métete con alguien que no te pueda partir la cara.',
  'A un admin no le callas tú. Cuéntale tu vida, que eso deja mudo a cualquiera.',
  'Cerrarle la boca a un admin no puedes, cabrón. Te toca tragarte lo que diga.',
  'Sois dos admins y ya os queréis mutear. Así empieza el amor.',
  'Querías callarle y ahora tiene el doble de ganas de escribir. Enhorabuena.',
  'Es admin, igual que tú. Igual de inútil y con los mismos botones.',
  'Entre admins no os muteáis. Os criticáis por privado, como toda la vida.',
  'Quieres mutear a otro admin. Pelead en privado y grabadlo, que lo quiero ver.',
  'Callar a otro admin no te sale, subnormal. Le das y te sigue escribiendo en la cara.',
  'Mismo rango, mismo botón, cero efecto. Te has quedado con el dedo en el culo.',
  'Mutear a otro admin no se puede. Callarte tú, sí, y sale gratis.',
  'Tenéis el mismo rango. Si queréis mediros algo, en el baño y con regla.',
  'Contra otro admin no hay mute, cara de culo. Te lo comes con patatas como el resto.',
  'No os hago de árbitro. Si queréis daros por culo, por privado y con condón.',
  'Los admins no se callan entre sí, basura. Si no os aguantáis, os jodéis los dos.',
  'Tu cargo contra el suyo: empate a nada. Normal, con esos cargos.',
  'Ese mute no entra. Y si entrara, te quedabas sin nadie con quien discutir.',
  'Ese mute rebota, y te da en toda tu cara de gilipoyas.',
  'Estáis al mismo nivel. A ti ya se te ve de puntillas.',
  'Le has tirado el mute a otro admin, pedazo de mierda. No entra, y ahora te tiene fichado.',
  'Golpe de estado entre admins. Ha fallado, y yo de ti no le daba la espalda.',
  'Tu rango llega hasta donde empieza el suyo. El resto del camino, de rodillas.',
  'Un admin contra otro. Yo me descojono, y tú te quedas sin mute y sin cara.',
  'Mute denegado. Díselo a la cara, cobarde, que para eso la tienes tan dura.',
  'Callar a un admin no puedes. Caerle mal, sí, y eso ya lo tienes hecho.',
  'A un admin no le tocas ni un pelo, mierdecilla. Ni con el botón ni sin él.',
  'Con un admin no, payaso. Elige a alguien de tu nivel: el suelo.',
  'Le tienes ganas a un admin y no puedes hacerle nada. Te lo comes, y bien comido.',
  'A un admin no lo callas con el dedo. Métetelo donde te quepa y sigue leyendo.',
  'Tu mute contra un admin ha sido un pedo: mucho ruido y peor olor.',
];

// Se ha metido en un duelo de otros dos. Se lee en el grupo.
const DUELO_AJENO = [
  'A ti no te han llamado, metomentodo de mierda. Aparta.',
  'No es tu puta pelea. Nadie quiere pegarse contigo ni por aburrimiento.',
  'A ti no te han retado. Te han visto en la lista y han pasado de largo.',
  'Ese duelo no es tuyo, garrapata. Despégate del culo ajeno y lárgate.',
  'Ese duelo no es tuyo. A la cola de los que no ha retado nadie, que es larga.',
  'Es de otros dos. Tú a mirar, que de eso sabes: te lo ha dado el porno.',
  'No te toca. Consíguete un enemigo propio, que ni para eso das.',
  'Querías meterte en medio. En medio solo hay hostias de los dos lados.',
  'No te han invitado, y aun así vienes a dar por culo.',
  'Este duelo no es tuyo. Quita, que tapas.',
  'Ese lo pelean ellos. Tú recoge los dientes al terminar.',
  'Ese reto lleva dos nombres. El tuyo no lo han dicho ni por error.',
  'Apártate, que te va a caer una hostia que no era para ti.',
  'Ese reto no era para ti, parásito. A ti no te reta nadie porque no hay nada que ganarte.',
  'Ese reto no era para ti. Casi nada de lo que suena en tu móvil es para ti.',
  'Te cuelas en duelos ajenos como en las fotos: al fondo y con mala cara.',
  'Son dos y no eres ninguno. Cuenta otra vez, con los dedos si hace falta.',
  'A ti te toca mirar. Y sin tocarte, que hay gente delante.',
  'No es tuyo. Siéntate y mira cómo pelea gente con cojones.',
  'Fuera de ese duelo. Si buscas que te peguen, hay páginas para eso.',
  'Se resuelve sin ti, igual que todo en este grupo. Nadie te necesita para nada.',
  'Te cuelas en pelea ajena, cobarde, porque retar a alguien de frente te acojona.',
  'No te toca. Ni ese duelo ni nadie, por lo que veo.',
  'Ese duelo es de dos. Contigo serían tres, y tú sobras hasta en tu puta casa.',
  'Se van a partir la cara entre dos. El trío lo pides antes, y con más gracia.',
  'Esa aura no es tuya, buitre de mierda, y ese duelo tampoco.',
  'Con esos puños no aceptas un duelo ajeno. Abres un yogur, y con ayuda.',
  'Deja pelear a quien tiene con quién. Tú vete a pegarte con una puerta, y pierde.',
  'Contestas a retos que no son tuyos. Lo siguiente es saludar a los anuncios.',
  'Llegas a un duelo ajeno sin que nadie te espere, como a todas partes.',
];

// ESCRIBIO MAL UN COMANDO Y HAY QUE ADIVINARSELO.
//
// El aviso sigue diciendo cual era —esa parte si sirve— y debajo va el remate.
//
// LA PRIMERA VERSION DE ESTAS FRASES ERAN CLASES, no ataques: "aprenderte la
// palabra cuesta menos que volver a intentarlo", "toma la ayuda", "el teclado
// funciona, lo que falla esta antes". Eso es un consejo con tono de superioridad
// y no pica: quien lo lee se encoge de hombros. El remate va a la INCAPACIDAD,
// que es lo que acaba de quedar demostrado delante del grupo — no sabe escribir
// una palabra que tenia copiada ahi arriba.
//
// Solo sale cuando hay una sugerencia de verdad. Si lo escrito no se parece a
// nada, el bot se calla: reirse de alguien que quiza no estaba escribiendo un
// comando es reirse de uno mismo.
// ─── UN ADMIN ECHANDO GENTE EN MASA ─────────────────────────────────────────
//
// Se le acaba de quitar el rango por vaciar el grupo. El aviso sale DELANTE DE
// TODOS a proposito: cinco o mas personas acaban de desaparecer y el resto
// merece saber quien fue y que ya no puede seguir.
//
// Y va a por la persona, no a por el hecho. Quien hace esto no se equivoca: se
// viene arriba con el boton, y eso se cura enseñandoselo.
const PURGA_ADMIN = [
  // Ninguna dice CUANTOS: salta a la quinta, pero quien echa a veinte de golpe
  // cae con veinte, y un numero fijo mentiria.
  'Te ha dado por echar gente. A mí me ha dado por quitarte el admin.',
  'Has usado el admin para una pataleta de mierda. Pues ya no eres admin.',
  'Te has corrido echando gente y yo te he quitado el admin para limpiar.',
  'O te robaron la cuenta o eres así de imbécil. Sin admin en los dos casos.',
  'El grupo no es tuyo, cabrón. El admin tampoco, desde hace un segundo.',
  'Ser admin no era echar a quien te cayera mal. Ahora me caes mal tú a mí.',
  'A quien juega así con el botón no se le avisa: se le corta la luz.',
  'Te has creído Dios con un botón. Ahora eres un mortal con el dedo cansado.',
  'Le has cogido gusto a echar gente, pedazo de mierda, y se te ha acabado el juguete.',
  'Querías quedarte a solas en el grupo. Quédate a solas con tu cara, y sin admin.',
  'El poder te ha sentado como el tequila. Te he quitado el vaso.',
  'Echabas gente como quien caga. He contado y he tirado de la cadena contigo.',
  'Te dejan a cargo del grupo y lo devuelves con menos gente. Suelta el admin.',
  'Ahora eres miembro raso. Saluda a los que quedan, que te tienen ganas.',
  'Tanto echar me ha dado envidia. Ahí va lo mío: tu admin, a la mierda.',
  'Con tanto echar se te olvidó que a ti también te pueden joder. Lo he hecho yo.',
];

// COMANDO MAL ESCRITO. EL ESTANDAR, QUE LO PUSO EL DUEÑO:
//
//   «Deben ser hirientes y atacar siempre al intelecto —inteligencia,
//   capacidades, facultades de razonamiento basicas como TECHO para ese
//   individuo, es importante— de forma directa e hiriente. Puedes incluir
//   lenguaje vulgar tambien.»
//
// EL TECHO ES EL EJE, y es lo que separa este pool de un insulto cualquiera.
// No se trata de decir que ha fallado: se trata de decir que ESTO ES HASTA
// DONDE LLEGA. «Cinco putas letras y ahi esta tu techo» no habla del fallo,
// habla del limite de la persona — y de que manana va a ser el mismo.
//
//     ASI NO   La has roto igual, animal.            (insulto, sin techo)
//     ASI SI   Cinco putas letras y ahi esta tu techo. No da para mas esa cabeza.
//
// Lo vulgar esta permitido y se usa en cerca de la mitad, no en todas: si todas
// llevan taco, el taco deja de pegar y lo unico que queda es el ruido.
//
// Cada linea tiene que cumplir LAS DOS cosas. Un pase por la de abajo y la
// frase sobra, por antigua que sea — se tiraron 23 de golpe justo por esto:
//
//  · NO DESCRIBIR EL FALLO. «Estaba escrito y has puesto otra cosa» cuenta lo
//    que ya se ve. Lo que duele no es el fallo, es lo que el fallo dice de
//    quien lo comete.
//  · NO INSULTAR SIN APUNTAR. «La has roto igual, animal» es un insulto, pero
//    no toca la cabeza: vale para cualquier cosa que se haga mal.
//  · NO REMATAR EN SARCASMO. «Impresionante lo tuyo», «Enhorabuena», «Como
//    todo lo tuyo» son finales que se desinflan. El remate tiene que cerrar
//    mas fuerte que el principio.
//  · NO DAR CLASE. Si dice lo que deberia hacer la proxima vez, es un consejo
//    con tono de superioridad y no pica. La capa lo vigila.
//  · NO REPETIR LA CORRECCION. El mensaje sale asi:
//
//        *!anla* no existe. Era *!anal*.
//        <frase>
//
//    La correccion YA ESTA DADA arriba. Una frase que vuelve a decir «hay uno
//    parecido y no has dado con el» gasta su unica linea repitiendo el
//    renglon de encima. La capa tambien lo vigila.
//
// Las dos formas valen y las dos estan: la DIRECTA nombra la cabeza («te falta
// cabeza, y eso no se entrena») y la ABSTRACTA la señala sin nombrarla («te ha
// fallado lo de dentro», «lo que hay detras del dedo»). La abstracta no se
// puede medir con una lista de palabras, asi que la capa pide un SUELO de
// frases con marca explicita: si la mayoria la pierde, el pool se esta
// deslizando otra vez hacia describir.
const MAL_ESCRITO = [
  'Cada vez que escribes algo, tu cerebro pide que no le mencionen.',
  'Has escrito eso, lo has leído y le has dado a enviar. Tres fallos y un cerebro.',
  'Tu cerebro estaba en el baño cuando has escrito eso.',
  'Las dos neuronas que te quedan no se hablan, y mira lo que ha salido.',
  'Ahí dentro hay eco, y el eco es lo que has escrito. De esa cabeza no sale más.',
  'Tu techo era escribir eso bien. Te has dado con la frente.',
  'Lo has pensado y todo. Eso es lo que da miedo: con el cerebro a tope ha quedado así.',
  'Acabas de tocar tu límite, y era una palabra. Hay gallinas que escriben mejor.',
  'Ni lo escribes bien, cabrón. Ese es el suelo y ahí vives.',
  'Ni escribir ni callarte: no llegas a ninguna de las dos.',
  'No aciertas ni con las letras. Con el váter ni te pregunto.',
  'Lo tuyo no lo arregla el autocorrector: corrige letras, no subnormales.',
  'No te ha fallado el móvil. Te ha fallado la cabeza y esa no tiene repuesto, pequeña.',
  'El fallo no está en el móvil. Está en el material que lo sujeta.',
  'Escribes como si te lo dictaran en otro idioma. Y te lo dictaba tu cabeza.',
  'Una puta palabra mal escrita y ya sé hasta dónde das: hasta aquí.',
  'El comando era el test de inteligencia. Has fallado hasta poniendo el nombre.',
  'Escribes como piensas: como el puto culo.',
  'Analfabetismo con tarifa plana: lo escribes mal y encima lo mandas gratis.',
  'Una palabra te ha ganado. Y eso que tampoco tiene cerebro.',
  'Esa cabeza tiene el techo tan bajo que escribir un comando ya le roza.',
  'Mal escrito. Y esta era la parte fácil: el resto ya es para gente con cerebro.',
  'Hasta un crío lo escribe bien a la primera. Tú no llegas a ese nivel, princesa.',
  'Escribirlo era todo el trabajo. Tu cabeza ha pedido la baja.',
  'Eres capaz de fallar en algo que ni se piensa. Imagínate cuando piensas.',
  'Vienes con defecto de fábrica y la garantía caducada. Escribiendo se te ve.',
  'Escribes de puta pena. Y yo pensando que lo malo era tu conversación.',
  'Sin prisa, sin frío y sin nadie apuntándote. Y te sale eso. Ese es tu nivel.',
  '¿Eso lo has escrito con los dedos? Cerebro no se ve por ningún lado.',
  'Tus neuronas escriben así en su mejor día, y hoy era su mejor día.',
  'Con la cabeza que tienes, lo raro es que hayas escrito alguna letra de verdad.',
  'Ha quedado hecho un cristo. Y es tu mejor versión: de ahí para arriba hay techo.',
  '¿Lo escribes mal y lo mandas con esa seguridad? Eso ya no es de tonto, es arte.',
  'A tu cerebro le cuesta lo mismo escribir un comando que a otros una tesis.',
  'Has fallado donde no falla nadie. A tu cabeza le quedaba grande hasta esto.',
  'Cada letra mal puesta es una neurona de vacaciones. Hoy no ha venido ni una.',
  'Imbécil en lo fácil. A lo difícil no llegas ni para fallarlo.',
  'Escribir bien no venía de serie en esa cabeza de mierda, y no se instala después.',
  'Eres idiota por escrito, que es peor: queda guardado.',
  'Ni has dudado. Con la cabeza vacía se escribe rapidísimo.',
  'Lo has destrozado. Para romper vales. Para pensar, llama a alguien.',
  'Te ha salido un idioma nuevo. Lo hablas tú y no te entiendes ni tú.',
  'Un comando entero te viene grande. A esa cabeza dale un emoji y gracias.',
  'Lo has escrito con la mano tonta. Las dos son la tonta.',
  'Mal puesto. Con práctica se arregla, en la gente que tiene dónde guardarla.',
  'Ponerlo bien era gratis y lo has pagado con la poca cabeza que te quedaba.',
  'Llevas la cabeza para que no te llueva en el cuello. Escribiendo se nota.',
  'Lo que acabas de poner es tu máximo. Lo siento por quien te tenga que leer.',
  'Escribes con el dedo y piensas con el codo. Por eso te duele.',
  'El corrector lo tenía bien escrito y tu cabeza le ha llevado la contraria.',
  'Esa cabeza no da para escribir y respirar. Por el color, has elegido escribir.',
];

// CABECERA POR POOL. Solo la tienen los avisos que niegan por RANGO: ahi hace
// falta decir de quien es el comando. Los demas (a ti mismo, duelo ajeno, solo
// grupos) ya se explican solos y una cabecera seria ruido.
//
// Va en un Map del propio array a su texto para no tener que cambiar la firma de
// aviso() ni tocar los seis sitios que lo llaman: el que tiene cabecera la
// recibe, el que no, sigue igual.
// El cierre del aviso de rango. Va DETRAS del insulto, no delante.
//
// La cabecera dice de quien es el comando; esto dice lo que te pasa a ti. Sin
// esta linea el remate se lee como una pulla suelta y el que la recibe no ata
// el insulto con el motivo — que es justo lo que hay que dejar claro, porque
// este aviso lo lee el grupo entero y no solo quien escribio el comando.
//
// Cortos a proposito: el remate ya ocupa su linea y esto no puede robarle
// sitio. Rotan aparte de las frases para que el mismo insulto no salga
// siempre con el mismo cierre.
const SIN_ACCESO = [
  'De puntillas tampoco llegas al comando.',
  'Con ese rango, el comando ni te mira.',
  'Para ese comando hace falta otra cara.',
  'Sin rango, ese comando ni lo hueles.',
  'El comando se ríe de ti, y con motivo.',
  'Tú, sin rango, ni rozas ese comando.',
  'Tú y el comando no os conocéis de nada.',
  'Te ha dejado en visto el puto comando.',
  'Tú sigue soñando con ese puto comando.',
  'El comando no atiende a gente como tú.',
  'Ni pagando te abre ese comando.',
  'Ese puto comando no es para tus manos.',
  'El comando te ha bloqueado.',
  'Al comando le das un poco de asco.',
];

const CABECERAS = new Map([
  [SOLO_ADMINS, '*Solo admins.*'],
  [SIN_PERMISO, '*Solo admins superiores.*'],
  [SIN_PERMISO_ADMIN, '*Solo admins superiores.*'],
]);
function cabeceraDe(pool) { return CABECERAS.get(pool) || null; }

// ─── EL CARTEL DEL DIA ───────────────────────────────────────────────────────
//
// El objetivo del dia existia desde hace tiempo: un miembro sorteado cada
// veinticuatro horas al que robar paga mas y sale mejor. Lo que no existia era
// que alguien se enterase. El bonus se aplicaba en silencio y solo se descubria
// DESPUES, en una linea al final de un robo que habia salido bien.
//
// O sea: maquinaria construida, calculada todos los dias, generando cero
// movimiento. Esto es lo que la saca a la luz.
//
// SALE UNA VEZ AL DIA Y CUANDO EL GRUPO YA ESTA DESPIERTO, no a la hora del
// corte. Un mensaje a las cinco de la mañana lo lee el scroll, no la gente: se
// suelta con el primer mensaje del dia, que es cuando hay alguien delante.
//
// Y NO SE DICE EL BONUS EN NUMEROS. "Robarle a X paga un 35 % mas" es una hoja
// de calculo; lo que mueve al grupo es saber a quien le toca hoy.
const OBJETIVO_DIA_CARTEL = [
  'Objetivo del día: %V. Su saldo acaba de pasar de privado a bien público hasta mañana.',
  '%V, enhorabuena: hoy eres la oferta del día. Robarte paga más y sale mejor.',
  'Cartel del día con la cara de %V. Si hoy notas manos en el bolsillo, no es cariño.',
  '%V cotiza hoy en el grupo. Precio de salida: todo lo que lleve encima.',
  'Diana para %V hasta mañana. Ya hay quien hace cuentas con su saldo por privado.',
  'Hoy sale más a cuenta robar a %V que conocerle. Oferta válida hasta mañana.',
  'Precio en la cabeza de %V. Es lo primero de valor que lleva ahí.',
  '%V lleva hoy la diana colgada. Ya se le ve corriendo al banco a esconder cuatro monedas.',
  'Hoy se roba a %V con premio y con descuento. Leed la letra pequeña: no hay letra pequeña.',
  '%V es la diana de hoy. El aviso está dado. Los lloros, en ventanilla y con número.',
  'Le ha tocado a %V. Ese silencio que viene ahora es %V contando lo que tiene.',
  'Le toca a %V. Hasta mañana es más fácil robarle que caerle bien.',
  '%V sale hoy en el cartel. Por fin le mira alguien.',
  'Diana del día: %V. Se ruega robar con educación y dejarle para el autobús.',
  'Se abre la veda con %V. Hasta mañana no hace falta licencia, solo ganas.',
  'Hay premio por robar a %V. Por hablar con %V sigue sin pagar nadie.',
  'Señalo a %V. Su aura hoy está de paso: que alguien la recoja antes de que se enfríe.',
  'Objetivo nuevo: %V. Cada vez que escriba hoy, alguien mirará su saldo y no su mensaje.',
  'Se busca el aura de %V. El resto de %V os lo podéis quedar.',
  'La diana de hoy es %V. La elige el sorteo, y el sorteo no acepta reclamaciones.',
];

// Cola del aviso de fotos y vídeos sin *ver una vez*. La primera frase del
// aviso es fija (messageHandler); esto es lo que va detrás.
const VER_UNA_VEZ = [
  'Borrado, gilipoyas.',
  'Borrado.',
  'Borrado, anormal.',
  'Borrado. Nadie te quiere en su galería, mi niña.',
  'Borrado. Tu mierda no se queda en la galería de nadie.',
  'Borrado. Guárdate tus fotos donde te quepan, reina.',
  'Borrado. Lee las putas normas antes de mandar nada.',
  'Borrado. ¿Tanto te cuesta darle al puto 1, princesa?',
  'Borrado. Ha durado menos que tú en una conversación.',
  'Borrado. Ni regalada se queda nadie la mierda que mandas.',
  'Borrado. Las fotos sin ver una vez te las metes por el culo, muñequita.',
  'Borrado. Hay que ser subnormal para mandar basura a la vista de todos.',
];

// !purge: el aviso que sale delante de los que se van a echar, justo antes del
// kick. Va detras de las menciones, por eso empieza en minuscula. El motivo es
// el que da el dueño al purgar —no cumplir las reglas— y no se inventa otro:
// el bot no sabe cual de ellas se ha saltado cada uno. Uno en singular y
// varios en vosotros, como el resto del bot. En baraja.
const PURGE_UNO = [
  'fuera. Las reglas estaban a la vista y no las has leído, como no lees nada.',
  'a la calle. Aquí se entra cumpliendo las reglas, y tú entraste a mirar.',
  'fuera del grupo. Las normas no eran opcionales y te las has saltado, chiquitina.',
  'te vas por pasarte las putas reglas por el culo. Segunda oportunidad no hay.',
  'las reglas pedían poco, gilipoyas, y no has llegado ni a eso. Fuera.',
  'fuera. No cumples las reglas, y yo no te voy a echar de menos.',
  'te vas. Las reglas no se negocian, y tú no tenías nada con qué negociar.',
  'fuera. Cumplir las reglas te habría costado menos que esto, pero pensar te cuesta más.',
  'se acabó tu sitio aquí. Las reglas mandan, y tu sitio va para alguien que sepa leer.',
  'se te echa, inútil. Aquí las reglas se cumplen o se sale, y tú sales.',
];

const PURGE_VARIOS = [
  'fuera. Las reglas estaban a la vista y no las habéis leído, como no leéis nada.',
  'a la calle. Aquí se entra cumpliendo las reglas, y vosotros entrasteis a mirar.',
  'fuera del grupo. Las normas no eran opcionales, y os las habéis saltado.',
  'os vais por no cumplir las reglas. Sin segunda oportunidad: la primera ya la tirasteis.',
  'las reglas pedían poco y no habéis llegado ni a eso. Fuera.',
  'fuera. No cumplís las reglas, y yo no os voy a echar de menos.',
  'os vais. Las reglas no se negocian, y vosotros no teníais nada con qué negociar.',
  'largo de aquí. Cumplir las reglas costaba poco, pero pensar os cuesta un huevo.',
  'se acabó vuestro sitio aquí. Las reglas mandan, y ese sitio va para gente que sepa leer.',
  'se os echa. Aquí las reglas se cumplen o se sale, y vosotros salís.',
];

// UN COMANDO QUE SE ROMPE. Lo dice el manejador cuando algo revienta, y es lo
// que contestan los que no tienen un fallo suyo cuando apuntan a quien no se
// toca (utils/intocable.js): por eso es la misma frase, y no dos parecidas.
const HA_PETADO = 'Eso ha petado. No es cosa tuya.';

module.exports = {
  HA_PETADO,
  OBJETIVO_DIA_CARTEL,
  VER_UNA_VEZ, PURGE_UNO, PURGE_VARIOS,
  cabeceraDe,
  MAL_ESCRITO, SOLO_GRUPOS, SIN_PERMISO, SIN_PERMISO_ADMIN, SOLO_ADMINS, PURGA_ADMIN, SIN_ACCESO, A_TI_MISMO, AL_BOT, AL_BOT_MENCION, CONTRA_UN_ADMIN, DUELO_AJENO };
