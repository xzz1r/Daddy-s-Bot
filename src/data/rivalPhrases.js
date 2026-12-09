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
  'Le preguntas el saldo a la competencia en mi propio grupo. Esas monedas aquí no te compran ni un segundo de respeto.',
  'Ese número que te va a soltar no lo puede robar nadie, ni apostar, ni envidiar. Aquí el aura tiene enemigos, y por eso vale.',
  'Miras tu cartera con una almohadilla delante, como si tu dinero fuera tendencia en 2012.',
  'Puedes tener millones en ese bot. En el top de aquí no sales ni de relleno.',
  'Tu fortuna de allí, aquí dentro, pesa exactamente lo que vale: nada. No te llega ni para la comisión de un banco de verdad.',
  'Le pides las cuentas a un bot que no te ha robado nunca. Claro que te parece un buen banco.',
  'Tu saldo de allí no sale en ninguna lista de buscados, en ningún bote ni en ningún atraco. Dinero que no persigue nadie no es dinero.',
  'Escribes #bal como quien abre la app de un banco de juguete. Aquí lo que tienes se juega, se roba y se pierde de verdad.',
];

const BAL_TU = [
  'Miras ese saldo con la ilusión de quien rasca un cupón, y te toca lo de siempre: una cifra que fuera de ese chat no vale una mierda.',
  'Revisas tu dinero de mentira cada dos por tres y en el ranking de verdad no existes. Prioridades de muerto de hambre.',
  'Tanto #bal para ver la misma mierda de ayer. Tu riqueza no sale de ese bot ni aunque la empujes.',
  'Te pasas el día contando monedas que no existen. Al menos aquí, cuando eres pobre, te lo digo a la cara.',
  'Cuentas tu dinero de juguete delante de todos. Rico en un bot que no es el mío: lo más triste que voy a leer hoy.',
  '¿Cuánto tienes? Da igual la cifra. Con la mano que tienes para el dinero, aquí ya lo habrías perdido en la primera apuesta.',
  'Miras el saldo de otro bot delante de mí, sin vergüenza ninguna. Para no tener dinero, de cara vas sobrado.',
  'Te sabes de memoria cuánto tienes en ese bot y no sabes ni cómo se tira el aura. Así te luce el pelo.',
];

// #d all: guardarlo todo en el banco del otro bot.
const DEPOSITO_BOT = [
  'Lo metes todo con una letra y un «all» en inglés. Aquí guardar te cuesta, porque lo que se guarda vale algo.',
  'Te llevas hasta la última moneda al banco de la competencia, y en mi grupo. Eso son cuernos con extracto bancario.',
  'Escondes tu fortuna donde no la quiere robar nadie. Muy seguro todo, sobre todo porque no le interesa a nadie.',
  'Proteges tus monedas de un atraco que no va a llegar nunca. Para robarte ahí, alguien tendría que querer lo que tienes.',
  'Tu banco de allí no sale en ningún ranking de aquí. Lo que guardas ahí no lo ve ni quien te lo guarda.',
  'Le confías todo a un bot que se maneja con almohadillas. Tus ahorros, metidos en un hashtag.',
  'Guardas con un «#d all» lo que aquí no te daría ni para entrar en el top. Muy bien protegida tu miseria.',
  'Te fías de un banco al que se le habla con una letra. Aquí la caja tiene comisión, fondo y espera, y por eso alguien quiere robarla.',
];

const DEPOSITO_TU = [
  'Lo guardas todo de golpe por si alguien te lo quita. Tranquilidad: con lo que tienes, no merece la pena ni atracarte.',
  'Dices «all» con la cara de quien ingresa la nómina. Tu nómina es una cifra inventada y la guardas con miedo de verdad.',
  'Tienes las prioridades donde tienes el dinero: en un bot que no es este, y en el aura de aquí sin un mísero punto.',
  'Te veo meterlo todo en ese banco con una prisa que da pena. Nadie viene a por tu dinero de juguete.',
  'Ahorras en un bot ajeno como si fueras a jubilarte con eso. Con tu cabeza, aquí durarías dos apuestas.',
  'Lo mandas todo al banco con una sola letra porque escribir más te agota. Así te va con el dinero y con todo lo demás.',
  'Lo metes todo a la primera porque sabes que lo perderías en cuanto te descuides. Conocerte tanto debe de doler.',
  'Has escrito «all» con una seguridad que no has puesto en nada en tu vida. Lástima que fuera para esconder calderilla.',
];

module.exports = { BAL_BOT, BAL_TU, DEPOSITO_BOT, DEPOSITO_TU };
