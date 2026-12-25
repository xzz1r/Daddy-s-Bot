'use strict';

// EL AVISO DE LO QUE ES ESTE GRUPO. Sale con *!r*, en el MISMO mensaje que la
// presentacion pero en su propio parrafo, justo debajo del titulo: es lo
// primero que lee el que acaba de entrar. El parrafo arranca con «Esto es
// humor negro.», asi que las frases no lo repiten.
//
// Lo pidio el dueño con cuatro temas: humor negro, nada de gente de cristal,
// buen humor si, ni peña fea ni IQ bajo. Unas frases los meten todos de golpe
// y otras atacan uno solo; entre las quince salen todos muchas veces.
//
// Salen en baraja (pickBaraja): las quince antes de repetir ninguna. Ninguna
// viene con genero (lo lee el grupo entero) ni amenaza con echar a nadie: el
// bot no lo hace. Lo vigila la capa 25 de check.js.
//
// Ninguna comunidad, credo ni fandom se salva del chiste. La crueldad va a la
// pose y a la conducta, no a donde se nacio: un insulto de nacimiento le vale
// a cualquiera y por eso no duele.

const HUMOR_NEGRO = [
  // SON AVISOS, NO INSULTOS SUELTOS. Cada frase dice a la vez QUE GENTE ENTRA
  // (humor negro, cerebro, cara que no de asco, aguante) y QUIEN SOBRA (piel
  // de cristal, cabeza corta, cara que da vergüenza, quien pida que se borre
  // un chiste). Filo dentro de la frase, no pegado al final.
  'Se entra con estómago, con cerebro y con una cara que se pueda mirar. Con dos de las tres, ya veremos.',
  'Si el chiste te parece fuerte, cuenta uno peor. Si te parece ofensivo, llora bajito.',
  'Aquí el chiste de cáncer se contesta con otro peor. Quien da el pésame no ha entendido nada.',
  'Si un chiste sobre tu abuela en el ataúd te jode la tarde, vete preparando para las demás tardes.',
  'Aquí nadie pide perdón por un chiste. El psicólogo te lo pagas tú.',
  'Me voy a reír de ti antes de saber cómo te llamas. Luego también, pero con tu nombre.',
  'La mitad de los chistes necesita cerebro. Si no llegas, ríete cuando se rían los demás y no digas nada.',
  'Con mala cara se entra si hay gracia. Con buena cara y sin gracia, ni con enchufe.',
  'Al primer «eso no tiene gracia» ya sabemos de quién nos vamos a reír el resto de la semana.',
  'Si hay que explicarte la ironía, te la explicamos. Con tu foto.',
  'Nos reímos de tu dios, de tu país, de tu equipo y de tu ex. De tu ex, con motivo.',
  'La gente seria, a LinkedIn. Aquí se viene a decir barbaridades y a contestarlas con otra peor.',
  'Si hacen un chiste con tu madre en la UCI, pregunta si queda cama para la suya.',
  'Quien se ofenda, que lo diga alto, que así nos reímos dos veces.',
  'Aquí no se avisa de que un chiste es un chiste. Si dudas, lo era. Si lloras, era bueno.',
];

module.exports = { HUMOR_NEGRO };
