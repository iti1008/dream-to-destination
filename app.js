import { PHOTOS, PLACES } from './photos.js';
import { findPhotos, findByName, findLinks, webUrl, Busy } from './photo-search.js';

// AIの窓口。公開したら、2つ目のアドレスを入れる
const API = ['localhost', '127.0.0.1'].includes(location.hostname) ? 'http://localhost:8787' : 'https://dream-to-destination-ai.kyou-no-ippo-line.workers.dev';
const KEY = 'dream-to-destination-v1';
const LIKES = ['自然', 'ローカルごはん', 'カフェ', '街歩き', '市場', '文化・歴史', '海', 'のんびり'];
const STATUS = { want: '行きたい', plan: '計画済み', booked: '予約済み', visited: '訪問済み' };
const KINDS = { nature: '自然', food: 'ローカルごはん', cafe: 'カフェ' };
const SAMPLE = [
  ['ニュージーランド', '湖と山のハイキング、町の小さなカフェ'], ['アイスランド', '滝とオーロラ、地元の魚料理'],
  ['ベトナム', '棚田の景色、路地の食堂とコーヒー'], ['ポルトガル', '海岸の散歩、家庭的な食堂と焼き菓子'], ['台湾', '茶畑と渓谷、朝ごはんの店'],
];
const YEAR = [...Array(12)].map((_, i) => i + 1);

const $ = (q) => document.querySelector(q);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const yen = (n) => `${Math.round(n / 1000) / 10}万円`;
const newId = () => crypto.getRandomValues(new Uint32Array(2)).join('');
const empty = () => ({ conditions: { from: '', budget: '', leave: '', maxDays: '', year: new Date().getFullYear() + 1, prefer: [], avoid: [], likes: ['自然', 'ローカルごはん', 'カフェ'] }, wishes: [], sample: false, pass: '', auto: true });

let S = load();
let busy = '';

function https(u, host) { try { const x = new URL(u); return x.protocol === 'https:' && x.hostname === host; } catch { return false; } }
function okPhoto(x) { return x && (https(x.src, 'upload.wikimedia.org') || https(x.src, 'thumb.wikimedia.org')) && https(x.page, 'commons.wikimedia.org'); }
function cleanPhoto(p) { // 自動で見つけた写真。決まったサイトのもの以外は受け付けない
  if (!p || typeof p.place !== 'string' || !Array.isArray(p.list)) return null;
  const list = p.list.filter(okPhoto).slice(0, 6);
  return { place: p.place, list, n: Number.isInteger(p.n) && p.n >= -1 && p.n < list.length ? p.n : 0 };
}
function clean(d) { // 保存・読み込みのデータを、決まった形にそろえる
  const base = empty();
  if (!d || typeof d !== 'object' || !Array.isArray(d.wishes)) throw new Error('形が違う');
  const num = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : '');
  const list = (v) => (Array.isArray(v) ? v : []);
  const c = { ...base.conditions, ...d.conditions };
  for (const k of ['budget', 'leave', 'maxDays']) c[k] = num(c[k]);
  c.from = String(c.from ?? ''); c.year = num(c.year) || base.conditions.year;
  for (const k of ['prefer', 'avoid']) c[k] = list(c[k]).filter((m) => YEAR.includes(m));
  c.likes = list(c.likes).filter((x) => LIKES.includes(x));
  const wishes = d.wishes.filter((w) => w?.place).map((w) => ({
    ...w, id: /^\w{1,40}$/.test(w.id) ? w.id : newId(), place: String(w.place).slice(0, 60), todo: String(w.todo ?? '').slice(0, 200),
    status: STATUS[w.status] ? w.status : 'want', month: YEAR.includes(w.month) ? w.month : null, days: num(w.days), cost: num(w.cost),
    date: /^\d{4}-\d{2}-\d{2}$/.test(w.date) ? w.date : '',
    months: list(w.months).filter((m) => YEAR.includes(m)), when: String(w.when ?? ''), money: String(w.money ?? ''),
    photo: cleanPhoto(w.photo),
    words: w.words && Array.isArray(w.words.list) ? { key: String(w.words.key), list: w.words.list.filter((x) => typeof x === 'string').slice(0, 4) } : null,
    slides: w.slides && Array.isArray(w.slides.list) ? { key: String(w.slides.key), list: w.slides.list.filter(okPhoto).slice(0, 8) } : null,
    links: w.links?.v === 2 && Array.isArray(w.links.list) ? { v: 2, key: String(w.links.key), list: w.links.list.filter((x) => x && typeof x.name === 'string' && typeof x.en === 'string' && (!x.url || webUrl(x.url))).slice(0, 4) } : null,
    off: list(w.off).filter((x) => https(x, 'commons.wikimedia.org')).slice(0, 60),
    detail: w.detail ? { spots: list(w.detail.spots), days: list(w.detail.days), tasks: list(w.detail.tasks) } : null,
  }));
  return { conditions: c, wishes, sample: !!d.sample, pass: String(d.pass ?? ''), auto: d.auto !== false };
}
function load() {
  let raw = null;
  try { raw = localStorage.getItem(KEY); return raw ? clean(JSON.parse(raw)) : empty(); } catch (e) {
    console.error('保存データを読み込めませんでした', e);
    try { if (raw) localStorage.setItem(`${KEY}-backup`, raw); } catch { /* 控えを残せなくても、画面は開く */ }
    return empty();
  }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); return true; } catch { say('このブラウザに保存できませんでした。プライベートモードや空き容量を確認してください', true); return false; }
}
let timer;
function say(text, error = false) {
  const n = $('#notice');
  n.textContent = text; n.className = error ? 'error' : ''; n.hidden = false;
  clearTimeout(timer); timer = setTimeout(() => { n.hidden = true; }, error ? 9000 : 4000);
}

