// Frases de los comandos de acción: *!hug*, *!kiss*, *!punch* y compañía.
//
// %A = quien hace la acción      %V = quien la recibe
//
// Los dos se sustituyen por una mención. No hay más: `npm run placeholders`
// revienta con cualquier otro. ROAST_USUARIO solo lleva %A: si aparece %V,
// sale crudo en el grupo. Lo salta el propio comando para el dueño: ver
// hazAccion en src/commands/acciones.js.
//
// ─── EL TONO ─────────────────────────────────────────────────────────────────
//
// Manda GUIA.md 5 bis, y el corte es este:
//
// 1. LA ACCIÓN SE REPRODUCE NORMAL. %A le hace el gesto a %V. El gif ya se ve,
//    la frase comenta la escena (público, duración, sonido), no la vuelve a
//    contar y no la convierte en otra cosa. Un beso es un beso.
// 2. LO GUARRO VA EN LOS SEXUALES. FUCK y ANAL cargan el texto entero. El gif
//    es anime al azar: no recetes el plano. ANAL comenta lo que se ve (el culo,
//    la cara, el empujón), no un cuarto ni el día siguiente.
// 3. EL CHISTE DE LA ACCIÓN ES %V, NUNCA %A. A quien gana no se le quita.
// 4. EL ROAST ES OTRO MENSAJE. No va en el caption del gif: se manda después,
//    en cursiva, y no habla del gesto. Humilla a %A delante del grupo por
//    usar un comando de pago como único contacto.
//
//    Y NO SALE EN TODAS: una de cada cinco acciones del grupo (ROAST_CADA, en
//    acciones.js). Estos comandos se usan en ráfaga contra medio grupo y un
//    segundo mensaje debajo de cada uno dejaba de leerse a las tres veces.
//    Para quien escribe esto significa lo contrario de lo que parece: cada una
//    de las sesenta se lee MENOS veces, así que tienen que aguantar salir
//    solas, sin la acción delante amortiguándolas. Una frase de relleno aquí
//    canta más que en cualquier otro pool.
// 5. NI %A NI %V TIENEN GÉNERO. Son dos menciones: cualquiera del grupo puede
//    caer en cualquiera de las dos, y en el grupo hay mujeres. Una frase que
//    dice «él» o cierra en -o falla el día que le toca a ellas, y no falla
//    despacio: sale con su nombre delante. En el resto del bot esto se cuida
//    solo —de 8.000 frases, 132 dicen «él»— y aquí hay que cuidarlo igual.
//    Se arregla sin esfuerzo: «%V se queda quieto» → «%V no se mueve». El truco
//    es hablar de lo que pasa, no de cómo es quien lo recibe.
//    («El chat se queda quieto» y «El dibujo se queda quieto» valen: el
//    masculino es de una cosa, no de una persona.)

const HUG = [
  '%A abraza a %V y aguanta la respiración. %V lo llama cariño.',
  '%A abraza a %V y %V ya no suelta. Va a hacer falta una palanca.',
  '%A abraza a %V. Es el primer contacto humano de %V desde la vacuna.',
  '%A abraza a %V y le apoya la barbilla en la cabeza. %V hace de reposabarbillas sin rechistar.',
  '%A abraza a %V y ya le ha arreglado el mes. Así de poco le pasa a %V.',
  '%V recibe el abrazo de %A con los brazos colgando, como un pulpo en la pescadería.',
  '%A abraza a %V y le mira el móvil por encima del hombro. No hay ni un mensaje.',
  '%A abraza a %V y %V se echa a llorar. Solo era para alcanzar la sal.',
  '%A abraza a %V de lado, como en las fotos con el primo que cae mal.',
  '%A suelta a %V a los dos segundos. %V sigue abrazando el aire.',
  'A %V se le escapa un puchero en mitad del abrazo de %A. Con lo que presume en el chat.',
  '%V abre los brazos y %A tarda tanto en ir que a %V le da un tirón.',
  '%A abraza a %V una vez. %V ya les ha puesto nombre a los hijos.',
  '%V no es de abrazos. Lo dice con la cara metida en el pecho de %A y sin vocalizar.',
  '%A abraza a %V delante de todos y nadie aplaude. Ni por pena.',
  '%A abraza a %V y le mete por dentro la etiqueta de la camiseta. Llevaba así todo el día y nadie le había dicho nada.',
  '%A abraza a %V y se lleva su olor puesto. Va a tener que quemar el abrigo.',
  '%A se lanza al cuello de %V sin avisar y casi le tira el móvil. %V salva el móvil primero.',
  '%V recibe el abrazo de %A con un brazo y sigue escribiendo con el otro.',
  '%A aprieta a %V hasta sacarle el aire en el abrazo. Con el aire salen dos tonterías que tenía pensadas.',
  '%A le da a %V un abrazo de oso y le deja la cremallera marcada en la cara. Le mejora.',
  '%A abraza a %V y le da tres palmadas en la espalda, de las de pésame. %V no sabe quién se ha muerto.',
  '%V abre los brazos para %A y %A pasa de largo a por otra persona. Luego vuelve, pero ya da igual.',
  '%A abraza a %V por detrás y %V da las gracias antes de mirar quién es.',
  '%A abraza a %V y cuenta hasta tres. %V se queda en el dos y pide prórroga.',
  '%A abraza a %V y %V aprovecha para olerle el pelo. Con ruido.',
  'El abrazo de %A le pilla a %V grabando un audio. El audio se manda igual, con el suspiro de %V dentro.',
  '%A abraza a %V y le cruje la espalda entera. %V agradece más el crujido que el abrazo.',
  '%A abraza a %V por compromiso. %V lo sabe y aprieta igual.',
  '%A abraza a %V y le quita la cartera. %V lo da por bien pagado.',
];

const KISS = [
  '%A besa a %V y se lleva de recuerdo un trozo de lechuga.',
  '%A besa a %V a media frase. Era lo único que podía mejorar la frase.',
  '%A le muerde el labio a %V al salir del beso. %V todavía tiene otro y lo está ofreciendo.',
  '%A le mete la lengua a %V hasta la campanilla. Ha saludado a las amígdalas.',
  '%V dice que ya está y sigue con la boca donde estaba.',
  '%A le come la boca a %V. %V besa como quien apura un yogur.',
  '%A besa a %V y para de golpe. %V se queda con la lengua fuera, como el perro en la ventanilla.',
  '%V cierra los ojos y pone morros. %A tarda en llegar con el beso. Se lo estaba pensando.',
  '%A le deja a %V los labios como dos salchichas. %V se para en todos los espejos.',
  '%A besa a %V en mitad de una discusión. %V pierde la discusión ahí mismo.',
  '%V se limpia la boca después del beso de %A. Se la limpia con la lengua.',
  '%A le mete la lengua a %V delante de todos. Nadie sabe dónde mirar y nadie mira a otro lado.',
  '%V dice que el beso de %A no ha sido para tanto. Lo dice con la ropa interior en la mano.',
  '%A besa a %V y %V hace un ruido que solo sale en los documentales de focas.',
  '%A se acerca a %V y se para a un dedo de la boca. El último dedo lo pone %V.',
  '%V jura que fue un beso sin lengua. No se le entiende, porque %A todavía no la ha sacado.',
  'A %V se le doblan las rodillas con el beso de %A. Ya que está ahí abajo, que aproveche.',
  '%A besa a %V con tantas ganas que le saca el chicle. Y lo sigue mascando.',
  '%V dice que solo besa por amor. A %A le conoce de hace un rato.',
  '%A le sujeta la cara a %V para el beso. Hay que tener valor para acercársela.',
  '%A besa a %V con lengua. %V contesta como una lavadora: a vueltas y con mucha agua.',
  '%A hace esperar a %V un segundo antes del beso. %V tenía la boca abierta desde el martes.',
  '%A besa a %V y a %V le entra la risa en mitad del beso. %A acaba con la cara regada.',
  '%A besa a %V y %V se queda sin habla. El grupo pide que le bese más a menudo.',
  '%A besa a %V y a %V se le escapa un «mmm» de los de probar la salsa.',
  '%A besa a %V en la mejilla, y %V había puesto los morros para otra cosa.',
  '%A besa a %V y %V abre los ojos a mitad para ver si alguien mira. Miran todos.',
  '%A besa a %V y %V vuelve al chat como si nada. Lleva la baba de %A hasta en la frente.',
  '%A besa a %V y chocan los dientes. A %V le falta una funda y %A acaba de tragar algo.',
  '%A besa a %V, se limpia y se va. %V ya está mirando pisos.',
];

const CUDDLE = [
  '%A se acurruca contra %V, que huele a cama de tres días. O es amor o %A está con catarro.',
  '%A se mete en el hueco de %V. %V mete tripa para que quepa.',
  '%A se pone detrás de %V a hacer la cucharita. Algo pincha y nadie saca el tema.',
  '%A le echa una pierna por encima a %V. A %V ya no le llega sangre al pie y no se queja.',
  '%A se acurruca en el pecho de %V y le oye las tripas. Tienen más conversación que %V.',
  '%A usa a %V de almohada. Le da dos puñetazos, para ahuecar.',
  '%A y %V se enredan tanto en el sofá que %V se está rascando una pierna que no es suya.',
  '%A le respira en el cuello a %V. A %V se le ponen de punta pelos que no sabía que tenía.',
  '%A le pone la mano en la tripa a %V. %V lleva sin respirar desde entonces, para que no se note.',
  '%A se le tumba encima a %V. A %V le falta el aire y le sobra la ropa.',
  '%A se pega tanto a %V que ya comparten sudor, manta y hongos.',
  '%A se sienta en el regazo de %V y %V no sabe dónde poner las manos. Sabe dónde quiere.',
  '%A busca el calor de %V y %V le tapa con la manta. La manta era la de %V, y ahora %V tiene frío.',
  '%A se arrima a %V y %V deja el móvil boca abajo. El grupo sale ganando.',
  '%V pide mimos y %A se los da con una mano. Con la otra está pidiendo comida.',
  '%A pone la cabeza en las piernas de %V, y %V le acaricia el pelo con la mano con la que estaba comiendo.',
  '%A se pega a %V y %V finge que sigue leyendo. Tiene el móvil boca abajo.',
  '%A se mete debajo del brazo de %V. Dura lo que tarda en llegarle el sobaco.',
  '%A se pega a %V por detrás y %V echa el culo hacia atrás. Dice que es por la postura.',
  '%A se duerme encima de %V y %V cancela los planes. No tenía planes.',
  '%A le pone los pies helados en las piernas a %V. %V grita más que en toda su vida sexual.',
  '%V apaga la luz para acurrucarse con %A. Dice que es para dormir y ya no lleva nada puesto.',
  '%A apoya la oreja en el pecho de %V y le va el corazón a mil. Y eso que todavía llevan la ropa.',
  '%V pide cinco minutos de mimos. Van cuarenta y %A ya tiene el abrigo puesto.',
  '%A se acurruca con %V y le pide que no se mueva. A %V le pica la nariz desde entonces.',
  '%A y %V se arriman debajo de la manta para ver una película. Netflix ya ha preguntado dos veces si siguen ahí.',
  '%V dice que lo de acurrucarse con %A es de amigos. Los amigos de %V acaban todos en esa postura.',
  '%A se acurruca con %V delante del grupo. Alguien escribe «buscaos un hotel» y %V ya está mirando precios.',
  '%A deja de abrazar a %V para ir a por agua. %V ya le ha mandado un «te echo de menos».',
  '%A se despega de %V y se lleva un pelo. No es de la cabeza.',
];

const PAT = [
  '%A le acaricia la cabeza a %V. Por fin alguien le da uso.',
  '%A le da unas palmaditas en la cabeza a %V. Suena a hueco, pero %V sonríe.',
  '%A le revuelve el pelo a %V. %V se lo recoloca y vuelve a ponerse a tiro.',
  '%V dice que no es un perro con la mano de %A en la cabeza.',
  '%A le acaricia la nuca a %V y a %V se le pasa el enfado. Ya no se acuerda ni de con quién era.',
  '%A le pone la mano en la cabeza a %V, como al perro del vecino. %V también saca la lengua.',
  '%V acerca la cabeza a la mano de %A. Solo le falta traer el palo.',
  '%A le acaricia el pelo a %V mientras habla con otra persona. %V se conforma, que es lo suyo.',
  '%A le da dos palmaditas a %V y se va. %V se queda esperando la tercera.',
  '%A le acaricia el pelo muy despacio a %V. %V ha cerrado los ojos y se le cae un hilo de baba.',
  '%V se pone de rodillas para que la mano de %A le llegue mejor a la cabeza. Nadie se lo pidió.',
  '%A le pasa la mano por el pelo a %V y se la mira. Luego se la limpia en el sofá.',
  '%A le pellizca el moflete a %V, como las abuelas. %V pone la mano, por si hay billete.',
  '%A le acaricia el pelo a %V hasta que se duerme. Qué gusto de silencio.',
  '%A apoya la mano en la cabeza de %V y sigue hablando con otra persona. %V hace de barra de bar, pero con pelo.',
  '%V dice que las caricias de %A en la cabeza le dan igual. Está ronroneando.',
  '%A le rasca la cabeza a %V detrás de la oreja y a %V le empieza a temblar la pata. Perdón: la pierna.',
  '%A le da una palmadita en la cabeza a %V y le dice «ya está». No está nada, pero %V se lo cree.',
  '%A le da a %V las mismas palmaditas en la cabeza que a la lavadora cuando no centrifuga.',
  '%A le da dos palmaditas en la cabeza a %V. Hacía años que nadie le felicitaba por algo.',
  '%A le revuelve el pelo a %V y le deja mejor que como venía. Tampoco era difícil.',
  '%V protesta por las palmaditas de %A. Protesta agachando la cabeza, para que llegue bien.',
  '%A le acaricia la cabeza a %V y le dice «buen trabajo». %V no ha hecho nada en todo el día.',
  '%A le acaricia la coronilla a %V y encuentra una calva. Por educación, sigue.',
  '%A le acaricia el pelo a %V y se lleva tres pelos en la mano. %V los cuenta.',
  '%A le da unas palmaditas a %V por portarse bien. %V se porta bien el resto del día, por si caen más.',
  '%A le rasca la cabeza a %V con las uñas. Se ha llevado champú de hace dos semanas.',
  '%A le da a %V una palmadita en la cabeza al pasar, como quien toca madera. %V se lo toma como un cumplido.',
  'Caricia de %A en la cabeza y %V se tumba panza arriba.',
  '%A acaricia a %V en la cabeza con guantes. No da explicaciones.',
];


const PUNCH = [
  '%A le parte la cara a %V. Por fin %V tiene una excusa para esa cara.',
  '%A revienta a %V de un puñetazo y a %V se le cae un diente al suelo. Pensaba que era el móvil.',
  '%A le cruza la cara a %V. Mañana no va a poder masticar por ese lado.',
  '%A le parte una costilla a %V de un golpe. Dos meses sin poder reírse, igual que la gente con sus chistes.',
  '%A pega a %V hasta que deja de contestar. Ese era el objetivo.',
  '%A le borra la sonrisa a %V de un golpe, y de paso un trozo de diente.',
  '%A le tuerce la nariz a %V de una hostia. Ahora mira un poco a la izquierda.',
  '%A le revienta la nariz a %V. Con lo que la metía donde no le llaman, era cuestión de tiempo.',
  '%A le mete un puñetazo en el hígado a %V. El hígado ya venía castigado y ha pedido la baja.',
  '%A le da a %V en la mandíbula y ahora le cruje cada vez que bosteza.',
  '%A le pega a %V en la boca y %V se pasa la tarde buscándose los dientes con la lengua.',
  'El puñetazo de %A le deja la cara a %V igual que en la foto del DNI.',
  'Hostia de %A y a %V se le gira la cabeza como a los búhos. Ahora se ve el culo sin espejo.',
  '%A le parte el labio a %V. Hay quien paga por esos morros en una clínica.',
  '%A le pega a %V en la boca del estómago. %V pide perdón sin saber por qué, pero pide perdón.',
  '%V se cae al suelo con el primer puñetazo de %A. El segundo lo ha pedido el público.',
  'El puñetazo de %A le saca a %V la saliva, un empaste y la contraseña del banco.',
  '%A le da a %V un puñetazo en la oreja. Todavía le pita, y contesta al telefonillo cada dos minutos.',
  '%A le mete un gancho a %V y a %V se le olvida su nombre. Al despertar, elige uno peor.',
  '%V pone la otra mejilla. %A le agradece el gesto y le arrea el segundo puñetazo.',
  '%A le salta tres dientes a %V. El Ratón Pérez ha pedido refuerzos.',
  '%A le pone un ojo morado a %V de un puñetazo. Luego el otro, para que vaya a juego.',
  '%A le pega a %V dos veces en el mismo ojo. La segunda, por si no había quedado claro.',
  'Puñetazo de %A en el estómago y %V echa la cena, la comida y una pieza del Monopoly.',
  '%A le pega a %V y %V se da con la cabeza en la pared. Dos golpes por el precio de uno.',
  '%A le cambia la forma de la boca a %V. Ya no le da para soltar el chiste que tenía preparado.',
  '%A le da tal golpe a %V que le salta el móvil de la mano. El móvil sobrevive. %V, regular.',
  'A %V le fallan las piernas con el golpe de %A. Se sienta en el suelo y dice que ya tenía pensado sentarse.',
  '%A le mete un directo a %V en la frente y %V ve a su primera mascota. Le ha saludado.',
  '%A le da un puñetazo a %V en el estómago y a %V se le escapa el aire con ruido de globo.',
];

