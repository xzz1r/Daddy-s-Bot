#!/usr/bin/env node
// Revisión de estado de la VPS. Un solo comando que contesta lo único que
// importa: ¿está todo bien puesto o falta algo?
//
//   npm run estado
//
// Existe porque verificar a mano — mirar el commit, contar las keys del .env,
// buscar si pm2-logrotate quedó instalado, comprobar el disco — son seis cosas
// distintas en seis sitios distintos, y cualquiera de ellas se olvida. Aquí
// salen todas juntas con un ✔ o una ✘ delante.
//
// NUNCA imprime una key ni ningún secreto: solo dice cuántas hay y si valen.

const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

// EL .env, CARGADO ANTES QUE NADA. `index.js` es el unico sitio que llamaba a
// dotenv, asi que cualquier comprobacion de aqui que preguntara por una
// variable del .env veia el entorno pelado y contestaba "no esta puesta" con la
// variable puesta. Se colo asi la de las APIs de redes: `estado` pedia instalar
// yt-dlp a quien ya lo tenia resuelto por fuera.
//
// No pisa lo que ya venga del entorno: dotenv solo rellena lo que falta.
try { require('dotenv').config({ path: path.join(__dirname, '../.env'), quiet: true }); } catch { /* sin dotenv o sin .env: se sigue igual */ }

const RAIZ = path.join(__dirname, '..');
// Todo lleva timeout: si la red va mal, `git fetch` puede quedarse colgado
// minutos y esta revisión tiene que terminar siempre, aunque sea con dudas.
const sh = (cmd, ms = 15000) => {
  try { return execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: ms }).trim(); }
  catch { return ''; }
};

let problemas = 0, avisos = 0;

// LAS LINEAS DEL LOG, YA LEIDAS (16 nov). El dueño: «me mola que en cada
// actualización me salten los errores que haya en el bot, así no debo usar
// comandos por separado». Los avisos decian «pm2 logs bot … | grep …»: ahora
// estado lo hace él y enseña las ultimas lineas que vienen al caso.
let logBot = null;
function delLog(patron, n = 3) {
  if (logBot === null) logBot = sh('pm2 logs bot --lines 4000 --nostream 2>/dev/null', 25000) || '';
  const re = patron instanceof RegExp ? patron : new RegExp(String(patron).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const lineas = logBot.split('\n').filter((l) => re.test(l))
    .map((l) => l.replace(/^\s*\d+\|[\w-]+\s*\|\s*/, '').trim().slice(0, 220));
  return lineas.slice(-n);
}
const enElLog = (patron, n = 3, siNo = 'todavía no hay líneas de esto en el log') => {
  const l = delLog(patron, n);
  return l.length ? `en el log:\n        ${l.join('\n        ')}` : siNo;
};

// DOS SALIDAS, UNA SOLA PASADA DE COMPROBACIONES.
//
// Esto imprimia cuarenta lineas para decir "va bien", y cuarenta lineas de "✔"
// se leen igual que ninguna: lo que importa —lo que hay que arreglar— quedaba
// enterrado entre lo que ya funciona. En el movil, que es donde se mira, ni se
// ve sin hacer scroll.
//
// Por defecto sale un resumen: las tres cosas que hay que saber y TODO lo que
// pide atencion, sin una sola linea de relleno. El detalle completo sigue
// entero detras de `-v`, que es cuando de verdad hace falta: cuando algo falla
// y hay que ver por donde.
//
// No hay dos juegos de comprobaciones: se hacen una vez y se guardan. Un
// resumen que se calculara aparte acabaria diciendo algo distinto del detalle,
// y entonces no se podria confiar en ninguno de los dos.
const DETALLE = process.argv.includes('-v') || process.argv.includes('--todo');
const items = [];          // { tipo, texto, arreglo, seccion, clave }
let seccion = '';

const C = { ok: '\x1b[32m✔\x1b[0m', mal: '\x1b[31m✘\x1b[0m', avi: '\x1b[33m!\x1b[0m' };
function anota(tipo, texto, arreglo, clave = false) {
  items.push({ tipo, texto, arreglo, seccion, clave });
  if (!DETALLE) return;
  const marca = tipo === 'ok' ? C.ok : tipo === 'mal' ? C.mal : C.avi;
  console.log(`  ${marca}  ${texto}`);
  if (arreglo) console.log(`      \x1b[36m→ ${arreglo}\x1b[0m`);
}
// `clave` marca las lineas que van en el resumen aunque esten bien (las de
// *!k número* también, 29 nov: sin -v no salían y no se veía nada). El
// resto de los ✔ solo se ven con -v.
const bien  = (t, clave = false) => anota('ok', t, null, clave);
const mal   = (t, arreglo) => { problemas++; anota('mal', t, arreglo); };
const aviso = (t, arreglo) => { avisos++; anota('aviso', t, arreglo); };
const titulo = (t) => { seccion = t; if (DETALLE) console.log(`\n\x1b[1m${t}\x1b[0m`); };

if (DETALLE) console.log('\n\x1b[1mESTADO DEL BOT\x1b[0m');

// ─── Código ──────────────────────────────────────────────────────────────────
titulo('Código');
const local = sh('git -C ' + RAIZ + ' rev-parse --short HEAD');
const rama = sh('git -C ' + RAIZ + ' rev-parse --abbrev-ref HEAD');
if (!local) {
  mal('esto no parece un repositorio git');
} else {
  sh(`git -C ${RAIZ} fetch origin ${rama} --quiet`, 20000);
  const remoto = sh(`git -C ${RAIZ} rev-parse --short origin/${rama}`);
  const detras = Number(sh(`git -C ${RAIZ} rev-list --count HEAD..origin/${rama}`) || 0);
  if (!remoto) aviso(`commit ${local} (no pude consultar el remoto: ¿sin internet?)`);
  else if (detras === 0) bien(`commit ${local} — al día`, true);
  else mal(`commit ${local}, faltan ${detras} ${detras === 1 ? 'actualización' : 'actualizaciones'} (la última es ${remoto})`,
    `git pull origin ${rama} && npm install --omit=dev && pm2 restart all --update-env`);

  // Decir "hay cambios locales" sin decir CUÁLES no sirve de nada: nadie sabe
  // qué mirar. Se listan. Y package-lock.json va aparte porque lo reescribe
  // `npm install` él solo: no es un cambio de nadie y avisar de eso es ruido.
  const sucio = sh(`git -C ${RAIZ} status --porcelain`).split('\n').filter(Boolean);
  const soloLock = sucio.length > 0 && sucio.every(l => /package-lock\.json$/.test(l));
  if (soloLock) {
    bien('sin cambios propios (npm reescribió package-lock.json, es normal)');
  } else if (sucio.length) {
    // Se trima CADA línea antes de quitarle el estado. `sh()` trima la salida
    // entera, así que la primera línea llega ya sin su espacio inicial y las
    // demás no: cortar por posición fija dejaba una "M" pegada al primer nombre.
    aviso(`hay cambios locales sin guardar: ${sucio.map(l => l.trim().replace(/^\S+\s+/, '')).join(', ')}`,
      'git checkout -- .   (los descarta y deja el pull limpio)');
  } else {
    bien('sin cambios locales');
  }
}

// ─── Configuración ───────────────────────────────────────────────────────────
titulo('Configuración (.env)');
const envPath = path.join(RAIZ, '.env');
if (!fs.existsSync(envPath)) {
  mal('no existe el fichero .env', 'cp .env.example .env  y rellénalo');
} else {
  const env = {};
  for (const linea of fs.readFileSync(envPath, 'utf8').split('\n')) {
    const m = linea.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)$/);
    if (m) env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
  }

  // Keys de RapidAPI: se cuentan, NO se enseñan.
  const keys = String(env.RAPIDAPI_KEY || '').split(',').map(s => s.trim()).filter(Boolean);
  // YA NO HAY RESPALDO, asi que esto dejo de ser un aviso y paso a ser un fallo:
  // sin key, *!play* no funciona. Antes caia a SoundCloud, que contestaba otra
  // cancion quince segundos tarde.
  if (!keys.length) mal('sin RAPIDAPI_KEY: !play NO funciona (ya no hay respaldo)', 'añade la key al .env');
  else if (keys.length === 1) aviso('solo 1 key de RapidAPI: cuando agote el cupo del mes, !play deja de funcionar',
    'pon una segunda separada por coma: RAPIDAPI_KEY=una,otra');
  else bien(`${keys.length} keys de RapidAPI — cuando una agota el cupo, salta a la siguiente`);
  const cortas = keys.filter(k => k.length < 30).length;
  if (cortas) mal(`${cortas} de las keys parece incompleta (menos de 30 caracteres)`, 'revisa que no falte ningún trozo al pegarla');

  // !play QUE NO SALIÓ (20 nov): qué se pidió, qué vídeos se probaron y qué
  // contestó la API. Del «No encontré esa canción» de «hotline bling» no
  // quedaba nada que mirar salvo el log.
  try {
    let fp = [];
    try { fp = JSON.parse(fs.readFileSync(path.join(RAIZ, 'data/playFallos.json'), 'utf8')); } catch { fp = []; }
    fp = (Array.isArray(fp) ? fp : []).filter((x) => x && x.ts >= Date.now() - 24 * 3600000);
    const POR = { 'no-baja': 'encontrada pero no se pudo bajar', 'no-encontrada': 'no salió nada en YouTube', 'sin-cuota': 'sin cupo', ocupado: 'el servicio iba saturado', red: 'fallo de red', grande: 'pesa más de 16 MB', edad: 'YouTube pide verificar la edad en todas las subidas' };
    const fallidas = fp.filter((x) => x.causa);
    const salvadas = fp.filter((x) => x.salio);
    const intentos = (x) => (x.intentos || []).slice(0, 3).map((i) => `«${i.titulo || i.id}» → ${i.motivo}`).join('; ');
    if (fallidas.length) {
      const u = fallidas[fallidas.length - 1];
      aviso(`!play: ${fallidas.length} canción(es) sin salir en 24 h; la última, «${u.consulta}»: ${POR[u.causa] || u.causa}${intentos(u) ? ` (${intentos(u)})` : u.motivo ? ` (no llegó a probar ninguna subida: «${u.motivo}»)` : ''}`,
        'pásale esta línea a quien mantenga el bot');
    }
    if (salvadas.length) {
      const u = salvadas[salvadas.length - 1];
      bien(`!play: ${salvadas.length} salieron con otra subida de la misma canción porque la primera no se pudo bajar (la última, «${u.consulta}»: ${intentos(u)})`);
    }
  } catch { /* sin datos */ }

  // ─── EL TIER, CON SUS NUMEROS ENMASCARADOS ────────────────────────────
  //
  // «OWNER_NUMBER configurado» era todo lo que decia esto, y no vale para la
  // pregunta que se hace de verdad: ¿estan mis DOS lineas puestas, y quien mas
  // hay en el tier? OWNER_NUMBER acepta lista desde que el dueño tiene dos
  // numeros propios, asi que un simple «configurado» tapa el caso de que la
  // segunda se haya quedado fuera — y eso no falla por ningun sitio: el bot
  // funciona igual, solo que desde ese numero el dueño cuenta en su propio
  // !count, paga los comandos y las explicitas le pueden apuntar.
  //
  // Y lo enseña ENMASCARADO, a los dos ultimos digitos, por lo mismo que el
  // informe de !diag: este comando acaba pegado en un chat mas veces de las
  // que parece, y con los dos ultimos basta para reconocer un numero propio.
  //
  // Existe tambien para no depender de un `node -e` escrito a mano: uno sin
  // `require('dotenv')` delante lee la configuracion SIN el .env y contesta el
  // numero de ejemplo de config.js, que es un +54 que no es de nadie. Paso.
  const propias = String(env.OWNER_NUMBER || '').split(',').map(n => n.replace(/\D/g, '')).filter(Boolean);
  const codueños = String(env.CO_OWNERS || '').split(',').map(n => n.replace(/\D/g, '')).filter(Boolean)
    .filter(n => !propias.includes(n));
  const cola = (ns) => ns.map(n => `+${n.slice(0, 2)} …${n.slice(-2)}`).join(' y ');
  if (!propias.length) {
    mal('falta OWNER_NUMBER: el bot no sabe quién es el dueño', 'añádelo al .env');
  } else {
    const raros = propias.filter(n => n.length < 8 || n.length > 15);
    if (raros.length) {
      mal(`OWNER_NUMBER tiene ${raros.length} número(s) con una longitud imposible`,
        'repásalo: se esperan de 8 a 15 dígitos, con o sin el + y los espacios');
    } else if (propias.length === 1) {
      bien(`dueño: ${cola(propias)}`, true);
    } else {
      bien(`dueño: ${propias.length} líneas suyas — ${cola(propias)}`, true);
    }
    // Un numero en las dos listas no es un fallo —config.js lo quita de
    // CO_OWNERS— pero deja el .env diciendo una cosa y el bot haciendo otra.
    const enLasDos = String(env.CO_OWNERS || '').split(',').map(n => n.replace(/\D/g, ''))
      .filter(n => propias.includes(n));
    if (enLasDos.length) {
      aviso(`${enLasDos.length} número(s) están en OWNER_NUMBER y en CO_OWNERS a la vez`,
        'el bot los cuenta solo como dueño; quítalos de CO_OWNERS para que el .env diga lo mismo');
    }
  }
  if (codueños.length) bien(`co-dueños: ${codueños.length} (…${codueños.map(n => n.slice(-2)).join(', …')})`);
  else bien('sin co-dueños: el tier es solo del dueño');

  // SHIP_ALTO se comprueba aqui porque es la unica pieza de configuracion que no
  // se puede verificar de ninguna otra forma: si el bot no la ve, el !ship sale
  // bajo — que es EXACTAMENTE lo que sale cuando la config esta bien y el amaño
  // no aplica. Un fallo indistinguible del funcionamiento normal es un fallo que
  // no se descubre nunca, asi que se dice aqui.
  //
  // NO SE IMPRIME EL NUMERO. Es de un tercero y este comando se enseña en
  // capturas; con saber que esta y cuantos hay basta para comprobar la config.
  const shipAlto = (env.SHIP_ALTO || '').split(',').map(n => n.replace(/\D/g, '')).filter(Boolean);
  if (shipAlto.length) {
    const raros = shipAlto.filter(n => n.length < 8 || n.length > 15);
    if (raros.length) {
      mal(`SHIP_ALTO tiene ${raros.length} número(s) con una longitud imposible`,
        'repásalo: se esperan de 8 a 15 dígitos, con o sin el + y los espacios');
    } else {
      bien(`SHIP_ALTO: ${shipAlto.length} número(s) con ship amañado al alza`);
    }
  }

  // El menú y !adm se lo enseñan a todo el grupo: con uno de casa, el bot no lo saca.
  const contacto = (env.CONTACTO || '').replace(/\D/g, '');
  const deCasa = [...propias, ...codueños, (env.GUARDIAN || '').replace(/\D/g, '')].filter(Boolean);
  if (contacto && deCasa.some(n => n.slice(-8) === contacto.slice(-8))) {
    aviso(`CONTACTO es uno de tus números (…${contacto.slice(-2)}): el menú no lo enseña, para no decir quién lleva el bot`,
      'deja CONTACTO vacío en el .env, o pon uno que no sea tuyo');
  }
}

