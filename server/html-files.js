// Edit mode ("npm run edit"): every page is also an HTML file. Saving the file changes the page, and saving in the admin changes the file.
const fs = require('node:fs');
const path = require('node:path');
const { cleanHtml, saveContent } = require('./cms-api');

const FILE_USER = { username: 'Tệp HTML', full_name: 'Tệp HTML' };

// Returns the check that runs before every request.
function htmlFiles(db, dir) {
  const seen = new Map(); // slug -> the file time and page content after the last check
  const refused = new Map();
  return () => {
    for (const page of db.all("SELECT * FROM cms_pages WHERE type = 'page' AND status <> 'trash'")) {
      const file = path.join(dir, `${page.slug}.html`);
      const last = seen.get(page.slug);
      const mtime = fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs;
      const write = () => {
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, page.content_html);
        seen.set(page.slug, { mtime: fs.statSync(file).mtimeMs, html: page.content_html });
      };
      if (mtime === undefined) { write(); continue; }
      const pageChanged = last && last.html !== page.content_html;
      if (last?.mtime === mtime && !pageChanged) continue;
      if (last?.mtime === mtime) { write(); continue; }

      const raw = fs.readFileSync(file, 'utf8');
      // Some editors empty the file for a moment while saving. A whole web page would put a second menu and footer inside the page.
      if (!raw.trim() || /<!doctype|<html\b|<body\b/i.test(raw)) {
        if (raw.trim() && refused.get(page.slug) !== mtime) console.error(`Chưa áp dụng ${file}: tệp chỉ được chứa phần nội dung, không có <!DOCTYPE>, <html>, <body>.`);
        refused.set(page.slug, mtime);
        continue;
      }
      const html = cleanHtml(raw);
      // First check after a start: the newer one wins, and the other one stays in "Lịch sử".
      if (!last && html !== page.content_html && mtime < Date.parse(`${page.updated_at.replace(' ', 'T')}Z`)) {
        db.run('INSERT INTO cms_page_versions (slug, content_html, replaced_by) VALUES (?, ?, ?)', page.slug, html, page.author || FILE_USER.username);
        write();
        continue;
      }
      saveContent(db, page, html, FILE_USER);
      seen.set(page.slug, { mtime, html });
    }
  };
}

module.exports = { htmlFiles };