const SLAP = [
  'Bofetada de %A a %V. La han oído en el grupo de al lado y han pedido otra.',
  '%A abofetea a %V y le deja la palma marcada en la cara, con la línea de la vida y todo.',
  '%A le suelta un revés a %V. Ya tiene colorete para toda la semana.',
  'Bofetón de %A y %V se calla. Años de terapia ahorrados.',
  '%A le cruza la cara a %V. De lado a lado, que es por donde se cruza.',
  '%A abofetea a %V hasta que le pita el oído. %V dice «¿qué?» y %A se lo repite.',
  '%A le mete un bofetón a %V. Había lista de espera.',
  '%A le da una bofetada a %V y le sube el color. Llevaba semanas con cara de pared.',
  '%A le da un bofetón a %V que le gira la cara. Por el otro lado tampoco mejora.',
  'Bofetón de %A en toda la boca. A %V se le olvida lo que iba a decir y salimos todos ganando.',
  '%A le planta a %V un bofetón con la mano abierta. %V se queda con la boca abierta también.',
  '%A le calienta la cara a %V. Con lo caro que está el gas, un detalle.',
  '%V ha visto venir la mano de %A y aun así ha puesto la cara. La costumbre.',
  '%A le da un bofetón a %V y se le saltan las lágrimas. %V dice que es alergia. Será a los dedos.',
  'El bofetón de %A le saca a %V el chicle. El chicle era lo más inteligente que tenía en la boca.',
  'Revés de %A con anillo incluido. A %V se le queda grabada en la cara la fecha de la boda.',
  'La bofetada de %A suena tan bien que el grupo la quiere de tono de llamada. La cara la pone %V.',
  '%V se sujeta la mejilla y pregunta a qué viene eso. %A le pasa la lista.',
  'Dos bofetones de %A. El segundo porque el primero le quedó bien a %V en la cara.',
  '%A le da un guantazo a %V y se va a lavar la mano. Dos veces.',
  'La mano abierta de %A le cierra la boca a %V a media frase. Por fin algo que %V no termina de decir.',
  '%A le suelta un guantazo en la cara a %V y a %V se le sale un zapato. Nadie ha sabido explicarlo.',
  '%A abofetea a %V delante de todos. Dos aplauden y uno pide turno.',
  'Bofetón de %A y a %V se le queda la mejilla como un filete. Vuelta y vuelta, que la otra está cruda.',
  'El bofetón de %A termina la frase que %V estaba escribiendo. Por fin un punto final que se entiende.',
  '%A le da una bofetada a %V por si acaso. Y acierta, porque algo habría hecho.',
  '%A le da una bofetada a %V y le coloca la mandíbula. El dentista pedía cuatro mil.',
  'Del bofetón de %A, a %V se le ha caído la cara de saberlo todo. Debajo no había nada.',
  '%A le arrea tal bofetón a %V que en el pueblo su abuela se ha llevado la mano a la cara.',
  '%A le da a %V un bofetón de ida y vuelta. La vuelta ha dolido más.',
];

const BITE = [
  '%A le hinca el diente a %V y le sabe a champú barato. Repite.',
  '%A muerde a %V donde va a tener que dar explicaciones.',
  '%A le pega un bocado a %V y se le queda un trozo entre los dientes. %V le ha ofrecido un palillo.',
  '%A le deja los dientes marcados en el brazo a %V. %V ha ido a que se los tatúen encima.',
  '%A le muerde el cuello a %V. Mañana, bufanda. En agosto, también.',
  '%A muerde a %V hasta hacerle sangre. %V pregunta si hay sitio para quedarse a dormir.',
  '%A le muerde el brazo a %V. %V grita «¡ay!» y le acerca el otro.',
  '%A le muerde la oreja a %V. %V pide que le muerda la otra, para oírlo en estéreo.',
  '%V suelta un quejido con el mordisco de %A. Los vecinos han dado dos golpes en la pared.',
  '%A le muerde un pezón a %V por encima de la camiseta. Ahora la camiseta tiene ventilación.',
  '%A le deja a %V el cuello a mordiscos como un mapa del metro. Trasbordo en la nuca.',
  '%A le muerde el hombro a %V y se oye un «más abajo» que nadie reconoce haber dicho.',
  '%A le arranca a %V un trozo de oreja de un bocado. %V por fin escucha la mitad de las tonterías que dice.',
  '%A muerde a %V de broma y %V se lo toma muy en serio: ya se está quitando la camiseta.',
  '%A le muerde una nalga a %V. Sentarse, el jueves. Contarlo, nunca.',
  '%A le muerde el labio a %V y ahí se queda. %V intenta decir algo y le sale «zigue».',
  '%V va a tener que inventarse un perro. El mordisco de %A no hay quien lo explique.',
  '%A muerde a %V y deja más baba que marca. %V se la unta.',
  '%A muerde a %V y %V se agarra a lo primero que pilla. Es el culo de %A y ya no lo suelta.',
  '%A le clava los colmillos a %V. %V pregunta si ahora va a vivir para siempre. Dios no lo quiera.',
  '%A le muerde a %V justo donde se nota el pulso. Sabe lo que hace.',
  '%A le pega un bocado a %V. Había hambre y %V estaba ahí, sin servir para otra cosa.',
  '%A muerde a %V en el hombro y %V sisea. Ha sonado a olla exprés y a que lleva un año sin que le toquen.',
  '%A muerde a %V en la pantorrilla, como los perros a los carteros. %V cojea hasta el sofá.',
  '%A le muerde la nariz a %V. Sobresalía.',
  '%A muerde a %V en el culo. Había carne para rato y ha guardado un poco para mañana.',
  '%V se mira el mordisco de %A y pregunta si hay que ir a urgencias o repetir.',
  '%A muerde a %V y %V mira la marca con más ilusión de la que debería.',
  '%A le muerde la oreja a %V a mitad de un audio. El resto del audio se lo imagina cualquiera.',
  '%A muerde a %V para que se calle. %V se ha callado y ahora habla más que nunca, por si repite.',
];

const KICK = [
  '%A patea a %V fuera de la conversación. No se ha notado el hueco.',
  'Patadón de %A a %V que le recoloca los órganos. Y no a mejor.',
  'Patada de %A en el culo de %V. Se le ha quedado el zapato dentro y se lo está pidiendo por favor.',
  '%A le deja a %V un 42 marcado en el culo de una patada. Es la nota más alta que ha sacado.',
  '%A patea a %V y ni mira dónde cae. Pregunta si ha roto algo, y se refiere a los muebles.',
  '%A le da a %V con el pie. Con la mano habría sido demasiado honor.',
  '%A patea a %V en el suelo. Falta no hacía. Ganas había muchas.',
  'Patada de %A en el estómago. A %V por fin se le marca algo en la tripa: cinco dedos de pie.',
  '%A le mete a %V una patada que le quita el hipo, el sueño y una deuda.',
  '%A le da a %V con la puntera en el riñón. %V acaba de descubrir que tiene uno.',
  '%A le suelta a %V un puntapié en la cadera y %V tiene que andar de lado el resto del día.',
  '%A le planta a %V una patada en la cara. La suela ha salido perdiendo.',
  'Pisotón de %A con el tacón en el pie de %V. Ha cantado más agudo que en la ducha.',
  '%V dice que la patada de %A no le ha dolido. Lo dice a gatas y buscando el baño.',
  '%A le da una patada a %V en todo el orgullo. Mucho no había, pero le ha dado.',
  '%V intenta irse a gatas. %A se lo agradece, porque así le queda el culo a la altura del zapato.',
  '%A coge carrerilla y %V, en vez de apartarse, pregunta adónde va. Patada.',
  '%A le estampa el pie en la boca a %V. Para lo que salía de ahí, mejor un tapón.',
  '%A le patea la espinilla a %V. %V da saltitos y alguien le ha echado una moneda.',
  '%A le da una patada a %V y pide perdón. Le había dado en lo blando y quería darle en lo duro.',
  '%A le pone el pie en el pecho a %V y se hace la foto. %V sale con los ojos cerrados.',
  '%A le pisa la cabeza a %V. Suena como una bolsa de patatas: mucho aire y poca patata.',
  '%A le mete a %V una patada en la entrepierna, de abajo arriba y con puntera. A %V se le va la voz una octava.',
  '%A le da a %V una patada en la rodilla. Ahora dobla hacia los dos lados y %V sigue sin saber bailar.',
  '%A le arrea tal patadón en el culo a %V que le han salido hombreras.',
  'Patada de %A en el tobillo de %V, bajo la mesa. %V sonríe al grupo y llora por dentro.',
  '%A patea a %V fuera de la silla y se sienta en su sitio. El sitio todavía está caliente.',
  '%A le suelta a %V una patada de kárate que ha visto en un vídeo. Le sale regular, pero a %V le duele igual.',
  '%A manda a %V de una patada a tomar por culo. Ha escrito al llegar.',
  '%A le quita la silla a %V de una patada justo cuando se iba a sentar. %V la sigue buscando con el culo.',
];

const BONK = [
  '%A le da un mazazo a %V en la cabeza. Se le ha reiniciado algo y ha vuelto peor.',
  '%A le da golpes a %V hasta que se le quite la tontería. Van a hacer falta relevos.',
  '%A le rompe algo en la cabeza a %V. Se rompe el objeto, pero la tontería de %V sigue entera.',
  '%A le saca un chichón a %V. Es lo único que le va a crecer ya.',
  '%A le sacude la cabeza a %V de un golpe y caen dos ideas. Las dos eran de otra persona.',
  '%A le da un porrazo a %V y nadie pregunta por qué. Todos tenían ganas.',
  '%A le endiña a %V un capón a la antigua. Lo único que ha funcionado con esa cabeza.',
  'El porrazo de %A deja a %V viendo doble. Por fin tiene dos amigos.',
  '%A le da en la cabeza a %V y contestan desde dentro. Que no hay nadie, que vuelva mañana.',
  '%A le da dos golpes a %V en la cabeza, por si era el contacto. No era el contacto.',
  '%A le pega a %V dos veces en el mismo sitio. Si no sale la tontería, al menos se ablanda.',
  'El mazazo de %A le resuena a %V en los empastes. Lo único metálico que tenía.',
  '%A le da en la cabeza a %V y %V ve las estrellas. Es lo más cerca que va a estar de una.',
  '%A le da a %V en la cabeza y hay eco. Han aprovechado para cantar.',
  'El golpe de %A le corta a %V la lección que estaba dando. %V se queda con el dedo levantado y la boca abierta.',
  '%A le da un mazazo a %V en la frente, que es donde estaba el problema.',
  '%A le da a %V un golpe que le deja la cara en blanco un segundo. Se le ve cargando.',
  '%A le estampa la cabeza a %V contra la mesa. Alguien le ha pedido perdón a la mesa.',
  '%A le da un mazazo a %V y le quita dos centímetros. Se va a acordar en los conciertos.',
  '%A le da un porrazo a %V y %V dice «gracias, lo necesitaba». Que pase el siguiente.',
  '%A le da a %V con el mazo de las ferias y no suena la campana. Con esa cabeza, ni premio.',
  'Golpe de %A en la cabeza de %V por lo último que ha escrito. %V lo borra.',
  '%A le da un capón a %V y se hace daño en los nudillos. Ahí dentro hay cemento.',
  '%A le da a %V con la zapatilla, como hacían las madres. %V recuerda cosas que tenía olvidadas.',
  '%A le arrea a %V con la sartén, como en los dibujos animados. A %V le salen pajaritos, y los pajaritos se ríen.',
  '%A le da un coscorrón a %V antes de que termine la frase. Por la pinta que llevaba, mejor así.',
  '%A le da a %V en la cabeza con el móvil de %V. Se ha desbloqueado y hay cosas que nadie tenía que ver.',
  'El mazazo de %A deja a %V mirando a la pared con la boca abierta. Tardaron un rato en notar que había sido el golpe.',
  '%A le da un coscorrón a %V y %V se palpa la cabeza a ver si sigue ahí. Por desgracia, sigue.',
  '%A manda a %V a la cárcel de los salidos de un golpe en la cabeza. %V no recurre.',
];

// ─── LAS NUEVE EXPLÍCITAS VAN A TRES TIEMPOS, NO A DOS ──────────────────────
//
// Pedido del dueño con dos ejemplos suyos delante. Lo que había era esto:
//
//   «%V dice que le duele con la polla de %A entera en el culo, y no se
//    aparta ni un centímetro.»
//   «%V se queda con el culo abierto después. %A lo mira sin decir nada.»
//
// Y lo que faltaba, en sus palabras, era el COMPLEMENTO: «la guarra, pide más
// y más», «(y decide ir más profundo)». El acto y la reacción ya estaban; lo
// que no había era el tercer golpe, el que cierra y remata el chiste.
//
// Así que las 270 frases de FUCK, ANAL, CUM, SEDUCE, PREG, UNDRESS, SPANK,
// LICKASS y GROPE llevan ahora tres tiempos: ACTO · REACCIÓN · COMPLEMENTO.
// El tercero no siempre es una oración aparte —el primer ejemplo del dueño no
// lo es—, pero está en todas.
//
// LA CONDICIÓN QUE PUSO: «que no sea repetitivo en las frases». Un pool de
// treinta cierres que todos dicen «pide más» es peor que no tener el tercer
// tiempo. Medido antes de subir esto: entre 22 y 29 formas distintas de
// arrancar el complemento por pool de 30, y el «pedir/suplicar» como mucho en
// 6 de cada 30. Se dejó de cumplir (10 en FUCK, 11 en SPANK) y el 25 dic se
// reescribieron las cuatro que tienen comando: hoy cierran pidiendo 2 en FUCK,
// 1 en ANAL, 1 en CUM y ninguna en SPANK. No se vuelve a subir.
//
// Los cierres van de: escalada, decisión de %A, consecuencia al rato o al día
// siguiente, quién se entera, el detalle que delata, la cuenta que se pierde.
// Ninguno es un adjetivo pegado a %V —eso lo tumba la capa 44 de check.js— y
// ninguno repite el remate de otra frase del fichero.

// Treinta. Registro sucio, frases cortas. El chiste está en una de estas:
// la postura, quién no se esperaba llegar ahí, quién pidió parar, cómo se
// sienta al día siguiente. El golpe es %V. Ni «él» ni adjetivo en -o.
//
// Mojar de verdad: ritmo, lengua, dedos, tiempo. Entrar en seco no moja,
// enseña. El «tengo que mear» a veces no es el baño. El «para» de después
// es el centro pidiendo tregua, no un no. La película escupe y entra;
// eso duele y seca. Aquí se baja primero.
//
// ─── ESTE POOL ESTÁ EXENTO DE LA REGLA DE GÉNERO, Y ES DECISIÓN DEL DUEÑO ───
//
// Lo mismo vale para ANAL, CUM y SPANK: el dueño las dejó exentas igual que
// esta (septiembre de 2026). Y fuera de este fichero, para PIROPOS.
//
// La regla general del fichero es que ni %A ni %V tienen género: cualquiera del
// grupo cae en cualquiera de las dos menciones, así que una frase que dice «él»
// o cierra en -o falla el día que le toca a ellas, con su nombre delante. Eso
// vale para las demás acciones y `npm run check` lo vigila.
//
// Aquí NO. Dieciséis de estas treinta dan por hecho que quien recibe es mujer
// —coño, clítoris, moja, chorrea, el charco— y así es como se quieren. Se
// reescribieron una vez para hacerlas neutras y el dueño lo revirtió: «estaba
// bien así». Es su bot y su grupo; sabe quién lo usa y con quién.
//
// Queda escrito aquí para que no se vuelva a «arreglar» solo. Quien pase por
// este fichero buscando concordancias rotas: estas no lo son, son una decisión.
// Las demás acciones sí, y ahí sí hay que mirar.
const FUCK = [
  '%A se folla a la guarra de %V contra la pared. Se han caído dos cuadros y la zorra dice que todavía quedan tres.',
  '%A pone a %V a cuatro patas y se la mete hasta el fondo. La zorra pregunta si queda más. Queda, y se lo lleva puesto.',
  '%A le come el coño a %V y la muy puta le agarra del pelo y aprieta las piernas. %A lleva un minuto respirando por las orejas.',
  '%A se folla a %V encima de la mesa. La guarra ha tirado los platos, el frutero y la vergüenza. Hoy se cena fuera.',
  '%V se monta encima de %A y ahí ya no manda nadie más. La perra dijo «cinco minutos». Hay que cambiar hasta el colchón.',
  '%A se la mete a %V despacio y la sucia pide más fuerte. %A va todavía más despacio, y %V se está acordando de toda su familia.',
  '%A le separa las piernas a %V y se instala ahí con la lengua. La zorra ha dejado de hablar en castellano.',
  '%A se folla a %V de pie contra el armario. A la guarra le ha caído encima la ropa de invierno y dice que así no coge frío.',
  '%V dice que ya no puede más, bebe agua y se vuelve a subir encima de %A. La muy puta llama descanso a cambiar de postura.',
  '%A le mete dos dedos a %V y le come el coño a la vez. La muy puta se corre en medio minuto y le echa la culpa a la falta de costumbre.',
  '%A se folla a la perra de %V por detrás. %V se muerde el puño para no gritar. No ha servido: toda la escalera sabe ya cómo se llama %A.',
  '%A se folla a %V y le deja la espalda llena de arañazos. La guarra va mañana a la piscina solo para que le pregunten.',
  '%A se la mete a %V en el baño de un bar y hay cola fuera. A los de fuera la sucia les pide calma. A %A, todo lo contrario.',
  '%V le pide a %A que la folle hasta que se le olvide su nombre. Ha funcionado: la zorra acaba de firmar un paquete con el de %A.',
  '%A se folla a %V hasta dejarle las piernas temblando. La zorra ha ido a por agua y ha vuelto a gatas. Dice que ya que está así, que aproveche.',
  '%A le levanta una pierna a %V y entra hasta el fondo. La guarra ha dicho una palabra que no existe en ningún idioma, y se ha entendido.',
  '%V se arrodilla y se la chupa a %A sin que nadie se lo pida. La muy puta no había rezado tanto rato en su vida.',
  '%A se folla a %V y lo graban para verlo luego. La sucia ha pedido que se repita entero, porque en el primero salía con papada.',
  '%A le come el coño a %V hasta que la zorra se corre. %A sube con la barbilla chorreando y %V le señala otra vez para abajo.',
  '%A se la mete a %V y no se mueve. La guarra se lo monta ella sola hasta acabar. %A no ha movido un músculo y se lleva el mérito.',
  '%V dice que es la última vez. Lo dice montada encima de %A. Lo dijo el jueves pasado en la misma postura.',
  '%A se folla a la guarra de %V en el sofá y se oye un crujido. La zorra dice que siga, que ha sido el sofá. Ha sido la cadera.',
  '%A va a escupir antes de metérsela y no hace falta. La perra de %V está chorreando desde que leyó la mención.',
  '%A se folla a %V con las bragas a un lado, que no había tiempo de quitarlas. La zorra las da por perdidas: eran de un pack de seis.',
  '%A le mete la lengua a %V hasta donde llega. La zorra pide más. Más lengua no hay, así que ahora va la nariz.',
  '%V acaba con las rodillas en carne viva y %A todavía dentro. La guarra va a contar que se cayó de la bici. No tiene bici.',
  '%A se folla a %V hasta dejarla sin voz. La muy puta sigue pidiendo con gestos, y el gesto se entiende en todos los países.',
  '%A se la mete a %V mirándola a los ojos. A la sucia se le han ido los dos, uno para cada lado.',
  '%A se folla a %V dos veces seguidas. La segunda fue idea de la zorra. La tercera también, y ahí %A ya pidió agua.',
  '%V le pide a %A que no saque la polla. Se han dormido así, y la guarra dice que no había tenido un pijama mejor.',
];

