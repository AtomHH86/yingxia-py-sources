// 玩偶 · 映匣 drpy JS 版 v0.0.5（试点）
// 来源：Hamo JS 正本（共用库 成品/hamo/现行/四区/玩偶.js，1978 行，md5 fa16e6298923c686a842116c07295884），逻辑照移植。
// 移植改动：①入口换映匣 drpy（init/home/homeVod/category/detail/search/play，export default）；
// ②Cookie 只读插件源变量 ENV.get：quark_cookie（夸克）、pan115_cookie（115）、baidu_cookie（百度）、
//   uc_cookie（UC，可选）；每次现读、空值不缓存；夸克 __puus 轮换后的活 Cookie 落 local 持久化
//   （键 yx:<站名>:quarkCookieLive，存 ENV 原值+活值，改填自动失效，恢复 Hamo 版行为）；
//   没填 Cookie 在详情提示集与 play 明报错；
// ③站地址写死 FALLBACKS（https://woggpan.888484.xyz、https://www.wogg.net）按序探测，不用域名发现/配置中心；
// ④Hamo 的 http/cache/storage/html/crypto 全换映匣 prelude（req/local/pdfa/pdfh/纯 JS sha1），空值不缓存；
// ⑤匹配档位固定默认「均衡」展开前 2 家、自动清理转存固定关（原模块配置项无映匣对应物）。
// 站点浏览/搜索/详情免登录；夸克/百度/115 取链需填本人 Cookie，UC 免登可试、目录回 500 时填 uc_cookie，123/移动云盘免登。
// v0.0.2 修订（2026-12-12 真机：百度/115 通，夸克/UC 目录 HTTP 500 code=15000）：UC 带 uc_cookie
//   且 500 明报错；夸克活 Cookie 落 local、token/detail 撞 15000 同步 __puus 重试一次、仍败明提示更新
//   quark_cookie；站方「暂无简介」占位归一为空简介，不进 vod_content、不当错误报。
// v0.0.3 修订（2026-12-12 真机：Hamo 用同一个 quark_cookie 没问题，500 是 drpy 请求发错）：
//   根因 httpRaw 把 POST body 写进 req 的 data 字段，映匣 req 只认 body，夸克/UC token POST
//   等于空 body → HTTP 500 code=15000（百度/115 以 GET 为主所以通）。改 o.body 并加
//   cookies:false 关自动 Cookie 管理；活 Cookie 用前校验（含 __puus 且长度≥ENV 原值 80%），
//   坏活值丢弃回 ENV 原值；15000 报错改中性提示，不再断言 Cookie 过期。
// v0.0.4 修订（2026-12-12 真机《异影降临：深渊收割》报未发现分享）：家里线实查
//   详情页（voddetail/137453）真有夸克+百度分享、整页提取可提全；坑在 down-card
//   段 pdfa 无命中回值形态不可靠、污染 shareText 挡住整页回退。改两段式：
//   down-card 段提不到就回退整页再提。另：提示集错误只报诊断不塞简介全文，
//   简介只进 vod_content 且截断 500 字；无分享改明文诊断（站内暂无，非插件故障）。
// v0.0.5 修订（2026-12-12 真机《异影降临：深渊收割》两分享报未发现视频、报错仍见简介）：
//   家里线实查夸克+百度分享均为空文件夹（根目录一个文件夹、里面 0 文件），真没视频、
//   非游戏包、非目录解析漏。目录加统计（文件数/文件夹数/主要类型），无视频改明文诊断
//   （空文件夹/主要类型，非插件故障）；vod_content 改诊断在前、简介截断在后，提示集
//   错误只带诊断且限长，简介不进任何错误文案。
// 已知限制：字幕/多画质 variants 不透传（drpy play 无对应字段）；123 重定向靠 req 的 redirect:false，
//   壳若不认则跟随重定向后仍回原直链；sleep 为忙等（取页退避 700/1600ms）；115 RSA 用 BigInt，待真机验。

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const QUARK_CLIENT_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) quark-cloud-drive/2.5.20 Chrome/100.0.4896.160 Electron/18.3.5.4-b478491100 Safari/537.36 Channel/pckk_other_ch";
const UC_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) uc-cloud-drive/2.5.20 Chrome/100.0.4896.160 Electron/18.3.5.4-b478491100 Safari/537.36 Channel/pckk_other_ch";
const BAIDU_WEB_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const BAIDU_PLAY_UA = "netdisk;P2SP;2.2.91.136;android-android;";
const BAIDU_APP_VERSION = "12.0.0";
const BAIDU_DEVID = "73CED981D0F186D12BC18CAE1684FFD5|VSRCQTF6W";
const P115_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36 115Browser/36.0.0 Chromium/125.0";
const FALLBACKS = ["https://woggpan.888484.xyz", "https://www.wogg.net"];
const SITE_NAME = "玩偶";
const CATS = [["1", "电影"], ["2", "剧集"], ["3", "动漫"], ["4", "综艺"], ["5", "短剧"]];
const PROVIDER_NAMES = { quark: "夸克网盘", uc: "UC网盘", baidu: "百度网盘", "115": "115网盘", "123": "123网盘", yidong: "移动云盘" };
const SHARE_ROOTS = { quark: "https://pan.quark.cn/s/", baidu: "https://pan.baidu.com/s/", uc: "https://drive.uc.cn/s/", "115": "https://115.com/s/", "123": "https://www.123684.com/s/", yidong: "https://yun.139.com/shareweb/#/w/i/" };
const PROVIDER_ORDER = ["baidu", "115", "quark", "uc", "123", "yidong"];

// ---------- 基础工具 ----------

