// Menu
const menuBtn = document.querySelector('.menu-btn');
menuBtn.addEventListener('click', () => {
  menuBtn.setAttribute('aria-expanded', document.querySelector('#menu').classList.toggle('open'));
});

// Tabs (home and package pages)
for (const list of document.querySelectorAll('[role=tablist]')) {
  const tabs = [...list.querySelectorAll('[role=tab]')];
  const select = (tab) => tabs.forEach((t) => {
    const on = t === tab;
    const panel = document.getElementById(t.getAttribute('aria-controls'));
    t.setAttribute('aria-selected', on);
    t.tabIndex = on ? 0 : -1;
    t.classList.toggle('active', on);
    panel.hidden = !on;
    panel.classList.toggle('active', on);
  });
  tabs.forEach((t) => t.addEventListener('click', () => select(t)));
  list.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const next = tabs[(tabs.indexOf(document.activeElement) + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
    select(next);
    next.focus();
  });
  select(tabs.find((t) => t.getAttribute('aria-selected') === 'true') || tabs[0]);
}

// Sliders: native sideways scrolling, plus arrow buttons
for (const slider of document.querySelectorAll('.slider')) {
  const track = slider.querySelector('.track');
  for (const [dir, label] of [[-1, 'Xem mục trước'], [1, 'Xem mục sau']]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `arrow ${dir < 0 ? 'prev' : 'next'}`;
    b.setAttribute('aria-label', label);
    b.addEventListener('click', () => {
      const atEnd = dir > 0 ? track.scrollLeft + track.clientWidth >= track.scrollWidth - 5 : track.scrollLeft <= 5;
      const step = track.children[1].offsetLeft - track.children[0].offsetLeft;
      if (atEnd) track.scrollTo({ left: dir > 0 ? 0 : track.scrollWidth });
      else track.scrollBy({ left: dir * step });
    });
    slider.append(b);
  }
}

// Enlarge a photo
const dialog = document.createElement('dialog');
dialog.className = 'lightbox';
dialog.innerHTML = '<button type="button" aria-label="Đóng">×</button><img alt="">';
document.body.append(dialog);
dialog.addEventListener('click', () => dialog.close());
function zoom(src, alt) {
  Object.assign(dialog.querySelector('img'), { src, alt });
  dialog.showModal();
}
document.addEventListener('click', (e) => {
  const el = e.target.closest('a.zoom, [data-zoom]');
  if (!el) return;
  e.preventDefault();
  zoom(el.dataset.zoom || el.href, el.querySelector('img')?.alt || el.textContent.trim());
});
for (const el of document.querySelectorAll('[data-zoom]')) {
  el.tabIndex = 0;
  el.setAttribute('role', 'button');
  el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.click(); } });
}

// Enquiry forms. An Admin can turn the module off; the form then asks the visitor to call.
const hotline = document.querySelector('.site-head .call');
const CALL = `Vui lòng gọi <a href="${hotline.getAttribute('href')}">${hotline.textContent}</a>.`;
for (const form of document.querySelectorAll('.enquiry, .enquiry-pkg')) {
  // Hidden from people; spam programs fill it in.
  form.insertAdjacentHTML('beforeend', '<input name="website" tabindex="-1" autocomplete="off" aria-hidden="true" hidden>');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    let note = form.querySelector('[role=status]');
    if (!note) {
      note = document.createElement('p');
      note.setAttribute('role', 'status');
      form.append(note);
    }
    const button = form.querySelector('[type=submit]');
    button.disabled = true;
    note.textContent = 'Đang gửi...';
    let result = {};
    try {
      const r = await fetch('/api/enquiries', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...Object.fromEntries(new FormData(form)), page: location.pathname }),
      });
      result = await r.json();
    } catch { /* reported below */ }
    button.disabled = false;
    if (result.success) {
      form.reset();
      note.innerHTML = `Tang Lễ Việt đã tiếp nhận thông tin của gia đình. Điều phối viên trực ban sẽ liên hệ lại qua số điện thoại đã đăng ký trong thời gian sớm nhất. Trường hợp cần hỗ trợ gấp, xin vui lòng gọi thẳng Hotline 24/7: ${CALL.replace('Vui lòng gọi ', '')}`;
    } else note.innerHTML = `${result.error || 'Không kết nối được.'} Thông tin <strong>chưa được gửi</strong>. ${CALL}`;
  });
}
