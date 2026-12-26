'use strict';

// LA MEMORIA DE RENCOR: la linea que el bot añade cuando dos personas que ya se
// cruzaron otro dia vuelven a cruzarse. La logica esta en src/utils/rencor.js.
//
// Sale UNA vez por pareja y por juego al dia (el primer cruce del dia), y solo
// si la vez anterior fue otro dia. Nunca con nadie del tier dueño: una racha
// suya, contada, delataria el amaño y quien es.
//
// LOS HUECOS (scripts/placeholders.js, CONTRATO):
//   %A  quien gana hoy. En el robo, quien roba (le salga o no).
//   %V  quien pierde hoy. En el robo, a quien intentan robar.
//   %D  cuando fue la vez anterior: «ayer», «el martes», «la semana pasada»,
//       «hace 12 días». Va en minuscula; si abre la frase, se pone la
//       mayuscula sola. «de %D» con «el martes» sale «del martes».
//   %C  la cifra de la vez anterior: el aura del duelo, lo que se robo, o el
//       % del ship (ya con el signo: «12 %»). En !mog no hay cifra.
//   %N  cuantas seguidas, en letra («tres»). Solo en las rachas.
//
// En el ship %A y %V son la pareja, sin ganador: no hay nada que ganar.
//
// EL DATO VA EN LA FRASE. Quien lo lee tiene que saber que paso, cuando y
// entre quienes sin mirar nada mas: «%V ya perdio contra %A %D», no «otra vez
// lo mismo». La capa 109 exige los huecos que dicen el dato.
//
// Las reglas del resto del bot valen aqui igual (GUIA.md, 5 bis): al que gana
// no se le quita la victoria, al que pierde se le remata, nada de analogias,
// y sin genero —«%V» le toca a cualquiera del grupo—.

// ─── !mog ────────────────────────────────────────────────────────────────────

// %A ya le gano a %V la vez anterior y hoy vuelve a ganarle.
const MOG_REPITE = [
  'Lo de %D no fue suerte. %V sigue teniendo la misma cara, y %A también.',
  'A %V no le bastó con lo de %D. Necesitaba perder otra vez contra %A para creérselo.',
  '%V ya perdió contra %A %D. La genética no saca parches.',
  '%D %A se lo dejó claro a %V. Hoy se lo explica más despacio, a ver si esta vez le entra.',
  'Otra vez %A encima y %V debajo, igual que %D. Buscaos un hotel.',
  '%V perdió contra %A %D y ha vuelto con la misma cara. Literal.',
  '%V ya se comió el mog de %A %D, y hoy se lo ha vuelto a comer entero.',
  '%A ya le ganó a %V %D. Hay quien repite curso y hay quien repite cara.',
  '%D %A ya le ganó a %V. Lo de hoy es ensañamiento.',
  '%A y %V, mismo resultado que %D. Se ve que aquí no se ha operado nadie.',
  '%A le saca a %V lo mismo que %D: la cara entera.',
  '%V perdió contra %A %D y hoy vuelve a perder. A eso se le llama vicio.',
  'Desde %D, %V no ha arreglado nada de lo que %A le ganó. Se nota en la foto.',
  '%A le gana a %V como %D. La cámara de %V debería pedir la baja.',
  'Lo de %D con %A no le dolió bastante a %V. Arreglado.',
  '%D ya puse a %V al lado de %A y fue cruel. Hoy he disfrutado más.',
];

// %V le gano a %A la vez anterior y hoy gana %A. Se le remata a %V, que se
// lo habia creido.
const MOG_REVANCHA = [
  '%D %V le ganó a %A, y le ha durado lo que un mal polvo.',
  'Lo de %D se ha terminado. %V se creyó por encima de %A y hoy baja del pedestal de culo.',
  '%D ganó %V. Hoy gana %A, y %V puede ir borrando la captura.',
  '%A le debía una a %V desde %D. Hoy %V vuelve a su altura, que es la del suelo.',
  'A %V lo de %D se le subió a la cabeza. Hoy %A se la baja de un golpe.',
  '%V le ganó a %A %D. Tuvo que ser la luz.',
  'Dura poco la gloria con esa cara. %V ganó %D y hoy %A le devuelve al suelo.',
  '%V le ganó a %A %D. Que lo cuente rápido, que ya es mentira.',
  '%V pensó que lo de %D contra %A iba a ser lo normal. Lo normal es esto.',
  '%D me equivoqué con %V y %A. Ya está corregido.',
  '%V le ganó a %A %D. Hay que saber retirarse, y %V no sabe.',
  '%V le ganó a %A %D y se lo creyó. Hoy lo paga con la cara.',
  'Lo de %D queda como lo que fue entre %A y %V: un accidente. Hoy gana %A.',
  '%A ha vuelto a por lo de %D y a %V no le ha dejado ni las cejas.',
];

