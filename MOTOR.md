# El motor del bot

Notas del motor que no cambian cómo se escribe una frase: el despliegue, el
guardián, los contadores de pm2, las acciones por dentro, las redes y lo
multimedia. Estaban en `GUIA.md`, que desde ahora solo lleva lo que sirve para
escribir contenido. Aquí no se ha quitado nada: se ha movido.

---

## El check prueba comportamiento, no texto

**Diez capas se reescribieron** porque comprobaban TEXTO y no comportamiento:
buscaban una palabra en el código fuente, y bastaba con dejar la palabra donde
estaba y romper lo de al lado para que pasaran en verde. Es la enfermedad
crónica de este validador y ya había mordido tres veces. Ahora ejecutan: el
amaño del dueño en `!robo` se calcula y se compara, un mute se pone y se lee
desde un proceso nuevo, una cuenta business se procesa y se le pregunta a la
lista negra, la tienda se intenta con la economía apagada. Cada una probada
rompiendo el código a propósito y comprobando que se pone roja.

---

## Desplegar: `npm run update`

`npm run update` reinicia el bot **y el guardián**, en ese orden y pasándole
`ecosystem.config.js`. Lo de pasarle el fichero no es cosmético: `pm2 restart
bot` reinicia el proceso con la configuración que pm2 tiene guardada de cuando
se arrancó, no con la del fichero, y `--update-env` solo refresca las variables
de entorno. O sea que cambiar `max_memory_restart` o `NODE_OPTIONS` no se
aplicaba nunca: el fichero decía una cosa, el proceso corría con otra, y el
despliegue parecía perfecto. Ya pasó con el techo del guardián.

`npm run update` **también hace el mantenimiento**, al final y solo con el bot
ya verificado corriendo el commit nuevo. Antes esto eran tres avisos con su
comando para copiar a mano, y un aviso que sale igual en cada actualización deja
de leerse a la tercera. Si el arreglo es una orden fija y sin decisiones, lo hace
el despliegue:

- **`git gc`** cuando pasan de 800 los objetos sueltos. Llegaron a 4283 ocupando
  56 MB. No toca ni la historia ni el árbol de trabajo.
- **El ffmpeg empaquetado fuera**, cuando esta máquina tiene ffmpeg *y* ffprobe
  propios. Son 66 MB. Decide ffprobe: el paquete trae ffmpeg pero no ffprobe, y
  el bot necesita ffprobe, así que si ffprobe responde es que aquí ya hay un
  ffmpeg completo. **No se toca `package.json`**: se borra la carpeta, como con
  sharp, porque el fichero está en git y modificarlo bloquearía el siguiente
  despliegue, y porque en Termux ese paquete es el único ffmpeg que hay. Se
  borra **antes** del `check`, así que la comprobación se hace contra el ffmpeg
  que va a usar el bot de verdad. Si no sirviera, el check sale rojo, el
  despliegue se para sin tocar el proceso que corre y la siguiente pasada lo
  reinstala.
- **El cron de la copia diaria** a las 5:00, si no está puesto. El despliegue ya
  hace una copia, pero entre despliegue y despliegue pasan días. Se reconoce por
  un comentario al final de la línea, no por la ruta, así que mover el bot de
  carpeta no deja dos crones haciendo lo mismo. Y el crontab se lee entero antes
  de escribirlo: montado como `{ crontab -l; echo nueva; } | crontab -` los dos
  lados del pipe arrancan a la vez y el segundo puede truncar antes de que el
  primero termine de leer. En la prueba se llevó por delante un cron que no era
  del bot.

## Espacio y reinicios: `npm run estado`

`npm run estado` mira además dos cosas de espacio, y las mira **en la máquina**
porque dependen de lo que haya instalado: los objetos sueltos de git (un
`git gc` los empaqueta sin tocar la historia) y si el ffmpeg empaquetado, de 65 MB,
es una segunda copia. Ese paquete trae ffmpeg pero **no trae ffprobe**, y el bot
necesita ffprobe para la duración del audio y el sondeo de vídeo. Si esas dos
cosas funcionan es porque ya hay un ffmpeg del sistema, y ese trae los dos. El
diagnóstico lo dice y la decisión es del dueño: quitar la dependencia
equivocándose deja al bot sin stickers, sin `!play` y sin acciones a la vez.

El contador de reinicios de pm2 **no es una medida, es una cicatriz**.
`restart_time` es acumulado desde que se creó el proceso y no baja nunca: ni con
un despliegue, ni cuando se arregla lo que estaba tirando el proceso. Solo lo
pone a cero `pm2 reset <app>`. El guardián llegó a 2954 reinicios con el techo
de RAM 9 MB por debajo de su propio consumo, y cuando se subió el techo el aviso
habría seguido saliendo igual, porque 2954 es historia. Un aviso que no se apaga
al arreglar la causa se acaba ignorando justo el día que dice la verdad. Así que
`npm run estado` mira el **ritmo**: cuánto ha subido desde la última vez que se
miró, guardado en `data/estadoReinicios.json`. Callado si no sube.

## La RAM: lo que no hacía nada

Lo pidió el dueño (18 oct): menos RAM sin perder calidad. Nada de esto toca lo
que se manda: son los mismos vídeos, gifs y fotos, byte a byte.

- **La generación joven de V8**, en las `NODE_OPTIONS` del ecosystem. Node la
  deja crecer hasta 32 MB y no la devuelve. Va a 16 en el bot
  (`--max-semi-space-size=8`) y a 4 en el guardián (`=2`). El bot no baja de
  16: a 8, leer un JSON de 20.000 personas tardó un 45 % más.
- **Un hilo de fondo para V8** (`--v8-pool-size=1`) en vez de cuatro, que en un
  core no van en paralelo con nada.
- **`MALLOC_ARENA_MAX=2`**: malloc deja de quedarse memoria por cada hilo.
- **La despensa, en disco** (ver «Las acciones por dentro»): en memoria queda
  la miniatura y el gif se lee del disco al mandarlo.

Medido en un core, como la VPS, con 20.000 mensajes por el manejador: el bot
pasa de ~144 MB a ~129 sin perder velocidad, y el guardián arranca con 88 en
vez de 104. En marcha llegó a 138, y sin tope la generación joven crece ella
sola hasta 32 MB. La despensa son hasta 24 MB más. `npm run update` lo
aplica solo, porque reinicia pasando el ecosystem. La capa 127 arranca Node
con esas opciones y mide lo que hace, y la 43 vigila que la despensa no vuelva
a la RAM.

---

## El ritmo: nada sale en ráfaga

El número anterior se iba a revisión cada poco. Desde el cambio, cada socket
nuevo pasa por `ponerRitmo` (`src/utils/ritmo.js`): mensajes, borrados y
stickers (todo es `sendMessage`), expulsiones, solicitudes de entrada y
consultas de número salen con un hueco mínimo y algo de azar desde la anterior
del mismo tipo. Consultar si un número tiene WhatsApp lleva además un tope de
150 al día (lo usan la purga por número y `!pfp` con número; eran 60 y el dueño
lo subió el 18 oct). Si una purga llega al tope, lo dice en una sola línea con
cuántos números se han quedado sin comprobar. Mirar perfiles ajenos (foto, info, si es
empresa) y pedir la metadata de los grupos también va espaciado, y el escaneo
de cuentas de empresa va de una en una. Las solicitudes de entrada se
sondean cada seis minutos. Las reconexiones nunca bajan de cinco
segundos.

No cambia qué hace ningún comando, solo cuándo. Se espacian los arranques, no
se espera a que terminen: un envío colgado no deja mudo al bot. El visto y el
«en línea» quedan fuera a propósito: el dueño los quiere como estaban. La capa
123 lo vigila.

**La cola de salida es el cuello de botella del bot** (medido el 5 nov). La CPU
sobra: un mensaje normal cuesta 0,2 ms y un comando 3,4 ms. Lo que limita es
`sendMessage`: sale de uno en uno con 600 ms más hasta 500 de azar, unos 70
envíos por minuto para todos los grupos juntos. El hueco **no se baja** sin
el dueño: es lo que protege al número. Lo que se cambió es el orden
(`crearCola`):

- Los borrados de moderación pasan delante de todo. Antes, uno esperaba 8,8 s
  detrás de doce respuestas de otro grupo.
- El resto sale por turnos entre chats, y en orden dentro de cada uno.

- Las ediciones (el «⏳ sigo con ello…» de `utils/progreso.js`) salen las
  últimas, y ese aviso no pide otra edición mientras una espera turno.

El bot apunta cuánto espera cada envío y lo vuelca cada diez minutos en
`data/colaSalida.json`. `npm run estado` lo enseña: envíos (de 24 h, o desde
el arranque si fue antes), espera media y peor, cuántos pasaron de 5 s, el
peor borrado y la hora punta. Avisa si más del 5 % pasa de 5 s. Capa 147.

**Lo que se pregunta a WhatsApp de fondo** (5 nov, medido con 20 grupos y una
hora de repasos): eran 282 consultas por hora sin que nadie hiciera nada.

- **Fichas de grupo: de 80 a 0.** El repaso de cada seis minutos (admin del
  dueño, lista negra) releía la ficha de cada grupo en cuanto pasaba de diez
  minutos. Ahora usa la que hay en caché (`metaDelRepaso`): cada entrada,
  salida o cambio de admin la tira, la lista entera se relee cada media hora
  y, al reconectar, si tiene más de cinco minutos.
- **Solicitudes de entrada: espaciadas.** Se siguen mirando en cada vuelta los
  grupos que piden aprobación (hace falta para saber quién entró por la cola),
  pero con 1 a 3 s entre grupo y grupo, no las veinte en el mismo segundo. Y
  si una reconexión lanza otro repaso mientras sigue el anterior, se espera.
  Los grupos sin aprobación no se pueden saltar con la ficha: el `forbidden`
  que devuelven es lo que le dice al anti-admin que un alta fue a dedo
  (`colaConocida`).
- **Baileys ya no pregunta en cada envío.** Con la ficha caducada, Baileys
  pedía `groupMetadata` por su cuenta en cada mensaje a ese grupo, sin hueco
  ni caché. Ahora se relee una vez por la caché (`metaFrescaParaBaileys`) y
  solo se le da fresca; si falla, pregunta él como antes.

Capas 78 y 148.

## La versión de WhatsApp Web

Al conectar, el bot (y el guardián) se presentan con una versión de WhatsApp
Web, y WhatsApp **cierra la conexión a las viejas** con un 405. Hasta el 19 oct
se presentaban con la que trae Baileys y publica en GitHub (2.3000.1043857760),
cuando WhatsApp Web iba ya por la 1050789799.

Ahora se le pregunta a WhatsApp Web (su `sw.js` lleva la revisión) y a GitHub
a la vez, y se usa la más nueva (`src/utils/versionWA.js`). Si WhatsApp cierra
con un 405 («cliente demasiado viejo»), el bot la vuelve a preguntar antes de
reconectar. Y el motivo de cada cierre sale en el log, una vez por motivo. La
capa 129 lo vigila.

## La batería de comandos (capa 131)

Revisión a fondo del 20 oct, que pidió el dueño. Cada comando del registro pasa
por el manejador de verdad con quince mensajes raros: sin nada detrás, con
texto, con números negativos o enormes, mencionando a otro, a sí mismo o al
bot, citando un mensaje o una foto, con letras de adorno y con un texto
larguísimo. Como miembro y como dueño, unos 9.000 mensajes en una copia
aparte y sin red, en unos 25 segundos. Sale en rojo si algo revienta, aunque
el reparto se lo trague y conteste «Eso ha petado»; si algo se cuelga; si una
respuesta lleva `undefined`, `NaN` o un `%A` sin sustituir; si un @número sale
sin su mención; o si un asterisco o un guion bajo se quedan sin pareja.

Y prueba lo que solo se ve con prisa, cuando llegan varios mensajes a la vez:

- **`!apostar` con otro comando de dinero.** Leía el saldo al empezar y lo
  movía al final, con esperas por medio. Con 650, `!dar 400` y `!apostar` a la
  vez dejaron −98, por debajo del suelo de 150. Ahora lo que se arriesga se
  cobra al sentarse, de golpe y antes del dado (`spendAura`). Si ya no llega,
  no se juega.
- **Cinco `!duel` a la vez** lanzaban cuatro duelos, y el último pisaba a los
  demás. Se vuelve a mirar si hay uno pendiente justo antes de apuntarlo.
- **Cinco `!tt` a la vez** hacían cuatro cobros y cuatro descargas. El turno de
  cada persona se coge antes de cobrar y se suelta si no llega a usarse.

Lo encontró una simulación de conversación con cuatro personas y miles de
comandos de dinero cruzados. Las mismas pruebas, con el código de antes, salen
en rojo.

Y en la segunda pasada, un hueco en el propio arreglo de `!apostar`: si algo
reventaba entre cobrar al sentarse y pagar, lo apostado no volvía (700 de
1.000). Ahora se devuelve, y la capa 131 lo prueba rompiendo el pago a
propósito.

## La velocidad que da la VPS: yt-dlp

Medido en un núcleo (20 oct). Lo que más pesa en `!tt`, `!ig`, `!x` y `!pin`
fuera de la red es yt-dlp, y hay dos cosas que dependen de nosotros:

- **Cuál se instala.** Solo arrancar (`--version`) cuesta 0,15 s el de pipx,
  0,55 s la zipapp y **1 s el binario autónomo** (`yt-dlp_linux`), que
  descomprime Python entero en cada llamada. Se paga en cada vídeo, y en la
  VPS varias veces más. El bot mira primero `~/.local/bin`, que es donde lo
  deja pipx; `setup.sh` ya instala con pipx (o la zipapp si no hay pipx), y
  `npm run estado` avisa si el que se usa es el autónomo.
- **Los trozos.** Lo que piden X y Pinterest suele ser HLS: decenas de trozos
  que se bajaban de uno en uno. Con `--concurrent-fragments 4`, un vídeo de 40
  trozos con 150 ms de latencia pasa de 7,97 s a 3,31 s, con el mismo fichero
  byte a byte. A un vídeo entero (TikTok) no le cambia nada.

Lo que NO se tocó, también medido: la caché de compilación de Node (el arranque
pasa de unos 600 ms a unos 595) y el formato de píxel del sticker animado
(`yuva420p` en vez de `rgba` gana un 7 % y pesa un 1 % más). La codificación
WebP es el 85 % del sticker animado y no baja sin bajar calidad. La capa 132
vigila lo de yt-dlp.

Y en la tercera pasada:

- **El sticker de una foto.** `compression_level` 4 en vez de 6. Es el
  esfuerzo del compresor, no la calidad, que la pone `-q:v`. En un núcleo pasa
  de 190-240 ms a 80-135 ms por foto, con el fichero un 2-3 % más grande. Si
  con el 4 no cabe en los 100 KB, se repite la misma calidad con el 6 antes de
  bajar un escalón: la calidad que sale es la de antes.
- **`npm run medir`.** Todo lo de arriba se midió en otra máquina, y los topes
  del bot (45 s por sticker animado, 10 s de vídeo como mucho; desde el 25 nov,
  20 s con los mismos 240 fotogramas) se pusieron con esos números. Esto mide en la VPS el núcleo, un sticker de una foto y uno
  animado (con el peor caso contra el tope), el arranque de yt-dlp y cuál es,
  lo que tarda en cargar el bot, el disco y el «steal», que es lo que se queda
  el hipervisor. Tarda un minuto, no toca `data/` y no sale a internet. Lo que
  diga en la VPS es lo que manda para ajustar esos topes. La capa 133 vigila
  las dos cosas.

### La VPS, medida en la VPS (21 oct)

Lo que dijo `npm run medir` en la máquina del bot, con el bot corriendo:

| | la VPS | la de referencia |
|---|---|---|
| núcleos que ve Node | 2 (AMD EPYC 7742) | — |
| bucle de prueba | 409 ms (×1,4) | 300 ms |
| sticker de una foto | 265 ms | 120 ms |
| sticker animado, por fotograma | 32,4 ms (*) | 12,7 ms (*) |
| vídeo de 10 s, una pasada | 7,8 s, contra el tope de 45 s | — |
| arrancar yt-dlp (pipx) | 495 ms | 150 ms |
| cargar el bot | 1,4 s | 0,55 s |
| disco | 53 MB/s, 32 GB libres | — |
| steal | **35 %** | 0 % |

(*) Medido con el nivel de compresión 2. El bot usa el 4 desde el 27 nov, que
cuesta 1,8 veces más (22 ms en la de referencia; unos 58 en la VPS, 14 s el
sticker más largo). `npm run medir` ya mide con el 4 desde el 24 dic. El 2
tarda la mitad, pero sale un 5-8 % más pesado y con peor imagen, así que no.

Lo que se hizo con eso:

- **ffmpeg, una plaza y no dos.** Los dos núcleos son los dos hilos de un mismo
  núcleo, y encima frenado: es la instancia gratuita de AMD de Oracle, 1/8 de
  OCPU, y el hipervisor se queda el 35 % del tiempo en cuanto hay trabajo
  seguido. La cuenta de plazas daba 2 por ver dos núcleos, y dos ffmpeg
  repartiéndose el mismo núcleo solo hacen esperar al primero el doble. Ahora
  se cuentan núcleos de verdad: con uno o dos hilos, una plaza; con cuatro o
  más, dos. `npm run medir` lo prueba en la máquina («dos a la vez») y, si dice
  otra cosa, `FFMPEG_PLAZAS` en el `.env` manda. La capa 45 lo vigila.