// ─── EL CONTADOR DE REINICIOS NO ES UNA MEDIDA, ES UNA CICATRIZ ──────────────
//
// `restart_time` de pm2 es ACUMULADO desde que se creó el proceso, y no baja
// nunca: ni con `pm2 restart`, ni con un despliegue, ni cuando se arregla lo
// que estaba tirando el proceso. Solo lo pone a cero `pm2 reset <app>`.
//
// Esto lo aprendimos caro. El guardián estuvo con el techo de RAM 9 MB por
// debajo de su propio consumo, pm2 lo mataba y lo levantaba en bucle, y el
// contador llegó a 2954. Se arregló el techo… y el aviso siguió saliendo igual,
// porque 2954 es historia, no presente. Un aviso que no se apaga al arreglar la
// causa no es un aviso: es ruido, y el ruido se acaba ignorando justo el día
// que dice la verdad.
//
// Así que lo que se mira es el RITMO: cuánto ha subido el contador desde la
// última vez que se miró. Eso sí distingue "esto está pasando ahora" de "esto
// pasó y ya está resuelto".
const MARCA = path.join(RAIZ, 'data/estadoReinicios.json');
function reinicios(quien, ahora, tope, arreglo) {
  let previo = {};
  try { previo = JSON.parse(fs.readFileSync(MARCA, 'utf8')); } catch {}
  const antes = previo[quien];
  const guardar = () => {
    previo[quien] = { n: ahora, ts: Date.now() };
    try { fs.writeFileSync(MARCA, JSON.stringify(previo, null, 2)); } catch {}
  };

  // Sin marca previa, o con el contador por debajo del que había (alguien hizo
  // `pm2 reset`, o pm2 recreó el proceso): no hay ritmo que medir todavía.
  if (!antes || ahora < antes.n) {
    guardar();
    if (ahora > 200) {
      aviso(`${quien}: ${ahora} reinicios acumulados, pero no sé de cuándo son`,
        `pm2 reset ${quien === 'guardián' ? 'guardian' : 'bot'}   ← pone el contador a cero y así el próximo aviso significa algo`);
    } else bien(`${quien}: ${ahora} reinicios acumulados (primera medida)`);
    return;
  }

  const subio = ahora - antes.n;
  const horas = Math.max(1, Math.round((Date.now() - antes.ts) / 3600000));
  guardar();
  if (subio > tope) {
    aviso(`${quien}: ${subio} reinicios en las últimas ${horas} h, y eso no son despliegues`, arreglo);
  } else if (subio > 0) {
    bien(`${quien}: ${subio} reinicio(s) en ${horas} h (los despliegues cuentan)`);
  } else {
    bien(`${quien}: sin reiniciarse desde hace ${horas} h`);
  }
}

// ─── Proceso ─────────────────────────────────────────────────────────────────
titulo('Proceso');
let lista = [];
try { lista = JSON.parse(sh('pm2 jlist') || '[]'); } catch {}
const bot = lista.find(p => p.name === 'bot') || lista[0];
if (!bot) {
  mal('pm2 no tiene ningún proceso levantado', 'pm2 start ecosystem.config.js && pm2 save');
} else {
  const env = bot.pm2_env || {};
  if (env.status === 'online') {
    const mins = Math.floor((Date.now() - (env.pm_uptime || Date.now())) / 60000);
    const tiempo = mins >= 1440 ? `${Math.floor(mins / 1440)}d` : mins >= 60 ? `${Math.floor(mins / 60)}h` : `${mins}min`;
    bien(`en marcha desde hace ${tiempo}`, true);
  } else {
    mal(`${bot.name} está en estado "${env.status}"`, 'pm2 logs --lines 50   para ver por qué');
  }

  const ram = Math.round((bot.monit?.memory || 0) / 1024 / 1024);
  if (ram > 400) aviso(`usando ${ram} MB de RAM, va justo`, 'pm2 restart all');
  else bien(`${ram} MB de RAM`);

  reinicios('bot', env.restart_time || 0, 3, 'pm2 logs bot --err --lines 50');

  // pm2 tiene que saber que una salida con 78 es «déjalo parado» (ver
  // pararElProceso en bot.js). Si el proceso se creó antes de que el
  // ecosystem lo dijera, un restart no siempre le aplica la opción.
  if (env.max_memory_restart && !(Array.isArray(env.stop_exit_codes) ? env.stop_exit_codes : [env.stop_exit_codes]).map(Number).includes(78)) {
    aviso('pm2 no tiene el 78 en stop_exit_codes del bot: si WhatsApp rechaza la cuenta, lo volverá a levantar sin parar',
      'pm2 delete bot && pm2 start ecosystem.config.js --only bot && pm2 save');
  }

  if (!env.max_memory_restart) {
    aviso('arrancado sin ecosystem.config.js: no hay tope de RAM ni de logs',
      'pm2 delete all && pm2 start ecosystem.config.js && pm2 save');
  } else bien('arrancado con ecosystem.config.js (tope de RAM puesto)');
}

// ─── Espacio que se puede recuperar ──────────────────────────────────────────
//
// Dos cosas concretas, y las dos hay que mirarlas EN LA MAQUINA porque dependen
// de lo que haya instalado. Van aquí y no en un informe suelto porque un dato
// que solo existe en una conversación se pierde; en `npm run estado` lo vuelves
// a ver cada vez que miras cómo va el bot.
{
  // 1. Objetos sueltos de git. Un `git gc` los empaqueta y no toca ni la
  //    historia ni el árbol de trabajo.
  const cuenta = sh('git count-objects -v') || '';
  const sueltos = Number((cuenta.match(/^count:\s*(\d+)/m) || [])[1] || 0);
  const kb = Number((cuenta.match(/^size:\s*(\d+)/m) || [])[1] || 0);
  if (sueltos > 800) {
    // Ya no se pide a mano: lo empaqueta el propio despliegue al final, con el
    // bot ya verificado. Se sigue diciendo porque entre despliegue y despliegue
    // vuelven a acumularse y conviene ver cuánto.
    aviso(`${sueltos} objetos sueltos de git ocupando ${Math.round(kb / 1024)} MB`,
      'npm run update   ← los empaqueta solo al terminar');
  }

  // 2. El ffmpeg empaquetado ocupa 65 MB y SOLO trae ffmpeg, no ffprobe. El bot
  //    necesita ffprobe (la duración del audio y el sondeo de vídeo), así que si
  //    funcionan es porque ya hay un ffmpeg del sistema — y ese trae los dos.
  //    En ese caso los 65 MB son una segunda copia que no abre nadie.
  //
  //    Ya no se decide a mano. El despliegue borra la carpeta cuando esta
  //    máquina tiene ffmpeg Y ffprobe propios, y lo hace ANTES del `check`: si
  //    el del sistema no sirviera, el check sale rojo, el despliegue se para sin
  //    tocar el proceso que corre, y la siguiente pasada lo reinstala. Aquí solo
  //    queda decirlo si por lo que sea sigue ahí.
  const hayFfprobe = !!sh('command -v ffprobe 2>/dev/null');
  let pesaEmpaquetado = 0;
  try {
    const dir = path.join(RAIZ, 'node_modules/@ffmpeg-installer');
    if (fs.existsSync(dir)) {
      const du = sh(`du -sm ${JSON.stringify(dir)} 2>/dev/null`) || '';
      pesaEmpaquetado = Number((du.match(/^(\d+)/) || [])[1] || 0);
    }
  } catch { /* si no se puede medir, no se dice nada */ }
  if (pesaEmpaquetado > 20 && hayFfprobe) {
    aviso(`el ffmpeg empaquetado ocupa ${pesaEmpaquetado} MB y esta máquina ya tiene ffmpeg propio (ffprobe responde)`,
      'npm run update   ← lo quita solo, y si el del sistema fallara el check lo pararía antes de reiniciar');
  } else if (pesaEmpaquetado > 20) {
    bien(`el ffmpeg empaquetado (${pesaEmpaquetado} MB) hace falta: aquí no hay ffprobe del sistema`);
  }
}

// ─── yt-dlp: lo que hace funcionar !play, !tt, !ig y !pin ────────────────────
//
// No es una dependencia de npm, asi que `npm install` no lo trae y nada se queja
// si falta: el respaldo de !play y los tres comandos de redes se caen de uno en
// uno, cada uno con su propio "no pude traerlo", y desde fuera parece que las
// webs van mal. Aqui se dice una vez y claro.
{
  // SE PREGUNTA POR LA MISMA FUNCION QUE USA EL BOT, no por `command -v`.
  //
  // Esto fallo el dia del estreno: `pip install --user` deja yt-dlp en
  // ~/.local/bin, que esta en el PATH de la terminal del dueño pero no en el que
  // heredo el demonio de pm2. `command -v` desde aqui decia que si, el bot decia
  // que no, y las dos cosas eran verdad. Una comprobacion que mira un sitio
  // distinto del que mira el bot no comprueba nada.
  let donde = null;
  let autonomo = false;
  try {
    const dl = require(path.join(RAIZ, 'src/utils/downloader'));
    donde = dl.hayYtDlp() ? dl.YT_DLP : null;
    autonomo = Boolean(donde) && dl.esYtDlpAutonomo(donde);
  } catch { donde = sh('command -v yt-dlp 2>/dev/null'); }
  if (!donde) {
    // QUE FALTE NO ES LO MISMO PARA TODOS. Quien tenga API de terceros puesta en
    // las tres plataformas no necesita yt-dlp para nada de redes; !play solo lo
    // usa de colchon, para resolver el id cuando el HTML de YouTube no lo da.
    // Decirle «te faltan tres
    // comandos» a quien no le faltan es como se enseña a ignorar los avisos.
    // El comando NO se deduce del nombre de la plataforma: `!tt` no es
    // «tiktok».slice(0,2). Escrito asi salia «!ti, !in, !pi», tres comandos que
    // no existen, en el aviso que se supone que te dice que escribir.
    const COMANDO = { tiktok: '!tt', instagram: '!ig', pinterest: '!pin', x: '!x' };
    let sinApi = ['tiktok', 'instagram', 'pinterest', 'x'];
    try {
      const { hayApi } = require(path.join(RAIZ, 'src/utils/redes'));
      sinApi = sinApi.filter((x) => !hayApi(x));
    } catch { /* módulo nuevo o .env sin cargar: se avisa de las tres */ }
    aviso(sinApi.length
      ? `falta yt-dlp: ${sinApi.map((x) => COMANDO[x]).join(', ')} no pueden bajar nada, y !play se queda sin el colchón que resuelve el id`
      : 'falta yt-dlp: las redes van por API, pero !play se queda sin el colchón que resuelve el id',
      'pipx install yt-dlp   (o: pip install --user yt-dlp)');
  } else {
    // Y la VERSION importa mas que en otros sitios: TikTok e Instagram cambian
    // a menudo y una copia de hace medio anyo deja de sacar el video sin decir
    // por que. El formato de version de yt-dlp es la fecha, asi que se lee.
    const v = (sh(`${donde} --version 2>/dev/null`) || '').trim();
    const m = /^(\d{4})\.(\d{2})\.(\d{2})/.exec(v);
    const dias = m ? Math.round((Date.now() - Date.UTC(+m[1], +m[2] - 1, +m[3])) / 86400000) : null;
    // DOS TRAMOS, Y EL PRIMERO AVISA ANTES DE QUE SE ROMPA. Esto tenia un solo
    // corte a los 120 dias, que son cuatro meses: para entonces TikTok e
    // Instagram ya han cambiado varias veces y el dueño lleva semanas viendo
    // fallar *!tt* sin que nada le diga por que. yt-dlp saca version estable
    // casi cada mes, asi que a los 60 dias ya vas tres o cuatro por detras —
    // eso es un aviso, no una alarma. A los 120 si es un fallo.
    if (dias != null && dias > 120) {
      mal(`yt-dlp es de hace ${dias} días (${v}): TikTok e Instagram ya han cambiado y *!tt* / *!ig* fallarán sin decir por qué`,
        'pipx upgrade yt-dlp   (o: pip install -U yt-dlp)');
    } else if (dias != null && dias > 60) {
      aviso(`yt-dlp es de hace ${dias} días (${v}): va tocando, antes de que empiece a fallar`,
        'pipx upgrade yt-dlp   (o: pip install -U yt-dlp)');
    } else bien(`yt-dlp ${v || 'presente'}`);
    // Y CUÁL DE LOS TRES. El binario autónomo descomprime Python entero en cada
    // llamada: más de un segundo por vídeo solo en arrancar (ver
    // esYtDlpAutonomo). El de pipx va en ~/.local/bin, que el bot mira primero.
    if (autonomo) {
      aviso('yt-dlp es el binario autónomo: descomprime Python entero en cada !tt, !ig, !x y !pin, y eso es más de un segundo por vídeo antes de empezar',
        'sudo apt install -y pipx && pipx install yt-dlp && pm2 restart bot');
    }
  }
}

