// The "Mã HTML" window: shows the code of what is being edited, and takes pasted code or a file.
// "notes(code)" lists what staff should know before using it; "apply(code)" returns a message when the code cannot be used.
function openCodeBox({ title, hint, code, file, notes, apply }) {
  const box = document.createElement('dialog');
  box.className = 'code-box';
  box.setAttribute('aria-label', title);
  box.innerHTML = `<form><h2></h2><p></p>
    <div><label><i class="fa-solid fa-upload"></i> Tải tệp mã lên<input type="file" accept=".html,.htm,.txt,text/html,text/plain"></label><button type="button" data-do="save"><i class="fa-solid fa-download"></i> Tải mã về</button></div>
    <textarea spellcheck="false" aria-label="Mã HTML"></textarea><ul role="status" hidden></ul><p class="code-error" role="alert" hidden></p>
    <div><button type="button" data-do="close">Hủy</button><button class="main">Dùng mã này</button></div></form>`;
  const [text, list, error] = ['textarea', 'ul', '.code-error'].map((s) => box.querySelector(s));
  box.querySelector('h2').textContent = title;
  box.querySelector('p').textContent = hint;
  text.value = code;
  let timer;
  const check = () => {
    error.hidden = true;
    const lines = text.value.trim() ? notes(text.value) : [];
    list.replaceChildren(...lines.map((line) => Object.assign(document.createElement('li'), { textContent: line })));
    list.hidden = !lines.length;
  };
  const fail = (message) => { error.textContent = message; error.hidden = false; };
  text.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(check, 300); });
  box.querySelector('[type=file]').addEventListener('change', async (e) => {
    const picked = e.target.files[0];
    if (!picked) return;
    const content = await picked.text();
    e.target.value = '';
    // A Word file or a picture is not text.
    if (content.includes('\0')) return fail('Tệp này không phải tệp mã. Hãy chọn tệp .html hoặc .txt.');
    text.value = content;
    text.scrollTop = 0;
    check();
  });
  box.querySelector('[data-do=save]').addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([text.value], { type: 'text/html;charset=utf-8' }));
    Object.assign(document.createElement('a'), { href: url, download: `${file}.html` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  box.querySelector('[data-do=close]').addEventListener('click', () => box.close());
  box.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!text.value.trim()) return fail('Chưa có mã.');
    const button = box.querySelector('.main');
    button.disabled = true;
    const problem = await apply(text.value);
    button.disabled = false;
    if (problem) fail(problem); else box.close();
  });
  // Escape here must not also close what is behind.
  box.addEventListener('keydown', (e) => { if (e.key === 'Escape') e.stopPropagation(); });
  box.addEventListener('close', () => box.remove());
  document.body.append(box);
  box.showModal();
  text.focus();
  text.setSelectionRange(0, 0);
  text.scrollTop = 0;
  check();
}

const parseCode = (code) => new DOMParser().parseFromString(code, 'text/html');
const wholePage = (code) => /<!doctype|<html\b|<body\b/i.test(code);
// The styles of the code, then its elements. The parser puts styles at the start of the code in the head.
const codeStyles = (doc) => [...doc.head.querySelectorAll('style, link[rel=stylesheet][href^="/css/"]:not([href="/css/site.css"])')].map((el) => `${el.outerHTML}\n`).join('');

// What goes between the menu and the footer. From a whole web page, its own header and footer are left out.
function contentFromCode(code) {
  const doc = parseCode(code);
  doc.querySelectorAll('script').forEach((el) => el.remove());
  if (wholePage(code)) doc.querySelectorAll('body > :is(header, nav, footer)').forEach((el) => el.remove());
  const root = (wholePage(code) && doc.querySelector('main')) || doc.body;
  const html = root.innerHTML.trim();
  return html && codeStyles(doc) + html;
}

// Things in the code that the website will not show or run.
function codeNotes(code) {
  const doc = parseCode(code);
  const all = (selector) => [...doc.querySelectorAll(selector)];
  const url = (el) => (el.getAttribute('src') || el.getAttribute('href') || '').trim();
  const scripts = all('script').length;
  const outside = all('img, iframe, video, audio, source, link[rel=stylesheet]').filter((el) => /^(https?:)?\/\//i.test(url(el)));
  const missing = all('img').filter((el) => !/^(\/|https?:|data:)/i.test(url(el))).map((el) => url(el) || '(trống)');
  return [
    scripts && `${scripts} đoạn script (JavaScript) sẽ bị bỏ, vì lý do an toàn.`,
    outside.length && `${outside.length} ảnh, video hoặc kiểu chữ lấy từ website khác sẽ không hiện: ${outside.slice(0, 3).map(url).join(', ')}${outside.length > 3 ? '...' : ''} Hãy tải ảnh vào Thư viện ảnh rồi thay đường dẫn.`,
    missing.length && `${missing.length} ảnh chưa có trên website: ${missing.slice(0, 3).join(', ')}${missing.length > 3 ? '...' : ''} Hãy tải ảnh vào Thư viện ảnh rồi thay đường dẫn.`,
  ].filter(Boolean);
}

// ---- Menu and structure: [name, link, entries under it] as an HTML list, and back.
const escCode = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function listToCode(items, indent = '') {
  return `${indent}<ul>\n${items.map(([name, href, under]) => `${indent}  <li>${href ? `<a href="${escCode(href)}">${escCode(name)}</a>` : escCode(name)}${under?.length ? `\n${listToCode(under, `${indent}    `)}\n${indent}  ` : ''}</li>`).join('\n')}\n${indent}</ul>`;
}
function codeToList(code) {
  const doc = parseCode(code);
  doc.querySelectorAll('script, style, svg').forEach((el) => el.remove());
  const words = (el) => el.textContent.replace(/\s+/g, ' ').trim();
  const link = (a) => {
    const href = (a?.getAttribute('href') || '').trim();
    return !href || href === '#' ? '' : /^(tel:|mailto:|#)/.test(href) ? href : cleanPath(href);
  };
  const read = (list) => [...list.children].filter((el) => el.tagName === 'LI').map((li) => {
    const under = li.querySelector('ul, ol');
    under?.remove();
    const a = li.querySelector('a');
    return [words(a || li), link(a), ...(under ? [read(under)] : [])];
  }).filter(([name, , under]) => name || under?.length);
  const list = doc.querySelector('nav :is(ul, ol)') || doc.querySelector('ul, ol');
  return list ? read(list) : [...doc.querySelectorAll('a')].map((a) => [words(a), link(a)]);
}
const countList = (items) => items.reduce((n, [, , under]) => n + 1 + countList(under || []), 0);
const listNotes = (code) => { const n = countList(codeToList(code)); return [n ? `Đọc được ${n} mục.` : 'Chưa đọc được mục nào. Mã cần có danh sách <ul><li><a href="...">Tên</a></li></ul>.']; };