// %A lleva %N seguidas contra %V (tres o mas, contando la de hoy).
const MOG_RACHA = [
  '%N seguidas. De tanto mirar a %A desde abajo, %V ya sabe de qué color lleva la ropa interior.',
  '%N seguidas de %A sobre %V. Esto ya es acoso, y me encanta.',
  'Con esta van %N. Perder contra %A es lo único que %V termina.',
  'Las últimas %N son de %A. A %V habría que taparle con una sábana.',
  'Van %N. %V, deja de ponerte al lado de %A, que me da pena hasta a mí.',
  '%N seguidas de %A. El día que gane %V abro una botella. Tengo una sed que me muero.',
  'Van %N seguidas de %A contra %V, y la última fue %D. Ya ni pregunto quién gana.',
  '%N de %N para %A. %V ya podría cobrar por salir de «antes» en la foto.',
  '%V lleva %N derrotas seguidas contra %A. No se le cae la cara porque ya no le queda.',
  'Ya son %N. Poner a %V al lado de %A es maltrato, y lo vais a repetir.',
  'Racha de %N para %A. %V, pregunta por el bótox, que por cantidad hacen precio.',
  '%N seguidas. %A podría salir en la foto con legañas y %V perdería igual.',
];

// ─── !duel ───────────────────────────────────────────────────────────────────

// %A ya le gano %C a %V la vez anterior y hoy vuelve a ganar.
const DUELO_REPITE = [
  '%A ya le quitó %C de aura a %V %D, y hoy repite. %V paga dos veces por la misma gilipoyez.',
  '%V tuvo desde %D para aprender y hoy le vuelve a regalar el aura a %A. Con lazo y todo.',
  'Lo de %D contra %A no fue mala suerte, %V. Fuiste tú, y hoy también.',
  'Otra vez se lleva %A el aura de %V. %D fueron %C, y %V ha vuelto a ponerla en la mesa por gusto. Hay que ser gilipoyas.',
  '%V no escarmienta ni pagando: ya perdió %C contra %A %D y hoy vuelve a pasar por caja.',
  'Mismo ganador que %D. %A debería ponerle a %V una placa de patrocinador.',
  '%D %V aprendió que %A gana. Hoy ha vuelto a pagar la matrícula.',
  '%D fueron %C para %A. %V ha vuelto con más aura y el mismo cerebro.',
  '%V perdió %C contra %A %D. Hoy ha vuelto, como quien llama a su ex.',
  'Mismo final que %D, cuando fueron %C para %A. %V no juega: dona.',
  '%V pierde contra %A como %D, cuando se dejó %C. Firmar recibos se le da de maravilla.',
  '%D se quedó %A los %C de %V. Hoy ha vuelto a por el cambio.',
  'Si perder %C contra %A %D no bastó, lo de hoy tampoco va a bastar. %V no aprende ni a hostias.',
];

// %V le gano %C a %A la vez anterior y hoy gana %A.
const DUELO_REVANCHA = [
  '%D %V le quitó %C a %A. Hoy %A se lo cobra con intereses y %V se queda mirando la cuenta.',
  '%A perdió %C contra %V %D y hoy se los ha cobrado. A %V le queda la captura.',
  '%V ganó %D. Hoy %A le ha bajado los humos y el saldo a la vez.',
  '%V ganó %D y todavía lo estaba contando. Hoy %A le ha quitado el aura y la anécdota.',
  'Cobrado lo de %D. %A recupera lo suyo y %V recupera la cara de siempre.',
  '%V le ganó a %A %D y ya se veía viviendo de los dados. Hoy le toca pedir.',
  '%V pensó que lo de %D se iba a repetir. %A le ha quitado la idea, el aura y la tontería de una sola hostia.',
  '%D ganó %V contra %A. Hoy le toca pagar, callarse y meterse el orgullo por el culo.',
  'Lo de %D ya no cuenta. %A cobra, y a %V se le ha puesto cara de Hacienda.',
  'A %V le ha durado una mierda lo de %D. Hoy el duelo es de %A, y la cara de pasmo, de %V.',
  '%A tenía apuntado lo de %D. Hoy lo tacha, y el boli lo paga %V.',
  '%V se llevó %C %D. Hoy se los lleva %A, y sin dar ni un beso.',
];

