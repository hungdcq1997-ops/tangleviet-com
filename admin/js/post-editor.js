// The "Sửa bài viết" screen. Uses the helpers in web-admin.js.
let post = null;        // the post on screen
let postSaved = '';     // its fields as last saved
let postRange = null;   // the cursor in the text, kept while a window is open
let postSaving = false;
let seoTimer;

const inCodeView = () => !$('postCode').hidden;
const postHtml = () => (inCodeView() ? $('postCode').value : $('postBody').innerHTML).replace(/(<p>(<br>|&nbsp;|\s)*<\/p>\s*)+$/, '').trim();
const postFields = () => ({
  title: $('postTitle').value, slug: $('postSlug').value, content_html: postHtml(), featured_image: post.featured_image, topic: $('postTopic').value,
  seo_keyword: $('postKw').value, meta_title: $('postMeta').value, meta_desc: $('postDesc').value,
});
const postDirty = () => Boolean(post) && JSON.stringify(postFields()) !== postSaved;
const leavePost = () => !postDirty() || confirm('Bài viết có thay đổi chưa lưu. Bỏ các thay đổi này?');
$('postTopic').innerHTML = `<option value=""></option>${TOPICS.map(([slug, name]) => `<option value="${slug}">${name}</option>`).join('')}`;
window.addEventListener('beforeunload', (e) => { if (postDirty()) e.preventDefault(); });

async function openPost(id) {
  if (!leavePost()) return;
  let found = { status: 'draft', featured_image: '', content_html: '' };
  const r = await api('GET', '/api/cms/pages');
  if (!r) return;
  allPages = r.pages;
  if (id) {
    found = r.pages.find((p) => p.id === id && p.type === 'post' && p.status !== 'trash');
    if (!found) { toast('Không tìm thấy bài viết.', true); return switchTab('posts'); }
  }
  post = found;
  for (const [field, key] of [['postTitle', 'title'], ['postSlug', 'slug'], ['postKw', 'seo_keyword'], ['postMeta', 'meta_title'], ['postDesc', 'meta_desc'], ['postTopic', 'topic']]) $(field).value = post[key] || '';
  postRange = null;
  $('postCode').value = post.content_html;
  setCodeView(false);
  // The field shows this computer's time; the server keeps UTC.
  const at = post.scheduled_at && new Date(`${post.scheduled_at.replace(' ', 'T')}Z`);
  $('postWhen').value = at ? new Date(at - at.getTimezoneOffset() * 60e3).toISOString().slice(0, 16) : '';
  postSaved = JSON.stringify(postFields());
  showSection('post-edit', 'posts');
  showPostState();
  $('postTitle').focus();
}

function showPostState() {
  const live = post.status === 'published';
  const waiting = post.status === 'scheduled';
  history.replaceState(null, '', `#bai-viet-${post.id || 'moi'}`);
  $('postHeading').textContent = post.id ? 'Sửa bài viết' : 'Thêm bài viết';
  $('postStatus').textContent = live ? 'Đã xuất bản' : waiting ? `Hẹn giờ đăng ${localTime(post.scheduled_at)}` : post.id ? 'Bản nháp' : 'Chưa lưu';
  $('postDate').textContent = post.updated_at ? `Lưu lần cuối: ${localTime(post.updated_at)}` : '';
  $('postDraftBtn').textContent = live ? 'Chuyển về bản nháp' : waiting ? 'Hủy hẹn giờ' : 'Lưu nháp';
  $('postPublishBtn').textContent = live ? 'Cập nhật' : waiting ? 'Đăng ngay' : 'Đăng bài';
  $('postSchedule').hidden = live;
  $('postScheduleBtn').textContent = waiting ? 'Lưu và giữ lịch hẹn' : 'Hẹn giờ đăng';
  $('postViewBtn').textContent = live ? 'Xem bài viết' : 'Xem trước';
  $('postHistoryBtn').hidden = $('postTrashBtn').hidden = !post.id;
  $('postImage').innerHTML = post.featured_image
    ? `<img src="${esc(post.featured_image)}" alt="Ảnh đại diện hiện tại"><button type="button" class="link-btn del" onclick="setPostImage('')">Xóa ảnh đại diện</button>` : '';
  $('postImageBtn').textContent = post.featured_image ? 'Đổi ảnh' : 'Chọn ảnh đại diện';
  showPostSeo();
}