// Treinta. El gif ya es el polvo: explícito, por el culo, al azar.
// La frase comenta lo que se ve —cara, sonido, el para, el hondo—. El salto al
// día siguiente vale SOLO como tercer tiempo, para rematar, nunca como escena:
// si la frase se va del sitio antes de contar el acto, se cae el chiste.
// El golpe es %V. Ni «él» ni adjetivo en -o.
const ANAL = [
  '%A se la mete por el culo a la guarra de %V a mitad de un mensaje. Ha llegado así: «sí, mañana a las ocho te aaaaaaa».',
  '%A le abre el culo a %V y entra despacio. La muy puta empuja hacia atrás sola. Despacio duró exactamente cuatro segundos.',
  '%V cuenta baldosas con la polla de %A en el culo. La perra va por la cuarenta y no quiere que pare. Le falta media pared.',
  '%A se la clava a %V por detrás hasta el fondo. La guarra suelta un «ay», luego un «uy» y luego un «ahí».',
  '%V quiere por el culo, pero «con cuidado». A los dos minutos la zorra le está gritando a %A que el cuidado lo deje para la vajilla.',
  '%A le escupe en el culo a %V y se la mete. La sucia dice «qué detalle» y empuja para atrás.',
  '%A le revienta el culo a %V y la zorra muerde la almohada. Van dos almohadas. La tercera ya la tenía preparada en la mesilla.',
  '%A entra en el culo de %V y se queda dentro. La guarra no quiere que salga. Le engancha el tobillo con el pie por si acaso.',
  '%V presume de que por el culo ni se entera. A la muy puta se lo han metido y se ha enterado ella, el casero y el piso de enfrente.',
  '%A pone a %V a cuatro patas y le folla el culo sin prisa. La perra se ha pedido el día libre.',
  '%A se la mete a %V por detrás y le tira de la coleta. La zorra ha relinchado. Nadie se lo había pedido.',
  '%A le folla el culo a %V hasta ponerle los ojos en blanco. La sucia ha visto a Dios y le ha dicho que ahora no, que está ocupada.',
  '%V se abre el culo con las dos manos y le dice a %A que pase, que está en su casa. A la muy guarra solo le falta poner felpudo.',
  '%A y la guarra de %V en el baño de una fiesta, por el culo y sin cerrar la puerta. Han dicho que se le había atascado la cremallera. Llevaba falda.',
  '%V tiene la polla de %A en el culo y dos dedos en la boca. La zorra está ocupada por los dos extremos. Aún le queda un pulgar, y lo ha levantado.',
  '%A le mete solo la punta por el culo a %V y la muy puta se corre. Con la punta. El resto ni lo ha estrenado.',
  '%A se folla el culo de %V de lado, viendo una serie. La perra quiere más volumen y más fuerte, en ese orden.',
  '%V dice que le duele con la polla de %A entera en el culo, y no se aparta ni un centímetro. La guarra pide más y más.',
  '%A le abre el culo a %V con los dos pulgares y se la mete entera. La guarra dice «¿ya?», pero con la voz de haberse tragado un silbato.',
  '%A le folla el culo a %V y le frota el coño a la vez. La muy puta no sabía por cuál correrse y se ha corrido por los dos.',
  '%V se queda con el culo abierto después. %A lo mira sin decir nada. Y decide ir más profundo.',
  '%A pone a %V contra el lavabo y le da por el culo. La zorra ha arrancado el grifo. Con el agua por los tobillos dice que nadie se mueva, que casi.',
  '%A le entra por el culo a %V hasta donde cabe. Cabe toda, y la sucia mira hacia atrás por si ha entrado también %A.',
  '%V quiere que le den más fuerte por el culo. %A cumple. La guarra va a desayunar de pie y sin dar explicaciones.',
  '%A le pregunta a %V de quién es ese culo mientras se lo folla. «Tuyo», dice la guarra, y le ofrece las escrituras.',
  '%A entra por el culo de %V y la perra empuja tanto hacia atrás que se han caído de la cama. Siguen en el suelo, sin despegarse.',
  '%A le deja el culo abierto a %V. La zorra anda con las piernas separadas y dice que es del gimnasio. El gimnasio lleva un año sin verla.',
  '%A se la clava a %V por el culo delante del espejo. La zorra se ha visto la cara y se ha pedido el teléfono.',
  '%A se la mete por el culo a %V y entra a la primera. La muy puta venía de casa con la ducha dada, el lubricante puesto y la postura ensayada.',
  '%A acaba dentro del culo de %V y se queda a vivir ahí. La guarra aprieta y pregunta si le va a pagar alquiler.',
];

// OTRO MENSAJE. No va en el caption. Humilla a quien ha pedido el comando,
// delante del grupo, por usar un gif de pago como único contacto. No habla
// del gesto de arriba: habla de %A.
//
//   · El objetivo es SIEMPRE %A. Nunca %V.
//   · No repitas el chiste de arriba.
//   · Sirve para todas las acciones, así que no menciones ninguna en concreto.
//   · Ni «él» ni adjetivo en -o: cualquiera del grupo cae aquí.
//
// Lo que hiere no es el taco ni el cristal. Es esto, y está medido:
// el grupo es el público; %A acaba de fingir contacto; el roast niega
// no el gag, sino el derecho a haberlo fingido. Nadie te elige. Esto
// es lo más cerca que has estado. Lo estás haciendo con testigos.
const ROAST_USUARIO = [
  '%A manda el gif y deja el móvil boca abajo, por si le dicen que no.',
  '%A espera a que le contesten al gif. Coge una silla, %A, que esto va para largo.',
  '%A, una mención y un gif. En persona te cagas encima antes de abrir la boca.',
  '%A, has pagado para que un dibujo haga lo que a ti no te sale ni ensayando.',
  '%A, el gif lo ha hecho todo. Tú has puesto el dedo, y casi fallas.',
  '%A, un dibujito hace lo que tú no te atreves y encima lo pagas tú. Cobardía con recargo.',
  '%A se gasta el aura en un dibujito que tiene más contacto humano que %A.',
  '%A ha tenido que pagar para relacionarse. Como los puteros, pero con gifs.',
  '%A, en persona esto no lo haces ni con tres copas. Con cinco lo haces mal.',
  '%A, mandar un gif de anime no cuenta como vida social. Lo he consultado.',
  '%A tenía a esa persona a un mensaje de distancia y le ha mandado un dibujo.',
  '%A, te fundes el aura en gifs y luego te extraña verte a la cola del puto ranking.',
  'A %A le sale más barato un gif que una cita. En la cita además hay que hablar.',
  '%A se ha gastado el aura en un gif. Va a ser el mejor momento de su semana, y ya ha pasado.',
  '%A, mandas gifs porque tu cara en persona no hay aura que la pague.',
  'Los gifs de %A tienen más vida que %A. Por lo menos se mueven.',
  '%A, te gastas el aura en gifs de cosas que en tu puta vida te van a pasar.',
  '%A, el gif dura tres segundos. Llevas más tiempo mirando si alguien se ha reído.',
  '%A, el comando no te va a contestar. La persona tampoco.',
  '%A, un gif no cuenta como haberlo hecho. Ya te gustaría, pero no.',
  'Lo más valiente que ha hecho %A hoy lo ha dibujado otro y lo he cobrado yo.',
  '%A se ha reído a solas con su propio gif. Se ha oído desde aquí.',
  '%A va a acabar sin un puto duro de aura, y todo en gifs que no ha mirado ni Dios.',
  '%A, has cambiado aura por un dibujo. Hasta los que compraron NFT se están riendo de ti.',
  'Yo cobro y %A paga. Es la relación más estable que ha tenido.',
  '%A sigue mirando la pantalla por si el gif hace algo más. No, %A. Se repite.',
  '%A, el gif da ternura. Tú das motivos para bloquear.',
  '%A paga gifs igual que otros pagan rondas: para que alguien le dirija la palabra.',
  '%A, llevas más abrazos en gif que en persona.',
  '%A se esconde detrás de un gif. Se le ven el culo y las intenciones.',
];


// COSQUILLAS. La risa involuntaria: %V no elige reirse y ahi esta el chiste.
// Nadie sale digno de esto, y menos quien la recibe.
const TICKLE = [
  '%A le hace cosquillas a %V en la axila. Para %V, risas. Para %A, una ducha en cuanto acabe.',
  '%A le busca las cosquillas a %V y las encuentra a la primera. %V las llevaba puestas por todo el cuerpo.',
  '%V acaba en el suelo por las cosquillas de %A y aprovecha para barrer. Con la espalda.',
  '%A le encuentra a %V unas cosquillas nuevas. Toda la vida en ese cuerpo y se las tienen que enseñar de fuera.',
  '%V se ríe como una foca con las cosquillas de %A y hasta da palmas. Solo falta el pez.',
  '%V le ofrece dinero a %A para que pare las cosquillas. Luego le ha ofrecido más para que siga.',
  '%V se dobla tanto con las cosquillas de %A que se ha visto los pies. Se han saludado.',
  'Diez segundos de cosquillas y %V ya está negociando. Desde el suelo se negocia peor.',
  '%A le hace cosquillas a %V con un dedo. Uno. %V ha despertado al edificio.',
  '%V dice que odia las cosquillas y se ha levantado la camiseta para que %A no se equivoque de sitio.',
  '%V se queda sin aire con las cosquillas de %A. Lo recupera, lo gasta en decir «otra vez» y se vuelve a quedar sin él.',
  '%V se escapa de las cosquillas de %A corriendo en círculos. Ha pasado cuatro veces por delante de la puerta.',
  '%A pregunta si para ya con las cosquillas. %V dice que sí y le vuelve a colocar la mano donde estaba.',
  '%A le hace cosquillas a %V con una mano y con la otra contesta mensajes. %V no ha recibido tanta atención en su vida.',
  '%V se tapa las costillas y %A va a por las rodillas. Tiene cosquillas en las rodillas. Vino mal de fábrica.',
  '%V dice que las cosquillas de %A no le hacen gracia. Lo dice con las piernas cruzadas y buscando un baño con la mirada.',
  '%A ha parado las cosquillas hace un minuto. %V se sigue riendo, y ya empieza a dar miedo.',
  'Cosquillas de %A y %V suelta un chillido que ha abierto dos garajes.',
  '%V aguanta tres segundos de cosquillas con cara de póker. Al cuarto ha enseñado las cartas y las muelas.',
  '%A encuentra las cosquillas de %V en la planta del pie y se lleva una patada sin querer. Queriendo un poco.',
  'Un minuto de cosquillas de %A y %V ya ha hecho más abdominales que en toda su vida.',
  '%A va a por las costillas de %V y a %V se le cae el móvil. Primero mira el móvil. Luego se sigue riendo.',
  'Las cosquillas de %A le pillan a %V escribiendo. Al grupo le llega un mensaje que solo dice «jsjsjajdkd».',
  '%V jura que no tiene cosquillas. %A le toca una vez el costado y se acaba el juramento.',
  '%V se retuerce tanto con las cosquillas de %A que ha acabado con la camiseta al revés y un zapato en la mano.',
  '%A solo amaga con las cosquillas y %V ya se está riendo. A %V le basta con ver venir los dedos.',
  '%V pide tregua entre carcajadas. %A la concede, cuenta hasta dos y la rompe.',
  '%A usa las cosquillas para que %V confiese. %V confiesa cosas que nadie le había preguntado.',
  '%V ha aprendido a protegerse las costillas. %A ha aprendido dónde está el cuello.',
  '%V se ríe tanto con las cosquillas de %A que se queda sin voz. El grupo quiere saber cuánto dura el efecto.',
];

// DE LA MANO. El gesto mas inocente de la lista y por eso el mas incomodo: no
// pasa nada, y justo por eso %V le da mil vueltas. El chiste es la lectura de
// mas, no el contacto.
const HANDHOLD = [
  '%A entrelaza los dedos con %V y %V aprieta de vuelta antes de pensarlo. Tanto ir de independiente para esto.',
  '%V le da la mano a %A y %A le mira las uñas. Luego la cara. Luego se lo piensa.',
  '%A le da la mano a %V y tira. %V se deja llevar sin preguntar, como un carro del súper.',
  '%A le coge la mano derecha a %V y le nota el callo. Han decidido no hablar de eso.',
  '%A y %V van de la mano y hay una farola en medio. No ha soltado nadie. La farola, tampoco.',
  '%V mira alrededor por si hay testigos de la mano de %A. Hay un grupo entero, y dos ya están escribiendo.',
  '%A le coge la mano a %V para tomarle el pulso. Se lo ha devuelto a ciento ochenta.',
  '%V suelta la mano de %A para rascarse el culo y se la vuelve a dar. %A lo ha visto todo y no ha dicho nada.',
  '%A le coge la mano a %V en plena discusión. %V iba ganando y ahora ya no se acuerda de qué.',
  '%A le coge las dos manos a %V. Es la única forma de que deje de escribir gilipoyeces.',
  '%A le suelta la mano a %V y %V se la queda mirando. No se la ha lavado desde entonces.',
  '%A le tiende la mano a %V y %V le choca los cinco. %A sigue con la mano puesta, esperando a que lo entienda.',
  'Con la mano de %A agarrada, %V pasa a contestar en el grupo con monosílabos. Con una sola no da para más.',
  '%V coge la mano de %A y se la pone en el muslo. Dice que tenía frío en el muslo.',
  '%V dice que darse la mano no significa nada. Ya ha mirado fechas y un salón para doscientos.',
  '%V tiene la mano sudada y %A se la coge igual. Eso es amor o no tener tacto.',
  '%A busca la mano de %V sin mirar y la encuentra a la primera. %V sabía muy bien dónde dejarla.',
  '%A entrelaza los dedos con %V y se hacen un lío. Han tenido que contarlos para ver cuáles eran de cada cual.',
  '%A entrelaza los dedos con %V y a %V le cruje un nudillo. Momento arruinado.',
  '%A le ofrece la mano a %V como si fuera un favor. %V la coge como si fuera un premio.',
  '%V intenta escribir con la mano libre y manda «hosla». Todo el grupo sabe por qué.',
  'La mano de %A está helada y %V se queja. Y se la mete en el bolsillo para calentarla.',
  '%A y %V no se sueltan la mano ni para ir al baño. En la cola no le ha parecido romántico a nadie.',
  '%V le aprieta la mano a %A como si estuviera pariendo. %A ya no siente tres dedos.',
  '%A le roza los dedos a %V al pasarle el mechero. %V ya tiene pensado el nombre del perro.',
  '%V dice que sabe leer la mano y se la pide a %A. Le ha visto una vida larga, y a %V en todas las fotos.',
  '%A le suelta la mano a %V y se la encuentra naranja. %V venía de comer gusanitos.',
  '%A le da la mano a %V delante del grupo. Alguien ha escrito «vivan los novios» y %V ha dado las gracias.',
  '%V aprieta la mano de %A cada vez que pasa alguien que le cae mal. Hoy van nueve.',
  '%A y %V van de la mano y se cruzan con alguien del grupo. %V ha soltado tan rápido que le ha dado un codazo a una señora.',
];


