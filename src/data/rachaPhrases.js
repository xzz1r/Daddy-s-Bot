// Frases de la racha de días seguidos.
//
// Solo se usan en dos momentos, y los dos son públicos: cuando alguien llega a
// un hito y cuando vuelve después de romper una racha larga. El resto de días
// la racha paga en silencio, porque un aviso diario por persona sería el mismo
// error que el sueldo.
//
// Marcadores: %N nombre · %D días de racha · %P días perdidos
//
// LAS DOS HALAGAN (lo pidió el dueño el 18 oct). Quien tiene racha es de lo más
// activo del grupo, y antes se le daba con una mano y se le quitaba con la otra:
// «sostienes el grupo… y tus ojeras», «se hace sin vida social». Ahora el HITO
// proclama sin veneno detrás, y la racha ROTA no remata: reconoce lo que
// aguantó y le pide la siguiente. Con carisma, no de rodillas. La capa 126
// vigila que no vuelva el veneno.

// ─── Hitos: llegar a 7, 15, 30, 50, 100, 200 o 365 días ──────────────────────
const HITO = [
  '%N lleva *%D días* seguidos. El día que falte, cerramos.',
  '*%D días* sin fallar, %N. Ni lloviendo, ni con resaca, ni con gripe.',
  '%N encadena *%D días*. Hay quien no aguanta una semana en nada, y tú llevas esto como si fuera fácil.',
  '*%D días* seguidos, %N. Hay funcionarios que fichan menos.',
  '%N, *%D días*. Mientras otros desaparecen el fin de semana, tú sigues aquí escribiendo. Así se lleva un grupo.',
  '*%D días* de racha para %N. Qué puta máquina, pequeña.',
  '%N suma *%D días*. Quien quiera saber cómo se mantiene vivo un grupo, que te mire a ti.',
  '*%D días*, %N. Si un día no apareces, llamo a los hospitales.',
  '%N lleva *%D días* sin faltar. Fantasmas del grupo, coged apuntes, cabrones.',
  '%N, *%D días* de racha. Has escrito más que todos los mirones de este grupo juntos.',
  '*%D días*, %N. Hay matrimonios que no llegan.',
  '%N, *%D días* seguidos. Este grupo lo llevas a cuestas, y pesa, que aquí hay mucho vago.',
  '*%D días* de %N. A estas alturas ya te debemos una paga extra.',
  '%N cumple *%D días*. Aquí no hay conversación buena sin tu nombre, y se agradece de cojones.',
  '%N llega a *%D días* en un grupo donde hay gente que no escribe ni el día de su cumpleaños.',
  '*%D días*, %N. El resto del grupo, a tu lado, está de visita.',
  '*%D días* de racha. A %N no le para ni un festivo.',
  '%N lleva *%D días* apareciendo cada puto día. Otros entran a un grupo y se mueren.',
  '*%D días* seguidos para %N. Quien se ríe de la racha no ha pasado de la primera semana, y tú vas muy por delante.',
  '%N, *%D días*. Con tres como tú, aquí no habría silencio ni para dormir.',
  '*%D días* sin fallar, %N. Como la rompas ahora, te denuncio.',
  '%N suma *%D días*. Dan ganas de ponerte una placa en la puerta.',
  '*%D días* de racha, %N. Se dice pronto. Medio grupo no llega ni a decirlo.',
  '%N llega a *%D días*. Quien quiera quitarte el sitio, que empiece mañana y que se prepare.',
  '*%D días* seguidos, %N. Aquí hay quien cambia de idea cada semana, y tú no has fallado ni un día.',
  '%N, *%D días*. Ni tu tía mandando los buenos días tiene tanta constancia.',
  '*%D días* para %N. Mientras otros hablan de volver, tú no te has ido nunca.',
  '%N, *%D días* seguidos. Llegas tú y esto se mueve. El resto esperaba a que hablara alguien.',
  '*%D días*, %N. Mientras sigas así, este grupo no se muere ni queriendo.',
  '%N lleva *%D días* dando señales de vida. En un chat como este, eso es mandar.',
];

// ─── Volver después de romper una racha larga ────────────────────────────────
const ROTA = [
  '%N vuelve después de *%P días* de racha. El contador empieza de cero, y esos días no te los quita nadie.',
  '*%P días* seguidos y uno libre, %N. Te lo has ganado. No me jodas y no te acostumbres.',
  'Se cortó la racha de %N a los *%P días*. La has parado tú, que no había otra forma.',
  '%N, *%P días* y se cortó. Ni una lágrima, que medio grupo no ha llegado a la mitad.',
  'Ha vuelto %N. *%P días* de racha al cajón, y ya está haciendo otra.',
  '*%P días* de racha y faltas uno, %N. Casi mando a alguien a tu casa.',
  '%N rompe una racha de *%P días*. Se te perdona. Una vez.',
  '*%P días* sin fallar y uno en blanco, %N. Espero que por lo menos follaras.',
  'La racha de %N se quedó en *%P días*. El listón lo has puesto tú, y ahora te toca saltarlo.',
  '%N, se acabó la racha de *%P días*. Has tardado nada en volver, y eso me gusta de ti.',
  'Se acabó la racha de %N a los *%P días*. El goteo de aura se para, y tú tienes cuerda de sobra para volver a arrancarlo.',
  '*%P días* de %N y un día libre. Hasta el motor de un grupo tiene derecho a parar, y tú ya estás de vuelta.',
  '%N corta la racha en *%P días*. Te guardo el sitio, pero solo a ti.',
  'Racha cerrada a los *%P días*, %N. Hay quien no pasa de tres seguidos en su puta vida.',
  '%N vuelve sin racha y con *%P días* de currículum. Un día fuera no tapa todo lo que has escrito.',
  '*%P días* rotos por un solo día, %N. Jode, y vuelves al chat como si nada.',
  'Se ha roto la racha de %N, *%P días*. Un minuto de silencio. Ya está, a escribir.',
  '%N, *%P días* seguidos y te saltas uno. Lo apunto en rojo y no vuelvo a sacar el tema.',
  'La racha de %N se queda en *%P días*. Quien quiera superarla ya tiene faena.',
  '*%P días*, %N. Se cortó, y aun así medio grupo firmaría por una racha así.',
  '%N vuelve tras cortar *%P días* de racha. Sin ti esto era un ascensor con vecinos.',
  'Racha rota: *%P días*. %N se ha tomado un día, y ahora le toca volver a tirar del grupo.',
  '%N, *%P días* seguidos y un hueco. Ese día no mandaste ni un «jaja». Explícate.',
  'Adiós a la racha de *%P días* de %N. Era bonita, joder. Hazme otra.',
  '*%P días* de racha cortados, %N. Un día libre te ha salido caro de cojones.',
  '%N ha perdido una racha de *%P días*. La siguiente empieza hoy, y tiene pinta de ser larga.',
  'La racha de %N se quedó en *%P días*. A ver qué excusa traes. Da igual, te la compro.',
  '%N, se te ha ido una racha de *%P días* por un puto día. Venga la siguiente.',
  '*%P días* se han quedado atrás, %N. A esa altura llega muy poca gente, y tú ya has estado.',
  'Se cortó la racha de %N en *%P días*. Te he echado de menos, y a mí eso no me pasa.',
];

module.exports = { HITO, ROTA };
