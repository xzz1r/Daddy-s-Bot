# Daddy's Bot — instrucciones para Grok (terminal)

Bot de WhatsApp. El contenido vive en `src/data/`, más los pools que aún
guardan dentro algunos comandos (la lista está en `GUIA.md`, sección 2). El
motor en `src/commands/` y `src/utils/`. Cómo se escribe una frase: `GUIA.md`.
Cómo se valida: `npm run check`. Lo del motor que no cambia cómo se escribe
(despliegue, guardián, redes): `MOTOR.md`.

## La puerta también corre en GitHub

`.github/workflows/check.yml` corre `npm run check` en cada push a `main`, en
un clon limpio: sin `data/`, sin `.env`, sin la despensa. Si una capa solo pasa
con el estado de la VPS, ahí sale en rojo, y eso es un fallo de la capa.

**Antes de cada push: `npm run ci`.** Prueba lo commiteado en un clon limpio,
igual que GitHub. `npm run check` en tu copia no basta: tiene `data/` y
herramientas que GitHub no tiene. Con el bot encendido, `npm run check` se pasa
solo en una copia y no toca `data/` (24 dic, capa 193). Cada run rojo es un correo al dueño; si
`npm run ci` no sale verde, no se empuja.

Verde es haber llegado al final (24 dic). Una capa que espera algo que no llega
nunca no da error: Node se acababa solo con un 0 y las de detrás no corrían.
Ahora sale en rojo y dice en cuál se paró. Capa 90.

En GitHub no hay ffmpeg ni ffprobe del sistema, y `npm run ci` los esconde
para probar lo mismo (25 nov: una capa que llamaba a `ffmpeg` a secas salió
tres veces en rojo allí con todo en verde aquí). El bot y las capas usan
siempre el que elige `src/utils/ffmpeg.js`; capas 107 y 187.

## Conectado y sordo: lo que llega se confirma

El dueño (28 dic), con el bot en línea y sin contestar a nada: «Que pasa?».
WhatsApp manda los estados en un nodo `<status>` que Baileys rc14 no confirma, y
mientras quede uno sin confirmar no entrega lo que va detrás; además, rc14 pide
solo los primeros cien de lo que quedó en cola. Lo arregla `src/utils/recepcionWA.js`,
enganchado al socket del bot y del guardián nada más crearlo: **no se quita ni se
pone detrás de un `await`**. Si se sube Baileys (desde la 7.0.1 lo primero viene
hecho), la capa 199 dice si ya sobra. `npm run estado` enseña el último mensaje
contado y si WhatsApp cortó por algo sin confirmar. Ver `MOTOR.md`.

## Añadir un comando o un alias

Un sitio: su fila en `src/handlers/comandos.js`. Lleva todos sus alias, sus
propiedades (metadata, «escribiendo…», precio, cobra dentro, economía) y
`hace`, lo que ejecuta: `(c) => c.de('modulo').cmdX(c.sock, c.msg, c.args, c.meta)`.
Ya no hay `switch`.

Un alias nuevo es un nombre más en la fila de su comando y hereda todo. Si una
fila no tiene `hace` o un nombre está en dos filas, el bot no arranca. La capa
4b ejecuta cada fila y falla si llega a una función que no existe o si no
devuelve lo que devuelve el comando (el reembolso depende de eso). Las acciones
no van aquí: se añaden en `src/commands/acciones.js` y entran solas.

## Una persona, una historia

La misma persona llega unas veces con su @lid y otras con su teléfono, y el
bot aprende que son la misma cuando WhatsApp manda el par. Todo lo que se
guarde por persona se junta con `src/utils/persona.js`: `juntarPersona` para
los almacenes en disco, `juntarEnMapa` para los Map en memoria. Cada almacén
solo dice cómo se juntan SUS valores (el saldo resta el arranque, la caja
suma, una caducidad se queda con la más lejana). La capa 111 pasa cada almacén
por «apunta con el @lid, aprende el teléfono, lee» y falla si alguien se hace
su propia copia.

## Al dueño no se le nota, y un oculto no existe

Lo pidió el dueño (27 dic): «Verifica a fondo que todo mi anónimato, rangos y
comandos ocultos funcionen como deben. No dejes huecos si los hay». Nada de lo
que haga el bot sirve para averiguar quién manda en él. **Callar también
señala**: si contesta con todos menos con uno, ese uno es.

- **Un comando oculto lleva `oculto` en su fila** de `comandos.js`: `'dueño'`
  (él, con cualquiera de sus líneas), `'tier'` (también los co-dueños) o `'bot'`.
  Para quien no puede usarlo es una palabra inventada: ni «escribiendo…», ni un
  error, ni el corrector lo nombra. Es una sola puerta, en `messageHandler.js`.
- **Usado en un grupo, no se ve.** La orden se borra y lo que se conteste va al
  privado de quien la escribió, con el nombre del grupo (`respuestaOculta`, en
  `src/utils/oculto.js`). También si falla, con el bot apagado, con el aura en
  pausa o si el mensaje llegó tarde: no se hace, se quita y se le dice. En el
  grupo solo sale lo que es para el grupo: el aviso de `!p` y los anuncios de
  `!adm` y `!reborn`, sueltos y sin citar. Mal escrito (*!vist*, *!k.*), pegado en
  negrita (`*!visto*`) o puesto al editar otro mensaje, tampoco se queda: se quita
  y se le dice cuál era. Lo que no lleva `!` ni `/` no es una orden, y ahí se queda.
- **Desde el número del bot, en el chat de otra persona, tampoco.** Lo lee ella: la
  orden se borra y todo va al chat del bot consigo mismo (`loLeeOtro`, en
  `src/utils/oculto.js`), también las fotos de `!k <número>` y lo suyo del menú. Ahí
  el aura no se juega ni se mueve (`enGrupoOSuyo`): para el bot, en un privado escribe
  siempre la persona del chat, y `!despremiar todo` le quemaba la suya. Tampoco se dice
  el rango de nadie ni en qué grupos está. En un chat del dueño contesta ahí.
- **A quien no se toca** (el tier dueño y el guardián), el bot contesta con un
  fallo que le sale a cualquiera («No pude expulsar. Inténtalo de nuevo.»), ni
  callado ni con un «a ese no» (`src/utils/intocable.js`). Si es admin y lo pide
  un admin, lo mismo que con cualquier admin. Al dueño principal, además, se le
  dice la verdad en su privado.
- **Un co-dueño tampoco saca qué números son del dueño.** Una línea suya puede
  ser en un grupo un miembro más. `!purge` y `!listanegra` le contestan con un
  fallo cualquiera, y `!diag` solo le dice que le reconoce: la lista de líneas la
  ve el dueño principal y nadie más. `!whoami`, por privado, solo le dice su propio
  rango. Y con `!k`, `!z`, `!purge` y `!listanegra` le
  sale, con cualquiera, lo que él ha mencionado o escrito: el teléfono que el bot
  le sepa a alguien es solo para el dueño (`cuentaQueLee`, en `utils/oculto.js`).
- **A cada uno se le nombra como va en su grupo.** Donde WhatsApp esconde los
  teléfonos, ningún mensaje del bot los enseña. Los almacenes van por teléfono, y
  `!count`, `!ranking`, el objetivo del día o el pie de un vídeo lo escribían. Se
  cambia al salir, en el socket (`src/utils/mencionDelGrupo.js`), y no comando a
  comando. Quien escriba «+número» usa `comoVaAhi`.
- **De quién es un número no lo dice el bot.** Con un número escrito, `!whoami`,
  `!pfp`, `!fk`, `!fkban` y `!fkunban` lo repiten y no mencionan a nadie: en esos
  grupos sería decir qué miembro lo tiene.
- **La foto del tier y del guardián ni se guarda ni se compara**: ni huella, ni
  copia, ni consulta por su cuenta (`esDeCasa`, en `src/utils/wa.js`). El aviso
  anti-fake daba sus números, y `!pfp` enseñaba la última aunque la hubiera
  quitado. A cambio, si alguien entra con su foto el bot no avisa. Y `!fk` de uno
  del tier es el de cualquiera, por el mismo camino, sin mandar su foto a ningún
  buscador: los enlaces salen igual y no la abren (`sinFoto`).
- **El contacto del menú y de `!adm`** (`CONTACTO`) no sale si es uno de casa
  (`contactoPublico`), y `npm run estado` lo dice.
- **`!fklist` no nombra lo que no se puede escribir**: del veto de un comando
  oculto dice «sin motivo», y los números de casa no salen, tampoco el del
  privado desde el que se vetó.
- **El guardián es de casa** (`esGuardian`, en `src/utils/wa.js`): ninguna guarda
  ni ningún comando lo echa, lo veta o lo silencia, sea admin o no.