const leaveFor = (d) => Math.floor(d / 7) * 5 + Math.max(0, (d % 7) - 2); // worker/src/plan.js と同じ計算
const monthOf = (w) => (w.date ? Number(w.date.slice(5, 7)) : w.month);
const inYear = (w) => !!monthOf(w) && (!w.date || Number(w.date.slice(0, 4)) === Number(S.conditions.year));
const locked = (w) => w.status === 'booked' || w.status === 'visited' || !!w.date; // AIの作り直しで動かさない旅行
const sorted = () => [...S.wishes].sort((a, b) => (a.priority ?? 99) - (b.priority ?? 99));
const totals = (ws) => ws.reduce((t, w) => ({ cost: t.cost + (Number(w.cost) || 0), leave: t.leave + leaveFor(Number(w.days) || 0) }), { cost: 0, leave: 0 });
const find = (id) => S.wishes.find((w) => w.id === id);

function photosFor(place) {
  // 「タイ」が「タイムズスクエア」に当たるなどの誤りを防ぐため、語の区切りを見る
  const parts = place.split(/[\s・、,／/（）()]+/);
  // 「インドネシア」に「インド」が当たらないよう、いちばん長く一致した名前を選ぶ。同じ長さなら、後ろに登録した地域名を優先する
  let best = null, size = 0;
  for (const p of PLACES) for (const x of p.words) if (x.length >= size && (parts.includes(x) || (x.length > 2 && place.includes(x)))) { best = p; size = x.length; }
  return best?.ids ?? [];
}
const needsPhoto = (w) => S.auto && w.photo?.place !== w.place && !photosFor(w.place).length;
const keyOf = (w) => `${w.place}|${w.todo}`;
const local = (id) => ({ ...PHOTOS[id], src: `img/${id}.jpg` });
const MAX_SLIDES = 6;
const broken = new Set(); // 今回読み込めなかった写真。飛ばして次を出す
function slidesOf(w, all = false) { // 代表の1枚 → やりたいことの写真 → 残り、の順
  const ids = photosFor(w.place).map(local);
  const own = !ids.length && S.auto && w.photo?.place === w.place && w.photo.n >= 0 ? [w.photo.list[w.photo.n], ...w.photo.list.filter((_, i) => i !== w.photo.n)].filter(Boolean) : [];
  const words = S.auto && w.slides?.key === keyOf(w) ? w.slides.list : [];
  const seen = new Set(), list = [...(ids.length ? ids : own.slice(0, 1)), ...words, ...own.slice(1)].filter((p) => !seen.has(p.page) && seen.add(p.page));
  return all ? list : list.filter((p) => !w.off?.includes(p.page) && !broken.has(p.src)).slice(0, MAX_SLIDES);
}
function pic(target, n = 0) { // 写真がなければイラスト
  const w = typeof target === 'string' ? null : target, place = w ? w.place : target, mark = w ? ` data-pic="${w.id}"` : '';
  const p = w ? slidesOf(w)[n] : photosFor(place).map(local)[n];
  if (p) {
    const found = !p.src.startsWith('img/');
    return `<div class="pic"${mark}><img src="${esc(p.src)}" ${n ? '' : 'loading="lazy" '}alt="${esc(found ? `${place}：${p.title}` : p.title)}"><a class="credit" href="${esc(p.page)}" target="_blank" rel="noopener">${found ? '自動：' : ''}${esc(p.title)}｜${esc(p.author)}｜${esc(p.license)}</a></div>`;
  }
  const hue = [...place].reduce((h, c) => (h + c.charCodeAt(0) * 7) % 60, 0) + 120;
  return `<div class="pic"${mark}><svg viewBox="0 0 400 240" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${esc(place)}のイラスト"><rect width="400" height="240" fill="hsl(${hue - 80} 55% 86%)"/><circle cx="300" cy="70" r="30" fill="#e9a06f"/><path d="M0 170 90 90l70 60 80-90 160 120v60H0z" fill="hsl(${hue} 24% 58%)"/><path d="M0 200q110-50 210-10t190-20v70H0z" fill="hsl(${hue} 30% 38%)"/></svg><span class="credit">イラスト（写真は未登録）</span></div>`;
}

