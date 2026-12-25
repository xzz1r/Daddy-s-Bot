// LA COMPETENCIA: lo que contesta el bot cuando alguien usa en el grupo la
// economía de otro bot (dueño, 9 dic: «haz como hacía Rockstar Games: tirarle
// mierda a otras marcas, en este caso bots… No te contengas»).
//
// Salen debajo de la mención de quien lo escribió, y debajo de la frase el
// bot dice cuál es la economía de aquí (src/utils/rival.js). Sin huecos.
//
// DOS POOLS POR COMANDO, y la diferencia importa:
//   · *_BOT le pega al otro bot y a sus monedas. Le habla a la persona sin
//     insultarla: es lo que le sale al tier dueño cuando lo prueba.
//   · *_TU le pega a quien lo ha escrito. Al resto le sale cualquiera de los
//     dos.
//
// LO QUE NO SE DICE: cómo funciona el banco de ese bot, si cobra o si regala.
// Solo se saben dos nombres de comando (#bal y #d all), y una frase que se
// invente sus reglas puede ser mentira delante de quien lo usa a diario. Se le
// pega a lo que se ve: la almohadilla, la letra suelta, el «all» en inglés y
// que esas monedas aquí no compran nada.

// #bal: mirar el saldo en el otro bot.
const BAL_BOT = [
  'Ese bot de mierda no está en este grupo. Le estás pidiendo el saldo a la pared.',
  'Tus monedas de ese bot aquí valen una mierda. Aquí se juega con aura.',
  'Ese bot es una basura y su dinero, papel del váter. Del malo, del que se rompe y te manchas.',
  'Le hablas a un bot de mierda delante de mí. Qué feo, y qué mal gusto.',
  'Lo que te diga ese trasto me la suda: aquí no vale ni para empezar.',
  'Aquí no hay #bal que valga. Ese bot es basura y lo sabes.',
  'Ni con almohadilla delante se arregla esa porquería de bot. Tu dinero de allí, aquí, es cero.',
  'Tu bot de confianza es una puta mierda. Aquí el aura es lo único que cuenta.',
];

const BAL_TU = [
  'Miras tu saldo en un bot de pena porque en el de verdad no tienes nada.',
  'Pides tu saldo a la competencia y en mi top no existes. Das pena.',
  'Tanto #bal y sigues siendo pobre aquí. Menos almohadilla y más jugar.',
  'Allí tendrás millones de mentira. Aquí no tienes ni para pipas.',
  'Usas #bal en mi grupo. Me estás poniendo los cuernos, y encima con un bot feo.',
  'Presumes de saldo en un bot que no vale nada. A ver a quién te follas con eso.',
  'Cuentas monedas falsas delante de todos. Poca vergüenza tienes.',
  'Tu saldo de allí es una mierda y el de aquí también. Ponte a jugar de una vez.',
];

// #d all: guardarlo todo en el banco del otro bot.
const DEPOSITO_BOT = [
  'Ese bot de mierda no está en este grupo. Estás guardando el dinero en el aire.',
  'Lo metes todo en el banco de un bot basura. Aquí guardar te cuesta, porque vale algo.',
  'Le das tus ahorros a una caja de zapatos con almohadilla. Y los zapatos huelen.',
  'Tus ahorros, en un bot que es pura porquería. Aquí sí te los pueden robar.',
  'Le confías tu dinero a un trasto que no pinta nada. Aquí ese banco no existe.',
  'Escribes «#d all» en mi grupo. Ese bot es basura y su banco, otra.',
  'Tu dinero de allí no lo quiere ni el bote de aquí.',
  'Ese banco no lo atraca nadie. Ni los ladrones quieren nada de ese bot.',
];

const DEPOSITO_TU = [
  'Lo guardas todo en un bot cutre porque aquí no tienes nada que guardar.',
  'Tanto miedo a que te roben y lo que tienes no vale una mierda.',
  'Escondes calderilla en el bot de otro. Aquí no te da ni para entrar en el top.',
  'Te veo meterlo todo en ese bot con prisa. Nadie va a por tu dinero de juguete.',
  'Pones «all» como si tuvieras algo. No tienes nada, ni allí ni aquí.',
  'Una letra para guardarlo todo. Escribir más se te hace cuesta arriba, se nota.',
  'Ahorras en el bot de otro y aquí sigues sin un punto de aura. Das lástima.',
  'Guardas tu dinero falso con miedo de verdad. Lo más triste que he leído hoy.',
];

module.exports = { BAL_BOT, BAL_TU, DEPOSITO_BOT, DEPOSITO_TU };