- **Primero se mira quién es.** Quien llega solo con su @lid se busca en la
  sesión, en local y nunca en WhatsApp (`conocerLid`), antes de la primera
  guarda; y también a quien se menciona y a los del evento del grupo. Un número
  que se quita del `.env` deja de mandar, también para el guardián.
- **Las diferencias que decide él** van apuntadas en la capa 198 (`SUYO` y
  `AL_ESCRIBIR`): ninguna se cambia sin preguntarle, y una nueva no se añade ahí
  para que la capa calle.
- **Aquí no se escribe nada suyo**: ni cuentas, ni de qué país son sus números, ni
  cómo llama a cada uno. Tampoco en un comentario, al citarle ni en el mensaje de
  un commit, que se leen igual que el código.

La capa 198 escribe cada comando como miembro, admin, co-dueño y dueño, y contra
cada uno, en las tres formas en que llega un número, y lo compara con lo que sale
con un admin o un miembro cualquiera. Un comando nuevo entra solo en la prueba.
Ver `MOTOR.md`.

## El aura es una sola, en todos los grupos

Lo pidió el dueño (11 oct). El saldo y la caja de cada persona son los mismos
en cualquier grupo: viven en la bolsa `__todos` de `src/utils/auraStore.js`, y
las funciones reciben el grupo pero no lo usan para elegir monedero. Las
esperas que frenan el monedero (tirada, apuesta, robo, escudo, butrón) van con
la llave `BOLSA`, no con la del grupo. El `!top` de un grupo es la bolsa
filtrada por sus miembros (`soloMiembros(…, true)`). La capa 12g lo vigila.

`!resetaura` es de todos los grupos y se lleva **toda la economía**, no solo
los saldos: banco, tienda (objetos, caja, vetos), bote, buscados y sus
recompensas, tiradas del día, diana, esperas y duelos pendientes. La lista
entera vive en `src/utils/reinicioEconomia.js`: un almacén o un reloj nuevo
del aura se apunta ahí, o el reset lo deja vivo. La capa 12i lo comprueba.

## La pausa del aura: una semana, y vuelve todo

Lo pidió el dueño (22 dic), después de pensar en quitarla entera porque «hace
que se vea exponencialmente la automatización»: «No borres nada del aura: es
una pausa de una semana y tiene que poder deshacerse sin pérdidas».
`!pausaaura on`, `!pausaaura off` y a secas (cómo va) son del dueño principal y
de nadie más, ocultos como `!visto`: en un grupo la orden se borra y la
respuesta le llega al privado, y al grupo no se le dice nada. **Quitarla o
borrar el aura lo decide él**: a los siete días no pasa nada solo; `npm run
estado` avisa y enseña los números.

- **Callada del todo en los grupos** (dueño, 23 dic, con el aviso de «está en
  pausa» que salía cada cinco minutos: «el aura debería estar callada por
  completo, no enviar un aviso, se supone que no debe hacer más spam ni parecer
  automatización»). Ningún comando de aura contesta en un grupo, ni los de
  mirar (`!saldo`, `!ranking`, `!hoy`, `!banco`, `!tienda`), ni al dueño: ni
  aviso ni «escribiendo…». La orden de los ocultos (`!premiaryo`, `!despremiar`)
  se borra y se contesta al privado (27 dic). Es una sola puerta en `messageHandler.js`, por el
  `deAura` de la fila; `!pausaaura` no lo lleva porque es la que la quita. El
  menú, `!help todo`, el corrector, `!caso` y el «No te he cobrado» de los
  fallos tampoco la nombran. Las frases que la nombran se apartan solas
  (`_decibles` en `src/utils/helpers.js`) y vuelven al quitar la pausa: una frase
  nueva puede nombrarla sin hacer nada más. Por privado al dueño se le sigue contestando. No
  se vuelve a poner un aviso.
- **Un interruptor para todos los grupos**, también los nuevos (`auraPausa` en
  `state.json`). El on/off de cada grupo no se toca, y mientras dura, `!aura
  on/off` y `!resetaura` no hacen nada. Escribir paga como siempre, sin avisos,
  y el cartel del día no sale ni gasta su franja.
- **Los comandos no tienen precio** (dueño: «mientras esté la pausa los
  comandos no tienen precio»), tampoco en un grupo con el aura apagada. Con
  `!aura off` y sin la pausa se sigue cobrando como siempre.
- **Se para el reloj de lo que no se puede usar**: golpes de la semana,
  buscados y recompensas, escudo, cebo y socio (solo es un descuento en los
  comandos, y ahora son gratis). Al volver, a cada uno le queda lo que le
  quedaba. El pase, el indulto y el veto de la tienda siguen corriendo: los
  comprados valen hasta que se acaben, y en la pausa no se vende nada.
- `roboStore.js` mira la hora con `ahoraJuego()`, no con `Date.now()`: una
  caducidad nueva en `robo.json` se apunta en `ahoraDe` y en `moverFechas`, o
  la pausa se la come. Son dos marcas en dos ficheros y **el orden de las
  escrituras importa** (`src/utils/pausaAura.js`): un corte a medias se cuadra
  al arrancar.

**La medida** (`src/utils/consumo.js`, `data/consumo.json`): cada día, cuánto
manda el bot, qué fotos y perfiles mira solo y cuáles porque alguien los pide,
y cuántas veces se piden comandos de aura. Solo recuentos, sin nombres, números
ni grupos, y el tier dueño no cuenta. `npm run estado` compara antes, durante y
después; con `-- -v`, día a día. Solo la escribe el bot en marcha. Un comando de
aura nuevo lleva `deAura` en su fila de `comandos.js` (`'orden'` si es del
dueño: no se cuenta): sin eso, ni se cuenta ni se calla en la pausa. Capa 192.

## El banco cobra al meter y al sacar

Lo pidió el dueño (21 oct): «la peña sigue abusando». Guardar cuesta un 10 %,
sacar un 30 % y pagar con lo guardado lo mismo que sacar, y todo va al bote.
Las cifras viven en `CAJA` (`src/utils/economia.js`); `impuestoPago` sale de
`comision` para que pagar desde el banco no sea la salida barata. `!saldo`,
`!aura @alguien` y `!caso` enseñan lo que hay en el banco, `!caso` en su línea
aunque esté a cero. La capa 134 no deja bajar las comisiones.

## Al dueño no se le da aura

Lo pidió el dueño (23 oct): él da aura a quien quiera, pero nadie se la da a
él. `!dar` (y sus alias) y `!premiar` de un co-dueño contestan «A este usuario
no se le puede dar aura.», también si lo mencionan por su @lid. Solo el dueño
(`isMainOwner`): a los co-dueños se les sigue pudiendo dar. Vive en
`src/commands/dar.js`; la capa 138 lo vigila.

## Frases de porcentaje y de !rizz: 25 · 10 · 10

Lo fijó el dueño: 25 frases en el tramo de la paliza y 10 en cada uno de los
otros dos, quedándose con las mejores. Los tramos: low hasta 30, mid de 31 a
64 y high desde 65 (lo bajó de 70 el 18 oct); viven en `TRAMO_ALTO` y
`TRAMO_BAJO`, y `!rizz` usa los mismos (`tramoDe`). No se añaden frases: una nueva entra
sacando otra. La regla vive en `src/commands/percent.js` (`TAMANO_TRAMO`,
`tramoPrincipal`) y la capa 120 no deja pasar otro tamaño. Salen en baraja.

**Largas: 25 palabras de media como mínimo, en cada tramo** (dueño, 26 dic: «los
has acortado demasiado y ahora las frases no tienen ni puta gracia»). Un repaso
las había dejado en 15. Cada una es una escena de humor negro: lo que hace la
persona, un detalle concreto y el golpe al final, vulgar y sin piedad, más
bestia cuanto peor es el %. El halago también es guarro, pero no insulta a quien
lo recibe. **No se vuelven a acortar**: la capa 120 mide la media. Y con carisma (dueño, 26 dic: «le falta carisma al bot, decir eh cabrón,
el cabrón de, mi colega, mi pequeño»): una de cada tres le habla a la persona
antes del golpe («Eh, cabrón», «Mira, colega», «Ay, mi pequeño», «El cabrón de
@…»), variado y sin repetir el mismo más de tres veces por tramo. Solo en las
dinámicas de %. En las que valen para cualquiera, los neutros (figura, fiera,
criatura, máquina, bicho). «Mi pequeño» y compañía no le llegan al tier dueño
(`src/utils/vocativo.js`). `!rizz`
también va largo: son sus frases de antes, alargadas. `!piropo` y `!wingman` no se
tocan («no toques ni piropo ni wingman, solo Rizz»).

## Vídeos de redes: tal cual