// 大きな写真のスライドショー。動きを減らす設定の端末では、止めた状態で始める
const SLIDE_MS = 6000;
const at = {};
let paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
const slideNo = (w) => Math.min(at[w.id] ?? 0, Math.max(0, slidesOf(w).length - 1));
const showBar = (w) => {
  const list = slidesOf(w), n = slideNo(w), hidden = slidesOf(w, true).length > slidesOf(w, true).filter((p) => !w.off?.includes(p.page)).length;
  return `${list.length > 1 ? `<button class="mini" data-act="slide" data-step="-1" data-id="${w.id}" aria-label="前の写真">前へ</button><button class="mini" data-act="pause" data-id="${w.id}">${paused ? '再生' : '一時停止'}</button><button class="mini" data-act="slide" data-step="1" data-id="${w.id}" aria-label="次の写真">次へ</button><span class="small">${n + 1} / ${list.length}枚</span>` : ''}${list.length ? `<button class="mini" data-act="drop-photo" data-id="${w.id}">この写真を外す</button>` : ''}${hidden ? `<button class="mini" data-act="undrop" data-id="${w.id}">外した写真を戻す</button>` : ''}${looking === w.id ? '<span class="small">やりたいことに合う写真を探しています</span>' : ''}`;
};
const hero = (w, words) => `<div class="hero" data-show="${w.id}"><div class="stage">${pic(w, slideNo(w))}</div><div class="words">${words}</div></div><div class="row showbar" data-bar="${w.id}">${showBar(w)}</div>`;
function drawBar(w) { const b = $(`[data-bar="${w.id}"]`); if (b) { const act = b.contains(document.activeElement) && document.activeElement.dataset; b.innerHTML = showBar(w); if (act) b.querySelector(`[data-act="${act.act}"]${act.step ? `[data-step="${act.step}"]` : ''}`)?.focus(); } }
async function turn(w, n) {
  const stage = $(`[data-show="${w.id}"] .stage`), list = slidesOf(w);
  if (!stage) return;
  at[w.id] = list.length ? (n + list.length) % list.length : 0;
  const p = list[at[w.id]], key = p?.src ?? '';
  if (p) { // 読み込んでから切り替える
    const fine = await new Promise((r) => { const i = new Image(); i.onload = () => r(true); i.onerror = () => r(false); i.src = p.src; });
    if (!fine) { broken.add(p.src); return turn(w, at[w.id]); }
  }
  if (!stage.isConnected || (slidesOf(w)[at[w.id]]?.src ?? '') !== key) return; // 待つ間に別の写真へ進んだ
  const box = document.createElement('div');
  box.innerHTML = pic(w, at[w.id]);
  const now = box.firstChild, old = [...stage.children];
  now.classList.add('fade');
  stage.append(now);
  setTimeout(() => old.forEach((x) => x.remove()), 900);
  drawBar(w);
}
setInterval(() => {
  const id = $('[data-show]')?.dataset.show, w = id && find(id);
  if (w && !paused && !document.hidden && slidesOf(w).length > 1) turn(w, slideNo(w) + 1);
}, SLIDE_MS);
const goodMonths = (w) => (w.months ?? []).filter((m) => !S.conditions.avoid.includes(m)).slice(0, 3);
const isHeld = (w) => !monthOf(w) && w.status !== 'visited' && !!w.days && !!w.cost;
function heldNote(w) { // 保留の旅行：いつ、いくらあれば叶うか。不足分はここで計算する
  if (!isHeld(w)) return '';
  const c = S.conditions, t = totals(S.wishes.filter(inYear)), good = goodMonths(w), lack = [];
  const money = w.cost - (c.budget - t.cost), leave = leaveFor(w.days) - (c.leave - t.leave);
  if (c.budget && money > 0) lack.push(`予算があと${yen(Math.ceil(money / 1000) * 1000)}`);
  if (c.leave && leave > 0) lack.push(`平日の休みがあと${leave}日`);
  if (c.maxDays && w.days > c.maxDays) lack.push(`1回の旅行の上限をあと${w.days - c.maxDays}日`);
  const next = !c.budget || !c.leave ? '' : lack.length ? `${esc(c.year)}年の計画に加えるには、${lack.join('、')}必要です。` : `${esc(c.year)}年の残りの予算と休みに収まります。「自分で編集する」で候補の月を選ぶと、計画に入ります。`;
  return `<dl class="held"><dt>おすすめの時期</dt><dd><b>${good.length ? good.map((m) => `${m}月`).join('・') : '計画を作り直すと表示します'}</b>${w.when && good.length ? `<br>${esc(w.when)}` : ''}</dd><dt>必要な予算の目安</dt><dd><b>約${yen(w.cost)}</b>（${w.days}日間${w.byHand ? '・自分で入力' : ''}）${w.money ? `<br>${esc(w.money)}` : ''}</dd></dl>${next ? `<p class="small">${next}</p>` : ''}`;
}
const whenTag = (w) => {
  if (w.status === 'visited') return '<span class="tag fixed">訪問済み</span>';
  if (w.status === 'booked') return `<span class="tag fixed">確定 ${esc(w.date || (w.month ? `${w.month}月` : '日付未入力'))}</span>`;
  if (w.date) return `<span class="tag date">予定日 ${esc(w.date)}</span>`;
  if (w.month) return `<span class="tag">候補月 ${w.month}月</span>`;
  return goodMonths(w).length ? `<span class="tag">おすすめ ${goodMonths(w).map((m) => `${m}月`).join('・')}</span>` : '<span class="tag">時期は未定</span>';
};
const COST_NOTE = '<p class="small">※費用はAIによる目安です。時期や予定によって、大きく変わることがあります。</p>';
const estimate = (w) => (w.days && w.cost ? `${w.days}日間・約${yen(w.cost)}${w.byHand ? '（自分で入力）' : ''}` : '日数と費用は未定');
const sampleNote = () => (S.sample ? '<div class="note row">いま表示しているのは、お試し用のサンプルです。<button class="mini" data-act="clear-sample">サンプルを消して始める</button></div>' : '');
const aiButton = (label) => `<button class="main" data-act="plan" ${busy ? 'disabled' : ''}>${busy === 'plan' ? '計画を考えています（30秒ほど）' : label}</button>`;