// ─── Por qué no salen los vídeos de !tt, !ig y !pin ──────────────────────────
//
// Medido el día del estreno, desde esta misma clase de máquina y con yt-dlp al
// día: TikTok contesta «Unexpected response», Instagram pide sesión iniciada y
// el enlace corto de Pinterest acaba en la portada. Las tres bloquean a una IP
// de datacenter, que es lo que es una VPS. O sea que pedírselo directamente no
// es una vía peor: es una vía cerrada, y la API de terceros no es un adorno.
//
// El grupo no tiene por qué enterarse —al que pega el enlace le basta con «no
// pude»— pero el dueño sí, y no a base de bucear en el log.
{
  let fallos = {};
  let hayApi = () => false;
  let haySesionIg = () => false;
  let estadoSesionIg = () => null;
  let formaSesionIg = () => null;
  let estadoBloqueoIg = () => null;
  try {
    ({ ultimosFallos: fallos, hayApi, haySesionIg = haySesionIg, estadoSesionIg = estadoSesionIg, formaSesionIg = formaSesionIg, estadoBloqueoIg = estadoBloqueoIg } = require(path.join(RAIZ, 'src/utils/redes')));
    fallos = fallos();
  } catch { fallos = {}; }
  // LA SESIÓN DE INSTAGRAM (4 dic): lo +18 y lo restringido solo sale con ella.
  // Si la última vez que se usó Instagram no la aceptó, se dice aquí: en el
  // grupo solo se ve que «no se puede ver sin cuenta».
  // LA SESIÓN ESCRITA Y NO LEÍDA (9 dic: estaba en el .env y el bot no la
  // usaba). Se dice cómo es lo que hay, sin enseñarlo.
  const forma = formaSesionIg();
  if (forma && !forma.entendida) {
    mal(`INSTAGRAM_SESSIONID está en el .env, pero el bot no entiende el valor (${forma.largo} caracteres${forma.raros.length ? `; lleva ${forma.raros.join(', ')}` : ''})`,
      'pon solo el valor de la galleta sessionid, tal cual lo da Cookie-Editor: empieza por números y lleva %3A');
  } else if (forma && forma.lineas > 1) {
    aviso(`hay ${forma.lineas} líneas INSTAGRAM_SESSIONID en el .env (${forma.conValor} con valor): el bot usa la última que tiene algo`, 'deja una sola');
  }
  // EL BLOQUEO DE INSTAGRAM A ESTA MÁQUINA (9 dic). Mientras dura, el bot no le
  // pregunta sin sesión (solo una prueba cada media hora): los /reel/ siguen
  // saliendo por los espejos, los enlaces de compartir no.
  const bloqueoIg = estadoBloqueoIg();
  if (bloqueoIg && bloqueoIg.hasta > Date.now()) {
    aviso(`Instagram bloquea a esta máquina las visitas sin sesión${bloqueoIg.desde ? ` desde ${new Date(bloqueoIg.desde).toLocaleString('es-ES')}` : ''}: los enlaces de compartir de !ig no se abren, los /reel/ sí`,
      'el bot no le pregunta hasta que se levante (prueba una vez cada media hora); con INSTAGRAM_SESSIONID en el .env se abren igual');
  } else if (bloqueoIg && bloqueoIg.levantado && Date.now() - bloqueoIg.levantado < 24 * 3600000) {
    bien(`Instagram volvió a contestar a esta máquina sin sesión (${new Date(bloqueoIg.levantado).toLocaleString('es-ES')})`, true);
  }
  let sesion = haySesionIg() ? estadoSesionIg() : null;
  // LO DE ANTES DEL ARRANQUE NO VALE: con una galleta nueva y el bot
  // reiniciado, el rojo de la vieja se quedaba hasta el siguiente !ig +18.
  const arranqueBot = bot?.pm2_env?.pm_uptime || 0;
  if (sesion && arranqueBot && sesion.ts < arranqueBot) sesion = null;
  if (haySesionIg() && !sesion) bien('sesión de Instagram puesta (sin usar todavía desde que arrancó el bot)', true);
  if (sesion && sesion.estado !== 'vale') {
    mal(`la sesión de Instagram no entra (${sesion.estado === 'caducada' ? 'caducada' : 'Instagram no la acepta'}, ${new Date(sesion.ts).toLocaleString('es-ES')}): lo +18 de !ig no sale`,
      'pon otra en INSTAGRAM_SESSIONID (la galleta sessionid de instagram.com, de una cuenta secundaria mayor de edad) y reinicia el bot');
  } else if (sesion) {
    bien(`la sesión de Instagram entró la última vez (${new Date(sesion.ts).toLocaleString('es-ES')})`, true);
  }
  const COMANDO = { tiktok: '!tt', instagram: '!ig', pinterest: '!pin', x: '!x' };
  const RECIENTE = 7 * 24 * 3600000;
  // NI UN FALLO DE ANTES DE ESTE PROCESO. Paso justo al desplegar el arreglo de
  // Pinterest: `estado` seguia enseñando el «No video formats found» de doce
  // minutos antes y pidiendo una API que ya no hacia falta. Un fallo lo produjo
  // un codigo que puede que ya no exista, asi que acusar con el reinicio de por
  // medio es mandar a arreglar algo que igual esta arreglado.
  const desdeElArranque = bot?.pm2_env?.pm_uptime || 0;
  for (const [red, f] of Object.entries(fallos)) {
    if (!f || Date.now() - f.ts > RECIENTE) continue;
    if (desdeElArranque && f.ts < desdeElArranque) continue;
    const cuando = new Date(f.ts).toLocaleString('es-ES');
    const variable = `${red.toUpperCase()}_API`;
    // Instagram tiene ademas los espejos (21 oct): si tampoco lo dieron, el
    // arreglo es otro y se dice cual.
    const espejos = red === 'instagram' && /los espejos/.test(f.motivo || '')
      ? ' Y los espejos tampoco: si se repite, hay que cambiar ESPEJOS_IG en src/utils/redes.js' : '';
    // LO QUE NO SE VE SIN CUENTA NO ES UN FALLO DEL BOT (3 dic): privada, +18
    // o borrada. No se arregla con una API ni cambiando espejos, y en el grupo
    // ya se dijo así. Clave, para que salga sin -v.
    // LOS ENLACES DE COMPARTIR (9 dic). Desde la VPS del dueño Instagram no
    // le dice a ninguna visita anónima a dónde salta un /share/, y casi todo
    // lo que se pega en el grupo es eso: sin sesión, !ig no saca casi nada.
    if (red === 'instagram' && /no pude seguir el enlace de compartir|no me deja abrir enlaces de compartir/.test(f.motivo || '')) {
      if (!haySesionIg()) {
        mal(`!ig no puede seguir los enlaces de compartir de Instagram (${cuando}): a esta máquina no se lo dice sin sesión`,
          'pon INSTAGRAM_SESSIONID en el .env (la galleta sessionid de instagram.com, de la cuenta secundaria) y ejecuta npm run update');
      } else {
        mal(`!ig: ni con la sesión de Instagram se pudo seguir un enlace de compartir (${cuando}): ${f.motivo}`,
          'puede que Instagram haya cerrado esa sesión: entra en la cuenta, copia la galleta sessionid otra vez y ponla en INSTAGRAM_SESSIONID');
      }
      continue;
    }
    // Sin sesión, lo +18 tiene arreglo y se dice cuál (4 dic).
    if (/no se ve sin cuenta/.test(f.motivo || '')) {
      if (red === 'instagram' && !haySesionIg()) {
        aviso(`!ig: lo último que no salió no se ve sin cuenta: privado, +18 o borrado (${cuando})`,
          'lo +18 sale con una sesión de Instagram: pon INSTAGRAM_SESSIONID en el .env (la galleta sessionid de instagram.com, de una cuenta secundaria mayor de edad) y reinicia el bot. Lo privado o borrado no sale ni así.');
      } else {
        bien(`${COMANDO[red] || red}: lo último que no salió no se ve sin cuenta: privado, +18 o borrado (${cuando})`, true);
      }
      continue;
    }
    // X (15 dic). «Ya no está» (lo dice X) y «cuenta privada» (lo dice
    // fxtwitter) no son fallos del bot, y en el grupo ya se dijo así.
    if (red === 'x' && /ya no está|cuenta privada/.test(f.motivo || '')) {
      bien(`!x: lo último que no salió: ${f.motivo} (${cuando})`, true);
      continue;
    }
    // Lo que X tapa o no contesta se le pide a fxtwitter; si tampoco lo dio,
    // el motivo dice qué contestó cada uno. Poner una API de X no lo arregla.
    if (red === 'x' && /fxtwitter/.test(f.motivo || '')) {
      aviso(`!x falló: ${f.motivo} (${cuando})`,
        'si se repite con tuits que en X se ven sin iniciar sesión, pásale esta línea a quien mantenga el bot');
      continue;
    }
    if (!hayApi(red)) {
      aviso(`${COMANDO[red] || red} falló: ${f.motivo} (${cuando})`,
        `pon ${variable} en el .env: desde una VPS estas webs no se dejan.${espejos}`);
    } else {
      mal(`${COMANDO[red] || red} falló CON su API puesta: ${f.motivo} (${cuando})`,
        `comprueba ${variable}: el servicio puede haber cambiado o caducado.${espejos}`);
    }
  }
}