Lo pidió el dueño (12 oct): lo menos comprimidos y lo menos pesados posible, y
que un `!tt` largo no tarde minutos. Lo que cabe en 16 MB va **sin
recodificar**, también el HEVC (solo se le cambia la caja a `hvc1`); con
`REDES_HEVC=0` se vuelve a convertir. Lo que no cabe se ajusta y nunca se
cambia por una copia peor (capa 84). Las herramientas lentas avisan con
`espera` en su fila (`utils/progreso.js`). Capas 96 y 124.

**Sin cita al enlace borrado** (dueño, 20 nov: «¿qué sentido tiene eliminar el
mensaje si sigue ahí?»). El bot borra el `!tt`, `!ig`, `!x` o `!pin` que lleva
enlace, y lo que manda después no lo cita: el recuadro de la cita enseñaba el
enlace. El @ de quien lo pidió va en el pie del vídeo o de la foto, y en el
aviso de «Bajando…». Una búsqueda sin enlace sigue citando. Capas 50, 74 y 124.

**`!x` con un tuit de solo texto, manda el texto** (dueño, 3 dic: «haz que el
comando /x pueda pasar textos de tweets»). Antes contestaba «ese tuit no trae
ni fotos ni vídeo». Va el @ de quien lo pidió, el nombre y la cuenta de quien lo
escribió y el texto entero (el de `note_tweet` en un post largo), con los
enlaces de verdad en vez de los t.co y, si cita a otro tuit de solo texto, el
citado debajo. Con foto o vídeo, el texto sigue yendo de pie. Capa 74.
**Y el post largo, entero** (dueño, 4 dic: «no sale completo el tuit»). La
ficha pública de X da solo los primeros 275 caracteres de un post largo y, del
`note_tweet`, el identificador sin el texto: el entero se pide a
api.fxtwitter.com, el de las vistas previas de Discord, también para el citado.
Si no contesta, sale lo que hay con «…». El tope del texto suelto es 25.000,
lo que X deja escribir; el pie de una foto sigue en 900.

**Y lo +18, por fxtwitter** (dueño, 15 dic, con dos «ese tuit ya no está» de
tuits que seguían publicados: «Eso es simplemente falso»). A un +18 X ya no le
da la ficha a quien no ha iniciado sesión: contesta con la ficha tapada
(`TweetTombstone`) y **sin motivo**; uno borrado trae el motivo («El autor de
este post lo eliminó»). Lo tapado, y la ficha que no contesta, se pide a
api.fxtwitter.com, que lo da con su vídeo, su gif o sus fotos. «Ya no está»
solo sale con el motivo de X, y «es de una cuenta privada» cuando fxtwitter lo
dice. Que fxtwitter no lo encuentre no basta (con un +18 dijo 404 y horas
después lo dio): si nadie lo da, sale el «no he podido traerlo» de siempre y
`npm run estado` dice qué contestó cada uno. Capa 74.

**`!ig` con un enlace de compartir** (dueño, 3 dic, con «no he podido traerlo
de Instagram» una y otra vez: «no debería fallar ni una sola vez»). Los
`instagram.com/share/…` no llegaban nunca a los espejos: se preguntaba a dónde
saltan como un móvil, y a un móvil Instagram no se lo dice. Se pregunta como
la vista previa de Facebook, WhatsApp o Telegram, sin seguir el salto, y la
publicación va a la API, a los espejos y a yt-dlp. Lo que ningún espejo ve
se dice así en el grupo («esa publicación no se puede ver sin cuenta
(privada, +18 o ya no está)»), que eso no lo da nadie sin la sesión de alguien
que la vea. El 429 de ooinstagram es de
la publicación, no del espejo: ya no lo manda al final de la fila. Ver
`MOTOR.md`; capa 135.

**Lo +18 de Instagram solo sale con sesión** (dueño, 4 dic, con otro `!ig`
fallido: «¿por qué haces push si no está resuelto?»). Dos cosas: un
`/share/X` sin la barra del final da primero un 302 a `/share/X/`, y ese salto
se sigue; y lo que Instagram restringe por audiencia (ooinstagram: «restricts
this content for the requesting audience», 403) no lo da ningún espejo ni
yt-dlp sin una cuenta que lo pueda ver. Con `INSTAGRAM_SESSIONID` en el `.env`
(la galleta `sessionid` de una cuenta secundaria mayor de edad) o
`data/instagram_cookies.txt`, yt-dlp entra con ella cuando los espejos no lo
dan. Va en una copia por llamada: yt-dlp devuelve el tarro al fichero y, si
Instagram le manda a entrar, antes borra la sesión. Si deja de entrar, `npm
run estado` lo dice. Probado con una sesión inventada (yt-dlp la lleva y el
bot ve que no entra); con una de verdad, no.

**Y los `/share/`, con la sesión cuando la VPS está bloqueada** (dueño, 9 dic:
«no funciona con ningún vídeo»). Desde la VPS del dueño, a TODA visita
anónima (vistas previas, curl, Twitterbot) Instagram la manda a entrar con
`is_from_rle`, y casi todo lo que se pega en el grupo es un enlace de
compartir: no salía nada. Los enlaces normales (`/reel/…`) sí salían. Ahora,
si los anónimos no pueden, el `/share/` se sigue con la galleta de la sesión
(`INSTAGRAM_SESSIONID` o `data/instagram_cookies.txt`), y el bloqueo se
recuerda media hora para no insistir. Sin sesión, `npm run estado` lo dice en
rojo. Capa 135.

**Y el bot no alarga su propio bloqueo** (dueño, 9 dic: «se supone que no
íbamos a utilizar una cuenta… el problema es interno, de la VPS»). La descarga
no toca instagram.com (la hacen los espejos, desde su IP); lo que sí lo tocaba
era cada `!ig` fallido: unas siete peticiones sin sesión desde la VPS (tres para
seguir el `/share/`, hasta tres yt-dlp y otro buscando fotos), con la gente
reintentando. Ahora, en cuanto Instagram manda a entrar, el bot no le pregunta
sin sesión en dos horas (yt-dlp tampoco) y solo prueba una vez cada media hora
si se ha levantado; se guarda en `data/igBloqueo.json`. En el grupo se dice
«Instagram no me deja abrir enlaces de compartir ahora mismo» y los `/reel/`
siguen saliendo. `npm run estado` dice desde cuándo y cuándo se levantó. La
sesión es opcional: con ella los `/share/` se abren aunque haya bloqueo. Capa 135.

**La sesión, leída venga como venga** (9 dic: estaba en el `.env` y el bot no
la leía, «sesión leída: NO»). dotenv se queda con la última línea que nombra la
variable, y una `INSTAGRAM_SESSIONID=` vacía detrás de la buena la borraba: si
del entorno llega vacía, se lee el `.env` y vale la última con algo. Y el valor
se limpia de comillas, espacios, invisibles, el `sessionid=` delante, la
cabecera entera, el JSON de Cookie-Editor y los dos puntos sin codificar. Si
aun así no se entiende, `npm run estado` dice cómo es (largo y qué lleva) sin
enseñarlo, y avisa si hay más de una línea. Capa 135.

**Y el `/share/`, por la vista previa del mensaje** (dueño, 9 dic: «mira
soluciones a ese error; si sirve otra página, aplícalo»). El móvil de quien
pega el enlace lo abre para hacer la vista previa, y WhatsApp manda en
`canonicalUrl` a dónde llevaba: si es una publicación de ESE enlace (su texto
lleva el id), se usa sin preguntarle nada a Instagram desde la VPS. Vale
también con el enlace en un mensaje citado. Si el mensaje no trae vista
previa, `npm run estado` lo dice en el fallo. **kkinstagram no vale**: a
`/share/<id>` contesta con la misma foto (la publicación 52, unos tomates)
para cualquier enlace, también uno privado, y ningún otro espejo entiende
`/share/`. Capa 135.

**Y si no, una página que dice a dónde salta un enlace** (dueño, 9 dic:
«páginas que funcionan explícitamente para eso. Parece buena opción»). Sin
vista previa y sin poder preguntar a Instagram, el `/share/` se lo pasa a
redirect-checker.net y, si no contesta, a wheregoes.com: lo siguen desde su
IP y dicen a qué publicación salta; lo de bajarla sigue siendo de los
espejos. Si las dos dicen que no salta a nada, se contesta «esa publicación
no se puede ver sin cuenta…»; «Instagram no me deja abrir enlaces de
compartir» queda para cuando ninguna puede. Solo vale una publicación de
instagram.com. Capa 135.

## La economía de otro bot, contestada

