// El apelativo de dominancia al final de una respuesta («…, pequeña.»).
//
// Lo quito Grok el 8 oct junto con las 337 frases que lo llevaban, y el dueño
// lo pidio de vuelta el 10 oct: «recupera todas y recortalas un 50 %». Volvio
// la mitad, en su sitio de antes.
//
// Al tier dueño no se le dice: el bot no le habla asi a quien lo manda. En las
// respuestas fijas lo resuelve `voc`; en las frases de los pools, `sinApelativo`
// envuelve el socket del comando cuando quien escribe, o a quien apunta, es del
// tier dueño, y lo quita del texto antes de mandarlo.
'use strict';
const { isOwner, sameUser } = require('./wa');

const APELATIVOS = ['pequeña', 'chiquitina', 'muñeca', 'princesa', 'reina', 'mi niña', 'cosita', 'gatita', 'bebé', 'muñequita'];
const RE_APELATIVO = new RegExp(`, (?:${APELATIVOS.join('|')})(?=[.!?…]|$)`, 'g');

// Los que abren o van dentro de las frases de % («Ay, mi pequeño: …», dueño,
// 26 dic). Al tier dueño tampoco le llegan: se quita solo el apelativo. Los
// demás («Eh, cabrón», «Mira, colega») sí, que esos no son de dominancia.
const RE_APERTURA = /, (?:mi pequeñ[oa]|pequeñ[oa]|princeso|princesa|criatura)(?=[:,])/g;
const RE_AY = /(^|\n)(Ay|Oye|Ven aquí|Mira|Eh)[:,] (\S)/g;

function voc(jid, fromMe, groupMeta, palabra) {
  try { if (isOwner(jid, fromMe, groupMeta)) return ''; } catch { return ''; }
  const p = Array.isArray(palabra) ? palabra[Math.floor(Math.random() * palabra.length)] : palabra;
  return `, ${p}`;
}

// Sin mirar a nadie: para las respuestas de dentro de un comando, que ya van
// por el socket de `sinApelativo` cuando toca el tier dueño.
function apel(palabra) {
  const p = Array.isArray(palabra) ? palabra[Math.floor(Math.random() * palabra.length)] : palabra;
  return `, ${p}`;
}

// `dicho` es lo que ha escrito la persona: si el apelativo es suyo —*!tagall
// buenas noches, princesa.*—, no es el bot quien se lo dice y se queda (27 dic).
function quitarApelativo(texto, dicho = '') {
  if (typeof texto !== 'string') return texto;
  const suyo = (m, i, t) => (dicho && String(dicho).includes(t.slice(Math.max(0, i - 12), i) + m) ? m : '');
  RE_APERTURA.lastIndex = 0;
  const abre = RE_APERTURA.test(texto);
  const limpio = texto.replace(RE_APELATIVO, suyo);
  return abre ? limpio.replace(RE_APERTURA, suyo).replace(RE_AY, (t, i, p, l) => i + l.toUpperCase()) : limpio;
}

// ¿Este mensaje nombra a esta persona? Mencionar a medio grupo a la vez no es
// nombrar a nadie.
const nombra = (c, j) => Boolean(j) && (
  (Array.isArray(c?.mentions) && c.mentions.length <= 5 && c.mentions.some((m) => sameUser(m, j)))
  || String(c?.text || c?.caption || '').includes(`@${String(j).split('@')[0].split(':')[0]}`));

// Con `soloSi` (a quién apunta el comando), solo se toca el mensaje que le
// nombra: lo demás se lo dice a quien lo escribió, y ahí el apelativo se queda.
//
// Con `menosA` (lo escribe uno del tier sobre otra persona), al revés: lo que se
// le dice a ESA persona —la nombra a ella y no a él, `de`— no se toca (27 dic).
// El apelativo era para ella: *!simp @ana* salía sin el suyo solo cuando lo
// escribía uno, y comparando dos se sabía quién.
function sinApelativo(sock, { soloSi = null, menosA = null, de = null, dicho = '' } = {}) {
  const leToca = (c) => (soloSi ? nombra(c, soloSi) : !(nombra(c, menosA) && !nombra(c, de)));
  return new Proxy(sock, {
    get(t, prop, r) {
      if (prop === 'sendMessage') {
        return (jid, c, o) => {
          let cc = c;
          if (!leToca(c)) return t.sendMessage(jid, c, o);
          if (c && typeof c.text === 'string') cc = { ...c, text: quitarApelativo(c.text, dicho) };
          else if (c && typeof c.caption === 'string') cc = { ...c, caption: quitarApelativo(c.caption, dicho) };
          return t.sendMessage(jid, cc, o);
        };
      }
      const v = Reflect.get(t, prop, r);
      return typeof v === 'function' ? v.bind(t) : v;
    },
  });
}

module.exports = { voc, apel, quitarApelativo, sinApelativo, APELATIVOS };
