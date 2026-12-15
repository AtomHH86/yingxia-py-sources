/* =====================================================================
   SupJAV — 映匣 / CatVod / TVBox type 3 单文件 JS 爬虫 v1.0.0
   作者：Bolinxxlin

   一个文件就是一条源，零外部依赖：
     ① 映匣（iPhone / iPad / Apple TV / Mac）：「文件」App 点开本 .js → 分享 → 用映匣打开，
        或 设置 › 新增订阅 › 从文件导入
     ② TVBox / FongMi / STV 等：sites 里写
        {"key":"supjav","name":"SupJAV","type":3,"api":"<本文件URL>"}
   只用运行时自带的同步 req(url, options)，不 import/export、不用 Node、
   不用 drpy2.min.js，也不依赖 pdfa / pdfh / pd（HTML 解析全部自带）。

   接口：init(ext) · home(filter) · homeVod() · category(tid,pg,filter,extend)
         · detail(ids) · search(wd,quick,pg) · play(flag,id)
   导出：globalThis.__JS_SPIDER__ 与 module.exports（两种加载方式都认）

   站点（2026-11-28 实测，未登录、机房 IP）：
     · 首页 https://supjav.blog/ 200，.box-item 卡片 36 张（多段拼接）
     · 分类 chinese / censored / category/uncensored-jav / category/reducing-mosaic
       / amateur / category/fc2 / english-subtitles 均有卡片（英文字幕要短网址 english-subtitles）
     · 搜索 /search?keyword=xx 200，12 张卡片；分页用 ?page=N
     · 详情页 h1 标题、og:image、og:description、内嵌 iframe 播放器
     · 播放器页 https://upload18.to/play/index/{slug} 用桌面 UA 会撞 Cloudflare 验证，
       换 iPhone Safari UA 后实测 200，PLAYER_CONFIG.m3u8 里的 helvid.com 直链
       实测 200 / #EXTM3U（实测于 2026-11-29 00:20）。若个别网络仍被拦，
       把浏览器 Cookie 填到 SUPJAV_COOKIE，或退回 {parse:1} 由播放器网页嗅探。
   ===================================================================== */
var SUPJAV_HOST = "https://supjav.blog";
var SUPJAV_EMBED_API = "https://lk1.supremejav.com/supjav.php";
var SUPJAV_COOKIE = "";        /* 触发 Cloudflare 验证时，把浏览器 Cookie（如 cf_clearance）填这里 */
var SUPJAV_TIMEOUT = 15000;    /* 毫秒 */