function sha1(input) {
  // 纯 JS SHA-1（映匣 prelude 无 crypto；只用于缓存键指纹，非安全用途）
  const str = unescape(encodeURIComponent(String(input)));
  const bytes = [];
  for (let i = 0; i < str.length; i++) bytes.push(str.charCodeAt(i) & 0xff);
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 7; i >= 0; i--) bytes.push(Math.floor(bitLen / Math.pow(2, i * 8)) & 0xff);
  let h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476, h4 = 0xc3d2e1f0;
  const rol = (v, n) => ((v << n) | (v >>> (32 - n))) >>> 0;
  for (let off = 0; off < bytes.length; off += 64) {
    const w = new Array(80);
    for (let i = 0; i < 16; i++) w[i] = ((bytes[off + i * 4] << 24) | (bytes[off + i * 4 + 1] << 16) | (bytes[off + i * 4 + 2] << 8) | bytes[off + i * 4 + 3]) >>> 0;
    for (let i = 16; i < 80; i++) w[i] = rol((w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]) >>> 0, 1);
    let a = h0, b = h1, c = h2, d = h3, e = h4;
    for (let i = 0; i < 80; i++) {
      let f, k;
      if (i < 20) { f = (b & c) | (~b & d); k = 0x5a827999; }
      else if (i < 40) { f = b ^ c ^ d; k = 0x6ed9eba1; }
      else if (i < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8f1bbcdc; }
      else { f = b ^ c ^ d; k = 0xca62c1d6; }
      const tmp = (rol(a, 5) + (f >>> 0) + e + k + w[i]) >>> 0;
      e = d; d = c; c = rol(b, 30); b = a; a = tmp;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0; h4 = (h4 + e) >>> 0;
  }
  return [h0, h1, h2, h3, h4].map(h => ("00000000" + h.toString(16)).slice(-8)).join("");
}
function originOf(u) { const m = String(u || "").trim().match(/^(https?:\/\/[^\s\/?#@]+)\/?$/i); return m ? m[1] : ""; }
function absUrl(u, site) { if (!u) return ""; if (/^https?:\/\//i.test(u)) return u; if (u.startsWith("//")) return "https:" + u; if (u.startsWith("/")) return site + u; return site + "/" + u; }
function toQuery(obj) { return Object.keys(obj || {}).map(k => k + "=" + encodeURIComponent(obj[k])).join("&"); }
async function sleep(ms) {
  // 映匣 QuickJS 无 setTimeout 口径：保留 Hamo 版忙等兜底（仅取页退避 700/1600ms 用）
  const start = Date.now();
  while (Date.now() - start < ms) {}
}
function isVideoName(name) { return /\.(mp4|mkv|avi|mov|flv|wmv|ts|m2ts|webm|m4v|iso)$/i.test(String(name || "")); }

// 目录统计：无视频时给明文诊断用（空文件夹/主要文件类型），挂在 list._stats 上随目录返回。
// 真机《异影降临：深渊收割》夸克+百度分享实查均为空文件夹（根目录一个文件夹、里面 0 文件），
// 不是游戏包、不是目录解析漏——旧文案「分享内未发现视频文件」分不清这三种情况，故加统计。
function newCatalogStats(list) {
  const stats = { total: 0, dirs: 0, types: {} };
  list._stats = stats;
  return stats;
}
function noteCatalogFile(stats, name) {
  if (!stats) return;
  stats.total++;
  const m = String(name || "").match(/\.([A-Za-z0-9]{1,10})$/);
  const ext = m ? m[1].toLowerCase() : "无扩展名";
  stats.types[ext] = (stats.types[ext] || 0) + 1;
}
function noVideoNote(provider, list) {
  const stats = list && list._stats;
  const head = PROVIDER_NAMES[provider] + " 分享内无视频文件（非插件故障";
  if (!stats) return head + "，可能是空文件夹或游戏/软件包，换一部或稍后再试）";
  if (!stats.total) return head + "：分享内是空文件夹" + (stats.dirs ? "（只有 " + stats.dirs + " 个文件夹、0 个文件）" : "（0 个文件）") + "，换一部或稍后再试）";
  const types = Object.keys(stats.types).sort((a, b) => stats.types[b] - stats.types[a]).slice(0, 5).map(t => t + "×" + stats.types[t]).join("、");
  return head + "：共 " + stats.total + " 个文件，主要类型 " + types + "，可能是游戏/软件包，换一部或稍后再试）";
}

function qualityOf(fileName) {
  const n = String(fileName || "");
  if (/(^|[^0-9])2160p?(?![0-9])|(^|[^a-z0-9])4k(?![a-z0-9])|(^|[^a-z0-9])uhd(?![a-z0-9])/i.test(n)) return { label: "4K", rank: 6 };
  if (/(^|[^0-9])1440p?(?![0-9])/.test(n)) return { label: "2K", rank: 5 };
  if (/(^|[^0-9])1080p?(?![0-9])/.test(n)) return { label: "1080p", rank: 4 };
  if (/(^|[^0-9])720p?(?![0-9])/.test(n)) return { label: "720p", rank: 3 };
  if (/(^|[^0-9])480p?(?![0-9])/.test(n)) return { label: "480p", rank: 2 };
  if (/(^|[^0-9])360p?(?![0-9])/.test(n)) return { label: "360p", rank: 1 };
  return { label: "", rank: 0 };
}
function fmtSize(size) {
  const b = Number(size || 0);
  if (!(b > 0)) return "";
  const gb = b / 1024 / 1024 / 1024;
  if (gb >= 1) return gb.toFixed(1) + "GB";
  return Math.max(1, Math.round(b / 1024 / 1024)) + "MB";
}
function partOf(fileName) {
  const m = String(fileName || "").match(/(?:cd|disc|disk|part)[ ._-]*(\d{1,2})(?!\d)/i);
  return m ? Number(m[1]) : 0;
}
function formatVideoName(fileName, size) {
  if (!fileName) return "视频";
  const q = qualityOf(fileName);
  const s = fmtSize(size);
  if (!q.label && !s) return String(fileName).trim();
  const id = episodeIdentity(fileName);
  const parts = [];
  if (id.episode !== undefined) parts.push("第" + (id.episode < 10 ? "0" : "") + id.episode + "集");
  if (q.label) parts.push(q.label);
  if (s) parts.push(s);
  return parts.join(" · ");
}
function sortFiles(files) {
  const dec = files.map((v, i) => ({ v, i, id: episodeIdentity(v.file_name), q: qualityOf(v.file_name), part: partOf(v.file_name) }));
  dec.sort((x, y) => {
    const a = x.v, b = y.v, ia = x.id, ib = y.id;
    const aEp = ia.episode !== undefined, bEp = ib.episode !== undefined;
    if (aEp && bEp) {
      if (ia.season !== ib.season || ia.episode !== ib.episode) return ia.season - ib.season || ia.episode - ib.episode;
    } else if (aEp !== bEp) {
      return x.i - y.i;
    }
    if (x.q.rank !== y.q.rank) return y.q.rank - x.q.rank;
    if (x.part !== y.part) return x.part - y.part;
    const sa = Number(a.size || 0), sb = Number(b.size || 0);
    if (sa !== sb) return sb - sa;
    return String(a.file_name).localeCompare(String(b.file_name), "zh-CN", { numeric: true });
  });
  return dec.map(d => d.v);
}
function episodeIdentity(fileName) {
  const name = String(fileName || "").replace(/\.[a-z0-9]{2,5}$/i, "");
  const sm = name.match(/s(\d{1,2})[ ._-]*e(\d{1,3})(?!\d)/i);
  if (sm) {
    const sNum = Number(sm[1]);
    // 特别篇 S00E 型且带 Special.Part.N：以 Part 为集序（Part.1 的绝对编号常是 S00E02，与同夹裸号 01.mp4 是同一内容两种编号；按 S00Exx 判集会把裸号文件残留成幻影「第01集」并被季序排序甩到末尾）
    if (sNum === 0) { const pm = name.match(/special[ ._-]*part[ ._-]*(\d{1,3})(?!\d)/i); if (pm) return { key: `s0p${Number(pm[1])}`, season: 0, episode: Number(pm[1]), partBased: true }; }
    return { key: `s${sNum}e${Number(sm[2])}`, season: sNum, episode: Number(sm[2]) };
  }
  let season = 0;
  const sTok = name.match(/第\s*(\d+)\s*季/) || name.match(/(?:^|[\s\[\(])s(\d{1,2})(?=[\s\]\)]|$)/i);
  if (sTok) season = Number(sTok[1]);
  const strong = name.match(/第\s*(\d{1,3})\s*[集话話]/) || name.match(/(?:^|[^a-z])(?:ep?|episode)[ ._-]*(\d{1,3})(?!\d)/i) || name.match(/\[(\d{1,3})(?:v\d)?\]/) || name.match(/(?:^|[\s\[\(.])part[ ._-]*(\d{1,3})(?!\d)/i);
  if (strong) return { key: `s${season || 1}e${Number(strong[1])}`, season: season || 1, episode: Number(strong[1]) };
  const weak = name.match(/^\s*(\d{1,3})(?:$|[ ._\-])/) || name.match(/[\s_\-](\d{1,3})$/);
  if (weak && Number(weak[1]) >= 1 && Number(weak[1]) !== 264 && Number(weak[1]) !== 265) return { key: `s${season || 1}e${Number(weak[1])}`, season: season || 1, episode: Number(weak[1]), weak: true };
  return { key: "name:" + name.toLowerCase().replace(/[\s._\-]+/g, "") };
}function decodePageText(value) {
  let text = typeof value === "string" ? value : "";
  const at = text.search(/"<!doctype/i);
  if (at >= 0) { try { const d = JSON.parse(text.slice(at).trim()); if (typeof d === "string") return d; } catch (_) {} }
  try { const d = JSON.parse(text); if (typeof d === "string") return d; } catch (_) {}
  return text;
}

function httpRaw(method, url, data, opts) {
//‍​​‌‌​​​‌​​‌‌​​‌‌​​‌‌‌​​‌​​‌‌‌​​‌​​‌‌​‌‌‌​​‌‌​‌‌​​​‌‌​‌‌‌​​‌‌​​‌​​​‌‌​​​​​​‌‌​‌‌​‍
  // 映匣 prelude req() 适配层：回 {code, content, headers}，统一成 Hamo 的 {status, data, headers}
  opts = opts || {};
  // POST body 必须走 o.body（映匣 req 只认 body，写 data 等于空 body，夸克/UC token 直接 500/15000）；
  // cookies:false 关掉 req 自动 Cookie 管理，防止它覆盖/污染手动携带的 Cookie 头。
  const o = { headers: opts.headers || {}, timeout: opts.timeout || 15000, cookies: false };
  if (method) o.method = method;
  if (data !== undefined) o.body = data;
  if (opts.allow_redirects === false) o.redirect = false;
  const r = req(url, o);
  return { status: Number((r && r.code) || 0), data: r ? r.content : "", headers: (r && r.headers) || {} };
}
async function httpText(url, headers, timeout) {
  const res = httpRaw("GET", url, undefined, { headers: headers || { "User-Agent": UA }, timeout: timeout || 15000 });
  return { status: res.status, text: decodePageText(res.data || ""), headers: res.headers || {} };
}
async function httpJson(method, url, data, headers) {
  const hdrs = Object.assign({}, headers || {});
  let body;
  if (method === "POST" && data !== undefined) {
    body = typeof data === "string" ? data : JSON.stringify(data);
    if (typeof data !== "string") hdrs["Content-Type"] = "application/json";
  }
  const res = httpRaw(method || "GET", url, body, { headers: hdrs, timeout: 15000 });
  const status = res.status;
  let json = null;
  try { json = JSON.parse(typeof res.data === "string" ? res.data : JSON.stringify(res.data || "")); } catch (_) {}
  if (status >= 400) {
    const em = json && (json.code != null || json.message || json.msg) ? "（code=" + (json.code != null ? json.code : "") + (json.message || json.msg ? " " + (json.message || json.msg) : "") + "）" : "";
    const e = new Error("网盘接口 HTTP " + status + em);
    e.status = status;
    if (json && json.code != null) e.code = json.code;
    e.headers = res.headers || {};
    throw e;
  }
  if (json === null) throw new Error("网盘接口返回异常");
  return { json, headers: res.headers || {}, status };
}
function setCookieValue(headers, name) {
  const key = Object.keys(headers || {}).find(k => k.toLowerCase() === "set-cookie");
  if (!key) return "";
  const lines = Array.isArray(headers[key]) ? headers[key].join(";") : String(headers[key] || "");
  const m = lines.match(new RegExp("(?:^|[,;]\\s*)" + name + "=([^;,\\s]+)"));
  return m ? m[1] : "";
}

// ---------- 配置 ----------

// Cookie 只读插件源变量（ENV.get），每次取链现读；读到空不缓存。
// 变量名：quark_cookie（夸克）、pan115_cookie（115）、baidu_cookie（百度）、uc_cookie（UC，可选）。
// 唯一落盘例外：夸克 __puus 轮换后的活 Cookie 存 local（见 quarkCookie/syncQuarkCookie），
// 来源仍是 ENV 原值，用户改填 quark_cookie 后旧活值自动失效。
function envGet(name) {
  try {
    if (typeof ENV !== "undefined" && ENV && typeof ENV.get === "function") {
      const v = ENV.get(name);
      return typeof v === "string" ? v.trim() : "";
    }
  } catch (_) {}
  return "";
}
function cookieOf(provider) {
  if (provider === "quark") return envGet("quark_cookie");
  if (provider === "115") return envGet("pan115_cookie");
  if (provider === "baidu") return envGet("baidu_cookie");
  if (provider === "uc") return envGet("uc_cookie");
  return "";
}
let _quarkLive = "";
let _quarkLiveBase = "";
const QUARK_LIVE_KEY = "quarkCookieLive";
function quarkCookie() {
  const base = envGet("quark_cookie");
  if (!base) return "";
  // __puus 轮换后的活 Cookie：内存优先，冷启读 local 持久化（恢复 Hamo 版 quarkCookieLive 行为）；
  // 仅当 ENV 原值与存档 base 一致时才用活值，用户改填 quark_cookie 后旧活值自动失效。
  // 活值防护：必须含 __puus= 且长度不小于 ENV 原值 80% 才可用，坏活值一律丢弃回 ENV 原值，
  // ENV 原值永远优先于可疑活值（防 v0.0.2 存下的坏值盖住好的 ENV 值）。
  function liveOk(v) {
    return typeof v === "string" && v.indexOf("__puus=") >= 0 && v.length >= base.length * 0.8;
  }
  if (_quarkLive && _quarkLiveBase === base) {
    if (liveOk(_quarkLive)) return _quarkLive;
    _quarkLive = "";
    _quarkLiveBase = "";
  }
  const saved = cacheGet(QUARK_LIVE_KEY, null);
  if (saved && saved.base === base && saved.live) {
    if (liveOk(saved.live)) {
      _quarkLive = saved.live;
      _quarkLiveBase = base;
      return _quarkLive;
    }
    cacheDelete(QUARK_LIVE_KEY);
  }
  return base;
}
function syncQuarkCookie(resHeaders, baseCookie) {
  const puus = setCookieValue(resHeaders, "__puus");
  if (!puus || !baseCookie) return;
  const cur = baseCookie.match(/(?:^|;)\s*__puus=([^;]+)/);
  if (cur && cur[1] === puus) return;
  _quarkLive = baseCookie.split(";").map(p => p.trim()).filter(p => p && !/^__puus\s*=/.test(p)).concat("__puus=" + puus).join("; ");
  _quarkLiveBase = envGet("quark_cookie") || baseCookie;
  // 活 Cookie 落 local 持久化，冷启不回退到 ENV 里可能已过期的 __puus；
  // 键经 cacheKeyOf 带站名（yx:<站名>:quarkCookieLive），玩偶/木偶互不串。
  cacheSet(QUARK_LIVE_KEY, { base: _quarkLiveBase, live: _quarkLive }, null);
}

// ---------- 本地缓存（local.get/set 适配，空值不缓存） ----------

function localRawGet(key) {
  try {
    if (typeof local === "undefined" || !local) return null;
    if (typeof local.get === "function") return local.get(key);
    if (typeof local.getItem === "function") return local.getItem(key);
  } catch (_) {}
  return null;
}
function localRawSet(key, value) {
  try {
    if (typeof local === "undefined" || !local) return;
    if (typeof local.set === "function") { local.set(key, value); return; }
    if (typeof local.setItem === "function") local.setItem(key, value);
  } catch (_) {}
}
function localRawDelete(key) {
  try {
    if (typeof local === "undefined" || !local) return;
    if (typeof local.delete === "function") { local.delete(key); return; }
    if (typeof local.remove === "function") { local.remove(key); return; }
    if (typeof local.removeItem === "function") local.removeItem(key);
  } catch (_) {}
}
function cacheKeyOf(key) { return "yx:" + SITE_NAME + ":" + key; }
function cacheGet(key, def) {
  try {
    const raw = localRawGet(cacheKeyOf(key));
    if (raw === null || raw === undefined || raw === "") return def;
    const box = typeof raw === "string" ? JSON.parse(raw) : raw;
    if (!box || typeof box !== "object" || !("v" in box)) return def;
    if (box.exp && box.exp <= Date.now()) return def;
    return box.v === undefined || box.v === null || box.v === "" ? def : box.v;
  } catch (_) { return def; }
}
function cacheSet(key, value, opts) {
  // 空值不缓存：null/空串/空数组一律不写，避免把一次失败钉成长期结论
  if (value === null || value === undefined || value === "") return;
  if (Array.isArray(value) && !value.length) return;
  const ttl = opts && Number(opts.ttl) > 0 ? Number(opts.ttl) : 0;
  try { localRawSet(cacheKeyOf(key), JSON.stringify({ v: value, exp: ttl ? Date.now() + ttl * 1000 : 0 })); } catch (_) {}
}
function cacheDelete(key) { localRawDelete(cacheKeyOf(key)); }
function storageGet(key, def) { return cacheGet(key, def); }
function storageSet(key, value) { cacheSet(key, value, null); }

// ---------- 站地址（写死探测） ----------

// 站地址写死 FALLBACKS，按序探测、首个可用者胜出；胜出域名只存内存 1 小时，
// 探测全败不缓存（下次现探）。不用域名发现/配置中心。
let _siteFlight = null;
let _siteWinner = "";
let _siteWinnerExp = 0;
function resolveSite(context) {
  if (_siteFlight) return _siteFlight;
  const p = resolveSiteReal();
  _siteFlight = p;
  const clear = () => { if (_siteFlight === p) _siteFlight = null; };
  p.then(clear, clear);
  return p;
}
async function resolveSiteReal() {
  if (_siteWinner && _siteWinnerExp > Date.now()) return _siteWinner;
  for (const site of FALLBACKS) {
    try {
      const r = await httpText(site + "/", { "User-Agent": UA }, 8000);
      if (r.status >= 200 && r.status < 400 && /(?:\/vod\/detail\/|\/voddetail\/|module-item)/i.test(r.text)) {
        _siteWinner = site;
        _siteWinnerExp = Date.now() + 3600000;
        return site;
      }
    } catch (_) {}
  }
  throw new Error(SITE_NAME + "写死域名均无法访问（" + FALLBACKS.join("、") + "），请稍后重试");
}

// 首开自愈：冷启首调常拿到空/异常页（验证页、截断页、骨架缺失页），旧版单次取页直接把空结果交给壳。
// 取页内有界退避重试（3 次尝试，700ms/1600ms），异常页一律不返回、不入任何缓存；全败才抛错。
// 异常判据经本站真实页对照：挑战标记词在真页零命中、真页尾 400 字内必有 </body> 或 </html>。
const PAGE_RETRY_DELAYS = [700, 1600];
function pageAbnormalReason(text, path) {
  if (!text || text.length < 200) return "页面为空";
  if (/<title>\s*站点维护中\s*<\/title>|SITE UNDER MAINTENANCE/i.test(text.slice(0, 6000))) return "站点维护中";
  if (/安全验证|滑动验证|拖动滑块|人机验证|访问验证|请完成验证|验证中心|captcha|just a moment|attention required|访问过于频繁|请求过于频繁|操作过于频繁/i.test(text.slice(0, 12000))) return "站点返回验证页";
  if (!/<\/(?:html|body)>/i.test(text.slice(-400))) return "页面不完整（疑似截断）";
  return "";
}
function pageShapeOk(text, path) {
  if (/\/vodsearch\//.test(path)) return true; // 搜索页真空结果合法，只走异常页判据
  if (/\/voddetail\//.test(path)) return /module-info|video-info|page-title|down-card/.test(text);
  if (/\/vodshow\//.test(path)) return /module-item|mac_total|vod\/show/.test(text);
  return true;
}
async function fetchSitePage(context, path) {
  let lastErr = null;
  for (let attempt = 0; attempt <= PAGE_RETRY_DELAYS.length; attempt++) {
    if (attempt) await sleep(PAGE_RETRY_DELAYS[attempt - 1]);
    try {
      const site = await resolveSite(context);
      const r = await httpText(site + path, { "User-Agent": UA, Referer: site + "/" });
      if (r.status >= 400) { lastErr = new Error("站点页面 HTTP " + r.status); continue; }
      const bad = pageAbnormalReason(r.text, path);
      if (bad) { lastErr = new Error(bad + "（已重试）"); continue; }
      if (!pageShapeOk(r.text, path)) { lastErr = new Error("站点页面结构不完整（已重试）"); continue; }
      return { html: r.text, site };
    } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error("站点页面为空");
}

// 好壳空心页守卫：整页结构完整、唯独列表为空的页面，字符串锚点校验拦不住（空容器/页眉等站皮子串会命中锚点）。
// 首页/分类第 1 页以解析结果为准：0 条视为取页异常，沿用同一退避重试；仍为 0 抛明确错误，不把空列表交给壳。
async function fetchFirstPageItems(context, path, parseFn) {
  for (let attempt = 0; attempt <= PAGE_RETRY_DELAYS.length; attempt++) {
    if (attempt) await sleep(PAGE_RETRY_DELAYS[attempt - 1]);
    const { html, site } = await fetchSitePage(context, path);
    const items = parseFn(html, site);
    if (items.length) return items;
  }
  throw new Error("列表页未解析到内容（已重试）");
}

// ---------- 站点列表/详情解析 ----------

function picOf(raw, site) {
  if (!raw || /(?:^|\/)load\.gif(?:$|\?)/.test(raw)) return "";
  return absUrl(raw, site);
}
function ph(row, sel) {
  // pdfh 安全包装：无命中/抛错一律回空串
  try {
    const v = pdfh(row, sel);
    return v === null || v === undefined ? "" : String(v);
  } catch (_) { return ""; }
}
function parseCards(html, site, mediaType) {
  const out = [], seen = new Set();
  let rows = [];
  try { rows = pdfa(html, ".module-item,.module-search-item,.module-card-item") || []; } catch (_) { rows = []; }
  if (!rows.length) rows = [html];
  for (const row of rows) {
    const href = ph(row, 'a[href*="/vod/detail/"]&&href') || ph(row, 'a[href*="/voddetail/"]&&href');
    const m = href.match(/\/vod\/detail\/id\/(\d+)/) || href.match(/\/voddetail\/(\d+)/);
    if (!m) continue;
    const id = m[1];
    if (seen.has(id)) continue;
    let title = "";
    const titleSels = [".video-info-header h3 a", ".video-name a", ".module-card-item-title a", "h3 a", ".module-item-title", ".module-poster-item-title"];
    for (const sel of titleSels) {
      title = String(ph(row, sel + "&&title") || ph(row, sel + "&&Text") || "").trim().replace(/^立刻播放|下载$/g, "");
      if (title) break;
    }
    if (!title) title = String(ph(row, "img&&alt") || ph(row, 'a[href*="/vod/detail/"]&&title') || ph(row, 'a[href*="/voddetail/"]&&title') || "").trim();
    if (!title) continue;
    seen.add(id);
    const remark = String(ph(row, ".module-item-note&&Text") || ph(row, ".module-item-text&&Text") || ph(row, ".pic-text&&Text") || ph(row, ".video-serial&&Text") || "").replace(/fuck you/gi, "").trim();
    const item = { id: "wogg-" + id, title, poster: picOf(ph(row, "img&&data-original") || ph(row, "img&&data-src") || ph(row, "img&&src") || "", site), ref: { vid: id, path: href, mediaType: mediaType || "tv" } };
    if (remark) item.status = remark;
    out.push(item);
  }
  return out;
}
function vodshowPath(tid, page) { return "/vodshow/" + [tid, "", "", "", "", "", "", "", page, "", "", ""].join("-") + ".html"; }
function vodsearchPath(kw, page) { return "/vodsearch/" + ["", "", "", "", "", "", "", "", "", "", page, "", "", ""].join("-") + ".html?wd=" + encodeURIComponent(kw); }

async function siteHome(params, context) {
  const categories = CATS.map(([id, name]) => ({ id, name }));
  const items = await fetchFirstPageItems(context, vodshowPath("1", 1), (html, site) => parseCards(html, site, "movie"));
  return { categories, items: items };
}
async function siteCategory(params, context) {
  const tid = String(params.categoryId || "1");
  const page = Math.max(1, Number(params.page) || 1);
  const path = vodshowPath(tid, page);
  if (page === 1) return { items: await fetchFirstPageItems(context, path, (html, site) => parseCards(html, site, tid === "1" ? "movie" : "tv")), page };
  const { html, site } = await fetchSitePage(context, path);
  return { items: parseCards(html, site, tid === "1" ? "movie" : "tv"), page };
}
async function siteSearch(params, context) {
  const kw = String(params.keyword || "").replace(/[（(]\s*真彩\s*[）)]/g, "").trim();
  const page = Math.max(1, Number(params.page) || 1);
  if (!kw) return { items: [], page };
  const { html, site } = await fetchSitePage(context, vodsearchPath(kw, page));
  return { items: parseCards(html, site), page };
}

// ---------- 分享提取 ----------

function extractShares(text) {
  const shares = [], seen = new Set();
  const regex = /https?:\/\/((?:[a-z0-9-]+\.)*(?:123pan|123684|123865|123912|123952|123592|123812|123158|123183)\.(?:com|cn)|pan\.quark\.cn|drive\.uc\.cn|pan\.baidu\.com|115\.com|anxia\.com|115cdn\.com|(?:www\.)?(?:yun|caiyun)\.139\.com)\/(s\/[A-Za-z0-9_-]+(?:\?[^\s<>"'，。]*)?|ps\/[A-Za-z0-9_-]+(?:\?[^\s<>"'，。]*)?|123pan\/[A-Za-z0-9_-]+(?:\?[^\s<>"'，。]*)?|[wm]\/i\/[A-Za-z0-9_-]+(?:\?[^\s<>"'，。]*)?|shareweb\/#\/[wm]\/i\/[A-Za-z0-9_-]+(?:\?[^\s<>"'，。]*)?|share\/init\?[^\s<>"'，。]+)/g;
  let m;
  while ((m = regex.exec(text))) {
    const host = m[1].toLowerCase();
    const provider = host === "pan.baidu.com" ? "baidu" : host === "drive.uc.cn" ? "uc" : /^(115|anxia|115cdn)\.com$/.test(host) ? "115" : host === "pan.quark.cn" ? "quark" : /(?:yun|caiyun)\.139\.com$/.test(host) ? "yidong" : "123";
    const idm = m[2].match(/^(?:s|ps|123pan)\/([^?&#]+)/) || m[2].match(/[wm]\/i\/([^?&#]+)/) || m[2].match(/[?&]surl=([^&#]+)/);
    if (!idm) continue;
    const queryPwd = m[0].match(/[?&](?:pwd|password|passcode)=([^&#\s]+)/);
    const after = text.slice(m.index + m[0].length, m.index + m[0].length + 120).replace(/<[^>]+>/g, " ");
    const nearbyPwd = after.split(/https?:\/\//, 1)[0].match(/(?:提取码|提取密碼|密码|密碼)\s*[:：]?\s*([A-Za-z0-9]{4,8})/);
    const passcode = queryPwd ? decodeURIComponent(queryPwd[1]) : nearbyPwd ? nearbyPwd[1] : "";
    const key = provider + ":" + idm[1];
    const existing = shares.find(x => x.key === key && (!x.passcode || !passcode || x.passcode === passcode));
    if (existing) { if (!existing.passcode && passcode) existing.passcode = passcode; continue; }
    const accessKey = key + "|" + passcode;
    if (seen.has(accessKey)) continue;
    seen.add(accessKey);
    shares.push({ key, provider, shareId: idm[1], passcode, url: m[0] });
  }
  return shares;
}

// ---------- 分享目录（四盘） ----------

// 有界并发映射：保持输入顺序返回结果（目录分层并行用）
async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  const n = Math.max(1, Math.min(limit, items.length));
  const workers = [];
  for (let i = 0; i < n; i++) workers.push((async () => {
    while (next < items.length) { const idx = next++; out[idx] = await fn(items[idx], idx); }
  })());
  await Promise.all(workers);
  return out;
}
function quarkHeaders(cookie, ua) { return { "User-Agent": ua || UA, "Cookie": cookie || "", Referer: "https://pan.quark.cn/" }; }
function isQuark15000(e) {
  return !!e && Number(e.status) === 500 && Number(e.code) === 15000;
}
async function quarkHttpJson(method, url, data, cookie, label) {
  // 夸克 token/detail 撞 HTTP 500 code=15000：多为 __puus 已轮换/过期。
  // 响应头带 Set-Cookie __puus 时先同步活 Cookie 再重试一次；仍败明提示重试并报 requestId（v0.0.3 起不再断言 Cookie 过期）。
  try {
    return await httpJson(method, url, data, quarkHeaders(cookie));
  } catch (e) {
    if (!isQuark15000(e)) throw e;
    const puus = setCookieValue(e.headers, "__puus");
    if (puus) {
      syncQuarkCookie(e.headers, cookie);
      const retryCookie = quarkCookie() || cookie;
      try {
        return await httpJson(method, url, data, quarkHeaders(retryCookie));
      } catch (e2) {
        if (!isQuark15000(e2)) throw e2;
      }
    }
    throw new Error(label + "失败（HTTP 500 code=15000），请重试；仍失败把 requestId 报出来");
  }
}
// 与原版 cpToken 同口径：stoken 发送前把标准 base64 字母表换成 URL 安全字母表（+/ → -_），原样发送会被 save 接口判 Bad Parameter 回 400。
function quarkStoken(v) { return typeof v === "string" && /^[A-Za-z0-9+\/_-]+={0,2}$/.test(v) ? v.replace(/\+/g, "-").replace(/\//g, "_") : v; }
async function quarkToken(shareId, passcode, cookie) {
  const { json, headers } = await quarkHttpJson("POST", "https://drive-h.quark.cn/1/clouddrive/share/sharepage/token?pr=ucpro&fr=pc&uc_param_str=", { pwd_id: shareId, passcode: passcode || "" }, cookie, "夸克令牌获取");
  await syncQuarkCookie(headers, cookie);
  if (json && json.status === 200 && json.data && json.data.stoken) return json.data.stoken;
  throw new Error("夸克分享令牌获取失败");
}
async function quarkCatalog(share, cookie) {
  const stoken = await quarkToken(share.shareId, share.passcode, cookie);
  const list = [], seen = new Set();
  const stats = newCatalogStats(list);
  const dirPaths = new Map([["0", ""]]);
  let level = ["0"], budget = 60;
  while (level.length && budget > 0) {
    const batch = level.slice(0, budget);
    budget -= batch.length;
    const perDir = await mapLimit(batch, 6, async (pdir) => {
      const files = [], dirs = [];
      for (let page = 1; page <= 20; page++) {
        const q = toQuery({ pr: "ucpro", fr: "pc", uc_param_str: "", ver: "2", pwd_id: share.shareId, stoken: quarkStoken(stoken), pdir_fid: pdir, force: "0", _page: page, _size: 200, _fetch_total: 1, _sort: "file_type:asc,file_name:asc" });
        const { json, headers } = await quarkHttpJson("GET", "https://drive-h.quark.cn/1/clouddrive/share/sharepage/detail?" + q, null, cookie, "夸克目录读取");
        await syncQuarkCookie(headers, cookie);
        if (!json || !json.data || !Array.isArray(json.data.list)) throw new Error("夸克目录读取失败");
        const items = json.data.list;
        for (const it of items) {
          if (it.dir) { stats.dirs++; dirs.push(it.fid); dirPaths.set(String(it.fid), (dirPaths.get(String(pdir)) || "") + "/" + it.file_name); continue; }
          noteCatalogFile(stats, it.file_name);
          if (SUBTITLE_EXT.test(String(it.file_name || ""))) { files.push({ fid: it.fid, file_name: it.file_name, size: it.size, share_fid_token: it.share_fid_token || "", pdir_fid: it.pdir_fid == null ? pdir : it.pdir_fid, shareId: share.shareId, passcode: share.passcode || "", stoken, group: dirPaths.get(String(pdir)) || "", isSubtitle: true }); continue; }
          if (!(it.obj_category === "video" || String(it.category) === "1" || isVideoName(it.file_name))) continue;
          files.push({ fid: it.fid, file_name: it.file_name, size: it.size, share_fid_token: it.share_fid_token || "", pdir_fid: it.pdir_fid == null ? pdir : it.pdir_fid, shareId: share.shareId, passcode: share.passcode || "", stoken, group: dirPaths.get(String(pdir)) || "" });
        }
        const total = json.data.total != null ? Number(json.data.total) : (json.metadata && json.metadata._total != null ? Number(json.metadata._total) : null);
        if (items.length < 200 || (total !== null && page * 200 >= total)) break;
      }
      return { files, dirs };
    });
    level = [];
    for (const r of perDir) {
      for (const f of r.files) { if (seen.has(String(f.fid))) continue; seen.add(String(f.fid)); list.push(f); }
      for (const d of r.dirs) level.push(d);
    }
  }
  return list;
}

function ucHeaders() {
  // UC 原为免登；真机目录回 HTTP 500 code=15000 后改为可选携带 uc_cookie（有值才带，无值照旧免登试）
  const headers = { "User-Agent": UC_UA, Referer: "https://drive.uc.cn" };
  const cookie = envGet("uc_cookie");
  if (cookie) headers.Cookie = cookie;
  return headers;
}
function uc500Error() {
  if (!envGet("uc_cookie")) return new Error("UC 目录读取失败（HTTP 500）：请在插件源变量填 uc_cookie 后重试");
  return new Error("UC 目录读取失败（HTTP 500）：uc_cookie 可能已过期，请更新插件源变量 uc_cookie 后重试");
}
async function ucApi(path, data) {
  let json = null;
  try {
    const r = await httpJson(data ? "POST" : "GET", "https://pc-api.uc.cn/1/clouddrive/" + path, data, ucHeaders());
    json = r.json;
  } catch (e) {
    if (Number(e && e.status) === 500 || Number(e && e.code) === 15000) throw uc500Error();
    throw e;
  }
  if (!json || (json.status && json.status !== 200) || (json.code && json.code !== 0)) {
    if (json && Number(json.code) === 15000) throw uc500Error();
    throw new Error("UC 分享请求失败");
  }
  return json.data;
}
async function ucCatalog(share) {
  const data = await ucApi("share/sharepage/token?pr=UCBrowser&fr=pc", { pwd_id: share.shareId, passcode: share.passcode || "" });
  if (!data || !data.stoken) throw new Error("UC 分享失效或提取码错误");
  const stoken = data.stoken;
  const list = [], seen = new Set();
  const stats = newCatalogStats(list);
  const dirPaths = new Map([["0", ""]]);
  let level = ["0"], budget = 60;
  while (level.length && budget > 0) {
    const batch = level.slice(0, budget);
    budget -= batch.length;
    const perDir = await mapLimit(batch, 6, async (pdir) => {
      const files = [], dirs = [];
      for (let page = 1; page <= 30; page++) {
        const d = await ucApi("share/sharepage/detail?" + toQuery({ pr: "UCBrowser", fr: "pc", pwd_id: share.shareId, stoken, pdir_fid: pdir, force: 0, _page: page, _size: 100, _fetch_total: 1, _sort: "file_type:asc,file_name:asc" }), null);
        if (!d || !Array.isArray(d.list)) throw new Error("UC 目录读取失败");
        for (const it of d.list) {
          if (it.dir) { stats.dirs++; dirs.push(it.fid); dirPaths.set(String(it.fid), (dirPaths.get(String(pdir)) || "") + "/" + it.file_name); continue; }
          noteCatalogFile(stats, it.file_name);
          if (SUBTITLE_EXT.test(String(it.file_name || ""))) { files.push({ fid: it.fid, file_name: it.file_name, size: it.size, share_fid_token: it.share_fid_token || "", pdir_fid: it.pdir_fid == null ? pdir : it.pdir_fid, shareId: share.shareId, passcode: share.passcode || "", stoken, group: dirPaths.get(String(pdir)) || "", isSubtitle: true }); continue; }
          if (!(it.obj_category === "video" || String(it.category) === "1" || isVideoName(it.file_name))) continue;
          files.push({ fid: it.fid, file_name: it.file_name, size: it.size, share_fid_token: it.share_fid_token || "", pdir_fid: it.pdir_fid == null ? pdir : it.pdir_fid, shareId: share.shareId, passcode: share.passcode || "", stoken, group: dirPaths.get(String(pdir)) || "" });
        }
        const total = d.total != null ? Number(d.total) : (d.metadata && d.metadata._total != null ? Number(d.metadata._total) : null);
        if (d.list.length < 100 || (total !== null && page * 100 >= total)) break;
      }
      return { files, dirs };
    });
    level = [];
    for (const r of perDir) {
      for (const f of r.files) { if (seen.has(String(f.fid))) continue; seen.add(String(f.fid)); list.push(f); }
      for (const d of r.dirs) level.push(d);
    }
  }
  return list;
}

function baiduShortId(shareId) { return shareId.charAt(0) === "1" ? shareId.slice(1) : shareId; }
function baiduBaseCookie(cookie) { return String(cookie || "").split(";").map(p => p.trim()).filter(p => p && !/^BDCLND\s*=/i.test(p)).join("; "); }
function baiduHeaders(cookie, randsk, shareUrl) {
  let ck = baiduBaseCookie(cookie);
  if (randsk) ck += "; BDCLND=" + randsk;
  return { "User-Agent": BAIDU_WEB_UA, Cookie: ck, Referer: shareUrl || "https://pan.baidu.com/" };
//‍​​‌‌​​​‌​​‌‌​​‌‌​​‌‌‌​​‌​​‌‌‌​​‌​​‌‌​‌‌‌​​‌‌​‌‌​​​‌‌​‌‌‌​​‌‌​​‌​​​‌‌​​​​​​‌‌​‌‌​‍
}
async function baiduVerify(share, cookie) {
  const { json } = await httpJson("POST", "https://pan.baidu.com/share/verify?" + toQuery({ surl: baiduShortId(share.shareId), pwd: share.passcode || "" }), toQuery({ pwd: share.passcode || "", vcode: "", vcode_str: "" }), Object.assign(baiduHeaders(cookie, "", share.url), { "Content-Type": "application/x-www-form-urlencoded" }));
  if (!json || Number(json.errno) !== 0 || !json.randsk) throw new Error("百度提取码验证失败或需要验证码");
  return json.randsk;
}
async function baiduListPage(share, cookie, randsk, extra) {
  const { json } = await httpJson("GET", "https://pan.baidu.com/share/list?" + toQuery(extra), null, baiduHeaders(cookie, randsk, share.url));
  return json;
}
async function baiduCatalog(share, cookie) {
  let randsk = await baiduVerify(share, cookie);
  const list = [], seen = new Set();
  const stats = newCatalogStats(list);
  let uk = "", shareid = "";
  const fetchDir = async (dir) => {
    const files = [], dirs = [];
    for (let page = 1; page <= 30; page++) {
      const params = { app_id: 250528, web: 1, channel: "chunlei", view_mode: 1, showempty: 0, page, num: dir === null ? 20 : 100, order: dir === null ? "time" : "name", desc: dir === null ? 1 : 0 };
      if (dir === null) Object.assign(params, { root: 1, clienttype: 0, shorturl: baiduShortId(share.shareId) });
      else Object.assign(params, { dir, uk, shareid, is_from_web: true });
      let json = await baiduListPage(share, cookie, randsk, params);
      if (json && Number(json.errno) === -9) { randsk = await baiduVerify(share, cookie); json = await baiduListPage(share, cookie, randsk, params); }
      if (!json || Number(json.errno) !== 0 || !Array.isArray(json.list)) throw new Error("百度目录读取失败，请检查 Cookie、分享或验证码");
      if (dir === null) { uk = json.uk || uk; shareid = json.share_id || json.shareid || shareid; }
      for (const it of json.list) {
        if (Number(it.isdir) === 1 || String(it.category) === "6") { stats.dirs++; if (it.path) dirs.push(it.path); continue; }
        noteCatalogFile(stats, it.server_filename);
        const fid = String(it.fs_id || it.fsid || it.path);
        if (SUBTITLE_EXT.test(String(it.server_filename || ""))) { files.push({ fid, file_name: it.server_filename, size: it.size, path: it.path, uk, shareid, shareId: share.shareId, passcode: share.passcode || "", isSubtitle: true }); continue; }
        if (!isVideoName(it.server_filename)) continue;
        files.push({ fid, file_name: it.server_filename, size: it.size, path: it.path, uk, shareid, shareId: share.shareId, passcode: share.passcode || "" });
      }
      if (json.list.length < (dir === null ? 20 : 100)) break;
    }
    return { files, dirs };
  };
  const root = await fetchDir(null);
  for (const f of root.files) { if (seen.has(f.fid)) continue; seen.add(f.fid); list.push(f); }
  let level = root.dirs, budget = 59;
  while (level.length && budget > 0) {
    const batch = level.slice(0, budget);
    budget -= batch.length;
    const perDir = await mapLimit(batch, 6, fetchDir);
    level = [];
    for (const r of perDir) {
      for (const f of r.files) { if (seen.has(f.fid)) continue; seen.add(f.fid); list.push(f); }
      for (const d of r.dirs) level.push(d);
    }
  }
  return list;
}

function headers115(cookie) {
  const h = { "User-Agent": P115_UA, Referer: "https://115.com/" };
  if (cookie) h.Cookie = cookie;
  return h;
}
async function p115Catalog(share, cookie) {
  const list = [], seen = new Set();
  const stats = newCatalogStats(list);
  const dirPaths = new Map([["", ""]]);
  const fetchDir = async (cid) => {
    const files = [], dirs = [];
    for (let offset = 0; offset < 10000;) {
      const { json } = await httpJson("GET", "https://webapi.115.com/share/snap?" + toQuery({ share_code: share.shareId, receive_code: share.passcode || "", cid, limit: 200, offset }), null, headers115(cookie));
      if (!json || !json.state || !json.data || !Array.isArray(json.data.list)) throw new Error("115 分享读取失败，检查提取码或登录状态");
      const items = json.data.list;
      for (const it of items) {
        if (Number(it.fc) === 0) { stats.dirs++; dirs.push(it.cid); dirPaths.set(String(it.cid), (dirPaths.get(String(cid)) || "") + "/" + it.n); continue; }
        noteCatalogFile(stats, it.n);
        if (Number(it.fc) === 1 && SUBTITLE_EXT.test(String(it.n || ""))) { files.push({ key: String(it.fc) + ":" + String(it.fid || it.cid), val: { fid: String(it.fid), file_name: it.n, size: Number(it.s || 0), cid, shareId: share.shareId, passcode: share.passcode || "", group: dirPaths.get(String(cid)) || "", isSubtitle: true } }); continue; }
        if (!(Number(it.fc) === 1 && isVideoName(it.n))) continue;
        files.push({ key: String(it.fc) + ":" + String(it.fid || it.cid), val: { fid: String(it.fid), file_name: it.n, size: Number(it.s || 0), cid, shareId: share.shareId, passcode: share.passcode || "", group: dirPaths.get(String(cid)) || "" } });
      }
      offset += items.length;
      const total = json.data.count == null ? null : Number(json.data.count);
      if (!items.length || (total !== null && offset >= total)) break;
    }
    return { files, dirs };
  };
  let level = [""], budget = 60;
  while (level.length && budget > 0) {
    const batch = level.slice(0, budget);
    budget -= batch.length;
    const perDir = await mapLimit(batch, 6, fetchDir);
    level = [];
    for (const r of perDir) {
      for (const f of r.files) { if (seen.has(f.key)) continue; seen.add(f.key); list.push(f.val); }
      for (const d of r.dirs) level.push(d);
    }
  }
  return list;
}

async function getCatalog(context, share) {
  const cookie = share.provider === "quark" ? quarkCookie() : cookieOf(share.provider);
  const key = "cat:" + share.provider + ":" + share.shareId + ":" + (share.passcode || "") + ":" + sha1(cookie || "").slice(0, 8);
  const hit = cacheGet(key, null);
  if (hit) return hit;
  let list;
  if (share.provider === "quark") list = await quarkCatalog(share, cookie);
  else if (share.provider === "uc") list = await ucCatalog(share);
  else if (share.provider === "baidu") list = await baiduCatalog(share, cookie);
  else if (share.provider === "123") list = await getPan123Videos(share);
  else if (share.provider === "yidong") list = await getYidongVideos(share);
  else list = await p115Catalog(share, cookie);
  if (list && list.length) {
    // 123 的 DownloadUrl 绑签发出口 IP、约 7 天过期：进缓存前一律剥掉，resolve 只认现列现取（详情入桶时也会再剥一次）。
    const toCache = share.provider === "123" ? list.map(v => { const c = Object.assign({}, v); delete c.downloadUrl; return c; }) : list;
    cacheSet(key, toCache, { ttl: 600 });
  }
  return list;
}

// ---------- 移植新增：档位 ----------

// 匹配档位（母版口径）：极速1/均衡2/精准3/全面5，详情只展开前 N 家有货网盘（拉完再截）。
// 默认「均衡」（2026-11-07 拍板）：详情只展开前 2 家有货网盘，用户可在模块配置中调高或调低。
function matchLimit(context) {
  const labels = { "极速": 1, "均衡": 2, "精准": 3, "全面": 5 };
  const raw = ""; // 映匣无模块配置项，固定默认「均衡」
  const legacy = Number((String(raw || "").match(/^(\d+)/) || [])[1] || 0);
  return labels[raw] !== undefined ? labels[raw] : ([1, 2, 3, 5].includes(legacy) ? legacy : 2);
}

// ---------- 字幕伴随收集与按集匹配（母版口径） ----------

const SUBTITLE_EXT = /\.(srt|ass|ssa|vtt)$/i;
function subtitleInfo(name) {
  const match = SUBTITLE_EXT.exec(String(name || ""));
  if (!match) return null;
  let stem = name.slice(0, -match[0].length);
  let language;
  const suffix = /(?:[._ -]+|\[|（|\()(zh-Hans|zh-Hant|zh-cn|zh-tw|chs|cht|sc|tc|简体|繁体|简中|繁中|zh|en|eng|ja|jpn|forced|sdh|cc)[\]）)]?$/i;
  const stems = [stem];
  for (;;) {
    const tag = suffix.exec(stem);
    if (!tag) break;
    const value = tag[1].toLowerCase();
    if (!["forced", "sdh", "cc"].includes(value)) {
      language = ({ chs: "zh-Hans", sc: "zh-Hans", "zh-cn": "zh-Hans", "zh-hans": "zh-Hans",
        cht: "zh-Hant", tc: "zh-Hant", "zh-tw": "zh-Hant", "zh-hant": "zh-Hant",
        简体: "zh-Hans", 简中: "zh-Hans", 繁体: "zh-Hant", 繁中: "zh-Hant",
        eng: "en", jpn: "ja" })[value] || value;
    }
    stem = stem.slice(0, tag.index);
    stems.push(stem);
  }
  return { stems, format: match[1].toLowerCase(), language };
}
// 同目录判据：两边都有目录标识时必须相等；两边都没有（123/移动这类平铺目录）视为同域，只按词干匹配。
function fileParent(item) {
  if (!item) return null;
  if (item.pdir_fid != null && String(item.pdir_fid) !== "") return "id:" + String(item.pdir_fid);
  if (item.path) return "path:" + String(item.path).replace(/\/[^/]*$/, "");
  if (item.group) return "path:" + String(item.group);
  return null;
}
function matchSubtitles(video, files) {
  const stem = String((video && video.file_name) || "").replace(/\.(mkv|mp4|avi|mov|m4v|ts|m2ts|webm|flv|wmv|iso)$/i, "");
  if (!stem) return [];
  const vp = fileParent(video);
  const groups = new Map();
  for (const file of files || []) {
    const fp = fileParent(file);
    if (vp === null || fp === null) { if (vp !== fp) continue; }
    else if (vp !== fp) continue;
    const info = subtitleInfo(file.file_name || "");
    if (!info || !info.stems.includes(stem)) continue;
    const key = String(file.file_name || "");
    if (!groups.has(key)) groups.set(key, new Map());
    groups.get(key).set(String(file.fid || ""), file);
  }
  return Array.from(groups.values())
    .filter(group => group.size === 1)
    .map(group => group.values().next().value)
    .slice(0, 3);
}

// ---------- 123 云盘（免登录，母版实现移植） ----------
// 与母版的差异（我方 ref 铁律）：DownloadUrl 是带时效的签名地址，母版把它写进分集 ref——本版改为
// ref 只存 shareId+fid，resolve 时现列目录按 fid 取新鲜 DownloadUrl 再跟重定向；详情入桶前一律剥掉该字段。

const PAN123_HEADERS = {
  "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36",
  platform: "android", "app-version": "3", Referer: "https://www.123pan.cn/", Origin: "https://www.123pan.cn"
};

async function getPan123Videos(share) {
  const queue = [0], visited = new Set(), seen = new Set(), list = [];
  const stats = newCatalogStats(list);
  const dirPaths = new Map([["0", ""]]);
  while (queue.length) {
    const parent = queue.shift();
    if (visited.has(String(parent))) continue;
    visited.add(String(parent));
    let next = 0;
    for (let page = 1; ;) {
      const response = httpRaw("GET", "https://www.123684.com/b/api/share/get?" + toQuery({
        limit: 100, next, orderBy: "file_name", orderDirection: "asc", shareKey: share.shareId,
        SharePwd: share.passcode || "", ParentFileId: parent, Page: page
      }), { timeout: 10000, headers: PAN123_HEADERS });
      const json = typeof response.data === "string" ? JSON.parse(response.data) : response.data;
      if (Number(response.status || 200) >= 400 || !json || (json.code != null && Number(json.code) !== 0)) {
        throw new Error("123分享目录读取失败");
      }
      const data = json.data || {}, items = data.InfoList;
      if (!Array.isArray(items) || !items.length) break;
      let added = 0;
      for (const item of items) {
        if (seen.has(String(item.FileId))) continue;
        seen.add(String(item.FileId));
        added++;
        if (Number(item.Category) === 0) { stats.dirs++; queue.push(item.FileId); dirPaths.set(String(item.FileId), (dirPaths.get(String(parent)) || "") + "/" + item.FileName); }
        else {
          noteCatalogFile(stats, item.FileName);
          if (Number(item.Category) === 2) {
          const file = {
            fid: String(item.FileId), file_name: item.FileName, size: Number(item.Size || 0),
            shareId: share.shareId, passcode: share.passcode || "",
            group: dirPaths.get(String(parent)) || "",
            downloadUrl: pan123RawUrl(item.DownloadUrl || "")
          };
          if (SUBTITLE_EXT.test(item.FileName || "")) { file.isSubtitle = true; list.push(file); }
          else if (isVideoName(item.FileName)) list.push(file);
          }
        }
      }
      if (!added || String(data.Next) === "-1" || (data.Next == null && items.length < 100)) break;
      next = data.Next ?? 0;
    }
  }
  return list;
}

function pan123RawUrl(url) {
  // 剥缩略图参数成直链（判型线实测口径）：路径段 _24_24 与 query 的 cache_type/w/h/trade_key/type 逐项剥除，其余参数保留。
  let text = String(url || "");
  const hashAt = text.indexOf("#");
  if (hashAt >= 0) text = text.slice(0, hashAt);
  const qAt = text.indexOf("?");
  const pathPart = (qAt >= 0 ? text.slice(0, qAt) : text).split("_24_24").join("");
  if (qAt < 0) return pathPart;
  const kept = text.slice(qAt + 1).split("&").filter(part => {
    const name = part.split("=")[0];
    return !["cache_type", "w", "h", "trade_key", "type"].includes(name);
  });
  return kept.length ? pathPart + "?" + kept.join("&") : pathPart;
}

function pan123RedirectUrl(location, base) {
  if (/^https?:\/\//i.test(location)) return location;
  const match = base.match(/^(https?:)\/([^/]+)([^?#]*)/);
  if (!match) throw new Error("123重定向地址无效");
  if (location.startsWith("//")) return match[1] + location;
  if (location.startsWith("?")) return match[1] + "//" + match[2] + (match[3] || "/") + location;
  const path = location.startsWith("/") ? location : (match[3] || "/").replace(/[^/]*$/, "") + location;
  return match[1] + "//" + match[2] + path;
}

async function getPan123Resource(video) {
  // 单发取链，失败重试一次再报错（判型线实测：同文件并发兑付会被限流 403/50001，顺序单发正常）。
  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try { return await pan123ResourceOnce(video); } catch (e) { lastErr = e; }
  }
  throw lastErr || new Error("123直链获取失败");
}

async function pan123ResourceOnce(video) {
  // 每次 resolve 都现列目录取新鲜直链：ref 与详情缓存里不留任何 123 地址（直链绑签发出口 IP、约 7 天过期）。
  const fresh = await getPan123Videos({ shareId: video.shareId, passcode: video.passcode || "" });
  const current = fresh.find(item => !item.isSubtitle && String(item.fid) === String(video.fid));
  const raw = pan123RawUrl(current && current.downloadUrl);
  if (!/^https?:\/\//i.test(raw)) throw new Error("123分享未提供免登录地址");
  let url = raw;
  try {
    for (let index = 0; index < 5; index++) {
      const response = httpRaw("GET", url, undefined, {
        timeout: 10000, allow_redirects: false,
        headers: { "User-Agent": PAN123_HEADERS["User-Agent"], Referer: PAN123_HEADERS.Referer, Range: "bytes=0-0" }
      });
      const status = Number(response.status || 200);
      if (status >= 200 && status < 300) break;
      if (status < 300 || status >= 400) throw new Error("123直链读取失败");
      const headers = response.headers || {};
      const key = Object.keys(headers).find(name => name.toLowerCase() === "location");
      if (!key) break;
      url = pan123RedirectUrl(String(headers[key]), url);
    }
  } catch (_) { url = raw; }
  const headers = { "User-Agent": PAN123_HEADERS["User-Agent"], Referer: PAN123_HEADERS.Referer };
  return { url, headers, quality: "origin", description: "免登录 · 原画" };
}

// ---------- 移动云盘 139（免登录，母版实现移植） ----------
// 纯 JS AES-128-CBC＋自写 MD5，不用 BigInt；访客态 account 传空、无凭据。
// 与母版的差异：母版取链先给 presentUURL 预览链——本版调序为原画 dlFromOutLinkV3 优先、预览链兜底，避免「能播但只有一截」。

function yidongUtf8Encode(text) {
  const encoded = encodeURIComponent(text), bytes = [];
  for (let index = 0; index < encoded.length; index++) {
    if (encoded[index] === "%") {
      bytes.push(parseInt(encoded.slice(index + 1, index + 3), 16));
      index += 2;
    } else bytes.push(encoded.charCodeAt(index));
  }
  return new Uint8Array(bytes);
}

function yidongUtf8Decode(bytes) {
  return decodeURIComponent(Array.from(bytes, byte => "%" + byte.toString(16).padStart(2, "0")).join(""));
}

const YIDONG_BASE64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function yidongBase64Encode(bytes) {
  let text = "";
  for (let index = 0; index < bytes.length; index += 3) {
    const value = (bytes[index] << 16) | ((bytes[index + 1] || 0) << 8) | (bytes[index + 2] || 0);
    text += YIDONG_BASE64[(value >>> 18) & 63] + YIDONG_BASE64[(value >>> 12) & 63] +
      (index + 1 < bytes.length ? YIDONG_BASE64[(value >>> 6) & 63] : "=") +
      (index + 2 < bytes.length ? YIDONG_BASE64[value & 63] : "=");
  }
  return text;
}

function yidongBase64Decode(text) {
  const clean = String(text).replace(/\s/g, "");
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(clean) || clean.length % 4) throw new Error("移动网盘响应Base64无效");
  const bytes = [];
  for (let index = 0; index < clean.length; index += 4) {
    // 末组填充位 "=" 必须按 0 参与拼值：indexOf("=") 为 -1，直接拼会把整组字节污染成 255（母版原样带来的缺陷，真实响应带填充时解密必失败）。
    const third = clean[index + 2] === "=" ? 0 : YIDONG_BASE64.indexOf(clean[index + 2]);
    const fourth = clean[index + 3] === "=" ? 0 : YIDONG_BASE64.indexOf(clean[index + 3]);
    const value = (YIDONG_BASE64.indexOf(clean[index]) << 18) |
      (YIDONG_BASE64.indexOf(clean[index + 1]) << 12) |
      (third << 6) | fourth;
    bytes.push((value >>> 16) & 255);
    if (clean[index + 2] !== "=") bytes.push((value >>> 8) & 255);
    if (clean[index + 3] !== "=") bytes.push(value & 255);
  }
  return new Uint8Array(bytes);
}

function yidongMd5(text) {
  const bytes = Array.from(yidongUtf8Encode(String(text)));
  const length = bytes.length;
  bytes.push(128);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let index = 0; index < 8; index++) bytes.push(Math.floor((length * 8) / Math.pow(256, index)) & 255);
  const shifts = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21];
  let h0 = 0x67452301, h1 = 0xefcdab89, h2 = 0x98badcfe, h3 = 0x10325476;
  for (let offset = 0; offset < bytes.length; offset += 64) {
    const words = [];
    for (let index = 0; index < 16; index++) {
      const position = offset + index * 4;
      words.push(bytes[position] | (bytes[position + 1] << 8) | (bytes[position + 2] << 16) | (bytes[position + 3] << 24));
    }
    let a = h0, b = h1, c = h2, d = h3;
    for (let index = 0; index < 64; index++) {
      let f, g;
      if (index < 16) { f = (b & c) | (~b & d); g = index; }
      else if (index < 32) { f = (d & b) | (~d & c); g = (5 * index + 1) % 16; }
      else if (index < 48) { f = b ^ c ^ d; g = (3 * index + 5) % 16; }
      else { f = c ^ (b | ~d); g = (7 * index) % 16; }
      const sum = (a + f + Math.floor(Math.abs(Math.sin(index + 1)) * 4294967296) + words[g]) | 0;
      const shift = shifts[Math.floor(index / 16) * 4 + (index % 4)];
      const previousD = d;
      d = c; c = b;
      b = (b + ((sum << shift) | (sum >>> (32 - shift)))) | 0;
      a = previousD;
    }
    h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
  }
  return [h0, h1, h2, h3].map(word => [0, 8, 16, 24].map(shift =>
    ((word >>> shift) & 255).toString(16).padStart(2, "0")).join("")).join("");
}

function yidongGfMultiply(a, b) {
  let value = 0;
  while (b) {
    if (b & 1) value ^= a;
    a = ((a << 1) ^ (a & 128 ? 0x11b : 0)) & 255;
    b >>= 1;
  }
  return value;
}

const YIDONG_AES_TABLES = (() => {
  const sbox = [], inverse = [];
  for (let value = 0; value < 256; value++) {
    let inverseValue = 0;
    if (value) {
      inverseValue = 1;
      for (let index = 0; index < 254; index++) inverseValue = yidongGfMultiply(inverseValue, value);
    }
    let boxValue = inverseValue ^ 0x63;
    for (let shift = 1; shift <= 4; shift++) boxValue ^= ((inverseValue << shift) | (inverseValue >>> (8 - shift))) & 255;
    sbox[value] = boxValue;
    inverse[boxValue] = value;
  }
  const key = Array.from(yidongUtf8Encode("PVGDwmcvfs1uV3d1"));
  let rcon = 1;
  while (key.length < 176) {
    let word = key.slice(-4);
    if (key.length % 16 === 0) {
      word = [sbox[word[1]] ^ rcon, sbox[word[2]], sbox[word[3]], sbox[word[0]]];
      rcon = yidongGfMultiply(rcon, 2);
    }
    for (const value of word) key.push(key[key.length - 16] ^ value);
  }
  return { sbox, inverse, key };
})();

function yidongAesBlock(block, decrypt) {
  let state = Array.from(block);
  const { sbox, inverse, key } = YIDONG_AES_TABLES;
  const addKey = round => { state = state.map((value, index) => value ^ key[round * 16 + index]); };
  const substitute = table => { state = state.map(value => table[value]); };
  const shiftRows = reverse => {
    const before = state.slice();
    for (let row = 0; row < 4; row++) {
      for (let column = 0; column < 4; column++) {
        state[row + column * 4] = before[row + ((column + (reverse ? 4 - row : row)) % 4) * 4];
      }
    }
  };
  const mixColumns = reverse => {
    const factors = reverse ? [14, 11, 13, 9] : [2, 3, 1, 1];
    const before = state.slice();
    for (let column = 0; column < 4; column++) {
      for (let row = 0; row < 4; row++) {
        let value = 0;
        for (let index = 0; index < 4; index++) {
          value ^= yidongGfMultiply(before[column * 4 + index], factors[(index - row + 4) % 4]);
        }
        state[column * 4 + row] = value;
      }
    }
  };
  addKey(decrypt ? 10 : 0);
  for (let round = 1; round < 10; round++) {
    if (decrypt) { shiftRows(true); substitute(inverse); addKey(10 - round); mixColumns(true); }
    else { substitute(sbox); shiftRows(false); mixColumns(false); addKey(round); }
  }
  if (decrypt) { shiftRows(true); substitute(inverse); addKey(0); }
  else { substitute(sbox); shiftRows(false); addKey(10); }
  return state;
}

function yidongEncrypt(value) {
  const bytes = Array.from(yidongUtf8Encode(typeof value === "string" ? value : JSON.stringify(value)));
  const padding = 16 - (bytes.length % 16);
  for (let index = 0; index < padding; index++) bytes.push(padding);
  const iv = Array.from({ length: 16 }, () => Math.floor(Math.random() * 256));
  const output = iv.slice();
  let previous = iv;
  for (let offset = 0; offset < bytes.length; offset += 16) {
    previous = yidongAesBlock(bytes.slice(offset, offset + 16).map((value, index) => value ^ previous[index]), false);
    output.push(...previous);
  }
  return yidongBase64Encode(output);
}

function yidongDecrypt(value) {
  const bytes = Array.from(yidongBase64Decode(String(value)));
  if (bytes.length < 32 || bytes.length % 16) throw new Error("移动网盘返回的加密数据无效");
  const output = [];
  for (let offset = 16; offset < bytes.length; offset += 16) {
    output.push(...yidongAesBlock(bytes.slice(offset, offset + 16), true).map((byte, index) => byte ^ bytes[offset - 16 + index]));
  }
  const padding = output[output.length - 1];
  if (padding < 1 || padding > 16 || output.slice(-padding).some(byte => byte !== padding)) {
    throw new Error("移动网盘数据解密失败");
  }
  return yidongUtf8Decode(output.slice(0, -padding));
}

const YIDONG_API = "https://share-kd-njs.yun.139.com/yun-share/richlifeApp/devapp/IOutLink/";

// 设备身份自生成：母版 x-deviceinfo 里的设备 ID 是写死常量、所有移植件共用同一台「设备」，按设备限流会连带全网。
// 本版首次运行随机生成一台自己的（32 位小写 hex、与原格式同构）落 local 持久复用；其余字段是协议模板（版本号/渠道/UA 形态），不动。
let _yidongDeviceId = "";
async function yidongDeviceId() {
  if (/^[0-9a-f]{32}$/.test(_yidongDeviceId)) return _yidongDeviceId;
  try {
    const saved = storageGet("yidongDeviceId", "");
    if (/^[0-9a-f]{32}$/.test(String(saved || ""))) { _yidongDeviceId = String(saved); return _yidongDeviceId; }
  } catch (_) {}
  const hex = "0123456789abcdef";
  let id = "";
  for (let i = 0; i < 32; i++) id += hex.charAt(Math.floor(Math.random() * 16));
  // Math.random 熵有限：混入当前时间戳 hex 段错开批量同刻生成。
  id = Date.now().toString(16).slice(-8).padStart(8, "0") + id.slice(8);
  _yidongDeviceId = id;
  try { storageSet("yidongDeviceId", id); } catch (_) {}
  return id;
}

async function yidongHeaders(payload, signed) {
  const deviceId = await yidongDeviceId();
  const headers = {
    "User-Agent": UA,
    Accept: "application/json, text/plain, */*",
    "Content-Type": "application/json",
    Referer: "https://yun.139.com/shareweb/",
    "hcy-cool-flag": "1",
    "x-deviceinfo": "||3|12.27.0|chrome|131.0.0.0|" + deviceId + "||windows 10|1536X695|zh-CN|||"
  };
  if (!signed) return headers;
  const now = new Date(), pad = value => String(value).padStart(2, "0");
  const time = now.getFullYear() + "-" + pad(now.getMonth() + 1) + "-" + pad(now.getDate()) + " " +
    pad(now.getHours()) + ":" + pad(now.getMinutes()) + ":" + pad(now.getSeconds());
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  const nonce = Array.from({ length: 16 }, () => chars.charAt(Math.floor(Math.random() * chars.length))).join("");
  const body = encodeURIComponent(JSON.stringify(payload)).split("").sort().join("");
  const sign = yidongMd5(yidongMd5(yidongBase64Encode(yidongUtf8Encode(body))) + yidongMd5(time + ":" + nonce)).toUpperCase();
  Object.assign(headers, {
    "X-Requested-With": "XMLHttpRequest", "CMS-DEVICE": "default",
//‍​​‌‌​​​‌​​‌‌​​‌‌​​‌‌‌​​‌​​‌‌‌​​‌​​‌‌​‌‌‌​​‌‌​‌‌​​​‌‌​‌‌‌​​‌‌​​‌​​​‌‌​​​​​​‌‌​‌‌​‍
    "x-yun-channel-source": "10230043", "x-huawei-channelSrc": "10230043",
    "x-yun-svc-type": "1", "x-SvcType": "1", "x-m4c-caller": "PC", "x-m4c-src": "10002",
    "x-inner-ntwk": "2", "mcloud-route": "001", "mcloud-version": "12.27.0",
    "mcloud-channel": "1000101", "mcloud-client": "1001000021",
    "mcloud-sign": time + "," + nonce + "," + sign, "INNER-HCY-ROUTER-HTTPS": "1",
    "x-yun-module-type": "100", "x-yun-api-version": "v1", "x-yun-app-channel": "10230043",
    "x-yun-client-info": "||9|12.27.0|chrome|131.0.0.0|visitor||windows 10||zh-CN|||Y2hyb21l||"
  });
  return headers;
}

async function yidongRequest(path, payload, encrypted, signed) {
  const response = httpRaw("POST", YIDONG_API + path, encrypted ? yidongEncrypt(payload) : JSON.stringify(payload), {
    headers: await yidongHeaders(payload, signed), responseType: "text", timeout: 15000
  });
  const status = Number(response.status || 0);
  if (status >= 400) throw new Error("移动云盘接口 HTTP " + status);
  let data = response.data;
  if (typeof data === "string") {
    try { data = JSON.parse(data); } catch (_) {}
    if (path === "dlFromOutLinkV3" && /^https?:\/\//i.test(data)) return data;
    if (typeof data === "string") {
      try { data = JSON.parse(yidongDecrypt(data)); } catch (_) { throw new Error("移动云盘返回数据异常"); }
    }
  }
  if (!data || typeof data !== "object") throw new Error("移动云盘返回数据异常");
  const code = data.resultCode ?? data.code ?? data.mcsCode;
  if (code !== undefined && !["0", "0000", "200"].includes(String(code))) {
    throw new Error(data.desc || data.message || data.resultDesc || "移动云盘接口返回异常");
  }
  return data.data !== undefined ? data.data : data;
}

function yidongDownloadUrl(data) {
  if (typeof data === "string" && /^https?:\/\//i.test(data)) return data;
  const ext = data?.extInfo || {};
  const item = (Array.isArray(ext.item) ? ext.item : []).find(item => item.key === "cdnDownloadUrl" && item.value);
  return String(ext.cdnDownloadUrl || (item && item.value) ||
    data?.downloadURL || data?.downloadUrl || data?.redrUrl || data?.url || "").trim();
}

async function getYidongVideos(share) {
  const queue = [{ id: "root", path: "" }], visited = new Set(), seen = new Set(), list = [];
  const stats = newCatalogStats(list);
  while (queue.length) {
    const folder = queue.shift();
    if (visited.has(folder.id)) continue;
    visited.add(folder.id);
    const pages = new Set();
    for (let page = 1; ;) {
      const data = await yidongRequest("getOutLinkInfoV6", {
        getOutLinkInfoReq: {
          account: "", linkID: share.shareId, passwd: share.passcode || "",
          caSrt: 0, coSrt: 0, srtDr: 1, bNum: page, pCaID: folder.id, eNum: 200
        },
        commonAccountInfo: { account: "", accountType: 1 }
      }, true, false);
      const folders = Array.isArray(data.caLst) ? data.caLst : [];
      const files = Array.isArray(data.coLst) ? data.coLst : [];
      if (!Array.isArray(data.caLst) && !Array.isArray(data.coLst)) throw new Error("移动云盘分享目录读取失败");
      let added = 0;
      for (const item of [...folders, ...files]) {
        const key = item.caID ? "d:" + item.caID : "f:" + item.coID;
        if (!key || pages.has(key)) continue;
        pages.add(key);
        added++;
      }
      for (const item of folders) {
        if (item.caID) { stats.dirs++; queue.push({ id: String(item.caID), path: [folder.path, item.caName || item.catalogName || ""].filter(Boolean).join("/") }); }
      }
      for (const item of files) {
        const fid = String(item.coID || "");
        if (!fid || seen.has(fid)) continue;
        seen.add(fid);
        noteCatalogFile(stats, item.coName);
        const file = {
          fid, file_name: item.coName, size: Number(item.coSize || 0),
          shareId: share.shareId, passcode: share.passcode || "", path: item.path || ""
        };
        if (SUBTITLE_EXT.test(item.coName || "")) { file.isSubtitle = true; list.push(file); }
        else if (Number(item.coType) === 3 || isVideoName(item.coName)) list.push(file);
      }
      if (!added || folders.length + files.length < 200) break;
    }
  }
  return list;
}

async function getYidongResource(video) {
  let path = String(video.path || "").trim(), content = {};
  try {
    const data = await yidongRequest("getContentInfoFromOutLink", {
      getContentInfoFromOutLinkReq: { contentId: video.fid, linkID: video.shareId, account: "" },
      commonAccountInfo: { account: "", accountType: 1 }
    }, true, false);
    content = data.contentInfo || {};
  } catch (_) {
    if (!path) throw new Error("移动云盘文件信息获取失败");
  }
  const playHeaders = { "User-Agent": UA, Referer: "https://yun.139.com/" };
  if (!path) {
    const parent = content.parentCatalogId || content.parentCatalogID;
    const id = content.contentID || content.contentId;
    if (parent && id && String(id) === String(video.fid)) path = parent + "/" + id;
  }
  if (path) {
    const shapes = [
      { linkID: video.shareId, coIDLst: { items: [path] }, caIDLst: { items: [] } },
      { dlFromOutLinkReqV3: { linkID: video.shareId, account: "", coIDLst: { item: [path] } } }
    ];
    for (const payload of shapes) {
      try {
        const data = await yidongRequest("dlFromOutLinkV3", payload, true, true);
        const url = yidongDownloadUrl(data);
        if (/^https?:\/\//i.test(url)) return { url, headers: playHeaders, quality: "origin", description: "原画" };
      } catch (_) {}
    }
  }
  // 原画取不到才回落预览链（母版是预览优先，本版调序防「能播但只有一截」），并在描述里标明是预览。
  for (const key of ["presentUURL", "presentHURL", "presentURL", "presentLURL"]) {
    const url = content[key];
    if (typeof url === "string" && /^https?:\/\//i.test(url)) {
      return { url, headers: playHeaders, quality: "preview", description: "预览" };
    }
  }
  throw new Error("移动云盘直链获取失败");
}

// ---------- 详情 ----------

// 判型证据链第一段：入口标注 → 详情页站方分类。详情页 .video-info-aux 首个 tag-link（/vodtype/<tid>.html）即帖子自属分类：
// tid 1 电影 → "movie"；tid 2 剧集 → "tv"；其余分类（动漫/综艺/短剧/音乐等）不作数返回 ""，交由全帖文件证据定夺。
function postKindOf(html, entryMediaType) {
  if (entryMediaType === "movie") return "movie";
  const h = String(html || "");
  const at = h.indexOf("video-info-header");
  const seg = at >= 0 ? h.slice(at, at + 4000) : "";
  const m = seg.match(/\/vodtype\/(\d+)\.html/);
  const tid = m ? m[1] : "";
  if (tid === "1") return "movie";
  if (tid === "2") return "tv";
  return "";
}

async function siteDetail(params, context) {
  const site = await resolveSite(context);
  const ref = params.ref || {};
  const vid = String(ref.vid || String(params.itemId || "").replace(/^wogg-/, ""));
  const path = ref.path && ref.path.startsWith("/") ? ref.path : "/voddetail/" + vid + ".html";
  const { html } = await fetchSitePage(context, path);
  let title = "";
  for (const sel of [".module-info-heading h1", ".page-title", ".video-info-header h1"]) { title = ph(html, sel + "&&Text").trim(); if (title) break; }
  if (!title) title = ph(html, "title&&Text").split("剧情介绍")[0].split("详情介绍")[0].trim() || (SITE_NAME + "-" + vid);
  let posterRaw = "";
  for (const sel of [".module-info-poster img", ".video-cover img", ".module-item-cover img"]) {
    posterRaw = ph(html, sel + "&&data-original") || ph(html, sel + "&&data-src") || ph(html, sel + "&&src") || "";
    if (posterRaw) break;
  }
  let desc = "";
  for (const sel of [".module-info-introduction-content", ".module-info-introduction", ".sqjj_a", ".video-info-content"]) { desc = ph(html, sel + "&&Text").trim(); if (desc) break; }
  // 站方「暂无简介」类占位不是简介、更不是错误：归一为空，不进 vod_content、不当错误文案报
  if (/^(暂无|无)(简介|介绍|内容|描述)?[。…\.]*$/.test(desc)) desc = "";
  let shareText = "";
  try {
    const dc = pdfa(html, ".down-card") || [];
    if (dc.length) shareText = dc.map(el => String(el)).join("\n");
  } catch (_) {}
  if (!shareText) shareText = html;
  let shares = extractShares(shareText);
  // down-card 段提不到分享就回退整页再提：pdfa 无命中时回值形态不可靠
  // （可能回非空污染 shareText 挡住整页回退），真机《异影降临：深渊收割》
  // 详情页有夸克+百度分享却报未发现，即此坑。整页提取已实证可提全。
  if (!shares.length && shareText !== html) shares = extractShares(html);
  const notes = [];
  const byProvider = new Map();
  const subsByProvider = new Map();
  const jobs = shares.map(share => (async () => {
    const needCookie = share.provider === "quark" && !quarkCookie() ? "未填夸克 Cookie（插件源变量 quark_cookie），夸克线路暂不能读取目录" : share.provider === "115" && !cookieOf("115") ? "未填 115 Cookie（插件源变量 pan115_cookie），115 线路暂不能读取目录" : share.provider === "baidu" && !cookieOf("baidu") ? "未填百度 Cookie（插件源变量 baidu_cookie），百度线路暂不能读取目录" : "";
    if (needCookie) { if (!notes.includes(needCookie)) notes.push(needCookie); return; }
    try {
      const list = await getCatalog(context, share);
      if (!byProvider.has(share.provider)) byProvider.set(share.provider, new Map());
      const bucket = byProvider.get(share.provider);
      if (!subsByProvider.has(share.provider)) subsByProvider.set(share.provider, new Map());
      const subBucket = subsByProvider.get(share.provider);
      for (const v of list) {
        if (v.isSubtitle) { if (!subBucket.has(String(v.fid))) subBucket.set(String(v.fid), v); continue; }
        let vv = v;
        if (share.provider === "123" && vv.downloadUrl) { vv = Object.assign({}, vv); delete vv.downloadUrl; }
        if (bucket.has(String(vv.fid))) continue;
        bucket.set(String(vv.fid), vv);
      }
      if (!list.length && share.provider === "123" && share.passcode) notes.push("123网盘带提取码分享暂不支持读取（站方接口对带码分享回空目录），请改用无提取码的 123 分享");
      else if (!list.some(v => !v.isSubtitle)) notes.push(noVideoNote(share.provider, list));
    } catch (e) {
      notes.push(PROVIDER_NAMES[share.provider] + " 目录读取失败：" + (e.message || e));
    }
  })());
  await Promise.all(jobs);
  // 判型证据链：入口标注/详情页站方分类先定；仍无结论时看全帖文件证据——任一分享含真集号文件才按剧集，全无集号信号默认电影（电影型编号兜底禁用，根除同片多版本被编成「第0X集」）。
  let kind = postKindOf(html, ref.mediaType);
  if (!kind) {
    let anyEp = false;
    for (const bucket of byProvider.values()) { for (const v of bucket.values()) { if (episodeIdentity(v.file_name).episode !== undefined) { anyEp = true; break; } } if (anyEp) break; }
    kind = anyEp ? "tv" : "movie";
  }
  const isMoviePost = kind === "movie";
  const sources = [];
  // 匹配档位：按 PROVIDER_ORDER 只展开前 N 家有货网盘，其余在 summary 里提示（目录照常全拉，只截详情展开）。
  const limit = matchLimit(context);
  const keptProviders = PROVIDER_ORDER.filter(p => { const b = byProvider.get(p); return b && b.size; }).slice(0, limit);
  const droppedProviders = PROVIDER_ORDER.filter(p => { const b = byProvider.get(p); return b && b.size; }).filter(p => !keptProviders.includes(p));
  for (const provider of keptProviders) {
    const bucket = byProvider.get(provider);
    if (!bucket || !bucket.size) continue;
    const files = Array.from(bucket.values());
    const subList = subsByProvider.has(provider) ? Array.from(subsByProvider.get(provider).values()) : [];
    sources.push({
      id: provider, name: PROVIDER_NAMES[provider],
      episodes: buildEpisodes(files, title, isMoviePost).map(e => {
        const ref = Object.assign({ provider }, e.v);
        // 候选连同各自的分享上下文（shareId/share_fid_token/pdir_fid/stoken）一并带走：只带 fid 会让 resolve 套用链首的分享参数，跨分享候选必败、错令牌也过不了 fid_token 校验
        if (e.cands.length > 1) ref.alts = e.cands.slice(1).map(v => Object.assign({ provider }, v));
        if (e.mode) ref.mode = e.mode;
        if (subList.length) { const matchedSubs = matchSubtitles(e.v, subList); if (matchedSubs.length) ref.subtitleCount = matchedSubs.length; }
        return { id: provider + "-" + e.v.fid, name: e.name, ref };
      })
    });
  }
  if (droppedProviders.length) notes.push("匹配档位仅展开前 " + limit + " 家有货网盘，其余（" + droppedProviders.map(p => PROVIDER_NAMES[p]).join("、") + "）未展开，映匣版固定均衡档位");
  const diagParts = [];
  diagParts.push(shares.length ? `已发现 ${shares.length} 个网盘分享链接` : "站内暂无网盘分享链接（非插件故障，换一部或稍后再试）");
  for (const n of notes) if (!diagParts.includes(n)) diagParts.push(n);
  // vod_content 诊断在前、简介截断在后：无可播线路时壳把详情正文当报错正文看，
  // 简介排前面会被误认成「插件错误塞简介全文」（真机 v0.0.4 仍报此问题）。
  const summaryParts = [];
  for (const d of diagParts) summaryParts.push(d);
  if (desc) summaryParts.push(desc.length > 500 ? desc.slice(0, 500) + "…" : desc);
  const out = { id: "wogg-" + vid, title, sources, summary: summaryParts.join("\n"), diag: diagParts.join("\n"), mediaType: ref.mediaType || "tv" };
  const poster = picOf(posterRaw, site);
  if (poster) out.poster = poster;
  return out;
}

// ---------- 取链 ----------

async function resolveUc(ref) {
  let v = ref;
  const download = async video => {
    const data = await ucApi("file/download?pr=UCBrowser&fr=pc", { fids: [video.fid], fids_token: [video.share_fid_token], pwd_id: video.shareId, stoken: video.stoken, speedup_session: "" });
    const arr = Array.isArray(data) ? data : [data];
    return arr.find(x => x && String(x.fid) === String(video.fid)) || (arr.length === 1 && arr[0] && !arr[0].fid ? arr[0] : null);
  };
  let item = null;
  if (v.stoken && v.share_fid_token) { try { item = await download(v); } catch (_) {} }
  if (!item || !item.download_url) {
    const list = await ucCatalog({ provider: "uc", shareId: v.shareId, passcode: v.passcode || "", url: SHARE_ROOTS.uc + v.shareId });
    const fresh = list.find(x => String(x.fid) === String(v.fid));
    if (!fresh) throw new Error("UC 分享文件已失效，请重新打开详情");
    item = await download(fresh);
  }
  if (!item || !/^https?:\/\//i.test(item.download_url || "")) throw new Error("UC 免登下载地址获取失败");
  const url = item.download_url;
  return { url, headers: { "User-Agent": UC_UA, Referer: url + "\\", "Accept-Encoding": "identity" }, type: "direct", format: /\.m3u8(\?|$)/i.test(url) ? "hls" : "file" };
}

const CN_SEASON_NUM = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
function cnSeasonNum(s) {
  if (!s) return 0;
  if (s === "十") return 10;
  if (s.length === 2 && s[0] === "十") return 10 + (CN_SEASON_NUM[s[1]] || 0);
  if (s.length === 2 && s[1] === "十") return (CN_SEASON_NUM[s[0]] || 0) * 10;
  return CN_SEASON_NUM[s] || 0;
}
function seasonOfText(text) {
  const t = String(text || "");
  let m = t.match(/第\s*(\d{1,2})\s*季/);
  if (m) return Number(m[1]);
  m = t.match(/第\s*([一二三四五六七八九十]{1,2})\s*季/);
  if (m) return cnSeasonNum(m[1]);
  m = t.match(/season\s*(\d{1,2})(?!\d)/i);
  if (m) return Number(m[1]);
  m = t.match(/(?:^|[^a-z0-9])s(\d{1,2})(?![0-9a-z])/i);
  if (m) return Number(m[1]);
  return 0;
}
// 季号先看文件名，没有再看所在文件夹名（合集包常按季分文件夹、文件名只有集号）
function seasonOfFile(v) {
  const fromName = seasonOfText(String(v.file_name || "").replace(/\.[a-z0-9]{2,5}$/i, ""));
  if (fromName) return fromName;
  const segs = String(v.group || "").split("/").filter(Boolean);
  for (let i = segs.length - 1; i >= 0; i--) { const s = seasonOfText(segs[i]); if (s) return s; }
  return 0;
}
const NON_EPISODE_RE = /预告|花絮|样片|宣传片|片花|trailer|teaser|sample|preview/i;
const CHAIN_MAX = 4;
// 候选链排序骨架：画质从高到低，同画质比体积（大者优先），再按文件名兜底。
function chainSortRows(a, b) {
  if (a.q.rank !== b.q.rank) return b.q.rank - a.q.rank;
  const sa = Number(a.v.size || 0), sb = Number(b.v.size || 0);
  if (sa !== sb) return sb - sa;
  return String(a.v.file_name).localeCompare(String(b.v.file_name), "zh-CN", { numeric: true });
}
// 无集号文件判「同片多版本」用的词干：剥掉画质/编码/发行标记后比对，不同影片不互为候选。
function versionStem(fileName) {
  return String(fileName || "").replace(/\.[a-z0-9]{2,5}$/i, "").toLowerCase()
    .replace(/(2160p|1440p|1080p|720p|480p|360p|4k|2k|uhd|fhd|web[- ]?dl|blu[- ]?ray|bdrip|hdrip|webrip|remux|hdr10\+|hdr10|hdr|hd|sd|x264|x265|h\.?264|h\.?265|hevc|avc|aac|ac3|dts|truehd|atmos|dv|10bit|8bit|国语|粤语|台语|英语|原声|中字|双语|字幕|杜比|全景声|高码率|正式版|流媒体|未删减|加长版)/g, "")
    .replace(/[^a-z0-9一-鿿]+/g, "");
}
// 电影版本名：复合标签「画质 → DV/HDR → 来源（蓝光/WEB/AMZN/iTunes/HDTV） → 特殊帧率 → 体积」，只取文件名里实际存在且能区分的属性；
// precise=true 时体积给两位小数（同名消歧用）；无任何标记时回退原名。
function versionTags(fileName) {
  const n = String(fileName || "");
  const tags = [];
  const q = qualityOf(n);
  if (q.label) tags.push(q.label);
  else if (/(^|[^a-z0-9])hd(?![a-z0-9])|高清/i.test(n)) tags.push("HD");
  const dv = /dolby[ ._-]?vision|杜比视界|(^|[^a-z0-9])dv(?![a-z0-9])/i.test(n);
  const hdr = /hdr10\+|hdr10|(^|[^a-z0-9])hdr(?![a-z0-9])|hlg/i.test(n);
  if (dv) tags.push("DV"); else if (hdr) tags.push("HDR");
  let src = "";
  if (/blu[- ]?ray|bdrip|remux|蓝光|原盘/i.test(n)) src = "蓝光";
  else if (/amzn|amazon/i.test(n)) src = "AMZN";
  else if (/itunes/i.test(n)) src = "iTunes";
  else if (/web[- .]?dl|webrip|(^|[^a-z0-9])web(?![a-z0-9])/i.test(n)) src = "WEB";
  else if (/hdtv/i.test(n)) src = "HDTV";
  if (src) tags.push(src);
  const fps = n.match(/(\d{2,3})\s*fps/i);
  if (fps && Number(fps[1]) >= 48) tags.push(fps[1] + "fps");
  return tags;
}
// 文件所在文件夹名：夸克/UC 的 group 是文件夹路径；百度的 path 是含文件名的全路径，末段与文件名相同则去掉。
function folderOfFile(v) {
  const p = String((v && (v.group || v.path)) || "").replace(/\/+$/, "");
  if (!p) return "";
  const segs = p.split("/").filter(Boolean);
  if (segs.length && segs[segs.length - 1] === String((v && v.file_name) || "")) segs.pop();
  return segs.length ? segs[segs.length - 1] : "";
}
// 复合标签按槽位合并：画质/DV-HDR/来源/帧率四槽，本名已有槽位不被继承值覆盖，缺槽才用继承值补。
function mergeVersionTags(own, inh) {
  const slot = arr => ({
    q: arr.find(t => /^(4K|2K|1080p|720p|480p|360p|HD)$/.test(t)) || "",
    dh: arr.find(t => t === "DV" || t === "HDR") || "",
    src: arr.find(t => ["蓝光", "AMZN", "iTunes", "WEB", "HDTV"].includes(t)) || "",
    fps: arr.find(t => /fps$/.test(t)) || ""
  });
  const a = slot(own), b = slot(inh);
  return [a.q || b.q, a.dh || b.dh, a.src || b.src, a.fps || b.fps].filter(Boolean);
}
// fallbackText：本名缺属性时的继承来源（文件夹名、详情标题/标注），只补缺槽、不覆盖本名已有属性。
function versionName(v, precise, fallbackText) {
  let tags = versionTags(v.file_name);
  if (fallbackText) { const inh = versionTags(fallbackText); if (inh.length) tags = mergeVersionTags(tags, inh); }
  const b = Number(v.size || 0);
  if (b > 0) tags.push(precise ? (b >= 1073741824 ? (b / 1073741824).toFixed(2) + "GB" : Math.max(1, Math.round(b / 1048576)) + "MB") : fmtSize(b));
  if (!tags.length) return String(v.file_name || "视频").replace(/\.[a-z0-9]{2,5}$/i, "");
  return tags.join(" · ");
}
// 分集构造：同季同集多版本合并显示一条，但被合并版本不丢——按画质降序编成候选链（封顶 CHAIN_MAX）挂在条目上，
// resolve 时链首取链失败自动顺延下一候选。标题点名某季且分享是多季合集包时只留该季；
// 无集号文件（电影型）单条原样、多条自然序编号兜底，呈现同旧版，但每条同样挂同片候选链。
function buLabelOf(fileName) {
  const m = String(fileName || "").match(/第\s*([一二三四五六七八九十]{1,3}|\d{1,3})\s*部/);
  return m ? "第" + m[1] + "部" : "";
}
function buildEpisodes(files, titleHint, isMovie) {
  const targetSeason = seasonOfText(titleHint);
  const rows = (files || []).map(v => {
    const id = episodeIdentity(v.file_name);
    const hasEp = id.episode !== undefined;
    return { v, ep: hasEp ? id.episode : 0, season: hasEp ? (seasonOfFile(v) || id.season || 1) : 0, part: partOf(v.file_name), q: qualityOf(v.file_name), hasEp };
  });
  const numbered = rows.filter(r => r.hasEp);
  const plain = rows.filter(r => !r.hasEp && !NON_EPISODE_RE.test(String(r.v.file_name || "")));
  let kept = numbered;
  if (targetSeason && numbered.some(r => r.season === targetSeason) && numbered.some(r => r.season !== targetSeason)) kept = numbered.filter(r => r.season === targetSeason);
  const groups = new Map();
  for (const r of kept) {
    const key = r.season + "|" + r.ep + "|" + r.part;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(r);
  }
  const merged = Array.from(groups.values()).map(g => {
    const chain = g.slice().sort(chainSortRows).slice(0, CHAIN_MAX);
    return { head: chain[0], chain, season: chain[0].season, ep: chain[0].ep, part: chain[0].part };
  }).sort((a, b) => a.season - b.season || a.ep - b.ep || a.part - b.part || String(a.head.v.file_name).localeCompare(String(b.head.v.file_name), "zh-CN", { numeric: true }));
  const multiSeason = new Set(merged.map(r => r.season)).size > 1;
  const out = merged.map(m => {
    let name = formatVideoName(m.head.v.file_name, m.head.v.size);
    if (multiSeason) name = "第" + m.head.season + "季 · " + name;
    if (m.head.part) name += " · CD" + m.head.part;
    return { v: m.head.v, name, cands: m.chain.map(r => r.v), mode: "q" };
  });
  const byName = (a, b) => String(a.v.file_name).localeCompare(String(b.v.file_name), "zh-CN", { numeric: true });
  // 同片多版本聚类：分片号与词干（剥画质/编码/发行/版本属性后的片名）都相同的文件互为版本——永远按版本呈现（复合版本名＋候选链），绝不编号成集。
  // 判型证据不足（入口没带 mediaType 等）时按电影处理：同片多文件、无任何集号信号即命中聚类；编号兜底只留给词干各异的多文件（确像剧集无号集）。
  const clusters = new Map();
  for (const r of plain) {
    const key = r.part + "|" + versionStem(r.v.file_name);
    if (!clusters.has(key)) clusters.set(key, []);
    clusters.get(key).push(r);
  }
  const versionGroups = [], singleRows = [];
  for (const g of clusters.values()) { if (g.length > 1) versionGroups.push(g); else singleRows.push(g[0]); }
  // 版本名缺属性时的继承链：文件夹名 → 详情标题/标注（只补缺槽，见 versionName）。
  const fbText = v => (folderOfFile(v) + " " + (titleHint || "")).trim();
  const emitVersions = rows => {
    const ordered = rows.slice().sort(chainSortRows);
    const usedNames = new Set();
    ordered.slice(0, 3).forEach((s, idx) => {
      const cands = [s].concat(ordered.filter(x => x !== s)).slice(0, CHAIN_MAX).map(x => x.v);
      let name = versionName(s.v, undefined, fbText(s.v));
      if (s.part) name += " · CD" + s.part;
      if (usedNames.has(name)) { const n2 = versionName(s.v, true, fbText(s.v)) + (s.part ? " · CD" + s.part : ""); if (n2 !== name && !usedNames.has(n2)) name = n2; }
      if (usedNames.has(name)) name += " · 版本" + (idx + 1);
      usedNames.add(name);
      out.push({ v: s.v, name, cands, mode: "self" });
    });
  };
  // 电影池（isMovie 时）：全部无集号文件合池，不再按聚类分别留 3、单例也不直出——
  // 同版本（同部号＋同词干＋同属性签名）并成一条候选链，全池按画质降序、同画质体积降序只显示前 3 条，
  // 溢出条目的文件顺次挂到末位显示条目的链尾（CHAIN_MAX 封顶）。池内有多个「第X部」时条目名加部号前缀，
  // 续集与前作打包分享时两条同画质才分得开（且绝不并进同一条链顺延播错片）。CD 分片是同一文件的分段、不算版本，照旧逐条列出。
  const emitMoviePool = () => {
    const all = [];
    for (const g of versionGroups) for (const r of g) all.push(r);
    for (const r of singleRows) all.push(r);
    const partRows = all.filter(r => r.part > 0).sort(byName);
    const mainRows = all.filter(r => !(r.part > 0));
    const multiPart = new Set(mainRows.map(r => buLabelOf(r.v.file_name)).filter(Boolean)).size > 1;
    const byKey = new Map();
    for (const r of mainRows) {
      const key = buLabelOf(r.v.file_name) + "|" + versionStem(r.v.file_name) + "|" + versionTags(r.v.file_name).join("|");
      if (!byKey.has(key)) byKey.set(key, []);
      byKey.get(key).push(r);
    }
    const entries = Array.from(byKey.values()).map(g => {
      const chain = g.slice().sort(chainSortRows);
      return { head: chain[0], chain };
    }).sort((a, b) => chainSortRows(a.head, b.head));
    const shown = entries.slice(0, 3);
    const overflow = entries.slice(3);
    // 候选链：本条同版本在前，同「部」其余文件按画质降序续上（同片不同画质互为兜底，同 emitVersions 口径）；
    // 无同组显示条目的溢出文件（如打包附赠的前作）挂末位条目链尾，不丢文件。
    const groupRows = lab => mainRows.filter(r => buLabelOf(r.v.file_name) === lab).sort(chainSortRows);
    const usedNames = new Set();
    shown.forEach((e, idx) => {
      const lab = buLabelOf(e.head.v.file_name);
      let cands = e.chain.slice();
      for (const r of groupRows(lab)) if (!cands.includes(r)) cands.push(r);
      if (idx === shown.length - 1) for (const o of overflow) for (const r of o.chain) if (!cands.includes(r)) cands.push(r);
      cands = cands.slice(0, CHAIN_MAX);
      const pre = multiPart && lab ? lab + " · " : "";
      let name = pre + versionName(e.head.v, undefined, fbText(e.head.v));
      if (usedNames.has(name)) { const n2 = pre + versionName(e.head.v, true, fbText(e.head.v)); if (n2 !== name && !usedNames.has(n2)) name = n2; }
      if (usedNames.has(name)) name += " · 版本" + (idx + 1);
      usedNames.add(name);
      out.push({ v: e.head.v, name, cands: cands.map(r => r.v), mode: "self" });
    });
    for (const r of partRows) { const name = versionName(r.v, undefined, fbText(r.v)) + " · CD" + r.part; out.push({ v: r.v, name, cands: [r.v], mode: "q" }); }
  };
  if (!out.length) {
    if (isMovie) {
      emitMoviePool();
    } else if (singleRows.length === 1 && !versionGroups.length) {
      for (const g of versionGroups) emitVersions(g);
      out.push({ v: singleRows[0].v, name: formatVideoName(singleRows[0].v.file_name, singleRows[0].v.size), cands: [singleRows[0].v], mode: "q" });
    } else if (singleRows.length > 1) {
      for (const g of versionGroups) emitVersions(g);
      // 编号兜底：仅限词干各异、确像剧集无号集的多文件；同片版本已在上面按版本呈现，不会走到这里
      singleRows.slice().sort(byName).forEach((r, i) => {
        const parts = ["第" + String(i + 1).padStart(2, "0") + "集"];
        const q = qualityOf(r.v.file_name), s = fmtSize(r.v.size);
        if (q.label) parts.push(q.label);
        if (s) parts.push(s);
        const sibs = plain.filter(p => p !== r && p.part === r.part && versionStem(p.v.file_name) === versionStem(r.v.file_name)).sort(chainSortRows).map(p => p.v);
        out.push({ v: r.v, name: parts.join(" · "), cands: [r.v].concat(sibs).slice(0, CHAIN_MAX), mode: "self" });
      });
    } else if (singleRows.length === 1) {
      for (const g of versionGroups) emitVersions(g);
      out.push({ v: singleRows[0].v, name: formatVideoName(singleRows[0].v.file_name, singleRows[0].v.size), cands: [singleRows[0].v], mode: "q" });
    } else {
      for (const g of versionGroups) emitVersions(g);
    }
  } else if (plain.length) {
    for (const g of versionGroups) emitVersions(g);
    for (const r of singleRows.slice().sort(byName)) out.push({ v: r.v, name: String(r.v.file_name || "").replace(/\.[a-z0-9]{2,5}$/i, ""), cands: [r.v], mode: "q" });
  }
  return out;
}
// ---------- 候选链：失败记忆与排序 ----------
// 每个 fid 的最近成败记 local 缓存（TTL 约 6 小时）。排序铁律：画质从高到低是骨架，
// 失败记忆只在同一画质内微调先后（成功过的靠前、刚失败的靠后），低画质永不靠记忆越位到高画质前面。
const FIDSTAT_TTL = 21600;
function fidStatKey(provider, cand) { return "fidstat:" + provider + ":" + (cand.shareId || "") + ":" + cand.fid; }
async function readFidStat(provider, cand) {
  try { const s = cacheGet(fidStatKey(provider, cand), null); return s && typeof s === "object" ? s : null; } catch (_) { return null; }
}
async function markFidStat(provider, cand, ok) {
  try { cacheSet(fidStatKey(provider, cand), { ok: ok ? 1 : 0, t: Date.now() }, { ttl: FIDSTAT_TTL }); } catch (_) {}
}
async function orderChainForResolve(provider, cands, mode) {
  if (!Array.isArray(cands)) cands = (cands && typeof cands === "object" && cands.fid != null && cands.fid !== "") ? [cands] : [];
  const list = cands.filter(c => c && c.fid != null && c.fid !== "");
  if (list.length <= 1) return list;
  const stats = await Promise.all(list.map(c => readFidStat(provider, c)));
  if (mode === "self") {
    // 电影条目：链首是用户亲点的版本，仅当它留有新鲜失败记录时才沉到链尾
    if (stats[0] && !stats[0].ok) return list.slice(1).concat(list[0]);
    return list;
  }
  const score = i => { const s = stats[i]; return s ? (s.ok ? 0 : 2) : 1; };
  return list.map((c, i) => ({ c, i, rank: qualityOf(c.file_name).rank, sc: score(i), size: Number(c.size || 0) }))
    .sort((a, b) => b.rank - a.rank || a.sc - b.sc || b.size - a.size || a.i - b.i)
    .map(d => d.c);
}

// ---------- 转存清理 ----------
// 本模块只有夸克会把分享文件转存进自己网盘（百度/UC/115 均为分享直拉、不落盘）。
// 转存统一落专用文件夹「临时转存」（旧版 ftv-cache 一并认领）；自动清理与手动清除都只动这两个文件夹内的文件，文件夹外一律不碰。
// 删除后文件先进夸克回收站：回收站清空需账号安全验证，模块不存这类密码、也不代清，回执里如实注明。
const TRANSFER_FOLDER_NAMES = ["临时转存", "ftv-cache"];
//‍​​‌‌​​​‌​​‌‌​​‌‌​​‌‌‌​​‌​​‌‌‌​​‌​​‌‌​‌‌‌​​‌‌​‌‌​​​‌‌​‌‌‌​​‌‌​​‌​​​‌‌​​​​​​‌‌​‌‌​‍
async function quarkRootList(cookie) {
  const q = "pr=ucpro&fr=pc&uc_param_str=";
  const { json, headers } = await httpJson("GET", "https://drive-pc.quark.cn/1/clouddrive/file/sort?" + q + "&pdir_fid=0&_page=1&_size=100&_fetch_total=1&_fetch_sub_dirs=0&_sort=file_type:asc,updated_at:desc&fetch_all_file=1&fetch_risk_file_name=1", null, quarkHeaders(cookie));
  await syncQuarkCookie(headers, cookie);
  return (json && json.data && json.data.list) || [];
}
async function quarkFolderFiles(cookie, folderFid) {
  const q = "pr=ucpro&fr=pc&uc_param_str=";
  const out = [];
  for (let page = 1; page <= 10; page++) {
    const { json, headers } = await httpJson("GET", "https://drive-pc.quark.cn/1/clouddrive/file/sort?" + q + "&pdir_fid=" + encodeURIComponent(String(folderFid)) + "&_page=" + page + "&_size=200&_fetch_total=1&_fetch_sub_dirs=0&_sort=file_type:asc,created_at:asc&fetch_all_file=1&fetch_risk_file_name=1", null, quarkHeaders(cookie));
    await syncQuarkCookie(headers, cookie);
    const list = (json && json.data && json.data.list) || [];
    for (const it of list) out.push(it);
    const total = json && json.metadata && json.metadata._total;
    if (!list.length || (total != null && out.length >= Number(total))) break;
  }
  return out;
}
async function quarkDeleteFids(cookie, fids) {
  let done = 0;
  for (let i = 0; i < fids.length; i += 100) {
    const batch = fids.slice(i, i + 100).map(String);
    const { json, headers } = await httpJson("POST", "https://drive-pc.quark.cn/1/clouddrive/file/delete?pr=ucpro&fr=pc&uc_param_str=", { action_type: 2, filelist: batch, exclude_fids: [] }, quarkHeaders(cookie));
    await syncQuarkCookie(headers, cookie);
    if (!json || (json.code != null && Number(json.code) !== 0) || (json.status != null && Number(json.status) !== 200)) throw new Error("夸克删除失败" + (json && json.code != null ? "（code=" + json.code + "）" : ""));
    done += batch.length;
  }
  return done;
}
// 清理转存：manual=true 为手动全清（忽略开关与节流、文件夹内全删）；否则自动模式（配置 auto_clean 未显式填 on、或 6 小时内已扫过则跳过，只删转存超过 24 小时的文件、子文件夹保留；自动清理默认关）
async function cleanTransfers(context, manual) {
  const stat = { folders: [], total: 0, deleted: 0, kept: 0, skipped: "" };
  if (!manual) {
    if (true) { stat.skipped = "off"; return stat; } // 映匣无模块配置项，自动清理固定关（与 Hamo 默认一致）
    try { if (cacheGet("tsweep:quark", "")) { stat.skipped = "throttle"; return stat; } cacheSet("tsweep:quark", "1", { ttl: 21600 }); } catch (_) {}
  }
  const cookie = quarkCookie();
  if (!cookie) { stat.skipped = "no-cookie"; return stat; }
  const root = await quarkRootList(cookie);
  const folders = root.filter(x => x && x.dir && TRANSFER_FOLDER_NAMES.includes(String(x.file_name)));
  const cutoff = Date.now() - 86400000;
  for (const folder of folders) {
    const files = await quarkFolderFiles(cookie, folder.fid);
    const doomed = [], keptHere = [];
    for (const it of files) {
      if (it.dir) { if (manual) doomed.push(it); else keptHere.push(it); continue; }
      const ts = Number(it.created_at || it.updated_at || 0);
      if (manual || (ts > 0 && ts < cutoff)) doomed.push(it); else keptHere.push(it);
    }
    stat.folders.push({ name: String(folder.file_name), total: files.length, deleted: doomed.length, kept: keptHere.length });
    stat.total += files.length; stat.kept += keptHere.length;
    if (doomed.length) stat.deleted += await quarkDeleteFids(cookie, doomed.map(it => it.fid));
  }
  return stat;
}
async function autoCleanTransfers(context) { try { await cleanTransfers(context, false); } catch (_) {} }

async function quarkFolderFid(cookie) {
  const q = "pr=ucpro&fr=pc&uc_param_str=";
  const { json, headers } = await httpJson("GET", "https://drive-pc.quark.cn/1/clouddrive/file/sort?" + q + "&pdir_fid=0&_page=1&_size=50&_fetch_total=1&_fetch_sub_dirs=0&_sort=file_type:asc,updated_at:desc&fetch_all_file=1&fetch_risk_file_name=1", null, quarkHeaders(cookie));
  await syncQuarkCookie(headers, cookie);
  const list = (json && json.data && json.data.list) || [];
  const folder = list.find(x => x.dir && x.file_name === "临时转存") || list.find(x => x.dir && x.file_name === "ftv-cache");
  if (folder) return folder.fid;
  const created = await httpJson("POST", "https://drive-pc.quark.cn/1/clouddrive/file?" + q, { pdir_fid: "0", file_name: "临时转存", dir_path: "", dir_init_lock: false }, quarkHeaders(cookie));
  await syncQuarkCookie(created.headers, cookie);
  if (created.json && created.json.status === 200 && created.json.code === 0 && created.json.data) return created.json.data.fid;
  return "0";
}
async function quarkSave(ref, cookie) {
  const toFid = await quarkFolderFid(cookie);
  if (!toFid || toFid === "0") throw new Error("夸克缓存文件夹创建失败");
  const base = "https://drive-h.quark.cn/1/clouddrive/";
  const q = "pr=ucpro&fr=pc&uc_param_str=";
  let stoken = ref.stoken || "";
  if (!stoken) stoken = await quarkToken(ref.shareId, ref.passcode, cookie);
  const okRes = j => !!j && (j.code == null || Number(j.code) === 0) && (j.status == null || Number(j.status) === 200);
  const savedFid = j => {
    const data = j && j.data;
    for (const entry of [data, data && data.task_resp && data.task_resp.data]) {
      const saved = entry && entry.save_as;
      const fids = saved && (saved.save_as_top_fids || saved.save_as_select_top_fids);
      if (Array.isArray(fids) && fids.length) return String(fids[0]);
    }
    return "";
  };
  const doSave = async (fidToken, tok) => {
    const body = { fid_list: [ref.fid], fid_token_list: [fidToken], pdir_fid: ref.pdir_fid || "0", pwd_id: ref.shareId, scene: "link", stoken: quarkStoken(tok), to_pdir_fid: toFid };
    const r = await httpJson("POST", base + "share/sharepage/save?" + q, body, quarkHeaders(cookie));
    await syncQuarkCookie(r.headers, cookie);
    return r.json;
  };
  // 14001=stoken 非法、41020=fid_token 校验异常：两者必须同批，单换其一必挂，只能整对刷新
  const isTokenErr = (e, j) => { const c = e ? Number(e.apiCode != null ? e.apiCode : e.code) : (j && j.code != null ? Number(j.code) : NaN); return c === 14001 || c === 41020; };
  let json = null, firstErr = null;
  try { json = await doSave(ref.share_fid_token, stoken); } catch (e) { firstErr = e; }
  if (firstErr || !okRes(json)) {
    if (!isTokenErr(firstErr, json)) { if (firstErr) throw firstErr; throw new Error("夸克转存失败，请检查 Cookie 或分享状态"); }
    let fresh = null;
    try { fresh = (await quarkCatalog({ shareId: ref.shareId, passcode: ref.passcode || "" }, cookie)).find(f => String(f.fid) === String(ref.fid)); } catch (_) {}
    if (!fresh || !fresh.share_fid_token || !fresh.stoken) { if (firstErr) throw firstErr; throw new Error("夸克转存失败，请检查 Cookie 或分享状态"); }
    let retryJson = null, retryErr = null;
    try { retryJson = await doSave(fresh.share_fid_token, fresh.stoken); } catch (e) { retryErr = e; }
    if (retryErr || !okRes(retryJson)) { if (firstErr) throw firstErr; throw new Error("夸克转存失败，请检查 Cookie 或分享状态"); }
    json = retryJson;
  }
  const immediate = savedFid(json);
  if (immediate) return immediate;
  const taskId = json.data && json.data.task_id;
  if (!taskId) throw new Error("夸克转存任务异常");
  for (let i = 0; i < 6; i++) {
    const t = await httpJson("GET", base + "task?" + q + "&task_id=" + encodeURIComponent(String(taskId)) + "&retry_index=" + i, null, quarkHeaders(cookie));
    await syncQuarkCookie(t.headers, cookie);
    if (!okRes(t.json)) break;
    const fid = savedFid(t.json);
    if (fid) return fid;
    if (i < 5) await sleep(1000);
  }
  throw new Error("夸克转存超时，请重试");
}
function quarkStepError(step, e) {
  const err = e instanceof Error ? e : new Error(String((e && e.message) || e));
  if (!/^\[夸克：/.test(err.message)) err.message = "[夸克：" + step + "] " + err.message;
  return err;
}
async function quarkOrigin(fid, cookie, ua) {
  const base = "https://drive-pc.quark.cn/1/clouddrive/";
  let flush;
  try {
    flush = await httpJson("GET", base + "auth/pc/flush?pr=ucpro&fr=pc&sys=win32&ve=3.1.8", null, quarkHeaders(cookie, ua));
    await syncQuarkCookie(flush.headers, cookie);
  } catch (e) { throw quarkStepError("原画flush", e); }
  const fj = flush.json;
  if (!fj || (fj.code != null && Number(fj.code) !== 0) || (fj.status != null && Number(fj.status) !== 200)) throw quarkStepError("原画flush", new Error("夸克会话刷新失败" + (fj && fj.code != null ? "（code=" + fj.code + "）" : "")));
  let json;
  try {
    const dl = await httpJson("POST", base + "file/download?pr=ucpro&fr=pc&uc_param_str=", { fids: [String(fid)] }, quarkHeaders(cookie, ua));
    await syncQuarkCookie(dl.headers, cookie);
    json = dl.json;
  } catch (e) {
    if (e && e.status === 403) e.code = "ORIGIN_ACCESS_DENIED";
    else if (e && e.status === 400) e.code = "QUALITY_UNAVAILABLE";
    throw quarkStepError("原画download", e);
  }
  if (json && Number(json.code) === 23018) { const e = new Error("夸克原画访问被拒（code=23018）"); e.code = "ORIGIN_ACCESS_DENIED"; throw quarkStepError("原画download", e); }
  if (!json || (json.code != null && Number(json.code) !== 0) || (json.status != null && Number(json.status) !== 200)) throw quarkStepError("原画download", new Error("夸克原画下载失败" + (json && json.code != null ? "（code=" + json.code + "）" : "")));
  const list = Array.isArray(json.data) ? json.data : [];
  const item = list.find(v => v && (!v.fid || String(v.fid) === String(fid)));
  if (!item || !/^https?:\/\//i.test(item.download_url || "")) { const e = new Error("夸克原画地址为空"); e.code = "QUALITY_UNAVAILABLE"; throw quarkStepError("原画download", e); }
  return item.download_url;
}

async function resolveQuark(context, ref) {
  let cookie = quarkCookie();
  if (!cookie) throw new Error("未填夸克 Cookie（插件源变量 quark_cookie）");
  // 流 CDN 回调鉴权只认最新 __puus，而链内请求会高频轮换它（syncQuarkCookie 同步内存+local）：
  // 所有返回 headers 组装前统一经 refreshCookie 重读最新值，playHeaders 为唯一组装口
  const refreshCookie = async () => { const latest = quarkCookie(); if (latest) cookie = latest; };
  const playHeaders = ua => ({ "User-Agent": ua || UA, Cookie: cookie, Referer: "https://pan.quark.cn/" });
  let subtitles = [];
  await autoCleanTransfers(context);
  const cacheKey = "qsave:" + ref.shareId + ":" + ref.fid;
  const saveStep = async () => { try { return await quarkSave(ref, cookie); } catch (e) { throw quarkStepError("转存save", e); } };
  let myFid = cacheGet(cacheKey, "");
  if (!myFid) {
    myFid = await saveStep();
    cacheSet(cacheKey, myFid, { ttl: 2592000 });
  }
  let originErr = null;
  let originUa = UA;
  const tryOrigin = async fid => {
    try { return await quarkOrigin(fid, cookie); }
    catch (e) {
      originErr = e;
      // 23018 是网页端体积门：换夸克 PC 客户端标识同端点再试一次原画（客户端通道不走网页体积门）
      if (/23018/.test(String(e.message || ""))) {
        try { const u = await quarkOrigin(fid, cookie, QUARK_CLIENT_UA); originUa = QUARK_CLIENT_UA; return u; }
        catch (e2) { originErr = e2; }
      }
      return "";
    }
  };
  const dualErr = playErr => { const err = new Error(originErr ? originErr.message + "；" + playErr.message : playErr.message); if (playErr && playErr.code !== undefined) err.code = playErr.code; return err; };
  const originReturn = async url => { await refreshCookie(); return { url, headers: { "User-Agent": originUa, Cookie: cookie }, type: "direct", format: /\.m3u8(\?|$)/i.test(url) ? "hls" : "file", ...(subtitles.length ? { subtitles } : {}) }; };
  let originUrl = await tryOrigin(myFid);
  const playOnce = async (fid, client) => {
    let res;
    try {
      // 客户端形态（官方 PC 客户端抓包口径）：客户端 UA + ve=2.5.20 + supports=fmp4
      res = client
        ? await httpJson("POST", "https://drive-pc.quark.cn/1/clouddrive/file/v2/play?pr=ucpro&fr=pc&ve=2.5.20", { fid, resolutions: "normal,low,high,super,2k,4k", supports: "fmp4" }, quarkHeaders(cookie, QUARK_CLIENT_UA))
        : await httpJson("POST", "https://drive-pc.quark.cn/1/clouddrive/file/v2/play?pr=ucpro&fr=pc&uc_param_str=", { fid, resolutions: "normal,low,high,super,2k,4k" }, quarkHeaders(cookie));
    } catch (e) { throw quarkStepError("转码play", e); }
    const { json, headers } = res;
    await syncQuarkCookie(headers, cookie);
    return json && json.status === 200 && json.code === 0 && json.data ? (json.data.video_list || []) : [];
  };
  const play = async fid => {
    try { const a = await playOnce(fid, false); if (a && a.length) return a; } catch (_) {}
    return await playOnce(fid, true);
  };
  let playErr = null;
  const tryPlay = async fid => {
    try {
      const a = await play(fid);
      if (a && a.length) return a;
      playErr = quarkStepError("转码play", new Error("夸克播放地址获取失败"));
      return null;
    } catch (e) { playErr = e; return null; }
  };
  let arr = await tryPlay(myFid);
  if (!arr && !originUrl) {
    // 原画被确定性拒绝（23018 体积超限/403 权限）时同一文件重转存再取原画必然同果：跳过自愈轮，只补一次转码重试防生成滞后
    const refused = originErr && (originErr.code === "ORIGIN_ACCESS_DENIED" || /23018/.test(String(originErr.message || "")));
    if (refused) {
      await sleep(1500);
      arr = await tryPlay(myFid);
    } else {
      cacheDelete(cacheKey);
      myFid = await saveStep();
      cacheSet(cacheKey, myFid, { ttl: 2592000 });
      originUrl = await tryOrigin(myFid);
      arr = await tryPlay(myFid);
    }
  }
  // 字幕伴随（母版口径）：按集匹配本分享的字幕文件，转存后取原文件地址回挂；失败不影响播放。
  try {
    const cat = await getCatalog(context, { provider: "quark", shareId: ref.shareId, passcode: ref.passcode || "" });
    const subFiles = (cat || []).filter(x => x && x.isSubtitle);
    if (subFiles.length) {
      for (const sub of matchSubtitles(ref, subFiles)) {
        try {
          const subFid = await quarkSave(sub, cookie);
          const subUrl = await quarkOrigin(subFid, cookie);
          if (subUrl) { const info = subtitleInfo(sub.file_name); subtitles.push({ url: subUrl, name: sub.file_name, ...(info && info.language ? { language: info.language } : {}), isDefault: false }); }
        } catch (_) {}
      }
    }
  } catch (_) {}
  if (!arr) {
    if (originUrl) return await originReturn(originUrl);
    if (originErr && /23018/.test(String(originErr.message || ""))) {
      const err = new Error("[夸克：原画+转码] 原画因单文件体积超限被夸克拒绝（code=23018），转码通道也未取得播放地址；" + originErr.message + "；" + (playErr ? playErr.message : ""));
      err.code = "ORIGIN_ACCESS_DENIED";
      throw err;
    }
    throw dualErr(playErr || quarkStepError("转码play", new Error("夸克播放地址获取失败")));
  }
  await refreshCookie();
  const variants = arr.map(v => ({ id: String(v.resolution || "auto"), label: "转码 " + String(v.resolution || "自动"), url: v.video_info && v.video_info.url, headers: playHeaders() })).filter(v => v.url);
  if (!variants.length) {
    if (originUrl) return await originReturn(originUrl);
    throw dualErr(quarkStepError("转码play", new Error("夸克播放地址获取失败")));
  }
  if (originUrl) variants.push({ id: "origin", label: "原画", url: originUrl, headers: { "User-Agent": originUa, Cookie: cookie } });
  const best = variants.find(v => v.id === "4k") || variants.find(v => v.id === "2k") || variants[0];
  return { url: best.url, headers: playHeaders(), type: "direct", format: /\.m3u8(\?|$)/i.test(best.url) ? "hls" : "file", variants, ...(subtitles.length ? { subtitles } : {}) };
}

async function resolveBaidu(context, ref) {
  const cookie = cookieOf("baidu");
  if (!cookie) throw new Error("未填百度 Cookie（插件源变量 baidu_cookie）");
  const bdussM = baiduBaseCookie(cookie).match(/(?:^|;)\s*BDUSS=([^;]+)/);
  if (!bdussM) throw new Error("百度 Cookie 缺少 BDUSS");
  if (!ref.shareid || !ref.uk || !ref.fid) throw new Error("百度分享文件信息不完整，请重新打开详情");
  const share = { shareId: ref.shareId, passcode: ref.passcode || "", url: SHARE_ROOTS.baidu + ref.shareId };
  let randsk = await baiduVerify(share, cookie);
  let uid = cacheGet("bauid:" + sha1(bdussM[1]).slice(0, 12), "");
  if (!uid) {
    try {
      const { json } = await httpJson("GET", "https://mbd.baidu.com/userx/v1/info/get?" + toQuery({ appname: "baiduboxapp", fields: '["bg_image","member","uid","avatar","avatar_member"]', client: "", clientfrom: "", lang: "zh-cn", tpl: "", ttt: "" }), null, baiduHeaders(cookie, randsk, share.url));
      uid = (json && json.data && json.data.fields && json.data.fields.uid) || "";
    } catch (_) {}
    if (!uid) uid = "default_uid";
    cacheSet("bauid:" + sha1(bdussM[1]).slice(0, 12), uid, { ttl: 86400 });
  }
  const requestDlink = async () => {
    let sekey = randsk;
    try { sekey = decodeURIComponent(randsk); } catch (_) {}
    const time = String(Date.now());
    const rand = sha1(sha1(bdussM[1]) + uid + "ebrcUYiuxaZv2XGu7KIYKxUrqfnOfpDF" + time + BAIDU_DEVID + BAIDU_APP_VERSION + "ae5821440fab5e1a61a025f014bd8972");
    const { json } = await httpJson("GET", "https://pan.baidu.com/share/list?" + toQuery({ shareid: ref.shareid, uk: ref.uk, fid: ref.fid, sekey, origin: "dlna", devuid: BAIDU_DEVID, clienttype: 1, channel: "android_12_zhao_bd-netdisk_1024266h", version: BAIDU_APP_VERSION, time, rand }), null, Object.assign(baiduHeaders(cookie, randsk, share.url), { "User-Agent": BAIDU_PLAY_UA, Referer: "https://pan.baidu.com/" }));
    return json;
  };
  let json = await requestDlink();
  if (json && Number(json.errno) === -9) { randsk = await baiduVerify(share, cookie); json = await requestDlink(); }
  const items = (json && (Array.isArray(json.list) ? json.list : Array.isArray(json.info) ? json.info : [])) || [];
  const fileId = f => f && (f.fs_id || f.fsid || f.fid);
  const item = items.find(f => String(fileId(f)) === String(ref.fid)) || (items.length === 1 && !fileId(items[0]) ? items[0] : null);
  if (!json || Number(json.errno) !== 0 || !item || !/^https?:\/\//i.test(item.dlink || "")) throw new Error("百度直链获取失败" + (json && json.errno != null ? "（errno " + json.errno + "）" : ""));
  return { url: item.dlink.replace(/\|/g, "%7C"), headers: { "User-Agent": BAIDU_PLAY_UA, Referer: "https://pan.baidu.com/" }, type: "direct", format: "file" };
}

async function resolve115(context, ref) {
  const cookie = cookieOf("115");
  if (!cookie) throw new Error("未填 115 Cookie（插件源变量 pan115_cookie）");
  if (!ref.shareId || !ref.fid) throw new Error("115 分享文件信息缺失，请重新打开详情");
  const encoded = p115Encrypt(JSON.stringify({ share_code: ref.shareId, receive_code: ref.passcode || "", file_id: String(ref.fid) }));
  const res = httpRaw("POST", "https://proapi.115.com/app/share/downurl", toQuery({ data: encoded }), { headers: Object.assign(headers115(cookie), { "Content-Type": "application/x-www-form-urlencoded" }), timeout: 15000, responseType: "text" });
  let json = null;
  try { json = JSON.parse(typeof res.data === "string" ? res.data : JSON.stringify(res.data || "")); } catch (_) {}
  if (!json || !json.state || typeof json.data !== "string") throw new Error("115 下载接口拒绝请求");
  const data = JSON.parse(p115Decrypt(json.data));
  const url = typeof data.url === "string" ? data.url : data.url && data.url.url;
  if (!/^https?:\/\//i.test(url || "")) throw new Error("115 原画地址为空");
  const headers = { "User-Agent": P115_UA, Referer: "https://115.com/" };
  const auth = (data.url && data.url.auth_cookie) || data.auth_cookie;
  if (auth && auth.name && auth.value) headers.Cookie = auth.name + "=" + auth.value;
  return { url, headers, type: "direct", format: "file" };
}

async function resolve123(ref) {
  const resource = await getPan123Resource({ fid: ref.fid, shareId: ref.shareId, passcode: ref.passcode || "" });
  return { url: resource.url, headers: resource.headers || {}, type: "direct", format: /\.m3u8(?:[?#]|$)/i.test(resource.url) ? "hls" : "file", description: resource.description };
}
async function resolveYidong(context, ref) {
  const resource = await getYidongResource({ fid: ref.fid, shareId: ref.shareId, passcode: ref.passcode || "", path: ref.path || "" });
  return { url: resource.url, headers: resource.headers || {}, type: "direct", format: /\.m3u8(?:[?#]|$)/i.test(resource.url) ? "hls" : "file", description: resource.description };
}
async function resolveOne(context, ref) {
  if (ref.provider === "uc") return await resolveUc(ref);
  if (ref.provider === "quark") return await resolveQuark(context, ref);
  if (ref.provider === "baidu") return await resolveBaidu(context, ref);
  if (ref.provider === "115") return await resolve115(context, ref);
  if (ref.provider === "123") return await resolve123(ref);
  if (ref.provider === "yidong") return await resolveYidong(context, ref);
  return null;
}
async function siteResolve(params, context) {
  const ref = params.ref || {};
  if (ref.provider === "uc" || ref.provider === "quark" || ref.provider === "baidu" || ref.provider === "115" || ref.provider === "123" || ref.provider === "yidong") {
    // 候选链：同集/同片的其他版本（ref.alts）排队，取链失败自动顺延；alts 为完整引用时用其自身分享上下文，仅 fid 字符串（旧详情）才继承链首参数
    const chain = [ref];
    (Array.isArray(ref.alts) ? ref.alts : []).forEach(alt => {
      if (alt && typeof alt === "object") { if (alt.fid != null && String(alt.fid) !== String(ref.fid)) chain.push(alt); }
      else if (String(alt) !== String(ref.fid)) chain.push(Object.assign({}, ref, { fid: String(alt) }));
    });
    const ordered = await orderChainForResolve(ref.provider, chain, ref.mode === "self" ? "self" : "q");
    let lastErr = null;
    for (const cand of ordered) {
      try { const r = await resolveOne(context, cand); if (r && (r.url || (r.urls && r.urls.length))) { await markFidStat(ref.provider, cand, true); return r; } throw new Error("空地址"); }
      catch (e) { if (/Cookie|BDUSS/.test(String((e && e.message) || e))) throw e; lastErr = e; await markFidStat(ref.provider, cand, false); }
    }
    throw lastErr || new Error("取链失败");
  }
  throw new Error("未知的播放来源");
}
function p115Utf8Encode(text){
  const encoded=encodeURIComponent(text),bytes=[];
  for(let i=0;i<encoded.length;i++){if(encoded[i]==="%"){bytes.push(parseInt(encoded.slice(i+1,i+3),16));i+=2;}else bytes.push(encoded.charCodeAt(i));}
  return new Uint8Array(bytes);
}
function p115Utf8Decode(bytes){return decodeURIComponent(Array.from(bytes,b=>"%"+b.toString(16).padStart(2,"0")).join(""));}
const P115_BASE64="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function p115Base64Encode(bytes){
  let text="";for(let i=0;i<bytes.length;i+=3){const n=(bytes[i]<<16)|((bytes[i+1]||0)<<8)|(bytes[i+2]||0);
    text+=P115_BASE64[(n>>>18)&63]+P115_BASE64[(n>>>12)&63]+(i+1<bytes.length?P115_BASE64[(n>>>6)&63]:"=")+(i+2<bytes.length?P115_BASE64[n&63]:"=");}return text;
}
function p115Base64Decode(text){
  const clean=String(text).replace(/\s/g,"");if(!/^[A-Za-z0-9+/]*={0,2}$/.test(clean)||clean.length%4)throw new Error("伍加密响应Base64无效");
  const bytes=[];for(let i=0;i<clean.length;i+=4){const n=(P115_BASE64.indexOf(clean[i])<<18)|(P115_BASE64.indexOf(clean[i+1])<<12)|((P115_BASE64.indexOf(clean[i+2])&63)<<6)|(P115_BASE64.indexOf(clean[i+3])&63);
    bytes.push((n>>>16)&255);if(clean[i+2]!=="=")bytes.push((n>>>8)&255);if(clean[i+3]!=="=")bytes.push(n&255);}return new Uint8Array(bytes);
}

// 115 RSA/XOR 算法移植自用户指定猫源 util/115.js；移除 Node Buffer/TextEncoder 依赖。
const p115G_kts = new Uint8Array([
  0xf0, 0xe5, 0x69, 0xae, 0xbf, 0xdc, 0xbf, 0x8a,
  0x1a, 0x45, 0xe8, 0xbe, 0x7d, 0xa6, 0x73, 0xb8,
  0xde, 0x8f, 0xe7, 0xc4, 0x45, 0xda, 0x86, 0xc4,
  0x9b, 0x64, 0x8b, 0x14, 0x6a, 0xb4, 0xf1, 0xaa,
  0x38, 0x01, 0x35, 0x9e, 0x26, 0x69, 0x2c, 0x86,
  0x00, 0x6b, 0x4f, 0xa5, 0x36, 0x34, 0x62, 0xa6,
  0x2a, 0x96, 0x68, 0x18, 0xf2, 0x4a, 0xfd, 0xbd,
  0x6b, 0x97, 0x8f, 0x4d, 0x8f, 0x89, 0x13, 0xb7,
  0x6c, 0x8e, 0x93, 0xed, 0x0e, 0x0d, 0x48, 0x3e,
  0xd7, 0x2f, 0x88, 0xd8, 0xfe, 0xfe, 0x7e, 0x86,
  0x50, 0x95, 0x4f, 0xd1, 0xeb, 0x83, 0x26, 0x34,
  0xdb, 0x66, 0x7b, 0x9c, 0x7e, 0x9d, 0x7a, 0x81,
  0x32, 0xea, 0xb6, 0x33, 0xde, 0x3a, 0xa9, 0x59,
  0x34, 0x66, 0x3b, 0xaa, 0xba, 0x81, 0x60, 0x48,
  0xb9, 0xd5, 0x81, 0x9c, 0xf8, 0x6c, 0x84, 0x77,
  0xff, 0x54, 0x78, 0x26, 0x5f, 0xbe, 0xe8, 0x1e,
  0x36, 0x9f, 0x34, 0x80, 0x5c, 0x45, 0x2c, 0x9b,
  0x76, 0xd5, 0x1b, 0x8f, 0xcc, 0xc3, 0xb8, 0xf5,
]);
const p115RSA_e = 0x8686980c0f5a24c4b9d43020cd2c22703ff3f450756529058b1cf88f09b8602136477198a6e2683149659bd122c33592fdb5ad47944ad1ea4d36c6b172aad6338c3bb6ac6227502d010993ac967d1aef00f0c8e038de2e4d3bc2ec368af2e9f10a6f1eda4f7262f136420c07c331b871bf139f74f3010e3c4fe57df3afb71683n;
const p115RSA_n = 0x10001n;

function p115ToBytes(value, length) {
  if (length == undefined)
    length = Math.ceil(value.toString(16).length / 2);
  const buffer = new Uint8Array(length);
  for (let i = length - 1; i >= 0; i--) {
    buffer[i] = Number(value & 0xffn);
    value >>= 8n;
  }
  return buffer;
}

function p115FromBytes(bytes) {
  let intVal = 0n;
  for (const b of bytes)
    intVal = (intVal << 8n) | BigInt(b);
  return intVal;
}

function* p115AccStep(start, stop, step = 1) {
  for (let i = start + step; i < stop; i += step) {
    yield [start, i, step];
    start = i;
  }
  if (start !== stop)
    yield [start, stop, stop - start];
}

function p115BytesXor(v1, v2) {
  const result = new Uint8Array(v1.length);
  for (let i = 0; i < v1.length; i++)
    result[i] = v1[i] ^ v2[i];
  return result;
}

function p115GenKey(randKey, skLen) {
  const xorKey = new Uint8Array(skLen);
  let length = skLen * (skLen - 1);
  let index = 0;
  for (let i = 0; i < skLen; i++) {
    const x = (randKey[i] + p115G_kts[index]) & 0xff;
    xorKey[i] = p115G_kts[length] ^ x;
    length -= skLen;
    index += skLen;
  }
  return xorKey;
}

function p115PadPkcs1V1_5(message) {
  const msg_len = message.length
  const buffer = new Uint8Array(128);
  buffer.fill(0x02, 1, 127 - msg_len);
  buffer.set(message, 128 - msg_len);
  return p115FromBytes(buffer);
}

function p115Xor(src, key) {
  const buffer = new Uint8Array(src.length);
  const i = src.length & 0b11;
  if (i)
    buffer.set(p115BytesXor(src.subarray(0, i), key.subarray(0, i)));
  for (const [j, k] of p115AccStep(i, src.length, key.length))
    buffer.set(p115BytesXor(src.subarray(j, k), key), j);
  return buffer;
}

function p115Pow(base, exponent, modulus) {
  if (modulus === 1n)
    return 0n;
  let result = 1n;
  base %= modulus;
  while (exponent) {
    if (exponent & 1n)
      result = (result * base) % modulus;
    exponent = exponent >> 1n;
    base = (base * base) % modulus;
  }
  return result;
}

function p115Encrypt(data) {
  if (typeof data === "string" || data instanceof String)
    data = p115Utf8Encode(data);
//‍​​‌‌​​​‌​​‌‌​​‌‌​​‌‌‌​​‌​​‌‌‌​​‌​​‌‌​‌‌‌​​‌‌​‌‌​​​‌‌​‌‌‌​​‌‌​​‌​​​‌‌​​​​​​‌‌​‌‌​‍
  const xorText = new Uint8Array(16 + data.length);
  xorText.set(p115Xor(
    p115Xor(data, new Uint8Array([0x8d, 0xa5, 0xa5, 0x8d])).reverse(),
    new Uint8Array([0x78, 0x06, 0xad, 0x4c, 0x33, 0x86, 0x5d, 0x18, 0x4c, 0x01, 0x3f, 0x46])
  ), 16);
  const cipherData = new Uint8Array(Math.ceil(xorText.length / 117) * 128);
  let start = 0;
  for (const [l, r] of p115AccStep(0, xorText.length, 117))
    cipherData.set(p115ToBytes(p115Pow(p115PadPkcs1V1_5(xorText.subarray(l, r)), p115RSA_n, p115RSA_e), 128), start, start += 128);
  return p115Base64Encode(cipherData);
}

function p115Decrypt(cipherData) {
  const cipher_data = p115Base64Decode(cipherData);
  let data = [];
  for (const [l, r] of p115AccStep(0, cipher_data.length, 128)) {
    const p = p115Pow(p115FromBytes(cipher_data.subarray(l, r)), p115RSA_n, p115RSA_e);
    const b = p115ToBytes(p);
    data.push(...b.subarray(b.indexOf(0) + 1));
  }
  data = new Uint8Array(data);
  const keyL = p115GenKey(data.subarray(0, 16), 12);
  const tmp = p115Xor(data.subarray(16), keyL).reverse();
  return p115Utf8Decode(p115Xor(tmp, new Uint8Array([0x8d, 0xa5, 0xa5, 0x8d])));
}


// 仅用于请求和片名匹配，保留页面展示中的真彩标记。

// ---------- 映匣 drpy 入口（移植新增） ----------

function json(value) { return JSON.stringify(value); }
function encodeRef(ref) { return encodeURIComponent(JSON.stringify(ref || {})); }
function decodeRef(text) {
  const s = String(text || "").trim();
  if (!s) return null;
  try {
    const obj = JSON.parse(decodeURIComponent(s));
    if (obj && typeof obj === "object") return obj;
  } catch (_) {}
  return null;
}
function itemToVod(item) {
  return {
    vod_id: encodeRef(item.ref || { vid: String(item.id || "").replace(/^wogg-/, "") }),
    vod_name: item.title || "",
    vod_pic: item.poster || "",
    vod_remarks: item.status || ""
  };
}
let _homeCache = null;
async function getHomeData() {
  if (_homeCache && Date.now() - _homeCache.t < 300000) return _homeCache.data;
  const data = await siteHome({}, {});
  _homeCache = { t: Date.now(), data };
  return data;
}
function staticFilters() {
  const filters = {};
  if (typeof buildFilterGroups === "function") {
    for (const [tid] of CATS) {
      const groups = buildFilterGroups(tid, null);
      if (groups && groups.length) {
        filters[tid] = groups.map(g => ({
          key: g.key,
          name: g.name,
          value: (g.options || []).map(o => ({ n: o.name, v: o.value }))
        }));
      }
    }
  }
  return filters;
}

async function init(ext) {
  // 不预热：站地址探测留到首次取页，避免 init 阶段阻塞
}

async function home(filter) {
  const cls = CATS.map(([id, name]) => ({ type_id: id, type_name: name }));
  let filters = staticFilters();
  try {
    const data = await getHomeData();
    const dyn = {};
    for (const cat of data.categories || []) {
      if (cat.filters && cat.filters.length) {
        dyn[cat.id] = cat.filters.map(g => ({
          key: g.key,
          name: g.name,
          value: (g.options || []).map(o => ({ n: o.name, v: o.value }))
        }));
      }
    }
    if (Object.keys(dyn).length) filters = dyn;
  } catch (_) {
    // 站暂时连不上也先给分类与静态筛选，列表走 homeVod/category 现取
  }
  const valid = {};
  for (const c of cls) if (filters[c.type_id]) valid[c.type_id] = filters[c.type_id];
  return json({ class: cls, filters: valid });
}

async function homeVod() {
  try {
    const data = await getHomeData();
    return json({ list: (data.items || []).map(itemToVod) });
  } catch (_) {
    return json({ list: [] });
  }
}

async function category(tid, pg, filter, extend) {
  const page = Math.max(1, parseInt(pg, 10) || 1);
  try {
    const data = await siteCategory({ categoryId: String(tid || "1"), page, filters: extend || {} }, {});
    const list = (data.items || []).map(itemToVod);
    return json({ list, page, pagecount: list.length ? page + 1 : page, limit: list.length || 20, total: 0 });
  } catch (_) {
    return json({ list: [], page, pagecount: page, limit: 20, total: 0 });
  }
}

async function search(wd, quick, pg) {
  const page = Math.max(1, parseInt(pg, 10) || 1);
  try {
    const data = await siteSearch({ keyword: String(wd || ""), page }, {});
    const list = (data.items || []).map(itemToVod);
    return json({ list, page, pagecount: list.length ? page + 1 : page, limit: list.length || 20, total: 0 });
  } catch (_) {
    return json({ list: [], page, pagecount: page, limit: 20, total: 0 });
  }
}

async function detail(id) {
  const raw = String(Array.isArray(id) ? id[0] : id || "").trim();
  const ref = decodeRef(raw) || { vid: raw.replace(/^wogg-/, "") };
  const data = await siteDetail({ ref, itemId: raw }, {});
  const playFrom = [];
  const playUrl = [];
  for (const src of data.sources || []) {
    const eps = (src.episodes || []).map(ep => {
      const name = String(ep.name || "播放").replace(/[$#]/g, " ").trim() || "播放";
      return name + "$" + encodeRef(ep.ref || {});
    });
    if (eps.length) {
      playFrom.push(src.name || src.id || "网盘");
      playUrl.push(eps.join("#"));
    }
  }
  if (!playFrom.length) {
    // 无可播线路：把原因（含未填 Cookie 明文）做成一条提示集，点开 play 再明报错
    // 提示集错误只报诊断、不塞简介全文（简介只进 vod_content 且已截断）
    const diag = String(data.diag || "暂无可播线路");
    const lines = diag.split("\n").filter(Boolean);
    const headline = lines.find(l => /未填|暂无|失败|暂不|无视频|空文件夹/.test(l)) || lines[lines.length - 1] || "暂无可播线路";
    playFrom.push("提示");
    playUrl.push(headline.replace(/[$#]/g, " ").slice(0, 60) + "$" + encodeRef({ provider: "notice", message: diag.slice(0, 300) }));
  }
  const vod = {
    vod_id: raw,
    vod_name: data.title || "",
    vod_pic: data.poster || "",
    vod_remarks: "",
    vod_content: String(data.summary || ""),
    vod_play_from: playFrom.join("$$$"),
    vod_play_url: playUrl.join("$$$")
  };
  return json({ list: [vod] });
}

async function play(flag, id, flags) {
  const ref = decodeRef(id);
  if (!ref) throw new Error("播放引用无效，请重新打开详情");
  if (ref.provider === "notice") throw new Error(ref.message || "暂无可播线路");
  if (ref.provider === "quark" && !quarkCookie()) throw new Error("未填夸克 Cookie（插件源变量 quark_cookie）");
  if (ref.provider === "115" && !cookieOf("115")) throw new Error("未填 115 Cookie（插件源变量 pan115_cookie）");
  if (ref.provider === "baidu" && !cookieOf("baidu")) throw new Error("未填百度 Cookie（插件源变量 baidu_cookie）");
  const r = await siteResolve({ ref }, {});
  let url = r && r.url ? String(r.url) : "";
  if (!url && r && Array.isArray(r.urls) && r.urls.length) {
    const first = r.urls[0];
    url = typeof first === "string" ? first : String((first && first.url) || "");
  }
  if (!url) throw new Error("取链失败：空地址");
  return json({ parse: 0, playUrl: "", url, header: (r && r.headers) || {} });
}

export default { init, home, homeVod, category, detail, search, play };

// --- System Signature ---
//‍​​‌‌​​​‌​​‌‌​​‌‌​​‌‌‌​​‌​​‌‌‌​​‌​​‌‌​‌‌‌​​‌‌​‌‌​​​‌‌​‌‌‌​​‌‌​​‌​​​‌‌​​​​​​‌‌​‌‌​‍