// MIRAR FIJO. La unica accion de la lista en la que no se toca a nadie y aun
// asi es la mas invasiva. %A no hace nada; el que se descompone es %V.
const STARE = [
  '%A se queda mirando a %V. %V ha sonreído, ha dejado de sonreír y ha pedido perdón, en ese orden.',
  '%A le clava los ojos a %V. %V se ha mirado la bragueta por si acaso.',
  '%A observa a %V sin decir nada y %V empieza a explicarse sin que nadie pregunte.',
  '%A clava la vista en %V y %V se ha sentado de cuatro formas distintas. En ninguna parece una persona.',
  '%A mira a %V con la cara de quien lee los ingredientes y encuentra uno raro.',
  '%V se cambia de sitio y la mirada de %A va detrás, como la de los cuadros de las iglesias.',
  '%A no le quita la vista de encima a %V. %V se ha tocado el pelo, la nariz y la cartera. Sigue todo ahí.',
  '%A le clava los ojos a %V y %V se va corriendo a borrar tres mensajes. El malo era otro.',
  '%V pregunta «¿tengo algo en la cara?». %A le sigue mirando. La respuesta era «la cara».',
  '%A mira a %V y %V se ha puesto a mirar el techo. En el techo no hay nada. Se lo sabe de memoria.',
  '%A mira a %V y %V saluda con la mano. %A no saluda. %V ha fingido que espantaba una mosca.',
  '%A mira a %V y sonríe con un solo lado de la boca. %V ha llamado a casa para ver si están todos bien.',
  '%V le aguanta la mirada a %A cuatro segundos. Luego ha dicho que le había entrado algo en el ojo. En los dos.',
  '%A mira a %V y no dice nada. %V ya se ha insultado por su cuenta, para ir adelantando.',
  '%A le clava la vista a %V y a %V se le olvida cómo se anda. Se ha ido de ahí moviendo los dos brazos a la vez.',
  '%A mira a %V con la cabeza ladeada, como un perro decidiendo si muerde.',
  '%V termina de hablar y %A le sigue mirando. %V repite la última frase por si acaso, y empeora.',
  '%V nota los ojos de %A encima y suelta una risita. Ha sonado a juguete de perro.',
  '%A mira sin decir ni una palabra y ya ha dicho más que %V en todo el día.',
  '%V se esconde detrás de una planta. %A sigue mirando a la planta.',
  '%A mira fijo a %V hasta que %V confiesa. No había nada que confesar, pero ahora hay dos cosas.',
  '%A mira a %V desde la otra punta. %V ha salido por la ventana. Era un bajo, y ha sido igual de triste.',
  '%A no aparta la vista y a %V se le pone la cara como un semáforo. Han frenado dos coches.',
  '%A observa a %V como se mira un yogur caducado: todavía podría ser, pero para qué arriesgar.',
  '%V mira el móvil para escapar de los ojos de %A. Estaba apagado y se ha visto la cara. Ahora tiene dos problemas.',
  '%A entrecierra los ojos mirando a %V, como quien busca dónde está el fallo. Hay varios.',
  '%A le mira en silencio y %V lo rompe con un «parece que va a llover». No hay ni ventana.',
  '%A mira a %V sin parpadear y a %V le empieza a picar el ojo por los dos.',
  '%A mira fijo a %V hasta que %V se gira para ver si hay alguien detrás. No hay nadie.',
  '%A se queda mirando a %V sin decir nada y %V revisa su foto de perfil por si tiene algo raro.',
];

// REIRSE. La unica accion que no toca a %V y le deja marca igual: la burla
// delante del grupo. El chiste NO es el chiste de %V — es que %V no lo era.
const LAUGH = [
  'La risa de %A empieza cuando %V termina de hablar. %V lo entiende a la tercera.',
  '%A suelta la carcajada antes de que %V termine la frase. %V la ha terminado igual, y la segunda mitad era peor.',
  '%A se ríe y %V pide que le cuenten el chiste. Le han pasado un espejo.',
  'A %A se le saltan las lágrimas de risa con %V. %V ha dicho que no era para tanto y han vuelto a saltar.',
  '%A suelta una sola risa por la nariz mirando a %V. Con eso se ha cargado cuatro años de terapia.',
  '%A se ríe de %V y %V se ríe también, por disimular. No ha colado.',
  '%V dice «lo digo en serio» y %A se ha tenido que sentar de la risa.',
  '%A se ríe tanto que no puede explicar de qué. Solo consigue señalar, y señala a %V.',
  '%V siempre quiso hacer reír a alguien. %A se está riendo. No ha sido por el chiste, ha sido por la cara.',
  '%V cuenta un drama y %A se ríe en el peor momento. %V lo ha vuelto a contar más despacio, y ha sido peor.',
  '%A se ríe de %V sin prisa, como quien tiene toda la tarde y bastante material.',
  '%V pregunta «¿qué?» y %A se ríe más. Cada «¿qué?» de %V son diez segundos extra.',
  '%A se ríe de %V dando golpes en la mesa. Se han caído dos vasos y la autoestima de %V.',
  '%A deja de reírse, se seca los ojos, mira a %V y vuelve a empezar.',
  '%A se ríe de %V y luego pide perdón. El perdón llega entre carcajadas, así que no vale.',
  '%A se ríe y dice «nada, cosas mías». Las cosas suyas llevan la foto de %V.',
  '%A se aguanta la risa con los mofletes hinchados. Se le ha escapado toda encima de %V, con perdigones.',
  '%A se ríe de %V y ya está bajando gente de otros pisos a ver qué pasa.',
  '%V no ha dicho nada todavía y a %A ya le ha dado la risa. Dice que así va ganando tiempo.',
  '%A se ríe tan fuerte que salta la alarma de un coche. %V todavía iba por el principio de la historia.',
  '%A se ríe de %V con los ojos cerrados. Se sabe la cara de memoria y le sigue funcionando.',
  '%V sube la voz por encima de la risa de %A. Ahora se oyen las dos cosas, y la voz da más risa.',
  '%A se ríe de %V con esa risa que se contagia. Se contagió a todos menos a %V.',
  '%V se enfada y %A se ríe más. Con la cara de enfado, %V parece un bebé haciendo fuerza.',
  '%A se ríe de %V y le saca una foto, para poder reírse luego en casa.',
  '%A se ríe de %V con la boca tan abierta que %V le ha contado los empastes. Algo tenía que hacer mientras.',
  'A %A se le escapa un ronquido de cerdo en mitad de la risa. Se ha reído del ronquido, y luego otra vez de %V.',
  '%A se ríe de %V hasta acabar en el suelo. %V le ha pasado por encima con toda la dignidad que le quedaba y ha tropezado.',
  '%A se ríe de %V y le pide que lo repita, para reírse otra vez. %V lo repite.',
  '%A se ríe de %V en un audio de un minuto que solo tiene risa. %V lo escucha entero.',
];

// LANZAR. Violencia comica, sin sangre: lo que duele es lo que dice el gesto.
// Se lanza lo que sobra, y el remate esta casi siempre en lo que %A hace
// DESPUES: sacudirse las manos, no mirar, seguir a lo suyo.
const YEET = [
  '%A agarra a %V y le lanza tan lejos que %V vuelve en autobús.',
  '%A lanza a %V por los aires. En el balcón del cuarto le han pedido que no mire.',
  '%A lanza a %V y %V aterriza de cara. Los dientes han seguido un rato más.',
  '%A lanza a %V y se pone la mano de visera para ver dónde cae. No cae.',
  '%A agarra a %V, da tres vueltas y suelta. Es récord de lanzamiento de martillo en su pueblo.',
  '%A lanza a %V por los aires y el grupo se aparta, para que no le dé a nadie. Qué buena gente.',
  '%A lanza a %V al contenedor y entra limpio. Al de orgánico, que %A recicla.',
  '%V se va por el aire con la frase a medias. A %A no le interesaba el final.',
  '%A lanza a %V al otro lado de la habitación. Había una mesa. Ahora hay dos medias mesas.',
  '%A tira a %V por el hueco de la escalera. Se oyen siete golpes y un «estoy bien» que no se ha creído nadie.',
  '%A intenta lanzar a %V y se le cae en un pie. Al segundo intento, ya con rabia, %V ha cruzado dos calles.',
  '%A lanza a %V tan lejos que a %V le da tiempo a escribir su testamento antes de tocar suelo.',
  '%V le pide a %A bajar. Bajaba igual, solo que no como quería.',
  '%A lanza a %V por los aires por un comentario de más. %V aterriza pensando cuál de todos fue.',
  '%A lanza a %V y %V se hace un selfi en pleno vuelo. Ha salido movido, y es el mejor que tiene.',
  '%A lanza a %V y el grupo levanta carteles con la nota. Un cuatro. Ha doblado las rodillas.',
  '%A lanza a %V contra la pared y se ha quedado la silueta marcada. Dicen que la dejen, que tapa una humedad.',
  '%A lanza a %V al agua. El agua se ha apartado.',
  '%A lanza a %V con una mano, que en la otra tenía el café. No ha derramado ni una gota.',
  '%A lanza a %V y se lava las manos. Luego se las ha vuelto a lavar.',
  '%A lanza a %V por la ventana del chat. %V aterriza en el grupo de la familia.',
  '%V sale volando y aún le da tiempo a escribir «ayuda» en el grupo. Nadie ayuda.',
  '%A lanza a %V agarrándole de la capucha. %V ya está a tres calles y la capucha sigue en la mano.',
  '%A lanza a %V lo más lejos posible del grupo. %V vuelve a entrar con el enlace de invitación.',
  '%A lanza a %V por encima del grupo. Nadie ha levantado la vista del móvil. Ha sonado un plof y han seguido.',
  '%A lanza a %V tan lejos que a %V le llega el aviso de roaming.',
  '%A lanza a %V y %V mueve los brazos por si vuela. Le ha pasado igual que cuando habla: mucho ruido y al suelo.',
  '%A lanza a %V y %V cae de pie. Luego se ha ido hacia atrás y ha caído de culo, y eso es lo que está en vídeo.',
  '%A lanza a %V y el grito se va apagando a lo lejos. A mitad ha parado a coger aire y ha seguido.',
  '%A carga a %V al hombro como un saco de patatas y al sofá. %V rebota dos veces.',
];

// MATAR. La mas seca de todas. Frases cortas, sin adornos: se acaba con alguien
// y se acaba la conversacion. El humor esta en la calma de %A, no en la sangre.
//
// Y SIN ARMA. Aqui habia un pool de DISPARAR con treinta frases de tiros, y era
// bueno — pero los gifs de esta categoria son de cuchillo, de espada y de lo
// que haga falta. Una frase que dice «le dispara» debajo de un gif de un
// cuchillo es justo lo que este fichero lleva media docena de comentarios
// diciendo que no se hace: el comando enseña una cosa y dice otra. Asi que
// ninguna frase nombra el arma, y valen para cualquier gif que traiga la web.
const KILL = [
  '%A mata a %V y le cierra los ojos. Luego le cierra la boca, que ha costado bastante más.',
  '%V empieza a pedir perdón y %A le mata en la segunda palabra. El perdón se queda a medias.',
  '%A acaba con %V en un segundo y medio. El medio segundo fue por educación.',
  '%A mata a %V y el forense ha puesto «causa natural». Lo natural era que pasara.',
  '%V dice «no hay huevos» y %A le mata. Había.',
  '%A mata a %V y el grupo ya se está repartiendo sus cosas. Lo más peleado ha sido el cargador.',
  '%A mata a %V y tacha una línea en la libreta. Justo debajo ponía «pan».',
  '%A mata a %V a media palabra, y la palabra era «perdón».',
  '%A mata a %V y se queda con la contraseña del wifi. Era lo único que quería.',
  '%A mata a %V delante de ocho testigos. Los ocho estaban mirando el móvil, qué casualidad.',
  '%A mata a %V por un visto. %V juró que no lo había leído, y lo juró en línea.',
  '%A mata a %V y %V resucita para decir la última palabra. %A le ha vuelto a matar.',
  '%A se carga a %V y pide perdón al grupo. Al grupo, no a %V.',
  '%A mata a %V. En el velatorio se ha acabado antes el café que la pena.',
  '%A mata a %V. En la esquela pone nombre, apellidos y «por fin».',
  '%A mata a %V en el descanso. Ha vuelto con dos minutos de sobra y un bocadillo.',
  '%A mata a %V y %V cae encima de la alfombra buena. A %A lo de la alfombra sí le ha dolido.',
  '%A le quita a %V las ganas de contestar. Y el resto también.',
  '%A mata a %V y le coge el móvil. Ha leído los chats y ahora lo siente todavía menos.',
  '%A mata a %V a mitad de un audio. Siete minutos de audio. Cualquier juez lo entiende.',
  '%A mata a %V justo cuando iba ganando la discusión. Técnicamente, la ha perdido.',
  '%V intentó negociar para que %A no acabara con todo. %A no negocia con gente que escribe «jajaj» con una sola j.',
  '%A mata a %V con un mensaje a medias. El grupo ha estado dos días viendo el «escribiendo…».',
  '%A mata a %V y lo entierra todo en el jardín. Los tomates de este año han salido con mala cara.',
  '%V pide un último deseo. %A mira el reloj, dice que no y le mata.',
  'El último pensamiento de %V fue que tenía que haber salido del grupo antes.',
  '%A mata a %V y en la lápida ha puesto «visto a las 23:47».',
  '%A mata a %V y %V va hacia la luz. Han apagado la luz.',
  '%V se esconde detrás de alguien del grupo y ese alguien se aparta. %A acaba con %V y da las gracias por la colaboración.',
  '%A liquida a %V y el grupo manda stickers de condolencias en treinta segundos.',
];

// DAR DE COMER. Parece la mas tierna y es una de sumision: quien abre la boca
// pierde. El chiste es que %V acepta, no que %A ofrezca.
const FEED = [
  '%A le acerca la cuchara a %V y %V abre la boca a dos metros. Se le han visto las anginas.',
  '%V come de la mano de %A sin protestar. Para algo que le dan gratis, no iba a ponerse con dignidades.',
  '%A le mete un bocado a %V en la boca y %V dice «gracias» sin tragar. Ahora también ha comido %A.',
  '%A se cuenta los dedos después de darle un bocado a %V. Están todos. Hoy.',
  '%V mira el plato de %A como los perros debajo de la mesa. Ha caído un trozo de pan y no ha llegado al suelo.',
  '%A le mete la comida en la boca a %V. %V tiene dos manos, carné y derecho a voto.',
  '%V le dice a %A que no tiene hambre. Se ha comido lo suyo, lo de %A y el adorno del plato.',
  '%A prueba la cuchara, pone mala cara y se la mete en la boca a %V. %V se lo ha tragado por educación.',
  'Cada cucharada que le mete %A a %V es un rato de silencio. Que no pare.',
  '%A le limpia la boca a %V con el pulgar. %V le ha chupado el pulgar y ha dicho que llevaba salsa. No había salsa.',
  '%V come de la cuchara de %A sin preguntar qué es. Era comida de gato, y ha repetido.',
  '%A le mete la cuchara a %V hasta la campanilla. %V ni ha tosido, y en el grupo se han mirado.',
  '%A le da la sopa a cucharadas a %V. %V sorbe como un desagüe y en las mesas de al lado han pedido la cuenta.',
  '%A le acerca el bocado a %V y lo retira. %V ha mordido el aire, y encima con ganas.',
  '%V mastica lo que le ha dado %A y pone los ojos en blanco de gusto. Era pan.',
  '%V come lo que le da %A y se mancha hasta las cejas. Había usado la boca de orientación.',
  '%A le da de comer a %V, le palpa el brazo y mira el horno. %V pide más patatas.',
  '%V cierra los ojos mientras %A le da de comer. Eso es mucha confianza o muy poca cabeza.',
  '%A le da un bocado a %V y %V se lo traga sin masticar. Las serpientes también hacen eso, y luego se tumban una semana.',
  '%A le saca la cuchara de la boca a %V. Ha salido limpia, doblada y con marcas de dientes.',
  '%A reparte comida: a los demás en el plato, a %V en la boca. %V no pidió el cambio y no lo rechaza.',
  'Cucharada a cucharada, %V se va arrimando a %A. Al llegar el postre ya estaba en sus rodillas.',
  '%V come tan rápido de la mano de %A que se ha tragado el ticket.',
  '%A le sopla la cuchara a %V. Era gazpacho, y %V ha esperado a que se enfriara.',
  '%A le da chocolate a %V y %V se relame. Se ha dejado el bigote puesto y nadie le ha avisado.',
  '%A le da el último bocado a %V y le dice «muy bien». %V ha meneado el culo en la silla.',
  '%A le mete a %V en la boca un bocado que no cabe. %V ha dicho que cabe. Llevan ahí diez minutos.',
  '%A le pone a %V una patata frita en la boca y se queda con la mitad. %V se da cuenta tarde.',
  '%A le da a %V la última croqueta, y se la da en la boca. Hay matrimonios con menos compromiso.',
  '%A le da a %V un trozo de su pizza: el borde. %V se lo come igual.',
];