// %A lleva %N duelos seguidos ganados a %V (tres o mas, contando el de hoy).
const DUELO_RACHA = [
  '%N de %N. %V ya no se bate con %A: le paga una puta mensualidad.',
  'Las últimas %N son de %A. %V ve un dado y ya se baja los pantalones.',
  'Con esta son %N. %V y %A tienen mejor ritmo que muchos matrimonios, y aquí solo paga uno.',
  '%N seguidas contra la misma persona. %V no tiene mala suerte, tiene a %A delante.',
  'Van %N duelos seguidos de %A contra %V. Para %V, retar a %A ya es pagar el impuesto de ser gilipoyas.',
  '%V lleva %N derrotas seguidas contra %A. A la siguiente le hacemos un carné.',
  'Ya son %N. %A podría dejar de trabajar y vivir de %V.',
  'Racha de %N para %A. %V no busca revancha, busca cariño.',
  'Otra, y van %N. %V se sienta delante de %A con mucha ilusión y sin lubricante.',
  '%A suma %N seguidas contra %V. Lo sensato sería apartarse, pero eso requiere un cerebro que %V perdió en otro duelo.',
];

// Al LANZAR el duelo, si esos dos ya se batieron otro dia. Aqui %A es quien
// gano aquella vez y %V quien perdio, retando o retado.
//
// Quien perdio aquella vez es quien reta ahora.
const DUELO_PIDE = [
  '%V perdió %C contra %A %D y vuelve a retarle. Vergüenza no trae, pero aura espero que sí.',
  '%D %A le quitó %C a %V. Ahora %V quiere la revancha, y %A decide si le apetece cobrar otra vez.',
  'Precedente: %D ganó %A y se llevó %C. %V viene a por lo suyo con muchas ganas y ni puta idea.',
  '%V todavía camina raro por lo de %D y ya le está pidiendo otra a %A.',
  '%D %A le ganó %C a %V. %V lo ha pensado bien y quiere más.',
  '%V vuelve a por %A después de perder %C %D. Valor no le falta, lo que le falta es todo lo demás.',
  'Lo de %D sigue escociendo. %V reta a %A y ya sé cómo acaba esto: con %V pagando y lloriqueando.',
  '%V busca la revancha de lo de %D, cuando %A le dejó %C más pobre. Se ve que la miseria le sabe a poco.',
  '%D se fueron %C de %V a %A. %V viene a recuperarlos. Qué bonito es tener fe.',
  'Revancha a la vista. %D se lo llevó %A, y %V apuesta a que la historia no se repite. La historia se va a descojonar.',
];

// Quien gano aquella vez es quien vuelve a retar.
const DUELO_VUELVE = [
  '%A ya le ganó %C a %V %D y vuelve a por más. Se ve que quedaron migas.',
  'Precedente: %D %A se llevó %C de %V. %V puede aceptar, o puede ahorrarse la vergüenza.',
  '%A reta otra vez a %V. La de %D le salió por %C, y sin caricias.',
  '%D ganó %A. Ahora le pregunta a %V si repite, que es lo que se pregunta cuando ha ido bien.',
  '%A vuelve a por %V después de lo de %D. %V, di que no. Una vez en la vida, di que no.',
  '%D %A le dejó a %V %C más pobre. Hoy le propone repetir, y %V tiene la mala costumbre de aceptar.',
  '%A no se ha cansado de ganarle a %V desde %D. Yo tampoco me he cansado de verlo.',
  '%V ya le pagó %C a %A %D. Ahora %A pregunta si quiere pagar otra vez, y %V es lo bastante gilipoyas para pensárselo.',
  '%A reta a %V con lo de %D a favor. A %V le toca decidir si le queda orgullo o solo ganas de que le vuelvan a dar por culo.',
  'Ojo, %V. %D saliste perdiendo contra %A, y viene a por más.',
];

// ─── !robo ───────────────────────────────────────────────────────────────────
//
// Solo cuenta un robo que SALIO, en cualquier direccion: es lo que deja
// rencor. %C es lo que se llevo aquella vez.