// The address the server will make from the title, for the score of a post that is not saved yet.
const slugFromTitle = () => `tin-tuc/${toSlug($('postTitle').value) || 'ten-bai-viet'}`;
function showPostSeo() {
  if (!post) return;
  $('postTopic').options[0].text = `Tự động theo tiêu đề: ${topicFromTitle($('postTitle').value)[1]}`;
  const p = { ...post, ...postFields(), slug: $('postSlug').value || slugFromTitle() };
  const { score } = renderSeoPanel($('postSeo'), p);
  $('postScore').innerHTML = p.seo_keyword.trim() ? scoreBadge(score) : 'Chưa có từ khóa';
  $('postWords').textContent = `Số chữ: ${(new DOMParser().parseFromString(p.content_html.replace(/<\/?(p|div|li|h\d|br|figure|blockquote|td)\b/gi, ' $&'), 'text/html').body.textContent.match(/[\p{L}\p{N}]+/gu) || []).length}`;
}
const postChanged = () => { clearTimeout(seoTimer); seoTimer = setTimeout(showPostSeo, 250); };

async function savePost(status) {
  if (postSaving) return null;
  const fields = postFields();
  if (!fields.title.trim()) { toast('Vui lòng nhập tiêu đề bài viết.', true); $('postTitle').focus(); return null; }
  if (post.status === 'published' && status === 'draft' && !confirm('Khách sẽ không xem được bài này nữa. Chuyển về bản nháp?')) return null;
  const when = new Date($('postWhen').value);
  if (status === 'scheduled' && !(when > new Date())) { toast('Hãy chọn ngày giờ đăng sau thời điểm hiện tại.', true); $('postWhen').focus(); return null; }
  const scheduled_at = status === 'scheduled' ? when.toISOString() : null;
  postSaving = true;
  const r = await api(post.id ? 'PUT' : 'POST', post.id ? `/api/cms/pages/${post.id}` : '/api/cms/pages', { ...fields, type: 'post', status, scheduled_at, rev: post.rev });
  postSaving = false;
  if (!r) return null;
  // Typing can continue while saving, so only what was sent counts as saved.
  if ($('postSlug').value === fields.slug) $('postSlug').value = r.slug;
  postSaved = JSON.stringify({ ...fields, slug: r.slug });
  post = { ...post, id: r.id, rev: r.rev, slug: r.slug, status, scheduled_at, updated_at: new Date().toISOString() };
  showPostState();
  toast(status === 'published' ? '✓ Bài viết đã lên website.' : scheduled_at ? `✓ Bài sẽ tự đăng lúc ${localTime(scheduled_at)}.` : '✓ Đã lưu bản nháp.');
  return r;
}
async function viewPost() {
  // Opened before saving: browsers block windows that open later.
  const tab = window.open('about:blank', '_blank');
  const ready = post.status === 'published' || (post.status === 'scheduled' && !postDirty()) || await savePost(post.status === 'scheduled' ? 'scheduled' : 'draft');
  if (ready) tab.location = `/${post.slug}/`; else tab.close();
}
async function trashPost() {
  if (!confirm('Chuyển bài viết này vào Thùng rác? Bạn có thể khôi phục sau.')) return;
  if (!await api('DELETE', `/api/cms/pages/${post.id}`)) return;
  post = null;
  toast('Đã chuyển vào Thùng rác.');
  switchTab('posts');
}
function setPostImage(url) { post.featured_image = url; showPostState(); }