- **Los topes se quedan.** El peor sticker animado (10 s) es 7,8 s por pasada,
  y el tope de 45 s es por pasada: casi seis veces de margen. (Desde el 25 nov
  el más largo es de 20 s, con los mismos 240 fotogramas: ver «Hasta 20 s».) El arranque de
  yt-dlp ya es el rápido (pipx) y se lanza una vez por vídeo: no hay llamadas
  que juntar.
- **Lo que no arregla el código es el steal.** Un tercio del tiempo de CPU se
  lo queda Oracle, y con trabajo seguido todo va más lento de lo que dice el
  núcleo. La salida de verdad es otra máquina: la Ampere A1 del mismo plan
  gratuito (ARM, hasta 4 OCPU y 24 GB) no tiene ese freno. Es una mudanza
  (`data/`, `.env`, la sesión) y la decide el dueño.

## Cuando WhatsApp no deja entrar: 402, 403, 406

El 19 oct el bot se quedó en bucle: abría la conexión cada doce segundos, sin
QR, sin código y sin un error. Se sospechó de la versión, pero con la versión
al día el log dijo el motivo de verdad: `403 Connection Failure`. WhatsApp ya
no aceptaba la sesión guardada en `data/auth`, y el bot reintentaba para
siempre, porque todo lo que no era un 401 se tomaba por un corte de red. Y con
`--codigo` no salía ningún código, porque con una sesión guardada no se pide.

Con estos tres códigos el bot se para, como con los 401 seguidos: deja
`data/parado.json`, que `npm run estado` canta en rojo, y dice qué ha pasado,
con las palabras de WhatsApp si las manda, y qué hacer
(`src/utils/rechazoWA.js`). Y los dos salen con 78, que pm2 tiene en
`stop_exit_codes`: los deja **parados**. El bot no lo hacía hasta el 25 oct:
«dejo de reintentar» dejaba el proceso vacío, Node salía con 0 y pm2 lo
relevantaba contra la misma cuenta rechazada, un 403 cada doce segundos y
1.579 reinicios en 42 h. Ahora todas sus paradas a propósito (cuenta
rechazada, sesión cerrada, QR o códigos sin usar, `--codigo` mal escrito)
pasan por `pararElProceso`. Capa 140.

| código | qué es | qué hacer |
|---|---|---|
| 402 | bloqueo por un tiempo; dice por qué y cuánto queda | esperar y `pm2 restart bot`, sin volver a vincular |
| 403 | la sesión guardada ya no vale: el número se registró en otro teléfono, se reinstaló WhatsApp o bloquearon la cuenta | mirar el teléfono; si va normal, apartar `data/auth` y vincular otra vez |
| 406 | sesión cerrada sin motivo; WhatsApp Web lo llama cuenta bloqueada | lo mismo que con el 403 |

Qué es cada código sale de whatsmeow, que lo sacó de WhatsApp Web. La sesión
vieja se aparta con `mv`, no se borra. Y con `--codigo` y una sesión guardada,
el bot ahora avisa de que no pide código. La capa 130 lo vigila.

## Un número nuevo no pregunta en masa

Dos números del bot cayeron en revisión de WhatsApp en pocos días, el segundo
en menos de dieciséis horas (30 oct). Lo que el bot hacía con un número recién
vinculado se parecía a un raspador:

- **La precisión del anti-empresa** pedía el perfil de empresa de TODAS las
  vetadas seguidas, unas 630, a los diez minutos de conectar. Ahora mira una
  muestra de 5 al día (30 hasta el 9 nov y 10 hasta el 22 dic), con 20-40 s entre una y otra, empieza a las dos horas,
  y no mide nada hasta que el número lleva **siete días** vinculado
  (`desde` en `data/numeroBot.json`, que se conserva mientras el número sea
  el mismo). La precisión sale de las fichas de los últimos 30 días.
- **A quien escribe** se le pedía el perfil en su primer mensaje tras cada
  reinicio, aunque ya constara como cuenta normal: lo de «ya mirado» vivía en
  memoria. Ahora una cuenta normal queda apuntada en disco (`normal` en
  nickStore) y no se vuelve a preguntar en siete días. Quien se pase a
  Business se delata igual en su primer mensaje, por el nombre verificado.
- **El repaso de la lista negra** echa como mucho tres por vuelta.

No se añade nada que pregunte a WhatsApp por muchas cuentas seguidas sin
muestra, sin pausa y sin esperar a que el número tenga días. Capa 144.

**Con el mismo cupo, quien escribe primero** (8 nov). El dueño: «tarda en
detectar cuentas Business; muchas llegan a hacer spam y a veces ni las detecta
después». Con el número en rodaje caben 10 consultas de empresa por hora, y
las entradas al grupo se las comían antes de que escribiera nadie. Los topes
**no suben**; cambia el reparto:

- Lo de fondo (las entradas y sus reintentos, la precisión, `!scan`, el veto
  que se revisa al volver) va con la marca `FONDO` de `utils/ritmo.js`: sale
  detrás de quien escribe y solo gasta el 60 % de cada tope. El 40 % queda
  para comprobar a quien escribe.
- **La repesca**: quien escribió y no se pudo comprobar (tope gastado, la
  consulta no contestó) queda apuntado y se mira después en segundo plano, una
  consulta cada tres minutos como mucho, dentro del mismo tope. Antes solo se
  reintentaba con su siguiente mensaje, y el spammer suelta lo suyo y se calla.
- **Su spam se va con ella**: al echar a una cuenta Business se borran sus
  mensajes de la última media hora en ese grupo (diez como mucho), con las
  claves del historial del grupo.
- `npm run estado` dice cuántas veces se llegó a un tope en 24 h.

El plazo de la consulta cuenta también la espera en la cola: con 8 s, una que
esperaba turno vencía, salía «no se sabe» y se hacía igual después. Ahora son
30 s para quien escribe y 120 para lo de fondo. Capa 150.

**Al entrar, en lote y sin el cupo de perfiles** (9 nov). El dueño: «no mola
que ya no banee antes de que escriban». Con el cupo de perfiles bajado, al
entrar casi no se miraba a nadie. `utils/empresaLote.js` usa la consulta con la
que los clientes de WhatsApp enseñan el nombre de empresa de un contacto: usync
con `business` › `verified_name` (formato de whatsmeow, `GetUserInfo`: modo
`full`, contexto `background`, JID de teléfono). Ese certificado solo lo tiene
una cuenta Business, el mismo que viaja en sus mensajes. Junta a los que entran
en tres segundos y pregunta por hasta veinte de una vez, con su propio tope:
8 consultas por hora y 40 al día (12 y 80 hasta el 22 dic), la mitad en rodaje. Lo que no cabe espera y
sale en la siguiente. Business → fuera y a la lista negra antes de escribir;
«sin nombre» → no se gasta el perfil al entrar, lo mira la guarda de mensajes
si escribe; «no se sabe» → el camino de antes. `npm run estado` dice cuántos
revisó, cuántos eran Business y si a alguno se le escapó (el perfil lo vio
después). **Las solicitudes no se filtran**: el dueño prefiere aceptar y vetar
de por vida a rechazar a quien solo lo parezca. Capa 152.

**Y una red debajo** (1 nov). El ritmo (`utils/ritmo.js`) solo espaciaba: con
dos segundos entre consultas caben mil ochocientas en una hora. Ahora:

- Mirar perfiles ajenos tiene **tope por hora y por día**: información de
  empresa 10/h y 60/día, foto 15/h y 100/día, estado 8/h y 40/día. Da igual
  qué función nueva se escriba mañana: el socket no deja pasar más, y quien
  llama trata el tope como «no se sabe» (nunca echa a nadie por eso).
- **Bajaron el 9 nov.** Eran 40/250, 60/400 y 30/150, y esas cifras eran
  las de rodaje. Un número aguantó sus siete días de rodaje con ellas; el 8
  acabó el rodaje, todo se multiplicó por cuatro (y a la vez empezaron la
  precisión y el barrido de fotos) y el 9 estaba en revisión, con el cupo
  gastado entero cada día (8.790 intentos frenados en 24 h). Lo que aguantó
  es ahora lo normal. Cuando el cupo está gastado, a quien escribe no se le
  reintenta con cada mensaje: espera en la repesca.
- **Rodaje**: los siete primeros días de un número (`utils/numeroBot.js`, con
  el `desde` de `data/numeroBot.json`) los topes bajan a la mitad, y
  además expulsar y aceptar solicitudes van a 30 personas por hora y la
  consulta de números a 50 al día. El tope de expulsiones cuenta personas,
  no peticiones.
- *!scan* y *!antiempresa scan* no vuelven a preguntar por quien ya consta
  como cuenta normal esta semana, ni la entrada al grupo tampoco, y *!scan*
  dice a cuántos no pudo mirar en vez de darlos por limpios.
- Las purgas echan en tandas de cinco, no a todos en una sola petición.

**Lo que nadie ha pedido tiene su propio tope** (22 dic). El dueño, al pausar
el aura: «Baja solo las consultas que el bot hace por su cuenta. No toques las
que pide una persona». Los topes de arriba siguen siendo el techo; dentro, lo
que el bot mira solo lleva la marca `PROPIA` (`{ propia: true }` en
`fetchPfpUrl` y `businessEvidence`) y no pasa de esto:

| Qué mira solo | Antes, como mucho | Ahora | Número en rodaje |
|---|---|---|---|
| Fotos de quien escribe o entra (índice) | 7/h, 50/día | 3/h, 20/día | 2/h, 10/día |
| Foto de quien entra, con el anti-fake encendido | 15/h, 100/día | 6/h, 40/día entre esto y el índice | 4/h, 20/día |
| Perfil de empresa de quien escribe | 10/h, 60/día | 5/h, 30/día | 3/h, 15/día |
| Perfil de empresa de fondo (entradas, repesca, precisión, vetos) | 6/h, 36/día | 3/h, 18/día | 1/h, 9/día |
| En lote al entrar (hasta 20 personas por consulta) | 12/h, 80/día | 8/h, 40/día | 4/h, 20/día |

- **Lo gastado sale del disco** (`utils/consumo.js`). Los topes de siempre viven
  en memoria y por socket, así que cada reconexión los ponía a cero y el bot
  miraba más de lo que dicen las cifras. Los propios son del módulo y al
  arrancar siguen donde iban ese día; la ventana de la hora sí empieza de nuevo.
- **Una consulta, no tres.** Con una foto privada se probaban otras formas del
  número y la miniatura: por su cuenta, el bot pregunta una vez. Con `!pfp` se
  sigue probando todo.
- **La misma foto, cada siete días** (eran tres), y quien acaba de pasar por el
  anti-fake al entrar no vuelve a pasar por el índice.
- **Con el cupo gastado no se insiste**: el índice suelta su cola diez minutos
  sin dar a nadie por mirado, y a quien entra no se le reintenta a los 5 y 30 s.
- Lo que se pierde: una foto repetida o una cuenta falsa se ven más tarde, y una
  cuenta Business cuyo nombre no viaje en sus mensajes ni salga en el lote
  puede tardar hasta la repesca. La que se delata en su mensaje cae igual.

`npm run estado` separa los avisos: lo que no cupo de lo que pide la gente (es
lo que se nota) y lo que el bot dejó de mirar por su cuenta. Capa 192.

El guardián ya no se reinicia por una promesa suelta de Baileys (la anota y
sigue, como el bot): cada reinicio era otra conexión a WhatsApp con su
número. Y `npm run estado` dice si pm2 deja parado al bot tras una parada a
propósito o lo sigue levantando (si le falta el 78 en `stop_exit_codes`, da
el arreglo). Capa 145.

## Si la cuenta del guardián le quita el admin al dueño

El guardián nunca le quita el admin a un dueño por su cuenta. Si su número lo
hace, es alguien usando ese móvil (el dueño lo probó así el 2 nov y no se
revertía: al guardián se le trataba como de confianza, igual que al bot). Ahora
el guardián se lo devuelve al dueño, y el bot también si es admin, sin castigar
a la cuenta del guardián, que es la defensa del grupo. Para que funcione, el
guardián tiene que estar vinculado y ser admin en ese grupo. Capas 118 y 145.

## Al tier dueño, el admin de vuelta al momento

A uno de sus números se le devolvía al instante, a otro tardaba un poco y a otro,
varios minutos. El dueño (9 nov): «todo debe ser instantáneo». Al bot lo repone el guardián
nada más llegar el aviso; a los números del dueño, no:

- si se lo quitaba otro número del tier dueño, o el aviso llegaba sin autor,
  el evento no hacía nada y esperaba al repaso, que pasa cada 6 minutos;
- antes de devolverlo se releía la ficha del grupo, una consulta con turno;
- la devolución esperaba su hueco detrás de cualquier expulsión en curso.

Ahora el bot lo pide lo primero del evento, con la ficha que ya tenía
(`reponerDueñosYa` en `bot.js`), lo haya quitado quien lo haya quitado. Va con
`URGENTE` (`utils/ritmo.js`): no hace cola, pero sigue contando para el tope.
Si lo quitó alguien de fuera, el castigo y el aviso siguen como siempre; entre
números del tier dueño se devuelve callado. Con el bot fuera, el guardián
también lo devuelve cuando lo quitó un número de confianza o el aviso no dice
quién. Capa 155.

## Enlaces pegados a pelo

El antilink solo veía un enlace si llevaba `https://`, `www.` o era de un
dominio de invitación. El spam de números ajenos llega sin nada de eso
(«Anastasya.openinapp.link/…», `bit.ly/…`, `linktr.ee/…`) y se colaba (dueño,
3 nov). Ahora `src/utils/antilink.js` también cuenta:

- un dominio **con ruta** (`algo.tld/loquesea`), con cualquier terminación;
- un dominio **sin ruta** solo si termina en algo que casi solo usa el spam
  (`TLD_SPAM`: `.link`, `.xyz`, `.click`, `.icu`…).

Nombrar una web en una frase («lo vi en google.com»), un correo, un fichero
(`foto.jpg`), un número con barra o una fecha («12.oct/2026») no cuenta: un
falso positivo es un kick. Tampoco decir tu Instagram sin @ («maria.love»,
«dani.club»): por eso `TLD_SPAM` no lleva `.love`, `.club`, `.vip`, `.top`,
`.store`… (la primera versión sí, y se quitó el 5 nov). Una terminación nueva
entra solo si nadie la usa de nombre de usuario. Capa 8.

## Todos los números del dueño, también los que casi no escriben

En los grupos de ahora la gente llega por su @lid, y el bot solo sabía el de un
número del dueño si alguna vez lo había visto con el teléfono al lado. Los que
el dueño casi no usa eran un @lid cualquiera: ni el repaso de admin ni el
revert los reconocían (dueño, 2 nov: «no le da el admin automáticamente a mis
otros números»). Al conectar, antes del primer repaso, el bot le pregunta a
su sesión por el @lid de cada número de `OWNER_NUMBER` y `CO_OWNERS`
(`aprenderLidsDeDueños` en `utils/wa.js`). Baileys contesta con lo que ya tiene
guardado y solo consulta a WhatsApp los que no sabe: un puñado, una vez, y un
número que no sale no se vuelve a preguntar en 24 horas. Los escribe en
`data/lidsDuenos.json`, que también lee el guardián. En el log sale «dueños: N de M números con su @lid».

El privado «Te han quitado el admin y no he podido devolvértelo» ya no sale al
momento con la ficha del evento: espera 20 segundos, relee el grupo y calla si
el dueño ya tiene el admin (se lo devolvió el guardián o el bot). Si el bot es
admin, se lo devuelve él y solo avisa si WhatsApp se lo rechaza. Varias
degradaciones del mismo grupo dan un privado, y como mucho uno cada diez
minutos por grupo (antes llegaron tres iguales en el mismo minuto). Capa 146.

## La lista negra con el bot fuera

El veto se miraba solo al entrar, y el aviso de entrada llega una vez: quien
entró mientras el bot estaba caído o en revisión se quedaba dentro para
siempre (dueño, 25 oct). Ahora el repaso que corre al conectar y cada seis
minutos, el mismo que le devuelve el admin al dueño, pasa a los miembros de
cada grupo donde el bot es admin por el filtro de la entrada
(`echarVetadosDentro` en `bot.js`): fuera, en silencio, salvo el bot, el
tier dueño y los admins. Capa 141.

## Qué protección falla, grupo a grupo

`npm run estado` (9 nov) dice en qué grupos el bot no es admin (ahí no borra,
no echa ni veta nada), dónde está apagado el anti-empresa (viene apagado en
cada grupo nuevo: `!antiempresa on`), el antilink o el propio bot. Sale del
panel que el bot escribe en cada repaso (`data/panelGrupos.json`), sin
preguntar nada a WhatsApp. Capa 154.

## El guardián

**El respaldo del tier dueño** (16 nov). Con el bot en línea y admin, lo que
toca al dueño es trabajo del bot, y el guardián antes ni miraba. Pero el bot
puede estar conectado y no poder (en soporte, con el tope de acciones gastado,
con la conexión medio colgada), y entonces lo dejaba para dentro de una hora.
Ahora, si el aviso toca al tier dueño (le quitan el admin o lo echan), el
guardián le da 3 s al bot (`ESPERA_RESPALDO`), vuelve a leer el grupo y, a
quien le siga faltando el admin o no haya vuelto, se lo devuelve él. No
castiga a nadie de respaldo: eso es del bot. La capa 176 pasa 19 casos con
los avisos con la forma de Baileys rc14.

