// Seedspiracy Grow Log: one Cloudflare Worker (site + API).
// Needs: a D1 database bound as DB, and a secret named ADMIN_PASSWORD.

const PAGE = String.raw`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Seedspiracy Grow Log</title>
<meta name="description" content="Plant updates from the Seedspiracy channel. Read the grow log and share your advice.">
<link href="https://fonts.googleapis.com/css2?family=Cinzel:wght@500&family=EB+Garamond:ital,wght@0,400;0,600;1,400&display=swap" rel="stylesheet">
<style>
:root{--bg:#0b0a08;--card:#12100c;--ink:#e6dfcc;--mute:#968d76;--acc:#c6a45c;--line:#322b1c;--bad:#c4776a;color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;background:radial-gradient(ellipse 70% 420px at 50% 0,#1d180d,transparent),var(--bg);color:var(--ink);font:19px/1.6 "EB Garamond",Georgia,serif}
h1,h2,h3,.brand,.btn,.meta{font-family:Cinzel,"Trajan Pro",Georgia,serif}
h1,h2,h3,.brand{font-weight:500;line-height:1.25;margin:0;overflow-wrap:anywhere}
h1{font-size:clamp(1.7rem,6vw,2.5rem);letter-spacing:.12em;text-transform:uppercase}
h2{font-size:1.5rem;margin:10px 0}
h3{font-size:.8rem;letter-spacing:.25em;text-transform:uppercase;color:var(--mute);margin-bottom:6px}
a{color:var(--acc)}
main{max-width:680px;margin:0 auto;padding:20px 16px 64px}
header{display:flex;flex-wrap:wrap;gap:12px;align-items:center;justify-content:space-between;padding-bottom:16px;border-bottom:1px solid var(--line)}
.brand{font-size:1rem;letter-spacing:.3em;color:var(--acc);text-decoration:none}
.hero{text-align:center;padding:44px 0 36px}
.hero svg{width:120px;height:auto;margin-bottom:20px;fill:none;stroke:var(--acc);stroke-width:1.2}
.intro{color:var(--mute);font-style:italic;margin:12px auto 0;max-width:30em}
.btn{font-size:.75rem;letter-spacing:.18em;text-transform:uppercase;padding:10px 18px;border:1px solid var(--acc);border-radius:0;background:transparent;color:var(--acc);cursor:pointer;text-decoration:none;display:inline-block;transition:background .2s,color .2s}
.btn:hover,.btn:focus-visible,.solid{background:var(--acc);color:var(--bg)}
.solid:hover{background:#dbbd78}
.btn:disabled{opacity:.5}
.link{font:inherit;font-size:.85rem;background:none;border:0;color:var(--bad);cursor:pointer;padding:0 12px 0 0;text-decoration:underline}
.card{background:var(--card);border:1px solid var(--line);outline:1px solid var(--line);outline-offset:4px;padding:26px 22px;margin-bottom:36px}
.meta{display:flex;flex-wrap:wrap;gap:14px;font-size:.72rem;letter-spacing:.2em;text-transform:uppercase;color:var(--mute)}
.tag{color:var(--acc)}
.body{white-space:pre-wrap;overflow-wrap:anywhere}
input,textarea{font:inherit;width:100%;padding:10px 12px;margin-top:8px;border-radius:0;border:1px solid var(--line);background:var(--bg);color:var(--ink)}
input:focus,textarea:focus{outline:1px solid var(--acc)}
::placeholder{color:var(--mute)}
.cm{border-top:1px solid var(--line);margin-top:22px;padding-top:16px}
.c{padding:10px 0;border-bottom:1px solid var(--line)}
.c b{color:var(--acc);font-weight:600}
.note,small{color:var(--mute);font-size:.9rem}
.row{display:flex;gap:10px;flex-wrap:wrap;margin-top:14px;align-items:center}
.hp{position:absolute;left:-9999px}
[hidden]{display:none!important}
</style>
</head>
<body>
<main>
<header>
  <a class="brand" href="/">SEEDSPIRACY</a>
  <a class="btn solid" href="https://www.youtube.com/@Seedspiracy" target="_blank" rel="noopener">Watch on YouTube</a>
</header>

<section id="studio" class="card" hidden>
  <h2>Studio</h2>
  <div id="login">
    <input id="pw" type="password" placeholder="Admin password">
    <div class="row"><button class="btn solid" id="loginBtn">Log in</button></div>
  </div>
  <div id="editor" hidden>
    <input id="plant" maxlength="60" placeholder="Plant or project">
    <input id="date" type="date">
    <input id="title" maxlength="120" placeholder="What happened today?">
    <textarea id="body" rows="7" maxlength="10000" placeholder="Your update"></textarea>
    <input id="video" maxlength="300" placeholder="Optional https:// video link">
    <div class="row"><button class="btn solid" id="publish">Publish</button><button class="btn" id="cancel" hidden>Cancel edit</button><button class="btn" id="logout">Log out</button></div>
  </div>
  <p class="note" id="msg"></p>
</section>

<div class="hero">
<svg viewBox="0 0 120 104" aria-hidden="true"><path d="M60 6 114 98H6Z"/><path d="M36 62Q60 40 84 62Q60 84 36 62Z"/><circle cx="60" cy="62" r="9"/><circle cx="60" cy="62" r="3" fill="#c6a45c"/><path d="M60 34V22M46 37l-5-8M74 37l5-8"/></svg>
<h1>Nothing grows by accident</h1>
<p class="intro">A record of what was planted and what came up. Leave your counsel on any entry.</p>
</div>
<div id="feed"><p class="note">Loading…</p></div>
</main>
<script>
const $ = id => document.getElementById(id);
const studio = location.pathname === '/studio';
let pw = sessionStorage.getItem('pw') || '';
let admin = false, editing = null, posts = [];
const cards = new Map();

function h(tag, props, ...kids) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids.filter(Boolean));
  return e;
}
async function api(path, method, data) {
  const headers = { 'Content-Type': 'application/json' };
  if (pw) headers.Authorization = 'Bearer ' + encodeURIComponent(pw);
  const r = await fetch('/api/' + path, { method: method || 'GET', headers, body: data ? JSON.stringify(data) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Something went wrong');
  return j;
}
function today() {
  const d = new Date();
  return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}
async function remove(path) {
  if (!confirm('Delete this? It cannot be undone.')) return;
  try { await api(path, 'DELETE'); await load(); } catch (e) { alert(e.message); }
}

function makeCard(id) {
  const top = h('div'), list = h('div');
  const name = h('input', { placeholder: 'Your name', maxLength: 40 });
  const text = h('textarea', { placeholder: 'Share advice, a question or your opinion', rows: 3, maxLength: 1000 });
  const trap = h('input', { className: 'hp', tabIndex: -1, autocomplete: 'off' });
  const note = h('span', { className: 'note' });
  const btn = h('button', { className: 'btn solid', textContent: 'Post comment' });
  btn.onclick = async () => {
    btn.disabled = true;
    try {
      await api('comments', 'POST', { postId: id, name: name.value, text: text.value, website: trap.value });
      text.value = ''; note.textContent = 'Posted.';
      await load();
    } catch (e) { note.textContent = e.message; }
    btn.disabled = false;
  };
  const el = h('article', { className: 'card' }, top,
    h('div', { className: 'cm' }, h('h3', { textContent: 'Comments' }), list, name, text, trap, h('div', { className: 'row' }, btn, note)));
  return { el, top, list };
}

function fill(card, p) {
  const key = JSON.stringify([p, admin]);
  if (card.key === key) return;
  card.key = key;
  card.top.replaceChildren(
    h('div', { className: 'meta' }, h('span', { className: 'tag', textContent: p.plant }), h('span', { textContent: p.date })),
    h('h2', { textContent: p.title }),
    h('div', { className: 'body', textContent: p.body }));
  if (p.video.startsWith('https://')) card.top.append(h('p', {}, h('a', { href: p.video, target: '_blank', rel: 'noopener', textContent: '▶ Watch the video' })));
  if (admin) card.top.append(
    h('button', { className: 'link', textContent: 'Edit entry', onclick: () => edit(p) }),
    h('button', { className: 'link', textContent: 'Delete entry', onclick: () => remove('posts/' + p.id) }));
  card.list.replaceChildren(...p.comments.map(c => h('div', { className: 'c' },
    h('b', { textContent: c.name + ' ' }),
    h('small', { textContent: new Date(c.ts).toLocaleString() }),
    h('div', { className: 'body', textContent: c.text }),
    admin && h('button', { className: 'link', textContent: 'Delete', onclick: () => remove('comments/' + c.id) }))));
  if (!p.comments.length) card.list.append(h('p', { className: 'note', textContent: 'No comments yet. Be the first.' }));
}

function draw() {
  const feed = $('feed');
  if (!cards.size) feed.replaceChildren();
  for (const [id, c] of cards) if (!posts.some(p => p.id === id)) { c.el.remove(); cards.delete(id); }
  posts.forEach((p, i) => {
    if (!cards.has(p.id)) cards.set(p.id, makeCard(p.id));
    const c = cards.get(p.id);
    fill(c, p);
    // Only move cards that are out of place, so typing is never interrupted.
    if (feed.children[i] !== c.el) feed.insertBefore(c.el, feed.children[i] || null);
  });
  if (!posts.length) feed.replaceChildren(h('p', { className: 'note', textContent: 'No entries yet. Check back soon.' }));
}
async function load() {
  try { posts = (await api('feed')).posts; draw(); }
  catch (e) { if (!cards.size) $('feed').textContent = e.message; }
}

function reset() {
  editing = null;
  for (const f of ['plant', 'title', 'body', 'video']) $(f).value = '';
  $('date').value = today();
  $('publish').textContent = 'Publish';
  $('cancel').hidden = true;
}
function edit(p) {
  editing = p.id;
  for (const f of ['plant', 'date', 'title', 'body', 'video']) $(f).value = p[f];
  $('publish').textContent = 'Save changes';
  $('cancel').hidden = false;
  scrollTo(0, 0);
}
async function login() {
  try {
    await api('login', 'POST');
    admin = true; sessionStorage.setItem('pw', pw);
    $('login').hidden = true; $('editor').hidden = false; $('msg').textContent = '';
    draw();
  } catch (e) { $('msg').textContent = e.message; }
}

if (studio) {
  $('studio').hidden = false;
  reset();
  $('loginBtn').onclick = () => { pw = $('pw').value; login(); };
  $('cancel').onclick = reset;
  $('logout').onclick = () => { sessionStorage.removeItem('pw'); location.reload(); };
  $('publish').onclick = async () => {
    const data = { id: editing };
    for (const f of ['plant', 'date', 'title', 'body', 'video']) data[f] = $(f).value;
    $('publish').disabled = true;
    try { await api('posts', 'POST', data); reset(); $('msg').textContent = 'Saved.'; await load(); }
    catch (e) { $('msg').textContent = e.message; }
    $('publish').disabled = false;
  };
}
load().then(() => { if (studio && pw) login(); });
setInterval(() => { if (!document.hidden) load(); }, 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
</script>
</body>
</html>`;

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const clean = (v, max) => String(v ?? '').trim().slice(0, max);