// ---- Text editor
function setCodeView(on) {
  if (on) $('postCode').value = postHtml();
  else {
    $('postBody').replaceChildren(...safeNodes($('postCode').value));
    if (!$('postBody').firstChild) $('postBody').innerHTML = '<p><br></p>';
  }
  $('postCode').hidden = !on;
  $('postBody').hidden = $('postTools').hidden = on;
  $('postVisualTab').setAttribute('aria-pressed', !on);
  $('postCodeTab').setAttribute('aria-pressed', on);
  slideSeg($('postTabs'));
}
function openPostCode() {
  openCodeBox({
    title: 'Mã HTML của bài viết', hint: 'Dán mã hoặc tải tệp .html lên. Bài viết trên website chỉ đổi khi bạn lưu.', code: postHtml(), file: toSlug($('postTitle').value) || 'bai-viet',
    notes: (code) => [...codeNotes(code), /<(style|form|iframe)\b/i.test(code) && 'Kiểu dáng riêng (style), mẫu đăng ký và khung nhúng sẽ bị bỏ: bài viết dùng kiểu chung của website.'].filter(Boolean),
    apply(code) {
      const box = document.createElement('div');
      box.append(...safeNodes(contentFromCode(code)));
      // The website puts the title above the text by itself.
      const h1 = box.querySelector('h1');
      const heading = h1?.textContent.replace(/\s+/g, ' ').trim();
      if (heading && !$('postTitle').value.trim()) $('postTitle').value = heading;
      if (heading && heading === $('postTitle').value.trim()) h1.remove();
      if (!box.textContent.trim() && !box.querySelector('img')) return 'Mã này không có nội dung.';
      $('postCode').value = box.innerHTML.trim();
      setCodeView(false);
      showPostSeo();
      toast('✓ Đã đưa mã vào bài. Hãy xem lại rồi lưu.');
    },
  });
}
document.execCommand('defaultParagraphSeparator', false, 'p');
// Returns whether the cursor is in the text now.
function keepCursor() {
  const sel = getSelection();
  if (!sel.rangeCount || !$('postBody').contains(sel.anchorNode)) return false;
  postRange = sel.getRangeAt(0).cloneRange();
  return true;
}
$('postBody').addEventListener('focusout', keepCursor);
document.addEventListener('selectionchange', () => {
  if (!keepCursor()) return;
  const block = document.queryCommandValue('formatBlock');
  $('postFormat').value = [...$('postFormat').options].some((o) => o.value === block) ? block : 'p';
});
function toCursor() {
  const kept = keepCursor();
  $('postBody').focus();
  if (kept && getSelection().rangeCount && $('postBody').contains(getSelection().anchorNode)) return;
  if (!postRange || !$('postBody').contains(postRange.startContainer)) return;
  getSelection().removeAllRanges();
  getSelection().addRange(postRange);
}
// The cursor as a number of characters from the start of the text.
function cursorAt() {
  const range = getSelection().getRangeAt(0).cloneRange();
  range.setStart($('postBody'), 0);
  return range.toString().length;
}
function setCursorAt(position) {
  const walker = document.createTreeWalker($('postBody'), NodeFilter.SHOW_TEXT);
  for (let left = position; walker.nextNode(); left -= walker.currentNode.length) {
    if (walker.currentNode.length >= left) return getSelection().collapse(walker.currentNode, left);
  }
}
function edit(command, value) {
  toCursor();
  const position = cursorAt();
  document.execCommand(command, false, value);
  // Chrome leaves a new list inside the paragraph or heading it was made from, which is not valid HTML, and moves the cursor to its start.
  const nested = $('postBody').querySelectorAll(':is(p, h2, h3, h4) > :is(ul, ol)');
  if (nested.length) {
    nested.forEach((list) => list.parentElement.replaceWith(...list.parentElement.childNodes));
    if (cursorAt() !== position) setCursorAt(position);
  }
  postChanged();
}