// ─── El guardián ─────────────────────────────────────────────────────────────
//
// AQUI NO SE MIRABA. Todo lo de arriba busca el proceso llamado `bot` y ya:
// `lista.find(p => p.name === 'bot')`. El guardián podía estar parado, o
// reiniciándose en bucle, y `npm run estado` decía que todo iba bien.
//
// Y es justo el proceso del que no te enteras por otra vía. El bot se nota
// cuando falla —deja de contestar—; el guardián no hace nada visible hasta el
// día que le quitan el admin al bot, y ese día es tarde para descubrir que
// llevaba semanas caído.
//
// Ya pasó una vez por aquí: su `max_memory_restart` estaba en 120M y arrancaba
// con 111 MB de RSS, así que pm2 lo mataba y lo levantaba una y otra vez. En el
// log eso no se lee como un fallo, se lee como un reinicio limpio.
{
  const g = lista.find((p) => p.name === 'guardian');
  if (!g) {
    // No es un fallo: el guardián es opcional y hay quien no lo tiene montado.
    aviso('el guardián no está levantado en pm2 (sin él, quitarle el admin al bot lo deja ciego)',
      'pm2 start ecosystem.config.js --only guardian && pm2 save');
  } else {
    const env = g.pm2_env || {};
    if (env.status === 'online') {
      const mins = Math.floor((Date.now() - (env.pm_uptime || Date.now())) / 60000);
      bien(`guardián en marcha desde hace ${mins >= 1440 ? Math.floor(mins / 1440) + 'd' : mins >= 60 ? Math.floor(mins / 60) + 'h' : mins + 'min'}`, true);
    } else {
      mal(`el guardián está en estado "${env.status}": si le quitan el admin al bot, no lo va a devolver nadie`,
        'pm2 logs guardian --lines 50');
    }

    // La RAM CONTRA SU PROPIO TECHO, no contra un número escrito a mano. El
    // techo del bot y el del guardián son distintos, y comparar los dos con la
    // misma cifra es como se pasa por alto justo el que va apretado.
    const mb = Math.round((g.monit?.memory || 0) / 1024 / 1024);
    // PM2 LO DEVUELVE EN BYTES, aunque en ecosystem.config.js ponga '200M'.
    // Esto estaba escrito al revés —se quedaba con los dígitos tal cual— así que
    // `techo` valía 209715200 y la comparación de abajo no saltó NUNCA. O sea
    // que la comprobación que existía justo para avisar de un techo apretado
    // estuvo muda todo el tiempo que el guardián se estuvo reiniciando por eso.
    // El corte en 4096 es porque nadie escribe un tope de 4 GB en una máquina
    // de 1 GB: por encima de eso, son bytes.
    const crudo = Number(String(env.max_memory_restart ?? '').replace(/\D/g, '')) || 0;
    const techo = crudo > 4096 ? Math.round(crudo / 1048576) : crudo;
    if (techo && mb > techo * 0.85) {
      mal(`el guardián usa ${mb} MB y su tope es ${techo} MB: pm2 lo va a matar y lo va a volver a levantar en bucle`,
        'sube max_memory_restart en ecosystem.config.js y pm2 reload ecosystem.config.js');
    } else if (techo) bien(`guardián en ${mb} MB de ${techo} MB`);

    // Para el guardián el listón es MUCHO más bajo que para el bot: el bot se
    // reinicia en cada despliegue, el guardián casi nunca.
    reinicios('guardián', env.restart_time || 0, 1, 'pm2 logs guardian --err --lines 50');

    // Y EL CUADERNO DEL GUARDIÁN: por qué se murió, no cuántas veces. Lo
    // escribe él mismo al arrancar y al morir (ver src/guardian.js), porque un
    // proceso al que pm2 mata por memoria no deja NADA en el log de errores y
    // se lee igual que un reinicio limpio.
    try {
      const vidas = JSON.parse(fs.readFileSync(path.join(RAIZ, 'data/guardianVidas.json'), 'utf8'));
      const finales = vidas.filter((v) => v.que !== 'arranca');
      const ultimo = finales[finales.length - 1];
      // QUEDARSE SIN SESIÓN NO ES MORIRSE, Y SI YA SE VINCULÓ ESTÁ RESUELTO
      // (17 nov). Tras vincularlo como Android, estado seguía con un ✘ «se
      // murió solo: esperando a que alguien pida vincular» de antes de
      // vincularlo. Si el guardián arrancó después de ese final y lleva más de
      // un minuto en línea, tiene sesión: no hay nada que arreglar.
      const DE_VINCULAR = /pida vincular|sesión cerrada desde el teléfono/;
      const resuelto = ultimo && DE_VINCULAR.test(ultimo.que) && env.status === 'online'
        && Number(env.pm_uptime || 0) > ultimo.ts && Date.now() - Number(env.pm_uptime || 0) > 60 * 1000;
      if (resuelto) {
        bien(`guardián: vinculado de nuevo después de quedarse sin sesión (${new Date(ultimo.ts).toLocaleString('es-ES')})`);
      } else if (ultimo) {
        const cerca = techo && ultimo.rss >= techo * 0.85;
        const cuando = new Date(ultimo.ts).toLocaleString('es-ES');
        if (/SIG/.test(ultimo.que) && cerca) {
          mal(`al guardián lo está matando pm2 por memoria: la última vez a ${ultimo.rss} MB con el tope en ${techo} MB (${cuando})`,
            'sube max_memory_restart en ecosystem.config.js y pm2 restart ecosystem.config.js --only guardian');
        } else if (!/SIG/.test(ultimo.que)) {
          // Y SE TRAE EL ERROR SOLO. Decir «mira el log» es dejar la mitad del
          // trabajo hecho, y un aviso que pide lo mismo en cada actualización
          // acaba sin mirarse. Si pm2 guardó algo, va aquí como la pista.
          const err = (sh('pm2 logs guardian --err --lines 200 --nostream 2>/dev/null') || '')
            .split('\n').map((l) => l.trim())
            // Fuera las dos líneas que pm2 pone siempre: el `[TAILING]` y la
            // ruta del fichero de log. Lo que sobrevive es texto del proceso.
            .filter((l) => l && !/^\[TAILING\]/.test(l) && !/\.pm2[/\\]logs[/\\]/.test(l));
          // La última línea de un volcado es casi siempre un marco de pila
          // (`at Fulano (...)`), que no dice qué pasó. Se prefiere la última
          // que NO lo sea, que es donde va el mensaje.
          const utiles = err.filter((l) => !/\bat\s+\S+\s*\(/.test(l));
          const fuente = utiles.length ? utiles : err;
          const linea = fuente.length ? fuente[fuente.length - 1].slice(0, 160) : '';
          mal(`el guardián se murió solo: ${ultimo.que}${ultimo.detalle ? ` — ${ultimo.detalle}` : ''} (${cuando}, ${ultimo.rss} MB)`,
            linea ? `en el log queda: ${linea}` : 'pm2 logs guardian --err --lines 50   (el log de error está vacío)');
        } else bien(`guardián: el último final fue un ${ultimo.que} normal a ${ultimo.rss} MB`);
        // Lo de vincular no cuenta: no es que se muera, es que no tiene sesión.
        const solos = finales.filter((v) => !/SIG/.test(v.que) && !DE_VINCULAR.test(v.que)).length;
        if (solos > 1) aviso(`${solos} de los últimos ${finales.length} finales del guardián no fueron despliegues`, 'pm2 logs guardian --err --lines 50');
      }
      // LAS MUERTES SIN RASTRO (8 nov): dos «arranca» seguidos sin un final en
      // medio. Lo único que mata así a Node es quedarse sin montón; el
      // guardián ya se despide antes (vigilarMemoria), así que si esto vuelve
      // a salir, es que algo lo mata de otra forma.
      let mudas = 0;
      let ultimaMuda = 0;
      for (let i = 1; i < vidas.length; i++) if (vidas[i].que === 'arranca' && vidas[i - 1].que === 'arranca') { mudas++; ultimaMuda = vidas[i].ts || ultimaMuda; }
      const porMemoria = finales.filter((v) => v.que === 'memoria al límite').length;
      if (mudas) {
        // QUIÉN LO MATÓ (14 nov). Con el montón lejos del tope no es V8: es
        // algo que no le deja despedirse. El registro del núcleo lo dice si el
        // sistema se quedó sin RAM; se intenta leer sin pedir contraseña.
        const oom = (sh('journalctl -k --since "-2 days" --no-pager 2>/dev/null | grep -i -E "killed process|out of memory" | tail -3', 15000)
          || sh('dmesg 2>/dev/null | grep -i -E "killed process|out of memory" | tail -3', 15000) || '').trim();
        const pista = [...vidas].reverse().find((v) => v.que === 'arranca' && /no se despidió/.test(v.detalle || ''));
        if (oom) {
          mal(`el guardián murió ${mudas} vez/veces sin despedirse, y el sistema dice que se quedó sin RAM: ${oom.split('\n').pop().slice(0, 140)}`,
            'la VPS va justa de memoria: mira qué más corre (free -m, pm2 monit) o añade swap: sudo fallocate -l 1G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile');
        } else if (ultimaMuda && Date.now() - ultimaMuda > 3 * 86400000) {
          // UNA MUERTE DE HACE DÍAS NO ES UN AVISO (24 dic). El cuaderno guarda
          // veinte entradas y el guardián casi nunca se reinicia: la del 13 seguía
          // saliendo en amarillo el 23, sin fecha y como si fuera de hoy.
          bien(`guardián: ${mudas} muerte(s) sin explicación en su cuaderno, la última el ${new Date(ultimaMuda).toLocaleDateString('es-ES')}; desde entonces, ninguna`);
        } else {
          aviso(`el guardián murió ${mudas} vez/veces sin poder decir nada (de las últimas ${vidas.length} entradas${ultimaMuda ? `; la última, ${new Date(ultimaMuda).toLocaleString('es-ES')}` : ''})`
            + (pista ? ` · ${pista.detalle}` : ''),
            'no es el montón de V8 (se despediría con «memoria al límite»). Pásale a quien mantenga el bot: sudo dmesg -T | grep -i -E "killed|memory" | tail -5');
        }
      }
      if (porMemoria) {
        aviso(`el guardián se ha reiniciado ${porMemoria} vez/veces por memoria al límite (limpio, sin perder la sesión)`,
          'si es a menudo, pásale a quien mantenga el bot la salida de: npm run estado -- -v');
      }
    } catch { /* sin cuaderno todavía: lo escribe el guardián en su próximo arranque */ }
    // Y CUÁNTO CRECE: las medidas de memoria que apunta cada minuto.
    try {
      const med = JSON.parse(fs.readFileSync(path.join(RAIZ, 'data/guardianMemoria.json'), 'utf8'));
      const ult = med[med.length - 1];
      if (ult) {
        const primera = med.find((m) => m.ts >= ult.ts - 3 * 3600000 && m.ts < ult.ts) || med[0];
        const horas = (ult.ts - primera.ts) / 3600000;
        const ritmo = horas >= 0.25 ? Math.round((ult.monton - primera.monton) / horas) : null;
        bien(`guardián: montón ${ult.monton} MB de ${ult.limite}` + (ritmo !== null ? ` · ${ritmo >= 0 ? '+' : ''}${ritmo} MB/h en las últimas ${horas.toFixed(1)} h` : ''), true);
      }
    } catch { /* sin medidas todavía */ }
    // A QUIÉN PROTEGE Y SI PUEDE (16 nov). El dueño: «verifica que esté
    // funcionando bien la protección a los números del admin». La línea que
    // deja el guardián al conectar dice a quién repone (números tapados), y
    // las que deja cuando le tocaba actuar y no pudo, dónde falla.
    {
      const logG = (sh('pm2 logs guardian --lines 3000 --nostream 2>/dev/null', 20000) || '').split('\n')
        .map((l) => l.replace(/^\s*\d+\|[\w-]+\s*\|\s*/, '').trim());
      const enLinea = logG.filter((l) => /guardián en línea/.test(l)).pop();
      if (enLinea) {
        // Sin números enteros: esta salida acaba pegada en chats.
        const aQuien = enLinea.replace(/^.*guardián en línea[.,]?\s*/, '')
          .replace(/(\d{2})\d{4,}(\d{4})/g, '$1···$2').slice(0, 220);
        if (/al tier dueño no/.test(enLinea)) {
          mal('el guardián no sabe quién es el dueño: con el bot fuera no le devuelve el admin a nadie del tier dueño',
            'pon OWNER_NUMBER (y CO_OWNERS) en el .env y: pm2 restart guardian --update-env');
        } else bien(`guardián: ${aQuien}`, true);
      }
      const noPudo = logG.filter((l) => /no soy admin ahí|NO he podido devolverle el admin|no pude hacer (promote|demote|add)/.test(l)).slice(-3);
      if (noPudo.length) aviso('el guardián tuvo que proteger a alguien y no pudo', `en el log:\n        ${noPudo.map((l) => l.slice(0, 200)).join('\n        ')}`);
    }
  }
}

// ─── Los estados subidos al grupo ────────────────────────────────────────────
//
// EL SPAM QUE SEGUIA SALIENDO A DIARIO. El bot detecta el estado y lo borra —el
// borrado se construye como borrado de ADMIN, probado con los nueve sobres
// vigilados— pero hay cuatro salidas por las que puede no llegar a quitarse, y
// tres de ellas no dejaban rastro. Ahora cada estado detectado apunta su final
// (src/utils/bitacoraEstados.js) y aqui se resume.
//
// Sin esto, «sigue saliendo» y «no se detecta» se leen igual desde fuera, y son
// problemas distintos con arreglos distintos.
{
  let resumen = null;
  let sinDescifrar = null;
  let rescates = null;
  try { ({ resumen, sinDescifrar, rescates } = require(path.join(RAIZ, 'src/utils/bitacoraEstados'))); } catch { /* módulo nuevo */ }
  const r = resumen ? resumen(24) : null;
  // Lo que llegó al grupo y no se pudo abrir (8 nov): si había una historia
  // ahí, el bot no la vio. Y si no hay NADA, también se dice: «ninguna
  // historia en 24 h» con historias subidas quiere decir que no llegan.
  //
  // Con el porqué (13 nov): qué error dio, si la cabecera traía la marca de
  // historia y si WhatsApp avisó de que a este dispositivo no se lo manda.
  // Eso dice qué falla sin abrir el log. Nada de esto depende del teléfono del
  // número: el bot se arregla solo desde la VPS (claves de un solo uso y
  // reintento con claves, ver más abajo).
  // Los que se abrieron al reenviarse (21 nov) no se han perdido: llegaron
  // tarde. El aviso es por los que siguen cerrados.
  const todosCifrados = sinDescifrar ? sinDescifrar(24) : [];
  const abiertos = todosCifrados.filter((x) => x.abierto).length;
  const cifrados = todosCifrados.filter((x) => !x.abierto);
  if (abiertos) bien(`${abiertos} mensaje(s) de grupo en 24 h no se abrieron a la primera y sí al reenviarse: no se perdió ninguno de esos`, true);
  if (cifrados.length) {
    const quienes = [...new Set(cifrados.map((x) => `+${x.quien}`))].slice(0, 5).join(', ');
    const historias = cifrados.filter((x) => x.historia).length;
    const noEnviados = cifrados.filter((x) => x.noEnviado);
    const motivos = {};
    for (const x of cifrados) if (x.motivo) motivos[x.motivo] = (motivos[x.motivo] || 0) + 1;
    const top = Object.entries(motivos).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([m, n]) => `${n}× «${m}»`).join(', ');
    aviso(`${cifrados.length} mensaje(s) de grupo en 24 h que el bot no pudo descifrar ni al reenviarse (${quienes})` + (top ? `: ${top}` : ''),
      enElLog('sin descifrar'));
    if (historias) bien(`${historias} de ellos traían la marca de historia en la cabecera: se castigan sin abrirlos`, true);
    if (noEnviados.length) {
      const tipos = [...new Set(noEnviados.map((x) => x.noEnviado))].slice(0, 3).join(', ');
      aviso(`${noEnviados.length} llegaron con aviso de WhatsApp de que a este dispositivo no se lo manda (${tipos})`,
        'pásale esa línea a quien mantenga el bot: es WhatsApp quien no se lo entrega');
    }
  }
  // LA COPIA DEL GUARDIÁN (16 nov). Vinculado como Android, el guardián baja
  // las fotos de ver una vez que al bot no le llegan y se las deja en
  // data/verUnaVez/ (src/guardian.js). Aquí se ve si le llegan a él.
  let guardoGuardian = 0;
  try {
    let disp = null;
    try { disp = JSON.parse(fs.readFileSync(path.join(RAIZ, 'data/authGuardian/dispositivo.json'), 'utf8')).dispositivo; } catch { /* sesión de antes: navegador */ }
    const hayGuardian = Boolean(String(process.env.GUARDIAN || '').replace(/\D/g, '')) || fs.existsSync(path.join(RAIZ, 'data/authGuardian'));
    let gv = [];
    try { gv = JSON.parse(fs.readFileSync(path.join(RAIZ, 'data/guardianVerUnaVez.json'), 'utf8')); } catch { gv = []; }
    gv = (Array.isArray(gv) ? gv : []).filter((x) => x && x.ts >= Date.now() - 24 * 3600000);
    const c = {};
    for (const x of gv) c[x.que] = (c[x.que] || 0) + (Number(x.n) || 1);
    guardoGuardian = c.guardada || 0;
    if (hayGuardian && disp !== 'android') {
      aviso('el guardián sigue vinculado como navegador: así no puede guardar las fotos de ver una vez',
        'con el móvil del guardián delante: npm run vincular-guardian');
    } else if (hayGuardian) {
      const linea = `guardián (Android), ver una vez en 24 h: ${c.foto || 0} foto(s) recibidas, ${guardoGuardian} guardada(s) para el bot`
        + (c['solo el aviso'] ? `, ${c['solo el aviso']} de las que solo le llegó el aviso` : '')
        + (c['sin abrir'] ? ` · ${c['sin abrir']} mensaje(s) de grupo que no pudo abrir` : '');
      const logG = () => {
        const l = (sh('pm2 logs guardian --lines 2000 --nostream 2>/dev/null', 20000) || '').split('\n')
          .filter((x) => /ver una vez|claves de un solo uso|vinculado como/.test(x))
          .map((x) => x.replace(/^\s*\d+\|[\w-]+\s*\|\s*/, '').trim().slice(0, 220)).slice(-3);
        return l.length ? `en el log:\n        ${l.join('\n        ')}` : 'pásale esta línea a quien mantenga el bot';
      };
      if (!c.foto && c['solo el aviso']) mal(`${linea}: como Android tampoco le llega la foto`, logG());
      else if (c['no se pudo bajar'] || c['sin clave']) {
        aviso(`${linea}; ${c['no se pudo bajar'] || 0} no se pudieron bajar y ${c['sin clave'] || 0} llegaron sin clave`, logG());
      } else if (gv.length) bien(linea, true);
      else bien('guardián vinculado como Android: aún no le ha llegado ninguna foto de ver una vez', true);
    }
  } catch { /* sin datos */ }
  // LO DE VER UNA VEZ QUE LLEGA (15 nov): cuántas fotos llegaron de verdad,
  // cuántos avisos vacíos se apartaron para que no las pisaran, y de cuántas
  // solo llegó el aviso. Ver utils/verUnaVez.js (instalarFiltro).
  try {
    const ll = require(path.join(RAIZ, 'src/utils/verUnaVez')).llegadas(24);
    if (ll.length) {
      const c = {};
      for (const x of ll) c[x.que] = (c[x.que] || 0) + 1;
      const linea = `ver una vez en 24 h: ${c.foto || 0} foto(s) recibidas, ${c['aviso vacío apartado'] || 0} aviso(s) vacío(s) apartados`;
      if (c['solo el aviso vacío'] && !guardoGuardian) {
        aviso(`${linea}, y ${c['solo el aviso vacío']} de las que solo llegó el aviso vacío`,
          'WhatsApp no le manda las fotos de ver una vez a los dispositivos vinculados; se sacan respondiendo a la foto sin haberla abierto');
      } else if (c['solo el aviso vacío']) {
        bien(`${linea}; de ${c['solo el aviso vacío']} solo le llegó el aviso, y el guardián guardó ${guardoGuardian}`, true);
      } else bien(linea, true);
    }
  } catch { /* sin datos */ }
  // !s y !toimg QUE NO PUDIERON BAJAR LA FOTO (15 nov), con el porqué. Solo
  // los intentos de verdad: las fotos mandadas al grupo de las que solo llegó
  // el aviso ya salen arriba, en las llegadas (antes se contaban aquí también
  // y 99 de 100 «fallos» eran fotos que nadie había pedido). Y el último, con
  // lo que traía la respuesta, sin tener que ir al log (16 nov).
  try {
    const fm = require(path.join(RAIZ, 'src/utils/verUnaVez')).fallos(24)
      .filter((x) => x.motivo !== 'WhatsApp no se la mandó al bot');
    if (fm.length) {
      const c = {};
      for (const x of fm) c[x.motivo] = (c[x.motivo] || 0) + 1;
      const parte = Object.entries(c).map(([k, v]) => `${v} ${k}`).join(', ');
      const u = [...fm].reverse().find((x) => x.detalle) || null;
      const d = u?.detalle;
      const traia = d
        ? `el último (${u.motivo}): respondido desde ${d.app}, la cita traía ${d.envoltorio || 'nada'} · clave ${d.clave ? 'sí' : 'no'} · ruta ${d.ruta ? 'sí' : 'no'} · enlace ${d.enlace ? 'sí' : 'no'}${d.error ? ` · error: ${d.error}` : ''}`
        : 'pásale esta línea a quien mantenga el bot';
      aviso(`!s / !toimg / !k: ${fm.length} intento(s) en 24 h que no pudieron sacar la foto (${parte})`, traia);
    }
  } catch { /* sin datos */ }
  // ¿LE LLEGA ALGO AL BOT? (28 dic) Estuvo horas conectado y sordo, y esto decía
  // «FUNCIONA». El último mensaje contado, lo que trajo la cola al conectar y si
  // WhatsApp cortó porque quedaba algo sin confirmar (utils/recepcionWA.js).
  try {
    const hace = (ts) => { const m = Math.max(0, Math.round((Date.now() - ts) / 60000)); return m < 90 ? `${m} min` : `${Math.round(m / 60)} h`; };
    try {
      bien(`último mensaje de grupo contado: hace ${hace(fs.statSync(path.join(RAIZ, 'data/messageCounts.json')).mtimeMs)} (si en los grupos se está hablando y esto no se mueve, no le llegan)`, true);
    } catch { /* aún no ha contado ninguno */ }
    const rw = require(path.join(RAIZ, 'src/utils/recepcionWA')).leer();
    if (rw.corte && Date.now() - rw.corte.ts < 24 * 60 * 60 * 1000) {
      mal(`WhatsApp cortó la conexión hace ${hace(rw.corte.ts)} porque el bot dejó algo sin confirmar (${rw.corte.que}): puede dejar de recibir mensajes`, 'pásale esta línea a quien mantenga el bot');
    }
    if (rw.cola) bien(`cola de WhatsApp al conectar (hace ${hace(rw.cola.ts)}): ${rw.cola.total} en ${rw.cola.tandas} tanda(s), entera`, true);
  } catch { /* módulo nuevo */ }
  // Las claves de un solo uso del bot en el servidor (utils/clavesUnUso.js) y
  // el parche del reintento con claves (scripts/parche-baileys-reintento.js):
  // de las dos depende que los demás le repartan su clave de grupo al bot.
  try {
    const cu = JSON.parse(fs.readFileSync(path.join(RAIZ, 'data/clavesUnUso.json'), 'utf8'));
    if (Number.isFinite(cu.enServidor)) {
      const linea = `claves de un solo uso del bot en el servidor: ${cu.enServidor}` + (cu.subidas ? ` · repuestas ${cu.subidas} vez/veces` : '');
      if (cu.enServidor < 50) aviso(linea, 'el bot las repone solo cada tres horas; si siguen bajas, mira el log: grep "claves de un solo uso"');
      else bien(linea, true);
    }
  } catch { /* aún no se ha mirado */ }
  try {
    const mr = fs.readFileSync(path.join(RAIZ, 'node_modules/@whiskeysockets/baileys/lib/Socket/messages-recv.js'), 'utf8');
    if (mr.includes('await sendRetryRequest(node, !encNode);')) {
      aviso('el reintento de Baileys no lleva las claves del bot en el primer intento', 'npm run update   ← lo parchea solo');
    }
  } catch { /* sin baileys instalado */ }
  const resc = rescates ? rescates(24) : {};
  const nResc = Object.values(resc).reduce((a, b) => a + b, 0);
  if (nResc) bien(`${nResc} mensaje(s) de grupo abiertos en 24 h con la clave guardada con otro nombre (${Object.entries(resc).map(([k, v]) => `${v} ${k}`).join(', ')})`, true);
  if (!r) bien('Historias subidas al grupo: ninguna detectada en 24 h. Si alguien subió una, al bot no le llegó', true);
  if (r) {
    const c = r.cuenta;
    const parte = Object.entries(c).map(([k, v]) => `${v} ${k}`).join(', ');
    if (c.protegido) {
      aviso(`${c.protegido} estado(s) en 24 h de gente a la que el bot no toca (admin o tier dueño): por eso siguen saliendo`,
        'quítale el admin a quien los sube, o pásale la moderación de estados por encima del rango');
    }
    if (c['sin-admin']) {
      mal(`${c['sin-admin']} estado(s) en 24 h que el bot no pudo borrar por no ser admin`,
        'dale admin al bot en ese grupo');
    }
    if (c['no-borrado']) {
      mal(`${c['no-borrado']} estado(s) en 24 h detectados y NO borrados: WhatsApp rechazó la revocación`,
        enElLog('no pude borrar'));
    }
    if (c['por-broadcast']) {
      aviso(`${c['por-broadcast']} historia(s) en 24 h llegaron por status@broadcast: desde ahí no se pueden borrar`,
        'al autor se le expulsa igual; la historia la quita él desde su estado');
    }
    if (c.borrado === r.total) bien(`${r.total} estado(s) en 24 h, todos borrados`);
    else bien(`estados en 24 h: ${parte}`);
  }
  // LOS INMUNES AL SPAM (16 nov). El dueño pasó dos números y siguieron
  // recibiendo el aviso: la línea de SPAM_INMUNES se pegó a la anterior del
  // .env y dotenv no la veía. Aquí se dice cuántos ve el bot, de dónde, y si
  // alguna línea del .env lleva otra pegada (solo los nombres, nunca valores).
  try {
    const fsx = require('fs');
    let crudo = '';
    try { crudo = fsx.readFileSync(path.join(RAIZ, '.env'), 'utf8'); } catch { crudo = ''; }
    const pegadas = [];
    for (const l of crudo.split('\n')) {
      const m = /^\s*([A-Z][A-Z0-9_]*)=/.exec(l);
      if (!m) continue;
      const otra = /\S([A-Z][A-Z0-9]*_[A-Z0-9_]+)=/.exec(l.slice(m[0].length));
      if (otra) pegadas.push(`${m[1]} lleva pegada ${otra[1]}`);
    }
    if (pegadas.length) {
      aviso(`.env: ${pegadas.join('; ')}. Falta un salto de línea y la primera variable queda mal`,
        'abre el .env y separa esa línea en dos; luego npm run update');
    }
    let guardados = [];
    try { guardados = JSON.parse(fsx.readFileSync(path.join(RAIZ, 'data/state.json'), 'utf8')).spamInmunes || []; } catch { guardados = []; }
    const delEnv = (process.env.SPAM_INMUNES || (/SPAM_INMUNES=([\d,+ ]+)/.exec(crudo) || [])[1] || '')
      .split(',').map((n) => n.replace(/\D/g, '')).filter(Boolean);
    const total = new Set([...delEnv, ...guardados]).size;
    if (total) bien(`spam: ${total} inmune(s) (${delEnv.length} del .env, ${guardados.length} de !inmune)`, true);
    // LOS CASTIGOS SIN TELÉFONO (25 nov). Un inmune por número se llevó el
    // aviso porque su ráfaga llegó solo con el @lid. El bot ya apunta el @lid
    // de cada inmune en cuanto lo ve con su teléfono; si aun así castiga a
    // alguien de quien solo sabe el @lid, aquí se ve dónde y por qué.
    let castigos = [];
    try { castigos = JSON.parse(fsx.readFileSync(path.join(RAIZ, 'data/spamCastigos.json'), 'utf8')); } catch { castigos = []; }
    const sinTel = (Array.isArray(castigos) ? castigos : []).filter((c) => Date.now() - (c.t || 0) < 24 * 3600 * 1000);
    if (total && sinTel.length) {
      const ult = sinTel[sinTel.length - 1];
      aviso(`spam: ${sinTel.length} castigo(s) en 24 h a alguien de quien solo sabía el @lid (el último, por ${ult.que} en ${ult.grupo})`,
        'si era uno de tus inmunes, responde a un mensaje suyo con !inmune y queda apuntado');
    }
  } catch { /* sin datos */ }
  // LOS STICKERS QUE FALLARON (25 nov). El dueño: «falla al inyectársela a
  // stickers con audio». Desde el grupo, «falla» no dice dónde; aquí sí: al
  // bajarlo, al convertirlo, al bajar su sonido o al mandarlo, y por qué.
  try {
    let fallosSt = [];
    try { fallosSt = JSON.parse(require('fs').readFileSync(path.join(RAIZ, 'data/stickerFallos.json'), 'utf8')); } catch { fallosSt = []; }
    const recientesSt = (Array.isArray(fallosSt) ? fallosSt : []).filter((f) => Date.now() - (f.t || 0) < 24 * 3600 * 1000);
    let vistosSon = [];
    try { vistosSon = JSON.parse(require('fs').readFileSync(path.join(RAIZ, 'data/stickerSonidoVistos.json'), 'utf8')); } catch { vistosSon = []; }
    const nSon = (Array.isArray(vistosSon) ? vistosSon : []).filter((t) => Date.now() - t < 24 * 3600 * 1000).length;
    bien(`stickers con sonido recibidos en 24 h: ${nSon}`, recientesSt.length > 0);
    // Lo que traía el último sticker que llegó: si el audio no viene ni en el
    // mensaje (134) ni en el sticker (26), WhatsApp no se lo manda al bot.
    let recibidosSt = [];
    try { recibidosSt = JSON.parse(require('fs').readFileSync(path.join(RAIZ, 'data/stickerRecibidos.json'), 'utf8')); } catch { recibidosSt = []; }
    const ultSt = Array.isArray(recibidosSt) ? recibidosSt[recibidosSt.length - 1] : null;
    const coma = (n) => String(n).replace('.', ',');
    const hace = (t) => {
      const m = Math.max(0, Math.round((Date.now() - (t || 0)) / 60000));
      return m < 60 ? `hace ${m} min` : m < 48 * 60 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} días`;
    };
    const reciente = (t) => Date.now() - (t || 0) < 2 * 3600 * 1000;
    const peso = (b) => (b == null ? '?' : b >= 1048576 ? `${coma(Math.round(b / 104857.6) / 10)} MB` : `${Math.round(b / 1024)} KB`);
    // LO QUE DICE EL MENSAJE DE UN STICKER, SIN BAJARLO (27 nov): formato,
    // peso, medidas, animado o Lottie y lo que dura su sonido.
    const loQueTrae = (f) => [
      f.mime || 'sin formato',
      peso(f.bytes),
      f.ancho && f.alto ? `${f.ancho}×${f.alto}` : null,
      f.lottie ? 'Lottie' : f.animado ? 'animado' : 'estático',
      f.sonido ? `sonido de ${f.sonido.segundos ?? '?'} s (${f.sonido.mime || '?'}, ${peso(f.sonido.bytes)})` : null,
    ].filter(Boolean).join(' · ');
    if (ultSt) {
      const c = (x) => (Array.isArray(x) ? x.join(',') : '?');
      bien(`último sticker recibido: ${ultSt.audio ? 'con' : 'sin'} audio · campos del mensaje ${c(ultSt.mensaje)} · del sticker ${c(ultSt.sticker)}${ultSt.mime !== undefined ? ` · ${loQueTrae(ultSt)}` : ''}`,
        recientesSt.length > 0 || reciente(ultSt.t));
    }
    // EL ÚLTIMO CON SONIDO QUE LLEGÓ, APARTE (27 nov): en un grupo con
    // stickers, el siguiente sin sonido lo echaría de la línea de arriba.
    let conSon = [];
    try { conSon = JSON.parse(require('fs').readFileSync(path.join(RAIZ, 'data/stickerConSonido.json'), 'utf8')); } catch { conSon = []; }
    const ultCS = Array.isArray(conSon) ? conSon[conSon.length - 1] : null;
    if (ultCS) bien(`último sticker con sonido recibido (${hace(ultCS.t)}): ${loQueTrae(ultCS)}`, reciente(ultCS.t));
    // LO QUE TIENE APUNTADO *!k número* (27 nov). El dueño: «solo envía vídeos
    // y no las fotos» (las de un álbum no se apuntaban). Cuántos de cada.
    try {
      const reg = JSON.parse(require('fs').readFileSync(path.join(RAIZ, 'data/registroMedios.json'), 'utf8'));
      if (Array.isArray(reg) && reg.length) {
        const { proto } = require('@whiskeysockets/baileys');
        const cuenta = { imageMessage: 0, videoMessage: 0, documentMessage: 0, ptvMessage: 0 };
        for (const x of reg) {
          try { const m = proto.Message.decode(Buffer.from(x.m, 'base64')); for (const k of Object.keys(cuenta)) if (m[k]) cuenta[k]++; } catch { /* uno roto no cuenta */ }
        }
        bien(`registro de !k número: ${reg.length} medios · ${cuenta.imageMessage} fotos · ${cuenta.videoMessage + cuenta.ptvMessage} vídeos · ${cuenta.documentMessage} documentos`, true);
      }
    } catch { /* sin registro todavía */ }
    // Lo que llega a los grupos y por qué no se apunta (27 nov).
    try {
      const cu = JSON.parse(require('fs').readFileSync(path.join(RAIZ, 'data/registroMediosCuentas.json'), 'utf8'));
      const lista = (o) => Object.entries(o || {}).map(([k, v]) => `${v} ${k}`).join(', ') || 'nada';
      bien(`medios que llegan a los grupos desde ${new Date(cu.desde).toLocaleDateString('es')}: ${lista(cu.llegan)} · apuntados: ${lista(cu.apuntados)}`, true);
      if (Object.keys(cu.fuera || {}).length) bien(`sin apuntar: ${lista(cu.fuera)}`, true);
      if (cu.olvidados) bien(`quitados del registro de !k porque se borraron del chat del bot: ${cu.olvidados}${cu.vaciados ? ` (${cu.vaciados} chat(s) vaciados)` : ''}`, true);
    } catch { /* sin cuentas todavía */ }
    try {
      const k = JSON.parse(require('fs').readFileSync(path.join(RAIZ, 'data/kNumeroUltimo.json'), 'utf8'));
      const partes = Object.entries(k.tipos || {}).map(([t, f]) => `${t}: ${f.salen} de ${f.hay}${f.fallan ? ` (${f.fallan} fallan; el último ${f.ultimoFallo})` : ''}`);
      bien(`último !k número (${hace(k.t)}, ${k.numero}): ${partes.join(' · ') || 'nada'}${k.acabo ? ` · ${k.acabo}` : ''}`, true);
    } catch { /* aún no se ha usado */ }
    // LA ANATOMÍA DEL ÚLTIMO STICKER QUE BAJÓ EL BOT (27 nov), apuntada antes de
    // tocarlo: si son fotogramas enteros o parches, cuántos se mezclan con el
    // anterior llevando transparencia y lo que pesa cada uno.
    let anat = [];
    try { anat = JSON.parse(require('fs').readFileSync(path.join(RAIZ, 'data/stickerAnatomia.json'), 'utf8')); } catch { anat = []; }
    const ultA = Array.isArray(anat) ? anat[anat.length - 1] : null;
    if (ultA) {
      const como = !ultA.animado ? 'estático'
        : `${ultA.fotogramas} fotogramas en ${coma(ultA.seg)} s (${coma(ultA.fps)} fps, ${ultA.msMin === ultA.msMax ? `${ultA.msFotograma} ms` : `${ultA.msMin}-${ultA.msMax} ms`}) · `
          + `${ultA.parches ? `${ultA.parches} parches` : 'fotogramas enteros'} · ${ultA.mezclaConAlfa} mezclados con transparencia · ${coma(ultA.kbPorFotograma)} KB por fotograma`;
      bien(`último sticker que bajó el bot (!${ultA.orden}, ${hace(ultA.t)}): ${peso(ultA.bytes)} · ${ultA.ancho}×${ultA.alto} · ${como}${ultA.sonidoSeg ? ` · sonido de ${ultA.sonidoSeg} s` : ''}`,
        reciente(ultA.t));
    }
    // EL ÚLTIMO STICKER ANIMADO QUE HIZO EL BOT (25 nov). El dueño: «parece que
    // el bot no hace stickers de más de 5 segundos». Si aquí sale de 10 s y en
    // el teléfono dura 5, lo corta el teléfono; si sale de 5, lo cortó el bot,
    // y la línea dice por qué. Va en el resumen las dos horas siguientes.
    let hechosSt = [];
    try { hechosSt = JSON.parse(require('fs').readFileSync(path.join(RAIZ, 'data/stickerHechos.json'), 'utf8')); } catch { hechosSt = []; }
    const ultH = Array.isArray(hechosSt) ? hechosSt[hechosSt.length - 1] : null;
    if (ultH && ultH.sale != null) {
      const origen = ultH.de === 'video' ? 'vídeo' : ultH.de === 'sticker' ? 'sticker' : 'GIF';
      // Con el sonido que se mandó de verdad, o por qué no salió (27 nov).
      const porque = ultH.recortado ? ` (recortado: ni a ${coma(ultH.fps)} fps cabía en 1 MB)`
        : ultH.fpsBajados ? ' (con menos fps para que cupiera entero)' : '';
      const son = ultH.sonido ? ` · con sonido${ultH.sonidoSeg ? ` de ${ultH.sonidoSeg} s` : ''}`
        : ultH.sonidoFallo ? ` · SIN sonido: falló al mandarlo (${ultH.sonidoFallo})` : '';
      bien(`último sticker animado (!${ultH.orden}, ${hace(ultH.t)}): ${origen} de ${ultH.entra != null ? coma(ultH.entra) : '?'} s → sticker de ${coma(ultH.sale)} s${porque} · ${ultH.fotogramas} fotogramas a ${coma(ultH.fps)} fps · ${ultH.px} px q${ultH.q} · ${peso((ultH.kb || 0) * 1024)} · ${ultH.pasadas} ${ultH.pasadas === 1 ? 'pasada' : 'pasadas'}${ultH.cortadas ? ` y ${ultH.cortadas} a medias` : ''} en ${coma(Math.round((ultH.ms || 0) / 100) / 10)} s${son}`,
        reciente(ultH.t) || recientesSt.length > 0);
    }
    if (recientesSt.length) {
      const ult = recientesSt[recientesSt.length - 1];
      aviso(`stickers: ${recientesSt.length} fallo(s) en 24 h (el último, al ${ult.que}: ${ult.motivo})`,
        'el motivo dice dónde se rompe; si se repite con el mismo sticker, cuéntalo con esta línea');
    }
  } catch { /* sin datos */ }
  // !autoaccept QUE NO PUDO APROBAR NINGUNA (16 nov), con el porqué. Antes se
  // le pedía al grupo, por WhatsApp, que mandara un `pm2 logs … | grep`; ahora
  // el motivo se apunta en data/autoaceptarFallos.json y se lee aquí.
  try {
    // Los repasos cuyo único «fallo» fue 404 o 409 ya no lo son (16 y 17
    // nov): la solicitud ya no existía o era de alguien que ya está dentro.
    // Los apuntados antes de ese arreglo no se enseñan.
    const fa = require(path.join(RAIZ, 'src/utils/joinRequests')).fallosAutoaceptar(24)
      .filter((x) => x.sinJid || x.lectura || (x.caidos || []).length
        || Object.keys(x.estados || {}).some((st) => !/^40[49]/.test(st)));
    if (fa.length) {
      const u = fa[fa.length - 1];
      const partes = [];
      if (u.lectura) partes.push(`no pudo leer las solicitudes: «${u.lectura}»` + (/forbidden|not-?authorized|40[13]/i.test(u.lectura) ? ' (el bot no es admin ahí o el grupo no pide aprobación para entrar)' : ''));
      if (u.sinJid) partes.push(`${u.sinJid} sin un número que el bot reconozca`);
      for (const [st, n] of Object.entries(u.estados || {})) partes.push(`${n} con error ${st} de WhatsApp`);
      if ((u.caidos || []).length) partes.push(`la petición falló: «${u.caidos[0]}»`);
      const grupos = new Set(fa.map((x) => x.grupo)).size;
      aviso(`autoaccept: ${fa.length} repaso(s) en 24 h con solicitudes que no entraron o no se pudieron leer (${grupos} grupo(s)); el último, ${u.pendientes ?? '?'} esperando y ${u.aprobados || 0} aprobada(s): ${partes.join(', ') || 'sin detalle'}`,
        'pásale esta línea a quien mantenga el bot' + (u.muestra ? `; así llega una solicitud: ${JSON.stringify(u.muestra).slice(0, 200)}` : ''));
    }
  } catch { /* sin datos */ }
}

// ¿El PROCESO corre el codigo del disco? Son dos cosas distintas y confundirlas
// es el fallo mas facil de cometer: `git pull` cambia el disco, pero hasta que
// pm2 no reinicia, el bot en memoria sigue con el codigo viejo, y desde fuera
// todo parece actualizado.
//
// El bot imprime su commit AL ARRANCAR (index.js), a los milisegundos de nacer
// el proceso, y el valor va congelado desde que se carga el modulo. Antes solo
// salia al conectar, y como conectar tarda —o no llega—, la ultima linea del log
// era todavia la del proceso anterior: comparar a ciegas acusaba de "se actualizo
// sin reiniciar" a un bot recien reiniciado que estaba perfectamente. Ahora la
// huella del log es la del proceso vivo, y la rama de "recien arrancado" solo
// cubre el hueco de los primeros segundos.
if (local && bot) {
  const arranque = bot.pm2_env?.pm_uptime || 0;
  const linea = sh(`pm2 logs bot --out --lines 400 --nostream 2>/dev/null | grep "commit cargado" | tail -1`, 20000);
  const enMemoria = (linea.match(/commit cargado\s*:\s*([0-9a-f]{7,})/) || [])[1];
  // CUANTO LLEVA EL PROCESO EN MARCHA, y no la fecha de la linea del log.
  //
  // Aqui se intentaba sacar una fecha ISO del propio log, y el log no la lleva:
  // el bot imprime esa linea con un console.log pelado. La expresion no casaba
  // nunca, el dato salia NaN y la rama que de verdad importa —"lleva horas
  // corriendo codigo viejo"— quedaba inalcanzable, tapada por un "espera un
  // momento" perpetuo.
  //
  // pm_uptime si es un dato real y lo da pm2 directamente. Si el proceso lleva
  // menos de un minuto, todavia puede estar conectando y la huella vieja del
  // log se explica sola. Pasado ese minuto, una huella que no cuadra ya no
  // tiene excusa.
  const recienArrancado = arranque > 0 && (Date.now() - arranque) < 60000;

  // EL ORDEN DE ESTAS RAMAS IMPORTA, y estaba al reves.
  //
  // La marca de tiempo se miraba ANTES que la huella, y ahi habia dos fallos
  // encadenados. Uno: la linea del log no lleva fecha —el bot la imprime con un
  // console.log pelado, sin el prefijo del logger—, asi que la expresion que
  // buscaba una fecha ISO no encontraba nada NUNCA. Y dos: al no encontrarla,
  // `esDeAhora` era siempre falso y este aviso se quedaba encendido para
  // siempre, sin forma de apagarlo ni esperando ni reiniciando.
  //
  // Un aviso que no se puede apagar es peor que no tenerlo: se lee dos veces,
  // se aprende a saltarselo, y de paso se aprende a saltarse los de al lado.
  //
  // La huella manda. Si el commit del log es el del disco, el bot corre lo que
  // toca y da igual cuando se escribiera esa linea: no hay otra forma de que
  // ese hash este ahi. La fecha solo sirve para el caso en que NO coinciden,
  // que es donde de verdad hace falta distinguir "recien reiniciado, aun
  // conectando" de "lleva horas corriendo codigo viejo".
  if (!enMemoria) {
    aviso('el bot aún no ha dicho qué commit carga (¿todavía conectando?)', 'espera unos segundos y repite: npm run estado');
  } else if (enMemoria.startsWith(local) || local.startsWith(enMemoria)) {
    bien(`el bot en marcha corre ${enMemoria}, que es el del disco`);
  } else if (recienArrancado) {
    aviso(`reiniciado hace nada: la última huella del log (${enMemoria}) es del arranque anterior`,
      'espera a que conecte y repite: npm run estado');
  } else {
    mal(`el bot corre ${enMemoria} pero en disco está ${local}: se actualizó sin reiniciar`,
      'pm2 restart bot --update-env');
  }
}

// ─── ¿Por qué no responde? ───────────────────────────────────────────────────
//
// Esta sección existe porque "el bot se apagó de la nada" tiene cinco causas
// distintas que se ven EXACTAMENTE igual desde el grupo, y cuatro de ellas
// dejan el proceso vivo y a pm2 diciendo "online". Sin esto hay que ir a mirar
// a mano el state.json, la carpeta de sesión y el log; con esto sale aquí.
titulo('¿Responde el bot?');

// 1. Se rindió solo tras perder la sesión (el caso más silencioso de todos).
const parado = path.join(RAIZ, 'data/parado.json');
if (fs.existsSync(parado)) {
  try {
    const p = JSON.parse(fs.readFileSync(parado, 'utf8'));
    const hace = Math.round((Date.now() - new Date(p.desde).getTime()) / 60000);
    const cuando = hace >= 1440 ? `hace ${Math.floor(hace / 1440)} días` : hace >= 60 ? `hace ${Math.floor(hace / 60)} h` : `hace ${hace} min`;
    // DESDE EL 25 OCT, PARAR ES SALIR CON 78 y pm2 lo deja parado (ver
    // pararElProceso en bot.js). Antes se quedaba vivo y sin conectar, y esto
    // lo decía siempre así. Ahora se mira qué hace pm2 de verdad: si lo sigue
    // levantando es que no tiene el 78 en stop_exit_codes, y cada vuelta es
    // otra conexión contra una cuenta que WhatsApp ha rechazado.
    const envB = bot?.pm2_env || {};
    const vivoHace = envB.status === 'online' ? (Date.now() - (envB.pm_uptime || Date.now())) / 60000 : null;
    if (vivoHace === null) {
      mal(`EL BOT SE PARÓ SOLO ${cuando} (${p.motivo}) y pm2 lo deja parado, como debe`, p.detalle);
    } else if (vivoHace < 2) {
      mal(`EL BOT SE PARÓ SOLO ${cuando} (${p.motivo}) y está cerrándose`, p.detalle);
    } else {
      mal(`EL BOT SE PARÓ SOLO ${cuando} (${p.motivo}), pero pm2 lo sigue levantando: cada vuelta vuelve a llamar a WhatsApp`,
        `pm2 delete bot && pm2 start ecosystem.config.js --only bot && pm2 save   (y lo de abajo: ${p.detalle})`);
    }
  } catch {
    mal('el bot dejó una marca de parada pero no pude leerla', 'cat data/parado.json');
  }
} else {
  bien('no hay ninguna marca de parada');
}

// 2. Apagado a mano con !off. Persiste en disco: sobrevive a los reinicios, así
//    que reiniciar no lo arregla y desde fuera parece que el bot está roto.
const statePath = path.join(RAIZ, 'data/state.json');
if (fs.existsSync(statePath)) {
  try {
    const st = JSON.parse(fs.readFileSync(statePath, 'utf8') || '{}');
    if (st.botEnabled === false) {
      mal('el bot está APAGADO con !off (queda guardado, por eso reiniciar no lo arregla)', 'manda *!off* → perdón, *!on* desde WhatsApp');
    } else {
      bien('el bot está encendido (!on)');
    }
    const apagados = (st.disabledGroups || []).length;
    if (apagados) aviso(`${apagados} ${apagados === 1 ? 'grupo tiene' : 'grupos tienen'} el bot apagado con !off`, 'manda *!on* en ese grupo');

    const soloAdmins = (st.soloAdminsEnabled || []).length;
    if (soloAdmins) aviso(`${soloAdmins} ${soloAdmins === 1 ? 'grupo está' : 'grupos están'} en modo admin: el bot ignora a los miembros`, 'manda *!adminmode off* en ese grupo');

    const auraOff = (st.auraDisabled || []).length;
    if (auraOff) aviso(`${auraOff} ${auraOff === 1 ? 'grupo tiene' : 'grupos tienen'} la dinámica de aura en pausa`, 'manda *!aura on* en ese grupo');

    // Y la pausa de todos los grupos a la vez (*!pausaaura*, dueño 22 dic):
    // desde cuándo, y lo que tiene el reloj parado. Pasada la semana lo dice,
    // pero no hace nada: lo decide el dueño.
    try {
      let robo = null;
      try { robo = JSON.parse(fs.readFileSync(path.join(RAIZ, 'data/robo.json'), 'utf8')); } catch { robo = null; }
      const l = require(path.join(RAIZ, 'src/utils/pausaAura')).lineaEstado(st, robo);
      if (!l) bien('el aura está en marcha (sin pausa general)');
      else if (l.tipo === 'aviso') aviso(l.texto, l.arreglo);
      else bien(l.texto, true);
    } catch (e) { aviso(`pausa del aura: no pude leerla (${e.message})`); }
  } catch {
    mal('data/state.json está corrupto: el bot arrancará con la configuración por defecto', 'revisa el fichero o bórralo para empezar limpio');
  }
} else {
  aviso('todavía no hay data/state.json (normal si nunca ha arrancado)');
}

// 3. Sesión de WhatsApp. Sin credenciales el bot pide QR y se queda esperando.
const authDir = path.join(RAIZ, 'data/auth');
if (!fs.existsSync(authDir) || !fs.existsSync(path.join(authDir, 'creds.json'))) {
  // NO se manda a `pm2 logs`. pm2 mete un prefijo (`0|bot  | `) delante de cada
  // linea, y eso desplaza las filas del QR: el dibujo se rompe y la camara no
  // lo lee. Hay que sacarlo en primer plano, sin pm2 por medio.
  mal('no hay sesión de WhatsApp: el bot está esperando a que alguien escanee el QR',
      'pm2 stop bot && node index.js   → escanea, y luego Ctrl+C y pm2 start ecosystem.config.js');
} else {
  const edad = Math.round((Date.now() - fs.statSync(path.join(authDir, 'creds.json')).mtimeMs) / 60000);
  if (edad > 60 * 24 * 7) aviso(`la sesión no se toca desde hace ${Math.floor(edad / 1440)} días: puede estar muerta`, 'pm2 logs bot --lines 30');
  else bien('sesión de WhatsApp presente', true);
}

// ¿Y ESTA CONECTADO DE VERDAD? "Sesión presente" solo dice que existe el fichero
// de credenciales, que es un dato del disco. Un proceso que arranco y nunca
// llego a abrir la sesion tiene esas credenciales igual de presentes y salia
// aqui en verde, con pm2 diciendo "online" y el bot mudo en el grupo.
//
// Paso: un despliegue reinicio el bot dos veces seguidas —la segunda por un
// falso aviso del guion— y el proceso se quedo una hora sin conectar. Todo
// verde: pm2 online, credenciales presentes, y nada en el grupo.
//
// Se mira por POSICION en el log, no por fechas, que esas lineas no las llevan.
// Cada arranque escribe UNA huella y, si conecta, un "conectado" DESPUES. Si la
// ultima huella no tiene ningun "conectado" por debajo, el proceso vivo no ha
// conectado. Los primeros dos minutos no cuentan: conectar tarda.
if (bot) {
  const arranque = bot.pm2_env?.pm_uptime || 0;
  const enMarcha = arranque > 0 ? Date.now() - arranque : 0;
  const log = sh(`pm2 logs bot --out --lines 400 --nostream 2>/dev/null`, 20000);
  if (log && enMarcha > 120000) {
    const lineas = log.split('\n');
    const iHuella = lineas.map((l) => /commit cargado/.test(l)).lastIndexOf(true);
    const iConectado = lineas.map((l) => /Daddy's Bot conectado/.test(l)).lastIndexOf(true);
    // Solo se opina si la huella del arranque vivo esta dentro de lo leido; si
    // no aparece, el log ya ha dado la vuelta y de ahi no se deduce nada.
    if (iHuella >= 0 && iConectado < iHuella) {
      const mins = Math.round(enMarcha / 60000);
      mal(`el proceso lleva ${mins > 90 ? `${Math.round(mins / 60)}h` : `${mins}min`} arrancado y no ha llegado a conectar con WhatsApp`,
        'pm2 logs bot --lines 40 --nostream   → mira por qué, y luego: pm2 restart bot --update-env');
    }
  }
}

// LA CALIDAD DE LOS VIDEOS DE *!tt*, *!ig*, *!x* Y *!pin*, Y LO QUE TARDAN.
//
// Un video puede salir distinto de como lo sirve la red por dos motivos, y los
// dos se ven aqui con numero en vez de con una opinion:
//
//   · REDES_HEVC. De serie el HEVC va TAL CUAL: es lo mas rapido, lo menos
//     comprimido y lo menos pesado. Con REDES_HEVC=0 se convierte a H.264 para
//     los moviles que no lo abren, y eso cuesta un segundo de CPU por segundo de
//     video y engorda el fichero.
//   · Los 16 MB de WhatsApp. Lo que no cabe se ajusta (recodificado): no se
//     cambia por una copia peor. 16 MB es el limite real del envio en linea,
//     comprobado.
//
// Se cuentan del propio log, que es donde el bot ya lo dice.
{
  const hevcTalCual = !/^(0|no|false|off)$/i.test(String(process.env.REDES_HEVC || '').trim());
  // El log se pide aparte: el de arriba vive dentro de su bloque y ahi no llega.
  const logRedes = sh('pm2 logs bot --out --lines 400 --nostream 2>/dev/null', 20000) || '';
  const lineas = logRedes.split('\n');
  const recodificados = lineas.filter((l) => /redes: recodificado/.test(l)).length;

  if (hevcTalCual) bien('vídeos de redes: el HEVC va tal cual, sin recodificar (REDES_HEVC=0 lo convierte)');
  else aviso('REDES_HEVC=0: el HEVC se convierte a H.264, y un vídeo largo tarda lo que dura',
    'si nadie del grupo tiene problemas para abrirlos, quita REDES_HEVC del .env y reinicia');
  if (recodificados > 0) {
    bien(`${recodificados} vídeo(s) se recodificaron (no cabían${hevcTalCual ? '' : ' o venían en HEVC'}); el detalle, en pm2 logs`);
  }
}

// 4. Lo que diga el log. Se buscan las frases EXACTAS que imprime el bot al
//    rendirse, no palabras sueltas: "error" a secas sale por mil motivos
//    inofensivos y convertiría esto en una alarma que nadie se cree.
const errLog = sh(`pm2 logs bot --err --lines 200 --nostream 2>/dev/null`, 20000);
if (errLog) {
  const señales = [
    [/Sesión cerrada \d+ veces seguidas/, 'WhatsApp cerró la sesión varias veces: puede haber una restricción en la cuenta', 'revisa el teléfono → Dispositivos vinculados'],
    [/No se pudo reconectar/,             'se agotaron los intentos de reconexión', 'pm2 restart bot'],
    [/Sesión rechazada \(401\)/,          'WhatsApp rechazó la sesión (401) en algún momento', 'si se repite, revisa el teléfono'],
    [/\((402|403|406)\)\. Dejo de reintentar/, 'WhatsApp no deja entrar a la cuenta del bot (402, 403 o 406)', 'mira el teléfono del bot: avisos de bloqueo y Dispositivos vinculados'],
    [/JavaScript heap out of memory/,     'se quedó sin memoria', 'pm2 start ecosystem.config.js  (pone el tope de RAM)'],
    [/ENOSPC|no space left/i,             'DISCO LLENO: es lo que corrompe la sesión de WhatsApp', 'pm2 flush && rm -rf temp/*'],
  ];
  const vistas = señales.filter(([re]) => re.test(errLog));

  // El log guarda lo de HOY y lo de hace un mes en el mismo fichero, así que una
  // caída ya resuelta seguiría saliendo en rojo para siempre. Si el bot está
  // conectado ahora mismo y no hay marca de parada, lo del log ya pasó: se dice
  // como historial, no como problema. Sin esto el aviso se vuelve permanente,
  // la gente aprende a ignorarlo, y el día que sea de verdad tampoco lo mirará.
  const enMarcha = bot?.pm2_env?.status === 'online' && !fs.existsSync(parado);

  if (!vistas.length) {
    bien('el log de errores no tiene ninguna señal conocida de caída');
  } else if (enMarcha) {
    // LA PISTA VA POR anota(), NO POR console.log.
    //
    // Estaba suelta y por eso salia huerfana: en el modo resumen los demas
    // renglones se guardan y se pintan al final, y este se escapaba del
    // mecanismo y aparecia ARRIBA DEL TODO, antes de la cabecera y sin la linea
    // a la que pertenece. Una pista sin su aviso no se entiende y encima
    // ensucia justo la salida que se lee de un vistazo.
    vistas.forEach(([, que], i) => {
      anota('ok', `ya resuelto — en el log viejo: ${que}`,
        i === 0 ? 'pm2 flush   (limpia el historial para que no vuelva a salir)' : null);
    });
  } else {
    for (const [, que, arreglo] of vistas) aviso(`en el log: ${que}`, arreglo);
  }
} else {
  aviso('no pude leer el log de pm2 (¿el proceso se llama distinto?)', 'pm2 ls');
}

// ─── Logs ────────────────────────────────────────────────────────────────────
titulo('Logs');
const modulos = sh('pm2 jlist --raw') || '';
const tieneRotate = sh('pm2 ls').includes('logrotate') || modulos.includes('logrotate');
if (tieneRotate) {
  const conf = sh('pm2 conf pm2-logrotate') || '';
  const max = (conf.match(/max_size\s+(\S+)/) || [])[1];
  const retain = (conf.match(/retain\s+(\S+)/) || [])[1];
  bien(`pm2-logrotate instalado${max ? ` (corta a ${max}, guarda ${retain || '?'})` : ''}`);
} else {
  mal('pm2-logrotate NO está instalado: los logs crecen sin freno hasta llenar el disco',
    'pm2 install pm2-logrotate && pm2 set pm2-logrotate:max_size 10M && pm2 set pm2-logrotate:retain 5');
}

const logDir = path.join(process.env.HOME || '/root', '.pm2/logs');
if (fs.existsSync(logDir)) {
  let bytes = 0;
  for (const f of fs.readdirSync(logDir)) {
    try { bytes += fs.statSync(path.join(logDir, f)).size; } catch {}
  }
  const mb = Math.round(bytes / 1024 / 1024);
  if (mb > 200) aviso(`los logs ocupan ${mb} MB`, 'pm2 flush');
  else bien(`los logs ocupan ${mb} MB`);
}

// ─── Disco ───────────────────────────────────────────────────────────────────
titulo('Disco');
const df = sh(`df -h ${RAIZ} | tail -1`).split(/\s+/);
if (df.length >= 5) {
  const usado = parseInt(df[4], 10);
  const libre = df[3];
  if (usado >= 90) mal(`disco al ${usado}% (quedan ${libre}). Si se llena, el bot pierde la sesión de WhatsApp`, 'pm2 flush  y borra lo que no uses');
  else if (usado >= 75) aviso(`disco al ${usado}% (quedan ${libre})`);
  else bien(`disco al ${usado}%, quedan ${libre}`);
}

// Residuo conocido: los binarios de sharp. Nadie declara sharp como
// dependencia, asi que si reaparecen es que un npm install los ha vuelto a
// traer y son 27 MB que no usa nadie.
if (fs.existsSync(path.join(RAIZ, 'node_modules/@img'))) {
  aviso('los binarios de sharp han vuelto a instalarse (27 MB que no usa nadie)',
    'rm -rf node_modules/sharp node_modules/@img');
}

for (const [nombre, dir] of [['caché de música', 'data/music_cache'], ['caché de fotos', 'data/pfpcache'], ['temporales', 'temp']]) {
  const d = path.join(RAIZ, dir);
  if (!fs.existsSync(d)) continue;
  let bytes = 0;
  const andar = (p) => {
    for (const f of fs.readdirSync(p)) {
      const full = path.join(p, f);
      try { const st = fs.statSync(full); bytes += st.isDirectory() ? (andar(full), 0) : st.size; } catch {}
    }
  };
  try { andar(d); } catch {}
  const mb = Math.round(bytes / 1024 / 1024);
  const tope = dir.includes('music') ? 400 : dir.includes('pfp') ? 60 : 100;
  if (mb > tope) aviso(`${nombre}: ${mb} MB, por encima de su tope (${tope} MB)`);
  else bien(`${nombre}: ${mb} MB`);
}

// Temporales huerfanos: cada uno es un cierre brusco anterior. El bot los barre
// al arrancar, asi que si aparecen MUCHOS es que se esta muriendo a menudo.
const tmps = fs.existsSync(path.join(RAIZ, 'data'))
  ? fs.readdirSync(path.join(RAIZ, 'data')).filter(f => f.endsWith('.tmp')).length
  : 0;
if (tmps > 5) aviso(`${tmps} temporales a medio escribir en data/: el bot se esta cerrando de golpe a menudo`, 'pm2 logs bot --err --lines 50');
else if (tmps) bien(`${tmps} temporal suelto en data/ (el bot lo barre al arrancar)`);

// ─── Dependencias ────────────────────────────────────────────────────────────
titulo('Dependencias');
const auditJson = sh('npm audit --omit=dev --json 2>/dev/null', 60000);
if (auditJson) {
  try {
    const a = JSON.parse(auditJson);
    const v = a.metadata?.vulnerabilities || {};
    const graves = (v.high || 0) + (v.critical || 0);
    const total = Object.values(v).reduce((x, y) => x + y, 0);
    if (graves) mal(`${graves} vulnerabilidades graves`, 'npm audit fix');
    else if (total) aviso(`${total} vulnerabilidades leves`, 'npm audit fix');
    else bien('sin vulnerabilidades');
  } catch { aviso('no pude leer el informe de npm audit'); }
}
// EL FIN DE SOPORTE VA POR FECHA, NO POR NUMERO ESCRITO A MANO.
//
// Aqui solo se avisaba por debajo de Node 18, asi que a un Node 20 —que dejo de
// recibir parches de seguridad en abril de 2026— le ponia un ✔ y a correr. Un
// chequeo de salud que da por bueno algo caducado es peor que no tenerlo.
//
// Con las fechas puestas, esto envejece SOLO: el dia que Node 22 salga de
// soporte empieza a avisar sin que nadie toque el fichero. Es lo contrario de lo
// que hacen los comentarios con cifras dentro, que se quedan viejos y mienten.
const FIN_DE_SOPORTE = {   // final del mantenimiento de cada LTS
  18: Date.UTC(2025, 3, 30),
  20: Date.UTC(2026, 3, 30),
  22: Date.UTC(2027, 3, 30),
  24: Date.UTC(2028, 3, 30),
};
const nodeMayor = Number(process.versions.node.split('.')[0]);
const fin = FIN_DE_SOPORTE[nodeMayor];
const siguienteLTS = Object.keys(FIN_DE_SOPORTE)
  .map(Number).filter((v) => FIN_DE_SOPORTE[v] > Date.now()).sort((a, b) => a - b)[0];

if (nodeMayor < 18) {
  mal(`Node ${process.versions.node} es demasiado viejo para Baileys`, `actualiza a Node ${siguienteLTS || 22}`);
} else if (fin && fin < Date.now()) {
  const meses = Math.round((Date.now() - fin) / (30 * 86400000));
  aviso(`Node ${process.versions.node} lleva ${meses} mes(es) sin soporte: ya no recibe parches de seguridad`,
    `pasa a Node ${siguienteLTS || 22} (y de paso npm se actualiza solo, viene dentro)`);
} else if (!fin) {
  bien(`Node ${process.versions.node}`);   // version que no esta en la tabla: no se opina
} else {
  bien(`Node ${process.versions.node}`);
}

// ─── El anti-empresa: cuánto acierta ─────────────────────────────────────────
//
// El bot lo mide solo una vez al día (src/utils/precisionEmpresa.js) y aquí se
// enseña, también en el resumen de cada `npm run update`. El dueño lo quiere
// en la VPS, no en el grupo (22 oct).
{
  try {
    const p = require(path.join(RAIZ, 'src/utils/precisionEmpresa'));
    const fs2 = require('fs');
    let dato = null;
    try { dato = JSON.parse(fs2.readFileSync(path.join(RAIZ, 'data/precisionEmpresa.json'), 'utf8')); } catch { dato = null; }
    const l = p.lineaEstado(dato);
    if (l.tipo === 'aviso') aviso(l.texto, l.arreglo);
    else bien(l.texto, true);
  } catch (e) {
    aviso(`Anti-empresa: no pude leer la precisión (${e.message})`);
  }
  // Y la comprobación en lote al entrar (9 nov): cuántos, cuántos Business, y
  // si a alguno se le escapó (lo vio el perfil después).
  try {
    const L = require(path.join(RAIZ, 'src/utils/empresaLote'));
    let d = null;
    try { d = JSON.parse(require('fs').readFileSync(path.join(RAIZ, 'data/empresaLote.json'), 'utf8')); } catch { d = null; }
    const l = L.lineaEstado(d);
    if (l.tipo === 'aviso') aviso(l.texto, l.arreglo);
    else bien(l.texto, true);
  } catch { /* módulo nuevo */ }
}

// ─── Expulsiones que no salieron (15 dic) ───────────────────────────────────
//
// El dueño, con la captura de un «Expulsada y vetada» seguido de «No he podido
// echar a @…»: «está ridiculizando al bot». En el grupo ya no se dice nada: si
// una expulsión no sale, el bot borra su propio aviso (utils/pullaExpulsion.js).
// Aquí se dice cuántas y por qué: 403, el número no puede; «excepcion», el tope
// del número o un corte; «no soy admin». Esa persona sigue en el grupo.
{
  const DIA = 24 * 60 * 60 * 1000;
  const deHoy = (l) => {
    const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})/.exec(l);
    return !m || Date.now() - Date.parse(m[1]) < DIA;
  };
  const no = delLog(/Expulsión que no ha salido/, 200).filter(deHoy);
  if (no.length) {
    mal(`${no.length} expulsión(es) en 24 h que no salieron: esa persona sigue en el grupo (el aviso se borró solo)`,
      `échala a mano con !kick. La última: ${no[no.length - 1].replace(/^\S+: /, '').slice(0, 200)}`);
  }
}

// ─── Las protecciones, grupo a grupo (9 nov) ────────────────────────────────
//
// «Verifica qué comando de seguridad está flaqueando.» El bot escribe en cada
// repaso (cada seis minutos) si es admin y qué tiene encendido en cada grupo.
// Aquí se señala lo que falla: sin admin no se borra ni se echa nada, y una
// protección apagada no protege. El anti-empresa viene apagado en cada grupo.
{
  let panel = null;
  try { panel = JSON.parse(require('fs').readFileSync(path.join(RAIZ, 'data/panelGrupos.json'), 'utf8')); } catch { panel = null; }
  const filas = Array.isArray(panel?.grupos) ? panel.grupos : [];
  if (!filas.length) {
    bien('Protecciones por grupo: el bot aún no ha hecho su primer repaso (sale a los pocos minutos de conectar)', true);
  } else {
    const nombre = (f) => f.nombre || `grupo …${f.id}`;
    const lista = (xs) => xs.slice(0, 6).map(nombre).join(', ') + (xs.length > 6 ? ` y ${xs.length - 6} más` : '');
    const hace = Math.round((Date.now() - panel.ts) / 60000);
    const activos = filas.filter((f) => f.bot);
    const sinAdmin = activos.filter((f) => f.admin === false);
    const sinFicha = activos.filter((f) => f.admin === null);
    const apagados = filas.filter((f) => !f.bot);
    const sinLink = activos.filter((f) => !f.antilink);
    const sinEmpresa = activos.filter((f) => !f.antiempresa);
    if (sinAdmin.length) {
      mal(`el bot NO es admin en ${sinAdmin.length} grupo(s): ${lista(sinAdmin)}. Ahí no borra, no echa ni veta nada`,
        'dale admin al número del bot en esos grupos');
    }
    if (sinEmpresa.length) {
      aviso(`anti-empresa APAGADO en ${sinEmpresa.length} grupo(s): ${lista(sinEmpresa)}`, 'en cada uno: !antiempresa on');
    }
    if (sinLink.length) aviso(`antilink apagado en ${sinLink.length} grupo(s): ${lista(sinLink)}`, 'en cada uno: !antilink on');
    if (apagados.length) aviso(`bot apagado (!off) en ${apagados.length} grupo(s): ${lista(apagados)}. Ahí no vigila nada, tampoco las historias`, 'en cada uno: !on');
    if (sinFicha.length) bien(`${sinFicha.length} grupo(s) sin ficha todavía: se sabrá en el próximo repaso`, true);
    if (!sinAdmin.length && !sinEmpresa.length && !sinLink.length && !apagados.length) {
      bien(`Protecciones: ${filas.length} grupo(s), admin en todos, antilink y anti-empresa encendidos (hace ${hace} min)`, true);
    }
  }
}

// ─── La cola de salida: cuánto esperan los mensajes del bot ──────────────────
//
// El cuello de botella del bot (5 nov): todo lo que manda sale de uno en uno
// con un hueco que protege al número. El bot apunta cuánto espera cada envío
// (src/utils/ritmo.js) y aquí se ve si la fila se llena.
{
  try {
    const r = require(path.join(RAIZ, 'src/utils/ritmo'));
    let dato = null;
    try { dato = JSON.parse(require('fs').readFileSync(path.join(RAIZ, 'data/colaSalida.json'), 'utf8')); } catch { dato = null; }
    const l = r.lineaCola(dato);
    if (l.tipo === 'aviso') aviso(l.texto, l.arreglo);
    else bien(l.texto, true);
    // Y los topes de consultas a los que se llegó (8 nov): si el anti-empresa
    // tarda, aquí se ve si es porque se acaba el cupo.
    //
    // APARTE LO QUE PIDE ALGUIEN Y LO QUE EL BOT MIRA SOLO (22 dic). Lo segundo
    // tiene su propio tope, bajado a propósito: que se llene es lo previsto y
    // no hay nada que arreglar. Lo que avisa es que se quede sin sitio alguien
    // que ha escrito un comando.
    const topes = Object.entries((dato && dato.topes) || {});
    const nombres = { getBusinessProfile: 'comprobar si es Business', profilePictureUrl: 'fotos de perfil', fetchStatus: 'info de perfil', onWhatsApp: 'números con WhatsApp', groupParticipantsUpdate: 'expulsar o dar admin', usyncEmpresa: 'mirar en lote a quien entra' };
    const delBot = ([k]) => k === 'usyncEmpresa' || k.endsWith('·propia');
    const lista = (xs) => xs.map(([k, v]) => `${nombres[k.replace('·propia', '')] || k} ${v}`).join(', ');
    const pedidos = topes.filter((t) => !delBot(t));
    const propios = topes.filter(delBot);
    if (pedidos.length) {
      aviso(`Topes de consultas alcanzados en 24 h por comandos de la gente: ${lista(pedidos)}`,
        'no se suben (protegen al número). A quien lo pidió se le dice; al rato vuelve a haber sitio');
    }
    if (propios.length) {
      bien(`Lo que el bot quiso mirar por su cuenta en 24 h y no cupo en su tope: ${lista(propios)} (es lo previsto: quien escribe se vuelve a mirar después)`, true);
    }
  } catch (e) {
    aviso(`Cola de salida: no pude leerla (${e.message})`);
  }
}

// ─── Lo que gasta el bot cada día, antes y durante la pausa del aura ─────────
//
// El dueño (22 dic): «Guarda envíos y consultas de perfiles por día, antes y
// durante la pausa, y cuántas veces piden comandos de aura. Solo recuentos, sin
// nombres ni números». Las cuentas y las frases, en utils/consumo.js. La lista
// día a día, con `npm run estado -- -v`.
{
  try {
    let dato = null;
    try { dato = JSON.parse(fs.readFileSync(path.join(RAIZ, 'data/consumo.json'), 'utf8')); } catch { dato = null; }
    for (const l of require(path.join(RAIZ, 'src/utils/consumo')).lineasEstado(dato)) bien(l.texto, l.clave);
  } catch (e) {
    aviso(`Consumo por día: no pude leerlo (${e.message})`);
  }
}

// ─── Veredicto ───────────────────────────────────────────────────────────────
const B = '\x1b[1m', F = '\x1b[0m', VERDE = '\x1b[32m', ROJO = '\x1b[31m', AMBAR = '\x1b[33m', AZUL = '\x1b[36m';

if (DETALLE) {
  console.log('\n' + '─'.repeat(52));
  if (!problemas && !avisos) console.log(`${VERDE}${B}  TODO EN ORDEN. No hay nada que hacer.${F}\n`);
  else if (!problemas) console.log(`${AMBAR}${B}  Funciona, pero hay ${avisos} ${avisos === 1 ? 'cosa mejorable' : 'cosas mejorables'} (las marcadas con !).${F}\n`);
  else console.log(`${ROJO}${B}  ${problemas} ${problemas === 1 ? 'cosa que arreglar' : 'cosas que arreglar'} (las marcadas con ✘). Copia el comando en azul de debajo de cada una.${F}\n`);
} else {
  // El resumen. Tres lineas de "esta vivo y corriendo lo que toca", y despues
  // TODO lo que pide atencion — nada se esconde por brevedad, que seria el
  // unico modo de que este modo fuera peor que el largo.
  const titular = problemas ? `${ROJO}${B}HAY ${problemas} ${problemas === 1 ? 'COSA' : 'COSAS'} QUE ARREGLAR${F}`
                : avisos    ? `${AMBAR}${B}FUNCIONA${F}`
                :             `${VERDE}${B}TODO EN ORDEN${F}`;
  console.log(`\n${B}DADDY'S BOT${F} · ${titular}\n`);

  for (const it of items.filter((x) => x.clave)) console.log(`  ${C.ok}  ${it.texto}`);

  const pendientes = items.filter((x) => x.tipo !== 'ok');
  if (pendientes.length) {
    console.log('');
    for (const it of pendientes) {
      console.log(`  ${it.tipo === 'mal' ? C.mal : C.avi}  ${it.texto}`);
      if (it.arreglo) console.log(`      ${AZUL}→ ${it.arreglo}${F}`);
    }
  }

  // Cuantas comprobaciones se han hecho y no se estan enseñando. Sin esto, el
  // resumen parece una revision de tres cosas en vez de la de siempre.
  const calladas = items.length - items.filter((x) => x.clave).length - pendientes.length;
  console.log(`\n  ${AZUL}npm run estado -- -v${F}  ${calladas} comprobaciones más, todas en verde\n`);
}

process.exit(problemas ? 1 : 0);