// 地球の歩き方の観光ガイド。ページがあると確認できた地域だけを直接つなぐ
const GUIDES = { フロリダ: ['オーランド', 'orlando'], オーランド: ['オーランド', 'orlando'], ハワイ: ['ハワイ', 'hawaii'], ホノルル: ['ハワイ', 'hawaii'], アメリカ: ['アメリカ', 'us'], ニューヨーク: ['ニューヨーク', 'newyork'], ロサンゼルス: ['ロサンゼルス', 'losangeles'], ラスベガス: ['ラスベガス', 'lasvegas'], サンフランシスコ: ['サンフランシスコ', 'sanfrancisco'], シアトル: ['シアトル', 'seattle'], ボストン: ['ボストン', 'boston'], シカゴ: ['シカゴ', 'chicago'] };
const google = (q) => `https://www.google.com/search?hl=ja&q=${encodeURIComponent(q)}`;
const maps = (q) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
const go = (url, text) => `<a class="btn mini" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>`;
const linksOf = (w) => (w.links?.key === keyOf(w) ? w.links.list : []);
const linkList = (w) => { // カードには、見どころへのリンクだけを出す
  const list = linksOf(w).filter((x) => x.spot).slice(0, 3);
  return list.length ? `<ul class="links">${list.map((x) => `<li><a href="${esc(google(`${x.name} 観光 見どころ 周辺`))}" target="_blank" rel="noopener noreferrer">${esc(x.name)}の見どころ</a></li>`).join('')}</ul>` : '';
};
function linkBox(w) { // 何ができて、周りに何があるか
  const guide = Object.entries(GUIDES).filter(([k]) => w.place.includes(k)).sort((a, b) => b[0].length - a[0].length || (a[0] === 'アメリカ') - (b[0] === 'アメリカ'))[0]?.[1];
  const more = (x) => (x.url ? `<p class="small"><a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${x.official ? '公式サイト' : 'Wikipedia'}</a>（${esc(new URL(x.url).hostname.replace(/^www\./, ''))}）</p>` : '');
  return `<section class="panel guide"><h2>旅の下調べ</h2><h3>${esc(w.place)}</h3><div class="row">${guide ? go(`https://www.arukikata.co.jp/area/${guide[1]}/`, `地球の歩き方：${guide[0]}`) : ''}${go(google(`${w.place} 観光 見どころ モデルコース`), '見どころ・モデルコース')}${go(google(`${w.place} 観光 (site:arukikata.co.jp OR site:rurubu.jp)`), '地球の歩き方・るるぶの記事')}${go(maps(`${w.place} 観光スポット`), '観光スポットの地図')}</div>
  ${linksOf(w).map((x) => `<h3>${esc(x.name)}</h3><div class="row">${x.spot ? `${go(google(`${x.name} 観光 見どころ 楽しみ方`), '何ができる？')}${go(maps(`観光スポット near ${x.en}`), '周辺の観光スポット')}${go(maps(`ローカル レストラン カフェ near ${x.en}`), '周辺のごはん・カフェ')}` : go(maps(`${x.name} ${w.place}`), '地図で探す')}</div>${more(x)}`).join('')}
  <p class="small">GoogleやGoogleマップなど、外部のサイトが開きます。</p></section>`;
}

function card(w, extra = '') {
  return `<article class="card">${pic(w)}<div class="in"><div class="row">${whenTag(w)}</div><h3><a href="#trip/${w.id}">${esc(w.place)}</a></h3>
  ${w.catch ? `<p>${esc(w.catch)}</p>` : ''}<p class="small">${esc(w.todo || 'やりたいことは未記入')}</p>${extra}</div></article>`;
}

function home() {
  if (!S.wishes.length) return `<div class="hero">${pic('ニュージーランド')}<div class="words"><h1>「いつか行きたい」を、次の予定に。</h1><p>行きたい場所を貼るだけで、AIが時期と順番を考えます。</p><div class="row"><a class="btn main" href="#setup">リストから始める</a><button data-act="sample">サンプルで試す</button></div></div></div>`;
  const today = new Date().toLocaleDateString('sv-SE');
  const open = S.wishes.filter((w) => w.status !== 'visited');
  const dated = open.filter((w) => w.date >= today && w.date).sort((a, b) => a.date.localeCompare(b.date))[0];
  const next = dated ?? open.filter((w) => w.month && !w.date).sort((a, b) => a.month - b.month)[0] ?? sorted()[0];
  const left = dated ? Math.round((new Date(next.date) - new Date(today)) / 864e5) : null;
  const spots = sorted().flatMap((w) => (w.detail?.spots ?? []).slice(0, 5).map((s) => ({ ...s, w }))).filter((s, i) => i % 2 === 0).slice(0, 3);
  const count = Object.entries(STATUS).map(([k, v]) => `${v} ${S.wishes.filter((w) => w.status === k).length}`).join('　');
  return `${sampleNote()}${hero(next, `<p>${left === null ? '次の旅の候補' : left ? `出発まで あと${left}日` : '今日、出発です'}</p><h1>${esc(next.catch || next.place)}</h1><p>${esc(next.place)}　${next.month || next.date ? `${monthOf(next)}月` : '時期は未定'}</p><div class="row"><a class="btn main" href="#trip/${next.id}">旅の詳細を見る</a><a class="btn" href="#calendar">年間カレンダー</a></div>`)}
  ${S.wishes.some((w) => w.reason) ? '' : `<section class="panel"><h2>次は、AIに計画を頼みましょう</h2><p>予算と休みに収まる旅行を、1年の中に並べます。</p>${aiButton('年間計画を作る')}</section>`}
  <section><h2>行きたい場所</h2><p class="small">${count}</p><div class="grid">${sorted().map((w) => card(w)).join('')}</div></section>
  ${spots.length ? `<section><h2>好みに合いそうな体験</h2><p class="small">AIの提案です。実在や営業状況は、地図で確かめてください。</p><div class="grid">${spots.map(spot).join('')}</div></section>` : ''}`;
}

const spot = (s) => `<article class="panel"><span class="tag">${KINDS[s.kind] ?? ''}</span><h3>${esc(s.name)}</h3>${s.w ? `<p class="small">${esc(s.w.place)}</p>` : ''}<p>${esc(s.why)}</p><p class="small">所要時間の目安：${esc(s.time || '現地で確認')}</p><a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(s.search || s.name)}" target="_blank" rel="noopener">地図で探す</a></article>`;

const chips = (name, items, on, label = (x) => x) => `<div class="chips">${items.map((x) => `<label><input type="checkbox" name="${name}" value="${x}" ${on.includes(x) ? 'checked' : ''}><span>${label(x)}</span></label>`).join('')}</div>`;
function setup() {
  const c = S.conditions;
  return `${sampleNote()}<h1>旅の条件</h1><form id="setup"><section class="panel" style="margin-top:1rem"><label for="paste">行きたい場所のリスト${S.wishes.length ? '（追加分）' : ''}</label><p class="small">1行に1か所。「ベトナム：棚田、路地の食堂」のように書くと、やりたいことも一緒に登録します。</p><textarea id="paste" name="paste" placeholder="ベトナム：棚田、路地の食堂&#10;スイス：湖のハイキング"></textarea></section>
  <section class="panel"><div class="fields"><div><label for="from">出発地</label><input id="from" name="from" value="${esc(c.from)}" placeholder="例：東京" maxlength="40"></div>
  <div><label for="budget">年間予算（1人分・万円）</label><input id="budget" name="budget" type="number" inputmode="decimal" min="1" max="10000" step="any" value="${c.budget ? c.budget / 10000 : ''}" placeholder="例：60"></div>
  <div><label for="leave">旅行に使える平日の休み（年間・日）</label><input id="leave" name="leave" type="number" inputmode="numeric" min="1" max="365" value="${esc(c.leave)}" placeholder="例：10"></div>
  <div><label for="maxDays">1回の旅行の上限（日・任意）</label><input id="maxDays" name="maxDays" type="number" inputmode="numeric" min="1" max="60" value="${esc(c.maxDays)}" placeholder="例：8"></div>
  <div><label for="year">対象の年</label><input id="year" name="year" type="number" inputmode="numeric" min="2026" max="2100" value="${esc(c.year)}"></div></div>
  <fieldset><legend>好きなこと</legend>${chips('likes', LIKES, c.likes)}</fieldset><fieldset><legend>行きやすい月（任意）</legend>${chips('prefer', YEAR, c.prefer, (m) => `${m}月`)}</fieldset><fieldset><legend>避けたい月（任意）</legend>${chips('avoid', YEAR, c.avoid, (m) => `${m}月`)}</fieldset></section>
  <button class="main">保存する</button></form>`;
}