Lo pidió el dueño (9 dic): «haz como hace Rockstar Games o hacía en sus días,
tirarle mierda a otras marcas, en este caso bots. Cuando alguien ponga #bal
#d all, haz que el bot le tire mierda a ese comando del otro bot o usuario y
les diga cuál es el comando de economía del bot (aura). No te contengas».
`#bal` y `#d` con «all» o una cantidad (la economía de otro bot del grupo, el
que el dueño llama «el neko bot») reciben la mención, una pulla y debajo cómo
se hace aquí: `!aura`, `!saldo` y `!top`, o `!lock todo` y `!banco` con la
comisión de `CAJA`. Solo esos dos: del otro bot no se sabe nada más, y las
frases no dicen cómo funciona su banco (podría ser mentira delante de quien lo
usa). Pools en `src/data/rivalPhrases.js`: `*_BOT` le pega al otro bot y es lo
que le sale al tier dueño; `*_TU` le pega a quien lo escribió. Una vez por
persona cada 10 minutos y una por grupo cada 30 s; al tier dueño, sin espera y
también desde el número del bot. Calla donde calla un comando: bot apagado,
silenciado, modo solo admins y aura en pausa. Vive en `src/utils/rival.js` y
el gancho va en el manejador justo antes de los comandos. Capa 190.

## La pulla de despedida al expulsar (menos en !kick)

Lo pidió el dueño (13 dic): «cuando lo saque diga el mismo mensaje y entre
paréntesis ponga… imagina utilizar una cuenta business en pleno 2027. Tirar
mierda de esa forma, incluso más fuerte… en otros comandos que sean
notificaciones de expulsión, menos en el de kick». El aviso de siempre no
cambia: detrás va « (frase)», del pool de su motivo. **Y sale antes de
echarle, como en `!kick`** (dueño, 13 dic: «la frase primero y después la
expulsión. La idea es que vea esa frase y los demás la vean»): aviso, un
segundo y fuera (`avisarYEchar`). **Y nunca «No he podido echar»** (dueño,
15 dic, con un «Expulsada y vetada» seguido de «No he podido echar a @…»:
«está ridiculizando al bot»). Una cuenta Business que mandaba dos mensajes
seguidos lanzaba dos expulsiones: una avisaba, la otra la echaba callada y la
primera, al ir a echarla, decía que no había podido. Ahora es una expulsión
por persona y grupo, que comparten todos los caminos (mensajes, entrada, sus
reintentos y `!fkban`) venga con su @lid o con su teléfono; si ya no está o el
bot no es admin, no se avisa; y si WhatsApp no deja echarle, el bot borra su
propio aviso (en `!fkban`, le quita el «Expulsado») y el porqué sale en `npm
run estado`. En el grupo no queda nada que no haya pasado. Lo llevan el
anti-empresa (al escribir, al entrar y en lote), la historia subida al grupo,
el enlace sin permiso (al momento y por reincidir), el ban del spam de texto,
el de stickers, el de fotos y vídeos, el de quien spamea estando silenciado y
`!fkban` cuando echa. **`!kick` no** (dueño), ni `!p`, que habla con las frases
de `!kick`, ni `!purge`, que va callado. Pools en `src/data/expulsionPhrases.js`
(sin paréntesis ni mención; `%Y` es el año en curso) y el paréntesis lo pone
`src/utils/pullaExpulsion.js`. Las de enlaces no dan por hecho qué era el
enlace (regla del 17 nov) y ninguna lleva cifras de umbral. Y las de Business
se ríen de que use Business, **sin dar por hecho que la cuenta es falsa**
(dueño, 13 dic: «puede que no siempre sea así, pero es una medida de seguridad
añadida al grupo»): nada de catfish, perfil falso, estafa ni foto robada.
**Cortas y duras** (dueño, 15 dic: «se pueden hacer más cortas y más duras»):
una o dos frases planas, el insulto directo y el golpe al final, de 90
caracteres como mucho. Capa 191.

## Fotos y vídeos, con su vista previa

Lo pidió el dueño (21 nov): «la mejor calidad posible para lo que es WhatsApp;
calidad y velocidad de la mano». Todo lo que manda el bot sale con miniatura,
tamaño y, un vídeo, duración (`src/utils/miniatura.js`): la burbuja tiene su
forma antes de bajar, el álbum enseña sus fotos y la notificación lleva foto.
Un solo ffmpeg suave lo saca todo y es el mismo que analiza los vídeos de
redes, así que no cuesta nada más; lo ya sondeado no se repite, y con tope de
tiempo. Lo reenviado (`!k`, `!tagall`, ver una vez) lleva lo del original, y
`!play`, la duración que ya mide. Un vídeo nunca va con la miniatura en
`undefined` (Baileys lanzaría su ffmpeg). Ver `MOTOR.md`; capas 181, 74, 58 y 50.

## !play: la canción, no el primer vídeo

Lo pidió el dueño (20 nov), con «!play hotline bling» → «No encontré esa
canción»: «hazlo lo más preciso posible». `src/utils/buscarCancion.js` lee
todos los resultados y elige por lo pedido, la misma canción entre sus
subidas, el canal del artista, la duración y las variantes no pedidas. Si la
API no puede con un vídeo, prueba otra subida de la misma canción, nunca otra.
«No la encontré» solo cuando no salió nada; los fallos van a `npm run estado`.
Si el vídeo pide verificar la edad (la API no puede), se pasa a un audio o una
letra de la misma canción y el vídeo se recuerda tres días para no esperar al
fallo otra vez; a un `!play` normal no le cuesta nada (dueño, 20 nov).
Ver `MOTOR.md`; capa 179.

Con un enlace de YouTube, Spotify o Apple Music suena esa canción, el enlace se
borra como el de `!tt` y no castiga a nadie (24 dic: el antilink expulsaba por
usarlo). Un comando nuevo que acepte enlaces va en `CMD_REDES`, o pasa otra vez.
Capa 194. Ese cambio rompió pedirla **por su nombre** dos días (26 dic) con la
puerta en verde: la 194 no pasaba por el bajador de verdad. La 197 lo recorre
entero y solo finge la red; si se toca `!play`, que siga así.

## Al tier dueño, el admin de vuelta al momento

Lo pidió el dueño (9 nov): «todo debe ser instantáneo». Cuando le quitan el
admin a un número del tier dueño, el bot se lo devuelve lo primero del
evento, lo haya quitado quien lo haya quitado (también otro número del dueño
o un aviso sin autor), con `URGENTE`: sin hacer cola, pero dentro del tope.
No se vuelve a dejar para el repaso. Ver `MOTOR.md`; capa 155.

**Y si el bot no puede, el guardián** (dueño, 16 nov: «verifica que esté
funcionando bien la protección»). Con el bot caído, sin admin o degradado,
el guardián devuelve el admin al bot y al tier dueño al momento. Con el bot
en línea y admin, el trabajo es del bot, pero el bot puede estar conectado y
no poder (soporte, tope): a los 3 s el guardián vuelve a mirar y, si al
dueño le sigue faltando el admin (o no ha vuelto al grupo), se lo devuelve él;
el castigo al autor sigue siendo del bot. Lo urgente sale sin leer antes la
ficha del grupo: el aviso ya dice quién es (dueño, 16 nov: «toca el techo»).
`npm run estado` enseña a quién protege el guardián y si alguna vez no pudo.
Capa 176.

## Por privado, el aura es solo del dueño

Lo pidió el dueño (11 nov): «solo yo puedo tener acceso a esos comandos al
DM». `!aura` (tirada, consulta, top, apuesta), `!premiar`, `!dar` y `!banco`
le funcionan por privado al dueño principal (`dueñoEnPrivado` en
`src/utils/wa.js`, que mira todas las formas del chat, también el @lid); a
cualquier otro, co-dueños incluidos, se le sigue diciendo que es de grupo.
Por privado se nombra a alguien por su número (`!premiar 34600000000 500`),
y `!premiar yo 500` es `!premiaryo`, que por privado también es solo suyo (27
dic: a un co-dueño le dejaba). Capa 156.

## El dueño quema aura y no espera

Lo pidió el dueño (11 nov). `!despremiar <cantidad|mitad|todo>` quema aura
suelta suya: no va al bote ni a nadie, no baja de cero y el banco no se toca.
Es solo del dueño principal, oculto (`COMANDOS_OCULTOS`, fuera del menú) y a
cualquier otro no le contesta. Vale en el grupo y por privado. Capa 157.

Y al dueño principal no le frena ninguna espera del aura: tirada, apuesta,
top, robo y asalto, butrón, objeto de ventaja y banco (`sinEsperaAura` en
`src/utils/wa.js`). Lo que protege a otro (su escudo, su caja blindada) sigue
valiendo contra él, y a los co-dueños les quedan sus esperas. Capa 158.

## !wipe a distancia

