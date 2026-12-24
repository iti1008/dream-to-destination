// 登録のない場所の写真を、Wikimedia Commonsの「良質な画像」から探す。送るのは地名だけ
const MAX = 6;
const NG = /map|locator|location|flag|coat[ _]of|emblem|logo|seal[ _]of|satellite|landsat|sentinel|nasa|modis|iss0|astronaut|orthographic|diagram|chart|plan[ _]of|portrait|stamp|banknote|地図|位置|旗|紋章/i;
const OTHER = /\b(fifa|uefa|football|soccer|rugby|cricket|match|vs|grand prix|gp|formula|rally|race|marathon|championships?|cup|olympics?|team|aircraft|airbus|boeing|airlines?|airways|airport|locomotive|trains?|railway|bus|cars?|truck|ferrari|porsche|hotel|center|centre|entrance|sign|signs|road|highway|parking|mural|office|school|station|toilets?|coins?|museum|paintings?|sculpture|statue|president|minister|embassy|awards?|moth|butterfly|beetle|spider|bird|flowers?|skull)\b|\([A-Z][a-z]+ [a-z]+\)/i;
const SCENIC = /view|panoram|landscape|coast|cliff|mountain|mount |peak|lake|beach|fall|village|bay|valley|national park|sunset|sunrise|harbou?r|river|old town|street|forest|rock|canyon|desert|trull|sea/i;
const VIEW = /view|vista|vue|panoram|landscape|skyline/i;

const GAP = 1200; // 相手に負担をかけないよう、1件ずつ間隔を空けて問い合わせる
let last = 0;
export class Busy extends Error {}