// EL FINAL. Registro de FUCK y ANAL: explicito de verdad, no insinuado. Lo que
// cambia es el momento — aqui ya paso todo y lo que se cuenta es como queda
// %V: lo que traga, lo que le chorrea, los dos segundos de mas que sigue ahi.
//
// Y el chiste sigue apuntando a %V. %A acaba y se va; el que se queda con la
// escena encima es el otro.
const CUM = [
  '%A se corre dentro de la guarra de %V. La zorra cierra las piernas para que no se caiga nada. Ha llegado al baño andando como un pingüino.',
  '%A se corre en la cara de %V. La muy puta se lo reparte como la crema de noche: de dentro hacia fuera y sin olvidar el cuello.',
  '%A acaba en la boca de %V. La sucia se lo traga y abre la boca para enseñarla vacía. Ahora pregunta qué hay de postre.',
  '%A se corre en las tetas de %V. La perra se mira el escote y dice que ese collar no lo tenía.',
  '%A se vacía dentro de %V. La guarra le da dos palmadas en el culo, como a quien ha aparcado bien a la primera.',
  '%V se pone de rodillas, abre la boca y saca la lengua. %A se corre. Ni en el dentista se ha portado tan bien la muy puta.',
  '%A se corre en el culo de %V y se lo extiende con la polla. La zorra dice que la otra nalga se va a poner celosa.',
  '%A se corre en la boca de %V. La muy puta paladea y adivina la cena. Ha acertado hasta la guarnición.',
  '%V quiere que se corra dentro. %A se corre y la guarra le da las gracias, con una educación que en el chat no se le conoce.',
  '%A se corre y a %V le da en el ojo. La zorra lo cierra, abre el otro y dice que ahí también cabe.',
  '%A le llena la boca de leche a %V y justo le hacen una pregunta. La sucia contesta que sí con la cabeza y los mofletes hinchados.',
  '%A acaba en el coño de %V. La guarra se sube las bragas a toda prisa. Eso, dice, se lo lleva para casa.',
  '%A se corre encima de %V y le hace una foto. La zorra posa. Y pide copia.',
  '%A y %V se corren a la vez, y la zorra grita por los dos. Han aplaudido desde el edificio de enfrente.',
  '%A se corre en el pelo de %V. La perra sale a la calle con un mechón tieso. Dos personas le han preguntado qué gomina usa.',
  '%A acaba dentro de %V dos veces seguidas. A la muy puta le chorrea hasta el tobillo y se queja de que el calcetín era nuevo.',
  '%A se corre en la lengua de %V, y la sucia la saca para enseñarla. Símbolo de la victoria y para dentro.',
  '%V se traga todo y pide más. %A necesita cinco minutos. La guarra se los cuenta en voz alta.',
  '%A se corre en el culo de %V. «¿Cuánto ha caído?», pregunta la zorra, como si fuera lluvia.',
  '%A le deja la cara llena de leche a %V, y la zorra la rebaña con el dedo. En su casa no se tira nada.',
  '%A acaba en la cara de %V. La guarra ni parpadea. No puede: se le han pegado las pestañas.',
  '%A se vacía en %V, y la muy puta guarda un minuto de silencio. A los sesenta segundos exactos ya le estaba dando codazos.',
  '%A se corre en la espalda de %V. La perra no llega a limpiarse y se ha frotado contra la cortina. La cortina era de %A.',
  '%V le dice a %A que se corra donde quiera. %A elige la cara y la muy puta se pone las gafas, para no perderse nada.',
  '%A acaba y %V sigue de rodillas con la boca abierta. A veces hay bis, dice la zorra.',
  '%A se corre en el coño de %V y la sucia se duerme sin limpiarse. Por la mañana hay que despegarla de la sábana con agua caliente.',
  '%V se corre solo de ver correrse a %A. La muy guarra no ha necesitado ni manos. Dice que con palomitas habría sido perfecto.',
  '%A se vacía en la boca de %V. A la zorra se le ha escapado una gota y ha bajado al suelo a por ella.',
  '%A se corre encima de %V. La guarra dice que no se ducha en una semana. Lo ha hecho por menos.',
  '%A acaba dentro de %V. La muy puta se levanta y le va bajando por la pierna. Mañana friega, dice.',
];

// MORDISQUEAR. El registro que pidio el dueño: sumision sin violencia. Lo que
// se cuenta no es el mordisco, es que %V NO SE APARTA — ladea la cabeza, ofrece
// la mano, se acerca en vez de retirarse. La decision de %V es el chiste.
const NOM = [
  '%A le da un mordisquito a %V y dice que le falta sal. %V se ha ido a por el salero.',
  '%A le mordisquea la oreja a %V. %V ha dejado de oír por ese lado y no piensa reclamar.',
  '%A le mordisquea un dedo a %V. %V le ha ofrecido los otros nueve, por orden.',
  '%A le pasa los dientes por el cuello a %V. %V ha escrito «pues nada, aquí» y ha tardado tres minutos.',
  '%A le mordisquea la mejilla a %V y se aparta. %V sigue con la mejilla fuera, como quien deja la basura en la puerta.',
  '%A le mordisquea el brazo a %V de punta a punta, como una mazorca. Al llegar al codo, %V lo ha girado.',
  'Mordisquito de %A en el labio de %V, con tironcito. Al soltarlo ha vuelto a su sitio con ruido.',
  '%V se ríe con el mordisquito de %A. A mitad se le ha pasado la risa y le han entrado otras ganas.',
  '%A le mordisquea la clavícula a %V. %V no sabía que eso se llamaba clavícula. Ahora es su hueso favorito.',
  '%V no aparta el brazo mientras %A lo mordisquea. Podría y no le da la gana.',
  '%A muerde y suelta, muerde y suelta. %V ya lleva el ritmo con el pie.',
  'El mordisquito de %A no ha dejado marca. %V se la ha pintado con un boli para poder enseñarla.',
  'Con el primer mordisquito de %A, %V respira como si subiera cinco pisos con la compra.',
  '%A muerde a %V donde nadie muerde por accidente.',
  '%A mordisquea a %V de arriba abajo. %V dice que son cosquillas. Con las cosquillas no se cruzan así las piernas.',
  '%A le mordisquea el lóbulo a %V y se traga el pendiente. %V ha dicho que no corre prisa.',
  'Mordisquito de %A en la nuca y %V se queda con las patas colgando, como los gatos cuando los coge su madre.',
  '%V se aparta el pelo del cuello «por el calor». %A se lo ha mordisqueado y el calor ha ido a peor.',
  '%A remata el mordisquito con la lengua. A %V se le ha escapado una palabra que no es para este horario.',
  '%A le mordisquea un hombro a %V. %V ha sacado el otro con la discreción de un escaparate.',
  '%A le da un mordisquito a %V en la oreja y %V suelta una risa de hiena.',
  '%A le muerde el moflete a %V. Había para dos y ha pedido que se lo envuelvan.',
  '%A le mordisquea el hombro a %V y le deja la camiseta llena de babas. %V la ha guardado sin lavar, en una bolsa.',
  '%A le muerde la mano a %V para que deje de escribir. %V sigue escribiendo, pero con la otra.',
  '%V se queja del mordisquito de %A. Se queja de que ha sido corto.',
  '%A le mordisquea la nariz a %V. Por mirar, a %V se le han puesto los ojos bizcos, y así se han quedado.',
  '%A le da un mordisquito a %V en el brazo y pone cara de catador. Notas de sudor, de desodorante barato y de soledad.',
  '%V intenta devolverle el mordisquito a %A y solo pilla la manga. Lleva media manga comida y no se rinde.',
  '%A le mordisquea el dedo a %V y %V se lo mira como si le hubieran puesto un anillo.',
  '%A le mordisquea la muñeca a %V mientras cuenta algo serio. %V ha acabado con un «y murieron todos, qué gusto».',
];

// EL PIQUITO. Lo mas corto de la lista y por eso funciona: medio segundo de
// contacto y %V se queda esperando el resto. El chiste esta en la ASIMETRIA —
// %A ya esta en otra cosa y %V sigue ahi.
const PECK = [
  '%A besa a %V rápido y sigue andando. %V no ha seguido andando.',
  'Medio segundo de beso de %A. %V lleva desde entonces esperando el otro medio.',
  '%A le da un piquito a %V como quien ficha en el trabajo. %V ha pedido hacer horas extra.',
  '%V cierra los ojos para el piquito de %A. Ya se lo había dado. Nadie le ha avisado y ahí sigue, con los morros fuera.',
  'Piquito de %A a %V antes de ir a por el pan. A la vuelta, %V ya había puesto los dos nombres en el buzón.',
  'Un piquito de %A y %V se calla. Con lo que llevábamos buscando el botón.',
  '%A besa a %V en la frente. En la frente, como a los muertos.',
  '%A le da un piquito a %V y sigue hablando de la hipoteca. %V ha dicho que sí a un tipo variable.',
  '%A le da un beso rápido a %V. %V se lo ha contado a tres personas, y en la tercera versión ya había lengua.',
  '%V dice que ese piquito no ha valido, que no estaba mirando. %A le ha dicho que mire más.',
  '%A le planta un beso a %V y se le descojona en la cara. Beso y vacile en el mismo viaje.',
  '%A le roba un piquito a %V y a %V se le empañan las gafas. No lleva gafas.',
  '%A besa a %V y mira el reloj. A %V le ha cambiado la vida y %A llega tarde al dentista.',
  '%A le da un beso a %V en la punta de la nariz. Ha fallado por dos dedos y a %V le ha dado cosa decirlo.',
  '%A se acerca, besa a %V y vuelve a su sitio. %V sigue con la cara donde la dejó.',
  '%V responde al piquito de %A con tanto retraso que se lo ha dado al siguiente que pasaba.',
  '%A besa a %V a mitad de frase. Es la primera vez que una frase de %V acaba bien.',
  'Piquito de %A a %V delante del grupo. Se ha oído un «ooooh», un «puaj» y a alguien pagando una apuesta.',
  '%A besa a %V y le deja un trozo de lechuga en el labio. %V se lo ha comido. Un recuerdo no se tira.',
  '%A le lanza un beso a %V con la mano. %V lo ha cogido al vuelo y se lo ha guardado en el bolsillo de atrás.',
  'Beso de %A y adiós. %V ha pedido otro tan bajito que le ha contestado Siri.',
  'Piquito de %A a %V y a otra cosa. %V ha escrito «jaja», lo ha borrado, ha escrito «JAJA» y ha apagado el móvil.',
  '%A le deja a %V la marca del beso en la mejilla. %V se está lavando la cara por zonas para no tocarla.',
  '%V pone la mejilla y %A apunta a la boca. El beso ha acabado en la oreja. %V lo da por bueno.',
  '%A le da un piquito a %V y luego se limpia la boca con la mano, por si acaso. %V lo ha visto.',
  '%A le da a %V un piquito y le pregunta qué tal. %V contesta «bien» con una voz que no es la suya.',
  'Un piquito de %A y a %V se le caen la compra, las llaves y la mandíbula. Los huevos no han sobrevivido.',
  '%A besa a %V y se va sin mirar atrás. %V le ha dicho adiós con la mano hasta que ha dado la vuelta a la manzana.',
  '%A le roza los labios a %V y ya está. %V pregunta en el grupo si eso cuenta como beso.',
  '%A le planta un piquito a %V y %V dice «¡pero bueno!». Lo ha dicho cuatro veces, y en cada una ha sacado más los morros.',
];

// ─── DORMIRSE ENCIMA ────────────────────────────────────────────────────────
//
// El gif es alguien durmiendo, o sea una accion de UNA persona, y aqui todas
// las acciones van dirigidas a otra. No es un problema: dormirse encima de
// alguien es de las cosas mas invasivas que hay y nadie se queja nunca. El
// chiste esta SIEMPRE en quien queda debajo — %A no se entera de nada, y %V
// lleva veinte minutos sin mover un brazo por no despertarle.
const SLEEP = [
  '%A se duerme a mitad de una frase de %V. Tan aburrida era.',
  '%A se duerme en el hombro de %V y le deja un charco de babas. %V ya ha visto pasar un pato.',
  '%V no se mueve por no despertar a %A. %V tampoco tenía nada mejor que hacer.',
  '%A se ha dormido encima de %V y %V se está meando. Lleva dos horas mirando una maceta con otros ojos.',
  '%A se echa a dormir encima de %V. Antes le ha dado dos golpes, como a las almohadas que ya no tienen arreglo.',
  '%A ronca encima de %V. %V ha subido el volumen de la peli. %A ha subido el volumen también.',
  'A %A se le cae la cabeza en el hombro de %V. %V ha puesto cara de ternura para la foto. No había foto.',
  '%A se duerme encima del brazo de %V. %V ya no siente el brazo y le ha puesto nombre.',
  '%A murmura un nombre en sueños. %V no ha entendido cuál y prefiere no saberlo.',
  '%V dice que %A pesa. Lo dice en un susurro, para no despertar a quien le está aplastando un riñón.',
  '%V respira más despacio para no molestar. Nadie le ha pedido ese nivel de servicio.',
  '%A se duerme con el codo clavado en las costillas de %V. %V ha dicho «no pasa nada» con la voz de un globo perdiendo aire.',
  '%V tiene a %A durmiendo encima y estornuda hacia dentro para no molestar. Se le ha movido una muela.',
  '%A se duerme sobre %V. En su currículum, %V ya puede poner «almohada». Es lo primero que le sale bien.',
  '%V mira dormir a %A y susurra «qué paz». Se refiere a que nadie le está mandando a la mierda.',
  'Cuando %A despierte, %V dirá que acaba de llegar. Lleva ahí desde el principio y le arde la espalda.',
  '%A se duerme encima de %V con los zapatos puestos. %V calcula cuánto cuesta lavar un sofá.',
  '%A se duerme en el sofá de %V y a %V le ha tocado la bañera. En su propia casa. Pagando.',
  '%A habla en sueños y dice «%V, cállate». Hasta dormir a su lado cansa.',
  '%V se lleva una patada de %A en sueños. Luego otra. A la tercera ha empezado a sospechar que %A no duerme.',
  '%A se duerme en el hombro de %V y %V no se mueve en tres horas. Un pájaro ha mirado si se podía quedar.',
  '%A se duerme en la videollamada y %V no cuelga. Ha sido su mejor conversación, y la ha acabado la batería.',
  '%A se duerme y se queda con la manta entera. %V se ha tapado con una toalla, un felpudo y el orgullo.',
  '%A ronca, %V le da un codazo, %A para, %V se duerme y %A vuelve a roncar.',
  '%V le mira el móvil a %A mientras duerme. Ha buscado su nombre y sale guardado como «no coger».',
  '%A se duerme usando a %V de almohada y a mitad de la noche le da la vuelta, por el lado fresco.',
  '%A se duerme mientras %V le cuenta algo importante. %V lo termina de contar igual, para nadie.',
  '%A se duerme en cinco segundos. A %V le quedan cuatro horas de techo y de acordarse de lo que dijo en 2016.',
  '%A se duerme en las piernas de %V. Cuando %V se ha levantado, las piernas no han venido.',
  '%A se duerme y a %V le toca contestar los mensajes de %A para que no se preocupe nadie.',
];

// ─── EL PUCHERO ─────────────────────────────────────────────────────────────
//
// Chantaje emocional del barato, y funciona todas las veces. El chiste no es el
// puchero: es que %V CEDE, y que sabe perfectamente que le están tomando el
// pelo. Nada de "y %V se derrite" — lo bueno es que %V ve la trampa entera y
// pasa por ella igual.
const POUT = [
  '%A hace un puchero y %V dice que sí antes de saber a qué. Era un aval.',
  '%V ve venir el puchero de %A, reacciona rápido y se tapa los oídos.',
  '%A saca el labio. %V saca la cartera.',
  '%A frunce el morro y %V cambia de opinión, de planes y de equipo de fútbol.',
  '%V aguanta cuatro segundos el puchero de %A. Marca personal.',
  '%A pone morros por una gilipoyez. %V lo arregla como si se hubiera muerto alguien.',
  '%A pone carita y %V suspira, saca el móvil y pregunta si el pedido va con patatas.',
  '%A hace pucheros con un ojo abierto, para ver si funciona. %V ya está buscando las llaves del coche.',
  '%V dice «vale» y el puchero de %A desaparece en el acto. Se lo ha guardado para la cena.',
  '%V mira para otro lado y %A se lleva el puchero allí. %V ha dado tantas vueltas que parecía un kebab.',
  '%V presume de que los morros de %A ya no le afectan. Lo cuenta desde la cola del sitio al que no quería ir.',
  '%A pone morros y %V deja lo que estaba haciendo. Estaba operando.',
  '%A hace un puchero de mierda, sin ganas. Le funciona igual con %V.',
  '%A se va a una esquina a poner morros. %V le ha llevado una silla, una manta y una disculpa.',
  '%V apaga la pantalla para no ver los morros de %A. Ha visto los suyos reflejados y ha entendido por qué nadie le dice que sí.',
  '%A pone morros y ladea la cabeza. A %V se le han ido cincuenta euros solos de la cuenta.',
  '%A pone morros y no habla. %V ha pedido perdón y se ha equivocado de motivo. Ahora son dos.',
  '%V le baja el morro a %A con un dedo. Ha vuelto a salir, como los airbags.',
  '%A pone morros y gana la discusión. %V tenía razón, tenía pruebas y tenía un PowerPoint.',
  '%A hace pucheros y el grupo abre apuestas. Nadie ha apostado por %V. Ni %V.',
  '%V jura delante del espejo que esta vez no cede. %A ha puesto morros y ha cedido hasta el espejo.',
  '%V cede y encima pide perdón. Nadie le había pedido perdón a nadie.',
  '%A frunce los labios y %V pide perdón por algo que hizo %A.',
  '%A pone morros y a %V le da la risa. La risa le ha costado una cena, el postre y el taxi de vuelta.',
  '%A pone morros porque %V no contestaba. %V ha mandado once mensajes, dos audios y su ubicación en tiempo real.',
  '%V le hace una foto a %A con los morros puestos y la pone de fondo de pantalla.',
  '%V intenta ganarle a %A con otro puchero. El de %A da ternura. El de %V, ganas de llamar a un médico.',
  '%V le dice a %A que con esa cara no va a conseguir nada. Se lo dice mientras le hace la transferencia.',
  '%A pone morros con un emoji. Uno. %V ya está en su portal, con flores y sin aire.',
  '%A pone unos morros que llegan antes que %A. %V ha dicho que sí para poder pasar.',
];

