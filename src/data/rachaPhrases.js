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
  '*%D días* sin fallar, %N. Ni con resaca, ni con fiebre, ni con alguien encima pidiéndote que sueltes el móvil.',
  '%N, *%D días* seguidos. He visto dictaduras más cortas.',
  '*%D días* seguidos, %N. Hay funcionarios que fichan menos.',
  '%N, *%D días*. Los sábados también, cuando los demás están vomitando en un portal.',
  '*%D días* de racha para %N. Qué puta máquina, pequeña.',
  '%N suma *%D días*. Que suene el himno, y en pie hasta quien esté cagando.',
  '*%D días*, %N. Si un día no apareces, llamo a los hospitales.',
  '%N lleva *%D días* sin faltar. Fantasmas del grupo, coged apuntes, cabrones.',
  '%N, *%D días* de racha. Has escrito más que todos los mirones de este grupo juntos.',
  '*%D días*, %N. Hay matrimonios que no llegan.',
  '%N, *%D días* seguidos. Este grupo lo llevas a cuestas, y pesa, que aquí hay mucho vago.',
  '*%D días* de %N. A estas alturas ya te debemos una paga extra.',
  '%N cumple *%D días*. Aquí no hay conversación buena sin tu nombre, y se agradece de cojones.',
  '%N llega a *%D días* en un grupo donde hay gente que no escribe ni el día de su cumpleaños.',
  '*%D días*, %N. El resto del grupo, a tu lado, está de visita.',
  '*%D días* de racha. %N escribe más días de los que folla, y eso que folla.',
  '%N lleva *%D días* apareciendo cada puto día. Otros entran a un grupo y se mueren.',
  '*%D días* seguidos para %N. Quien se ría, que me enseñe la suya, que seguro que es una mierda pinchada en un palo.',
  '%N, *%D días*. Con tres como tú, aquí no habría silencio ni para dormir.',
  '*%D días* sin fallar, %N. Como la rompas ahora, te denuncio.',
  '%N suma *%D días*. A quien me diga que no tiene tiempo para escribir, le enseño tu racha y le escupo.',
  '*%D días* de racha, %N. Se dice pronto. Medio grupo no llega ni a decirlo.',
  '%N llega a *%D días*. ¿Alguien quiere quitarle el sitio? Eso pensaba.',
  '*%D días* seguidos, %N. Hay gente aquí que no se ducha con esa frecuencia.',
  '%N, *%D días*. Ni tu tía mandando los buenos días tiene tanta constancia.',
  '*%D días* para %N. Como sigas así, te tengo que dar llaves.',
  '%N, *%D días* seguidos. Llegas tú y esto se mueve. El resto esperaba a que hablara alguien.',
  '*%D días*, %N. Te van a poner una placa en el váter, que es donde se ha escrito casi todo.',
  '%N, *%D días* sin soltar esto. Con ese agarre, alguien va a tener mucha suerte.',
];

// ─── Volver después de romper una racha larga ────────────────────────────────
const ROTA = [
  '%N y sus *%P días* de racha, a tomar por culo por uno. Así de puta es la cuenta.',
  '*%P días* seguidos y uno libre, %N. Te lo has ganado. No me jodas y no te acostumbres.',
  'Se cortó la racha de %N a los *%P días*. La has parado tú, que no había otra forma.',
  '%N, *%P días* y se cortó. Ni una lágrima, que medio grupo no ha llegado a la mitad.',
  'Ha vuelto %N. *%P días* de racha al cajón, y ya está haciendo otra.',
  '*%P días* de racha y faltas uno, %N. Casi mando a alguien a tu casa.',
  '%N rompe una racha de *%P días*. Se te perdona. Una vez.',
  '*%P días* sin fallar y uno en blanco, %N. Espero que por lo menos follaras.',
  'La racha de %N se quedó en *%P días*. Que no se diga que te ganó nadie: te ganó un despiste.',
  '%N, se acabó la racha de *%P días*. Vuelves silbando, como si nada. Se te ha visto.',
  'Se acabó la racha de %N a los *%P días*. Se te corta el grifo del aura. Vuelve a abrirlo, que sabes dónde está.',
  '*%P días* de %N y uno de descanso. Hasta Dios libró uno, y tú escribes mejor.',
  '%N corta la racha en *%P días*. Yo no he dicho nada, pero he hecho captura.',
  'Racha cerrada a los *%P días*, %N. Hay quien no pasa de tres seguidos en su puta vida.',
  '%N vuelve sin racha y con *%P días* a la espalda. Un día sin ti y esto parecía un tanatorio.',
  '*%P días* rotos por un solo día, %N. Jode como un polvo que se corta al final.',
  'Se ha roto la racha de %N, *%P días*. Un minuto de silencio. Ya está, a escribir.',
  '%N, *%P días* seguidos y te saltas uno. Lo apunto en rojo y no vuelvo a sacar el tema.',
  'La racha de %N se queda en *%P días*. Quien quiera superarla ya tiene faena.',
  '*%P días*, %N. A mí no me ha aguantado nadie tanto tiempo. Vuelve a empezar, anda.',
  '%N vuelve tras cortar *%P días* de racha. Que venga el notario, que se empieza a contar otra vez.',
  'Racha rota: *%P días*. A %N le ha salido algo mejor que nosotros. Que lo traiga y lo miramos.',
  '%N, *%P días* seguidos y un hueco. Ese día no mandaste ni un «jaja». Explícate.',
  'Adiós a la racha de *%P días* de %N. Era bonita, joder. Hazme otra.',
  '*%P días* de racha cortados, %N. Un día libre te ha salido caro de cojones.',
  '%N ha perdido una racha de *%P días*. La siguiente empieza hoy, y como la pierdas te ato a la silla.',
  'La racha de %N se quedó en *%P días*. A ver qué excusa traes. Da igual, te la compro.',
  '%N, se te ha ido una racha de *%P días* por un puto día. Venga la siguiente.',
  '*%P días*, %N. Van a la vitrina, y a quien los toque le corto la mano.',
  'Se cortó la racha de %N en *%P días*. Te libras de la bronca porque vienes con buen historial.',
];

module.exports = { HITO, ROTA };
