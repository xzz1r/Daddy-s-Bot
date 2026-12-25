// Avisos de !kick. Salen en el grupo ANTES de echar, para que lo vean.
//
// Ataques a la persona, y nada más (dueño, 23 oct): «deben decir que da asco
// y ta ta ta, no debes inventarte algo, solo debes dar ataques a su persona».
// El bot no sabe qué hizo cada cual, así que no se le inventan hechos (audios,
// faltas, meses callado): se le dice lo que es. Que da asco, que no vale nada,
// que nadie la soporta, que sobra. Un solo párrafo, largo, y sin la coletilla
// de cierre siempre igual. «Sitio», no «plaza». pickFresh las reparte por
// grupo.
//
// SIN DAR POR HECHO EL GÉNERO (GUIA §9): «das asco», «eres un parásito»,
// «eres insoportable», nunca «eres un inútil» ni un adjetivo en -o pegado a
// quien lee. El vocativo suelto sí vale.
//
// %M se sustituye por las menciones. Singular (tú) y plural (vosotros).
// Nada de ustedes.
//
// SESENTA, Y CADA UNA CON SU ÁNGULO (dueño, 13 nov: «muchas son demasiado
// repetitivas»). Las quince primeras fijaron el molde —«%M eres [algo],
// [insulto]», la lista «no aportas, no sumas, no vales», el cierre «Te echo
// porque…» o «Hoy se…»— y de la 16 en adelante casi todas lo copiaban
// cambiando el sustantivo. Las flojas de ese tramo se reescribieron, cada una
// por un defecto distinto (el ego, la cobardía, la envidia, la falsedad, el
// victimismo, la pesadez…), y se añadieron diez. Una nueva no repite ángulo,
// apertura ni cierre de otra: si se parece a una que ya está, no entra.
//
// REESCRITAS LAS SESENTA (dueño, 25 dic: «reescribe lo que parezca IA… ultra
// hiriente y gracioso»). Lo que cantaba a máquina: la lista de tres («no
// aportas, no sumas y no vales»), «no es mala suerte: es lo que eres» y el
// «Te echo porque…» del final. Cada una lleva ahora el insulto directo, una
// cosa concreta que se ve (la bragueta abierta, el coche que está en el
// taller, la pala) y un cierre que no repite ninguna otra. La forma plural se
// escribe a la vez que la singular: si se toca una, se toca la otra.
//
const AVISOS_KICK = [
  {
    uno: '%M, das asco, gilipoyas, y no lo digo por lo que escribes. Lo digo por ti: por la cara que pones, por cómo hueles y porque alguien te parió y encima te puso nombre. Me lavo las manos solo de escribirlo. Fuera de mi vista.',
    varios: '%M, dais asco, gilipoyas, y no lo digo por lo que escribís. Lo digo por vosotros: por la cara que ponéis, por cómo oléis y porque alguien os parió y encima os puso nombre. Me lavo las manos solo de escribirlos. Fuera de mi vista.',
  },
  {
    uno: '%M, hay gente que cae mal por lo que hace. Tú caes mal antes de abrir la boca, imbécil, y cuando la abres se entiende por qué. A mí no me has hecho nada y ya me apetece escupirte. Largo de aquí antes de que me decida.',
    varios: '%M, hay gente que cae mal por lo que hace. Vosotros caéis mal antes de abrir la boca, imbéciles, y cuando la abrís se entiende por qué. A mí no me habéis hecho nada y ya me apetece escupiros. Largo de aquí antes de que me decida.',
  },
  {
    uno: '%M, no sirves para nada, puto inútil. Ni para trabajar, ni para follar, ni para estar en un grupo de WhatsApp, que solo pide tener pulgares. He buscado una sola cosa que hagas bien y me he cansado yo antes que tú. Vete a estorbar a otra parte.',
    varios: '%M, no servís para nada, putos inútiles. Ni para trabajar, ni para follar, ni para estar en un grupo de WhatsApp, que solo pide tener pulgares. He buscado una sola cosa que hagáis bien y me he cansado yo antes que vosotros. Marchaos a estorbar a otra parte.',
  },
  {
    uno: '%M, eres escoria, hijo de puta, y se te nota hasta en el saludo. Lo que dices da vergüenza, lo que te callas seguro que es delito, y aun así te paseas por aquí con la cabeza bien alta. Bájala, que vas a necesitar ver el escalón.',
    varios: '%M, sois escoria, hijos de puta, y se os nota hasta en el saludo. Lo que decís da vergüenza, lo que os calláis seguro que es delito, y aun así os paseáis por aquí con la cabeza bien alta. Bajadla, que vais a necesitar ver el escalón.',
  },
  {
    uno: '%M, das pena, desgraciado, y la pena se acaba. Te he aguantado por lástima y tú te lo has tomado como cariño. Cariño, mis cojones: me dabas lo mismo que un perro cojo, y el perro por lo menos no escribe. Hala, a la calle.',
    varios: '%M, dais pena, desgraciados, y la pena se acaba. Os he aguantado por lástima y vosotros os lo habéis tomado como cariño. Cariño, mis cojones: me dabais lo mismo que un perro cojo, y el perro por lo menos no escribe. Hala, todos a la calle.',
  },
  {
    uno: '%M, eres un parásito, cabrón. Te enganchas a la gente, le chupas las ganas de vivir y luego preguntas qué hay en la nevera. De mí no sacas nada más: te arranco con pinzas, miro que no se quede la cabeza dentro y quemo las pinzas.',
    varios: '%M, sois parásitos, cabrones. Os engancháis a la gente, le chupáis las ganas de vivir y luego preguntáis qué hay en la nevera. De mí no sacáis nada más: os arranco con pinzas, miro que no se quede ninguna cabeza dentro y quemo las pinzas.',
  },
  {
    uno: '%M, das una vergüenza ajena que duele, imbécil. A ti no te duele porque no te enteras: sueltas lo que sueltas y te quedas esperando el aplauso. Ahí lo tienes, te aplaudo yo, pero con la puerta en medio.',
    varios: '%M, dais una vergüenza ajena que duele, imbéciles. A vosotros no os duele porque no os enteráis: soltáis lo que soltáis y os quedáis esperando el aplauso. Ahí lo tenéis, os aplaudo yo, pero con la puerta en medio.',
  },
  {
    uno: '%M, me das asco, puta, y te lo digo a la cara porque soy así de elegante. Asco de leerte, asco de verte en la lista y asco de pensar que hay gente que te ha dado la mano y luego ha comido. Sal, y no toques nada.',
    varios: '%M, me dais asco, putas, y os lo digo a la cara porque soy así de elegante. Asco de leeros, asco de veros en la lista y asco de pensar que hay gente que os ha dado la mano y luego ha comido. Salid, y no toquéis nada.',
  },
  {
    uno: '%M, eres basura, gilipoyas, y de la que gotea. Te he tenido aquí dentro hasta que el olor ha llegado a mi sitio. Te cojo con dos dedos, te bajo con el brazo estirado y no vuelvo a pensar en ti ni cuando pase el camión.',
    varios: '%M, sois basura, gilipoyas, y de la que gotea. Os he tenido aquí dentro hasta que el olor ha llegado a mi sitio. Os cojo con dos dedos, os bajo con el brazo estirado y no vuelvo a pensar en vosotros ni cuando pase el camión.',
  },
  {
    uno: '%M, no vales nada, hijo de puta. Si te vendiera, tendría que pagar yo a quien se te llevase. Si te regalara, me denunciaban. Así que te tiro, que es gratis y encima lo disfruto. Cuidado con el bordillo.',
    varios: '%M, no valéis nada, hijos de puta. Si os vendiera, tendría que pagar yo a quien se os llevase. Si os regalara, me denunciaban. Así que os tiro, que es gratis y encima lo disfruto. Cuidado con el bordillo.',
  },
  {
    uno: '%M, eres un fracaso, imbécil. Hay gente que fracasa intentando algo. Tú has fracasado en el sofá, con el móvil en una mano y la otra dentro del pantalón. De aquí a la puta calle hay diez pasos: es la única carrera que vas a terminar.',
    varios: '%M, sois un fracaso, imbéciles. Hay gente que fracasa intentando algo. Vosotros habéis fracasado en el sofá, con el móvil en una mano y la otra dentro del pantalón. De aquí a la puta calle hay diez pasos: es la única carrera que vais a terminar.',
  },
  {
    uno: '%M, eres insoportable, capullo. La primera frase tuya cansa, la segunda da dolor de cabeza y a la tercera ya estoy buscando dónde se te apaga. Lo he encontrado: está en la lista de miembros, al lado de tu nombre. Qué paz.',
    varios: '%M, sois insoportables, capullos. La primera frase vuestra cansa, la segunda da dolor de cabeza y a la tercera ya estoy buscando dónde se os apaga. Lo he encontrado: está en la lista de miembros, al lado de vuestros nombres. Qué paz.',
  },
  {
    uno: '%M, aquí no te quiere nadie, puto inútil. No hay dudas ni está la cosa repartida. No te quiere ni quien te saluda, que lo hace para que no preguntes qué pasa. Pues ahora pasa esto: te echo.',
    varios: '%M, aquí no os quiere nadie, putos inútiles. No hay dudas ni está la cosa repartida. No os quiere ni quien os saluda, que lo hace para que no preguntéis qué pasa. Pues ahora pasa esto: os echo.',
  },
  {
    uno: '%M, meterte aquí fue un error, gilipoyas, y no el primero que se comete contigo: ya naciste con cara de haber entrado por la puerta que no era. Este lo arreglo yo. El otro, que lo mire tu familia.',
    varios: '%M, meteros aquí fue un error, gilipoyas, y no el primero que se comete con vosotros: ya nacisteis con cara de haber entrado por la puerta que no era. Este lo arreglo yo. El otro, que lo mire vuestra familia.',
  },
  {
    uno: '%M, eres una lacra, hijo de puta. Vas por la vida con la boca abierta y la mano puesta, a ver qué cae. No das nada, no devuelves nada y encima pones mala cara si te dan poco. Hoy cae una patada en el culo. Entera para ti.',
    varios: '%M, sois una lacra, hijos de puta. Vais por la vida con la boca abierta y la mano puesta, a ver qué cae. No dais nada, no devolvéis nada y encima ponéis mala cara si os dan poco. Hoy caen patadas en el culo. Hay para todos.',
  },
  {
    uno: '%M, eres tan mediocre, imbécil, que ni insultarte luce. He buscado algo en lo que seas lo peor y siempre hay alguien que te gana. No destacas ni dando asco. Te echo sin gastar en ti ni una frase buena.',
    varios: '%M, sois tan mediocres, imbéciles, que ni insultaros luce. He buscado algo en lo que seáis lo peor y siempre hay alguien que os gana. No destacáis ni dando asco. Os echo sin gastar en vosotros ni una frase buena.',
  },
  {
    uno: '%M, eres prescindible, cabrón. Si te quito, no se cae nada, no se para nada y no pregunta nadie. Lo sé porque te estoy quitando ahora mismo y ya va todo mejor. Haz la prueba en tu casa, a ver si te abren.',
    varios: '%M, sois prescindibles, cabrones. Si os quito, no se cae nada, no se para nada y no pregunta nadie. Lo sé porque os estoy quitando ahora mismo y ya va todo mejor. Haced la prueba en vuestra casa, a ver si os abren.',
  },
  {
    uno: '%M, te crees importante, comemierda. Entras con cara de que te estaban esperando, sueltas tu opinión y miras a ver quién toma nota. No te esperaba nadie, y la nota te la pongo yo: un cero y la puerta. Con ese ego, sal de lado.',
    varios: '%M, os creéis importantes, comemierdas. Entráis con cara de que os estaban esperando, soltáis vuestra opinión y miráis a ver quién toma nota. No os esperaba nadie, y la nota os la pongo yo: un cero y la puerta. Con esos egos, salid de lado.',
  },
  {
    uno: '%M, mendigas atención, gilipoyas, y te vale cualquiera: una risa, un insulto, un visto. Pues enhorabuena, hoy tienes la de todos a la vez. Dura lo que tardo en echarte. Disfrútala, que ya se está acabando.',
    varios: '%M, mendigáis atención, gilipoyas, y os vale cualquiera: una risa, un insulto, un visto. Pues enhorabuena, hoy tenéis la de todos a la vez. Dura lo que tardo en echaros. Disfrutadla, que ya se está acabando.',
  },
  {
    uno: '%M, eres veneno, hijo de puta. Llegas, dices dos cosas y la gente se queda de mala hostia sin saber con quién. Contigo, imbécil, es siempre contigo. Te echo, me enjuago la boca y escupo donde has estado.',
    varios: '%M, sois veneno, hijos de puta. Llegáis, decís dos cosas y la gente se queda de mala hostia sin saber con quién. Con vosotros, imbéciles, es siempre con vosotros. Os echo, me enjuago la boca y escupo donde habéis estado.',
  },
  {
    uno: '%M, no tienes nada dentro, imbécil. Ni gracia, ni luces, ni una opinión que no hayas sacado de un vídeo de quince segundos. Te soplo en una oreja y sale el aire por la otra. Así da gusto echarte: no pesas nada.',
    varios: '%M, no tenéis nada dentro, imbéciles. Ni gracia, ni luces, ni una opinión que no hayáis sacado de un vídeo de quince segundos. Os soplo en una oreja y sale el aire por la otra. Así da gusto echaros: no pesáis nada.',
  },
  {
    uno: '%M, tienes dos caras, hipócrita de mierda, y no te han dado una buena ni por insistir. Con una sonríes y con la otra rajas en cuanto alguien se da la vuelta. Elige en cuál te cierro la puerta, que hoy doy a escoger.',
    varios: '%M, tenéis dos caras por cabeza, hipócritas de mierda, y no os han dado una buena ni por insistir. Con una sonreís y con la otra rajáis en cuanto alguien se da la vuelta. Elegid en cuál os cierro la puerta, que hoy doy a escoger.',
  },
  {
    uno: '%M, eres una sanguijuela, cabrón. Pides, chupas y, cuando ya no queda nada, te vas a por otra persona con la boca todavía manchada. Conmigo te has quedado con hambre, y así te vas.',
    varios: '%M, sois unas sanguijuelas, cabrones. Pedís, chupáis y, cuando ya no queda nada, os vais a por otra persona con la boca todavía manchada. Conmigo os habéis quedado con hambre, y así os vais.',
  },
  {
    uno: '%M, eres tan gris, capullo, que he tenido que leer tu nombre dos veces para saber a quién echaba. Y a la segunda tampoco. No dejas ni mal recuerdo, y mira que eso lo consigue cualquiera. Vete, que no se te va a notar.',
    varios: '%M, sois tan grises, capullos, que he tenido que leer vuestros nombres dos veces para saber a quién echaba. Y a la segunda tampoco. No dejáis ni mal recuerdo, y mira que eso lo consigue cualquiera. Marchaos, que no se os va a notar.',
  },
  {
    uno: '%M, eres un asco de persona, imbécil, y no hace falta tratarte mucho: con un rato ya dan ganas de ducharse. Por fuera das grima y por dentro es peor, que ahí no llega el jabón. Sal, que tengo que fregar donde pisabas.',
    varios: '%M, sois un asco de personas, imbéciles, y no hace falta trataros mucho: con un rato ya dan ganas de ducharse. Por fuera dais grima y por dentro es peor, que ahí no llega el jabón. Salid, que tengo que fregar donde pisabais.',
  },
  {
    uno: '%M, sobras, hijo de puta. Sobras aquí, sobras en las bodas y sobras hasta en los tríos, que te dejan mirando y sujetando la ropa. Suelta la ropa y vete, que hoy tampoco te toca.',
    varios: '%M, sobráis, hijos de puta. Sobráis aquí, sobráis en las bodas y sobráis hasta en los tríos, que os dejan mirando y sujetando la ropa. Soltad la ropa y marchaos, que hoy tampoco os toca.',
  },
  {
    uno: '%M, eres tan inútil, gilipoyas, que hasta para irte vas a necesitar ayuda. Primero un pie, luego el otro, la boca cerrada y sin tocar nada. Da igual, te llevo yo del pescuezo, que si te suelto te quedas a vivir en el felpudo.',
    varios: '%M, sois tan inútiles, gilipoyas, que hasta para iros vais a necesitar ayuda. Primero un pie, luego el otro, la boca cerrada y sin tocar nada. Da igual, os llevo yo del pescuezo, que si os suelto os quedáis a vivir en el felpudo.',
  },
  {
    uno: '%M, eres repugnante, puta, y encima te sale solo. No te hace falta ni intentarlo: respiras y ya hay alguien apartando el plato. Vete con las babas puestas, la mano todavía pegajosa y mi bendición. A tomar por culo.',
    varios: '%M, sois repugnantes, putas, y encima os sale solo. No os hace falta ni intentarlo: respiráis y ya hay alguien apartando el plato. Marchaos con las babas puestas, las manos todavía pegajosas y mi bendición. A tomar por culo.',
  },
  {
    uno: '%M, no eres nadie, gilipoyas. En la cama no te preguntan el nombre, en las fiestas te lo dicen mal y aquí lo borro yo ahora mismo. Es lo más que ha hecho alguien por tu nombre en mucho tiempo.',
    varios: '%M, no sois nadie, gilipoyas. En la cama no os preguntan el nombre, en las fiestas os lo dicen mal y aquí lo borro yo ahora mismo. Es lo más que ha hecho alguien por vuestros nombres en mucho tiempo.',
  },
  {
    uno: '%M, aburres, pedazo de mierda. Aburres contando chistes, aburres contando penas y seguro que aburres follando, que ya tiene delito. Te echo sin esperar al final, que es lo que hacen todos contigo.',
    varios: '%M, aburrís, pedazos de mierda. Aburrís contando chistes, aburrís contando penas y seguro que aburrís follando, que ya tiene delito. Os echo sin esperar al final, que es lo que hacen todos con vosotros.',
  },
  {
    uno: '%M, eres cobarde, imbécil. Hablas fuerte en el móvil y pides la comida por una app para no tener que llamar. A la cara no has dicho nada en tu vida. Yo sí: me das asco y te vas. ¿Ves? No es tan difícil.',
    varios: '%M, sois cobardes, imbéciles. Habláis fuerte en el móvil y pedís la comida por una app para no tener que llamar. A la cara no habéis dicho nada en vuestra vida. Yo sí: me dais asco y os vais. ¿Veis? No es tan difícil.',
  },
  {
    uno: '%M, no tienes ni puta gracia, payaso. Cuentas un chiste y hay que preguntarte si ya ha terminado. Luego lo explicas, y es peor. Este lo vas a entender a la primera: te echo. El remate va al final, apunta.',
    varios: '%M, no tenéis ni puta gracia, payasos. Contáis un chiste y hay que preguntaros si ya ha terminado. Luego lo explicáis, y es peor. Este lo vais a entender a la primera: os echo. El remate va al final, apuntad.',
  },
  {
    uno: '%M, te come la envidia, rata, y te come con la boca abierta. Ves a alguien feliz y se te pone la cara de quien ha pisado una mierda en chanclas. A mí no me mires así, que yo me quedo dentro y tú no.',
    varios: '%M, os come la envidia, ratas, y os come con la boca abierta. Veis a alguien feliz y se os pone la cara de quien ha pisado una mierda en chanclas. A mí no me miréis así, que yo me quedo dentro y vosotros no.',
  },
  {
    uno: '%M, eres un puto chiste, hijo de puta, y lo bueno es que no lo sabes. Te tomas en serio, te vistes, sales a la calle y hasta votas. Yo ya me he reído bastante. Adiós.',
    varios: '%M, sois un puto chiste, hijos de puta, y lo bueno es que no lo sabéis. Os tomáis en serio, os vestís, salís a la calle y hasta votáis. Yo ya me he reído bastante. Adiós.',
  },
  {
    uno: '%M, eres una mierda, gilipoyas, y uso la palabra exacta: hueles, te pegas a la suela y no hay quien te quite del todo. He probado con un palo y con la esquina de la acera. Voy a por la manguera.',
    varios: '%M, sois una mierda, gilipoyas, y uso la palabra exacta: oléis, os pegáis a la suela y no hay quien os quite del todo. He probado con un palo y con la esquina de la acera. Voy a por la manguera.',
  },
  {
    uno: '%M, no tienes sangre, cabrón. Te preguntan qué quieres cenar y miras a ver qué pide el de al lado. Dices «me da igual» tantas veces que al final me das igual tú. ¿Te echo? Da igual lo que contestes.',
    varios: '%M, no tenéis sangre, cabrones. Os preguntan qué queréis cenar y miráis a ver qué piden los de al lado. Decís «me da igual» tantas veces que al final me dais igual vosotros. ¿Os echo? Da igual lo que contestéis.',
  },
  {
    uno: '%M, eres un NPC, zombi. Repites la frase de otro, te ríes cuando se ríen los demás y el resto del tiempo miras la pared. Nadie ha sacado nunca nada de hablar contigo, ni una misión ni una triste poción. Te borro, y la partida va más fluida.',
    varios: '%M, sois unos NPC, zombis. Repetís la frase de otro, os reís cuando se ríen los demás y el resto del tiempo miráis la pared. Nadie ha sacado nunca nada de hablar con vosotros, ni una misión ni una triste poción. Os borro, y la partida va más fluida.',
  },
  {
    uno: '%M, eres lo peor que ha pisado este grupo, imbécil, y te aviso de que había nivel. Aquí ha habido babosos, pesados y gente que mandaba cadenas, y les has ganado a todos sin despeinarte. Te llevas el récord. Y la puerta, en la cara.',
    varios: '%M, sois lo peor que ha pisado este grupo, imbéciles, y os aviso de que había nivel. Aquí ha habido babosos, pesados y gente que mandaba cadenas, y les habéis ganado a todos sin despeinaros. Os lleváis el récord. Y la puerta, en la cara.',
  },
  {
    uno: '%M, nadie te soporta, puta, y lo he intentado. Te he leído con paciencia, te he leído con hambre y te he leído con dos copas encima, y no mejoras ni con la tercera. He decidido dejar de intentarlo: te echo por el asco que me das.',
    varios: '%M, nadie os soporta, putas, y lo he intentado. Os he leído con paciencia, os he leído con hambre y os he leído con dos copas encima, y no mejoráis ni con la tercera. He decidido dejar de intentarlo: os echo por el asco que me dais.',
  },
  {
    uno: '%M, das ganas de vomitar, gilipoyas, y no de las que se pasan respirando hondo: de las de abrazarse al váter y prometer cosas. Te echo ya, que me ha subido hasta aquí, y la próxima arcada no me la trago por ti.',
    varios: '%M, dais ganas de vomitar, gilipoyas, y no de las que se pasan respirando hondo: de las de abrazarse al váter y prometer cosas. Os echo ya, que me ha subido hasta aquí, y la próxima arcada no me la trago por vosotros.',
  },
  {
    uno: '%M, eres ruin, hijo de puta. De partir la cuenta en céntimos, de contar las patatas que ha cogido cada uno y de pedir el tique del regalo para ver cuánto costó. Con esa alma de calderilla no te quiero aquí ni gratis.',
    varios: '%M, sois ruines, hijos de puta. De partir la cuenta en céntimos, de contar las patatas que ha cogido cada uno y de pedir el tique del regalo para ver cuánto costó. Con esas almas de calderilla no os quiero aquí ni gratis.',
  },
  {
    uno: '%M, eres despreciable, cabrón, y te lo demuestro: voy a echarte y no va a protestar nadie. Cuento hasta tres. Una. Dos. Ni una mano levantada, ni la tuya, que ya estás mirando la puerta. Tres.',
    varios: '%M, sois despreciables, cabrones, y os lo demuestro: voy a echaros y no va a protestar nadie. Cuento hasta tres. Una. Dos. Ni una mano levantada, ni las vuestras, que ya estáis mirando la puerta. Tres.',
  },
  {
    uno: '%M, vives de lamer culos, imbécil, y ni eso lo haces bien: mucha lengua, poca técnica y la barbilla brillante. Te arrimas a quien manda, y aquí mando yo, así que mira de qué te ha servido. Cierra la boca, límpiate y sal.',
    varios: '%M, vivís de lamer culos, imbéciles, y ni eso lo hacéis bien: mucha lengua, poca técnica y la barbilla brillante. Os arrimáis a quien manda, y aquí mando yo, así que mirad de qué os ha servido. Cerrad la boca, limpiaos y salid.',
  },
  {
    uno: '%M, pudres todo lo que tocas, puta. Te dan una conversación tranquila y en cinco minutos hay dos personas que no se hablan y tú preguntando «¿qué ha pasado?». Has pasado tú. Y ahora vas a pasar por esa puerta.',
    varios: '%M, pudrís todo lo que tocáis, putas. Os dan una conversación tranquila y en cinco minutos hay dos personas que no se hablan y vosotros preguntando «¿qué ha pasado?». Habéis pasado vosotros. Y ahora vais a pasar por esa puerta.',
  },
  {
    uno: '%M, eres una decepción, capullo, y mira que de ti no esperaba nada. El listón estaba en el suelo y has pasado por debajo. Para eso hace falta cavar, y es el único esfuerzo que te he visto hacer. Llévate la pala.',
    varios: '%M, sois una decepción, capullos, y mira que de vosotros no esperaba nada. El listón estaba en el suelo y habéis pasado por debajo. Para eso hace falta cavar, y es el único esfuerzo que os he visto hacer. Llevaos la pala.',
  },
  {
    uno: '%M, eres una desgracia, puta, y de las que no cubre el seguro. He llamado y me han dicho que incendios sí, que inundaciones sí y que a ti te aguante tu familia. Pues que venga a recogerte, que te he dejado en la puerta.',
    varios: '%M, sois una desgracia, putas, y de las que no cubre el seguro. He llamado y me han dicho que incendios sí, que inundaciones sí y que a vosotros os aguante vuestra familia. Pues que venga a recogeros, que os he dejado en la puerta.',
  },
  {
    uno: '%M, no te mereces este grupo, gilipoyas. No te mereces ni el de los vecinos, y ahí se discute de quién se ha meado en el ascensor. Fuiste tú, que te estoy viendo la cara. Quedas fuera de los dos.',
    varios: '%M, no os merecéis este grupo, gilipoyas. No os merecéis ni el de los vecinos, y ahí se discute de quién se ha meado en el ascensor. Fuisteis vosotros, que os estoy viendo la cara. Quedáis fuera de los dos grupos.',
  },
  {
    uno: '%M, eres un caso perdido, hijo de puta. He intentado verte algo bueno, te lo juro. He bajado el brillo, he entornado los ojos y me he puesto de lado. Nada. Me duele el cuello y sigues siendo una mierda. Largo.',
    varios: '%M, sois casos perdidos, hijos de puta. He intentado veros algo bueno, os lo juro. He bajado el brillo, he entornado los ojos y me he puesto de lado. Nada. Me duele el cuello y seguís siendo una mierda. Largo.',
  },
  {
    uno: '%M, qué puta pesadez eres, cabrón. Insistes, explicas, repites y, cuando ya no contesta nadie, preguntas si te han leído. Te han leído. Por eso no contestan. Yo sí te contesto, una vez y la última: fuera.',
    varios: '%M, qué puta pesadez sois, cabrones. Insistís, explicáis, repetís y, cuando ya no contesta nadie, preguntáis si os han leído. Os han leído. Por eso no contestan. Yo sí os contesto, una vez y la última: fuera.',
  },
  {
    uno: '%M, eres una piltrafa, desgraciado, y la última persona en enterarse. Discutes sin tener razón, pierdes sin darte cuenta y sales de cada conversación con el pecho fuera y la bragueta abierta. Súbetela y sal de esta también.',
    varios: '%M, sois unas piltrafas, desgraciados, y los últimos en enteraros. Discutís sin tener razón, perdéis sin daros cuenta y salís de cada conversación con el pecho fuera y la bragueta abierta. Subíosla y salid de esta también.',
  },
  {
    uno: '%M, eres un fantasma, farsante. Tienes un coche que está en el taller, un negocio que arranca el mes que viene y un polvo cada noche con alguien que no conoce nadie. Pues yo tengo una puerta, y esta existe. Compruébalo.',
    varios: '%M, sois unos fantasmas, farsantes. Tenéis un coche que está en el taller, un negocio que arranca el mes que viene y un polvo cada noche con alguien que no conoce nadie. Pues yo tengo una puerta, y esta existe. Comprobadlo.',
  },
  {
    uno: '%M, siempre vas de víctima, cabrón, y hoy por fin tienes motivo. Enhorabuena: esto te lo he hecho yo, a propósito y disfrutando. Cuéntaselo a quien te quiera escuchar y llora lo que te haga falta, pero lejos.',
    varios: '%M, siempre vais de víctimas, cabrones, y hoy por fin tenéis motivo. Enhorabuena: esto os lo he hecho yo, a propósito y disfrutando. Contádselo a quien os quiera escuchar y llorad lo que os haga falta, pero lejos.',
  },
  {
    uno: '%M, qué jeta tienes, comemierda. Exiges respeto sin tener ninguno, pides explicaciones que luego no entiendes y pones condiciones desde el último sitio de la cola. Te pongo yo una: que la puerta se cierre contigo al otro lado.',
    varios: '%M, qué jeta tenéis, comemierdas. Exigís respeto sin tener ninguno, pedís explicaciones que luego no entendéis y ponéis condiciones desde el último sitio de la cola. Os pongo yo una: que la puerta se cierre con vosotros al otro lado.',
  },
  {
    uno: '%M, te quejas de todo, imbécil. Del calor, del frío, de la comida y seguro que de los polvos, que en tu caso son de agradecer. Toma, una queja con motivo, la primera de tu vida: te he echado. Reclama en la calle.',
    varios: '%M, os quejáis de todo, imbéciles. Del calor, del frío, de la comida y seguro que de los polvos, que en vuestro caso son de agradecer. Tomad, una queja con motivo, la primera de vuestra vida: os he echado. Reclamad en la calle.',
  },
  {
    uno: '%M, hablas antes de pensar, gilipoyas, y luego ya tampoco piensas. Lo que te sale por la boca hace el mismo ruido y huele igual que lo que te sale por detrás. Aprieta los dos agujeros, que te vas a la calle.',
    varios: '%M, habláis antes de pensar, gilipoyas, y luego ya tampoco pensáis. Lo que os sale por la boca hace el mismo ruido y huele igual que lo que os sale por detrás. Apretad los dos agujeros, que os vais a la calle.',
  },
  {
    uno: '%M, tienes la madurez de un crío sin siesta, capullo. Te picas, pataleas, dices que te vas y te quedas esperando a que alguien te lo impida. No te lo impide nadie. Es más, te abro yo.',
    varios: '%M, tenéis la madurez de un crío sin siesta, capullos. Os picáis, pataleáis, decís que os vais y os quedáis esperando a que alguien os lo impida. No os lo impide nadie. Es más, os abro yo.',
  },
  {
    uno: '%M, eres cutre, pedazo de mierda. Cutre de eructar y mirar quién se ríe, de darle la vuelta a la ropa interior para que dure otro día y de tardar más en contar un polvo que en echarlo. Fuera, y date una ducha.',
    varios: '%M, sois cutres, pedazos de mierda. Cutres de eructar y mirar quién se ríe, de darle la vuelta a la ropa interior para que dure otro día y de tardar más en contar un polvo que en echarlo. Fuera, y daos una ducha.',
  },
  {
    uno: '%M, apestas a desesperación, pringado. Contestas antes de que acaben de preguntar, dices que sí antes de saber a qué y encima das las gracias. Pues te echo a la puta calle. De nada.',
    varios: '%M, apestáis a desesperación, pringados. Contestáis antes de que acaben de preguntar, decís que sí antes de saber a qué y encima dais las gracias. Pues os echo a la puta calle. De nada.',
  },
  {
    uno: '%M, mientes más que hablas, hijo de puta, y hablas que da asco. Dices la hora y hay que mirar el reloj. Dices que llueve y nadie coge el paraguas. Ahí te va una verdad, para que sepas cómo suena: estás en la calle.',
    varios: '%M, mentís más que habláis, hijos de puta, y habláis que da asco. Decís la hora y hay que mirar el reloj. Decís que llueve y nadie coge el paraguas. Ahí os va una verdad, para que sepáis cómo suena: estáis en la calle.',
  },
  {
    uno: '%M, si esto se votara, saldrías por unanimidad, gilipoyas, y el voto más claro sería el tuyo, que algo te conoces. Pero aquí no se vota: decido yo. Y llevo un rato largo disfrutando de haberlo decidido.',
    varios: '%M, si esto se votara, saldríais por unanimidad, gilipoyas, y los votos más claros serían los vuestros, que algo os conocéis. Pero aquí no se vota: decido yo. Y llevo un rato largo disfrutando de haberlo decidido.',
  },
];

module.exports = { AVISOS_KICK };