// ─── LA LENGUA FUERA ────────────────────────────────────────────────────────
//
// Provocacion de patio de colegio. El chiste esta en que %V no tiene respuesta:
// contestar a alguien que te saca la lengua te deja peor a ti. La gracia es la
// impunidad de %A y el desconcierto de %V, nunca el enfado.
const BLEH = [
  '%A le saca la lengua a %V y se va. %V ha escrito tres borradores de respuesta y en los tres pierde.',
  '%V pilla a %A haciéndole burla. %A ni se esconde, que es lo que jode.',
  '%V dice que no se va a rebajar a contestar. %A sigue con la lengua fuera. %V ya va por el sótano.',
  '%V exige respeto y %A le enseña la lengua. Era todo el respeto que quedaba en el almacén.',
  '%V está dando un discurso y %A le hace burla por detrás. Se han reído todos en la parte seria, y %V se ha venido arriba.',
  '%V amenaza a %A con el dedo y %A responde con la lengua. El dedo se ha quedado ahí, sin saber adónde ir.',
  '%A saca la lengua y pone los ojos bizcos. %V pregunta a quién imita. A ver si adivina.',
  'Lengua fuera y guiño de %A. %V no sabe si ofenderse o pedirle el número, y el número ya lo tiene.',
  '%V le escribe a %A un párrafo entero, con sus comas. %A contesta sacando la lengua. Ha ganado %A, y con menos batería.',
  '%A le hace burla y se esconde. %V sigue discutiendo con el sitio donde estaba la lengua.',
  '%A saca la lengua y %V pone cara de ofensa. Con esa cara la burla ya venía hecha.',
  '%A le hace burla a %V por lo de aquella vez. %V ya casi dormía bien.',
  '%V le pide a %A que se disculpe por la burla. %A se ha disculpado con la lengua fuera.',
  '%A saca la lengua con las manos en las orejas. %V ha perdido contra un reno.',
  'Burla de %A con la lengua, y a %V se le escapa la risa. Ahora el enfado no se lo cree nadie.',
  '%V se come la burla de %A con todo el grupo mirando. Ha buscado a alguien que le defienda. Se oían grillos.',
  '%V pone los ojos en blanco. %A saca más lengua, que es la respuesta correcta.',
  '%A hace burla y sale corriendo. %V sale detrás, tropieza con la mesa y pierde dos veces.',
  '%A le hace a %V una mueca tan buena que %V ha sacado el DNI para comparar.',
  '%A le hace burla y %V dice «me lo apunto». Se lo ha apuntado de verdad, con fecha y con dibujo.',
  '%V intenta devolverle la burla a %A y se muerde la lengua. Ha dicho «ay» y se ha acabado el combate.',
  '%A saca la lengua justo cuando se cierra el ascensor. %V ha bajado ocho pisos corriendo y ha llegado tarde.',
  '%A le saca la lengua a %V con la boca llena. %V ha visto el menú del día y ha dejado de discutir.',
  '%V cierra los ojos para ignorar la burla de %A. Abre uno. Ahí sigue la lengua. Lo vuelve a cerrar.',
  '%V ha ido a quejarse a los admins de la burla de %A. Lleva una captura borrosa de una lengua.',
  '%A le hace burla a %V con una pedorreta y %V intenta contestar con argumentos. Contra eso no hay argumento que valga.',
  '%V intenta pillarle la lengua a %A con los dedos. Ha cerrado la mano en el aire seis veces, como un cangrejo enfadado.',
  '%A se hace un selfi con la lengua fuera y %V detrás. Lo que da risa es el fondo.',
  '%V pide un poco de madurez y %A le saca la lengua. Petición denegada.',
  'Burla de %A en plena videollamada. %V ha seguido hablando de presupuestos con los ojos llorosos.',
];

// ─── SEDUCIR ────────────────────────────────────────────────────────────────
//
// La unica de las explicitas donde NO pasa nada, y de ahi sale el chiste: todo
// es antes. %V ve la maniobra entera —se la ve venir, la nombra, se rie de
// ella— y cae igual. Si el pool termina el acto, deja de ser esto y se solapa
// con *!fuck*, que ya existe. Aqui se corta justo antes, siempre.
// ─── LAS CINCO APARCADAS ────────────────────────────────────────────────────
//
// SEDUCE, PREG, UNDRESS, LICKASS y GROPE estan escritas y NO tienen comando.
//
// `npm run acciones` contra la fuente NSFW de verdad contesto 403 en las cinco:
// esa web no tiene esas categorias con ese nombre. Un comando que cobra, falla
// y devuelve el aura cada vez es peor que no tenerlo —desde el grupo no se lee
// «esa categoria no existe», se lee que el bot esta roto— asi que salieron de
// ACCIONES en acciones.js.
//
// Las frases se quedan porque el trabajo esta hecho y porque el fallo puede ser
// solo de NOMBRE: `npm run acciones -- --probar` sondea alias contra la fuente
// (pregnant, creampie, rimming, undressing...) y, si alguno sirve, volver a
// montar el comando es una linea en ACCIONES.
//
// Si alguna vez se decide que no vuelven, esto se borra entero. Mientras tanto
// no molesta: los validadores las cuentan, y ningun comando las lee.
const SEDUCE = [
  '%A se acerca a %V y le dice al oído lo que le va a hacer. La guarra ya no se acuerda de lo que estaba diciendo. Ni de lo que iba a hacer luego.',
  '%A le pasa la mano por el muslo a %V y para justo antes. La zorra le pide que siga. %A retira la mano y cambia de tema.',
  '%V jura que no cae. %A le mira la boca tres segundos y la muy puta cae. Tres segundos, cronometrados por el grupo.',
  '%A le muerde el labio a %V y se aparta. La sucia va detrás. Y va a ir detrás toda la noche.',
  '%A se desabrocha un botón delante de %V. A la perra se le olvida respirar. Y se acuerda tarde y mal.',
  '%A le cuenta a %V al oído lo que le haría y no la toca. La guarra está peor que si la tocara. Y %A lo sabe y sigue sin tocarla.',
  '%V cruza las piernas cuando %A se sienta al lado. %A lo ve y sonríe. Y se sienta un poco más cerca.',
  '%A le roza el cuello a %V con la nariz. La zorra pone la cabeza de lado sin pensarlo. El cuerpo contesta antes que ella.',
  '%A le dice a %V que se acerque. La muy puta se acerca más de lo que hacía falta. Y %A la deja ahí sin decir nada más.',
  '%V le pide a %A que pare, agarrándole la camisa. La mano en la camisa dice lo contrario que la boca.',
  '%A se estira delante de %V como sin querer. La sucia ha mirado donde %A quería. Y ha vuelto a mirar dos veces más.',
  '%A le pone la mano en la rodilla a %V y no sube. La guarra lleva una hora esperando que suba. %A quita la mano y se va a por hielo.',
  '%V acusa a %A de estar provocando. %A pregunta si funciona. Funciona, y la respuesta la da el cuello de la zorra, no la boca.',
  '%A le sostiene la mirada a %V mientras se lame el labio. A la zorra se le corta la frase. Y no la termina en toda la noche.',
  '%A se pega a %V por detrás y le habla al oído. La perra se echa hacia atrás sin darse cuenta. Y de ahí ya no hay vuelta.',
  '%V dice que se tiene que ir. Lo dice sentándose otra vez. Y se quita la chaqueta mientras lo dice.',
  '%A le baja el tirante a %V con un dedo y lo vuelve a subir. La muy puta le mata con la mirada. %A lo baja otra vez, más despacio.',
  '%A le pregunta a %V qué le gusta. La guarra contesta más rápido de lo que pensaba. Y con más detalle del que pensaba dar.',
  '%A no toca a %V en toda la noche y la zorra no piensa en otra cosa. A las cuatro de la mañana sigue igual.',
  '%V se levanta a por agua para disimular. Vuelve sin agua y peor. %A ni ha tenido que moverse del sitio.',
  '%A le pasa un dedo por el cuello a %V, de abajo arriba. La sucia traga saliva. Y se le nota en la voz media hora.',
  '%A le suelta una guarrada al oído a %V con toda la calma. La perra se pone recta de golpe. Y luego se apoya en %A como si nada.',
  '%V intenta seguir a lo suyo. %A se apoya en la mesa y lo suyo deja de importar. La guarra cierra el portátil sin guardar.',
  '%A le agarra la cintura a %V al pasar y sigue andando. La guarra se queda ahí parada. Tarda medio minuto en volver a andar.',
  '%V le dice a %A que sabe perfectamente lo que hace. %A le dice que siga hablando. La zorra sigue hablando y se delata sola.',
  '%A se sienta enfrente de %V con las piernas abiertas. No hacía falta decir nada más. La muy puta no ha vuelto a mirar a la cara.',
  '%A le quita una pelusa del hombro a %V y le deja la mano puesta. La pelusa no existía. La mano sigue ahí diez minutos después.',
  '%V contesta cualquier cosa a una pregunta normal. %A le estaba mirando la boca. La sucia lo ha notado y ha perdido el hilo del todo.',
  '%A le muerde la oreja a %V y se va a hablar con otro. La zorra no se entera de nada más en toda la noche. Y se va temprano por eso.',
  '%V acaba pidiéndoselo. %A llevaba dos horas trabajando para ese momento. Y todavía la hace esperar un poco más.',
];

// ─── PREÑAR ─────────────────────────────────────────────────────────────────
//
// La de *!cum* pero con intencion, y esa es la unica diferencia que importa:
// aqui nadie saca, y se dice antes. El pool va de la DECISION —quien lo pide,
// quien lo permite, quien no se aparta— y no del acto, que ya lo cuentan otros
// tres comandos.
const PREG = [
  '%A se corre dentro de la guarra de %V y no saca. La zorra cierra las piernas para que no se escape nada. Así aguanta media hora, por si acaso.',
  '%V dice que la saque y engancha los tobillos en la espalda de %A. Ganan los tobillos. Y ganan dos veces esa noche.',
  '%A le pregunta a %V si puede acabar dentro. La muy puta dice que sí antes de que termine la frase. Y lo repite por si no se ha oído.',
  '%A vacía dentro de %V y sigue empujando despacio. La sucia lo agradece con la cara. Empujar después es lo que la remata.',
  '%V tira de %A hacia dentro en el último momento. Lo hizo a propósito y lo va a negar. Lo niega con la cara todavía roja.',
  '%A se la mete a %V hasta el fondo y se para. La perra nota cada tirón y aprieta. Aprieta hasta sacarle la última gota.',
  '%V le pide a %A que no la saque. Decirlo en voz alta les cambia la noche entera. Y la semana, visto lo visto.',
  '%A se folla a %V a pelo y la guarra no dice nada. Decir algo era el momento de antes. Ahora solo levanta las caderas.',
  '%A se corre dentro de %V y la zorra suelta el aire de golpe. Llevaba rato aguantándolo. Y todavía no ha abierto las piernas.',
  '%V se lleva la mano al coño después para que no se salga. %A lo ve y no comenta. Se lo guarda para reírse luego.',
  '%A se queda dentro de %V hasta que se le baja. La muy puta no le ha soltado la espalda. Le deja cuatro arañazos de recuerdo.',
  '%V se pone a cuatro y baja el pecho. La postura la eligió la guarra y dice bastante. Dice exactamente lo que quiere que pase.',
  '%A le sujeta las caderas a %V al correrse. La sucia no tenía intención de apartarse. Ni de moverse en los diez minutos siguientes.',
  '%V dice que es una idea de mierda con la polla de %A todavía dentro. Y no hace nada por sacársela. %A tampoco.',
  '%A se corre dentro de %V delante del espejo. La zorra no ha dejado de mirarse. Se guarda la cara que pone justo en ese momento.',
  '%V se corre a la vez y aprieta. El apretón decide el resto. Lo demás lo deciden las ganas de la guarra.',
  '%A se lo va diciendo a %V mientras se lo hace. La perra contesta que sí a todo. A todo, incluida la parte que no debería.',
  '%V se tumba después sin limpiarse nada. Eso también era parte del plan. El plan lo tenía la guarra desde el mediodía.',
  '%A va despacio al final y lo guarda todo para el último empujón dentro de %V. La zorra nota cada segundo del final.',
  '%V cruza los tobillos por detrás de %A y aprieta hasta que %A se rinde dentro. La muy puta no suelta hasta el final.',
  '%V le dice a %A que otra vez. %A ni ha sacado de la primera. Y la segunda sale sin moverse del sitio.',
  '%A vacía dentro y le besa el cuello a %V. Lo segundo es lo que la guarra va a recordar. Lo primero lo lleva encima toda la noche.',
  '%V se pone encima y no deja que %A se mueva hasta que acaba dentro. Y después tampoco le deja moverse.',
  '%A la saca un segundo y %V protesta. Vuelve a metérsela y la muy puta se calla. Se calla y engancha las piernas.',
  '%A se corre dentro de %V dos veces seguidas. La segunda fue idea de la zorra. La tercera la pide con el nombre de %A en la boca.',
  '%V nota el calor subiendo y se le cierra todo de golpe. %A aguanta sin salir. La guarra tarda un minuto en volver a hablar.',
  '%A le pregunta a %V si está segura. La sucia le contesta metiéndosela más. Y no vuelve a sacar el tema.',
  '%V pide que le llene. %A no necesita que se lo repitan. La guarra lo repite igual, dos veces.',
  '%A acaba dentro y %V no se mueve un rato largo, disfrutándolo. Se duerme con la polla de %A todavía puesta.',
  '%V se levanta después andando raro y no piensa explicar por qué. Vuelve a la cama a los diez minutos.',
];

// ─── DESNUDAR ───────────────────────────────────────────────────────────────
//
// Aqui lo caro es la LENTITUD. Todo el pool es una sola prenda tardando de mas,
// y %V dejandose. En cuanto se acelera se convierte en otro comando de los que
// ya hay, asi que ninguna frase llega al final: se quedan todas a medio camino.
// El tercer tiempo tampoco lo cierra — alarga la espera un poco mas.
const UNDRESS = [
  '%A le arranca la camiseta a la guarra de %V y %V levanta los brazos para ayudar. Ayudar no estaba en el trato.',
  '%A le desabrocha el pantalón a %V despacio. La zorra le pide que vaya más rápido. %A baja el ritmo a la mitad.',
  '%A le baja las bragas a %V con los dientes. La muy puta se agarra a la puerta. Y la puerta cruje más que ella.',
  '%V se deja desnudar de pie, sin ayudar y sin apartarse. Cuando queda la última prenda, es la guarra la que tira de ella.',
  '%A le desabrocha el sujetador a %V con una mano. La otra ya está ocupada. Y no piensa desocuparse.',
  '%A le quita la ropa a %V mirándole a la cara. La sucia aguanta la mirada a duras penas. La pierde con la última prenda.',
  '%V dice que puede desnudarse sola. %A le sigue quitando la ropa y la guarra deja de decirlo. Y acaba levantando los brazos.',
  '%A le abre la camisa a %V y se la deja puesta. Abierta y puesta es peor que quitada. La zorra tarda en entender por qué.',
  '%V levanta las caderas para que %A pueda bajarle todo. Nadie pidió esa colaboración. La muy puta colabora otra vez con las piernas.',
  '%A le quita la ropa a %V prenda a prenda sin tocar nada más. La zorra está a punto de suplicar. Suplica en la cuarta prenda.',
  '%A deja a %V en bragas y se aparta a mirar. La perra no sabe dónde meterse. Y no se tapa, que es lo que la delata.',
  '%V tiembla y dice que es el frío. No es el frío y los dos lo saben. La guarra insiste en el frío hasta el final.',
  '%A le baja los pantalones a %V hasta los tobillos y ahí los deja. La guarra no puede ni moverse. Que es exactamente el plan.',
  '%V se tapa las tetas por costumbre. %A le aparta las manos y la mira despacio. La zorra deja las manos donde se las han puesto.',
  '%A besa cada trozo de %V que va quedando al aire. Tarda una barbaridad a propósito. La sucia lleva rato pidiendo que corra.',
  '%V se queda en pelotas delante de %A, que no se ha quitado ni el reloj. Y el reloj sigue puesto toda la noche.',
  '%V intenta acelerar. %A le sujeta las muñecas y vuelve al ritmo de antes. La guarra aprende a esperar por las malas.',
  '%A le quita a %V lo último y se queda mirando sin decir nada. A la muy puta le arde la cara. Y no se mueve por si %A sigue mirando.',
  '%A le quita la ropa a %V con la luz encendida. La sucia iba a pedir que la apagara y no lo pide. Se pasa la escena mirándose los pies.',
  '%V se pone de espaldas para ponérselo fácil. Fácil no era el objetivo. %A la gira otra vez de frente.',
  '%A le pasa la mano por donde acaba de quitar tela. Sin prisa ninguna. La zorra se estira para que siga el recorrido.',
  '%V se sujeta al hombro de %A para sacar una pierna del pantalón y se le olvida soltarlo. Ahí sigue la mano media hora después.',
  '%A tira la ropa de %V al suelo sin mirar dónde cae. Eso sí fue rápido. Lo demás lleva veinte minutos y va por la mitad.',
  '%A le quita la ropa a %V en el ascensor. Quedan dos pisos y a la zorra le da igual. Sale con el sujetador en la mano.',
  '%V acaba con un calcetín puesto y %A no piensa arreglar eso ahora. El calcetín aguanta toda la noche.',
  '%A le quita la ropa a %V y la sienta encima. La guarra ya ni se acuerda de dónde la dejó. Y no la busca hasta el día siguiente.',
  '%V pide que apaguen la luz. %A enciende otra. La muy puta se tapa la cara y no el resto.',
  '%A le quita el cinturón a %V y se lo queda en la mano. La perra entiende la indirecta. Y se da la vuelta sin que se lo digan.',
  '%A le quita la ropa a %V delante del espejo y le gira la cara. La sucia no puede mirar y no deja de mirar. El espejo se lleva la escena.',
  '%A le quita la última prenda a %V y no hace nada más. La muy puta es quien da el paso siguiente. Y lo da con prisa.',
];