async function sha(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}
async function isAdmin(request, env) {
  if (!env.ADMIN_PASSWORD) return false;
  const given = (request.headers.get('Authorization') || '').replace(/^Bearer /, '');
  return (await sha(given)) === (await sha(encodeURIComponent(env.ADMIN_PASSWORD)));
}

let ready = false;
async function setup(db) {
  if (ready) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS posts (id TEXT PRIMARY KEY, date TEXT, plant TEXT, title TEXT, body TEXT, video TEXT, ts INTEGER)'),
    db.prepare('CREATE TABLE IF NOT EXISTS comments (id TEXT PRIMARY KEY, post_id TEXT, name TEXT, text TEXT, ts INTEGER, who TEXT)')
  ]);
  ready = true;
}

async function api(request, env, path) {
  if (!env.DB) return json({ error: 'Database not connected. Add a D1 binding named DB.' }, 500);
  await setup(env.DB);
  const db = env.DB, method = request.method;

  if (method === 'GET' && path === 'feed') {
    const p = await db.prepare('SELECT id, date, plant, title, body, video FROM posts ORDER BY date DESC, ts DESC LIMIT 50').all();
    const c = await db.prepare('SELECT id, post_id, name, text, ts FROM comments ORDER BY ts').all();
    return json({ posts: p.results.map(post => ({ ...post, comments: c.results.filter(x => x.post_id === post.id) })) });
  }

  const data = method === 'POST' ? await request.json().catch(() => ({})) : {};

  if (method === 'POST' && path === 'comments') {
    if (data.website) return json({ ok: true }); // hidden field only bots fill in
    const name = clean(data.name, 40), text = clean(data.text, 1000), postId = clean(data.postId, 60);
    if (!name || !text) return json({ error: 'Add your name and a comment.' }, 400);
    if (!await db.prepare('SELECT id FROM posts WHERE id = ?').bind(postId).first()) return json({ error: 'That entry no longer exists.' }, 404);
    const who = await sha((request.headers.get('CF-Connecting-IP') || '') + env.ADMIN_PASSWORD);
    const recent = await db.prepare('SELECT id FROM comments WHERE who = ? AND ts > ?').bind(who, Date.now() - 30000).first();
    if (recent) return json({ error: 'Please wait 30 seconds between comments.' }, 429);
    const admin = await isAdmin(request, env);
    if (!admin && /^seedspiracy/i.test(name)) return json({ error: 'That name is reserved.' }, 400);
    await db.prepare('INSERT INTO comments VALUES (?, ?, ?, ?, ?, ?)').bind(crypto.randomUUID(), postId, name, text, Date.now(), who).run();
    return json({ ok: true });
  }

  if (!await isAdmin(request, env)) return json({ error: 'Wrong password.' }, 401);

  if (method === 'POST' && path === 'login') return json({ ok: true });

  if (method === 'POST' && path === 'posts') {
    const title = clean(data.title, 120), body = clean(data.body, 10000), video = clean(data.video, 300);
    const plant = clean(data.plant, 60) || 'General';
    const date = clean(data.date, 10) || new Date().toISOString().slice(0, 10);
    if (!title || !body) return json({ error: 'Add a title and an entry first.' }, 400);
    if (video && !video.startsWith('https://')) return json({ error: 'Video link must start with https://' }, 400);
    await db.prepare('INSERT INTO posts VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET date = excluded.date, plant = excluded.plant, title = excluded.title, body = excluded.body, video = excluded.video')
      .bind(clean(data.id, 60) || crypto.randomUUID(), date, plant, title, body, video, Date.now()).run();
    return json({ ok: true });
  }

  const [kind, id] = path.split('/');
  if (method === 'DELETE' && id && kind === 'comments') {
    await db.prepare('DELETE FROM comments WHERE id = ?').bind(id).run();
    return json({ ok: true });
  }
  if (method === 'DELETE' && id && kind === 'posts') {
    await db.batch([
      db.prepare('DELETE FROM comments WHERE post_id = ?').bind(id),
      db.prepare('DELETE FROM posts WHERE id = ?').bind(id)
    ]);
    return json({ ok: true });
  }
  return json({ error: 'Not found' }, 404);
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname.startsWith('/api/')) {
      try { return await api(request, env, pathname.slice(5)); }
      catch (e) { console.error(e); return json({ error: 'Server error. Check the Worker logs.' }, 500); }
    }
    if (pathname === '/' || pathname === '/studio') {
      return new Response(PAGE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    }
    return new Response('Not found', { status: 404 });
  }
};