function wishes() {
  const ws = sorted();
  return `${sampleNote()}<h1>行きたい場所</h1><p class="small">順番は「上へ」「下へ」で変えられます。</p>${ws.some((w) => w.cost && !w.byHand) ? COST_NOTE : ''}<div class="row" style="margin:1rem 0 1.6rem">${ws.length ? aiButton(ws.some((w) => w.reason) ? '計画を作り直す' : 'AIに順番と時期を考えてもらう') : ''}<a class="btn" href="#setup">条件の変更・まとめて追加</a></div>
  <form id="add" class="panel" style="margin-bottom:1.8rem"><div class="fields" style="margin-top:0"><div><label for="place">国・都市</label><input id="place" name="place" maxlength="60" required></div><div><label for="todo">やりたいこと</label><input id="todo" name="todo" maxlength="200"></div></div><button>追加する</button></form>
  ${ws.length ? `<div class="grid">${ws.map((w, i) => card(w, `${w.reason ? `<p><b>${i + 1}位の理由</b>　${esc(w.reason)}</p>` : ''}${heldNote(w)}<div data-links="${w.id}">${linkList(w)}</div><div class="row end"><button class="mini" data-act="up" data-id="${w.id}" ${i ? '' : 'disabled'}>上へ</button><button class="mini" data-act="down" data-id="${w.id}" ${i < ws.length - 1 ? '' : 'disabled'}>下へ</button><a class="btn mini" href="#trip/${w.id}">詳細・編集</a></div>`)).join('')}</div>` : '<p>まだ登録がありません。上の欄から1か所入れてみてください。</p>'}`;
}

const meter = (label, now, max, fmt) => `<div><b>${label}</b>　${fmt(now)} / ${max ? fmt(max) : '未入力'}<div class="meter ${max && now > max ? 'over' : ''}"><i style="width:${max ? Math.min(100, (now / max) * 100) : 0}%"></i></div>${max && now > max ? '<span class="small">上限を超えています。日数か費用を見直してください。</span>' : ''}</div>`;
function calendar() {
  const on = S.wishes.filter(inYear), off = sorted().filter((w) => !inYear(w)), t = totals(on);
  return `${sampleNote()}<h1>${esc(S.conditions.year)}年の旅</h1><section class="panel" style="margin-top:1rem"><div class="fields" style="margin:0">${meter('費用の合計', t.cost, S.conditions.budget, yen)}${meter('平日の休み', t.leave, S.conditions.leave, (n) => `${n}日`)}</div>${COST_NOTE}<p class="small">※休みは土日を最大限に使った場合の目安で、祝日は数えていません。</p>${S.wishes.length ? aiButton(S.wishes.some((w) => w.reason) ? '計画を作り直す' : '年間計画を作る') : '<a class="btn main" href="#setup">行きたい場所を登録する</a>'}</section>
  <section class="year">${YEAR.map((m) => { const ws = on.filter((w) => monthOf(w) === m); return `<div class="month ${ws.length ? 'on' : ''}"><b>${m}月</b>${ws.map((w) => card(w, `<p class="small">${estimate(w)}</p>`)).join('')}</div>`; }).join('')}</section>
  ${off.length ? `<section><h2>次にかなえたい旅（保留・翌年以降）</h2><div class="grid">${off.map((w) => card(w, heldNote(w) || `<p class="small">${w.date ? '' : 'まだ時期を決めていません。'}${estimate(w)}</p>`)).join('')}</div></section>` : ''}`;
}

let searching = false, stopped = false, wordsOff = false, looking = '';
function showPhoto(w) { // 入力中の内容を消さないよう、写真の部分だけを描き直す
  document.querySelectorAll(`.card [data-pic="${w.id}"]`).forEach((x) => { x.outerHTML = pic(w); });
  if ($(`[data-show="${w.id}"] .stage svg`)) turn(w, 0); else drawBar(w);
}
const needsWords = (w) => w.todo && w.words?.key !== keyOf(w);
const needsSlides = (w) => w.todo && w.words?.key === keyOf(w) && w.slides?.key !== keyOf(w);
const linkFailed = new Set();
const needsLinks = (w) => w.todo && w.words?.key === keyOf(w) && w.links?.key !== keyOf(w) && !linkFailed.has(keyOf(w));
async function getLinks(w) {
  const { id } = w, key = keyOf(w);
  let list;
  try { list = await findLinks(w.words.list); } catch (e) { if (e instanceof Busy) throw e; linkFailed.add(key); return; } // 写真探しは続ける
  const now = find(id);
  if (!now || keyOf(now) !== key) return;
  now.links = { v: 2, key, list }; save();
  document.querySelectorAll(`[data-links="${id}"]`).forEach((x) => { x.innerHTML = linkList(now); });
  document.querySelectorAll(`[data-linkbox="${id}"]`).forEach((x) => { x.innerHTML = linkBox(now); });
}
async function getWords() { // まとめて1回だけAIに頼む。失敗しても、ほかの機能は止めない
  const ws = S.wishes.filter(needsWords).slice(0, 12);
  if (!ws.length || wordsOff || !S.pass || !API) return false;
  const keys = Object.fromEntries(ws.map((w) => [w.id, keyOf(w)]));
  try {
    const { words } = await ask('/words', { wishes: ws.map(({ id, place, todo }) => ({ id, place, todo })) });
    for (const w of ws) { const now = find(w.id); if (now && keyOf(now) === keys[w.id]) now.words = { key: keys[w.id], list: words[w.id] ?? [] }; }
    save();
    return true;
  } catch { wordsOff = true; return false; }
}
async function getSlides(w) {
  const { id } = w, key = keyOf(w), list = [];
  looking = id; drawBar(w);
  for (const word of w.words.list) for (const p of await findByName(word, 1, 2)) if (!list.some((x) => x.page === p.page)) list.push(p);
  const now = find(id);
  if (now && keyOf(now) === key) { // 言葉ごとに1枚ずつ先に並べ、同じ内容が続かないようにする
    now.slides = { key, list: [...list.filter((_, i) => i % 2 === 0), ...list.filter((_, i) => i % 2)] };
    save(); showPhoto(now);
  }
}
async function searchPhotos() {
  if (searching || stopped || !S.auto) return;
  searching = true;
  try {
    while (!stopped && S.auto) {
      const open = $('[data-show]')?.dataset.show, order = [...S.wishes].sort((a, b) => (b.id === open) - (a.id === open)); // 見ている旅行を先に
      const w = order.find((x) => needsPhoto(x) && !x.failed), s = order.find((x) => (needsLinks(x) || needsSlides(x)) && !x.failed);
      if (!w && !s) { if (await getWords()) continue; break; }
      const target = w ?? s, { id, place } = target;
      try {
        if (!w) { await (needsLinks(s) ? getLinks(s) : getSlides(s)); continue; }
        const list = await findPhotos(place);
        const now = find(id);
        if (now?.place === place) { now.photo = { place, list, n: 0 }; save(); showPhoto(now); }
      } catch (e) {
        if (e instanceof Busy) stopped = true; // 混雑時はやめて、次に開いた時に続きを探す
        else Object.defineProperty(target, 'failed', { value: true, configurable: true }); // 保存しないので、次に開いた時はまた探す
      } finally {
        if (looking) { const l = find(looking); looking = ''; if (l) drawBar(l); }
      }
    }
  } finally { searching = false; }
}

