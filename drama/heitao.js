/* =====================================================================
   黑桃短剧（heitaodj.com）— 映匣 / CatVod / TVBox type 3 单文件 JS 爬虫 v1.0.0
   作者：Bolinxxlin

   一个文件就是一条源，零外部依赖：
     ① 映匣（iPhone / iPad / Apple TV / Mac）：「文件」App 点开本 .js → 分享 → 用映匣打开，
        或 设置 › 新增订阅 › 从文件导入
     ② TVBox / FongMi / STV 等：sites 里写
        {"key":"heitaodj","name":"黑桃短剧","type":3,"api":"<本文件URL>"}
   只用运行时自带的同步 req(url, options)，不 import/export、不用 Node、
   不用 drpy2.min.js，也不依赖 pdfa / pdfh / pd（HTML 解析全部自带）。

   接口：init(ext) · home(filter) · homeVod() · category(tid,pg,filter,extend)
         · detail(ids) · search(wd,quick,pg) · play(flag,id)
   导出：globalThis.__JS_SPIDER__ 与 module.exports（两种加载方式都认）

   站点（2026-11-28 实测，带 Cookie: heitao_age_confirmed=1）：
     · 首页 / 200，.m-item 卡片 93 张（推荐位）
     · 频道 /index.php/vod/show/id/1..6.html，30 张/页，翻页 /page/2.html
     · 搜索 /index.php/vod/search.html?wd=xx 200（无翻页，第 2 页 404）
     · 详情 h1.title、og:image、og:description、.juji-list 选集
       → /index.php/vod/play/id/{id}/sid/{s}/nid/{n}.html
     · 播放页内嵌 1 个 iframe 播放器页；播放器页 player_aaaa 里是真实 .m3u8
       （实测 200 / application/vnd.apple.mpegurl / #EXTM3U，AES-128 分片）
   ===================================================================== */
var HEITAO_HOST = "https://heitaodj.com";
var HEITAO_COOKIE = "heitao_age_confirmed=1";   /* 站点年龄确认；被防火墙拦时可续写浏览器 Cookie，用分号隔开 */
var HEITAO_TIMEOUT = 15000;                     /* 毫秒 */