**Al instante** (16 nov, «toca el techo»). Cuando le quitan el admin al bot,
el guardián lo asciende con lo que trae el aviso (su @lid y su teléfono), sin
leer antes la ficha del grupo. Con el bot caído hace lo mismo con el tier
dueño: le devuelve el admin, o lo mete de vuelta si lo echaron, nada más
llegar el aviso; la ficha se lee a la vez, solo para el castigo, que sale en
paralelo con la devolución. Las tres guardas comparten una sola lectura de la
ficha por aviso, y lo que se relee tras una espera se lee de nuevo.

**Si se queda sin memoria, se despide antes** (8 nov). En la VPS el cuaderno
(`data/guardianVidas.json`) tenía seis «arranca» seguidos, uno cada dos horas y
pico, sin un final en medio: 31 reinicios en 59 h. Lo único que mata así a Node
es el montón lleno (el guardián va con `--max-old-space-size=96`), y abortar
en seco puede pillarle escribiendo las claves de la sesión. Ahora mide su
memoria cada minuto (`data/guardianMemoria.json`) y, al 85 % del límite,
apunta «memoria al límite», cierra la conexión y sale con 1: pm2 lo levanta a
los cinco segundos, limpio. `npm run estado` cuenta las muertes sin rastro,
los reinicios por memoria y cuánto crece el montón por hora. Si crece sin
parar, es una fuga y se busca con esas cifras; el límite no se sube a ciegas.
Capa 151.

**Vincular el guardián se pide a mano, y esto le pasó a una persona.** Con la
sesión cerrada y pm2 reiniciándolo en bucle, cada arranque pedía código de
vinculación: al co-owner le llegaron en ráfaga al móvil sin haber pedido
ninguno. El tope de tres códigos existía, pero es **por proceso**, y cada
reinicio lo ponía a cero.

Ahora el guardián no pide nada si nadie lo ha pedido. Con el móvil ya abierto en
«Vincular con el número de teléfono»:

```
touch data/vincularGuardian
pm2 start ecosystem.config.js --only guardian
pm2 logs guardian
```

Pide **un** código y borra el fichero. Si nadie lo escribe, el siguiente arranque
no manda otro: hay que volver a pedirlo. Sin el fichero, dice qué falta y sale
con 78, o sea que pm2 lo deja parado. Un bucle ya no puede spamear a nadie,
porque un bucle no crea ficheros. La capa 51 lo comprueba.

**A quién protege** (25 oct). Al bot, devolviéndole el admin, y al tier dueño:
todos los números de `OWNER_NUMBER` (separados por comas) y de `CO_OWNERS`. Si
un aviso de WhatsApp trae al dueño solo por su @lid, vale el que el bot ya
apuntó en `data/ownerJids.json`. Al conectar, el log los nombra todos, con el
prefijo y las cuatro últimas cifras: `guardián en línea. Repongo el admin del
bot (…) y al tier dueño: +34···1234, +34···5678`. Si falta uno, falta en el
`.env`. Capa 139.

Y reiniciar **no arregla una sesión cerrada**. Cuando la del guardián se cierra
desde el teléfono, WhatsApp contesta 401 y no hay nada que el proceso pueda
hacer: hay que borrar `data/authGuardian` y volver a vincular, a mano. Salía con
código 1, pm2 lo levantaba, volvía el 401, y vuelta: 1223 reinicios en siete
horas. Ahora sale con 78 y `ecosystem.config.js` lleva `stop_exit_codes: [78]`,
así que pm2 lo deja **parado**. Un guardián parado se ve, y uno reiniciándose cada
veinte segundos parece que funciona.

Y el contador sigue sin decir **por qué**. Peor: la comprobación que había para
avisar de un techo apretado **no saltó nunca**, porque pm2 devuelve
`max_memory_restart` en bytes y el código se quedaba con los dígitos tal cual, o
sea que comparaba 111 MB contra 209715200. Estuvo muda exactamente durante los
reinicios que existía para cazar.

Así que ahora el guardián deja escrito él mismo cuándo nace y cómo muere, en
`data/guardianVidas.json` (las últimas 20 vidas, con la RSS de cada final). Son
cinco finales y se distinguen entre sí:

| final | qué fue |
|---|---|
| `SIGTERM` con la RAM cerca del techo | lo mató pm2 por memoria |
| `SIGTERM` con la RAM baja | un despliegue o un `pm2 restart` |
| excepción sin capturar | un fallo de verdad, con su línea |
| sesión cerrada desde el teléfono | hay que volver a vincular |
| cuenta rechazada por WhatsApp (402, 403, 406) | mirar el teléfono del guardián |

Un proceso al que pm2 mata por memoria **no escribe ni un error**: se lee igual
que un reinicio limpio, y por eso hacía falta que lo apuntara el propio proceso.
`npm run estado` lo lee y lo dice. La capa 48 lo prueba ejecutando `estado` con
un pm2 de mentira, porque las dos guardas anteriores de esto fallaron callando.

## Los estados subidos al grupo

Los **estados subidos al grupo** dejan bitácora. El spam seguía saliendo a
diario y la sospecha era que el bot los borraba **solo para él**. En Baileys esa
diferencia es una condición sola: si la clave del borrado lleva el JID del grupo
y `fromMe: false`, sale como borrado de admin y lo quita para todos. Si no, sale
como borrado para uno mismo, sin error y con el mensaje intacto delante del
grupo. Probado con los nueve sobres vigilados, la clave se construye bien en los
nueve, y la capa 49 lo comprueba **ejecutando** el manejador y aplicando esa
misma condición a la clave que sale.

Lo que sí faltaba era saber por qué un estado no llega a borrarse. Hay cuatro
salidas y tres no dejaban rastro:

| salida | qué pasaba antes |
|---|---|
| quien lo sube es admin o tier dueño | se saltaba **en silencio** |
| el bot no es admin en ese momento | un warn y nada más |
| el sobre no se reconoce | cae como mensaje normal (`!diag` lo caza) |
| llega por `status@broadcast` | no se puede borrar desde ahí |

Ahora cada estado detectado apunta su final en `data/estadosVistos.json` y
`npm run estado` lo resume de las últimas 24 h. «Sigue saliendo» y «no se
detecta» se leían igual desde fuera y tienen arreglos opuestos.

**Y lo que no llega al manejador** (8 nov, «el bot no detecta a los que hacen
spam en los estados del grupo»). Las historias de grupo (Group Status,
anunciado el 29 oct) viajan al JID del grupo envueltas en
`groupStatusMessageV2`; con esa forma el bot las detecta, las borra como admin
y echa al autor (capa 49). Si en el grupo no pasa nada, la historia se pierde
antes, por uno de dos sitios que no dejaban rastro:

- **llega cifrada y Baileys no la abre**: entrega un aviso CIPHERTEXT vacío.
  Ahora se apunta en `data/gruposSinDescifrar.json`, sale en el log («mensaje
  de grupo sin descifrar») y en `npm run estado`. Baileys pide el reenvío a
  quien lo mandó, y si el reenvío se abre (llega con el mismo id) se marca
  como abierto: el estado solo avisa de los que no se abrieron ni así (21
  nov, capa 149);
- **no llega**: `npm run estado` dice «ninguna detectada en 24 h». Con una
  historia subida en ese rato, eso quiere decir que WhatsApp no se la entrega
  al bot.

**Y por su cabecera, aunque no se pueda abrir** (9 nov). `npm run estado` en
la VPS: 40 mensajes de grupo sin descifrar de cinco números y ninguna historia
detectada. La cabecera de un mensaje se lee antes de descifrarlo
(`utils/cabeceras.js`, desde `sock.ws.on('CB:message')`: solo atributos y
nombres de nodo, nunca contenido). Al enviar una historia de grupo el cliente
pone `<meta is_group_status="true" origin="group_status">`; si esa marca llega,
a los cinco segundos, si el mensaje no se ha abierto, se castiga igual que
una historia abierta (`castigarHistoriaCruda`): borrar, lista negra y fuera,
con las mismas exenciones y una sola vez. Y el log de «sin descifrar» enseña
la cabecera, para saber qué eran esos mensajes. Capa 153.

Hacerse pasar por un dispositivo de Apple al vincular no se ha hecho: cambia
la huella del número (más riesgo de revisión), obliga a volver a vincular y no
se sabe si cambia nada. Se decide con lo que digan esas dos líneas. Capa 149.

**Y abrirlas, y quitarlas con su marca** (13 nov, «el bot no está baneando la
peña que sube estados al grupo ni borrando los estados»). Lo que no se abre:

- **la clave está, con otro nombre.** Baileys guarda la clave de remitente de
  cada persona por grupo, persona y dispositivo, y la busca con las mismas
  tres. WhatsApp manda a la misma persona unas veces con su @lid y otras con
  su teléfono, y Baileys no traduce el nombre de las claves de grupo (sí el de
  las sesiones). `utils/rescateClaves.js` envuelve `decryptGroupMessage` del
  socket: si falla, prueba la otra forma (la que ya está en `lid-mapping`, sin
  preguntar a WhatsApp) y los grupos para los que esa persona repartió clave.
  Una clave equivocada no pasa la firma y Baileys solo guarda tras abrir, así
  que probar no cambia nada; si ninguna abre, sale el error de siempre;