// %A ya le robo %C a %V y hoy le vuelve a robar.
const ROBO_REINCIDE = [
  '%A ya le robó %C a %V %D. Hoy ha vuelto a por lo que se dejó.',
  'Reincidente. %A le robó %C a %V %D y hoy ha entrado saludando.',
  '%D %A se llevó %C. %V los repuso, y %A le agradece el servicio.',
  '%D fueron %C. %V se lo ha vuelto a poner a %A a huevo y en pompa.',
  '%A le ha vuelto a robar a %V. De lo de %D, %V solo aprendió a llorar más bajito.',
  '%A tiene a %V en la agenda desde %D. Hoy pasa a cobrar otra vez y %V sigue sin enterarse de una mierda.',
  'Otra visita de %A a %V. %D se llevó %C, y hoy ni se ha limpiado los zapatos.',
  '%V es cliente fijo de %A desde %D. Al décimo robo le regalan uno.',
  '%V ya perdió %C con %A %D. Cambió la cerradura y dejó la llave puesta.',
  'De %V a %A, otra vez. %D se fueron %C por el mismo agujero, y el agujero sigue abierto.',
  'Lo de %D no fue un despiste. %V se deja robar por %A cada vez que %A tiene hambre.',
  '%A vuelve a la víctima de %D. Si %V se deja, para qué buscar otra.',
  '%A ya le robó a %V %D. Un día de estos se empadrona.',
  '%D fueron %C. Lo de %A y %V ya tendría que llevar contrato.',
  '%A le vuelve a robar a %V. Desde %D han cambiado muchas cosas, pero %V no es una de ellas.',
  'Después de lo de %D, %V sigue siendo el cajero de %A, y sin pedirle ni la tarjeta.',
];

// %V le robo %C a %A la otra vez y hoy %A se lo devuelve.
const ROBO_VENGANZA = [
  '%D %V le robó %C a %A. Hoy %A se lo cobra, y a %V ya no le hace tanta gracia.',
  'Venganza servida. %V le quitó %C a %A %D, y hoy se los han sacado sin anestesia.',
  '%V pensó que lo de %D le iba a salir gratis. %A acaba de pasarle la factura.',
  '%A no olvida. %D %V le quitó %C, y hoy ha ido a buscarlos con la mano entera.',
  '%V se llevó %C de %A %D y durmió de puta madre. Esta noche, no.',
  'Devuelta la de %D. %V acaba de descubrir que %A también sabe abrir puertas.',
  '%D robó %V, hoy roba %A. %V ya puede ir contando lo que le queda, que no es mucho.',
  '%A le saca a %V del bolsillo lo de %D, y le cobra hasta el susto.',
  '%V creía que lo de %D estaba olvidado. %A lo tenía de fondo de pantalla.',
  '%A le ha devuelto a %V el robo de %D. Con la misma mano y el doble de mala hostia.',
  '%V, lo de %D con %A no era gratis. Aprieta el culo, que viene la cuenta.',
  '%A ha tardado desde %D en devolvérsela a %V. Se nota que la ha preparado con cariño.',
  '%D robó %V y hoy roba %A. Os pasáis el aura como quien se pasa ladillas.',
  '%V le robó %C a %A %D. Hoy %A ha ido, ha cobrado y se ha limpiado en las cortinas.',
];

// %A ya le robo %C a %V otro dia y hoy le sale mal.
const ROBO_SE_ACABA = [
  '%A volvió a por %V como %D, y ha salido con una multa y sin pantalones.',
  'Se le acabó el chollo a %A. %D se llevó %C de %V, hoy se lleva el ridículo.',
  '%A creyó que %V seguía tan a mano como %D. Ha pinchado en hueso y encima le ha costado aura.',
  '%A volvió a por %V, como %D, y se ha comido la puerta con los dientes.',
  'A %A le salió bien %D con %V. Hoy ha probado otra vez y le ha salido la multa.',
  '%D %A le quitó %C a %V. Hoy %V estaba detrás de la puerta con la zapatilla.',
  '%A entró a por %V como %D, sin llamar. Ha salido igual, pero rodando.',
  '%A se creyó un genio del crimen por lo de %D con %V. Hoy el genio paga multa.',
  '%A ha vuelto a por %V y esta vez se va con las manos vacías y el culo caliente. Lo de %D ya no se lo cree ni %A.',
  'A %A le gustó lo de %D con %V y ha vuelto a meter la mano. Se la ha pillado con el cajón.',
];

