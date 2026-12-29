#!/usr/bin/env node
// Console for an AI (or a person) to add and edit content with the key from "Chức năng" > "Khóa AI".
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseArgs } = require('node:util');

const SITES = { local: process.env.TLV_LOCAL || 'http://localhost:8096', live: 'https://tangleviet.com' };
const KEYS = path.join(os.homedir(), '.tlv-ai.json'); // Outside the project, so it cannot reach git.
const HELP = `node tools/ai.js <local|live> <command>

  login                                 paste the key (admin: Chức năng > Khóa AI)
  pages                                 list pages and posts
  get <address> [file.html]             show the content, or save it to a file
  new "<title>" <address> <file.html>   new draft page; add --post for an article
  update <address> <file.html>          change a draft; on a published page this only leaves a suggestion
  images                                list the pictures
  image <file>                          upload a picture, prints its address

  Options for new, and for update on a draft: --keyword --meta-title --meta-desc --image (a picture's address)
  The file holds only what goes between the menu and the footer. Scripts are removed.
  Nothing is shown to visitors until staff publish the draft or accept the suggestion under "Lịch sử".`;

const readKeys = () => (fs.existsSync(KEYS) ? JSON.parse(fs.readFileSync(KEYS, 'utf8')) : {});
const slugOf = (address) => String(address || '').replace(/^https?:\/\/[^/]+/, '').replace(/^\/|\/$/g, '') || 'trang-chu';

async function main() {
  const { values, positionals: [site, command, ...args] } = parseArgs({ allowPositionals: true, options: {
    post: { type: 'boolean' }, keyword: { type: 'string' }, 'meta-title': { type: 'string' }, 'meta-desc': { type: 'string' }, image: { type: 'string' } } });
  if (!Object.hasOwn(SITES, site || '') || !command) return console.log(HELP);
  const need = (n) => { if (args.length < n) throw new Error(`Missing arguments.\n\n${HELP}`); };
  let key = readKeys()[site];
  const call = async (method, url, body) => {
    if (!key) throw new Error(`No key yet. Run: node tools/ai.js ${site} login`);
    const r = await fetch(`${SITES[site]}/api/ai/${url}`, { method, headers: { 'x-ai-key': key, ...(body && { 'Content-Type': 'application/json' }) }, body: body && JSON.stringify(body) });
    const data = await r.json().catch(() => ({ error: `The website answered ${r.status}.` }));
    if (!r.ok) throw new Error(data.error);
    return data;
  };
  const find = async (address) => {
    const page = (await call('GET', 'pages')).pages.find((p) => p.slug === slugOf(address));
    if (!page) throw new Error(`No page at ${address}`);
    return (await call('GET', `pages/${page.id}`)).page;
  };
  const extra = Object.fromEntries(Object.entries({ seo_keyword: values.keyword, meta_title: values['meta-title'], meta_desc: values['meta-desc'], featured_image: values.image }).filter(([, v]) => v !== undefined));

  if (command === 'login') {
    if (process.stdin.isTTY) process.stdout.write('Paste the key and press Enter: ');
    for await (const line of require('node:readline').createInterface({ input: process.stdin })) { key = line.trim(); break; }
    await call('GET', 'pages');
    fs.writeFileSync(KEYS, JSON.stringify({ ...readKeys(), [site]: key }), { mode: 0o600 });
    fs.chmodSync(KEYS, 0o600);
    console.log(`Connected to ${SITES[site]}`);
  } else if (command === 'pages') {
    for (const p of (await call('GET', 'pages')).pages) console.log(`${p.status}\t${p.type}\t/${p.slug === 'trang-chu' ? '' : `${p.slug}/`}\t${p.title}`);
  } else if (command === 'get') {
    need(1);
    const { content_html: html, ...info } = await find(args[0]);
    if (args[1]) fs.writeFileSync(args[1], html, { flag: 'wx' });
    console.log(JSON.stringify(info, null, 2) + (args[1] ? `\nSaved: ${args[1]}` : `\n\n${html}`));
  } else if (command === 'new') {
    need(3);
    const r = await call('POST', 'pages', { ...extra, type: values.post ? 'post' : 'page', title: args[0], slug: slugOf(args[1]), content_html: fs.readFileSync(args[2], 'utf8') });
    console.log(`Draft saved: ${SITES[site]}/${r.slug}/ (staff must be logged in to see it)`);
  } else if (command === 'update') {
    need(2);
    const page = await find(args[0]);
    const r = await call('PUT', `pages/${page.id}`, { ...extra, content_html: fs.readFileSync(args[1], 'utf8') });
    const address = `${SITES[site]}/${page.slug === 'trang-chu' ? '' : `${page.slug}/`}`;
    console.log(r.suggestion ? `Suggestion saved, the website has not changed. Preview for staff: ${address}?version=${r.suggestion}\nTo accept it: the page's "Lịch sử" > "Khôi phục".` : `Draft updated: ${address}`);
  } else if (command === 'images') {
    for (const f of (await call('GET', 'media')).files) console.log(`${f.url}\t${f.alt}`);
  } else if (command === 'image') {
    need(1);
    console.log((await call('POST', 'media', { filename: path.basename(args[0]), dataUrl: `data:;base64,${fs.readFileSync(args[0]).toString('base64')}` })).url);
  } else throw new Error(`Unknown command: ${command}\n\n${HELP}`);
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; });