(function () {
"use strict";

var VERSION = "1.0.0";
/* 站点与播放器站 upload18.to 对桌面 UA 会发 Cloudflare 验证；iPhone Safari UA 实测稳定 200 */
var UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
var CFG = { host: SUPJAV_HOST, cookie: SUPJAV_COOKIE, timeout: SUPJAV_TIMEOUT };

/* 分类：id → 站内路径。latest 是首页，其余是 2026-11-28 实测有卡片的路径 */
var CATS = [
  { id: "latest", name: "最新发布", path: "" },
  { id: "chinese", name: "中文字幕", path: "/chinese" },
  { id: "censored", name: "有码 JAV", path: "/censored" },
  { id: "uncensored", name: "无码 JAV", path: "/category/uncensored-jav" },
  { id: "reducing-mosaic", name: "流出无码", path: "/category/reducing-mosaic" },
  { id: "amateur", name: "素人精选", path: "/amateur" },
  { id: "fc2", name: "FC2 专区", path: "/category/fc2" },
  { id: "english", name: "英文字幕", path: "/english-subtitles" }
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
    "Referer": CFG.host + "/",
    "Sec-Fetch-Mode": "navigate",
    "Sec-Fetch-Dest": "iframe",
    "Sec-Fetch-Site": "cross-site",
    "Upgrade-Insecure-Requests": "1"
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
      say("[SupJAV] " + out.error);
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
  if (r.error) { say("[SupJAV] 请求失败 " + url + "：" + r.error); return ""; }
  if (r.code && (r.code < 200 || r.code >= 300)) {
    say("[SupJAV] HTTP " + r.code + " " + url);
    if (!r.content) return "";
  }
  if (isChallenge(r.content)) {
    say("[SupJAV] 命中 Cloudflare 验证：" + url + "（可在文件顶部 SUPJAV_COOKIE 填浏览器 Cookie）");
    return "";
  }
  return r.content;
}

/* =====================================================================
   三、列表卡片（.box-item）
   ===================================================================== */
function contentPath(href, baseUrl) {
  var abs = resolve(baseUrl || CFG.host, href);
  if (!abs || !/^https?:\/\//i.test(abs)) return "";
  var site = originOf(CFG.host);
  var origin = originOf(abs);
  var path = abs.slice(origin.length).split("#")[0];
  if (origin && origin !== site) {
    /* 外站：只认长得像影片详情的网址 */
    return /\/(?:video|videos|archives|jav)\/[^\/?#]+/i.test(path) ? abs : "";
  }
  path = path.replace(/^\/(?:zh|ja|en)\//i, "/");
  var m = /^\/video\.php\?slug=([^&#]+)/i.exec(path);
  if (m) return "/video.php?slug=" + m[1];
  path = path.replace(/\/+$/, "");
  return path || "/";
}

function isContentPath(p) {
  if (!p) return false;
  var path = p;
  if (/^https?:\/\//i.test(p)) {
    var origin = originOf(p);
    path = p.slice(origin.length).split("#")[0];
  }
  if (/^\/(?:zh\/|ja\/|en\/)?(?:category|tag|page|popular|wp-admin|wp-json|feed|author|search|chinese|censored|uncensored|uncensored-leaked|amateur|fc2|english-subtitles|reducing-mosaic)(?:\/|$)/i.test(path)) return false;
  if (/^\/(?:zh\/|ja\/|en\/)?video\.php\?slug=[^&#]+$/i.test(path)) return true;
  if (/^\/(?:zh\/|ja\/|en\/)?\d+\.html$/i.test(path)) return true;
  if (/^\/(?:zh\/|ja\/|en\/)?(?:video|videos|archives|jav)\/[^\/?#]+\/?$/i.test(path)) return true;
  return false;
}

function isAdUrl(url) {
  return /(doubleclick|googlesyndication|google-analytics|adsco\.re|exoclick|juicyads|trafficjunky|popads|popcash|magsrv|realsrv|syndication|histats|cnzz|baidu\.com)/i.test(S(url));
}

function validTitle(t) {
  var s = clean(t);
  if (!s || s.length < 4) return false;
  if (/^(popular|latest|more|read more|watch now|jav|hd|4k|\d+)$/i.test(s)) return false;
  return true;
}

function remarksOf(title) {
  var m = /\b([0-9]{0,3}[A-Z]{2,6}[-_]\d{2,5}|FC2[-_ ]?PPV[-_ ]?\d+)\b/i.exec(S(title));
  return m ? m[1].replace(/[_ ]/g, "-").toUpperCase() : "";
}

function parseList(html, baseUrl) {
  var list = [], seen = {}, marks = [], re = /class=["'][^"']*\bbox-item\b[^"']*["']/gi, m;
  while ((m = re.exec(html))) marks.push(m.index);
  if (!marks.length) return list;

  for (var i = 0; i < marks.length; i++) {
    var end = (i + 1 < marks.length) ? marks[i + 1] : Math.min(html.length, marks[i] + 6000);
    var chunk = html.slice(marks[i], end);

    /* 卡片里的内容链接 */
    var id = "", aRe = /<a\b[^>]*>/gi, a;
    while ((a = aRe.exec(chunk))) {
      var h = attr(a[0], "href");
      if (!h) continue;
      var p = contentPath(h, baseUrl);
      if (p && isContentPath(p)) { id = p; break; }
    }
    if (!id || seen[id]) continue;

    /* 标题 / 封面 */
    var title = "", poster = "";
    var imgRe = /<img\b[^>]*>/gi, im;
    while ((im = imgRe.exec(chunk))) {
      if (!poster) {
        var src = attr(im[0], "data-src") || attr(im[0], "data-original") ||
          attr(im[0], "data-lazy-src") || attr(im[0], "src");
        if (src) poster = resolve(baseUrl || CFG.host, src);
      }
      if (!title) {
        var alt = clean(attr(im[0], "alt"));
        if (validTitle(alt)) title = alt;
      }
      if (title && poster) break;
    }
    if (!title) {
      var aTextRe = /<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, at;
      while ((at = aTextRe.exec(chunk))) {
        if (contentPath(at[1], baseUrl) !== id) continue;
        var t = clean(at[2]);
        if (validTitle(t)) { title = t; break; }
        var ta = attr(at[0], "title");
        if (validTitle(ta)) { title = ta; break; }
      }
    }
    if (!title) continue;

    seen[id] = 1;
    var vod = { vod_id: id, vod_name: title.slice(0, 240), vod_pic: poster || "" };
    var remarks = remarksOf(title);
    if (remarks) vod.vod_remarks = remarks;
    list.push(vod);
  }
  return list;
}

/* 分页：站点把最后一页写在分页条里（?page=13224），直接取最大值当 pagecount */
function lastPage(html, page) {
  var re = /[?&]page=(\d{1,7})(?:["'&\s]|$)/g, m, max = 0;
  while ((m = re.exec(html))) {
    var n = parseInt(m[1], 10) || 0;
    if (n > max && n < 100000) max = n;
  }
  return max > page ? max : page;
}

function pageResult(list, page, pagecount) {
  return { page: page, pagecount: pagecount, limit: list.length, total: list.length, list: list };
}

/* =====================================================================
   四、详情与线路
   ===================================================================== */
function detailTitle(html) {
  var t = clean((/<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html) || [])[1]);
  if (!t) {
    var og = /<meta[^>]*property=["']og:title["'][^>]*content=["']([^"']*)["']/i.exec(html);
    if (og) t = clean(og[1]);
  }
  if (!t) {
    var tt = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
    if (tt) t = clean(tt[1]);
  }
  return t.replace(/\s*[-|]\s*Supjav.*$/i, "").replace(/\s*[-|]\s*免费在线观看.*$/i, "").replace(/^\s+|\s+$/g, "");
}

function detailPoster(html, baseUrl) {
  var og = /<meta[^>]*property=["']og:image["'][^>]*>/i.exec(html);
  if (og) {
    var u = resolve(baseUrl, attr(og[0], "content"));
    if (u) return u;
  }
  var img = /<img\b[^>]*class=["'][^"']*(?:poster|cover|wp-post-image)[^"']*["'][^>]*>/i.exec(html) ||
    /<img\b[^>]*>/i.exec(html);
  if (img) {
    var src = attr(img[0], "data-original") || attr(img[0], "data-src") || attr(img[0], "src");
    return resolve(baseUrl, src);
  }
  return "";
}

function detailSummary(html) {
  /* 先用 meta 描述（站点每页都有，干净）；没有才退到正文区段落 */
  var d = /<meta[^>]*property=["']og:description["'][^>]*content=["']([^"']*)["']/i.exec(html) ||
    /<meta[^>]*name=["']description["'][^>]*content=["']([^"']*)["']/i.exec(html);
  var text = d ? clean(d[1]) : "";
  if (text.length >= 8) return text.slice(0, 600);

  var box = /<div[^>]*class=["'][^"']*post-meta[^"']*["'][^>]*>([\s\S]*?)<\/div>/i.exec(html);
  if (!box) return text;
  var lines = [], re = /<(p|li)\b[^>]*>([\s\S]*?)<\/\1>/gi, m, guard = 0;
  while ((m = re.exec(box[1])) && guard < 60) {
    guard++;
    var t = clean(m[2]);
    if (t.length > 8 && t.length < 300 && t.indexOf("{{") < 0 && lines.indexOf(t) < 0) lines.push(t);
    if (lines.length >= 4) break;
  }
  return lines.length ? lines.join("\n") : text;
}

function detailUrlFromHtml(html) {
  var u = "";
  var m = /<link[^>]*rel=["']canonical["'][^>]*>/i.exec(html) || /<meta[^>]*property=["']og:url["'][^>]*>/i.exec(html);
  if (m) u = /rel=["']canonical["']/i.test(m[0]) ? attr(m[0], "href") : attr(m[0], "content");
  u = resolve(CFG.host, u);
  return u ? u.replace(/([^:])\/{2,}/g, "$1/") : "";
}

function collectServers(html) {
  var servers = [], byName = {}, re = /<a\b[^>]*\bdata-link=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, m;
  while ((m = re.exec(html))) {
    var token = trim(m[1]);
    if (!token) continue;
    var name = clean(m[2]) || ("线路 " + (servers.length + 1));
    if (!byName[name]) {
      byName[name] = { name: name, tokens: [] };
      servers.push(byName[name]);
    }
    if (byName[name].tokens.indexOf(token) < 0) byName[name].tokens.push(token);
  }
  return servers;
}

function detectEmbedApi(html) {
  var m = /https?:\/\/[a-zA-Z0-9.\-]+\/supjav\.php/i.exec(html);
  return m ? m[0] : SUPJAV_EMBED_API;
}

function buildGroups(html, detailUrl) {
  var froms = [], urls = [], i, j;

  /* 1) 详情页的线路按钮（有些日子/有些片子才有） */
  var servers = collectServers(html);
  if (servers.length) {
    for (i = 0; i < servers.length; i++) {
      var tokens = servers[i].tokens, eps = [];
      for (j = 0; j < tokens.length; j++) {
        var epName = tokens.length > 1 ? ("CD " + (j + 1)) : "正片";
        eps.push(epName + "$datalink:" + encodeURIComponent(tokens[j]) + ":" + encodeURIComponent(detectEmbedApi(html)));
      }
      froms.push("线路 " + servers[i].name);
      urls.push(eps.join("#"));
    }
    return { froms: froms, urls: urls };
  }

  /* 2) 页面内嵌 iframe 播放器 */
  var seen = {}, n = 0, fRe = /<iframe\b[^>]*>/gi, f;
  while ((f = fRe.exec(html))) {
    var src = attr(f[0], "src") || attr(f[0], "data-src") || attr(f[0], "data-lazy-src");
    var abs = resolve(detailUrl || CFG.host, src);
    if (!abs || isAdUrl(abs) || seen[abs]) continue;
    seen[abs] = 1;
    n++;
    froms.push("播放器线路 " + n);
    urls.push("正片$iframe:" + encodeURIComponent(abs));
  }

  /* 3) 兜底：把详情页当播放页交给播放器 */
  if (!froms.length && detailUrl) {
    froms.push("默认线路");
    urls.push("正片$" + detailUrl);
  }
  return { froms: froms, urls: urls };
}

/* =====================================================================
   五、播放地址扫描
   ===================================================================== */
function isDirectMedia(url) {
  var s = trim(url);
  if (!s) return false;
  if (/\.(m3u8|mp4|mkv|flv|webm)(\?.*)?$/i.test(s)) return true;
  if (/\/get_video\?id=.*&token=/i.test(s)) return true;
  if (/\/(hls|m3u8|master\.txt)\b/i.test(s) && !/\.html?(\?|$)/i.test(s)) return true;
  return false;
}

function mediaUrl(rawUrl, refererUrl) {
  var s = S(rawUrl)
    .replace(/\\u002[fF]/g, "/")
    .replace(/\\u0026/g, "&")
    .replace(/\\\//g, "/")
    .replace(/&amp;/gi, "&")
    .trim();
  if (!s) return "";
  if (/^(?:https?%3a%2f%2f|%2f%2f)/i.test(s)) {
    try { s = decodeURIComponent(s); } catch (e) { }
  }
  var abs = resolve(refererUrl || CFG.host, s);
  return /^https?:\/\//i.test(abs) ? abs : "";
}

function playerConfigs(html) {
  var results = [], re = /(?:window\s*\.\s*)?PLAYER_CONFIG\s*=\s*/g, m, guard = 0;
  while ((m = re.exec(html)) && guard < 8) {
    guard++;
    var start = re.lastIndex;
    while (start < html.length && /\s/.test(html.charAt(start))) start++;
    if (html.charAt(start) !== "{") continue;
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
          try { results.push(JSON.parse(html.slice(start, i + 1))); } catch (e) { }
          re.lastIndex = i + 1;
          break;
        }
      }
    }
  }
  return results;
}

/* packer 解包：eval(function(p,a,c,k,e,d) 那类混淆块 —— 只置换字典，不执行任何脚本 */
function unpackPacker(p, a, c, k) {
  if (typeof p !== "string" || p.length > 262144 || !(a >= 2 && a <= 62) ||
    !(c >= 1 && c <= 10000) || !k || !k.length || k.length > 10000) return "";
  var chars = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
  function enc(num) {
    if (num < a) return chars.charAt(num);
    return enc(Math.floor(num / a)) + enc(num % a);
  }
  var dict = {}, idx = c, key;
  while (idx--) {
    key = enc(idx);
    dict[key] = k[idx] || key;
  }
  return p.replace(/\b\w+\b/g, function (word) {
    return hasOwn(dict, word) ? dict[word] : word;
  });
}

function unpackAll(html) {
  var out = [], re = /eval\(\s*function\s*\(\s*p\s*,\s*a\s*,\s*c\s*,\s*k\s*,\s*e\s*,\s*[dr]\s*\)\s*\{[\s\S]*?\}\s*\(\s*(['"])([\s\S]*?)\1\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(['"])([\s\S]*?)\5\.split\(\s*['"]\|['"]\s*\)/g;
  var m, guard = 0;
  while ((m = re.exec(html)) && guard < 16) {
    guard++;
    try {
      var text = unpackPacker(m[2], Number(m[3]), Number(m[4]), m[6].split("|"));
      if (text) out.push(text);
    } catch (e) { }
  }
  return out;
}

function unescapeJs(text) {
  return S(text)
    .replace(/\\u002[fF]/g, "/")
    .replace(/\\u0026/g, "&")
    .replace(/\\u003[dD]/g, "=")
    .replace(/\\u003[fF]/g, "?")
    .replace(/\\\//g, "/")
    .replace(/&amp;/gi, "&");
}

function scanStreams(html, pageUrl, add, queue, depth) {
  var i, m;

  var configs = playerConfigs(html);
  for (i = 0; i < configs.length; i++) {
    var c = configs[i] || {};
    if (typeof c.m3u8 === "string" && trim(c.m3u8)) add(c.m3u8, "HLS 播放器", pageUrl);
    if (typeof c.alternate720 === "string" && trim(c.alternate720)) add(c.alternate720, "HLS 备用", pageUrl);
    if (typeof c.file === "string" && trim(c.file)) add(c.file, "播放器线路", pageUrl);
  }

  var vids = html.match(/<(?:video|source)\b[^>]*>/gi) || [];
  for (i = 0; i < vids.length; i++) {
    var src = attr(vids[i], "src");
    if (src) add(src, "直连源", pageUrl);
  }

  var dataTags = html.match(/<[a-zA-Z][^>]*\bdata-(?:hash|video|m3u8|url)=["'][^"']+["'][^>]*>/gi) || [];
  for (i = 0; i < dataTags.length; i++) {
    var dv = attr(dataTags[i], "data-m3u8") || attr(dataTags[i], "data-video") || attr(dataTags[i], "data-hash");
    if (dv) add(dv, "直连源", pageUrl);
  }

  var frames = html.match(/<iframe\b[^>]*>/gi) || [];
  for (i = 0; i < frames.length; i++) {
    var fs = attr(frames[i], "src") || attr(frames[i], "data-src") || attr(frames[i], "data-lazy-src");
    var fa = resolve(pageUrl, fs);
    if (!fa || isAdUrl(fa)) continue;
    var dup = false;
    for (var q = 0; q < queue.length; q++) if (queue[q].url === fa) dup = true;
    if (!dup && depth < 2) queue.push({ url: fa, referer: pageUrl, depth: depth + 1 });
  }

  var combined = html;
  var packs = unpackAll(html);
  if (packs.length) combined += "\n" + packs.join("\n");
  var text = unescapeJs(combined);

  var absRe = /(?:https?:)?\/\/[a-zA-Z0-9._~:\/?#\[\]@!$&()*+,;=%-]+\.(?:m3u8|mp4)(?:\?[a-zA-Z0-9._~:\/?#\[\]@!$&()*+,;=%-]*)?/gi;
  while ((m = absRe.exec(text))) add(m[0], "HLS/MP4 线路", pageUrl);

  var fieldRe = /(?:urlPlay|video_url|hlsUrl|["']?(?:file|source|hls|mp4)["']?)\s*[:=]\s*["']((?:https?:)?\/\/[^"'\s<>]+)["']/gi;
  while ((m = fieldRe.exec(text))) {
    if (isDirectMedia(m[1])) add(m[1], "播放器线路", pageUrl);
  }

  var st = /get_video\?id=([a-zA-Z0-9_-]+)&expires=([0-9]+)&ip=([a-zA-Z0-9._-]+)&token=([a-zA-Z0-9_-]+)/i.exec(text);
  if (st) {
    add("https://streamtape.com/get_video?id=" + st[1] + "&expires=" + st[2] +
      "&ip=" + st[3] + "&token=" + st[4] + "&stream=1", "ST (Streamtape)", pageUrl);
  }

  var atobRe = /atob\(\s*["']([A-Za-z0-9+\/=]{20,})["']\s*\)/g;
  while ((m = atobRe.exec(text))) {
    var decoded = "";
    try { decoded = b64decode(m[1]); } catch (e) { decoded = ""; }
    if (!decoded) continue;
    if (isDirectMedia(decoded)) { add(decoded, "VOE/解密", pageUrl); continue; }
    var subRe = new RegExp(absRe.source, "gi"), sub;
    while ((sub = subRe.exec(decoded))) add(sub[0], "VOE/解密", pageUrl);
  }
}

function extractSources(html, currentUrl, refererUrl) {
  var sources = [], seen = {}, queue = [], guard = 0;

  function add(rawUrl, label, refOverride) {
    var ref = refOverride || currentUrl;
    var resolved = mediaUrl(rawUrl, ref);
    if (!resolved || seen[resolved] || isAdUrl(resolved)) return;
    if (/\.(js|css|png|jpe?g|webp|gif|svg|ico|woff2?|ttf|json|xml|vtt|srt)(?:[?#]|$)/i.test(resolved)) return;
    seen[resolved] = 1;
    sources.push({ url: resolved, name: label || ("线路 " + (sources.length + 1)), ref: ref });
  }

  if (!html) return sources;
  scanStreams(html, currentUrl, add, queue, 0);
  if (sources.length) return sources;

  var visited = {}, requested = 0;
  visited[currentUrl] = 1;
  while (queue.length && requested < 4) {
    var next = queue.shift();
    if (!next || visited[next.url] || next.depth > 2) continue;
    visited[next.url] = 1;
    requested++;
    var sub = getPage(next.url, next.referer);
    if (!sub) continue;
    scanStreams(sub, next.url, add, queue, next.depth);
    if (sources.length) return sources;
  }
  return sources;
}

function resolveDataLink(token, embedApi, detailUrl) {
  var code = trim(token).split("").reverse().join("");
  if (!code) return [];
  var api = trim(embedApi) || SUPJAV_EMBED_API;
  var url = api + (api.indexOf("?") >= 0 ? "&" : "?") + "c=" + encodeURIComponent(code);
  var referer = detailUrl || CFG.host + "/";
  var html = getPage(url, referer);
  if (!html) return [];
  return extractSources(html, url, referer);
}

function playHeader(ref) {
  var h = { "User-Agent": UA, "Referer": ref || (CFG.host + "/") };
  var o = originOf(ref || "");
  if (o) h["Origin"] = o;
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
  say("[SupJAV] v" + VERSION + " 启动 · 站点=" + CFG.host);
  return true;
}

function classes() {
  var out = [];
  for (var i = 0; i < CATS.length; i++) out.push({ type_id: CATS[i].id, type_name: CATS[i].name });
  return out;
}

function catOf(tid) {
  var t = trim(tid);
  for (var i = 0; i < CATS.length; i++) if (CATS[i].id === t) return CATS[i];
  return CATS[0];
}

function listPage(tid, page) {
  var cat = catOf(tid), p = Math.max(1, parseInt(page, 10) || 1);
  var url = CFG.host + cat.path + (p > 1 ? "?page=" + p : "");
  var r = http(url, { headers: { "Referer": CFG.host + "/" } });
  if (r.code === 404 || r.code === 410) {
    if (p > 1) return pageResult([], p, p);
    throw new Error("SupJAV 列表 HTTP " + r.code);
  }
  if (r.error) throw new Error("SupJAV 列表请求失败：" + r.error);
  if (isChallenge(r.content)) throw new Error("SupJAV 列表触发 Cloudflare 验证（可在文件顶部 SUPJAV_COOKIE 填 Cookie）");
  var html = r.content;
  if (!html) throw new Error("SupJAV 列表拿不到（" + url + "）");
  var list = parseList(html, url);
  if (!list.length && p > 1) return pageResult([], p, p);
  if (!list.length) throw new Error("SupJAV 列表没有卡片（站点结构可能变了）");
  return pageResult(list, p, lastPage(html, p));
}

function home(filter) {
  var list = [];
  try { list = listPage("latest", 1).list; }
  catch (e) { say("[SupJAV] 首页失败：" + S(e && e.message || e)); }
  return { class: classes(), filters: {}, list: list };
}

function homeVod() {
  try { return { list: listPage("latest", 1).list }; }
  catch (e) { say("[SupJAV] homeVod 失败：" + S(e && e.message || e)); }
  return { list: [] };
}

function category(tid, page, filter, extend) {
  return listPage(tid, page);
}

function search(wd, quick, page) {
  var q = trim(wd), p = Math.max(1, parseInt(page, 10) || 1);
  if (!q) return pageResult([], 1, 1);
  var url = CFG.host + "/search?keyword=" + encodeURIComponent(q) + (p > 1 ? "&page=" + p : "");
  var html = getPage(url, CFG.host + "/");
  if (!html) return pageResult([], p, p);
  var list = parseList(html, url);
  return pageResult(list, p, lastPage(html, p));
}

function detail(ids) {
  var raw = (ids && typeof ids !== "string" && ids.length !== undefined) ? ids[0] : ids;
  var text = trim(raw);
  if (text.indexOf("|") >= 0) text = text.slice(text.lastIndexOf("|") + 1);
  if (text.indexOf("$") >= 0) text = text.slice(text.lastIndexOf("$") + 1);
  var id = /^https?:\/\//i.test(text) ? text : (contentPath(text, CFG.host) || text);
  if (!id || !isContentPath(id)) throw new Error("SupJAV 影片编号无效：" + S(raw));
  var url = /^https?:\/\//i.test(id) ? id : CFG.host + id;
  var r = http(url, { headers: { "Referer": CFG.host + "/" } });
  if (r.error) throw new Error("SupJAV 详情页请求失败：" + r.error);
  if (isChallenge(r.content)) throw new Error("SupJAV 详情页触发 Cloudflare 验证（可在文件顶部 SUPJAV_COOKIE 填 Cookie）");
  if (r.code && (r.code < 200 || r.code >= 300)) throw new Error("SupJAV 详情页 HTTP " + r.code);
  var html = r.content;
  if (!html) throw new Error("SupJAV 详情页拿不到");

  var realUrl = detailUrlFromHtml(html) || url;
  var groups = buildGroups(html, realUrl);
  if (!groups.froms.length) throw new Error("SupJAV 详情页没有播放线路");
  var vod = {
    vod_id: id,
    vod_name: detailTitle(html) || id.replace(/^.*\//, ""),
    vod_pic: detailPoster(html, realUrl),
    vod_content: detailSummary(html),
    vod_play_from: groups.froms.join("$$$"),
    vod_play_url: groups.urls.join("$$$")
  };
  var code = remarksOf(vod.vod_name);
  if (code) vod.vod_remarks = code;
  say("[SupJAV] 详情 " + id + "：" + groups.froms.length + " 条线路");
  return { list: [vod] };
}

function play(flag, address) {
  var id = trim(address);
  if (id.indexOf("|") >= 0) id = id.slice(id.lastIndexOf("|") + 1);
  if (id.indexOf("$") >= 0) id = id.slice(id.lastIndexOf("$") + 1);
  if (!id) throw new Error("播放地址为空");

  if (isDirectMedia(id) && /^https?:\/\//i.test(id)) {
    return { parse: 0, url: id, header: playHeader(CFG.host + "/") };
  }

  if (id.indexOf("iframe:") === 0) {
    var pageUrl = "";
    try { pageUrl = decodeURIComponent(id.slice(7)); } catch (e) { pageUrl = ""; }
    if (!pageUrl) throw new Error("播放器地址无效");
    var html = getPage(pageUrl, pageUrl);
    var sources = extractSources(html, pageUrl, pageUrl);
    if (sources.length) return { parse: 0, url: sources[0].url, header: playHeader(sources[0].ref) };
    /* 播放器页挡爬虫时，交给播放器网页嗅探 */
    return { parse: 1, url: pageUrl, header: playHeader(pageUrl) };
  }

  if (id.indexOf("datalink:") === 0) {
    var rest = id.slice(9), sep = rest.indexOf(":");
    var token = sep < 0 ? rest : rest.slice(0, sep);
    var api = sep < 0 ? SUPJAV_EMBED_API : rest.slice(sep + 1);
    try { token = decodeURIComponent(token); } catch (e) { }
    try { api = decodeURIComponent(api); } catch (e) { }
    var found = resolveDataLink(token, api, CFG.host + "/");
    if (found.length) return { parse: 0, url: found[0].url, header: playHeader(found[0].ref) };
    throw new Error("SupJAV 线路解析失败（播放器未返回地址）");
  }

  var target = resolve(CFG.host, id);
  if (!target) throw new Error("播放地址无效：" + id);
  var pageHtml = getPage(target, target);
  var list = extractSources(pageHtml, target, target);
  if (list.length) return { parse: 0, url: list[0].url, header: playHeader(list[0].ref) };
  return { parse: 1, url: target, header: playHeader(target) };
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