// ─── AZOTAR ─────────────────────────────────────────────────────────────────
//
// Lo unico que hace falta acertar aqui es el SONIDO y la CUENTA. El chiste no
// esta en el golpe: esta en que %V se queda a por el siguiente, y en que se
// oye. Sin ruido no hay frase.
const SPANK = [
  'Azote de %A en el culo de la guarra de %V. Ha dicho «ay» con la misma voz con la que otros dicen «camarero, otra».',
  '%A le suelta una nalgada a %V y el culo sigue temblando un rato después. La muy puta mira hacia atrás para no perdérselo.',
  '%A pone a %V boca abajo y le calienta el culo a base de azotes. La zorra los cuenta y se equivoca a propósito en el nueve. Vuelta a empezar.',
  '%A le da una palmada en el culo a %V y se oye en el piso de abajo. La guarra ha bajado a preguntar si se oía bien.',
  '%V se agacha a por el móvil y tarda demasiado en levantarse, la muy perra. %A le planta un azote. Desde entonces se le ha caído cinco veces más.',
  'Azotes de %A hasta dejarle el culo ardiendo a %V. La sucia se ha puesto una bolsa de guisantes congelados. Ahora vuelve a por más.',
  '%A le marca la mano en el culo a la zorra de %V, con huellas dactilares y todo. Ya no puede decir que se sentó mal.',
  '%A le da un azote a %V cada cinco minutos. La muy guarra se ha puesto una alarma, y la ha puesto cada dos.',
  '%V pide diez azotes. %A le da quince. La perra no protesta por los cinco de más. Protesta porque no fueron veinte.',
  '%A le baja los pantalones a %V y se encuentra el culo ya colorado. La sucia venía calentando de casa. %A acaba la faena a azotes.',
  '%A le azota el culo a %V y luego mete la mano entre las piernas. La guarra está chorreando y dice que es sudor.',
  '%A azota a %V hasta dejarle el culo en rojo. La zorra dice que siga, que ella en los semáforos tampoco para.',
  '%V se baja las bragas, se tumba en las piernas de %A y pregunta qué ha hecho mal. Nada. Venía a por los azotes, la muy guarra.',
  '%A deja de azotar a %V y le pregunta si tiene bastante. Sin contestar, la guarra pone la otra nalga, como en la Biblia.',
  '%A se quita el cinturón para azotar a %V. La perra prefiere que sea a mano. Es de las que compran artesano.',
  '%A le cruza el culo a %V a nalgadas, y suena como un aplauso. Ha saludado, la muy puta.',
  '%V grita con el primer azote, gime con el segundo y con el tercero le ha dicho «te quiero» a %A. Con el cuarto ha intentado retirarlo.',
  '%A le calienta el culo a %V a palmadas, y la guarra da las gracias en cada una. Se puede ser muy puta y muy educada.',
  '%A le agarra el pelo a %V con una mano y le azota el culo con la otra. Que si no tiene una tercera, pregunta la zorra.',
  '%A azota a %V y para a mitad para mirar el móvil. La sucia se ha dado el siguiente ella sola.',
  '%A le da tantos azotes a %V que ya no puede sentarse. La perra come de pie, duerme boca abajo y mañana vuelve.',
  '%A le da un azote flojito a %V. La guarra pregunta si le está quitando una miga del culo. El segundo se lo ha aclarado.',
  '%A le da azotes a %V hasta que se le duerme el culo. Lo de delante no se le ha dormido, a la muy puta.',
  '%V pide perdón con cada azote. %A pregunta por qué. Por lo de mañana, dice la zorra.',
  '%A azota a %V y le deja la mano quieta en el culo. La zorra lo menea, como los perros delante del cuenco vacío.',
  '%A azota a %V hasta que se le cansa el brazo. Masaje en la muñeca, y la muy guarra otra vez en posición.',
  '%A le da un azote en cada nalga a %V, por turnos. A la izquierda le falta uno, dice la sucia, y exige el recuento.',
  '%V se agarra a la sábana con cada azote de %A. La sábana ya no tiene arreglo y la guarra tampoco.',
  'Azote de %A, y la guarra de %V aprieta las nalgas y le atrapa la mano. Ahí siguen los dos, sin hablar.',
  '%A deja de azotar. %V se queda con el culo puesto un rato largo, por si acaso. El por si acaso dura veinte minutos.',
];

// ─── LAMER EL CULO ──────────────────────────────────────────────────────────
//
// De las explicitas es la mas sucia y la que menos aguanta el adorno: frases
// cortas, el gesto y lo que provoca. %V siempre empieza diciendo que no y
// siempre acaba colocandose. Ese arco es el pool entero.
const LICKASS = [
  '%A le abre el culo a la guarra de %V y le mete la lengua. A la zorra se le va la cabeza. Y lo que queda de ella pide más.',
  '%V dice que en el culo no. %A ya tiene la lengua ahí y la muy puta se calla y se coloca. El "no" no vuelve a aparecer.',
  '%A pone a %V a cuatro y le come el culo sin prisa. La sucia baja el pecho y sube el culo. Y lo sube otro poco cada minuto.',
  '%V se agarra a lo que pilla y pide que no pare. %A no tenía intención de parar y se lo contesta con la lengua.',
  '%A le pasa la lengua por el culo a %V, despacio. La perra suelta un ruido que no había hecho nunca. Y lo repite en cuanto %A vuelve.',
  '%V decía que eso no le iba. A la guarra le tiemblan las piernas con la lengua de %A en el culo. Ahora lo pide ella.',
  '%A le come el culo a %V y le mete un dedo a la vez. La zorra se parte por la mitad. Y ninguna de las dos mitades protesta.',
  '%V se abre el culo con las manos sin que se lo pidan. Ahí se acabó la vergüenza. %A ni ha tenido que agacharse todavía.',
  '%A lame hasta que %V empuja hacia atrás. Empujar es pedirlo. Y la guarra lo pide tres veces seguidas.',
  '%V entierra la cara en la almohada y grita con la lengua de %A en el culo. La almohada no tapa nada. En el piso de abajo se enteran.',
  '%A se toma su tiempo con el culo de la muy puta de %V. Todo el que le da la gana. La zorra aguanta sin saber cuánto queda.',
  '%V se corre solo con la lengua de %A en el culo. No se lo esperaba ni la guarra. %A sigue como si nada y va a por la segunda.',
  '%A le separa el culo con las dos manos y no deja hueco. La sucia se queda sin aire. Cuando lo recupera, %A ya ha vuelto.',
  '%V pide que pare y empuja hacia atrás a la vez. %A hace caso a lo segundo. Y la lengua no se mueve de donde estaba.',
  '%A le come el culo a %V de rodillas y la zorra se sostiene de milagro. El milagro se acaba y la guarra cae de bruces.',
  '%V se muerde el brazo para no gritar con la lengua de %A en el culo. Se le oye igual. Las marcas del brazo le duran dos días.',
  '%A alterna lengua y dedos hasta que la perra de %V ya no distingue una cosa de la otra. Y deja de intentar distinguirlas.',
  '%V se coloca mejor para la lengua de %A. Colocarse mejor es haber dejado de fingir. La guarra fingió cuatro minutos exactos.',
  '%A se queda justo en el agujero, sin subir ni bajar. La guarra no aguanta eso y lo dice. Lo dice con el nombre de %A.',
  '%V dice que es una guarrada mientras levanta más el culo hacia la lengua de %A. La guarrada dura veinte minutos.',
  '%A le sujeta las caderas a %V para que no se escape de la lengua. La muy puta no iba a escaparse. Iba a pedir un dedo, y lo pide.',
  '%A escupe en el culo de %V y sigue. La zorra suelta el aire y pide más. %A escupe otra vez solo por oírla.',
  '%V levanta el culo hacia la boca de %A. El cuerpo fue más rápido que la cabeza. La cabeza llega tarde y ya da igual.',
  '%A le come el culo a %V mientras la sucia se toca. Nadie repartió las tareas. Se reparten solas y acaban a la vez.',
  '%V se queda en blanco con la lengua de %A en el culo. Cuando vuelve, %A sigue ahí abajo. Y la guarra se vuelve a ir.',
  '%A le pasa la lengua despacio a propósito y la guarra lleva rato suplicando en voz baja. Al final suplica en alto y se oye fuera.',
  '%V dice el nombre de %A dos veces con la lengua metida en el culo. La segunda no suena igual. La tercera ya no es un nombre.',
  '%A para un segundo y sopla en el culo de %V. La perra pega un bote y le pide que vuelva. %A tarda a propósito.',
  '%A termina de comerle el culo y %V se queda de rodillas pidiendo otra vez. Con el culo en pompa por si la respuesta es sí.',
  '%V le dice a %A que nadie se lo había comido así. %A ya lo sabía. Y la guarra va a volver a pedirlo mañana.',
];

// ─── MANOSEAR ───────────────────────────────────────────────────────────────
//
// La unica explicita que pasa CON GENTE DELANTE, y de ahi sale todo: la mano
// donde no se ve y %V teniendo que seguir la conversacion. Si se queda a solas
// pierde la gracia y se solapa con las otras, asi que el sitio importa en cada
// frase.
const GROPE = [
  '%A le mete mano a la guarra de %V por debajo de la mesa. %V sigue hablando y abre un poco las piernas. La frase le sale torcida.',
  '%A le agarra el culo a %V al pasar y aprieta. La zorra no se gira y sonríe. Y se queda esperando la segunda pasada.',
  '%V tiene la mano de %A donde no se ve y cara de que aquí no pasa nada. La voz la delata a los dos minutos.',
  '%A aprovecha el sitio estrecho para meterle mano a %V. El sitio no era tan estrecho. La guarra tampoco se apartó.',
  '%V pierde el hilo a mitad de frase. %A le tiene la mano entre las piernas y nadie más lo ve. La muy puta termina como puede.',
  '%A le baja la mano por la espalda a %V hasta el culo. La muy puta no la aparta. Se acerca medio paso para ponérselo fácil.',
  '%V le quita la mano a %A. %A la vuelve a poner y ahí se queda. La zorra ya no la quita.',
  '%A le toca el culo a %V delante de todos y nadie se entera. La sucia sí, y le gusta. Se pasa la cena sin decir una frase entera.',
  '%A le mete mano a %V en la cocina con gente en el salón. La perra baja la voz sin darse cuenta. El que entra a por hielo no ve nada.',
  '%V contesta a alguien con la mano de %A subiéndole por el muslo. La respuesta no tiene sentido. Nadie se la hace repetir, por suerte.',
  '%A aprieta el culo de %V y suelta. La guarra no mueve un músculo para que no pare. Y cuando %A para, protesta bajito.',
  '%V le dice a %A que ahí no. %A pregunta dónde entonces y la zorra no contesta. Solo se abre un poco en la silla.',
  '%A le mete la mano a %V por dentro de la ropa y la deja quieta. La muy puta se mueve para que se mueva. %A no mueve nada en cinco minutos.',
  '%V se levanta de golpe y se vuelve a sentar de golpe, con la mano de %A donde estaba. Nadie comenta el viaje.',
  '%A le toca el muslo a %V por debajo del mantel. El mantel tapa la mano, no la cara. Y la cara de la guarra lo cuenta todo.',
  '%V tiene las orejas encendidas y una conversación pendiente con la mano de %A en el culo. La conversación va fatal.',
  '%A le agarra las tetas a %V por encima de la ropa y le clava los dedos. La sucia suelta el aire. Y no dice ni pío para que siga.',
  '%V se acerca a la mano de %A por debajo de la mesa, alguien tose dentro del vaso y el tenedor se queda a medias.',
  '%A le mete mano a %V en el ascensor. Cuatro pisos dan para mucho y la guarra los aprovecha. Sale colocándose la falda.',
  '%V aguanta la mano de %A sin decir nada hasta que se quedan solos. Entonces sí dice algo. Y lo que dice es "sigue".',
  '%A le toca el culo mientras %V está al teléfono. La perra corta la llamada muy rápido. Dijo que había mala cobertura.',
  '%V se remueve en la silla con la mano de %A entre las piernas. %A sabe lo que significa y no para. La zorra tampoco lo pide.',
  '%A le mete la mano por debajo de la camiseta a %V, sin prisa. La zorra no dice nada. Y se inclina para que llegue más arriba.',
  '%V le sujeta la muñeca a %A con la mano en el culo. No para apartarla: para que se quede. Y aprieta para dejarlo claro.',
  '%A le mete mano a %V y se queda mirando a otro lado. Lo de mirar a otro lado es descaro puro. La guarra no sabe dónde meterse.',
  '%V se ríe raro de un chiste sin gracia. %A tiene la mano donde la tiene. La muy puta se ríe otra vez por si cuela.',
  '%A le toca el culo a %V en la foto de grupo. La foto salió bien igual. La cara de la zorra se explica sola si la miras dos veces.',
  '%V se levanta a por hielo que no hace falta ninguna, con la mano de %A subiéndole el muslo. Necesitaba levantarse.',
  '%A quita la mano y la guarra de %V se queda peor que con la mano puesta. Se la vuelve a poner. Y ya no la quita en toda la noche.',
  '%A le mete mano a %V en el coche parado en un semáforo. La muy puta pide que se salten el siguiente. Se saltan tres.',
];

// VERGÜENZA AJENA. %A se tapa la cara por lo que ha hecho %V. El chiste es
// lo que ha hecho %V para merecerlo, y tiene que ser algo que pasa de verdad.
const FACEPALM = [
  '%A lee lo de %V y se tapa la cara. Ha mirado entre los dedos por si lo había entendido mal. No.',
  '%A se lleva la mano a la frente. %V pregunta si le duele la cabeza. Ahora sí.',
  '%V lo suelta con una seguridad de catedrático y %A se da en la frente. De catedrático solo tenía la seguridad.',
  'Palma en la frente de %A. %V pregunta «¿qué pasa?» y confirma que no tiene arreglo.',
  '%A esconde la cara entre las manos. %V dice «es broma» siete segundos tarde. No era broma.',
  '%A se da una palmada en la frente. Se ha dejado los cinco dedos marcados y sigue prefiriendo eso a contestar a %V.',
  '%V dice «a ver, me explico» y %A se tapa la cara con la otra mano también.',
  '%A se frota la cara de arriba abajo, como cuando te dicen lo que cuesta arreglar el coche. Era una frase de %V.',
  '%A se cubre la cara. A %V le han corregido una palabra y ha dicho que valen las dos formas.',
  '%A se da con la mano en la frente. %V se ha dado también, sin saber por qué, para integrarse.',
  '%V pone «lo vi en TikTok» y %A se cubre la cara con las dos manos y un cojín.',
  '%A se lleva la mano a la cara. A %V le han preguntado de qué color era el caballo blanco y ha pedido un comodín.',
  '%A se da con la palma en la frente tan fuerte que suena. %V se cree que le están aplaudiendo.',
  'Palma en la cara de %A. Lo de %V era tan tonto que el corrector ha intentado cambiarlo entero.',
  '%A esconde la cara entre las manos. %V está explicando su chiste, y ya va por el segundo dibujo.',
  'Mano a la frente de %A. %V dice «déjame terminar». Nadie se lo estaba impidiendo, por desgracia.',
  '%A se tapa la cara con el móvil. En el móvil estaba abierto el mensaje de %V. No hay escapatoria.',
  'A %A le da tanta vergüenza ajena que no puede ni mirar. %V lo vuelve a escribir, por si no había quedado claro.',
  '%A se lleva las manos a la cara cuando entiende que %V lo pregunta en serio.',
  '%A se pellizca la cara por si es un sueño. No. %V lo ha dicho, y luego ha puesto «pensadlo».',
  '%V borra el mensaje a toda prisa. %A sigue con una mano en la cara y la captura en la otra.',
  '%A hunde la cara en las manos. %V ha dicho «yo de esto sé un poco». Era un poco menos.',
  '%V lo arregla con un «no es lo que parece» y %A se vuelve a tapar la cara. Parecía menos.',
  '%A se frota la frente. %V lo ha dicho en un audio, vocalizando, para que no quede ninguna duda.',
  '%A se cubre la cara. Lo de %V no ha sido una errata: lo piensa de verdad.',
  'Mano a la frente de %A en cuanto %V escribe «opinión impopular». Con razón es impopular.',
  '%A se esconde detrás de la mano. %V ha contado el chiste, se ha reído %V y ha aplaudido %V.',
  '%A se lleva la palma a la frente y la deja ahí. Con %V no compensa ni quitarla.',
  '%A se da tan fuerte en la frente que se le ha olvidado lo que ha dicho %V. Qué envidia.',
  '%A se da con la palma en la frente. El eco ha salido de la cabeza de %V.',
];

