// Shared by the site build (Node) and the admin preview (browser).
// transform(html, from, to): rewrites a page that currently shows the `from` content so that it shows `to`.
const DAY_EN = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const DAY_ABBR = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const DAY_JA = ['日','月','火','水','木','金','土'];

const norm = (c) => ({
  hours: { days: [...(c.hours?.days ?? [])].sort((a, b) => a - b), open: c.hours?.open ?? '08:30', close: c.hours?.close ?? '18:00' },
  prices: { women: Number(c.prices?.women ?? 85), men: Number(c.prices?.men ?? 52) },
  news: (c.news ?? []).filter((n) => (n.ja || n.en || '').trim()),
  photos: c.photos ?? {},
});

export function t12(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  const ap = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${ap}`;
}
const listAnd = (a) => (a.length <= 1 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]);

export function hourPhrases(c) {
  const { days, open, close } = norm(c).hours;
  const closed = [0, 1, 2, 3, 4, 5, 6].filter((d) => !days.includes(d));
  const runs = []; let cur = [];
  for (const d of days) { if (cur.length && d === cur[cur.length - 1] + 1) cur.push(d); else { if (cur.length) runs.push(cur); cur = [d]; } }
  if (cur.length) runs.push(cur);
  const abbr = runs.map((r) => (r.length >= 3 ? `${DAY_ABBR[r[0]]} – ${DAY_ABBR[r[r.length - 1]]}` : r.map((d) => DAY_ABBR[d]).join(', '))).join(', ');
  const closedPl = closed.map((d) => DAY_EN[d] + 's');
  const closedLine = 'Closed ' + (closedPl.length <= 1 ? closedPl.join('') : closedPl.slice(0, -1).join(', ') + ' & ' + closedPl[closedPl.length - 1]);
  const o = t12(open), cl = t12(close);
  const json = `"dayOfWeek": [${days.map((d) => `"${DAY_EN[d]}"`).join(', ')}], "opens": "${open}", "closes": "${close}"`;
  return [
    ['json', json],
    ['range', `${o} – ${cl}`],
    ['rangeTo', `${o} to ${cl}`],
    ['abbr', abbr],
    ['closedAmp', closedLine.replace(/&/g, '&amp;')],
    ['closed', closedLine],
    ['jaDays', days.map((d) => DAY_JA[d]).join('・')],
    ['jaClosed', '定休日：' + closed.map((d) => DAY_JA[d] + '曜日').join('・')],
    ['daysProse', listAnd(days.map((d) => DAY_EN[d]))],
    ['closedHours', `Closed ${listAnd(closed.map((d) => DAY_EN[d]))}.`],
    ['closedOn', `closed on ${listAnd(closed.map((d) => DAY_EN[d]))}.`],
  ];
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\{/g, '&#123;').replace(/\}/g, '&#125;');
const dateText = (d) => String(d || '').replace(/-/g, '.');

export function newsBlock(news, lang, tpl) {
  if (!news.length) return '';
  const wrap = tpl ? 'lg-news-{{t.newsLang}}' : `lg-news-${lang}`;
  const rows = news.map((n) => {
    const en = esc(n.en || n.ja), ja = esc(n.ja || n.en);
    return `<div class="nw-row"><span class="nw-date">${esc(dateText(n.date))}</span><span class="nw-txt"><span class="nw-en">${en}</span><span class="nw-ja">${ja}</span></span></div>`;
  }).join('');
  const css = '.lg-news-en .nw-ja,.lg-news-ja .nw-en{display:none}'
    + '.nw-row{display:flex;gap:24px;padding:18px 0;border-bottom:1px solid #D9DDDF}'
    + ".nw-date{flex:none;min-width:84px;font-family:'Inter',sans-serif;font-size:13px;letter-spacing:.12em;color:#5B6369;padding-top:3px}"
    + '.nw-txt{flex:1 1 auto;min-width:0;font-size:15px;line-height:1.8;white-space:pre-line}'
    + '@media (max-width:640px){#news{order:1;padding:28px 16px 4px !important;max-width:none !important}'
    + '#news h2{font-size:20px !important;margin:0 0 8px !important}'
    + '.nw-row{display:block;padding:12px 0}'
    + '.nw-date{display:block;min-width:0;font-size:11px;padding:0 0 4px}'
    + '.nw-txt{display:block;font-size:13.5px;line-height:1.7} }';
  return `<!--CMS:news--><section id="news" class="${wrap}" style="max-width:1000px;margin:0 auto;padding:72px 32px 0"><style>${css}</style><h2 style="margin:0 0 20px;font-family:'Inter','Noto Sans JP',sans-serif;font-weight:300;font-size:28px;letter-spacing:.1em"><span class="nw-en">News</span><span class="nw-ja">お知らせ</span></h2><div style="border-top:1px solid #D9DDDF">${rows}</div></section><!--/CMS:news-->`;
}

function swap(html, pairs) { // two-phase literal swap so values can trade places safely
  let out = html; const tok = [];
  pairs.forEach(([a, b], i) => { if (!a || a === b) return; const t = `\u0001CMS${i}\u0001`; out = out.split(a).join(t); tok.push([t, b]); });
  for (const [t, b] of tok) out = out.split(t).join(b);
  return out;
}

export function transform(html, fromC, toC, lang = 'en') {
  const from = norm(fromC), to = norm(toC);
  let out = html;
  // hours
  const fp = hourPhrases(fromC), tp = hourPhrases(toC);
  out = swap(out, fp.map(([k, v], i) => [v, tp[i][1]]));
  // prices
  out = swap(out, [[`"price": "${from.prices.women}"`, `"price": "${to.prices.women}"`], [`"price": "${from.prices.men}"`, `"price": "${to.prices.men}"`]]);
  if (from.prices.women !== to.prices.women || from.prices.men !== to.prices.men) {
    out = out.replace(/\$(\d+)(?!\d)/g, (m, d) => (Number(d) === from.prices.women ? `\u0002W` : Number(d) === from.prices.men ? `\u0002M` : m));
    out = out.split('\u0002W').join(`$${to.prices.women}`).split('\u0002M').join(`$${to.prices.men}`);
  }
  // photos: ?v=N cache busters
  const slots = new Set([...Object.keys(from.photos), ...Object.keys(to.photos)]);
  for (const f of slots) {
    const re = new RegExp(`(?<=/images/)${f.replace('.', '\\.')}(\\?v=\\d+)?`, 'g');
    const v = to.photos[f];
    out = out.replace(re, v ? `${f}?v=${v}` : f);
  }
  // news (only on pages that run the app template)
  if (out.includes('<template id="tpl"')) {
    out = out.replace(/<!--CMS:news-->[\s\S]*?<!--\/CMS:news-->/g, '');
    out = out.replace(/newsLang: '(en|ja)', /g, '');
    let idx = 0;
    const tplStart = out.indexOf('<template id="tpl"');
    out = out.replace(/<section id="top"[\s\S]*?<\/section>/g, (m, off) => {
      const isTpl = off > tplStart;
      return m + newsBlock(to.news, lang, isTpl);
    });
    if (to.news.length) out = out.replace("accessH: 'Location'", "newsLang: 'en', accessH: 'Location'").replace("accessH: 'アクセス'", "newsLang: 'ja', accessH: 'アクセス'");
  }
  return out;
}