function trip(id) {
  const w = find(id);
  if (!w) return '<h1>この旅行は見つかりません</h1><p><a href="#wishes">行きたい場所に戻る</a></p>';
  const d = w.detail;
  return `${sampleNote()}${hero(w, `<div class="row">${whenTag(w)}</div><h1>${esc(w.catch || w.place)}</h1><p>${esc(w.place)}　${estimate(w)}</p>`)}${w.cost && !w.byHand ? COST_NOTE : ''}
  ${w.reason ? `<section><h2>この時期・順番をすすめる理由</h2><p>${esc(w.reason)}</p></section>` : ''}${isHeld(w) ? `<section class="panel"><h2>この旅をかなえるには</h2>${heldNote(w)}</section>` : ''}
  <div data-linkbox="${w.id}">${linkBox(w)}</div>
  <section class="panel"><h2>${d ? '旅の内容を作り直す' : '旅の内容を作る'}</h2><label for="request">要望（任意）</label><input id="request" maxlength="200" placeholder="例：移動を減らして、カフェの時間を長めに"><div class="row" style="margin-top:.8rem"><button class="main" data-act="detail" data-id="${w.id}" ${busy ? 'disabled' : ''}>${busy === w.id ? '旅の内容を考えています（30秒ほど）' : d ? 'この要望で作り直す' : 'おすすめと日程を作る'}</button></div></section>
  ${d ? `<div class="note">ここから下はAIの提案です。営業時間や交通、入国条件は変わることがあるので、行く前に公式サイトで確かめてください。</div>
  <section><h2>おすすめ</h2><div class="grid">${d.spots.map((s) => spot(s)).join('')}</div></section>
  <section><h2>日ごとのモデルコース</h2><ol class="course">${d.days.map((x, i) => `<li><b>${i + 1}日目</b><div><h3>${esc(x.title)}</h3><p>${esc(x.text)}</p></div></li>`).join('')}</ol></section>
  <section><h2>準備リスト</h2><ul class="checks">${d.tasks.map((x, i) => `<li><label><input type="checkbox" data-task="${i}" data-id="${w.id}" ${x.done ? 'checked' : ''}><span>${esc(x.title)}<br><small>${esc(x.when)}</small></span></label></li>`).join('')}</ul></section>` : ''}
  <section class="panel"><h2>自分で編集する</h2><form id="edit" data-id="${w.id}"><div class="fields"><div><label for="e-place">国・都市</label><input id="e-place" name="place" value="${esc(w.place)}" maxlength="60" required></div><div><label for="e-todo">やりたいこと</label><input id="e-todo" name="todo" value="${esc(w.todo)}" maxlength="200"></div>
  <div><label for="e-status">状態</label><select id="e-status" name="status">${Object.entries(STATUS).map(([k, v]) => `<option value="${k}" ${w.status === k ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
  <div><label for="e-month">候補の月</label><select id="e-month" name="month"><option value="">未定</option>${YEAR.map((m) => `<option ${w.month === m ? 'selected' : ''} value="${m}">${m}月</option>`).join('')}</select></div>
  <div><label for="e-date">出発日（決まったら）</label><input id="e-date" name="date" type="date" value="${esc(w.date)}"></div><div><label for="e-days">日数</label><input id="e-days" name="days" type="number" min="1" max="60" value="${esc(w.days)}"></div>
  <div><label for="e-cost">費用（1人分・万円）</label><input id="e-cost" name="cost" type="number" min="0.1" max="10000" step="any" value="${w.cost ? w.cost / 10000 : ''}"></div></div>
  <div class="row"><button class="main">変更を保存</button><button type="button" class="warn" data-act="remove" data-id="${w.id}">この場所を削除</button></div></form></section>`;
}

function settings() {
  return `<h1>設定</h1><section class="panel" style="margin-top:1rem"><h2>AIを使うための合言葉</h2><form id="pass"><label for="passphrase">アプリを渡してくれた人から聞いた合言葉</label><input id="passphrase" name="pass" type="password" autocomplete="off" value="${esc(S.pass)}"><p><button class="main">保存する</button></p></form></section>
  <section class="panel"><h2>データの保存</h2><p>登録した内容は、このブラウザの中だけに保存されます。別の端末へ移す時は、書き出したファイルを読み込んでください。</p><p>AIに頼む時だけ、旅の条件と行きたい場所をCloudflareのAIに送ります。名前や連絡先は書かないでください。</p><p class="checks"><label for="auto"><input id="auto" type="checkbox" ${S.auto ? 'checked' : ''}><span class="keep">写真と関連リンクを自動で探す（お試し）。「国・都市」に書いた文字と、「やりたいこと」からAIが選んだ言葉を、Wikipedia・Wikimedia Commons・Wikidataに送ります</span></label></p><div class="row"><button data-act="export">書き出す</button><label class="btn" for="file" style="margin:0">読み込む</label><input id="file" type="file" accept="application/json" style="position:absolute;width:1px;min-height:0;height:1px;opacity:0;padding:0"><button class="warn" data-act="wipe">全データを削除</button></div></section>
  <section><h2>写真の出典</h2><p class="small">すべてWikimedia Commonsの写真です。大きさを縮小し、画面に合わせて端を切り取って表示しています。</p><details><summary>${Object.keys(PHOTOS).length}枚の出典を見る</summary><ul class="small">${Object.values(PHOTOS).map((p) => `<li><a href="${esc(p.page)}" target="_blank" rel="noopener">${esc(p.title)}</a>：${esc(p.author)}／${p.licenseUrl ? `<a href="${esc(p.licenseUrl)}" target="_blank" rel="noopener">${esc(p.license)}</a>` : esc(p.license)}</li>`).join('')}</ul></details></section>`;
}

function render(move = false) {
  const [page, id] = (location.hash.slice(1) || 'home').split('/');
  $('#app').innerHTML = ({ home, setup, wishes, calendar, trip, settings }[page] ?? home)(id);
  document.querySelectorAll('nav a').forEach((a) => (a.hash === `#${page}` ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  searchPhotos();
  if (move) { scrollTo(0, 0); $('#app').focus({ preventScroll: true }); }
}

async function ask(path, body) {
  if (!API) throw new Error('AIの窓口がまだ公開されていません。登録や手での編集は使えます');
  if (!S.pass) { location.hash = 'settings'; throw new Error('先に、AIを使うための合言葉を入れてください'); }
  let res;
  try {
    res = await fetch(API + path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Passphrase': encodeURIComponent(S.pass) }, body: JSON.stringify(body), signal: AbortSignal.timeout(90000) });
  } catch (e) { throw new Error(e.name === 'TimeoutError' ? '時間がかかりすぎたため止めました。もう一度お試しください' : 'AIにつながりません。通信を確認してください。登録した内容は残っています'); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'AIから答えが返りませんでした');
  return data;
}
async function work(name, job) {
  if (busy) return;
  busy = name; render();
  try { const text = await job(); save(); say(text); } catch (e) { say(e.message, true); } finally { busy = ''; render(); }
}

const needs = () => { const c = S.conditions; return [[c.from, '出発地'], [c.budget, '年間予算'], [c.leave, '平日の休み']].filter(([v]) => !v).map(([, n]) => n); };
function makePlan() {
  const lack = needs();
  if (lack.length) { location.hash = 'setup'; return say(`${lack.join('・')}を入れてください`, true); }
  const fixed = S.wishes.filter(locked), rest = S.wishes.filter((w) => !locked(w));
  if (!rest.length) return say('計画し直せる場所がありません。日付が決まった旅行は動かしません', true);
  if (rest.length > 12) return say('一度に計画できるのは12か所までです。行きたい場所を減らしてください', true);
  if (rest.some((w) => w.month || w.reason) && !confirm('候補の月・日数・費用・順番を、AIが作り直します。出発日を入れた旅行と、予約済み・訪問済みの旅行は変わりません。よいですか？')) return;
  const now = fixed.filter(inYear), t = totals(now), c = S.conditions;
  const budget = c.budget - t.cost, leave = c.leave - t.leave;
  if (budget < 10000 || leave < 1) return say('決まっている旅行で、予算か休みを使い切っています。条件を見直してください', true);
  return work('plan', async () => {
    const r = await ask('/plan', { conditions: { ...c, budget, leave, avoid: [...new Set([...c.avoid, ...now.map(monthOf)])] }, wishes: rest.map(({ id, place, todo }) => ({ id, place, todo })) });
    for (const x of r.trips) {
      const w = find(x.wishId);
      if (!w) continue;
      const changed = w.days !== x.days;
      Object.assign(w, { priority: x.priority, month: x.month, days: x.days, cost: x.cost, reason: x.reason, catch: x.catch, months: x.months, when: x.when ?? '', money: x.money ?? '', holdReason: x.holdReason, status: x.month ? 'plan' : 'want', byHand: false });
      if (changed) w.detail = null; // 日数が変わると、前の日程は合わなくなる
    }
    location.hash = 'calendar';
    return r.missing.length ? `計画を作りました。${r.missing.length}か所は提案がなかったため、元のままです` : '計画を作りました。カレンダーで確認してください';
  });
}
function makeDetail(id) {
  const w = find(id), lack = needs();
  if (lack.length) { location.hash = 'setup'; return say(`${lack.join('・')}を入れてください`, true); }
  if (!w.days) return say('先に年間計画を作るか、下の「自分で編集する」で日数を入れてください', true);
  if (w.detail && !confirm('今のおすすめと日程を作り直します。準備リストのチェックも消えます。よいですか？')) return;
  const request = $('#request').value;
  return work(id, async () => {
    const d = await ask('/detail', { conditions: S.conditions, wish: { id: w.id, place: w.place, todo: w.todo }, days: w.days, month: monthOf(w), request });
    const now = find(id);
    if (now) now.detail = d;
    return '旅の内容を作りました';
  });
}

const reorder = (ws) => ws.forEach((w, i) => { w.priority = i + 1; });
function move(id, step) {
  const ws = sorted(), i = ws.findIndex((w) => w.id === id);
  if (!ws[i + step]) return;
  [ws[i], ws[i + step]] = [ws[i + step], ws[i]];
  reorder(ws); save(); render();
}
const add = (place, todo) => S.wishes.push({ id: newId(), place: place.slice(0, 60), todo: (todo ?? '').slice(0, 200), status: 'want', priority: S.wishes.length + 1, month: null, date: '', days: '', cost: '', detail: null });

const acts = {
  slide(b) { const w = find(b.dataset.id); paused = true; turn(w, slideNo(w) + Number(b.dataset.step)); },
  pause(b) { paused = !paused; drawBar(find(b.dataset.id)); },
  'drop-photo'(b) { const w = find(b.dataset.id), p = slidesOf(w)[slideNo(w)]; w.off = [...(w.off ?? []), p.page]; save(); turn(w, slideNo(w)); drawBar(w); },
  undrop(b) { const w = find(b.dataset.id); w.off = []; if (w.photo?.n < 0) w.photo.n = 0; save(); turn(w, 0); },
  sample() { SAMPLE.forEach(([p, t]) => add(p, t)); S.sample = true; Object.assign(S.conditions, { from: '東京', budget: 600000, leave: 10, maxDays: 8, year: 2027 }); save(); render(); },
  'clear-sample'() { if (confirm('サンプルの旅行と条件を消します。よいですか？')) { S = { ...empty(), pass: S.pass }; save(); location.hash = 'setup'; render(); } },
  plan: makePlan, detail: (b) => makeDetail(b.dataset.id), up: (b) => move(b.dataset.id, -1), down: (b) => move(b.dataset.id, 1),
  remove(b) { const w = find(b.dataset.id); if (confirm(`「${w.place}」を削除します。よいですか？`)) { S.wishes = S.wishes.filter((x) => x !== w); reorder(sorted()); save(); location.hash = 'wishes'; } },
  export() { const { pass, ...data } = S; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })); a.download = 'dream-to-destination.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); },
  wipe() { if (confirm('このブラウザに保存した内容を、すべて削除します。元に戻せません。よいですか？')) { localStorage.removeItem(KEY); localStorage.removeItem(`${KEY}-backup`); S = empty(); location.hash = 'home'; render(); say('すべて削除しました'); } },
};
document.addEventListener('click', (e) => { const b = e.target.closest('[data-act]'); if (b) acts[b.dataset.act](b); });
document.addEventListener('error', (e) => { // 写真が読めない時は、イラストに替える
  if (!e.target.matches?.('.pic img')) return;
  const box = e.target.closest('.pic'), id = box.dataset.pic, w = id && find(id), art = document.createElement('div');
  broken.add(e.target.getAttribute('src'));
  if (w && box.closest('.stage')) return void turn(w, slideNo(w));
  if (w) { box.outerHTML = pic(w); return; }
  art.innerHTML = pic('　');
  if (id) art.firstChild.dataset.pic = id; // あとで別の写真に替えられるように、目印を残す
  box.replaceWith(art.firstChild);
}, true);
document.addEventListener('change', async (e) => {
  const t = e.target;
  if (t.dataset.task) { find(t.dataset.id).detail.tasks[t.dataset.task].done = t.checked; save(); }
  if (t.id === 'auto') { S.auto = t.checked; if (save()) say(t.checked ? '写真とリンクを自動で探します' : '自動で探すのをやめました'); searchPhotos(); }
  if (t.id === 'file' && t.files[0]) {
    try {
      const d = clean(JSON.parse(await t.files[0].text()));
      if (confirm('今の内容を、読み込んだ内容に置き換えます。よいですか？')) { S = { ...d, pass: S.pass }; save(); location.hash = 'home'; render(); say('読み込みました'); }
    } catch { say('このファイルは読み込めませんでした。このアプリで書き出したファイルを選んでください', true); }
    t.value = '';
  }
});
document.addEventListener('submit', (e) => {
  e.preventDefault();
  const f = new FormData(e.target), v = (k) => String(f.get(k) ?? '').trim();
  if (e.target.id === 'setup') {
    const prefer = f.getAll('prefer').map(Number), avoid = f.getAll('avoid').map(Number);
    if (prefer.some((m) => avoid.includes(m))) return say('同じ月が「行きやすい」と「避けたい」の両方に入っています', true);
    v('paste').split('\n').map((x) => x.replace(/^[\s・\-*●\d.．]+/, '').trim()).filter(Boolean).forEach((line) => { const m = line.match(/^(.+?)\s*[：:\t]\s*(.*)$/); add(m ? m[1] : line, m?.[2]); });
    S.conditions = { from: v('from'), budget: v('budget') ? Math.round(Number(v('budget')) * 10000) : '', leave: Number(v('leave')) || '', maxDays: Number(v('maxDays')) || '', year: Number(v('year')) || new Date().getFullYear() + 1, likes: f.getAll('likes'), prefer, avoid };
    if (save()) say('保存しました');
    location.hash = 'wishes';
  } else if (e.target.id === 'add') {
    if (!v('place')) return say('国・都市を入れてください', true);
    add(v('place'), v('todo')); if (save()) say('追加しました'); render();
  } else if (e.target.id === 'edit') {
    const w = find(e.target.dataset.id), days = Number(v('days')) || '', cost = v('cost') ? Math.round(Number(v('cost')) * 10000) : '';
    if (!v('place')) return say('国・都市を入れてください', true);
    if (v('place') !== w.place) Object.assign(w, { reason: '', catch: '', detail: null }); // 前の行き先の提案を残さない
    if (v('place') !== w.place || v('todo') !== w.todo) Object.assign(w, { months: [], when: '', money: '' }); // 時期と費用の説明は、やりたいことに合わせたものなので消す
    if (cost !== w.cost || days !== w.days) w.money = '';
    if (days !== w.days) w.detail = null;
    if (cost !== w.cost || days !== w.days) w.byHand = true;
    const month = Number(v('month')) || null;
    if (month || v('date')) w.holdReason = '';
    Object.assign(w, { place: v('place'), todo: v('todo'), status: v('status') === 'want' && (month || v('date')) ? 'plan' : v('status'), month, date: v('date'), days, cost });
    if (save()) say('変更を保存しました'); render();
  } else if (e.target.id === 'pass') { S.pass = v('pass'); wordsOff = false; if (save()) say('合言葉を保存しました'); searchPhotos(); }
});
addEventListener('hashchange', () => render(true));
render();
