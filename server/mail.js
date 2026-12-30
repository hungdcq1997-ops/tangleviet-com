// Sends one plain-text email through Gmail (SMTP over TLS), so no npm package is needed.
const crypto = require('node:crypto');
const tls = require('node:tls');

const HOST = 'smtp.gmail.com';
const b64 = (s) => Buffer.from(s).toString('base64');

// to, cc and bcc: addresses separated by commas. Bcc is only told to Gmail, never written in the email.
// The subject must stay under 45 bytes: longer ones have to be split into several encoded words.
async function sendMail({ user, pass, to, cc = '', bcc = '', subject, text }, socket = tls.connect({ host: HOST, port: 465, servername: HOST })) {
  const list = (s) => s.split(/[\s,]+/).filter(Boolean);
  socket.setEncoding('utf8');
  socket.setTimeout(20e3, () => socket.destroy(new Error('Gmail không trả lời.')));
  socket.on('error', () => {}); // Reported through the replies below.
  const replies = (async function* read() {
    let buffer = '';
    for await (const chunk of socket) {
      buffer += chunk;
      for (let m; (m = buffer.match(/^(?:\d{3}-.*\r\n)*(\d{3})(?: .*)?\r\n/)); buffer = buffer.slice(m[0].length)) yield m;
    }
    throw new Error('Gmail đã ngắt kết nối.');
  }());
  const step = async (line, code) => {
    if (line) socket.write(`${line}\r\n`);
    const [reply, got] = (await replies.next()).value;
    if (got === '535' || got === '534') throw new Error('Gmail từ chối đăng nhập. Hãy kiểm tra địa chỉ email và Mật khẩu ứng dụng.');
    if (got !== code) throw new Error(`Gmail báo lỗi: ${reply.trim()}`);
  };
  try {
    await step('', '220');
    await step('EHLO localhost', '250');
    await step(`AUTH PLAIN ${b64(`\0${user}\0${pass}`)}`, '235');
    await step(`MAIL FROM:<${user}>`, '250');
    for (const address of new Set([to, cc, bcc].flatMap(list))) await step(`RCPT TO:<${address}>`, '250');
    await step('DATA', '354');
    const header = (name, s) => (s ? [`${name}: ${list(s).map((a) => `<${a}>`).join(',\r\n ')}`] : []);
    await step([
      `From: =?UTF-8?B?${b64('Website Tang Lễ Việt')}?= <${user}>`, ...header('To', to), ...header('Cc', cc), `Subject: =?UTF-8?B?${b64(subject)}?=`, `Date: ${new Date().toUTCString().replace('GMT', '+0000')}`,
      `Message-ID: <${crypto.randomUUID()}@tangleviet.vn>`, 'MIME-Version: 1.0', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64',
      '', b64(text).replace(/.{76}/g, '$&\r\n'), '.',
    ].join('\r\n'), '250');
    socket.write('QUIT\r\n');
  } finally { socket.destroySoon(); }
}

module.exports = { sendMail };
