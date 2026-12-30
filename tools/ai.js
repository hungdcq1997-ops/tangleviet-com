#!/usr/bin/env node
// Console for an AI (or a person) to add and edit content with the key from "Chức năng" > "Khóa AI".
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseArgs } = require('node:util');
const { TOPICS } = require('../admin/js/topics');

const SITES = { local: process.env.TLV_LOCAL || 'http://localhost:8096', live: 'https://tangleviet.com' };
const KEYS = path.join(os.homedir(), '.tlv-ai.json'); // Outside the project, so it cannot reach git.
const HELP = `node tools/ai.js <local|live> <command>

  login                                 paste the key (admin: Chức năng > Khóa AI)
  pages                                 list pages and posts
  get <address> [file.html]             show the content, or save it to a file
  new "<title>" <address> <file.html>   new draft page; add --post for an article
  update <address> <file.html>          change a draft; on a published page this leaves a suggestion, or goes online with --publish
  set <address> <options>               change only the options below; --status published puts a page online
  delete <address>                      move to the trash; add --forever to erase what is already in the trash
  history <address>                     list earlier versions and suggestions
  accept <version>                      use an earlier version or a suggestion, by its number
  images                                list the pictures
  image <file>                          upload a picture, prints its address
  api <METHOD> <path> [file.json]       everything else. GET frame (menu, footer) and GET site-map first: PUT needs their "rev".
                                        redirections, image-alts, media, icon and import work the same way as in the admin

  Options for new, update and set: --keyword --meta-title --meta-desc --image (a picture's address)
                                    --topic, for posts: ${TOPICS.map(([address]) => address).join(' ')}
  Options for set: --title --address --status draft|published|scheduled --at 2027-01-31T08:00+07:00
  The file holds only what goes between the menu and the footer. Scripts are removed.
  Visitors see nothing new until you publish: --publish, --status published, accept, or staff in the admin.`;

const readKeys = () => (fs.existsSync(KEYS) ? JSON.parse(fs.readFileSync(KEYS, 'utf8')) : {});
const slugOf = (address) => String(address || '').replace(/^https?:\/\/[^/]+/, '').replace(/^\/|\/$/g, '') || 'trang-chu';

async function main() {
  const { values, positionals: [site, command, ...args] } = parseArgs({ allowPositionals: true, options: {
    post: { type: 'boolean' }, keyword: { type: 'string' }, 'meta-title': { type: 'string' }, 'meta-desc': { type: 'string' }, image: { type: 'string' }, topic: { type: 'string' },
    title: { type: 'string' }, address: { type: 'string' }, status: { type: 'string' }, at: { type: 'string' }, publish: { type: 'boolean' }, forever: { type: 'boolean' } } });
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
  const extra = Object.fromEntries(Object.entries({ seo_keyword: values.keyword, meta_title: values['meta-title'], meta_desc: values['meta-desc'], featured_image: values.image, topic: values.topic }).filter(([, v]) => v !== undefined));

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
    const r = await call('PUT', `pages/${page.id}`, { ...extra, ...(values.publish && { status: 'published' }), content_html: fs.readFileSync(args[1], 'utf8') });
    const address = `${SITES[site]}/${page.slug === 'trang-chu' ? '' : `${page.slug}/`}`;
    console.log(r.suggestion ? `Suggestion saved, the website has not changed. Preview for staff: ${address}?version=${r.suggestion}\nTo accept it: the page's "Lịch sử" > "Khôi phục".` : `${page.status === 'draft' && !values.publish ? 'Draft updated' : 'Online now'}: ${address}`);
  } else if (command === 'set') {
    need(1);
    const change = { ...extra, ...Object.fromEntries(Object.entries({ title: values.title, slug: values.address && slugOf(values.address), status: values.status, scheduled_at: values.at }).filter(([, v]) => v !== undefined)) };
    if (!Object.keys(change).length) throw new Error(`Nothing to change.\n\n${HELP}`);
    const r = await call('PUT', `pages/${(await find(args[0])).id}`, change);
    console.log(`Saved: ${SITES[site]}/${r.slug === 'trang-chu' ? '' : `${r.slug}/`}`);
  } else if (command === 'delete') {
    need(1);
    await call('DELETE', `pages/${(await find(args[0])).id}${values.forever ? '?forever=1' : ''}`);
    console.log('Deleted.');
  } else if (command === 'history') {
    need(1);
    for (const v of (await call('GET', `versions/${(await find(args[0])).id}`)).versions) console.log(`${v.id}\t${v.created_at}\t${v.replaced_by}\t${v.start}`);
  } else if (command === 'accept') {
    need(1);
    await call('POST', `versions/${args[0]}`, {});
    console.log('Done, this version is now the content of the page.');
  } else if (command === 'api') {
    need(2);
    console.log(JSON.stringify(await call(args[0].toUpperCase(), args[1], args[2] && JSON.parse(fs.readFileSync(args[2], 'utf8'))), null, 2));
  } else if (command === 'images') {
    for (const f of (await call('GET', 'media')).files) console.log(`${f.url}\t${f.alt}`);
  } else if (command === 'image') {
    need(1);
    console.log((await call('POST', 'media', { filename: path.basename(args[0]), dataUrl: `data:;base64,${fs.readFileSync(args[0]).toString('base64')}` })).url);
  } else throw new Error(`Unknown command: ${command}\n\n${HELP}`);
}

main().catch((e) => { console.error(e.message); process.exitCode = 1; });