async function api(host, params, get, again = true, pick = (d) => d.query?.pages ?? []) {
  const wait = last + GAP - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  last = Date.now();
  const q = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', origin: '*', redirects: '1', ...params });
  const res = await get(`https://${host}/w/api.php?${q}`, { signal: AbortSignal.timeout(12000) });
  if (res.status === 429 || res.status === 503) throw new Busy('混み合っています');
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  if (/too-busy/.test(data.error?.code) && again) { // 検索側の一時的な混雑は、1回だけ待ってやり直す
    await new Promise((r) => setTimeout(r, 8000));
    return api(host, params, get, false, pick);
  }
  if (data.error) throw /busy|ratelimited|maxlag/.test(data.error.code) ? new Busy('混み合っています') : new Error(data.error.code);
  return pick(data);
}
const INFO = { prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiurlwidth: '1280', iiextmetadatafilter: 'LicenseShortName|LicenseUrl|Artist' };
const plain = (v) => String(v ?? '').replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&(quot|#0?39|lt|gt|nbsp|#160);/g, ' ').replace(/\s+/g, ' ').trim();

export function usable(page) {
  const i = page.imageinfo?.[0], m = i?.extmetadata ?? {}, license = plain(m.LicenseShortName?.value), ratio = i ? i.width / i.height : 0;
  if (!i || i.mime !== 'image/jpeg' || i.width < 1000 || ratio < 1.15 || ratio > 2.6) return null; // 横長の写真だけ
  if (NG.test(page.title) || OTHER.test(page.title) || !/^(CC0|CC BY|Public domain)/i.test(license) || /NC|ND/.test(license)) return null;
  if (!/^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(i.thumburl ?? '') || !/^https:\/\/commons\.wikimedia\.org\//.test(i.descriptionurl ?? '')) return null;
  return { src: i.thumburl, title: page.title.replace(/^[^:]+:/, '').replace(/\.\w+$/, '').replace(/_/g, ' ').slice(0, 60), author: plain(m.Artist?.value).slice(0, 60) || '作者名の記載なし', license, licenseUrl: m.LicenseUrl?.value ?? '', page: i.descriptionurl };
}

const ARTICLE = { prop: 'coordinates|langlinks|pageprops', lllang: 'en', ppprop: 'disambiguation', colimit: '10', lllimit: '10' };

async function english(name, get) { // 地名の記事がある時だけ、英語の名前を返す
  let [page] = await api('ja.wikipedia.org', { titles: name, ...ARTICLE }, get);
  if (page?.pageprops) { // 同じ名前が複数ある時は、位置情報のある記事を選ぶ
    const list = await api('ja.wikipedia.org', { generator: 'search', gsrsearch: name, gsrlimit: '10', ...ARTICLE }, get);
    page = list.sort((a, b) => a.index - b.index).find((p) => p.coordinates && !p.pageprops && p.title.startsWith(name));
  }
  if (!page || page.missing) return null;
  const en = page.langlinks?.[0]?.title;
  if (!page.coordinates) { // 日本語の記事に位置情報がない時は、英語の記事で確かめる
    const [e] = en ? await api('en.wikipedia.org', { titles: en, prop: 'coordinates' }, get) : [];
    if (!e?.coordinates) return null;
  }
  return (en ?? name).replace(/\s*\(.*\)$/, '').split(',')[0];
}

// 英語の名前が題名に入った写真を探す。enough 枚集まったら、それ以上は問い合わせない
export async function findByName(name, enough, max, get = (...a) => fetch(...a)) {
  const key = name.replace(/["\\]/g, ''), found = [];
  for (const extra of [' incategory:"Quality images"', '']) { // まず審査を通った写真、足りなければ全体から
    const pages = await api('commons.wikimedia.org', { generator: 'search', gsrnamespace: '6', gsrlimit: '50', gsrsearch: `intitle:"${key}" filemime:image/jpeg${extra}`, ...INFO }, get);
    const scenic = (p) => { const t = p.title.replaceAll(key, ''); return VIEW.test(t) ? 0 : SCENIC.test(t) ? 1 : 2; }; // 眺め、風景、その他の順
    for (const p of pages.sort((x, y) => scenic(x) - scenic(y) || x.index - y.index).map(usable)) if (p && !found.some((x) => x.page === p.page) && found.filter((x) => x.title.slice(0, 14) === p.title.slice(0, 14)).length < 2 && found.length < max) found.push(p); // 似た題名は2枚まで
    if (found.length >= enough) break;
  }
  const short = key.split(' ').slice(0, -1).join(' ');
  if (!found.length && short.includes(' ')) return findByName(short, enough, max, get); // 見つからない時は、最後の語を外して探し直す
  return found;
}

export async function findPhotos(place, get = (...a) => fetch(...a)) {
  const names = [...new Set([place.trim(), ...place.split(/[\s・、,／/（）()]+/).reverse()])].filter((x) => x.length > 1).slice(0, 3);
  for (const name of names) {
    const en = await english(name, get);
    if (!en) continue;
    const found = await findByName(en, 3, MAX, get);
    if (found.length) return found;
  }
  return [];
}

// 名前から公式サイトを探す。URLはAIに書かせず、Wikidataに登録されたものだけを使う
export async function findLinks(names, get = (...a) => fetch(...a)) {
  if (!names.length) return [];
  const pages = await api('en.wikipedia.org', { titles: names.join('|'), prop: 'pageprops', ppprop: 'wikibase_item|disambiguation' }, get);
  const ids = [...new Set(pages.filter((p) => p.pageprops?.wikibase_item && !('disambiguation' in p.pageprops)).map((p) => p.pageprops.wikibase_item))];
  if (!ids.length) return [];
  const title = Object.fromEntries(pages.map((p) => [p.pageprops?.wikibase_item, p.title]));
  const entities = await api('www.wikidata.org', { action: 'wbgetentities', redirects: 'yes', ids: ids.join('|'), props: 'claims|labels|sitelinks', languages: 'ja|en', sitefilter: 'jawiki' }, get, true, (d) => d.entities ?? {});
  return ids.map((id) => {
    const e = entities[id], name = e?.labels?.ja?.value ?? e?.labels?.en?.value;
    const sites = (e?.claims?.P856 ?? []).filter((c) => c.rank !== 'deprecated' && !c.qualifiers?.P582 && webUrl(c.mainsnak?.datavalue?.value)); // P856=公式サイト、P582=終了した日
    const japanese = (c) => c.qualifiers?.P407?.some((q) => q.datavalue?.value?.id === 'Q5287');
    const site = sites.find(japanese) ?? sites.find((c) => c.rank === 'preferred') ?? sites[0];
    if (!name) return null;
    const base = { name, en: title[id] ?? name, spot: !!e.claims?.P625 }; // P625=位置情報。あれば場所。料理などにはない
    if (site) return { ...base, url: site.mainsnak.datavalue.value, official: true };
    const wiki = e.sitelinks?.jawiki?.title;
    return { ...base, url: wiki ? `https://ja.wikipedia.org/wiki/${encodeURIComponent(wiki.replace(/ /g, '_'))}` : '', official: false };
  }).filter(Boolean);
}
export function webUrl(u) { try { return ['https:', 'http:'].includes(new URL(u).protocol); } catch { return false; } }