// %V le robo %C a %A otro dia, y hoy %A intenta vengarse y le sale mal.
const ROBO_NI_VENGARSE = [
  '%D %V le robó %C a %A. Hoy %A intenta vengarse y ni eso le sale, que ya hace falta ser inútil.',
  'A %A le robó %V %D. Hoy ha ido a vengarse y casi le pide perdón.',
  '%A quería devolverle a %V lo de %D. Se ha quedado con las ganas, con menos aura y con el ridículo de propina.',
  '%V se llevó %C de %A %D, y hoy %A encima paga la multa. Atraco con suscripción.',
  'Lo de %D con %V seguía sin cobrarse. %A lo intenta por fin, y la caga.',
  '%V le robó a %A %D. Hoy %A iba a recuperarlo y ha vuelto con menos.',
  '%A fue a por %V con la rabia de %D y se ha dejado los dientes en el felpudo.',
  'Lo de %D sigue sin cobrarse. %A lo ha intentado hoy y %V ni se ha despeinado.',
  '%A perdió %C contra %V %D y hoy pierde también la venganza. No gana ni con motivos.',
  '%V robó a %A %D y sigue durmiendo a pierna suelta. Visto lo de hoy, con razón.',
];

// ─── !ship ───────────────────────────────────────────────────────────────────
//
// %A y %V son la pareja. %C es el % de la vez anterior, ya con el signo.

// Hoy sale bastante mas alto que la vez anterior.
const SHIP_SUBE = [
  '%D les salió %C a %A y %V. Hoy, bastante más. Algo habéis hecho, y sin invitar.',
  '%A y %V venían de un %C %D. Hoy sube, y a mí nadie me cuenta nada.',
  'De %C %D a esto. Entre %A y %V se está moviendo algo, y es la cama.',
  '%D, %C para %A y %V, y hoy bastante más. Id poniendo una lavadora.',
  '%A y %V suben desde el %C de %D. A este paso, la próxima vez hay que buscar padrinos.',
  'El ship de %A y %V se quedó %D en %C. Hoy mejora, que ya es más de lo que mejora casi nadie aquí.',
  '%D fue un %C para %A y %V. Hoy sube. O os estáis liando o alguien me ha sobornado.',
  '%A y %V dejan atrás el %C de %D. Cuando lleguéis a cien, avisad y miro para otro lado.',
];

// Hoy sale bastante mas bajo.
const SHIP_BAJA = [
  '%D a %A y %V les salió %C. Hoy baja. Alguno de los dos se ha duchado poco.',
  'De %C %D a esto. %A y %V se están desenamorando sin haber empezado.',
  '%A y %V venían de un %C %D. Hoy bajan. No lloréis, que se os corre todo.',
  'Lo de %D pintaba mejor. %A y %V bajan desde un %C, y esto no lo arregla ni la luz apagada.',
  'El %C de %D era lo mejor que iban a tener %A y %V. Ya ni eso.',
  '%D eran %C. Lo de %A y %V se ha muerto y hay que ventilar.',
  'Caída libre desde el %C de %D. A %A y %V el ship ya no les da ni para amistad.',
  'El %C de %D entre %A y %V fue un calentón. Ya se ha pasado.',
];

// Hoy sale mas o menos lo mismo.
const SHIP_IGUAL = [
  '%D fue %C y hoy, lo mismo. %A y %V, u os liais o dejáis de preguntar.',
  '%D ya eran %C. %A y %V, esto no sube por mucho que lo frotéis.',
  'Casi lo mismo que %D. %A y %V ni avanzan ni se van a casa.',
  'Otra vez en torno al %C de %D. Lo de %A y %V ya es sexo de matrimonio: siempre igual y los sábados.',
  '%D les salió %C a %A y %V, y hoy más o menos. No me volváis a preguntar hasta que haya tema.',
  '%A y %V repiten número, casi calcado al de %D. Daos un beso o una hostia, pero daos algo.',
  'Lo de %A y %V sigue donde estaba %D. La respuesta es la misma por mucho que se pregunte.',
  'Desde %D, %A y %V siguen igual. Alguien tiene que dar el paso o pagar las copas.',
];

module.exports = {
  MOG_REPITE, MOG_REVANCHA, MOG_RACHA,
  DUELO_REPITE, DUELO_REVANCHA, DUELO_RACHA, DUELO_PIDE, DUELO_VUELVE,
  ROBO_REINCIDE, ROBO_VENGANZA, ROBO_SE_ACABA, ROBO_NI_VENGARSE,
  SHIP_SUBE, SHIP_BAJA, SHIP_IGUAL,
};