Lo pidió el dueño (15 nov): «haz que lo pueda hacer de forma remota, !wipe
interlude». `!wipe <grupo> <cantidad>` (o `!limpiar`) desde el privado del
bot o desde otro grupo borra en el grupo que se llame así, buscado sin
mayúsculas, tildes, espacios ni letras de adorno; el nombre exacto gana a uno
que lo contiene y, si casan varios, no se borra nada y se dice cuáles. En un
grupo, la orden se borra y la respuesta va al privado de quien la escribió (27
dic: antes salía donde se escribió). Por privado, solo el dueño principal
(`dueñoEnPrivado`); desde otro grupo, el tier dueño, como `!limpiar`. Solo
borra lo que el bot vio llegar: no le pide historial al teléfono. Con solo un
número, dentro del grupo, es el `!limpiar` de siempre (`src/commands/limpiar.js`).
Capa 168.

## Ver una vez: el filtro va delante del búfer de Baileys

Alerta roja del dueño (15 nov): «/toimg y /s no sacan nada». A un dispositivo
vinculado, WhatsApp le manda cada foto de ver una vez dos veces con el mismo
id: la de verdad y un aviso vacío. En el búfer de eventos de Baileys el
segundo sustituye al primero, y el bot solo veía el aviso. `instalarFiltro`
(`src/utils/verUnaVez.js`) envuelve `sock.ev.emit` nada más crear el socket:
la foto se guarda al aparecer y el aviso de una foto que ya llegó no entra.
No se quita ni se pone detrás de un `await`. **No se pasa el bot a Android
para esto** (dueño, 15 nov), y al teléfono del número no se le piden (no las
devuelve). En la VPS del dueño a este bot solo le llega el aviso: la vía es
la foto citada en una respuesta, que se guarda venga en la respuesta que
venga (`guardarDeCita`). Las fotos de ver una vez tampoco reciben el visto
(capa 115). Capas 169 y 170; ver `MOTOR.md`.