(function () {
"use strict";

var VERSION = "1.0.0";
var UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
var CFG = { host: HEITAO_HOST, cookie: HEITAO_COOKIE, timeout: HEITAO_TIMEOUT };

/* 站点导航频道（/index.php/vod/show/id/{n}.html） */
var CATS = [
  { id: "home", name: "推荐" },
  { id: "1", name: "现代都市" },
  { id: "2", name: "古装传奇" },
  { id: "3", name: "仙侠玄幻" },
  { id: "4", name: "科幻脑洞" },
  { id: "5", name: "灵异悬疑" },
  { id: "6", name: "其他短剧" }
];

/* =====================================================================
   一、小工具
   ===================================================================== */
function S(v) { return v == null ? "" : String(v); }
function trim(v) { return S(v).replace(/^\s+|\s+$/g, ""); }
function hasOwn(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
function say() {
  if (typeof log !== "function") return;
  try { log.apply(null, arguments); } catch (e) { }
}
function originOf(u) {
  var m = /^(https?:\/\/[^\/?#]+)/i.exec(S(u));
  return m ? m[1] : "";
}
function decodeEntities(t) {
  return S(t)
    .replace(/&nbsp;/gi, " ").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, "\"").replace(/&#0?39;/g, "'").replace(/&#x27;/gi, "'")
    .replace(/&#(\d{1,6});/g, function (m, d) {
      try { return String.fromCharCode(parseInt(d, 10)); } catch (e) { return m; }
    })
    .replace(/&amp;/gi, "&");
}
function clean(t) {
  return decodeEntities(S(t).replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "");
}
function attr(tagHtml, name) {
  var re = new RegExp("\\b" + name + "\\s*=\\s*(?:\"([^\"]*)\"|'([^']*)'|([^\\s>\"']+))", "i");
  var m = re.exec(S(tagHtml));
  if (!m) return "";
  if (m[1] !== undefined) return decodeEntities(m[1]);
  if (m[2] !== undefined) return decodeEntities(m[2]);
  return decodeEntities(m[3] || "");
}
function resolve(base, rel) {
  var b = S(base), r = trim(rel);
  if (!r) return "";
  if (/^[a-zA-Z][a-zA-Z0-9+.\-]*:/.test(r)) return r;
  if (r.indexOf("//") === 0) return (/^http:/i.test(b) ? "http:" : "https:") + r;
  if (typeof joinUrl === "function") { try { return joinUrl(b, r); } catch (e) { } }
  var origin = originOf(b);
  if (!origin) return r;
  if (r.charAt(0) === "/") return origin + r;
  var path = b.replace(/^https?:\/\/[^\/?#]+/i, "").split(/[?#]/)[0];
  var dir = path.replace(/[^\/]*$/, "");
  var full = origin + dir + r;
  var segs = full.replace(/^https?:\/\/[^\/?#]+/i, "").split("/");
  var stack = [];
  for (var i = 0; i < segs.length; i++) {
    if (segs[i] === "." || segs[i] === "") continue;
    if (segs[i] === "..") { if (stack.length) stack.pop(); continue; }
    stack.push(segs[i]);
  }
  return origin + "/" + stack.join("/");
}
function b64decode(text) {
  if (typeof base64Decode === "function") {
    try {
      var got = base64Decode(S(text));
      if (got) return got;
    } catch (e) { }
  }
  var chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  var s = S(text).replace(/[^A-Za-z0-9+\/=]/g, ""), out = "", i = 0, e1, e2, e3, e4, n1, n2, n3;
  while (i < s.length) {
    e1 = chars.indexOf(s.charAt(i++));
    e2 = chars.indexOf(s.charAt(i++));
    e3 = chars.indexOf(s.charAt(i++));
    e4 = chars.indexOf(s.charAt(i++));
    n1 = (e1 << 2) | (e2 >> 4);
    n2 = ((e2 & 15) << 4) | (e3 >> 2);
    n3 = ((e3 & 3) << 6) | e4;
    out += String.fromCharCode(n1 & 255);
    if (e3 >= 0) out += String.fromCharCode(n2 & 255);
    if (e4 >= 0) out += String.fromCharCode(n3 & 255);
  }
  return out;
}

/* =====================================================================
   二、HTTP（运行时自带同步 req）
   ===================================================================== */
function http(url, opt) {
  opt = opt || {};
  var target = S(url);
  var headers = {
    "User-Agent": UA,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
    "Referer": CFG.host + "/"
  };
  if (CFG.cookie) headers["Cookie"] = CFG.cookie;
  var extra = opt.headers || {}, k;
  for (k in extra) if (hasOwn(extra, k) && extra[k] != null) headers[k] = S(extra[k]);

  var out = { code: 0, content: "", url: target, error: "" };
  var fn = (typeof req === "function") ? req : (typeof request === "function" ? request : null);
  if (!fn) { out.error = "当前运行环境没有 req()"; return out; }
  try {
    var answer = fn(target, {
      method: S(opt.method || (opt.body != null ? "POST" : "GET")).toUpperCase(),
      headers: headers,
      body: opt.body != null ? S(opt.body) : null,
      timeout: Number(opt.timeout || CFG.timeout) || 15000
    });
    if (answer && typeof answer.then === "function") {
      out.error = "req() 返回 Promise，本文件需要同步 req()";
      say("[黑桃短剧] " + out.error);
      return out;
    }
    if (typeof answer === "string") {
      out.code = 200;
      out.content = answer;
    } else if (answer && typeof answer === "object") {
      out.code = Number(answer.code || answer.status || 0);
      var text = answer.content != null ? answer.content : (answer.body != null ? answer.body : "");
      if (typeof text !== "string") {
        try { text = JSON.stringify(text); } catch (e) { text = ""; }
      }
      out.content = text;
      out.url = S(answer.url || target);
    }
  } catch (e) {
    out.error = S(e && e.message || e);
  }
  return out;
}

function isChallenge(html) {
  return /Just a moment|cf-browser-verification|_cf_chl_opt|cf-chl-|challenge-platform/i.test(S(html));
}

function getPage(url, referer) {
  var r = http(url, { headers: referer ? { "Referer": referer } : null });
  if (r.error) { say("[黑桃短剧] 请求失败 " + url + "：" + r.error); return ""; }
  if (r.code && (r.code < 200 || r.code >= 300)) {
    say("[黑桃短剧] HTTP " + r.code + " " + url);
    if (!r.content) return "";
  }
  if (isChallenge(r.content)) {
    say("[黑桃短剧] 命中防火墙验证：" + url + "（可在文件顶部 HEITAO_COOKIE 续写浏览器 Cookie）");
    return "";
  }
  return r.content;
}

/* =====================================================================
   三、列表卡片（.m-item）
   ===================================================================== */
function parseCards(html, baseUrl) {
  var list = [], seen = {}, marks = [], re = /<li\b[^>]*class=["'][^"']*\bm-item\b[^"']*["'][^>]*>/gi, m;
  while ((m = re.exec(html))) marks.push(m.index);
  if (!marks.length) return list;

  for (var i = 0; i < marks.length; i++) {
    var end = (i + 1 < marks.length) ? marks[i + 1] : Math.min(html.length, marks[i] + 4000);
    var chunk = html.slice(marks[i], end);

    var dm = /\/vod\/detail\/id\/(\d+)/i.exec(chunk);
    if (!dm) continue;
    var vodId = dm[1];
    if (seen[vodId]) continue;

    var title = "", poster = "";
    var aRe = /<a\b[^>]*>/gi, a;
    while ((a = aRe.exec(chunk))) {
      if (!title) {
        var ta = clean(attr(a[0], "title"));
        if (ta.length >= 2 && ta.length <= 80) title = ta;
      }
      if (!poster) {
        var img = /<img\b[^>]*>/i.exec(chunk);
        if (img) {
          var src = attr(img[0], "data-original") || attr(img[0], "data-src") ||
            attr(img[0], "data-lazy-src") || attr(img[0], "src");
          if (src) poster = resolve(baseUrl || CFG.host, src);
        }
      }
      if (title && poster) break;
    }
    if (!title) {
      var h3 = /<h3[^>]*>([\s\S]*?)<\/h3>/i.exec(chunk);
      if (h3) title = clean(h3[1]);
    }
    if (!title) {
      var img2 = /<img\b[^>]*>/i.exec(chunk);
      if (img2) title = clean(attr(img2[0], "alt"));
    }
    if (!poster) {
      var img3 = /<img\b[^>]*>/i.exec(chunk);
      if (img3) poster = resolve(baseUrl || CFG.host, attr(img3[0], "src"));
    }
    if (!title || title.length < 2) continue;

    var epLabel = "", genre = "";
    var lm = /<span[^>]*class=["'][^"']*\blabel\b[^"']*["'][^>]*>([^<]*)<\/span>/i.exec(chunk);
    if (lm) epLabel = clean(lm[1]);
    var gm = /<p[^>]*class=["'][^"']*\bdes\b[^"']*["'][^>]*>([^<]*)<\/p>/i.exec(chunk);
    if (gm) genre = clean(gm[1]);

    seen[vodId] = 1;
    var vod = { vod_id: vodId, vod_name: title.slice(0, 120), vod_pic: poster || "" };
    var remarks = [];
    if (genre) remarks.push(genre);
    if (epLabel) remarks.push(epLabel);
    if (remarks.length) vod.vod_remarks = remarks.join(" · ").slice(0, 60);
    list.push(vod);
  }
  return list;
}

function pageResult(list, page, pagecount) {
  return { page: page, pagecount: pagecount, limit: list.length, total: list.length, list: list };
}

function listUrl(tid, page) {
  var t = trim(tid);
  if (!t || t === "home") return page > 1 ? CFG.host + "/?page=" + page : CFG.host + "/";
  if (!/^\d+$/.test(t)) t = "1";
  return page > 1 ? (CFG.host + "/index.php/vod/show/id/" + t + "/page/" + page + ".html")
    : (CFG.host + "/index.php/vod/show/id/" + t + ".html");
}

function lastPage(html, tid, page) {
  if (!tid || tid === "home") return page;
  var re = /\/page\/(\d{1,6})\.html/g, m, max = 0;
  while ((m = re.exec(html))) {
    var n = parseInt(m[1], 10) || 0;
    if (n > max && n < 10000) max = n;
  }
  return max > page ? max : page;
}

/* =====================================================================
   四、详情
   ===================================================================== */
function detailIdOf(raw) {
  var text = trim(raw);
  if (text.indexOf("|") >= 0) text = text.slice(text.lastIndexOf("|") + 1);
  if (text.indexOf("$") >= 0) text = text.slice(text.lastIndexOf("$") + 1);
  var m = /\/vod\/detail\/id\/(\d+)|^(\d{1,10})$/.exec(text);
  if (m) return m[1] || m[2];
  return "";
}

function detailUrlOf(id) {
  return CFG.host + "/index.php/vod/detail/id/" + id + ".html";
}

function detailTitle(html) {
  var m = /<h1[^>]*class=["'][^"']*\btitle\b[^"']*["'][^>]*>([\s\S]*?)<\/h1>/i.exec(html) ||
    /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  var t = m ? clean(m[1]) : "";
  if (!t) {
    var og = /<meta[^>]*property=["']og:title["'][^>]*content=["']([^"']*)["']/i.exec(html);
    if (og) t = clean(og[1]);
  }
  if (!t) {
    var tt = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
    if (tt) t = clean(tt[1]);
  }
  return t.replace(/\s*[-|_·]\s*黑桃短剧.*$/i, "").replace(/\s*[-|_·]\s*高清短剧在线观看.*$/i, "").replace(/^\s+|\s+$/g, "");
}

function detailPoster(html, baseUrl) {
  var og = /<meta[^>]*property=["']og:image["'][^>]*content=["']([^"']*)["']/i.exec(html);
  if (og) return resolve(baseUrl || CFG.host, clean(og[1]));
  var img = /<img\b[^>]*>/i.exec(html);
  return img ? resolve(baseUrl || CFG.host, attr(img[0], "data-original") || attr(img[0], "src")) : "";
}

function detailSummary(html) {
  var d = /<meta[^>]*property=["']og:description["'][^>]*content=["']([^"']*)["']/i.exec(html) ||
    /<meta[^>]*name=["']description["'][^>]*content=["']([^"']*)["']/i.exec(html);
  var t = d ? clean(d[1]) : "";
  if (t && t.indexOf("本站内容面向成年人") >= 0) t = "";
  if (!t || t.length <= 6) {
    var box = /<div[^>]*class=["'][^"']*(?:desc|summary|intro|detail-content)[^"']*["'][^>]*>([\s\S]*?)<\/div>/i.exec(html);
    if (box) {
      var s = clean(box[1]);
      if (s.length > 6) t = s;
    }
  }
  return t.slice(0, 900);
}

function detailTags(html) {
  var out = [], box = /<div[^>]*class=["'][^"']*detail-tags[^"']*["'][^>]*>([\s\S]*?)<\/div>/i.exec(html);
  if (!box) return out;
  var re = /<a\b[^>]*>([\s\S]*?)<\/a>/gi, m;
  while ((m = re.exec(box[1])) && out.length < 6) {
    var t = clean(m[1]);
    if (t && out.indexOf(t) < 0) out.push(t);
  }
  return out;
}

/* 选集：按 sid 分组（站内一般一条线路，多线路时自动分行） */
function linesFrom(scope) {
  var map = {}, order = [];
  var re = /<a\b[^>]*href=["']([^"']*\/vod\/play\/id\/(\d+)\/sid\/(\d+)\/nid\/(\d+)\.html)["'][^>]*>([\s\S]*?)<\/a>/gi, m;
  while ((m = re.exec(scope))) {
    var sid = m[3], nid = parseInt(m[4], 10) || 0;
    var name = clean(m[5]);
    if (!name || name.length > 35 || /^(立即播放|播放|详情|更多)$/.test(name)) name = "第" + nid + "集";
    else if (/^\d+$/.test(name)) name = "第" + name + "集";
    var address = m[1];
    if (!hasOwn(map, sid)) { map[sid] = []; order.push(sid); }
    var dup = false;
    for (var i = 0; i < map[sid].length; i++) if (map[sid][i].address === address) dup = true;
    if (dup) continue;
    map[sid].push({ nid: nid, name: name, address: address });
  }
  for (var j = 0; j < order.length; j++) {
    map[order[j]].sort(function (a, b) { return a.nid - b.nid; });
  }
  var lines = [];
  for (var k = 0; k < order.length; k++) {
    var eps = map[order[k]];
    if (!eps.length) continue;
    lines.push({ name: order.length > 1 ? ("线路 " + (k + 1)) : "黑桃短剧", episodes: eps });
  }
  return lines;
}

function buildLines(html) {
  /* 优先只认「播放列表」里的选集；页面顶部「立即播放」按钮不算一集。
     多线路时站内会有多个 ul，所以列表块拿不到就退回全页。 */
  var box = /<ul[^>]*class=["'][^"']*juji-list[^"']*["'][^>]*>([\s\S]*?)<\/ul>/i.exec(html);
  var lines = linesFrom(box ? box[1] : html);
  if (!lines.length && box) lines = linesFrom(html);
  return lines;
}

/* =====================================================================
   五、播放
   ===================================================================== */
function isDirectMedia(url) {
  return /\.(m3u8|mp4|mkv|flv|webm|mpd)(\?.*)?$/i.test(trim(url));
}

function mediaUrl(rawUrl, refererUrl) {
  var s = S(rawUrl)
    .replace(/\\u002[fF]/g, "/")
    .replace(/\\u0026/g, "&")
    .replace(/\\\//g, "/")
    .replace(/&amp;/gi, "&")
    .trim();
  if (!s) return "";
  var abs = resolve(refererUrl || CFG.host, s);
  return /^https?:\/\//i.test(abs) ? abs : "";
}

/* 从 HTML 里取 player_aaaa 配置对象并解析（不执行任何脚本） */
function playerConfig(html) {
  var at = html.indexOf("player_aaaa");
  if (at < 0) return null;
  var start = html.indexOf("{", at);
  if (start < 0) return null;
  var depth = 0, quoted = false, esc = false, i, ch;
  for (i = start; i < html.length && i - start < 262144; i++) {
    ch = html.charAt(i);
    if (quoted) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === "\"") quoted = false;
    } else if (ch === "\"") quoted = true;
    else if (ch === "{") depth++;
    else if (ch === "}") {
      depth--;
      if (depth === 0) {
        try { return JSON.parse(html.slice(start, i + 1)); } catch (e) { return null; }
      }
    }
  }
  return null;
}

function configUrl(cfg) {
  if (!cfg) return "";
  var u = S(cfg.url);
  if (!u) return "";
  var enc = Number(cfg.encrypt) || 0;
  if (enc === 2) u = b64decode(u);
  else if (enc === 1) { try { u = decodeURIComponent(u); } catch (e) { } }
  u = u.replace(/\\\//g, "/").replace(/&amp;/gi, "&");
  if (/^https?%3a/i.test(u)) { try { u = decodeURIComponent(u); } catch (e) { } }
  return u;
}

/* 扫一页 HTML：player_aaaa、video/source、m3u8/mp4 直链 */
function scanPage(html, pageUrl) {
  var found = [], cfg = playerConfig(html);
  var u = configUrl(cfg);
  if (u) {
    var abs = mediaUrl(u, pageUrl);
    if (abs) found.push({ url: abs, ref: pageUrl });
  }
  var vids = html.match(/<(?:video|source)\b[^>]*>/gi) || [];
  for (var i = 0; i < vids.length; i++) {
    var src = attr(vids[i], "src");
    var vabs = mediaUrl(src, pageUrl);
    if (vabs && isDirectMedia(vabs)) found.push({ url: vabs, ref: pageUrl });
  }
  var text = html.replace(/\\u002[fF]/g, "/").replace(/\\u0026/g, "&").replace(/\\\//g, "/");
  var re = /(?:https?:)?\/\/[a-zA-Z0-9._~:\/?#\[\]@!$&()*+,;=%-]+\.(?:m3u8|mp4)(?:\?[a-zA-Z0-9._~:\/?#\[\]@!$&()*+,;=%-]*)?/gi, m;
  while ((m = re.exec(text))) {
    var a2 = mediaUrl(m[0], pageUrl);
    if (a2) found.push({ url: a2, ref: pageUrl });
  }
  return found;
}

function iframesOf(html, pageUrl) {
  var out = [], re = /<iframe\b[^>]*>/gi, m;
  while ((m = re.exec(html))) {
    var src = attr(m[0], "src") || attr(m[0], "data-src") || attr(m[0], "data-lazy-src");
    var abs = resolve(pageUrl, src);
    if (abs && /^https?:\/\//i.test(abs) && out.indexOf(abs) < 0) out.push(abs);
  }
  return out;
}

function playHeader(ref) {
  var h = { "User-Agent": UA, "Referer": ref || (CFG.host + "/") };
  var o = originOf(ref || "");
  if (o && o !== originOf(CFG.host)) h["Origin"] = o;
  return h;
}

/* =====================================================================
   六、CatVod 接口
   ===================================================================== */
function init(ext) {
  var o = ext;
  if (typeof o === "string") {
    var t = trim(o);
    if (t.charAt(0) === "{") { try { o = JSON.parse(t); } catch (e) { o = null; } }
    else if (t) { o = { host: t }; }
  }
  if (o && typeof o === "object") {
    if (trim(o.host || o.siteUrl || "") !== "") CFG.host = trim(o.host || o.siteUrl).replace(/\/+$/, "");
    if (o.cookie != null) CFG.cookie = S(o.cookie);
    if (o.timeout) CFG.timeout = Number(o.timeout) || CFG.timeout;
  }
  say("[黑桃短剧] v" + VERSION + " 启动 · 站点=" + CFG.host);
  return true;
}

function classes() {
  var out = [];
  for (var i = 0; i < CATS.length; i++) out.push({ type_id: CATS[i].id, type_name: CATS[i].name });
  return out;
}

function home(filter) {
  var list = [];
  try {
    var html = getPage(CFG.host + "/", CFG.host + "/");
    if (html) list = parseCards(html, CFG.host + "/");
  } catch (e) {
    say("[黑桃短剧] 首页失败：" + S(e && e.message || e));
  }
  return { class: classes(), filters: {}, list: list };
}

function homeVod() {
  try {
    var html = getPage(CFG.host + "/", CFG.host + "/");
    if (html) return { list: parseCards(html, CFG.host + "/") };
  } catch (e) {
    say("[黑桃短剧] homeVod 失败：" + S(e && e.message || e));
  }
  return { list: [] };
}

function category(tid, page, filter, extend) {
  var t = trim(tid) || "home";
  var p = Math.max(1, parseInt(page, 10) || 1);
  if (t === "home" && p > 1) return pageResult([], p, p);
  var url = listUrl(t, p);
  var r = http(url, { headers: { "Referer": CFG.host + "/" } });
  if (r.code === 404 || r.code === 410) {
    if (p > 1) return pageResult([], p, p);
    throw new Error("黑桃短剧列表 HTTP " + r.code);
  }
  if (r.error) throw new Error("黑桃短剧列表请求失败：" + r.error);
  if (isChallenge(r.content)) throw new Error("黑桃短剧触发防火墙验证（可在文件顶部 HEITAO_COOKIE 续写浏览器 Cookie）");
  var html = r.content;
  if (!html) throw new Error("黑桃短剧列表拿不到（" + url + "）");
  var list = parseCards(html, url);
  if (!list.length && p > 1) return pageResult([], p, p);
  if (!list.length) throw new Error("黑桃短剧列表没有卡片（站点结构可能变了）");
  return pageResult(list, p, lastPage(html, t, p));
}

function search(wd, quick, page) {
  var q = trim(wd), p = Math.max(1, parseInt(page, 10) || 1);
  if (!q) return pageResult([], 1, 1);
  if (p > 1) return pageResult([], p, p);   /* 站点搜索没有翻页 */
  var url = CFG.host + "/index.php/vod/search.html?wd=" + encodeURIComponent(q);
  var html = getPage(url, CFG.host + "/");
  if (!html) return pageResult([], 1, 1);
  return pageResult(parseCards(html, url), 1, 1);
}

function detail(ids) {
  var raw = (ids && typeof ids !== "string" && ids.length !== undefined) ? ids[0] : ids;
  var id = detailIdOf(raw);
  if (!id) throw new Error("黑桃短剧剧集编号无效：" + S(raw));
  var url = detailUrlOf(id);
  var r = http(url, { headers: { "Referer": CFG.host + "/" } });
  if (r.error) throw new Error("黑桃短剧详情页请求失败：" + r.error);
  if (isChallenge(r.content)) throw new Error("黑桃短剧触发防火墙验证（可在文件顶部 HEITAO_COOKIE 续写浏览器 Cookie）");
  if (r.code && (r.code < 200 || r.code >= 300)) throw new Error("黑桃短剧详情页 HTTP " + r.code);
  var html = r.content;
  if (!html) throw new Error("黑桃短剧详情页拿不到");

  var lines = buildLines(html);
  var vod = {
    vod_id: id,
    vod_name: detailTitle(html) || ("短剧 " + id),
    vod_pic: detailPoster(html, url),
    vod_content: detailSummary(html)
  };
  var tags = detailTags(html);
  if (tags.length) vod.type_name = tags.join(",");

  if (lines.length) {
    var froms = [], urls = [];
    for (var i = 0; i < lines.length; i++) {
      var parts = [];
      for (var j = 0; j < lines[i].episodes.length; j++) parts.push(lines[i].episodes[j].name + "$" + lines[i].episodes[j].address);
      froms.push(lines[i].name);
      urls.push(parts.join("#"));
    }
    vod.vod_play_from = froms.join("$$$");
    vod.vod_play_url = urls.join("$$$");
    vod.vod_remarks = "全" + lines[0].episodes.length + "集";
  } else {
    /* 没有选集列表时，直接给一个正片入口 */
    var first = /\/vod\/play\/id\/\d+\/sid\/\d+\/nid\/\d+\.html/i.exec(html);
    if (first) {
      vod.vod_play_from = "黑桃短剧";
      vod.vod_play_url = "正片$" + first[0];
      vod.vod_remarks = "正片";
    } else {
      throw new Error("黑桃短剧详情页没有播放地址");
    }
  }
  say("[黑桃短剧] 详情 " + id + "：" + lines.length + " 条线路");
  return { list: [vod] };
}

function play(flag, address) {
  var id = trim(address);
  if (id.indexOf("|") >= 0) id = id.slice(id.lastIndexOf("|") + 1);
  if (id.indexOf("$") >= 0) id = id.slice(id.lastIndexOf("$") + 1);
  if (!id) throw new Error("播放地址为空");

  if (/^https?:\/\//i.test(id) && isDirectMedia(id)) {
    return { parse: 0, url: id, header: playHeader(CFG.host + "/") };
  }

  var pageUrl = resolve(CFG.host, id);
  if (!pageUrl) throw new Error("播放地址无效：" + id);
  var html = getPage(pageUrl, CFG.host + "/");

  /* 1) 播放页自己带 player_aaaa 或直链 */
  var direct = scanPage(html, pageUrl);
  for (var i = 0; i < direct.length; i++) {
    if (isDirectMedia(direct[i].url)) return { parse: 0, url: direct[i].url, header: playHeader(direct[i].ref) };
  }

  /* 2) 播放页 iframe → 播放器页 → player_aaaa 里的 .m3u8 */
  var frames = iframesOf(html, pageUrl), tried = 0;
  for (var f = 0; f < frames.length && tried < 3; f++) {
    if (frames[f] === pageUrl) continue;
    tried++;
    var sub = getPage(frames[f], pageUrl);
    if (!sub) continue;
    var cfg = playerConfig(sub);
    var u = configUrl(cfg);
    var abs = mediaUrl(u, frames[f]);
    if (abs && isDirectMedia(abs)) return { parse: 0, url: abs, header: playHeader(pageUrl) };
    var subFound = scanPage(sub, frames[f]);
    for (var s = 0; s < subFound.length; s++) {
      if (isDirectMedia(subFound[s].url)) return { parse: 0, url: subFound[s].url, header: playHeader(subFound[s].ref) };
    }
  }

  /* 3) 取不到直链：把播放页交给播放器网页嗅探 */
  say("[黑桃短剧] 未取到直链，退回网页播放：" + pageUrl);
  return { parse: 1, url: pageUrl, header: playHeader(pageUrl) };
}

/* =====================================================================
   七、导出（映匣 __JS_SPIDER__ ＋ 标准 CommonJS module.exports）
   ===================================================================== */
var SPIDER = {
  init: init,
  home: home,
  homeVod: homeVod,
  category: category,
  detail: detail,
  search: search,
  play: play,
  __version: VERSION
};

/* 各客户端取用方式不同：__JS_SPIDER__（映匣 / FongMi 系）与 module.exports（标准 CommonJS） */
var GLOBAL_OBJ = null;
if (typeof globalThis !== "undefined") GLOBAL_OBJ = globalThis;
else if (typeof self !== "undefined") GLOBAL_OBJ = self;
else if (typeof global !== "undefined") GLOBAL_OBJ = global;
else if (typeof window !== "undefined") GLOBAL_OBJ = window;
if (!GLOBAL_OBJ) { try { GLOBAL_OBJ = Function("return this")(); } catch (e) { GLOBAL_OBJ = null; } }
if (GLOBAL_OBJ) GLOBAL_OBJ.__JS_SPIDER__ = SPIDER;
if (typeof module !== "undefined" && module && module.exports) module.exports = SPIDER;
})();