- **la clave no está.** Pasa tras volver a vincular un número: nadie le ha
  repartido todavía su clave al dispositivo nuevo, y casi nadie contesta a
  los reintentos (Baileys #2884). Cada persona reparte su clave por un canal
  de uno a uno, y para abrirlo con el bot coge del servidor una clave de un
  solo uso del bot. WhatsApp sube 812; Baileys solo repone 5 cuando el
  servidor avisa, y con cientos de personas en los grupos se acaban en
  nada. `utils/clavesUnUso.js` cuenta las que quedan al conectar, cada tres
  horas y cuando el servidor avisa, y si bajan de 200 sube hasta 812 (como
  mucho una subida por hora). Y `scripts/parche-baileys-reintento.js` hace
  que el primer reintento ya lleve las claves del bot, como whatsmeow en este
  mismo caso (`skmsg` sin nada dirigido al dispositivo); Baileys solo las
  metía desde el segundo, al que casi nunca se llega. Lo aplica `npm run
  update`, y `npm run estado` avisa si falta.

**Nada de esto depende del teléfono del número** (dueño, 13 nov: «utilizo la
VPS precisamente para no depender de mi móvil»). Baileys sigue pidiéndole al
teléfono lo que no abre, como siempre, pero el bot no cuenta con ello ni le
dice al dueño que lo encienda. Capa 161.

**Conectado y sin recibir nada** (28 dic). El bot dejó de contestar tras una
reconexión, sin errores y con la sesión buena; antes, WhatsApp le cortaba cada
50 minutos justos con `500 Stream Errored (ack)`. Dos fallos de Baileys rc14:

- los estados llegan en un nodo `<status>` que no atiende nadie, así que no se
  confirma. El servidor lo repite en cada conexión y retiene lo que va detrás
  (Baileys #2858, arreglado en 7.0.1);
- la cola de lo que llegó sin conexión se entrega de cien en cien y rc14 pide
  una sola tanda: con más de cien, lo demás no llega, tampoco lo nuevo (#2954).

`utils/recepcionWA.js` pasa el `<status>` por el camino de un mensaje, con su
etiqueta (el acuse va con `class="status"`), y pide tandas hasta que el servidor
dice que la cola se acabó. No consulta nada. No se subió Baileys entero: cambia
el cifrado y los cerrojos, y hay cuatro parches propios encima. Un `<status>` de
grupo que se abre se modera como cualquier historia; si no se puede abrir, la
etiqueta sola no castiga a nadie, porque también puede traer una reacción. En el
log, el corte dice qué quedó sin confirmar (`class=… type=…`). Capa 199.

`npm run update` corre la versión de `actualizar.sh` de antes de bajar la
nueva (ver `main()`), así que un parche nombrado a mano no entraba hasta la
actualización siguiente: el del reintento se quedó fuera la primera vez. Desde
el 14 nov se aplican con comodín (`scripts/parche-baileys-*.js`), y un parche
nuevo entra a la primera.

## Las muertes mudas del guardián (14 nov)

`npm run estado`: «el guardián murió 16 veces sin poder decir nada», con el
montón en 36 MB de 102 y `dmesg` limpio (el sistema no mató nada). La causa:
al caerse la conexión con WhatsApp, la reconexión se programaba con un reloj
con `unref`, el socket ya estaba cerrado y el resto de relojes también
llevaban `unref`. Sin nada pendiente, Node salía solo con código 0, sin pasar
por ningún manejador, y pm2 lo levantaba a los cinco segundos. La reconexión
ya no lleva `unref`, y cualquier salida sin motivo apuntado deja «salida sin
aviso» en el cuaderno. Capa 162.

La cabecera se lee también por `status@broadcast`, y con todos los atributos
de cada nodo (un `<unavailable type="…">` dice por qué no se manda). Marca de
historia es `group_status` en la cabecera, nada más; por `status@broadcast`
cuenta si nombra un grupo del bot. `isGroupStatus` sin cita es la marca, y con
cita sigue siendo pista: quien responde a una historia no la ha subido.

El borrado de una historia sale dos veces: el de admin de siempre y el mismo
con `<meta is_group_status="true">`, que es como la manda quien la sube (el
segundo por `relayMessage`, con su ritmo). Capa 159.

## El spam de texto

Lo pidió el dueño (17 oct): 5 mensajes iguales del mismo número en menos de 10
segundos. Eran más de 10 y no saltaba nunca, porque nadie pega once veces lo
mismo en diez segundos: el dueño lo bajó a 5 el 18 oct. Cuando hay ráfaga y el
bot no puede actuar (sin admin, sin metadata del grupo), lo dice en el log.

- **La primera vez** el bot cierra el grupo (solo escriben los admins) y después
  avisa, con *Aviso 1 de 2* en negrita: el spam está prohibido, y una frase de
  `AVISO_SPAM` contra su sentido del humor. El grupo **se abre solo a los 20
  segundos** (dueño, 18 oct), salvo que alguien ya lo haya abierto. Si ya
  estaba cerrado antes del spam, lo cerró un admin y el bot no lo toca. La
  reapertura se apunta en disco y se retoma al reconectar.
- **La segunda**, ban: lista negra, que es global, y fuera del grupo. El aviso
  le usa de ejemplo con `BAN_SPAM` y sale **antes de echarle**, como `!kick`
  (dueño, 13 dic: que lo vea él y lo vean los demás). Si no se le puede
  echar, el bot borra su aviso y el porqué sale en `npm run estado` (dueño,
  15 dic: el «No he podido echar» de antes «está ridiculizando al bot»).

- **Los admins no se libran** (18 oct), al revés que en el resto de la
  moderación automática: el mismo aviso, pero a la segunda **pierden el admin**
  en vez del ban, y se quedan en el grupo de ejemplo con `ADMIN_SPAM`. Al
  creador del grupo no se le puede quitar: si falla, no se anuncia nada.

- **Es individual** (dueño, 18 oct): solo cuenta lo que pega cada persona.
  Que varias peguen el mismo copy una vez cada una no salta. Se probó una
  regla de «cadena» para eso y el dueño la quitó.

«Iguales» son **las mismas letras y números** (18 oct): no cuentan las
mayúsculas, los espacios, las tildes, los emojis, los signos, el formato de
WhatsApp, los caracteres invisibles, las letras de adorno (𝓱𝓸𝓵𝓪) ni las
letras o sílabas repetidas («holaaaa», «jajajaja»). Antes bastaba con cambiar
un emoji para que cinco copias fueran cinco mensajes distintos. Los números sí
cuentan: una mención es un número, y sin ellos «!aura @uno» y «!aura @otro»
eran el mismo mensaje. Un mensaje solo de emojis se compara entero. Solo cuenta el texto: stickers,
fotos y vídeos tienen su regla, y un enlace repetido se lo queda el antilink. Solo se libra el tier dueño, y sin admin el bot no hace
nada. Que el bot le quite el admin a alguien no lo deshacen ni el anti-admin
ni el guardián: los dos se fían de lo que hace el bot.

La ráfaga se cuenta con la hora de cada mensaje, no con la de llegada: el lote
de una reconexión trae minutos de conversación en un segundo. Lo que ya iba de
camino cuando salió el aviso tampoco es la segunda: hay 15 s de margen. El aviso
se guarda en `data/spamTexto.json`, **caduca a las 12 horas** (dueño, 18 oct) y
se borra con el ban. Lo que ya no puede formar parte de ninguna ráfaga se borra
de la memoria con cada mensaje. El código está en `src/utils/spamTexto.js`; lo
prueban las capas 111 y 125.

---

## El anti-empresa: toda cuenta de WhatsApp Business

`!antiempresa` echa y veta a **toda cuenta de WhatsApp Business**. El dueño
(22 oct): «el bot debe eliminar precisamente las cuentas de WhatsApp
Business, por ser las que más catfish suelen ser». Se busca la app, no el
negocio. El catfish abre WhatsApp Business, deja la ficha en blanco y marca
la categoría «No es una empresa» (`NOT_A_BIZ` en la API de Meta) para parecer
una persona: esa categoría también cuenta, y es la que más importa.

**Qué prueba que es Business:**

- el **nombre verificado** que WhatsApp pone en cada mensaje suyo
  (`msg.verifiedBizName`) o en su contacto (`verifiedName`): solo lo lleva
  una cuenta Business. Echa sin consultar nada, también con @lid;
- **cualquier dato de su perfil de empresa** (`src/utils/businessCheck.js`):
  categoría (cualquiera, «No es una empresa» incluida), descripción, correo,
  web, dirección, horario. Una cuenta de WhatsApp normal no tiene ninguno.

> El 22 oct se leyó al revés («expulsa cuentas que no lo son» como «gente
> que usa Business sin ser empresa») y se dejó de echar a «No es una
> empresa». Quedó deshecho en cuanto el dueño lo dijo. No se vuelve a hacer.

**Lo que echaba cuentas normales, y ya no:**

- **La ficha no caducaba.** Quien había usado Business una vez y se pasó a
  WhatsApp normal seguía fichado para siempre, y vetado en todos los grupos.
  Ahora la ficha (`empresa` en `nickStore.js`, con su fecha; la vieja
  `biz: true` se lee igual con la fecha de la ficha) vale **30 días**.
- **El perfil de hoy manda sobre la ficha.** Al entrar, al escribir y en el
  scan, con teléfono se mira el perfil: si hoy es una cuenta normal, se queda
  y la ficha se borra. La ficha solo decide cuando no se puede preguntar (sin
  número, o la consulta no contesta), y echar por ella no la renueva. Sin
  número en la metadata, se busca en la sesión (`resolverLid`).
- **Los vetos viejos se revisan solos.** Un veto del anti-empresa
  (`by: 'auto'`, motivo «cuenta business…») no se cumple a ciegas: cuando esa
  persona vuelve a entrar o la meten, se le mira el perfil y, si hoy es una
  cuenta normal, se levanta. Si sigue siendo Business o no se puede saber,
  sigue fuera. Los puestos a mano no se tocan.

El aviso en el grupo es corto: «@x es cuenta de WhatsApp Business. Expulsada
y vetada». Lo que la delata (categoría, nombre verificado) va al log y al
motivo del veto, no al grupo: ahí era ruido (dueño, 22 oct).

**Cuánto acierta: lo mide el bot, y sale en la VPS.** El dueño: «debe ser
algo interno del bot, no algo que todo el mundo deba ver; que lo muestre tras
cada `npm run update`». No hay comando en el grupo. El bot lo mide solo una
vez al día (la primera, diez minutos después de conectar) en
`src/utils/precisionEmpresa.js` y lo guarda en `data/precisionEmpresa.json`.
`npm run estado`, que `npm run update` corre al final, lo enseña en el resumen:

    ✔  Anti-empresa: 80 % de precisión (4 de 5; 3 sin comprobar) · hace 6 h

A cada cuenta que el anti-empresa ha vetado (`by: 'auto'`; las vetadas a mano
no cuentan) se le mira el perfil hoy: si sigue siendo WhatsApp Business es un
acierto; si es una cuenta normal, un fallo; si no se puede mirar (número
oculto, no contesta), no cuenta. Si hay vetadas que hoy son normales, la línea
pasa a aviso con sus números: su veto se levanta solo cuando vuelvan a
entrar, o a mano con `!fkunban`. Va una a una, con el ritmo de
`getBusinessProfile`.

Capas 9 (la regla, caso a caso) y 137 (el camino entero en una copia).

---


**Fuera antes de que escriba** (13 nov). Tres agujeros:

- `utils/empresaLote.js` daba por 'sin-nombre' a quien volvía sin el apartado
  `business` o con un `<error>` dentro (Baileys no distingue: `u.business`
  sale vacío). Al entrar, 'sin-nombre' es pase libre, así que si WhatsApp no
  contestaba a ese apartado entraban todas. Ahora es 'desconocido', se cuenta
  (`sinRespuesta`, sale en `npm run estado`) y la entrada sigue por el perfil;
- el lote exigía teléfono, y quien entra solo con su @lid sin teléfono
  conocido no se miraba. La consulta usync acepta @lid;
- el nombre de empresa verificado viaja en la cabecera (`<verified_name>`), y
  Baileys lo pone en `verifiedBizName` antes de descifrar. Un mensaje que no se
  abre se tiraba en `if (!msg.message) return` con la prueba dentro. Ahora va
  antes: echa, veta y borra ese mensaje, también en el lote de al reconectar.

Al entrar, la expulsión sale `URGENTE` (sin cola, dentro del tope) y se lleva
lo que soltó con `borrarSpamReciente`. Capa 160.

**Y la respuesta con el @lid** (14 nov). `npm run estado`: «43 revisados en
262 consultas, 43 Business». Se pregunta por el teléfono y WhatsApp contesta a
las cuentas normales con el @lid en `jid` y el teléfono en `pn_jid`; Baileys
solo guarda `jid`. Solo casaban las Business, y el resto se iba a mirar el
perfil (1.109 topes en un día). El lote guarda ahora las formas de cada
usuario (`parseUSyncQueryResult` de la consulta, sobrescrito), casa por
cualquiera y apunta el par en `lid-mapping`.
## Las acciones por dentro

Dos cosas del motor que conviene saber aunque no se toquen: el gif se prepara
**antes** de que nadie lo pida (la despensa, en `commands/acciones.js`), y
las explícitas (`!fuck`, `!anal`, `!cum` y `!spank`) **no funcionan contra el dueño**: se niegan
fingiendo que se cayó la web, porque un rechazo con nombre solo le pasa a una
persona y a la segunda vez el grupo sabe quién manda en el bot.

La despensa **sobrevive al reinicio**. Vivía solo en memoria, así que cada
despliegue la vaciaba, y el calentado tarda más de diez minutos a propósito:
va de una en una con treinta segundos de pausa porque una ráfaga de peticiones
seguidas a la misma web es como te cortan el acceso, y ya pasó. O sea que
después de cada actualización había una ventana larga en la que cada acción
volvía a pagar el viaje entero. Medido en la VPS el 9 de septiembre, justo
después de un `npm run update`:

```
accion fuck: 15105 ms (traer 15105, subir 0, 37 KB, despensa 0)
accion anal:  7606 ms (traer 7606,  subir 0, 55 KB, despensa 2)
```

La respuesta no es calentar más rápido, que es justo lo que la pausa larga
evita. Es no tener que calentar: lo preparado antes del reinicio son MP4 ya
convertidos y siguen valiendo. Se guardan en `data/despensa/` según se
preparan y se leen al arrancar, así que el comando de un minuto después de un
despliegue va como el de ayer y la web recibe **menos** peticiones. Caducan a
las 24 h para que el contenido siga rotando. El nombre del fichero lleva
dentro el hash de la categoría, así que el directorio **es** el índice: no hay
un `indice.json` que pueda desincronizarse, y lo que sobra se borra al leer.

Y desde el 18 oct **no está también en la RAM**. Antes los mismos bytes
estaban dos veces, en disco y en memoria, hasta 24 MB. Ahora, en cuanto el
fichero está escrito (con otro nombre y luego renombrado, para que uno a medias
no pase por bueno), la memoria se queda con la ruta, el peso y la miniatura. Al
mandar el gif se lee del disco: milisegundos, contra los segundos de la web.
Una unidad cuyo fichero ha desaparecido se salta y el comando va a la web, en
vez de mandar un vídeo vacío.

Y cuando una acción tarda, el log ya dice **dónde**: `traer 15105 [web 400,
bajar 260, ffmpeg 14400]`. Los tres pasos son tres problemas distintos con
arreglos distintos, y un solo número no se puede arreglar.

**De dónde salen los gifs.** Cada acción tiene varias webs de anime
(`FUENTES` y `CATALOGO` en `commands/acciones.js`): se prueba una al azar entre
las que tienen esa categoría y, si falla, la siguiente. Una web que contesta un
4xx se aparta 6 h y una que da un 5xx, 30 min, para no insistir contra lo que
está caído. Las explícitas salen de las webs que diga `ACCION_NSFW_API` en el
`.env`, que admite varias separadas por espacio o coma; `npm run acciones`
dice qué categorías tiene cada una.

**Y dibujos, no solo anime** (dueño, 18 oct). Con `KLIPY_API_KEY` en el `.env`,
una parte de los gifs (un tercio; `ACCION_DIBUJOS` lo cambia, de 0 a 1) sale
de KLIPY, un buscador de gifs: Bob Esponja, Gumball, Hora de Aventura, Un Show
Más, Tom y Jerry… Tenor era la opción natural y Google la cerró el 30 de junio
de 2026. Lo que se cuida, porque un buscador no tiene categorías:

- **Que sea lo que se pide.** Se busca «serie + acción» y solo vale un gif cuyo
  título o etiquetas digan la acción y la serie, palabra entera («pat» no casa
  dentro de «patrick»). Hasta tres series por gif; si ninguna trae uno así,
  sale de anime.
- **Solo en las acciones que no van de piel:** `!slap`, `!punch`, `!kick`,
  `!bonk`, `!hug`, `!pat`, `!stare`, `!laugh`, `!sleep`, `!pout`, `!facepalm`,
  `!bleh`, `!smug` y `!yeet`. Las series son infantiles, y las frases de
  `!kiss`, `!lick`, `!cuddle` o `!bite` van con doble sentido.
- **Nunca en las explícitas**, ni por la despensa: una explícita sin web propia
  tiene su cola aparte aunque tire de la misma categoría (`!spank` de `slap`).
- **Filtro de contenido de KLIPY al máximo** (`high`).
- Sale el mp4 tal cual, sin pasar por ffmpeg. La clave de pruebas da 100
  peticiones por hora; si se agota o falla, KLIPY se aparta un rato y todo
  sale de anime. La clave va dentro del enlace y no se escribe en el log.

`npm run acciones -- --dibujos` pide uno de cada acción por el mismo camino que
el bot y enseña el título del elegido. La capa 128 lo vigila.

---

## El cartel del día

El pool es `OBJETIVO_DIA_CARTEL`, en `avisos.js`. Es lo único que
el bot dice sin que nadie le hable y que no es moderación. El objetivo del día
llevaba tiempo calculándose en silencio (daba bonus de botín y de
probabilidad) y no se enteraba nadie, ni el grupo ni el propio objetivo: solo
salía después, en una línea al final de un robo que ya había salido bien.
Ahora se cuelga con el **primer mensaje del día** de cada grupo, no a la hora
del corte, porque un anuncio a las cinco de la mañana lo lee el scroll. Si no
hay objetivo posible, silencio: anunciar que hoy no hay cartel es ruido.

**Dos veces al día, y bien separadas.** Salía muchas más, y la causa no era el
contador sino dónde vivía: en un `Map` en memoria, así que cada reinicio lo
borraba y el cartel volvía a colgarse con el primer mensaje. Un día con ocho
despliegues son ocho carteles, y desde fuera eso es un bot pesado y nada más.
Ahora se guarda junto a la decisión del día, en el mismo fichero y con el mismo
saver, así que un reinicio ya no reabre la puerta. Y son dos con **cuatro horas
de hueco**: dos seguidas no son dos veces al día, son la misma cosa repetida.

Con el aura en pausa (*!pausaaura*, 22 dic) no sale ni gasta su franja, y
tampoco en un grupo con el aura apagada: antes no lo miraba.

## La revisión a fondo (24 dic)

La pidió el dueño: «verifica a fondo el bot, busca mejoras en frases, calidad y
velocidad». Unas 14.000 llamadas a comandos con mensajes raros no tumbaron
nada. Lo que salió, y lo que se hizo (capa 193):

- **`!ttp` cortaba el texto.** Partía cada catorce letras y siempre a 80 px, y a
  ese tamaño ya no caben once. Ahora se lee en la fuente lo que mide cada letra
  (`utils/medirTexto.js`) y va lo más grande que cabe entero, sin partir una
  palabra que quepa a 44 px. Una letra de adorno se cambia por la normal, el
  emoji que la fuente no trae se quita, y una mención se escribe con el nombre
  de esa persona, nunca con su número.
- **Números en vez de nombres.** La mención del tema de `!top5` no viajaba, y la
  del empate de un porcentaje tampoco si de esa persona solo se sabe el @lid.
- **Con el aura en pausa, ninguna frase la nombra.** `pickFresh` y `pickBaraja`
  apartan las que llevan la palabra (`_decibles`), menos en un pool que va
  entero de eso. Al quitar la pausa vuelven solas. El remate de una acción a
  secas habla de lo que se ha pagado: gratis, sale de `ROAST_GRATIS`.
- **Cobrado sin servir.** `!fantasmas` sin gente, `!cachelist` vacía y una acción
  cuyo gif WhatsApp no deja mandar devuelven lo cobrado.
- **Palabras de dentro en el chat** (LID, el error de WhatsApp en inglés, «mira
  el log»): fuera, y al log. `!fklist` enseñaba a cualquier admin el
  identificador del grupo y el número de quien vetó, también el del dueño: ahora
  dice «en este grupo» o «en otro grupo», y quién fue se queda en el fichero.
- **`npm run check` con el bot en marcha** se pasa en una copia en `/tmp`. Antes,
  al acabar devolvía `data/` como estaba al empezar: con el bot encendido, trece
  minutos atrás. Y parado, la foto se hacía tarde y se quedaban en el fichero
  del aura las 61 cuentas inventadas de la capa 3.
- **La puerta daba verde a medias** si una capa se quedaba esperando algo que no
  llegaba: sin nada pendiente, Node sale con un 0. Se vio al romper a propósito
  la plaza de ffmpeg de los stickers. `scripts/check.js` solo sale en verde si
  llega al final (`alFinal`).
- **`npm run estado`** dice cuándo murió el guardián, y pasados tres días ya no
  es un aviso.

## El dueño, los rangos y lo oculto (27 dic)

Qué se cumple está en `AGENTS.md` («Al dueño no se le nota, y un oculto no
existe»); aquí, cómo se buscó y qué huecos había. Se escribió cada comando con
cada rango (dueño con dos líneas, co-dueño, admin, miembro, bot y guardián), en
un grupo y por privado, y se comparó lo que sale con uno del tier dueño y con
uno que no lo es. Cualquier diferencia era un hueco o una decisión del dueño.

- **Ocultos que se veían.** `!purge`, `!p` y `!limpiar` ponían «escribiendo…» lo
  escribiera quien lo escribiera; el corrector ofrecía `!listanegra`; la mitad
  contestaba en el grupo citando la orden; escritos desde el número del bot se
  borraban como «mi mensaje», que solo los quita de su teléfono (`claveDeOrden`
  los borra como admin); y con el bot apagado, el aura en pausa o el mensaje
  llegado tarde se quedaban puestos sin que nadie los hiciera.
- **Respuestas que señalaban.** El silencio de `!kick`, `!mute`, `!del`,
  `!demote`, `!fkban` y `!marcarfake`; el `!fk` del tier, con una frase que no le
  salía a nadie más y devolviendo el aura (ahora sigue el camino de cualquiera y
  solo cambia lo que entra: `infoLimpio` y `sinFoto`); el menú con sus comandos
  debajo; `!cachelist`, con el nombre de todos los que pidieron canción menos el
  suyo; el duelo que rechaza; el % de una apuesta suya siendo admin; y el anti-admin, que al devolverle
  el admin decía «Degradación revertida» y a los demás «Acción revertida».
- **El apelativo que falta.** Al tier no le llega (`vocativo.js`), y se le quitaba a
  todo el mensaje: también a la frase que él le dedicaba a otra persona (*!simp
  @ana* sin su «pequeña» solo si lo escribía uno) y a lo que se le dice a quien le
  apunta. Ahora solo se quita de lo que se le dice a él: `soloSi` cuando le
  apuntan y `menosA` cuando escribe él sobre otro, con los comandos que le hablan
  a quien nombran (`LE_HABLAN`). Y lo que ha escrito la persona se repite tal cual
  (`dicho`): el «princesa» de un *!tagall* es de quien lo puso.
- **El orden también habla.** Si el fallo sale antes de mirar el permiso, el
  tiempo o el aura, a quien no le llega le sale «no te llega» con todos menos con
  uno. `comoUnFallo` va siempre después de todo lo demás, y lo cobrado se devuelve.
- **Rangos.** Un admin podía vetar a otro admin de todos los grupos con `!fkban`,
  y un co-dueño borrar los mensajes del dueño con `!del`. Lo aprendido en
  `ownerJids.json` valía para siempre: quien salía del `.env` seguía siendo dueño,
  y el guardián le devolvía el admin. Ahora se contrasta al arrancar y al usarlo
  (`yaNoEsDelDueño`); un @lid del que no se sepa el teléfono se queda.
- **El guardián** se comparaba en cada sitio a su manera, y en `!kick`, `!mute`,
  `!fkban`, `!p`, `!listanegra`, `!inactivos purge`, el antilink, el anti-empresa
  y el spam no se miraba: sin el admin, un enlace mandado desde ese teléfono lo
  echaba y lo vetaba. Hay una sola función, `esGuardian(jid, ficha)`.
- **Su teléfono, delante de todos.** El aura, los mensajes y las huellas de fotos se
  guardan por teléfono, y en un grupo que va por @lid no lo ve nadie: *!count*,
  *!ranking*, *!fantasmas*, el objetivo del día y el pie de un *!tt* lo escribían, el
  suyo y el de cualquiera. Y con un número escrito, *!whoami*, *!pfp* o *!fkban*
  contestaban con el @lid de quien lo tiene, que es decir quién es. `ponerMenciones`
  envuelve `sendMessage`: cambia el teléfono por el @lid en el texto, en el pie y en
  las menciones, y quita la mención de un número que se ha repetido tal cual. Mira la
  ficha que ya hay en memoria; si falta y hay un teléfono, pide la misma que Baileys
  pediría después. En los grupos que van por teléfono no toca nada.
- **Quien no está, en las listas.** `esMiembroActual` daba al dueño por presente
  siempre que no lo encontrara, y salía en el *!ranking* y en el *!count* de grupos
  donde no estaba. Era el único. Ahora se busca por su @lid, como a los demás.
- **Sus fotos.** Había huella y copia: *!pfp* enseñaba la última después de quitarla,
  *!fk* de otro con la misma foto y el aviso al entrar daban sus números, y *!fk @él* decía «sin foto de perfil» con la
  foto a la vista. Lo guardado de antes se borra solo al arrancar.
- **La orden que se quedaba.** El *!wipe* de otro grupo se borraba al acabar, no al
  empezar, si el nombre se parecía al de este; y un oculto mal escrito, o puesto al
  editar un mensaje, no se borraba nunca (al editar llega con otro id: `idABorrar`).
  Una errata se toma por oculta solo si no está más cerca de un comando de todos.
- **Quien llega solo con su @lid.** Ni la cabecera, ni la ficha, ni el mapa traían
  el teléfono, y al dueño se le moderaba como a cualquiera. `conocerLid` lo lee
  de la sesión de Baileys en el disco; lo que la sesión no sabe no se vuelve a
  buscar en diez minutos. Va antes de la primera guarda del mensaje, con quien se
  menciona y al principio del evento del grupo.
- **Lo que se deja escrito.** Un veto guarda dónde se puso, y desde un privado eso es
  el número de quien lo escribió: el *!fklist* de un admin lo enseñaba entero.
  `motivoParaLeer` lo cambia por «en otro grupo», también en los vetos de antes. Se
  buscó por parejas: el dueño escribe cada orden por privado y luego un admin lee con
  cada comando público (`guardado`, en la capa).
- **Un número escrito, en una ficha sin teléfonos.** *!p*, *!purge*, *!listanegra* y
  *!fkban* comparaban el teléfono con una ficha que solo traía @lid: decían «no estaba
  en ningún grupo» de uno que estaba, ni lo echaban, y lo vetaban a medias. Ahora
  buscan también por el @lid que el bot ya se sabe (`lidDe`). Si no se lo sabe, el
  veto queda puesto y se le echa cuando escriba.
- **Lo que veía un co-dueño.** «A esa cuenta no» en *!listanegra*, «Omitidos» en
  *!purge* y la lista de líneas de *!diag* le decían qué números son del dueño, y
  *!whoami <número>* por privado contestaba «dueño» a los suyos: bastaba con probar
  los de un grupo. Y
  mencionándole con *!z* o respondiendo a una foto suya con *!k*, en un grupo que va
  por @lid le daban su teléfono. Se le quita el de todos, no solo el de los de casa:
  con «esa persona» para uno y el número para los demás se sabría igual quién es.
- **Desde el número del bot.** Lo que escribe la cuenta del bot (`fromMe`) manda como
  el dueño en cualquier chat, y lo oculto se contestaba ahí: en el privado de otra
  persona, delante de ella, y *!k <número>* le mandaba las fotos de otro. `loLeeOtro`
  dice si el chat lo lee alguien más; si es así, se borra y se contesta en el chat del
  bot consigo mismo. Ahí el borrado es el de un mensaje propio (edit 7), sin otra vía,
  y no hay forma de saber si a la otra persona se le ha quitado: se le dice una vez
  (`EN_CHAT_AJENO`). En la puerta, una de las tres formas va además con el número
  del bot en la lista, y todo tiene que salir igual.
- **Y quién es «yo» ahí.** En un privado quien escribe es el chat (`getSender`), también
  cuando lo escribe el bot: en el chat de otra persona, *!despremiar todo* le quemaba el
  aura a ella, *!premiaryo* se la daba y *!lock*, *!dar* o una apuesta se jugaban con la
  suya. `enGrupoOSuyo` es la pregunta de todo lo que mueve aura. En ese chat, *!whoami*
  de un número suyo decía «dueño» y *!r* enseñaba los nombres de los grupos. Salió al
  leer a mano lo que contesta cada comando ahí: la capa mira ahora el saldo de la
  persona del chat después de cada uno.

La capa 198 repite todo eso en tres procesos a la vez, uno por forma de llegar
(`tel`, `lidmas` y `lid`, donde solo la sesión sabe de quién es cada @lid): unas
treinta mil comprobaciones en unos veinte segundos. Los cruces de comando y
persona se reparten: cada forma prueba un tercio distinto. Si se queja de un comando
nuevo «no dice lo mismo que contra…» o «no contesta lo mismo que a otro admin»,
ese comando señala a alguien: o se arregla, o es una decisión del dueño y se
apunta en `SUYO` (cuando le apuntan) o en `AL_ESCRIBIR` (cuando lo escribe él),
dentro de la capa. Los ocultos van uno a uno en `DEBEN`: quitarle a uno la marca
se decide ahí, no solo en su fila.

La forma que se queja se repite una vez más, despacio (`CALMA`): el guion mira lo
que ha salido al cabo de unos milisegundos, y en una máquina ahogada puede faltar
algo. Lo que es de verdad se queja las dos veces.

## La pausa del aura (22 dic)

Qué hace y por qué está en `AGENTS.md`; aquí, cómo. Son dos marcas en dos
ficheros: `auraPausa.desde` en `state.json` apaga el juego (`isAuraEnabled`) y
`__pausa` en `robo.json` para el reloj de lo que caduca. Con esa marca,
`ahoraJuego()` devuelve siempre la hora de la pausa, así que `podar()` no borra
golpes y un escudo no se acaba. Al volver, `descongelar` suma a cada fecha lo
que duró la pausa, quita la marca y deja `__reanudada` en la misma escritura.

Pausar: se vuelca la economía, se para el reloj y luego se apaga el juego.
Volver: se suma el tiempo y luego se enciende. Un corte entre las dos lo cuadra
`cuadrarPausa()` al arrancar, antes de conectar: si el reloj está parado, sigue
en pausa; si el tiempo ya estaba sumado (`__reanudada` es esta pausa), se
termina de quitar; y si `robo.json` no sabe nada (es una copia), se vuelve a
parar desde la misma hora. Todas van con `flush({ estricto: true })`: si el
disco falla, se dice y el aura sigue como estaba.

Una apuesta cobra y paga en la misma vuelta, y la pausa no la corta; un duelo
sin contestar se queda esperando y no ha cobrado nada. Lo que vive en memoria
(esperas de tiradas y robos, los 90 s del contrarrobo) no se para: se acaba.

En un grupo no contesta nada del aura (dueño, 23 dic). La puerta está en
`messageHandler.js`, después de contar el comando y antes del «escribiendo…» y
del cobro: `deAura` de la fila, resuelto con lo escrito, y `pausaDeAura()`. Por
eso *!top 5 <tema>*, que es un sorteo, devuelve `null` y sigue saliendo.
`avisarApagada` tampoco habla en un grupo con la pausa puesta, por si un camino
de dentro la llama; el *!aura off* de un grupo sigue avisando como siempre.

La copia de `npm run seguro` es el paracaídas, no la forma de volver: se vuelve
con *!pausaaura off*. Restaurarla se llevaría también lo que se ha escrito esa
semana. La capa 192 siembra una partida, la pausa, avanza ocho días, arranca
otro proceso, la quita y compara, con un corte en cada mitad.

## El remate del día

Vive en `utils/percentDia.js`. Los
veintiún comandos de `%` son el 87 % de lo que el grupo lee y son **una sola
mecánica repetida veintiuna veces**. Lo que se gasta no son las frases, es la
forma, que nunca cambia. Este remate la mueve sin escribir un pool nuevo: en
vez de más frases, hechos que el bot ya tenía delante y no usaba: el más alto
del día, el más bajo, un empate exacto con otra persona, o que ya lo habías
preguntado. Sale **una de cada tres** y solo si hay algo que decir. Si saliera
siempre dejaría de leerse y pasaría a ser parte del formato, que es justo lo
que viene a romper.

## El recargo de ráfaga

Vive en `utils/auraCobro.js`. Las tres primeras veces que
usas un comando de pago valen su precio, y de la cuarta en adelante, el doble.
Se cuenta por grupo. Los tops, el ship, los rankings y las herramientas
(`SIN_RAFAGA`) no suben nunca, por decisión del dueño.
El motivo es de economía, no de CPU: medida la curva de ingresos, el que
escribe mil mensajes al día cobra 366 y el normal 49, así que con precio fijo
el freno apretaba a quien no molestaba. Se cuenta lo que se **usa**, no lo que
se intenta, y un comando devuelto descuenta su uso. Y se dice en el menú y en
el mensaje de «no te llega»: un precio que sube sin avisar se lee como un
fallo del bot.

---

## Redes: `!tt`, `!ig`, `!pin`, `!x`

El vídeo que alguien pega, sin marca de
agua. Un comando por plataforma y no uno para todas, por decisión del dueño:
se piden distinto. Son cuatro: `!tt`, `!ig`, `!pin` y `!x`, que llegó después. Lo que comparten (cobrar, bajar, mandar, borrar y devolver
el aura si no llega nada) se escribe una vez en `commands/redes.js`, y el motor
está en `utils/redes.js`.

Lo que los mantiene baratos son tres decisiones que no se ven leyendo por
encima, y la capa 50 las prueba ejecutando:

| decisión | por qué |
|---|---|
| se manda `{ video: { url: fichero } }` | Baileys abre ahí un `createReadStream`. Con un Buffer serían 25 MB de heap por envío |
| `jpegThumbnail` en `null`, no `undefined` | `undefined` es lo que dispara el ffmpeg interno de Baileys al enviar |
| nunca pasa por ffmpeg | TikTok e Instagram ya entregan H.264, y reencodar en un core es lo que lo haría caro |

**No se guarda nada.** El fichero se borra en el `finally`, salga bien o mal, y
lo que quede atrás por un corte lo recoge el barrido horario de `temp`.

**De dónde salen.** Primero la API de esa plataforma si está puesta en el
`.env` (`TIKTOK_API`, `INSTAGRAM_API`, `PINTEREST_API`, o `REDES_API` para las
tres), y si no, `yt-dlp`. Si la API falla se cae a `yt-dlp` sin ruido. Entre
las dos, Instagram tiene sus espejos (abajo).

**Solo TikTok necesita un tercero.** Medido desde una VPS con `yt-dlp` al día,
y con enlaces **vivos**, que es donde me equivoqué dos veces:

| plataforma | qué contesta | qué es de verdad |
|---|---|---|
| TikTok | `Unexpected response from webpage request` | bloquea al servidor |
| Instagram | `empty media response` | **estrangula, no bloquea** |
| Pinterest | `No video formats found` | **es una foto** |

Solo la primera es un muro. Las otras dos las di por cerradas sin serlo:

**Pinterest** lo probé con un `pin.it` muerto y acabó en la portada. Uno vivo
redirige perfectamente. El error real era que el extractor de Pinterest de
yt-dlp solo entiende pines de **vídeo**, y la mayoría son fotos.

**Instagram** lo probé con un identificador inventado. Con reels reales sale,
pero hay límite por IP y por rato: tres seguidos y el segundo y el tercero
fallan con un mensaje que culpa a la falta de sesión y no es eso. Repetidos
unos segundos después salen a la primera. Eso explica lo que se veía desde
fuera, «hay vídeos de IG que no envía», unos sí y otros no sin patrón. Se
reintenta con espera creciente y los tres salen.

**Y eso ya no vale (21 oct).** El dueño: «el bot está teniendo problemas
pasando cualquier video de !ig». Desde una IP de servidor, Instagram le
contesta **429** a yt-dlp a la primera, y la página incrustada del reel sale
sin el vídeo dentro. Sin sesión ni API, no había nada.

Lo que sí funciona desde un datacenter son los **espejos** que usan Discord y
Telegram para previsualizar publicaciones: piden la publicación por su cuenta
y dan el fichero del CDN de Instagram, que a un servidor sí se lo entrega. Van
después de la API y antes de yt-dlp.

**Y no bastaba con dos (22 oct).** El dueño: «siguen habiendo demasiados
errores con Ig, tanto en videos normales como fotos». Medido con 119
publicaciones reales:

- **Las fotos no salían nunca**: solo se pedía el vídeo, y lo de una
  publicación de fotos se tiraba por «no era un vídeo».
- `kkinstagram` y `eeinstagram` son el mismo programa (InstaFix) y a muchos
  vídeos les dan **la portada**: 13 de 57 reels y casi todos los vídeos con
  enlace `/p/`.
- `kkinstagram`, sin la cabecera de un bot, salta a una página de anuncios.

Ahora van seis, en `ESPEJOS_IG` (`src/utils/redes.js`), y se piden como un bot
(`TelegramBot`):

| Espejo | Qué da |
|---|---|
| `ooinstagram.com` | la publicación entera, elemento a elemento (`/media/p/<código>/?index=0, 1…`), cada uno con su tipo; 400 pasado el último. Sacó bien todas las que seguían publicadas, carruseles mezclados incluidos. Va primero. |
| `hhinstagram.com`, `nninstagram.com` | solo el vídeo; a una publicación de fotos le dicen que no. |
| `eeinstagram.com`, `toinstagram.com` | InstaFix, elemento a elemento (`/images/<código>/<n>`). Respaldo de las fotos. |
| `kkinstagram.com` | InstaFix, el primer elemento. |

Cómo se decide:

- Un vídeo suelto sigue el camino de siempre (ajustar, nivelar). Las fotos y
  los carruseles vuelven en lista, como un tuit, y salen **en álbum**, hasta
  10 (`TOPE_CARRUSEL_IG`); los vídeos de un carrusel pasan por el mismo
  ajuste que un reel.
- **El tipo lo dice la respuesta, no la dirección**: el CDN sirve JPEG con
  `.heic` en el nombre, y un espejo caído contesta 200 con su página.
- **Un reel es un vídeo**: si de un `/reel/` solo sale una foto, es su
  portada y no se manda. Una foto de un InstaFix solo vale si nadie da un
  vídeo; uno que ya dio foto no se pregunta a otro InstaFix, que diría lo
  mismo.
- **El peso viene en la cabecera**: lo que pasa de 40 MB (había reels de 57
  y 115) se corta sin bajarlo, y en el grupo sale «ese vídeo pesa 57 MB y
  WhatsApp no pasa de 16 MB», no «no he podido traerlo». En un carrusel ese
  vídeo se salta y el resto sale. Una bajada que se queda quince segundos sin
  un byte se corta.
- **Un espejo que cae** (sin respuesta, 5xx) pasa al final de la fila
  diez minutos. No se quita: si caen todos, se prueban igual. **El 429 de
  ooinstagram no es una caída** (3 dic): lo da por una publicación que no
  puede ver («could not supply this public link») y, en la misma tanda, a
  otra pública le da el vídeo. Antes lo mandaba al final de la fila, y las
  fotos y carruseles de esos diez minutos quedaban para los InstaFix.
- **Los enlaces de compartir de la app** (`/share/…`) no llevan el código, y
  Instagram solo le dice a dónde saltan a una vista previa (3 dic, el dueño:
  «no debería fallar ni una sola vez»). Se preguntaba como un móvil, que
  recibe una página sin la publicación, y ningún `/share/` llegaba a los
  espejos: yt-dlp se quedaba con el 429. Ahora `enlaceDeCompartido` pide como
  la vista previa de Facebook, de WhatsApp y de Telegram, por ese orden, sin
  seguir el salto: vale el 302 a `/reel/<código>/` o `/p/<código>/`, y uno a
  la página de entrar es «a este no se lo digo», y va el siguiente. El código
  nunca sale de un espejo (kkinstagram cambia `/share/reel/X` por `/reel/X`,
  y X no es el código). Se sigue una vez, al principio de `traer`: la API,
  los espejos y yt-dlp reciben la publicación.
- **Lo que ningún espejo ve se dice en el grupo** («esa publicación no se
  puede ver sin cuenta (privada, +18 o ya no está)»): cuando ooinstagram dice
  que no la puede dar y hhinstagram, 404. Medido: el reel del `/share/` que
  falló en el grupo da eso mismo que un código inventado, y uno público, en la
  misma tanda, sale. El porqué no se sabe desde el servidor, y el mensaje dice
  las tres. Con «no he podido traerlo», quien lo pegó
  lo reintentaba. Sin sesión de Instagram no se espera a yt-dlp (eran 19 s
  para decir lo mismo); con ella, sí.

- **La VPS bloqueada para los anónimos** (9 dic). Desde la VPS del dueño
  (Oracle), a cualquier forma de preguntar sin sesión Instagram contesta 302 a
  `/accounts/login/?…&is_from_rle`; desde otra máquina, el mismo enlace salta
  a la publicación (con `curl/8.5.0` también). Si los tres anónimos acaban en
  la página de entrar, se pregunta con la sesión (`galletasIg`: la del `.env`,
  o las de instagram.com del fichero Netscape) con `curl`, la vista previa de
  Facebook y un navegador, sin seguir el salto. El bloqueo se recuerda 30 min
  (`BLOQUEO_ANONIMO_MS`) y mientras tanto, con sesión, los anónimos no se
  prueban. Pasar el enlace por servicios de terceros para saltarse el
  bloqueo por proxies no se hace; lo que sí se hace, porque lo pidió el
  dueño, es preguntar a dónde salta (abajo).
- **Las páginas que siguen enlaces** (9 dic, el dueño). Si ni la vista previa
  ni Instagram dan la publicación, `compartidoDeFuera` pregunta a
  `SALTOS_FUERA`: redirect-checker.net (JSON, `data[].response.info.
  redirect_url`) y wheregoes.com (POST a `/trace/`, las filas `cell url`).
  Solo vale lo que `publicacionDeDireccion` acepta. Si las dos contestan y
  no hay salto (ni a la de entrar), es `NO_PUBLICA`. Medido: con el /share/
  que la VPS no podía seguir, las dos dan la publicación en ~1,5 s; con un id
  inventado, «no salta».
- **La vista previa del mensaje** (9 dic). Antes de preguntarle a Instagram,
  `traer` mira `vistaPrevia` (`vistasPrevias` en `commands/redes.js`: el
  `canonicalUrl` del mensaje, de uno temporal y del citado). Es lo que abrió
  el móvil de quien lo pegó, y si es una publicación y su texto lleva el id del
  `/share/`, se usa: cero peticiones desde la VPS. Sin ella, el fallo lo dice
  en `npm run estado` («el mensaje no traía vista previa»). Medido el mismo
  día: kkinstagram contesta a `/share/<id>` con un 302 a la misma foto (la
  publicación 52) para cualquier enlace, también privado, y los otros espejos
  dan 404; no se usan para esto.
- **Un `/share/X` sin la barra del final** (4 dic) da primero un 302 a
  `/share/X/` (a la vista previa de Facebook y a la de Telegram) y solo de
  ahí a la publicación: un salto que sigue en `/share/` se sigue, hasta tres.
- **Lo restringido por audiencia (+18), solo con sesión** (4 dic).
  ooinstagram contesta 403 «Instagram restricts this content for the
  requesting audience», y yt-dlp sin sesión «empty media response» (el
  `if_not_gated_logged_out` de Instagram sale vacío). Se dice como lo que no
  se ve sin cuenta. Con `INSTAGRAM_SESSIONID` (la galleta `sessionid`) o
  `data/instagram_cookies.txt`, yt-dlp va por la ficha de quien tiene sesión
  (`/api/v1/media/<id>/info/`). Siempre con una copia por llamada
  (`copiaDeSesionIg`): yt-dlp devuelve el tarro al fichero al acabar, y si
  Instagram le manda a entrar, antes borra la sesión. Con sesión se le dejan
  los avisos: una sesión muerta sale como «cookies are no longer valid» o,
  medido con una inventada, como «Failed to parse JSON»; queda en
  `data/igSesion.json` y `npm run estado` lo dice.

Lo que contestó cada espejo queda en el motivo que enseña `npm run estado`,
por etapas: el enlace de compartir que no se pudo seguir, lo que dijo cada
espejo, o que no se ve sin cuenta (eso no es un fallo del bot y sale en
verde).
Si un día caen, se cambian en `ESPEJOS_IG`. Una publicación de fotos con
música sale sin la canción: eso solo lo da una API (`INSTAGRAM_API`). Las
borradas, privadas o con restricción de edad no las da ninguno. La capa 135
lo vigila.

Para ver qué pasa con un enlace concreto, en la VPS:
`npm run enlace -- "<enlace>"`. Dice si la API está puesta, qué contesta por
dentro y en qué acaba el camino entero.

Así que Pinterest tiene vía propia y va antes que yt-dlp: se lee la página del
pin y se saca el medio de sus etiquetas `og:`, que es lo que usa cualquier chat
para pintar la previsualización. Sirve para foto y para vídeo, sin API y sin
login. Si la foto viene en la versión de 736 px, se prueba la original.

El último fallo de cada plataforma queda apuntado y `npm run estado` lo traduce
a qué poner en el `.env`, en vez de dejar un párrafo de yt-dlp en el log.

**Y si no hay por dónde**, ni API ni `yt-dlp`, el comando no cobra ni lo
intenta: contesta que esa red no está disponible y ya. Cobrar, esperar veinte
segundos y devolver el aura es gastarle el tiempo a alguien para acabar donde
ya se sabía.

**La marca de agua** en TikTok no es otro vídeo, es otro **formato** del mismo
enlace: el marcado es `download_addr` y el limpio es `play_addr`. El selector
descarta por nombre cualquier formato que hable de marca de agua, y solo cae al
mejor a secas si no queda ninguno limpio.

**El enlace no se queda en el grupo.** El comando lleva la dirección dentro,
así que el bot borra el mensaje en cuanto se pone a ello. Se borra **después de
cobrar**, no antes: las tres salidas en las que el comando no llega a
ejecutarse (sin enlace, en espera, sin saldo) contestan citándolo, y citar a un
muerto no se entiende. Y por eso lo que se manda después **no cita**: el
recuadro de la cita lleva dentro el texto del mensaje citado, o sea el enlace,
justo después de haberlo borrado. Se menciona a quien lo pidió, que es lo que
hacía falta de la cita.

Durante un tiempo se volvió a citar, para que se viera de quién era el vídeo, y
el dueño lo quitó el 20 nov con la captura de un `!ig`: «¿qué sentido tiene
eliminar el mensaje si sigue ahí?». El @ de quien lo pidió va en el pie del
vídeo o de la foto (con el texto del tuit debajo, si lo hay) y en el aviso de
«Bajando…», que tampoco cita (`progreso.sinCita`). Una búsqueda (`!pin gatos`)
no se borra, así que sigue citando. Capas 50, 74 y 124.

**El freno no es el precio.** Son ocho segundos por persona, porque hay dos
huecos de descarga para todo el bot y los comparte con `!play`: sin eso, uno
pegando enlaces seguidos deja al grupo sin música y sin acciones.

**El audio se sube, y llegaba casi mudo.** Medido sobre un TikTok real: media
-24,2 dB y audio en HE-AACv2 a 32 kb/s. Dos cosas a la vez: viene bajo de
origen, y viene en un formato que muchos reproductores decodifican a medias y
suena aún más apagado.

La primera versión usaba `loudnorm` y `dynaudnorm`, y **sonaba peor que el
original**. Los dos son filtros **dinámicos**: no suben el volumen, comprimen
el rango, y sobre música eso se oye como bombeo. Aquí no hacía falta comprimir:
el audio viene bajo pero intacto, con el pico a -10,9 dB, o sea con once
decibelios de sitio libre hasta el techo. Se mide el pico, se sube justo hasta
dejar 1 dB de margen, y ya. Ganancia pura, sin tocar la dinámica.

| | antes | después |
|---|---|---|
| media | -24,2 dB | -14,3 dB |
| pico | -10,9 dB | -1,3 dB |
| audio | HE-AACv2 32 kb/s | AAC-LC 192 kb/s |
| coste | | 58 ms medir + 374 ms aplicar |

Cuatro veces más rápido que `loudnorm`, y funciona con **cualquier duración**,
así que desaparece el caso raro de los clips cortos (por debajo de cuatro
segundos `loudnorm` devolvía basura sin avisar: un clip de 2 s salía a -50 dB).
Si el pico ya está arriba no se toca nada, y si ffmpeg falla se manda el
original.

**Si aun así suena bajo**, no es el fichero. Medido en LUFS, que es la escala
del oído, y no en pico:

| | como viene | como se manda |
|---|---|---|
| TikTok | -23,4 LUFS | -13,7 LUFS |
| reel de Instagram | -14,5 LUFS | no se toca |

Los dos acaban donde emiten Spotify y YouTube. Lo que pasa es que la app de
TikTok **normaliza al reproducir** y WhatsApp no: el fichero es el mismo, quien
cambia es el reproductor. Y al lado de un audio de voz o de un vídeo grabado
con el móvil, que van muy por encima, un vídeo correcto suena bajo.

Para pasar de ahí hay que comprimir, no hay otra: con el pico ya arriba, lo
único que sube el volumen medio es recortar los picos. `REDES_AUDIO_EXTRA` dice
cuántos decibelios de eso se aceptan, y de serie son **cero**. Con 3, el TikTok
pasa de -13,7 a -11,3 LUFS y el rango baja de 3,8 a 3,5, que es casi nada.

Y para verlo con números en vez de a oído: `npm run audio <enlace>`. Baja el
vídeo por el mismo camino que el bot y dice qué le hace.

**El vídeo, lo más HD que WhatsApp sepa reproducir.** El mismo enlace de TikTok
tiene dos vídeos y no se parecen:

| | resolución | códec | tamaño |
|---|---|---|---|
| normal | 576x1024 | H.264 | 1,1 MB |
| HD | 1080x1920 | HEVC | 1,5 MB |

Se pide siempre el mejor y, si cabe, **va tal cual**: los mismos fotogramas
que sirve la red. Al HEVC solo se le cambia la caja (la etiqueta `hvc1`, sin
la que el iPhone no lo abre), que son 0,2 s. Es lo menos comprimido y lo menos
pesado que existe de ese vídeo: cualquier recodificado le quita calidad, y
pasar HEVC a H.264 además lo engorda.

Hasta el 12 oct el HEVC se convertía a H.264 por si algún móvil no lo abría, y
eso era lo que hacía eterno un `!tt` largo. Medido en un núcleo:

| vídeo | convertir | el fichero | parecido al original |
|---|---|---|---|
| 30 s | 37 s | 4,2 → 7,6 MB | SSIM 0,990 |
| 90 s | 91 s | 11,2 → 14,0 MB | SSIM 0,986 |
| 1:57 | 115 s | 14,8 → 14,7 MB | SSIM 0,976 |

Con `REDES_HEVC=0` en el `.env` se vuelve a convertir, para un grupo donde
alguien no pueda abrirlos (un móvil muy viejo, WhatsApp Web sin HEVC). AV1 y
VP9 se convierten siempre.

**Lo que no cabe se ajusta; no se cambia por una copia peor.** Si la mejor
copia pasa de 16 MB se baja igual (hasta 40) y se ajusta con techo de bitrate.
Mandar el `play` de 576 cuando el `hdplay` se pasa es lo que el dueño ya
rechazó cuando notó que los vídeos «habían bajado de calidad» (capa 84). Si
ese techo baja de 1.500 kb/s (más o menos a partir del minuto y cuarto), se
ajusta a 720: medido contra el original, a esos bits el 1080 no se ve mejor
(SSIM 0,976 contra 0,979 el de 1:57), pesa 2 MB más y tarda 40 s más. yt-dlp
igual: el mejor formato, hasta 40 MB, y se ajusta después.

**Y quien espera lo ve.** Los comandos de herramientas renuevan el
«escribiendo…» mientras trabajan y, si pasan de 6 s, ponen un aviso
«⏳ Bajando el vídeo de TikTok… Lleva 12 s» que se edita con la fase y se
borra al acabar (`utils/progreso.js`, el texto en la fila de `comandos.js`).

**Y lo que se manda como vídeo tiene que tener vídeo.** Pasó en el grupo:
WhatsApp contestó *«something is wrong with the video file»*. Lo que le había
llegado era un MP3 de 210 KB con nombre `.mp4`. Una publicación de **fotos** de
TikTok tiene enlace de vídeo igual, pero detrás está la canción.

Se coló por dos agujeros a la vez: el último candidato se aceptaba sin mirar, y
un sondeo que fallaba se daba por bueno. Ahora se comprueba **siempre**, se
distingue «no hay pista de vídeo» de «no pude mirar el fichero», y si ninguno
trae vídeo se dice en el grupo con esas palabras, que es el otro motivo, con el
tamaño, que no se arregla reintentando.

**Y el tope lo pone WhatsApp, no nosotros.** `MAX_BYTES` son 25 MB y viene de
`!play`, donde el límite es el ancho de banda. Aquí manda otra cosa: el cliente
de WhatsApp no acepta vídeo por encima de **16 MB**, así que mandar 20 no es
«un poco grande», es un envío que falla o que a la otra persona le llega roto.
Más allá de ese número no sirve de nada, así que se corta ahí y se dice en el
grupo: es el único motivo de fallo que no se arregla reintentando, y quien pegó
el enlace merece saberlo.

Y al proveedor de TikTok hay que **pedirle** el HD, con `&hd=1` al final de
`TIKTOK_API`.

**Y pedir un vídeo no puede costarte el grupo.** `!tt <enlace>` es, para el
antilink, un mensaje con un enlace: lo borraba, contaba aviso y al tercero
baneaba, por usar un comando del propio bot que encima cobra. Ahora está
exento, pero de forma **estrecha**: tiene que ser un comando de redes, el
enlace tiene que ser de su plataforma, y no puede venir ningún otro enlace
detrás. Así `!tt chat.whatsapp.com/…` sigue cayendo, que es exactamente el
atajo que alguien probaría. La capa 50 comprueba los cuatro casos, y dos de
ellos tienen que seguir cayendo.

---

## `!play`: qué vídeo es la canción (20 nov)

El dueño, con «!play hotline bling» → «No encontré esa canción» tres veces:
«hazlo lo más preciso posible». Se cogía el primer `"videoId"` del HTML de
resultados, sin mirar el título, el canal ni la duración, y si la API no podía
con ese vídeo no había otro.

Ahora `utils/buscarCancion.js` lee los veinte resultados (la página viene en
dos formatos, `videoRenderer` y `lockupViewModel`, y los dos se leen; los
anuncios y las estanterías no cuentan) y los puntúa:

- **Lo pedido manda**, en el título o en el canal (en los «- Topic» el artista
  solo está ahí), con erratas. Una palabra que no sale en ninguna parte resta
  fuerte: «monaco bad bunny» no es «Moscow Mule».
- **La misma canción se reconoce entre sus subidas**: las palabras que no son
  las pedidas (el artista, el disco) juntan los resultados, y gana la canción
  que más vistas suma. Así «hotline bling» es la de Drake y no la de Billie
  Eilish, y «god's plan» no es la de otro artista que se llama igual.
- **Del artista y limpia**: canal oficial, VEVO o «- Topic», y entre lo suyo
  el audio antes que el vídeo. La duración de verdad es en la que coinciden
  más subidas, y la que se aleja (intros, versiones extendidas, acelerados sin
  avisar) resta.
- **Sin variantes que nadie ha pedido** (en vivo, cover, remix, slowed, 8D,
  karaoke, una hora en bucle, reacción…). Si se piden, suman.

Si la API no puede con el mejor, se prueban hasta dos más **de la misma
canción** (mismo grupo, misma duración, sin variantes), nunca otra. Sin cupo
no se prueba otro vídeo. Y el grupo lee «no la encontré» solo si no salió
nada; si se encontró y no se pudo bajar, lo dice así. Lo que no salió, y lo
que salió con otra subida, queda en `data/playFallos.json` y sale en
`npm run estado`. yt-dlp sigue de colchón para buscar y trae los mismos datos.

**La verificación de edad** (dueño, 20 nov: «¿y si el canal oficial pide
verificación de edad?»). La API de conversión no inicia sesión en YouTube y con
esos vídeos no puede. No se puede saber antes de probar: la búsqueda no lo
marca (el resultado trae los mismos campos), oEmbed contesta igual y la API
del reproductor, desde una IP de centro de datos como la VPS, dice «confirma
que no eres un bot» a todo (medido el 20 nov). Lo que pide la edad es el
videoclip, casi nunca el audio, así que:

- el motor ya prefiere el audio oficial o la letra al videoclip, y un videoclip
  «explicit» resta un poco más («wap cardi b» elige el audio oficial);
- si la API dice que no por la edad, lo siguiente que se prueba es un audio o
  una letra, no otra subida del videoclip, y el vídeo no se repite con otra key
  del mismo servicio;
- cada vídeo que la API no pudo bajar se recuerda tres días
  (`data/playNoBajan.json`): la siguiente vez se va directo a la subida que sí
  sale, sin esperar al fallo;
- si todo lo probado pedía la edad, una búsqueda más del audio (ordenada con la
  consulta de verdad, para no cambiar de canción) y, si tampoco, el grupo lee
  que YouTube pide la edad, no «prueba en un rato».

A un `!play` normal nada de esto le cuesta tiempo: todo pasa después de un
fallo o es una consulta a la memoria. Capa 179.

### Con un enlace (24 dic)

El bot decía «Uso: !play <canción o enlace>» y el antilink castigaba a quien le
hacía caso: con uno de YouTube, aviso y al tercero ban; con uno de Spotify,
expulsado; y quien tenía el `!allow` no recibía nada. Es lo mismo que pasó con
`!tt` y con `!x`, y se arregla igual: `!play` está en `CMD_REDES`, solo con un
enlace de música y sin otro detrás. El comando **borra el enlace** («que no haya
links en el grupo») y lo que contesta nombra a quien lo pidió en vez de citarlo;
la canción cuelga del «buscando…». Un comando nuevo que acepte enlaces se apunta
en `CMD_REDES`, o el antilink echa a quien lo use.

Aparte, a quien tiene el `!allow` o el pase no se le contestaba ningún comando
que llevara un enlace: el `return` que le perdona el enlace se saltaba también
el comando. Ahora se hace.

Y con el modo solo admins puesto, un `!tt` o un `!play` de un miembro no se hace,
pero el antilink ya lo había dejado pasar: ese enlace se borra, sin más.

Y el enlace se entiende (`utils/enlaceMusica.js`):

- **YouTube**, por su vídeo: el mismo con otro `?si=` ya no se baja otra vez.
- **Spotify** (también `spotify.link`) y **Apple Music**: se les pregunta qué
  canción es y cuánto dura, sin cuenta ni clave, y desde ahí es un `!play` con el
  nombre. El audio sale de YouTube, y lo que dura ayuda a elegir la grabación.
  Antes se buscaba en YouTube el propio enlace.
- **Un disco, una lista u otra web** se dice y no se cobra. Uno que no se puede
  leer también: no se manda otra canción por si cuela.

Capa 194.

## Multimedia

Stickers, `!play` y `!toimg`. Sin frases: no es terreno de contenido. Una cosa del motor que conviene saber: todo lo que llama a ffmpeg
pasa por un semáforo compartido, y sus plazas salen del número de cores de la
máquina. En la VPS, que tiene un core, es UNA. Dos ffmpeg en un core no van en paralelo,
se reparten el mismo core, así que con dos plazas el primero que pide un
sticker esperaba más del doble (2253 ms frente a 1026 ms, medido con dos a la
vez). Con cuatro cores la máquina sí puede con dos y las coge.

**Los stickers animados de parches** (25 oct). ffmpeg no abre un WebP
animado, y casi todos los stickers animados guardan cada fotograma como un
parche: solo el trozo que cambia, en su posición, mezclado con lo anterior.
El bot los partía pero no sabía montarlos, así que uno de más de 1 MB no se
podía bajar («viene en un formato que el bot no sabe reabrir»).
`componerWebpAnimado` (`utils/sticker.js`) los monta como un visor: ffmpeg
decodifica todos los parches en una llamada (`-autoscale 0`, cada uno con su
tamaño), el bot los pega en un lienzo con su mezcla y su borrado, y sale un
vídeo sin pérdidas con transparencia que entra en la escalera de calidades de
siempre. Va en tubería, sin la animación entera en memoria. Lo usan `!s` con
un sticker que no cabe y `!tovid`. Necesita ffmpeg 4.4 o más (el de la VPS);
con uno más viejo, el bot avisa como antes. Capa 142.

**Los stickers con sonido** (24 nov). WhatsApp los manda en el campo 134 del
mensaje (`audioStickerMessage`): un FutureProofMessage cuyo Message lleva el
stickerMessage de siempre y, dentro del sticker, en su campo 26, una nota de
voz entera (AudioMessage, subida como audio, `ptt`). Baileys rc14 no conoce
ninguno de los dos y el sticker llegaba vacío (Baileys #2932).
`utils/stickerSonido.js` envuelve `proto.Message.decode` y `encode` al
arrancar, sin tocar node_modules: al leer, un 134 sale como `stickerMessage`
con su audio en `[AUDIO]` (también citado y en la copia al propio
dispositivo); al escribir, un mensaje con `[SONIDO]` lleva su 134 detrás. Se
manda con `relayMessage` y `type: 'text'`, sin el sticker a la vista: así lo
mandan zapota (#10) y whatsapp-rust (#2110) y así lo enseñan los teléfonos;
con `type="media"` lo tiran sin avisar. El opus va con `-vbr on`,
`-frame_duration 20` y `-avoid_negative_ts make_zero`: sin eso el sticker se
ve y el sonido no suena. Un vídeo sin pista o en silencio sale como sticker
normal, y si el envío con sonido falla, también. Solo los hace `!s2` (dueño,
25 nov: «separa los stickers de audio de los que no»); `!s` no saca sonido
ni se queda el de un sticker que lo traía. Capa 183.

**Volver a sellar uno con sonido** (25 nov). El dueño: «falla al inyectársela
a stickers con audio». Se reutilizaba su audio tal cual (la misma dirección y
la misma clave del AudioMessage citado), y esa forma no se había probado en un
teléfono. Ahora `sonidoDeSticker` lo baja (`downloadContentFromMessage`, como
audio), lo pasa por `sonidoDe` igual que el de un vídeo (opus a 48 kHz, su onda
y sus segundos) y `enviar` lo sube con el sticker: la forma probada. Si no se
puede bajar (cita sin clave, caducado), el sticker sale sin sonido. Cada fallo
de un sticker (al bajarlo, al convertirlo, al bajar su sonido, al mandarlo)
queda con su motivo en `data/stickerFallos.json` y sale en `npm run estado`.
Capa 183.

**El audio, dentro del propio sticker** (25 nov). El dueño respondía con
`!s2` a su sticker con sonido y salía sin él: «la cita no trae audio
(stickerMessage)». En el proto de WhatsApp (whatsapp-rust lo tiene; Baileys,
ni en master) el audio es el campo 26 de StickerMessage, así que puede venir
en un sticker suelto, no solo dentro del 134, y la cita lo trae así. Ahora
`instalar` envuelve también `proto.Message.StickerMessage.decode` (Baileys
decodifica cada sticker anidado por esa propiedad) y lee el 26 en todos; y un
Message con el sticker de siempre y además el 134 ya no se salta el 134. Cada
sticker y cada mensaje con sticker apuntan sus campos (`CAMPOS`), y los 10
últimos stickers recibidos van a `data/stickerRecibidos.json`: si el audio no
viene ni en el 26 ni en el 134, WhatsApp no se lo manda al bot. Capa 183.

**La marca a un sticker ajeno, solo en el EXIF** (25 nov). El dueño: «al
inyectar una marca en stickers de movimiento, sale con artefactos blancos».
`injectExifIntoWebP` ponía blend=no a todo fotograma que cubre el lienzo: en
los stickers del bot arregla un fantasma en la costura del borde transparente
(sus fotogramas están completos), pero hay stickers de otros que guardan cada
fotograma a lienzo completo con lo que no cambia en transparente, para que se
vea el anterior (conversores de GIF; ffmpeg con `-cr_threshold`, a bloques de
16x16). Con blend=no eso queda hueco y, sobre el fondo claro de WhatsApp,
blanco: medido con uno fabricado así, 19 de 20 fotogramas salían vacíos. Ahora
el arreglo solo va con `propio` (lo que sale de la escalera del bot), y a un
sticker ajeno la marca solo le cambia el EXIF y su bit del VP8X. Los de más de
1 MB se recomponen (`componerWebpAnimado` respeta su mezcla) y salen como uno
del bot. Capa 36.

**Los animados, más ligeros sin perder calidad** (25 nov). El dueño: «todos
pesan más de 1 MB, es demasiado». Medido en doce clips de verdad (cámara normal,
HD y vertical, anime de la despensa, CGI, meme con texto) más una foto fija con
sonido y un vídeo que se congela, comparando cada fotograma con el origen
(SSIM y PSNR) y mirando recortes a doble tamaño:

- La escalera arranca en **q85, no en q95**. q95 pesa el doble (2,1x de
  media) y no se ve: en lo normal, SSIM 0,994 contra 0,988, y texto y caras
  iguales a doble tamaño; solo la textura más fina (suelo, follaje) sale algo más lisa. Un clip
  corto que pesaba casi 1 MB se queda en la mitad.
- **Lo repetido de verdad se escribe una vez** (`QUITA_REPETIDOS`,
  `mpdecimate=hi=64:lo=64:frac=0`, después del `fps` y antes de escalar). Una
  foto fija con texto de 6 s: de 862 KB (q70) a 39 KB (q85); congelado al
  principio y al final: de 572 a 440 KB; anime, un 10-20 % menos. El umbral es
  «ningún bloque de 8x8 cambia más de 64, en toda la imagen»: el `frac` de
  serie tiraba el 60 % de un vídeo de gente andando ante una cámara fija, y en
  vídeo de cámara de verdad ningún fotograma baja de 128 (el grano), así que no
  se toca ni uno. Solo con YUV plano (`FORMATOS_SIN_CONVERSION`): a un GIF
  ffmpeg lo pasaría a gbrp sin transparencia, y el RGBA a YUV antes de escalar.
  El último fotograma dura lo que queda (`completarDuracion`, con la duración
  del VÍDEO, no del audio) y, si lo repetido deja un vídeo corto de verdad, se
  sube al escalón que le toca a esa duración (una codificación más, corta).
- **El esfuerzo del compresor es el que se escribe.** Con `-preset`, ffmpeg
  toma el del preset (4) y tira `-compression_level` y `-lossless`: el 2 que
  había no se aplicó nunca (mismo fichero byte a byte). Se deja el 4 sin preset.

Lo que se descartó, medido: los presets de libwebp (photo, picture, drawing)
dan lo mismo por byte; sin pérdidas pesa de 4 a 8 veces más; y `libwebp_anim`
(solo lo que cambia) ahorra un 30-58 % con cámara fija pero baja la calidad
(47,7 a 40,6 dB en un vídeo) además de lo de WhatsApp con los parches. Lo
que no baja: un clip largo con mucho detalle sigue cerca de 1 MB, porque para
caber ya está en q50-q70 a 24 fps, y pesar menos ahí sí se vería. Capa 184.

**Los de 3 a 10 segundos, a 500 KB** (25 nov). El dueño, con lo anterior ya
hecho: «enfoca la optimización en los de movimiento de 3 a 10 segundos». Un
vídeo así no tiene repetidos: pesar menos es perder algo, y se midió qué se
nota menos, todo contra la misma referencia (512 px, 24 fps) y decodificando
con libwebp:

- **Reutilizar bloques entre fotogramas** (`-cr_threshold` de ffmpeg: el bloque
  que no cambió va transparente y se ve el de antes). Con cámara fija pesa un
  45-73 % menos, pero en paredes y suelos con luz que cambia deja un mosaico
  de cuadros de 16x16 de distinto tono, y con cámara en movimiento no ahorra.
  Descartado.
- **Bajar fps** (20 o 16): solo compensa con cámara fija, y se pierde fluidez.
  Se quedan los 24.
- **Lienzo de 384 px**: a igual peso se ve peor que bajar la calidad a 512.
  q30 a 512 se ve mejor que q45 a 384 en los ocho clips, y q60 a 384 pesa más
  que q30 a 512 (por eso salió de la escalera).
- **Bajar la calidad a 512**: lo que menos se nota. A tamaño de móvil q70 y q30
  casi no se distinguen; a doble tamaño, q30 alisa algo la textura fina.

Así que con 3 s o más la escalera busca caber en 500 KB (`OBJETIVO_LIGERO`,
lo que WhatsApp pide a los animados de sus packs) bajando hasta q30 a 512 px
(el escalón `ligero`), y si ni ahí cabe se queda q30 mientras quepa en 1 MB.
Medido: meme de 5 s, de 998 a 641 KB; vertical de 6 s, de 1.023 a 594; HD de
5 s, de 985 a 696; vídeo musical de 6 s, de 623 a 443; un anime de 10 s que
bajaba a 384 px (904 KB) se queda a 512 (850). Hacia los 500 KB la predicción
va sin holgura (cada intento de más es una codificación entera) y el escalón
ligero solo se salta si no cabría ni en 1 MB: esos clips pasan de una a dos
pasadas de ffmpeg. Capa 185.

**La escalera de los animados no se rinde, ni baja del suelo** (25 oct). Un
GIF de WhatsApp de 11,6 s con mucho movimiento no cabía ni en el último
escalón (384 px, q35: 1190 KB) y el bot contestaba que no podía. Se probó a
añadir escalones por debajo (384 px a q25, 320 y 256 px) y el dueño lo vio:
«la calidad ha bajado demasiado». **384 px a q35 es el suelo y no se baja.**
Si ni el suelo cabe, los fps tampoco se tocan (es requisito): se recorta la
duración a lo que quepa y se codifica una vez más. Ese GIF sale a 384 px, q35,
7,7 s y 961 KB. Dos pasadas de recorte, medio segundo como mínimo. La capa
142 lo prueba. *Desde el 25 nov, antes de recortar se bajan los fps del suelo
(hasta 12): ver lo siguiente.*

**Hasta 20 s, y menos fps antes que menos segundos** (25 nov). El dueño:
«ahora parece que el bot no hace stickers de más de 5 segundos… hay otros
bots que hacen stickers de 15 segs o más con buena calidad». Eran dos cosas, y
las dos de aquí. Lo que pasaba de 10 s se cortaba a 10 (`TOPE_ANIMADO_S`). Y
un vídeo con mucho detalle salía de 5 o 6 s aunque durara 10: ni el suelo
cabía en 1 MB a 24 fps, y lo de arriba lo acortaba. Reproducido con 10 s de un
corto de animación (hierba, pelo): salía de 5,92 s.

Este codificador escribe cada fotograma entero, así que el peso va con
cuántos fotogramas hay y no con lo que dura el sticker. Medido en ese corto,
a 384 px y q35: 1.537 KB a 24 fps, 1.281 a 20, 1.025 a 16 y 768 a 12. De ahí
las dos reglas:

- **Lo que pasa de 10 s reparte 240 fotogramas** (`FOTOGRAMAS_TOPE`, los de
  10 s a 24 fps): 16 fps a los 15 s, 12 a los 20 (`fpsParaDuracion`, tope
  `TOPE_ANIMADO_S` = 20). Pesa y se ve, fotograma a fotograma, como uno de
  10 s, con la escalera de siempre; lo que pierde es fluidez. Hasta 10 s, los
  24 fps de siempre: lo de hasta 10 s sale idéntico byte a byte (15 clips;
  uno de 10,1 s ya no pierde su última décima).
- **Si ni el suelo cabe, se bajan sus fps antes que los segundos**, con el
  peso del suelo y margen, hasta 12 (`FPS_MINIMO`); solo si ni a 12 cabe se
  recorta, a esos fps. El corto de animación: de 5,92 s a 10 s enteros a
  15 fps (967 KB).

Lo que se pierde con menos fps es fluidez, y eso no lo mide bien comparar
fotograma a fotograma: con grano, la comparación sale igual a 20 que a 12
fps. **Sin ver aún en un teléfono:** los de más de 10 s (16 fps a 15 s, 12 a
20) y *!s2* con una animación más larga que su sonido. Si a 12 fps va a
saltos, son dos números: `TOPE_ANIMADO_S` (20) y `FPS_MINIMO` (12).

Medido con siete clips de 20 s (animación, cámara fija 1080p60, cámara, vídeo
musical, móvil movido con grano, vertical y un edit de cortes rápidos), con lo
que dejaba el bot antes entre paréntesis:

| | a 15 s | a 20 s |
|---|---|---|
| seis de los siete | enteros a 16 fps, 523-1.009 KB (10 s) | enteros a 12 fps, 508-1.024 KB (10 s) |
| el corto de animación | 12,3 s a 12 fps, 927 KB (5,9 s) | 12,2 s a 12 fps, 916 KB (5,9 s) |

Tres salen a 512 px y tres a 384, como les pasaba a los mismos clips a 10 s.
Aquí tardan de 11 a 18 s (dos a cuatro pasadas), lo mismo que a 10 s: son
los mismos 240 fotogramas, más decodificar el doble de vídeo. En la VPS, con
el 2,5 por fotograma que midió `npm run medir`, sale una pasada de unos 15 s
como mucho contra el tope de 45 (estimado, no medido allí). El sonido de *!s2* sigue
siendo de 10 s como mucho.

**El 1 MB es con la marca dentro.** La marca (EXIF) se pone al final y suma
unos cientos de bytes: un sticker que entraba justo salía por encima y el
comando contestaba que pesaba demasiado (el vertical de 20 s quedaba a 378
bytes). La escalera mide contra 1 MB menos la marca.

**Lo que no va a caber se para a medias** (24 dic). Cada escalón de más era el
vídeo entero codificado otra vez, y que no cabía se sabía al acabarlo: uno de
10 s con mucho detalle hacía cuatro pasadas enteras para quedarse con la última.
Pero cada fotograma va entero y pesa lo suyo sin depender de los demás, y ffmpeg
los escribe según salen (también el de GitHub, de 2018). Así que cada 150 ms se
mira lo que hay en el fichero (`leerFotogramas`, solo las cabeceras):

- **Se para** si ya pasa del tope de su escalón, o si lleva escrito el 80 % y va
  camino de una vez y media; siempre con 12 fotogramas hechos y 36 por hacer
  (`seVaAPasar`).
- **Se cata lo que falta** (`saltoDeCata`, `leerCata`): el mismo escalón, con uno
  de cada tantos fotogramas, unos 24. De ahí sale lo que habría pesado la pasada
  entera **como poco**: la cuenta, menos dos veces y media su error típico.
- Si ni como poco cabe, se va al escalón que diga ese peso. Si podría caber, la
  pasada se hace entera. Al último, si se espera que se pase de largo, se va
  directo con la cata, y de su peso salen los fps.

Como poco, siempre: decir de más salta un escalón que cabía y el sticker sale
peor; decir de menos solo cuesta tiempo. La primera versión, que paraba con un
tercio del tope escrito y sin ese margen, dejó en q50 un vídeo que cabía en q70
(empezaba fuerte y se calmaba). Lo que se manda sale siempre de una pasada
entera, y si la cata falla, se hace entera.

Medido con 93 vídeos (GIPHY, cámara, animación, montajes de cortes rápidos,
congelados, a saltos), el código de antes y el de ahora seguidos y en la misma
máquina: 90 salen idénticos byte a byte y tres algo mejor (un fps más, o q45 en
vez de q35). Con el ffmpeg de GitHub, 82 de 88 idénticos y seis algo mejor.

| lo que hacía antes | vídeos | antes | ahora |
|---|---|---|---|
| una pasada | 31 | 0,9 s | igual |
| dos | 42 | 4,9 s | 4,2 s |
| tres o más | 20 | 9,4 s | 5,6 s |

Los que más tardaban bajan a la mitad: de 14,5 a 7,2 s y de 11,1 a 4,3. En la
VPS el tiempo de ffmpeg es unas 2,5 veces este. `pasadas` cuenta solo las
enteras; las que se pararon van en `cortadas`, y `npm run estado` las enseña
(«1 pasada y 1 a medias»). Capa 195.

**Cada sticker animado deja su ficha** (`infoDe`): lo que duraba el vídeo, lo
que dura el sticker, fotogramas y fps, lienzo y calidad, peso, pasadas y
tiempo, si se bajaron fps o se recortó y si llevó sonido. El comando la
apunta en `data/stickerHechos.json` (las 20 últimas) y `npm run estado`
enseña la última, en el resumen las dos horas siguientes: si ahí sale de 10 s
y en el teléfono dura 5, lo corta el teléfono. Capas 142 y 188.

**Stickers largos con sonido: la prueba del dueño, en negro y quitada** (27 nov). El
dueño pasó un vídeo de X con la grabación de pantalla de un WhatsApp en
Android: un sticker con el icono de sonido que pone una escena de dibujos.
«Verifica cómo es posible hacerlos.» Medido en la grabación (720×536, 25,3 s,
el mismo fichero que subió él):

- **Dura al menos 24,8 s**: el primer plano vuelve a los 24,8 s (una sola
  coincidencia, al final de la grabación; por eso «al menos»).
- **Va tan fluido como la grabación**: la zona del sticker cambia en ~28 de
  cada 30 fotogramas, con un cambio medio cuatro veces el ruido de una zona
  quieta. No se puede decir «30 fps»: el H.264 de 285 kbps sigue retocando una
  zona un fotograma después de cambiar.
- **Suena entero**: sonido en los 25 s, sin un silencio de más de 0,4 s.

Lo que la grabación no dice: el formato, lo que pesa y cómo está hecho. Lo
que se publica no lo cubre: un análisis del APK habla de 10 s de sonido para
los que se crean en la app, y el «1 MB» del bot viene de un aviso de 2020, no
de una prueba. Que en octubre al dueño le llegaran stickers de más de 1 MB
prueba que existen, no que se animen.

Con lo que hace hoy el bot (fotogramas enteros), 25-30 s a 512 px y q60 pesan
mucho: 25 s de animación, 6,1 MB; 30 s de cámara 1080p a 60 fps (30 fps en el
sticker), 7,8 MB. Una pasada tarda aquí 13-22 s; en la VPS, con su 2,5 por
fotograma, pasaría del tope de 45 s.

Así que se probó en el teléfono del dueño, sin tocar lo de nadie más: su
`!s`/`!s2` sobre un vídeo de más de 10 s salía hasta 30 s, a los fps del vídeo
(30 como mucho), a 512 px y q60, sin el tope de 1 MB y con `!s2` el sonido
entero. **Salió un sticker de 9 MB, todo en negro** (dueño, 27 nov: «hizo un
sticker de 9 MB y estaba todo en negro»). Se quitó el mismo día: el 1 MB, los
20 s y los 10 s de sonido valen para todos, también para el dueño (capa 189).
Lo que eso dice: uno así no se ve. Lo que no dice: dónde está la raya entre
1 y 9 MB, ni si la pone el peso, los fotogramas o la duración. No se vuelve a
abrir un camino sin tope sin probarlo antes en un teléfono.

**24 fps como tope de todos** (dueño, 27 nov: «24 FPS es lo usado en cine…
más allá de eso es ser greedy»). Los dos primeros escalones iban a 30 fps; ahora
toda la escalera va a 24 (`FPS_TOPE`), y el escalón de q75, que solo servía para
pasar de 30 a 24 sin bajar la calidad, se quitó. Lo que dura más de 10 s sigue
repartiendo sus 240 fotogramas. Capa 184.

**Fluidos a 24 fps dentro de 1 MB: medido y descartado** (27 nov). Para que
uno de 20 s vaya a 24 fps sin pasar de 1 MB, cada fotograma tendría que
guardar solo lo que cambia. Se midieron cuatro formas contra lo de hoy (12 fps
a los 20 s), al mismo peso y fotograma a fotograma contra el original: el
codificador de animaciones de libwebp tal cual (`libwebp_anim`), el mismo sin
deriva (lo quieto pegado a lo que se ve), una intermedia, y fotogramas enteros
con lo quieto en transparente (el «anillo»). Con cuatro vídeos de 20 s:

- **Los dibujos de la grabación del dueño**: tal cual, 35,7 dB a 24 fps contra
  33,8 de hoy, pero con costuras a la vista en algún plano; sin deriva, 33,9 y
  las mismas costuras.
- **Cámara con fondo liso**: a 500 KB, hoy 37,4 dB contra 31,4 sin deriva. Solo
  a 1 MB, el doble de peso, gana la de sin deriva (38,0), y el fondo sale en
  mosaico. Tal cual, la imagen se queda atrás (33,8).
- **Cámara a 1080p y 60 fps**: sin deriva, baja a q19 para caber. **CGI con
  mucho detalle**: no cabe ni a q5.
- **El anillo**: peor que hoy en todo.

Y en el teléfono solo se han visto funcionar stickers de fotogramas enteros, de
1 MB y 240 fotogramas como mucho. No se aplica. Lo que lo reabriría es lo que
diga `npm run estado` de un sticker largo de otro bot que sí se vea: lo que
pesa, cuántos fotogramas lleva y si son parches.

Lo que queda, para saber cómo son los que sí se ven:

- **Lo que trae cada sticker que llega**, sin bajarlo (`anotarRecibido`):
  formato, peso, medidas, si es animado o Lottie y lo que dura su sonido. El
  último con sonido, aparte (`data/stickerConSonido.json`).
- **La anatomía de lo que baja el bot**, antes de tocarlo (`anatomiaWebp`,
  `data/stickerAnatomia.json`): fotogramas, duración, fps, si son enteros o
  parches, cuántos se mezclan con el anterior llevando transparencia y lo que
  pesa cada uno. Ojo: el `!s2` sobre un sticker ajeno largo le corta el sonido
  a 10 s; la anatomía es la del que llegó.

Todo en `npm run estado`, en el resumen las dos horas siguientes: cuando al
dueño le llegue uno largo de otro bot que sí se vea, ahí sale lo que pesa y
cuántos fotogramas lleva. Capa 189.

**La vista previa de lo que manda el bot** (21 nov, «la mejor calidad posible
para lo que es WhatsApp; calidad y velocidad de la mano»). Una foto o un vídeo
llevan dentro del mensaje su miniatura (`jpegThumbnail`), su tamaño (`width`,
`height`) y, un vídeo, su duración (`seconds`): es lo que se ve antes de bajar
nada, lo que forma la burbuja y el álbum, y la foto de la notificación. El bot
los mandaba vacíos: Baileys los calcula con sharp o jimp, y en la VPS no hay
ninguno (cada foto intentaba los dos, fallaba y antes copiaba la foto entera a
un temporal para nada), y los vídeos van con `jpegThumbnail: null` para que
Baileys no lance su ffmpeg. Ahora `utils/miniatura.js`:

- **Un ffmpeg, a prioridad baja, da la miniatura (160 px de lado largo, unos
  pocos KB), el tamaño y la duración.** Medido: abrir un vídeo y sacar ese
  fotograma (57 ms en un MP4 de 12 s) cuesta menos que la lectura vacía
  `-t 0 -f null` (74 ms) que hacía `analizarMedio` de redes, y arrancar ffmpeg
  ya son 46. Así que redes analiza con esto y la miniatura le sale gratis, y lo
  que se lee de la salida es lo mismo de antes, comprobado campo a campo con
  el ffmpeg de la VPS y con el de 2018.
- **Lo ya sondeado no se repite** (por ruta, tamaño y fecha): un vídeo de redes
  se analizaba dos, tres y cuatro veces por el camino.
- **Con tope** (1,5 s una foto, 3 s un vídeo): si no llega, la foto sale con el
  tamaño leído de su cabecera (JPEG, PNG, WebP y GIF, sin decodificar nada) y
  la miniatura en `null`, que tampoco hace copiar nada a Baileys.
- **Lo reenviado lleva lo del original** (`paraReenviar`): `!k`, el `!tagall`
  con foto, vídeo o audio y la foto o el vídeo de ver una vez de `!toimg` y
  `!tovid`. La nota de voz sigue siendo nota de voz, con su onda y su duración.
- En un álbum, la vista de cada foto se prepara mientras sube la anterior.
- `!tovid` y el GIF de `!toimg` salían sin tamaño, como los gif de `!x` que
  no se dibujaban; ahora llevan los suyos.
- **`!play` manda la duración que ya mide** el descargador (para tirar los
  avances de 30 s), y la caché la guarda: sin ella Baileys copiaba la canción
  entera a un temporal para calcularla.

La capa 181 lo prueba con ficheros de verdad; la 74, que un vídeo ya analizado
sale con su vista sin otro ffmpeg; la 50 y la 58, que ningún
vídeo sale con la miniatura en `undefined`.

## Las fotos de ver una vez, en disco (15 nov)

En el grupo del dueño todas las fotos van en ver una vez (es la regla, y el bot
borra las que no). El bot guarda cada una al llegar, y `!s` y `!toimg` la
sacan de esa copia. **Las fotos de ver una vez no reciben ni el visto ni el
«abierto»** (dueño, 15 nov: «quita del visto lo de las fotos… solo las
fotos»): el `played` la marca «Abierta» y con él muere el enlace. Los vídeos
de ver una vez siguen con su visto y su abierto. Capa 115.

Cada foto o vídeo de ver una vez que llega deja una línea en el log, antes de
cualquier puerta: `ver una vez: llega image (notify) · clave sí · ruta sí`.
Si `/toimg` falla, `pm2 logs bot | grep "ver una vez"` dice si al bot le llegó
la foto (sin línea, no llegó; «clave no», llegó vacía; «clave sí», el fallo es
del bot). La copia vivía solo en memoria, con sitio para
las ocho últimas, y cada reinicio la tiraba: responder a una foto de hace un
rato fallaba siempre. Ahora va también a `data/verUnaVez/` (fuera del
respaldo), con seis horas de vida, 400 ficheros y 300 MB como mucho; lo
caducado o lo que sobra se barre. Cada fallo al bajar deja su motivo en
`data/fallosMedios.json` («sin clave», «enlace muerto y sin copia», «no se
guardó al llegar», «llegó sin clave»), y `npm run estado` lo resume. Capa 166.
«Llegó sin clave» es que a la foto, al llegar al bot, ya le faltaba con qué
bajarla: eso no lo arregla el código del bot.

**El aviso vacío pisaba a la foto** (15 nov, alerta roja). Con la copia en
disco, `!toimg` siguió fallando con una foto mandada el mismo minuto: en la
VPS, todo «sin clave» por la cita y ninguna copia guardada al llegar. La
causa: a un dispositivo vinculado, WhatsApp le manda cada foto de ver una vez
dos veces con el mismo id, la de verdad (cifrada, con su clave) y un aviso
vacío (`<unavailable type="view_once">`; Baileys PR #2435, capturado en
WhatsApp Desktop). Baileys procesa cada mensaje con su búfer de eventos
encendido, y ahí un `messages.upsert` con el mismo id sustituye entero al
anterior (`Utils/event-buffer.js`). El aviso llegaba detrás y el bot solo
veía un mensaje vacío con `key.isViewOnce`, que `handleMessage` tira. Por
eso en octubre funcionaba «a veces». Reproducido con el búfer real de
Baileys rc14 en la capa 170.

El arreglo va delante del búfer: `utils/verUnaVez.js` (`instalarFiltro`, que
`bot.js` pone nada más crear el socket, sin un `await` en medio) envuelve
`sock.ev.emit`. La foto de verdad se guarda en cuanto aparece, y el aviso
vacío de una foto que ya llegó no entra. Si llega antes el aviso, la foto lo
sustituye en el búfer, como debe. Ningún otro mensaje se toca. `/s` y
`/toimg` sacan la foto de la copia aunque la cita venga sin clave.

Si de una foto solo llega el aviso, sale un WARN en el log («solo le llegó
el aviso vacío», y si la foto llegó cifrada y no se pudo abrir), se apunta
para `npm run estado` (fotos recibidas, avisos apartados y fotos de las que
solo llegó el aviso) y `/s` y `/toimg` contestan «Esa foto de ver una vez no
me llegó: WhatsApp no se la pasa al bot.». **En la VPS del dueño es lo que
pasa** (15 nov: dos de dos, «la foto no llegó»): a este bot WhatsApp no le
manda la foto. Al teléfono del número no se le pide: se probó y no la
devuelve, y el dueño no quiere depender de él.

**La vía que queda es la de los otros bots: la foto citada en una
respuesta.** Quien responde a una foto de ver una vez lleva la foto citada
en su mensaje, con su clave, si su móvil la tiene (no es suya y no la ha
abierto). `guardarDeCita` la guarda bajo el id de la foto venga en la
respuesta que venga, comando o no, así que el `/toimg` de después la saca
aunque su propia cita venga sin clave. Capas 169 y 170.

**La identidad Android no hace falta y el dueño no la quiere** (15 nov: «no
cambies el bot a Android»). Baileys rc14 deja presentarse como Android
(`Browsers.android`, PR #2201, experimental), porque a ese tipo de
dispositivo WhatsApp no le manda el aviso vacío. Está detrás de `WA_DISPOSITIVO=android` en el
`.env`, apagado: cambia la huella del número y hay que volver a vincular (la
sesión vieja se aparta con `mv`), y tras vincular, durante unas horas o días,
muchos mensajes de grupo no se podrán abrir hasta que la gente le reparta su
clave al dispositivo nuevo. No se enciende sin que lo pida el dueño. Capa 167.

**Las guarda el guardián** (16 nov, dueño: «intenta arreglar esto vía
guardián»). El guardián es otra cuenta, en los mismos grupos, y no importa
qué huella tenga: se vincula como Android (`Browsers.android`, el mismo de
`WA_DISPOSITIVO`) para que le llegue la foto entera. Envuelve `sock.ev.emit`
como el bot y, de cada foto o vídeo de ver una vez de un grupo, la baja al
llegar (de la red al disco, sin pasarla entera por memoria, hasta tres a la
vez y con el tope de 24 MB) a `data/verUnaVez/<id>.bin`, que es donde el bot ya
busca su copia. El id es el mismo para todos los del grupo: el `/toimg` de
quien responda la saca, la haya abierto o no. Mientras baja deja
`<id>.pend`, y el bot espera hasta 25 s en vez de contestar. Barre la
carpeta con las mismas reglas que el bot (6 h, 400 ficheros, 300 MB). No abre
nada, no manda vistos y no contesta. Solo lo hace con el bot en la misma
máquina (su latido): en la de otra persona no guarda fotos de nadie. Repone
sus claves de un solo uso como el bot (200 → 812), para que la gente le pueda
repartir su clave de grupo al dispositivo nuevo.

La sesión guarda como qué se vinculó (`data/authGuardian/dispositivo.json`;
sin él, navegador) y **no cambia sola**. `npm run vincular-guardian`, con el
móvil del guardián delante, arma la vinculación y reinicia el guardián; este
aparta la sesión de navegador (`data/authGuardian.navegador-<fecha>`, se
mueve, no se borra), pide el código y el script lo enseña y espera a que se
complete. Con `GUARDIAN_DISPOSITIVO=navegador` se vincula como antes.

Si la vinculación no se completa, `npm run vincular-guardian` devuelve sola la
sesión apartada (`-- --volver` lo hace a mano, y no toca una sesión buena): el
guardián no se queda nunca sin proteger. Con `npm run vincular-guardian -- +<número>` el número se
escribe en el .env (`GUARDIAN=`, en su línea) y el script enseña para qué
número pide el código, que tiene que ser el del móvil donde se escribe.

**Los códigos no existían** (16 nov). Con la cara de navegador y el número
bien puesto, el móvil siguió contestando «No se pudo vincular el
dispositivo». La causa: `requestPairingCode` de Baileys se inventa el código,
manda la petición con `sendNode` y lo devuelve sin esperar a WhatsApp. Si
WhatsApp la rechaza (`bad-request`: un nombre sin sistema operativo como el
«Android (14)» de `Browsers.android`, o demasiados códigos seguidos para el
número), el código que se enseña no vale. `pedirCodigo` hace lo mismo que
Baileys (mismas claves y cifrado, así que Baileys completa la vinculación)
pero con `query`, que espera la respuesta y falla con el error de WhatsApp,
y con lo que aceptó whatsapp-rust (#601, #979): `companion_platform_id` 1 y
«Chrome (Android)», sistema «Android» en el registro. Si WhatsApp dice que
no, `npm run vincular-guardian` enseña el motivo, no un código. El PR de
Baileys que trajo Android (#2201) se llama «can receive viewonce», y quien
lo probó dice que llega sin responder a la foto; también, que con código
de vinculación no iba bien: es esto.

`npm run estado` dice si sigue como navegador, cuántas fotos le llegan y guarda, de
cuántas solo le llega el aviso (entonces Android tampoco sirve) y cuántos
mensajes de grupo no pudo abrir. Capa 174.
