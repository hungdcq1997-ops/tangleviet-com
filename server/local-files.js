// Files read straight from the computer that runs the hub, by the path the Admin types in.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { fileURLToPath } = require('node:url');

const MAX_FILE = 11e6;
const IMAGE = /\.(jpe?g|png|webp|gif)$/i;
const fail = (message) => { throw Object.assign(new Error(message), { status: 400 }); };

function find(input) {
  let file = String(input || '').trim().replace(/^(['"])(.*)\1$/, '$2');
  if (/^file:\/\//i.test(file)) { try { file = fileURLToPath(file); } catch { fail('Đường dẫn trên máy chưa đúng.'); } }
  file = file.replace(/^~(?=\/|$)/, os.homedir());
  if (!path.isAbsolute(file)) fail('Hãy dán đường dẫn đầy đủ, ví dụ: /Users/ten/Desktop/bai-viet.xlsx');
  try { return { file, stat: fs.statSync(file) }; } catch (e) {
    return fail(e.code === 'ENOENT' ? `Không tìm thấy: ${file}` : `Máy không cho phép đọc: ${file}`);
  }
}
function read({ file, stat }) {
  if (!stat.isFile()) fail('Đường dẫn này là thư mục, không phải tệp.');
  if (stat.size > MAX_FILE) fail('Tệp quá lớn (tối đa 11 MB).');
  return fs.readFileSync(file);
}
// Nearest folders first, so a picture beside the Excel file wins over one with the same name deeper down.
// shortcut: 3 folders deep and 2000 pictures, so a path like "/" cannot hang the hub; raise if a real library needs it.
function images(folder) {
  const found = [];
  let level = [folder];
  for (let depth = 0; depth <= 3 && level.length; depth += 1) {
    const next = [];
    for (const dir of level) {
      let items = [];
      try { items = fs.readdirSync(dir, { withFileTypes: true }); } catch { if (dir === folder) fail(`Máy không cho phép đọc: ${folder}`); }
      for (const item of items.sort((a, b) => a.name.localeCompare(b.name))) {
        if (/^\.|^(node_modules|venv)$/.test(item.name)) continue;
        if (item.isDirectory()) next.push(path.join(dir, item.name));
        else if (item.isFile() && IMAGE.test(item.name) && found.length < 2000) found.push(path.join(dir, item.name));
      }
    }
    level = next;
  }
  return found;
}

module.exports = { find, read, images, IMAGE };