function openLinkForm() {
  keepCursor();
  const node = postRange?.startContainer;
  const old = (node?.nodeType === 1 ? node : node?.parentElement)?.closest('#postBody a');
  openModal('Chèn liên kết', `
    <form style="display:grid; gap:12px;" onsubmit="event.preventDefault(); saveLink()">
      <label><strong>Đường dẫn</strong><input class="wp-input" id="mLink" style="max-width:100%;" list="mLinkPages" required placeholder="/lien-he/ hoặc https://..." value="${esc(old?.getAttribute('href') || '')}"></label>
      <datalist id="mLinkPages">${allPages.filter((p) => p.status === 'published').map((p) => `<option value="${esc(pagePath(p))}">${esc(p.title)}</option>`).join('')}</datalist>
      <label><input type="checkbox" id="mLinkTab" ${old?.target === '_blank' ? 'checked' : ''}> Mở ở thẻ mới</label>
      <div style="display:flex; gap:8px;"><button class="wp-btn wp-btn-primary">Lưu liên kết</button>
      ${old ? '<button type="button" class="wp-btn" onclick="closeModal(); editingLink.replaceWith(...editingLink.childNodes); postChanged()">Bỏ liên kết</button>' : ''}</div>
    </form>`);
  window.editingLink = old;
}
function saveLink() {
  let href = $('mLink').value.trim();
  if (/^[\w-]+(\.[\w-]+)+(\/|$)/.test(href)) href = `https://${href}`;
  if (!/^(\/|#|https?:\/\/|tel:|mailto:)/i.test(href)) return toast('Đường dẫn cần bắt đầu bằng / hoặc https://', true);
  const newTab = $('mLinkTab').checked;
  let link = window.editingLink;
  closeModal();
  if (!link) {
    toCursor();
    const range = getSelection().getRangeAt(0);
    link = document.createElement('a');
    if (range.collapsed) link.textContent = href; else link.append(range.extractContents());
    range.insertNode(link);
  }
  link.setAttribute('href', href);
  if (newTab) { link.target = '_blank'; link.rel = 'noopener'; } else { link.removeAttribute('target'); link.removeAttribute('rel'); }
  postChanged();
}

function insertPostImage(url, thumb, alt, caption) {
  const figure = document.createElement('figure');
  const img = document.createElement('img');
  img.src = url; img.alt = alt; img.loading = 'lazy';
  if (thumb?.naturalWidth) { img.width = thumb.naturalWidth; img.height = thumb.naturalHeight; }
  figure.append(img);
  if (caption) figure.append(Object.assign(document.createElement('figcaption'), { textContent: caption }));
  let block = postRange?.startContainer;
  while (block && block.parentNode !== $('postBody')) block = block.parentNode;
  if (block) block.after(figure); else $('postBody').append(figure);
  if (!figure.nextSibling) figure.insertAdjacentHTML('afterend', '<p><br></p>');
  editPostImage(img);
  postChanged();
}
function editPostImage(img) {
  window.editingImage = img;
  openModal('Hình ảnh', `
    <form style="display:grid; gap:12px;" onsubmit="event.preventDefault(); editingImage.alt = $('mAlt').value.trim(); closeModal(); postChanged()">
      <img src="${esc(img.getAttribute('src'))}" alt="" style="max-width:100%; max-height:240px; justify-self:start;">
      <label><strong>Văn bản thay thế (Alt)</strong><input class="wp-input" id="mAlt" maxlength="300" style="max-width:100%;" placeholder="Mô tả ngắn những gì có trong ảnh" value="${esc(img.alt)}"></label>
      <div style="display:flex; gap:8px;"><button class="wp-btn wp-btn-primary">Lưu</button>
      <button type="button" class="wp-btn wp-btn-danger" onclick="(editingImage.closest('#postBody figure') || editingImage).remove(); closeModal(); postChanged()">Xóa khỏi bài viết</button></div>
    </form>`);
}

// Text from Word, Google Docs or a website: keep the structure, drop its fonts, colours and pictures.
const PASTE_TAGS = new Set(['P', 'H2', 'H3', 'H4', 'UL', 'OL', 'LI', 'A', 'STRONG', 'B', 'EM', 'I', 'U', 'BLOCKQUOTE', 'BR', 'TABLE', 'TBODY', 'THEAD', 'TR', 'TD', 'TH']);
function cleanPaste(html) {
  const box = document.createElement('div');
  box.append(...safeNodes(html));
  for (const el of [...box.querySelectorAll('*')]) {
    const bold = /^(bold|[6-9]00)$/.test(el.style?.fontWeight);
    const fakeBold = el.tagName === 'B' && el.style.fontWeight === 'normal';
    const href = el.getAttribute('href');
    if (el.tagName === 'H1') {
      const h2 = document.createElement('h2');
      h2.append(...el.childNodes);
      el.replaceWith(h2);
    } else if (el.tagName === 'SPAN' && bold) {
      const strong = document.createElement('strong');
      strong.append(...el.childNodes);
      el.replaceWith(strong);
    } else if (!PASTE_TAGS.has(el.tagName) || fakeBold) el.replaceWith(...el.childNodes);
    else {
      for (const { name } of [...el.attributes]) el.removeAttribute(name);
      if (el.tagName === 'A' && href) el.setAttribute('href', href);
    }
  }
  for (const node of [...box.childNodes]) if (node.nodeType === 8) node.remove();
  return box.innerHTML;
}
$('postBody').addEventListener('paste', (e) => {
  const html = e.clipboardData.getData('text/html');
  if (!html) return;
  e.preventDefault();
  document.execCommand('insertHTML', false, cleanPaste(html));
});
// Dropping a file would open it in place of this page.
$('postBody').addEventListener('drop', (e) => {
  if (!e.dataTransfer.files.length) return;
  e.preventDefault();
  toast('Hãy dùng nút “Thêm ảnh” để đưa ảnh vào bài.', true);
});
$('postBody').addEventListener('click', (e) => {
  if (e.target.tagName === 'IMG') editPostImage(e.target);
});
$('sec-post-edit').addEventListener('input', (e) => { if (!e.target.closest('#postSeo')) postChanged(); });