Es lo que dicen los propios hilos de Baileys (#1213, #2105): desde 2025
WhatsApp no manda la foto de ver una vez a los dispositivos vinculados, solo
el aviso; se saca respondiendo a la foto **sin haberla abierto** (abierta, el
móvil ya no la guarda y la cita viene sin clave; la foto que manda uno mismo
tampoco viaja en su respuesta). Si `/toimg` o `/s` no sale, el bot lo dice
corto, sin explicaciones (dueño, 16 nov: «no pongas esas explicaciones de
mierda»): «Esa foto no me llega.». Las fotos de las que solo llegó el aviso no cuentan como intentos
fallidos, y `npm run estado` enseña el motivo del último y lo que traía la
cita, sin mandar a nadie al log (dueño, 16 nov: «así no debo usar comandos
por separado»).

**Las guarda el guardián** (dueño, 16 nov: «intenta arreglar esto vía
guardián»). El guardián, vinculado como Android, baja cada foto de ver una
vez de los grupos al llegar y la deja en `data/verUnaVez/<id>.bin`, donde el
bot ya busca su copia; mientras baja deja `<id>.pend` y el bot espera. No
abre nada, no manda vistos y solo lo hace con el bot en la misma máquina. Se
vincula con `npm run vincular-guardian`, con el móvil del guardián delante:
la sesión de navegador se aparta (se mueve, no se borra) y nunca cambia sola.
Si no se completa, la sesión de antes vuelve sola. **El código se pide
esperando la respuesta de WhatsApp** (`pedirCodigo`): `requestPairingCode` de
Baileys no la espera y enseñaba códigos que WhatsApp había rechazado (el
«Android (14)» no lleva un sistema operativo de verdad), y el móvil decía
«No se pudo vincular el dispositivo» (VPS, 16 nov). Va con plataforma 1 y
«Chrome (Android)», y si WhatsApp dice que no, el script lo dice en vez de
dar un código.
El bot sigue como navegador. `npm run estado` dice si al guardián le llegan.
El guardián nunca sale en línea ni marca nada como visto o abierto. Capa
174; ver `MOTOR.md`.

## Vincular el bot sin escribir números

Lo pidió el dueño (19 nov): «me toca los huevos pasarte los números
manualmente para vincular nuevamente». El bot apunta cada número con el que
conecta en `data/numerosVinculacion.json` (en la VPS, nunca en el
repositorio). `npm run vincular-bot` cambia al otro número guardado (`-- 123`
elige por dígitos, `-- +…` uno nuevo, `-- lista` los enseña): para el bot,
aparta la sesión (se mueve, no se borra), pide el código, espera a que se
vincule y lo arranca; si no se completa, vuelve la sesión de antes. Capa 178.

## !k por número, desde el privado

Lo pidió el dueño (23 nov): «decir !k, welcome o diría algo es muy cantoso»,
y «/k y el número, que mande todo lo que ha estado registrado». En el privado
del bot, `!k 34600000000` le manda todo lo que esa persona ha subido a los
grupos, del más viejo al más nuevo, y `!k interlude 346…` solo lo de ese
grupo. En el grupo no pasa nada. El bot apunta cada medio que llega
(`src/utils/registroMedios.js`): no baja ni guarda archivos, solo lo que hace
falta para bajarlo luego, sin miniatura ni cita; 300 por persona y 5.000 en
total. Solo el dueño principal (`dueñoEnPrivado`); a otro no le contesta.
**El guardián no toca nada de esto** (dueño: «es completamente invisible»):
ni apunta ni lee el registro. Lo de ver una vez no entra, que al bot solo le
llega el aviso vacío, ni los audios ni los stickers (dueño, 24 nov). El `!k`
respondiendo sigue igual. Las fotos de un álbum (varias mandadas a la vez)
llegan cada una envuelta en `associatedChildMessage` y no se apuntaban: el
dueño (27 nov) «solo envía vídeos y no las fotos». Y como no se supo si
eran solo esas («no enviaba una sola foto del individuo»), `npm run estado`
dice cuántas fotos, vídeos y documentos hay apuntados, lo que llega a los
grupos por tipo y por qué no se apuntó lo demás (ver una vez, sin clave,
sobres que no se conocen), y cómo acabó el último `!k número` por tipo, con
el último fallo. Una descarga que falla por la red («fetch failed», un corte)
se reintenta tres veces, en el bot y en el guardián (`src/utils/reintentoRed.js`;
el guardián lleva su copia dentro): el 29 nov el guardián perdía seguidas fotos
de ver una vez por eso, y luego /s no tenía copia. Lo que contesta el servidor
(410, 404) no se repite. Un `!k número` que se cuelga deja de bloquear a los diez
minutos, y cada envío tiene tope. **Solo lo que sigue en el chat del bot**
(dueño, 29 nov: «borro el chat de WhatsApp de vez en cuando… el bot debería
enviar solamente lo que tenga en su chat. Si se ha borrado en su chat,
fuera»): vaciar o eliminar un chat en el teléfono del bot quita del registro lo
de ese chat hasta ese momento, y un mensaje que el dueño elimina para él, también.
**Lo eliminado para todos se queda** (dueño, 3 dic: «no envía las fotos que se
le piden… ahora no envía nada»): el bot borra al momento toda foto o vídeo sin
ver una vez, y quitarlo del registro dejaba a `!k` sin nada; lo borrado por
moderación es justo lo que se mira con `!k`. No se vuelve a quitar por un revoke. El vaciado lo tiraba Baileys: `scripts/parche-baileys-vaciarchat.js`
lo convierte en el evento `chats.vaciado { jid, hasta }` (2 dic: el
`messages.delete { jid, all }` de la primera versión lo tiraba el búfer de
eventos de Baileys). Lo vaciado antes de esto no se sabe: sigue en el registro
hasta que se vacíe otra vez, y lo quitado queda apuntado para que `!k` diga «se
quitaron al vaciar el chat» en vez de «no tengo nada». **Y se busca por todas sus
formas** (dueño, 2 dic: «No tengo nada apuntado de +54922…: falso»): quien llega
solo con su @lid se encuentra por su teléfono con el lid-mapping de la sesión
(en local) y la ficha de los grupos, y se prueban 549…/54… y 521…/52…. Capa 182.

## Stickers con sonido

Lo pidió el dueño (24 nov): «ahora que los stickers se pueden hacer con
sonido, inclúyelo dentro del bot», y el 25 nov: «separa los stickers de audio
de los que no; el de audio será !s2». `!s` nunca lleva sonido; `!s2` con un
vídeo que tiene sonido saca un sticker con sonido (hasta 10 s). Sin sonido que
poner (foto, vídeo mudo o sin pista) o si el de sonido no sale, `!s2` hace el
de siempre. Al volver a sellar con `!s2` uno con sonido, su sonido se baja y
se sube otra vez con el sticker, como el de un vídeo (25 nov: «falla al
inyectársela a stickers con audio»; reutilizar su audio tal cual no se había
probado en un teléfono); si no se puede bajar, sale sin sonido. La cita no
siempre trae el audio (dueño, 25 nov, con su propio sticker: salió sin
sonido), así que el bot guarda el de cada sticker con sonido que ve llegar,
por su id, y `!s2` lo busca por el id citado (`recordar`). Y el audio va
**dentro del propio sticker** (campo 26 de StickerMessage, el `oneof audio`
del proto de WhatsApp), venga envuelto en el 134 o suelto: se lee en todo
sticker que se decodifica, y un mensaje con el sticker de siempre y además el
134 no se queda sin él (25 nov: la cita llegaba con el sticker suelto y el
bot solo miraba el 134). Dónde y por qué falló el último sticker, cuántos con
sonido llegan y qué campos traía el último sale en `npm run estado`.
Baileys rc14 no conoce el campo (el 134) y los tiraba:
`src/utils/stickerSonido.js` se lo enseña antes de conectar, al leer y al
escribir. Se mandan con la forma ya probada en teléfonos (`type="text"`, sin
el sticker a la vista de Baileys); no se cambia sin probarlo en un móvil. Ver
`MOTOR.md`; capa 183.

## Stickers animados: lo justo, sin perder calidad

**24 fps como mucho** (dueño, 27 nov: «24 FPS es lo usado en cine… como tope
de FPS. Más allá de eso es ser greedy»). Ningún escalón de la escalera pasa de
24 (`FPS_TOPE` en `src/utils/sticker.js`); los cortos arrancaban a 30. Capa 184.

Lo pidió el dueño (25 nov): «optimiza el peso de los stickers sin sacrificar
calidad; todos pesan más de 1 MB». La escalera de `src/utils/sticker.js`
arranca en q85 (q95 pesaba el doble y no se veía) y **no se vuelve a poner un
escalón por encima**. Los fotogramas repetidos de verdad se escriben una vez
(`QUITA_REPETIDOS`): el umbral es «nada cambia en toda la imagen» y solo con
vídeo YUV; no se afloja, que con el de serie se tiraban fotogramas que se
mueven. La codificación no lleva `-preset` (ffmpeg tiraría el esfuerzo). Ver
`MOTOR.md`; capa 184.

**La marca, solo la marca** (dueño, 25 nov: «al inyectar una marca en stickers
de movimiento, sale con artefactos blancos»). A un sticker ajeno, volver a
sellarlo solo le cambia el EXIF: sale igual byte a byte. Hay stickers que
guardan cada fotograma a lienzo completo con lo que no cambia en transparente,
para que se vea el anterior; el blend=no que arregla el fantasma de los
stickers del bot los dejaba huecos, y sobre el fondo claro se veían blancos.
Ese arreglo es solo para lo que codifica el bot (`propio`). Capa 36.

**Los de 3 a 10 segundos, a 500 KB** (dueño, 25 nov: «enfoca la optimización
en los de movimiento de 3 a 10 segundos»). Con 3 s o más, la escalera busca
caber en 500 KB (`OBJETIVO_LIGERO`) y para eso baja como mucho hasta q30 a
512 px (el escalón `ligero`); si ni ahí cabe, se queda en q30 mientras quepa
en 1 MB, y si tampoco, sigue hacia 384 px como antes. Lo que ya cabía y los de
menos de 3 s no cambian. No se baja de q30 a 512, ni se quitan fps, ni se
reutilizan bloques entre fotogramas para pesar menos: se midió y se ve peor.
Capa 185.

**Hasta 20 s, y menos fps antes que menos segundos** (dueño, 25 nov: «ahora
parece que el bot no hace stickers de más de 5 segundos… hay otros bots que
hacen stickers de 15 segs o más con buena calidad»). Lo que pasa de 10 s
reparte los 240 fotogramas de uno de 10 (`FOTOGRAMAS_TOPE`): 16 fps a los
15 s, 12 a los 20 (`TOPE_ANIMADO_S`). El peso va con los fotogramas, así que
pesa y se ve, fotograma a fotograma, como uno de 10 s con la escalera de
siempre; lo que pierde es fluidez. Hasta 10 s, los 24 fps de siempre. Y si ni
el suelo (384 px a q35) cabe en 1 MB, se le bajan los fps, hasta 12
(`FPS_MINIMO`), antes de acortar: un vídeo de 10 s con mucho detalle salía de
5,9 s. Es la única excepción al «no se quitan fps» de arriba. El 1 MB es con
la marca dentro. Cada sticker animado deja su ficha (lo que duraba, lo que
dura, fps, calidad, peso, pasadas y si llevó sonido) y `npm run estado`
enseña la última: si ahí sale de 10 s y en el teléfono dura 5, lo corta el
teléfono. Capas 142 y 188.

**Lo que no va a caber se para a medias** (24 dic, en la revisión que pidió el
dueño: «calidad y velocidad del bot»). El bot mira lo que ffmpeg va escribiendo,
para la pasada que se va a pasar de peso y cata lo que falta con unos pocos
fotogramas. Los que necesitaban tres pasadas o más tardan un 40 % menos, con el
mismo sticker o alguna vez uno algo mejor (93 vídeos medidos en el sandbox).
La cata dice lo que pesa **como poco** (`CATA` en `src/utils/sticker.js`): no se
le quita ese margen, que sin él un vídeo que cabía salió con peor calidad. Lo que
se manda sale siempre de una pasada entera. Ver `MOTOR.md`; capa 195.

**Sin el tope de 1 MB: PROBADO, EN NEGRO Y QUITADO** (27 nov). El dueño,
con la grabación de un sticker con sonido de WhatsApp que dura al menos
24,8 s, va fluido y suena entero: «verifica cómo es posible hacerlos». Se le
puso una prueba solo para él (hasta 30 s, a los fps del vídeo, 512 px y q60,
sin el tope de 1 MB) y en su teléfono salió un sticker de 9 MB todo en negro.
Se quitó el mismo día: el 1 MB, los 20 s y los 10 s de sonido valen para
todos, también para el dueño, y no se vuelve a abrir un camino sin tope sin
probarlo antes en un teléfono. Queda lo que se apunta: de cada sticker que
llega, sin bajarlo, lo que dice su mensaje (formato, peso, medidas y sonido),
el último con sonido aparte; de lo que baja el bot, su anatomía antes de
tocarlo. Todo sale en `npm run estado`. Capa 189.

## El menú: corto y coherente

Lo pidió el dueño (25 nov): «ajusta bien la lista de /commands… coherencia,
longitud (que sea más corta)… es importante la calidad en todo el bot,
también su escritura». `!menu` dice qué hace cada cosa y lo que cuesta, y las
acciones van una vez, por su nombre en castellano (el inglés sigue valiendo y
sale en la lista entera). `!help todo` lleva las mismas secciones en el mismo
orden y solo nombres: « · » une las formas de un mismo comando y «  ·  »
separa comandos distintos. El menú tiene tope de líneas (45 para un miembro,
55 para un admin, 60 para el dueño): lo nuevo entra apretando lo que hay, no
alargándolo. En un grupo, al tier dueño le sale el de cualquiera, y lo suyo le
llega al privado (27 dic). Vive en `src/commands/social.js`; capa 186.

## !visto: solo lo conoce el dueño

Lo dijo el dueño (16 nov): «el comando /visto solo yo tengo conocimiento de
su existencia». Va como `!a`: del dueño principal y de nadie más, co-dueños
incluidos; a otro no le contesta nada, no sale en el menú ni en el corrector
(`COMANDOS_OCULTOS`), en un grupo la orden se borra y la respuesta le llega
al privado. Por privado contesta ahí. Capa 175.

## Historias de grupo: se abren, se reconocen y se quitan

Lo pidió el dueño (13 nov): «el bot no está baneando la peña que sube
estados al grupo ni borrando los estados». Lo que no se abre no se mira. Antes
de dar por perdido un mensaje de grupo, se prueba la clave del autor con su
otra forma (@lid o teléfono) y con los otros grupos para los que la repartió
(`src/utils/rescateClaves.js`, solo lee el disco). La cabecera se lee también
por `status@broadcast`, y una historia marcada (`group_status` en la
cabecera) se castiga sin abrirla, en su grupo y una vez. `isGroupStatus` sin
cita es la marca, no una pista. El borrado sale dos veces: el de siempre y con
`<meta is_group_status>`. Capa 159.

**Nada depende del teléfono del número** (dueño, 13 nov: «utilizo la VPS
precisamente para no depender de mi móvil»). Para que los demás le repartan
su clave de grupo al bot hace falta un canal de uno a uno con él, y para
abrirlo, una clave de un solo uso suya en el servidor: el bot las mantiene
por encima de 200 y repone hasta 812 (`src/utils/clavesUnUso.js`; Baileys
solo repone 5). Y el primer reintento a quien escribe ya lleva las claves del
bot (`scripts/parche-baileys-reintento.js`; `npm run update` aplica todo
`scripts/parche-baileys-*.js` a la primera, también los nuevos). No se
le dice al dueño que encienda el teléfono. Capa 161. Ver `MOTOR.md`.

## Spam de texto: aviso 1 de 2 y ban

Lo pidió el dueño (17 oct): 5 mensajes iguales del mismo número en menos de 10
segundos cierran el grupo con un *Aviso 1 de 2*; a la segunda, ban. Eran más de
10 y no saltaba nunca (18 oct).
Los admins no se libran (18 oct): a la segunda se les quita el admin en vez del
ban. Solo se libra el tier dueño, y los inmunes al spam (dueño, 15 nov; capa
164). El aviso caduca a las 12 horas y el grupo se abre solo a los 20
segundos, si nadie lo ha abierto antes (18 oct).

**Los inmunes, de verdad** (dueño, 16 nov: «lo que hiciste no sirvió»). La
línea de `SPAM_INMUNES` se añadió al `.env` con `echo >>` y se pegó a la
anterior: dotenv no la veía. Ahora se lee aunque esté pegada (y `npm run
estado` avisa de la línea pegada), y el dueño los guarda desde WhatsApp con
`!inmune` (oculto, solo él): `!inmune +número`, respondiendo a su mensaje, o
`!inmune quitar …`; van en el estado, sin tocar el `.env`. La exención cubre
el texto, los stickers y las fotos y vídeos: ni borrado, ni aviso, ni ban.
Enlaces, historias y anti-empresa les siguen tocando. Capa 173.

**Y aunque llegue solo con su @lid** (dueño, 25 nov, con la captura de uno de
los dos números de `SPAM_INMUNES` llevándose el *Aviso 1 de 2*). Su ráfaga
llegó sin el teléfono en la cabecera, en la ficha del grupo ni en el mapa del
bot, y con solo el número en la lista no había con qué compararlo. Ahora el
@lid de un inmune se apunta solo en cuanto llega una vez con su teléfono, atado
a su número (si el número sale de la lista, su @lid deja de valer; `!inmune`
dice cuáles lo tienen); y si solo se sabe el @lid, se le pregunta a la sesión de
Baileys en local (`resolverLid`), **nunca a WhatsApp** (`getLIDForPN` puede
consultar al servidor: no se usa). Lo castigado sin saber el teléfono queda en
`npm run estado`. Capa 173.

«Iguales» son las mismas letras y números (18 oct): un emoji, un signo, una
tilde o un invisible ya no hacen distinto un copy. Los números sí cuentan, que
una mención es un número. Y es **individual** (dueño, 18 oct): varias personas
pegando el mismo copy una vez cada una no saltan. Hubo una regla de «cadena»
para eso y el dueño la quitó: no se vuelve a poner. Los números, el margen y
el orden (cerrar antes de avisar; el ban se anuncia antes de echar, como `!kick`, dueño 13 dic) viven en
`src/utils/spamTexto.js` y en `castigarSpamTexto`. Las frases están en
`src/data/spamPhrases.js`. La capa 125 lo vigila. Ver `MOTOR.md`.

`!a` borra esos avisos (dueño, 26 oct): respondiendo, con mención o número,
los de esa persona en todos los grupos; a secas, los del grupo. Es del dueño
principal y de nadie más, y es invisible: a otro no le contesta, la orden se
borra y la confirmación va al privado (`src/commands/a.js`). Capa 143.

## El anti-empresa echa TODA cuenta de WhatsApp Business

Lo dijo el dueño (22 oct): «el bot debe eliminar precisamente las cuentas de
WhatsApp Business, por ser las que más catfish suelen ser». Se busca **la
app, no el negocio**: también la que marca la categoría «No es una empresa»,
que es justo la del catfish. Prueba: el nombre verificado de sus mensajes
(solo lo lleva Business) o cualquier dato de su perfil de empresa
(`src/utils/businessCheck.js`). Ese mismo día se leyó al revés y se dejó de
echar a «No es una empresa»: quedó deshecho y **no se vuelve a hacer**.

Lo que sí se arregló es lo que echaba cuentas normales: la ficha caduca a los
30 días, el perfil de hoy manda sobre ella (quien dejó la app Business es una
cuenta normal), y un veto viejo del anti-empresa se revisa al volver a
entrar. Cuánto acierta lo mide el bot solo, una vez al día, y sale en `npm
run estado` (y tras cada `npm run update`), nunca en el grupo: lo quiere
interno (dueño, 22 oct). Capas 9 y 137. Ver `MOTOR.md`.

**Nada pregunta a WhatsApp en masa** (30 oct): dos números del bot cayeron en
revisión en pocos días, y el bot pedía cientos de perfiles nada más conectar.
La precisión mira una muestra de 5 al día con pausas y espera a que el
número lleve siete días; una cuenta normal comprobada no se vuelve a
consultar en una semana. Ver `MOTOR.md` («Un número nuevo no pregunta en
masa») y la capa 144. Debajo hay topes por hora y por día en el socket
(`utils/ritmo.js`), más bajos los siete primeros días de un número: **no se
suben para que algo quepa**; lo que no quepa se dice como «sin comprobar».
Capa 145. **Los purges, enteros y al momento** (dueño, 17 nov: un `!purge` de
47 «no sacó a nadie», y luego «es mejor que banee a todos al mismo tiempo e
instantáneamente; de igual forma hay un número de repuesto»). `!purge`, `!p`,
`!purgeall` y el purge del `!scan` van como `ORDEN` del dueño
(`utils/ritmo.js`): una petición por grupo, sin tope y sin cola. Es la única
excepción: lo que hace el bot por su cuenta sigue con su tope. Capa 177. Y
`!purge` no avisa ni se despide (dueño, 18 nov): sin la frase en el grupo y
con el resumen sin mencionar a nadie. `!p` sigue con su aviso. Dentro del tope, quien escribe va primero y tiene reservado el 40 %;
lo de fondo lleva la marca `FONDO`. Quien escribió sin poder comprobarse se
repesca después, y al echar a una cuenta Business se borra su spam reciente
(dueño, 8 nov). Desde el 9 nov los topes de mirar perfiles son los que eran
de rodaje (empresa 10/h y 60/día) y el rodaje la mitad: un número cayó el día
después de que se multiplicaran por cuatro. Capa 150. Con las fotos de
perfil igual (15 nov): el índice de huellas, `!scan` y la limpieza van con
`FONDO` y gastan la mitad como mucho; la otra mitad es para quien pide
`!pfp` o `!fk`, que si llega al tope lo dice como tope. Capa 163.

**Lo que el bot mira por su cuenta, con su propio tope** (dueño, 22 dic: «Baja
solo las consultas que el bot hace por su cuenta. No toques las que pide una
persona»). Una foto o un perfil que nadie ha pedido va con `{ propia: true }` y
tiene un tope aparte, dentro del de siempre: fotos 6/h y 40/día (4 y 20 en
rodaje), empresa 5/h y 30/día (3 y 15); lo de fondo gasta como mucho la mitad de
las fotos y el 60 % de la empresa. Lo que pide alguien con un comando (`!pfp`,
`!fk`, `!scan`) **no la lleva** y se queda con el resto. Se cuenta en disco: una reconexión o un reinicio ya no lo
ponen a cero. Una foto se vuelve a mirar a los siete días, no a los tres, y
nunca se insiste con las otras formas del número. La detección que sale del
propio mensaje no consulta nada y no cambia. No van con la pausa del aura: al
quitarla se quedan. **No se suben sin que lo pida el dueño**; la capa 192 busca
las llamadas y falla si una sale sin clasificar.

**Al entrar se mira en lote** (dueño, 9 nov: «no mola que ya no banee antes
de que escriban»). `src/utils/empresaLote.js` pregunta con una consulta usync
por el nombre de empresa verificado (solo lo tiene Business) de hasta veinte
que acaban de entrar, con su propio tope (8/h y 40/día, la mitad en rodaje;
eran 12 y 80 hasta el 22 dic). Quien lo tiene se echa y va a la lista negra
antes de escribir. **Las solicitudes de entrada no se filtran**: se llegó a
rechazar a las cuentas Business que pedían entrar y el dueño lo quitó («mejor
vetarlas de por vida que arriesgarse a no aceptar cuentas que también pueden
parecer Business»).
No se vuelve a poner. Capa 152.

**Fuera antes de que escriba** (dueño, 13 nov: «te dije que lo quiero fuera
antes de que siquiera puedan escribir»). En el lote, lo que WhatsApp no
contesta (sin apartado de empresa o con error) es 'desconocido' y va por el
perfil: no es un «sin nombre». Quien entra solo con su @lid también se mira en
lote. Al entrar, la expulsión sale `URGENTE` y se lleva lo que soltó. Y un
mensaje que no se puede abrir trae igual el nombre de empresa verificado en
la cabecera (`verifiedBizName`): echa, veta y se borra. Capa 160.
WhatsApp contesta al lote con el @lid en `jid` y el teléfono en `pn_jid`: se
casa por todas las formas (14 nov), o cada cuenta normal se quedaba sin
respuesta y gastaba el cupo de perfiles.

## !autoaccept: nadie se queda en la puerta sin que se sepa por qué

El dueño (26 dic): «no acepta automáticamente». Cuatro fallos, reproducidos con
el ritmo puesto; el de su VPS fue el tope por hora de un número recién vinculado (`npm run
estado`: «1 esperando y 0 aprobadas… tope por hora alcanzado (30)»). Lo que no cabe entero en el
tope por hora se manda por partes (**el tope no se sube**). Lo que WhatsApp ya
contestó (409, 404) no se vuelve a pedir en cada repaso, que se comía el cupo.
Una respuesta vacía no es un sí. Y una lista que no se puede leer se apunta y
sale en `npm run estado`. El aviso de una solicitud se reintenta a los 5 y a los
30 s; el repaso va cada seis minutos. Sigue sin filtrar a nadie que no esté en
la lista negra. Capa 196.

## Lo técnico no sale al chat

Lo dijo el dueño (16 nov), con la captura de `!autoaccept` en el grupo: «¿por
qué muestras líneas de código en el bot?». Nada que se lea en WhatsApp lleva
órdenes de terminal (`pm2`, `npm run`, `grep`), rutas, el `.env` ni nombres de
variables. Lo que hace falta para arreglarlo va al log y a `npm run estado`
(los fallos de `!autoaccept` se apuntan en `data/autoaceptarFallos.json`); en
el chat se dice lo que pasa, con palabras. Y si algo se puede aplicar sin
reiniciar, se aplica: `!visto` cambia la presencia al momento. Capa 172.

## El doble sentido «estilo Rockstar»: DESHECHO

El dueño lo pidió el 16 nov («al menos un 40 %» de las frases) y lo hizo
deshacer el 20 nov: «solo parecen frases de pajero, mal hechas y sin humor ni
gracia». Las frases volvieron a las de antes del 16 nov (los cinco commits de
ese día, con el arreglo del 17 que iba sobre ellas), con el techo de `npm run
frases` de entonces; `npm run rockstar` y su regla del 40 % ya no existen. No
se vuelve a hacer sin que el dueño lo pida otra vez.

Lo que se queda es suyo del 17 nov: los avisos de fotos y de enlaces no dan
por hecho que lo que se mandó es sexual («no debe asumir nada»). Capa 171.

## El bot no se escuda en el grupo

Lo pidió el dueño (21 nov), con un `!kick` que acababa en «El grupo ha
decidido dejar de intentarlo y quitarte de en medio»: «quita en todo el bot
cuando dice "el grupo ha decidido" o "el grupo te ha visto"… no dan más que
pena». El bot lo ve, lo decide y echa él («te he visto», «me das asco», «te
echo por el asco que me das») o lo dice en impersonal («se ha decidido»). En
`!kick` ya no es «te echan»: es «te echo». Quedan fuera las escenas de las
acciones (ahí el grupo es parte de lo que pasa) y el halago que cuenta cómo le
contesta la peña a quien escribe. Cuatro de los ejemplos «intocables» de
`!aura` todavía hablan así («El grupo ni parpadeó», «Todos han tomado nota»…):
el dueño dice que no son suyos, pero que se quedan (21 nov). GUIA, regla 11;
capa 180.

## La peña activa se halaga, sin veneno

Lo pidió el dueño (18 oct): a quien escribe, el bot lo halaga por su actividad,
con carisma y sin ser un lameculos, y sin tirarle mierda ni directa ni de
rebote. Rachas (HITO y ROTA), bonos por escribir (`utils/casino.js`), tramo
alto de `!relevancia`, duelos ajustados de `!vs`, pilar de `!caso` y podio de
`!count`. La inactividad se sigue atacando como siempre. Ver `GUIA.md` («A
quién pega el bot») y la capa 126.

## Dibujos en las acciones: lo que se pide, y nunca en las explícitas

Lo pidió el dueño (18 oct): «asegúrate de que sí sea lo que se pide, y si son
NSFW aún más». Con `KLIPY_API_KEY`, un tercio de los gifs de 14 acciones sale
de dibujos (KLIPY; Tenor cerró en junio de 2026). Solo vale un gif cuyo título o
etiquetas digan la acción y la serie; si no, anime. Las acciones que van de
piel (`!kiss`, `!lick`, `!cuddle`, `!bite`…) y las explícitas no llevan dibujos
nunca, ni por la despensa: son series infantiles. No se añade una acción a
`DIBUJOS` sin mirar sus frases. Ver `MOTOR.md` y la capa 128.

## La RAM: lo justo, sin tocar la calidad

Lo pidió el dueño (18 oct). La generación joven de V8, un solo hilo de fondo y
dos arenas de malloc van en `ecosystem.config.js`. El bot no baja de 16 MB de
generación joven: más bajo, el único core lo paga. Los gifs de la despensa de
acciones viven en disco, y en memoria solo queda su miniatura: no se vuelven a
cargar enteros en RAM. Capas 127 y 43. Ver `MOTOR.md`.

## Apelativos de dominancia: se quedan

«…, pequeña.», «…, mi niña.», «…, princesa.» y el resto al final de las
frases los quiere el dueño. Se borraron todos el 8 oct y pidió recuperarlos a
la mitad (10 oct). No se quitan ni se añaden más, salvo los que abren las frases de
% (dueño, 26 dic). Al tier dueño no le llegan:
`src/utils/vocativo.js` los quita por el camino, y solo de lo que se le dice a él:
lo que él le dedica a otro sale entero (27 dic). Las capas 12d y 198 lo vigilan.

## Analogías: CERRADO

El encargo de las analogías baratas está terminado: `npm run analogias` da
cero. No hay que reescribir nada de eso. Si aparece una frase nueva con un
objeto en vez de la persona, es una regresión, no trabajo pendiente.

Regla de `!aura` al ganar (la fijó el dueño, ver GUIA.md): ganar no necesita
chiste; si lo lleva, va sobre su economía — pobre (< 1.500) muerto de hambre,
rico (≥ 1.500) rico en un bot de WhatsApp. Pools `gainPobre` / `gainRico`.

## Ideas

El dueño pidió ideas molonas. Estas usan datos que el bot **ya tiene** y hoy
no junta.

1. **`!caso @user` — HECHO.** Mensajes, aura y caja, robos de la semana,
   precio en la cabeza, veto de la tienda, objetivo del día y días en
   silencio, con un veredicto que sale de esos datos. Los ships no salen en
   el expediente. Del dueño, silencio (capa 103).
2. **Memoria de rencor — HECHO.** `!mog`, `!duel`, `!robo` y `!ship` se
   acuerdan del cruce anterior entre esas dos personas y lo citan una vez al
   día (utils/rencor.js). Guarda 60 días, también los ships. Solo texto, nada
   del tier dueño (capa 109).
3. **Testamento al echar — ELEGIDA POR EL DUEÑO, PENDIENTE.** Lo que hay que
   hacer:
   - **Cuándo:** solo en un `!kick` a una persona. Si echan a varios, el
     aviso sigue como está.
   - **El mensaje:** la frase de kick tal cual, con su @. Debajo, una sola
     línea en cursiva, sin @ y con el nombre corto (`nombresCortos`). Nada
     más.
   - **Los datos**, leídos antes de echar, porque el aviso sale antes del
     kick: mensajes (`getUserCount`), aura y caja (`getAura`, `verCaja`) y a
     quién shippeaba (su último `!ship` en la memoria de rencor).
   - **Lo que falta:** `rencorStore` no sabe buscar los ships de una persona.
     Hace falta una función de lectura que los encuentre venga con su @lid o
     con su teléfono (`utils/persona.js`). Sin ship, no se menciona.
   - **El remate** sale de los datos (nunca escribió, rico o pobre con el
     corte de 1.500 de `!aura`, ladrón). Pool nuevo en `kickPhrases.js`,
     hablando a la persona, sin dar por hecho su género, de 90 caracteres
     como mucho y sin apelativos nuevos.
   - **No se cambia `avisoDeKick`:** las capas de kick lo llaman tal cual. El
     testamento va en una función aparte que `cmdKick` añade al mensaje. Si
     leer los datos falla o tarda, el aviso sale solo: el kick no espera.
   - **Una capa nueva**, en sandbox: con una persona sale la línea y con
     varias no, la frase llega intacta, la línea no lleva @, sin ship no sale
     ningún nombre, y en el clon limpio de GitHub, con todo a cero, la línea
     sigue teniendo sentido.
   - **Antes de empujar:** `npm run frases` no sube del techo, `npm run
     analogias` da 0 y `npm run ci` sale en verde.
4. **`!cartel @user` — DESCARTADA** por el dueño.
5. **`!circulo` — DESCARTADA** por el dueño.

No implementes nada de aquí que no esté elegido. Si el dueño elige otra, esa y
bien.
