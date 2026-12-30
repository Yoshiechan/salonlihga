// Cloudflare Worker: receives edits from /admin/ and commits them to GitHub.
// Secrets (set in the Cloudflare dashboard, never in code):
//   ADMIN_PASSPHRASE  the shared passphrase for staff
//   GITHUB_TOKEN      fine-grained token, only this repo, Contents: read and write
// Variables: GH_REPO (Yoshiechan/salonlihga), GH_BRANCH (main), SITE_DIR (LIHGA_github_site)

const ALLOWED_ORIGINS = ['https://salonlihga.com', 'https://www.salonlihga.com'];
const PHOTO_FILES = ['team.jpg','ext_front.jpg','c_floor.jpg','c_lounge.jpg','c_stations.jpg','c_shampoo.jpg','c_art.jpg','s_chair.jpg','p_shelf.jpg','perm.jpg','park2.jpg','aerial.jpg','yoshie2.jpg','aya2.jpg','mana2.jpg','tomomi2.jpg'];
const MAX_IMAGE_BYTES = 1_800_000;
const fails = new Map(); // best-effort brute force brake per IP

const cors = (origin) => ({
  'Access-Control-Allow-Origin': ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
  'Access-Control-Allow-Headers': 'content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Vary': 'Origin',
});
const json = (o, status, origin) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', ...cors(origin) } });

async function same(a, b) {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a)), crypto.subtle.digest('SHA-256', enc.encode(b))]);
  const A = new Uint8Array(x), B = new Uint8Array(y); let d = 0;
  for (let i = 0; i < A.length; i++) d |= A[i] ^ B[i];
  return d === 0;
}

function validate(c) {
  const e = (m) => { throw new Error(m); };
  if (!c || typeof c !== 'object') e('content missing');
  const h = c.hours || {};
  if (!Array.isArray(h.days) || h.days.length < 1 || h.days.length > 6 || h.days.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) e('営業する曜日が正しくありません(休業日が1日以上必要です)');
  if (!/^\d{2}:\d{2}$/.test(h.open) || !/^\d{2}:\d{2}$/.test(h.close) || h.open >= h.close) e('営業時間が正しくありません');
  const p = c.prices || {};
  for (const k of ['women', 'men']) if (!Number.isInteger(p[k]) || p[k] < 1 || p[k] > 9999) e('料金が正しくありません');
  if (!Array.isArray(c.news) || c.news.length > 8) e('お知らせは8件までです');
  for (const n of c.news) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(n.date || '')) e('お知らせの日付が正しくありません');
    for (const k of ['ja', 'en']) if (typeof (n[k] || '') !== 'string' || (n[k] || '').length > 400) e('お知らせが長すぎます(400文字まで)');
  }
  const ph = c.photos || {};
  for (const [k, v] of Object.entries(ph)) if (!PHOTO_FILES.includes(k) || !Number.isInteger(v) || v < 0 || v > 100000) e('写真の指定が正しくありません');
  return { version: 1, hours: { days: [...h.days].sort((a, b) => a - b), open: h.open, close: h.close }, prices: { women: p.women, men: p.men }, news: c.news.map((n) => ({ date: n.date, ja: n.ja || '', en: n.en || '' })), photos: ph };
}

async function gh(env, path, init = {}) {
  const r = await fetch(`https://api.github.com/repos/${env.GH_REPO}${path}`, { ...init, headers: { authorization: `Bearer ${env.GITHUB_TOKEN}`, accept: 'application/vnd.github+json', 'user-agent': 'lihga-admin', 'content-type': 'application/json', ...(init.headers || {}) } });
  if (!r.ok) throw new Error(`GitHub ${r.status}`);
  return r.json();
}

async function publish(env, content, images) {
  const branch = env.GH_BRANCH || 'main', dir = env.SITE_DIR || 'LIHGA_github_site';
  const ref = await gh(env, `/git/ref/heads/${branch}`);
  const head = await gh(env, `/git/commits/${ref.object.sha}`);
  const tree = [{ path: `${dir}/cms/content.json`, mode: '100644', type: 'blob', content: JSON.stringify(content, null, 2) + '\n' }];
  for (const im of images) {
    if (!PHOTO_FILES.includes(im.file)) throw new Error('写真の指定が正しくありません');
    const bytes = Math.floor((im.base64.length * 3) / 4);
    if (bytes > MAX_IMAGE_BYTES) throw new Error('写真が大きすぎます');
    const blob = await gh(env, '/git/blobs', { method: 'POST', body: JSON.stringify({ content: im.base64, encoding: 'base64' }) });
    tree.push({ path: `${dir}/images/${im.file}`, mode: '100644', type: 'blob', sha: blob.sha });
  }
  const t = await gh(env, '/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: head.tree.sha, tree }) });
  const commit = await gh(env, '/git/commits', { method: 'POST', body: JSON.stringify({ message: 'Update site content from the admin page', tree: t.sha, parents: [ref.object.sha], author: { name: 'Salon LIHGA admin', email: 'noreply@salonlihga.com' } }) });
  await gh(env, `/git/refs/heads/${branch}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha }) });
  return commit.sha;
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('origin') || '';
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(origin) });
    if (req.method !== 'POST' || !ALLOWED_ORIGINS.includes(origin)) return json({ error: 'not allowed' }, 403, origin);
    const ip = req.headers.get('cf-connecting-ip') || 'x';
    const f = fails.get(ip) || { n: 0, t: Date.now() };
    if (Date.now() - f.t > 600000) { f.n = 0; f.t = Date.now(); }
    if (f.n >= 8) return json({ error: '合言葉の間違いが続いたため、しばらくお待ちください' }, 429, origin);
    let body;
    try { body = await req.json(); } catch { return json({ error: 'bad request' }, 400, origin); }
    if (!(await same(String(body.passphrase || ''), env.ADMIN_PASSPHRASE))) { f.n++; fails.set(ip, f); return json({ error: '合言葉が違います' }, 401, origin); }
    const path = new URL(req.url).pathname;
    if (path === '/check') return json({ ok: true }, 200, origin);
    if (path === '/publish') {
      try {
        const content = validate(body.content);
        const images = Array.isArray(body.images) ? body.images.slice(0, 6) : [];
        const sha = await publish(env, content, images);
        return json({ ok: true, commit: sha }, 200, origin);
      } catch (e) { return json({ error: String(e.message || e) }, 400, origin); }
    }
    return json({ error: 'not found' }, 404, origin);
  },
};