// IDIOTA. %A se lo llama a la cara a %V. Y %V lo confirma, se lo traga o
// encima pregunta por qué.
const BAKA = [
  '%A le llama idiota a %V. Se ha guardado la segunda parte, que también era buena.',
  '%A le grita «¡baka!» a %V. %V pregunta qué significa y se lo confirma con la pregunta.',
  '%A le suelta un «idiota» a %V y %V contesta «¿por?». Con eso ya tiene la respuesta.',
  'Colleja de %A en la nuca de %V. Ha sonado a balón de playa.',
  '%A le llama gilipoyas a %V a la cara. %V ha pedido un momento para preparar la defensa y no ha vuelto.',
  '%A grita «¡idiota!» y se giran cinco. %V se ha girado antes.',
  '%V intenta contestarle a %A que el idiota es %A y escribe mal «idiota».',
  '%A le llama imbécil a %V y %V cuenta hasta diez para calmarse. Se ha perdido en el seis.',
  '%A le pega un grito a %V: «¡idiota!». %V mira a los lados por si era para otra persona.',
  '%A le dice idiota a %V con cariño. El cariño es opcional. Lo otro viene de serie.',
  '%V exige que %A retire lo de «idiota». %A lo ha cambiado por «imbécil».',
  '%A le da una colleja a %V por lo que ha dicho. %V pregunta por qué y se gana la segunda.',
  '%A le suelta a %V que es idiota. %V ha dicho «eso me lo dices a la cara» y ha mandado mal la ubicación.',
  '%A le suelta a %V un «baka» de anime. %V se cree que es un piropo y da las gracias.',
  '%A le grita «¡idiota!» a %V y %V contesta «rebota, rebota». Tiene edad de votar.',
  '%A le llama imbécil a %V. %V dice que eso es muy subjetivo y se ha ido con el casco al revés.',
  '%V le pide a %A que le explique por qué le llama idiota. %A le reenvía su último mensaje.',
  'Colleja de %A a %V. Se le ha caído una idea y no era suya.',
  '%A le llama gilipoyas a %V y %V se defiende con tres faltas de ortografía. Caso cerrado.',
  '«Idiota», sin más, le escribe %A a %V. %V responde con un sticker, que es lo más listo que ha mandado hoy.',
  '%A le llama NPC a %V. %V ha dicho «jaja, qué bueno» y lo ha buscado en el móvil a escondidas.',
  'Sin levantar la vista del móvil, %A le suelta un «idiota» a %V. No le hace falta mirar para acertar.',
  '%A le grita «¡baka!» a %V. %V ha contestado «Toyota», que era todo el japonés que sabía.',
  '%A le llama imbécil a %V y %V contesta «perdona?», con una sola interrogación. No le da para la otra.',
  '%A le dice «idiota» a %V sin signos de exclamación. No era un grito, era un diagnóstico.',
  '%A le pega una colleja a %V y se oye rodar algo. %V dice que es suyo, que se lo devuelvan.',
  '%A dice que %V es idiota y %V pregunta en el grupo «¿a que no?». Ha sido la encuesta más rápida de la historia.',
  '%A le llama idiota a %V. %V lo niega con un audio de tres minutos que lo demuestra.',
  '%A le llama gilipoyas a %V y %V pide pruebas. Las pruebas son todo el puto chat.',
  '%A le grita «¡idiota!» a %V y %V contesta «¿yo?». Sí, %V, tú.',
];

// LAMER. La lengua de %A, donde, y como lo lleva %V. Guarro cuando suma,
// nunca explicito: para eso estan las otras.
const LICK = [
  '%A le lame la mejilla a %V y pone cara rara. Crema solar del verano pasado.',
  '%A le lame la oreja a %V y a %V se le escapa un ruido de puerta vieja. Han venido a echarle aceite.',
  '%A le lame el cuello a %V. %V dice «qué asco» y ladea la cabeza para dejarle más sitio.',
  'Lametazo de %A de la barbilla a la frente. A %V se le han quedado las cejas peinadas hacia arriba, y mejora.',
  '%A le chupa el dedo a %V y le saca el anillo con la lengua. %V no sabe si aplaudir o casarse.',
  '%A le lame la cara a %V y se lleva el moreno. Era de bote.',
  'Lametón de %A en la nuca de %V. A %V se le ha puesto la piel de gallina, y el resto de otra cosa.',
  '%A le lame los labios a %V. %V los traía cortados y se los lleva pulidos.',
  '%A le chupa el lóbulo a %V. %V iba a mandar «llego en diez minutos» y ha mandado «llegooooo».',
  '%V pone cara de asco con la lengua de %A en el cuello. %A ha parado y la cara de asco ha ido a peor.',
  '%A le lame la mano a %V. %V se la ha dado luego a tres personas, sin avisar.',
  '%A le lame la cara entera a %V. %V se seca con la manga y luego huele la manga.',
  '%A mete la lengua en la oreja de %V. Ha salido por la otra sin encontrar nada por el camino.',
  '%A le lame la mejilla a %V en mitad del grupo. Ya les han buscado hotel, y %V ha preguntado si tiene parking.',
  '%A le chupa el cuello a %V hasta dejarle un moratón. %V lleva bufanda en la ducha.',
  '%A le lame la oreja a %V y %V gime. Estaba hablando con el banco. Le han bajado los intereses.',
  '%V le dice a %A que con la lengua no, que le da cosa. Se lo dice quitándose la camiseta.',
  '%A le recorre el cuello a %V con la lengua, sin prisa. %V ha visto pasar su vida entera, y esta es la mejor parte.',
  'Lametón de %A en la cara de %V. %V dice que las babas son buenas para la piel. Se lo acaba de inventar.',
  '%A le lame los dedos a %V uno a uno. A %V se le hacen pocos dedos.',
  '%A le chupa la oreja a %V y %V empieza a decir que sí a todo. Ha salido de ahí con un seguro de vida y dos gatos.',
  '%A le lame la frente a %V, como las vacas a los terneros. %V ha intentado levantarse y le temblaban las patas.',
  '%V se queja del lametón de %A. Dice que la otra mejilla se le ha quedado seca y que así no puede salir a la calle.',
  '%A le lame el cuello a %V y a %V se le aflojan las rodillas, el cinturón y los principios.',
  '%A le deja la oreja a %V chorreando de saliva. %V oye el mar.',
  '%A le chupa el pulgar a %V sin dejar de mirarle. %V ha perdido el hilo, la vergüenza y el autobús.',
  '%A le lame la boca a %V. %V dice que eso no es un beso y abre la boca igual.',
  'Lengua de %A en el cuello de %V. %V lo ha estirado tanto que ahora ve por encima de la gente.',
  '%A le lame la cara a %V y %V se limpia con la mano. Luego %V se lame la mano. Qué guarrada.',
  'La lengua de %A baja por el cuello de %V y sigue bajando. %V acaba de anular lo que tenía esta tarde.',
];

// ACORRALAR CONTRA LA PARED. Dominancia: %A manda y %V cede, se derrite o
// intenta escaparse y no puede. Nunca forzado: o quiere o hace el ridiculo.
const KABEDON = [
  '%A acorrala a %V contra la pared y le pregunta adónde iba. %V iba a mear. Ya no hace falta.',
  '%A apoya el brazo en la pared junto a la cara de %V. %V iba a soltar una frase buenísima y le ha salido «hola, pared».',
  '%A le corta el paso a %V con el brazo en la pared. La puerta está abierta, a un metro. %V ha alargado el pie y la ha cerrado.',
  '%A planta la mano en la pared, al lado de la cabeza de %V. Se han caído dos azulejos y las bragas de alguien.',
  '%V intenta escaparse por debajo del brazo de %A y se queda ahí debajo, oliéndole.',
  '%A arrincona a %V y se acerca despacio. %V ha cerrado los ojos y ha sacado los morros. %A solo quería el enchufe.',
  '%A acorrala a %V y le mira la boca. %V se ha pasado la lengua por los dientes por si había perejil. Había.',
  '%V dice que se va cuando quiera. Lo dice agarrándose al brazo con el que %A le tiene contra la pared.',
  '%A da un golpe en la pared junto a la oreja de %V. El vecino ha contestado con otro, y %V ha gritado «¡ocupado!».',
  '%A le corta la salida a %V con el brazo. %V pone voz de que le da igual, y le ha salido la voz de un globo.',
  '%A pega a %V a la pared y le susurra algo. %V dice «vale» sin haber oído nada.',
  '%V levanta las manos contra la pared como en un atraco. Al rato las baja hasta la cintura de %A.',
  '%A encierra a %V entre los brazos y la pared. %V busca la salida en el pecho de %A, con las dos manos.',
  '%A acorrala a %V y le levanta la barbilla con un dedo. %V ha perdido el equilibrio y ha acabado justo donde quería.',
  '%V le sostiene la mirada a %A con la espalda en la pared. Aguanta dos segundos. Al tercero, le mira la boca.',
  '%A arrincona a %V y no dice nada. %V ha dicho «aquí no» y ha señalado dónde sí.',
  '%V se ríe de los nervios contra la pared. %A se acerca más y a %V le ha dado hipo. Ya van catorce.',
  '%A apoya los dos brazos en la pared, con %V en medio. Estaba recién pintada. %V se va a casa con el culo blanco y muy buena cara.',
  '%A acorrala a %V y le deja un palmo de aire. A %V le sobraban los cinco dedos.',
  '%A apoya la mano en la pared y se acerca a un centímetro de %V. %V ha tragado saliva y se ha oído en el patio.',
  '%V va de chulería contra la pared y pregunta «¿y ahora qué?». %A se lo ha dicho al oído. %V ha pedido una silla.',
  '%A acorrala a %V y le pregunta si tiene algo que decir. %V ha dado nombres, fechas y el PIN.',
  '%A deja a %V con la espalda en la pared y se va sin hacer nada. %V se queda ahí, con cara de que le han robado algo.',
  '%V pide un segundo con la espalda en la pared, se coloca el pelo y dice «ya». %A no ha movido el brazo.',
  'Con la espalda de %V en la pared, %A le pregunta quién manda. %V ha contestado antes de que acabara la pregunta.',
  '%V decía que lo de la pared y el brazo es una chorrada de anime. Ahora está buscando más paredes.',
  '%A arrincona a %V y %V le toca el brazo «para apartarlo». Lleva un rato apartándolo, de arriba abajo.',
  '%A pone el brazo en la pared y le cierra el paso a %V. %V tenía prisa. El tren ya ha salido y nadie lo echa de menos.',
  '%A arrincona a %V y le aparta el pelo de la cara. %V se ha presentado. Ya se conocían.',
  '%A acorrala a %V con medio grupo delante. Alguien pregunta «¿molestamos?» y %V ha dicho que sí.',
];

// CHULEAR. La sonrisita de %A por encima del hombro y como le revienta a
// %V. %V se pica, contesta tarde y pierde.
const SMUG = [
  '%A lee lo de %V y sonríe de lado. Con media boca le ha ganado a cuatro párrafos.',
  '%A mira a %V por encima del hombro, como se mira un asiento del metro antes de sentarse. Ha preferido quedarse de pie.',
  '%A le levanta una ceja a %V. %V ha borrado el mensaje, el borrador y la aplicación.',
  '%A sonríe con superioridad y %V dice que le da igual. Se lo ha dicho también a la cajera del súper.',
  '%A le dedica a %V una sonrisita de chulería. %V encuentra la respuesta perfecta tres horas después, en la ducha.',
  '%A mira a %V de arriba abajo con media sonrisa. No ha tardado nada, había poco que ver.',
  '%V le pregunta a %A de qué se ríe. %A sonríe y pregunta si quiere la lista por orden alfabético.',
  '%A sonríe mientras %V se explica. Ha pedido palomitas y que no se salte la parte de las excusas.',
  '%A levanta una ceja y se acaba la discusión. A %V le quedaban siete argumentos y se los está contando al espejo.',
  '%V intenta devolverle la sonrisa chula a %A. Le sale la de la foto del DNI.',
  '%A mira a %V por encima del hombro. %V se estira todo lo que puede y sigue sin llegar.',
  '%A le contesta a %V con un «ajá» y una sonrisita. %V lleva dos días buscándole el significado al «ajá».',
  '«Te lo dije», dice la puta sonrisita de %A. %V no puede ni contestar: se lo dijo.',
  '%A se ríe por encima del hombro de lo que ha dicho %V. %V se lo toma como algo personal. Lo es.',
  '%V jura que no le afecta la sonrisita de %A. Lo jura en un audio cabreado de dos minutos.',
  '%A sonríe con chulería y %V se pica tanto que se le ha puesto el cuello rojo. Ahora hace juego con la cara.',
  '%A mira a %V con media sonrisa de «sigue, sigue». %V ha seguido. Ya va por el centro de la Tierra.',
  '%A aplaude a %V muy despacio y con una sonrisita. %V ha hecho una reverencia. No era por eso.',
  '%V se pica con la sonrisita de %A y le escribe por privado. %A le deja en visto, sonriendo.',
  '%A sonríe con chulería mientras %V intenta cambiar de tema. El tema nuevo también lo pierde.',
  '%A sonríe y se mira las uñas mientras habla %V. Las uñas le han parecido más interesantes.',
  '%A le levanta una ceja a %V y %V duda de todo. Ha ido a comprobar cómo se escribe su propio nombre.',
  '%A sonríe de lado y no dice nada. %V se jura no contestar y contesta a los nueve segundos.',
  '%A sonríe con la tranquilidad de quien tiene la captura. %V está jurando que eso no lo ha escrito nunca.',
  '%A le da dos palmaditas en el hombro a %V y sonríe. %V se ha sentido como un perro mojado en un ascensor.',
  '%V presume de algo y %A levanta una ceja. %V ha bajado la cifra a la mitad sin que nadie se lo pida.',
  '%A le sonríe con superioridad y %V dice «¿qué?». %A sigue sonriendo y %V sigue sin saber el qué.',
  'La sonrisita de %A le revienta tanto a %V que la ha intentado copiar delante del espejo. Parecía estreñimiento.',
  '%A mira a %V desde arriba. Miden lo mismo.',
  '%V lleva media hora intentando borrarle la sonrisita a %A. Solo ha conseguido ensanchársela.',
];

// BABAS Y SANGRE POR LA NARIZ. Lo que provoca %V en %A, el topico del anime
// para «esto esta muy bueno». Es un piropo bestia en forma de reaccion.
const NOSEBLEED = [
  '%V pasa por delante y a %A le sale un chorro de sangre por la nariz. %V da la vuelta y vuelve a pasar.',
  '%A amplía la foto de %V y se le cae la baba en la pantalla. Con la baba le ha dado like a una de 2019.',
  '%V manda una foto al grupo y a %A le sangra la nariz. %V no la borra, la fija.',
  'A %A le sangra la nariz cada vez que escribe %V. Han gastado dos rollos de cocina y %V solo ha dicho «ok».',
  '%A babea tanto mirando a %V que han puesto el cartel de suelo mojado.',
  '%A dice que la nariz le sangra por el calor. %V se ha desabrochado un botón y aquello parecía el Niágara.',
  '%V se agacha a por un boli y a %A le estalla la nariz. El boli ya no hay quien lo use.',
  '%V le pregunta a %A si está bien, en bañador y mordiéndose el labio. No, %V. Ya no le queda sangre para estar bien.',
  '%A le pide a %V que se ponga algo encima, que le sangra la nariz. %V se quita algo.',
  'A %A se le cae la baba con %V y le ha hecho un agujero a la mesa, como la de Alien.',
  'A %A le revienta la nariz con el último audio de %V. Y era un audio normal, de los de «llego tarde».',
  '%V cambia la foto de perfil y a %A le sangra la nariz. Ha tenido que leer el resto del chat con los pies en alto.',
  '%A babea tanto con %V que el perro le ha cedido el cuenco.',
  '%V le limpia la nariz a %A con el pulgar, muy cerquita. %A ha perdido otro litro y el conocimiento.',
  '%A sangra por la nariz mirando a %V. %V ha sacado la fregona sin dejar de hablar, que ya tiene práctica.',
  '%A sueña con %V y amanece con la almohada como en una peli de miedo. Era la nariz. Casi todo.',
  '%V se ríe y a %A le vuelve a sangrar la nariz. El médico le ha prohibido la sal, el alcohol y %V.',
  '%A se mete un pañuelo en cada agujero de la nariz. Aparece %V y salen disparados.',
  '%A babea con la boca abierta mirando a %V. Le ha entrado una mosca y ni lo ha notado.',
  '%V se arrima un centímetro a %A y a %A le gotea la nariz. %V se arrima otro, a ver qué pasa.',
  '%A ha perdido tanta sangre por la nariz mirando a %V que ya no le dejan donar.',
  '%A ha gastado cuarenta pañuelos mirando a %V. Solo los dos primeros eran para la nariz.',
  '%V dice «hola» y a %A se le cae la baba. Ha contestado «blub».',
  '%A dice que la sangre de la nariz es alergia. Le han hecho las pruebas: polen, nada. %V en camiseta mojada, positivo.',
  '%V le manda un selfi a %A, de los de ver una vez. %A lo ha visto una vez. Ha salido en camilla y sangrando por la nariz.',
  '%A jura que %V no le dice nada. Lo jura con un algodón en cada agujero de la nariz y la camisa de un carnicero.',
  '%V está «escribiendo…» y a %A ya le sangra la nariz. Al final %V no ha mandado nada y se ha perdido medio litro.',
  '%A babea mirando a %V con tanto descaro que %V le pasa una servilleta, sin dejar de posar.',
  '%V se recoge el pelo y a %A le estalla la nariz. %V se lo suelta y se lo vuelve a recoger, por si acaso.',
  '%A se limpia la sangre de la nariz y vuelve a mirar a %V. Ha sangrado otra vez. Los ratones aprenden antes con la descarga.',
];

module.exports = { HUG, FACEPALM, BAKA, LICK, KABEDON, SMUG, NOSEBLEED, NOM, PECK, CUM, SLEEP, POUT, BLEH,
  SEDUCE, PREG, UNDRESS, SPANK, LICKASS, GROPE, TICKLE, HANDHOLD,  STARE, LAUGH, YEET, KILL, FEED, KISS, CUDDLE, PAT,  PUNCH, SLAP, BITE, KICK, BONK, FUCK, ANAL, ROAST_USUARIO };
