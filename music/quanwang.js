/* =====================================================================
   映匣 / TVBox type 3 单文件 JS 爬虫 —— 全网音乐 v1.0.0
   作者：Bolinxxlin

   一个文件就是一条音乐源，零外部依赖，纯 ES5（无 import/export、无
   let/const/箭头函数/模板字符串/async/class/展开），兼容映匣
   iPhone / iPad / Apple TV / Mac 四端（QuickJS-ng 单线程）。

   三源合一：
     · 酷我  —— 搜索（search.kuwo.cn/r.s）＋ 解析（LX 星海 / antiserver / nmobi 三级回退）
     · 网易云 —— 搜索（cloudsearch/pc）＋ 榜单（playlist/detail）＋ 解析（LX 星海 wy）
     · 酷狗  —— 榜单（mobilecdn rank/list、rank/song）＋ 解析（LX 星海 kg）

   榜单 6 类（2026-11-29 实测全部 HTTP 200 且能出歌）：
     酷狗 TOP500 / 酷狗 DJ热歌榜 / 酷狗 短视频收藏榜
     网易 热歌榜 / 网易 新歌榜 / 网易 飙升榜

   播放：320k MP3 优先，失败自动降 128k，再跨源按「歌名＋歌手」回退；
         实测 kw / wy 出 320k audio/mpeg（HTTP 206），kg 多为 128k。

   接口：init(ext) · home(filter) · homeVod() · category(tid,pg,filter,extend)
         · detail(ids) · search(wd,quick,pg) · play(flag,id,flags)
   导出：globalThis.__JS_SPIDER__ 与 module.exports（两种加载方式都认）
   ===================================================================== */

/* ===== 可调参数（不想改代码就留默认） ===== */
var MUSIC_TIMEOUT = 6000;   /* 毫秒，映匣 iOS 单请求硬超时 7 秒，留 1 秒余量 */
var MUSIC_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";

(function () {
"use strict";

var VERSION = "1.0.0";

/* =====================================================================
   一、常量
   ===================================================================== */
/* LX 星海统一解析接口：source=kg/kw/wy/qq/migu，两个域名互为备份 */
var LX_HOSTS = [
  "https://yy1.zddyr.top/lx/api/",
  "https://yy.zddyr.top/lx/api/"
];
var KW_SEARCH = "http://search.kuwo.cn/r.s";
var KW_PIC = "http://img1.kuwo.cn/star/albumcover/";
var KW_ANTI = "https://antiserver.kuwo.cn/anti.s?type=convert_url&format=mp3&response=url&rid=";
var KW_MOBI = "http://nmobi.kuwo.cn/mobi.s?f=web&source=kwplayer_ar_5.1.0.0_B_jiakong_vh.apk&type=convert_url_with_sign&br=320kmp3&rid=";
var WY_SEARCH = "https://music.163.com/api/cloudsearch/pc";
var WY_LIST = "https://music.163.com/api/playlist/detail?id=";
var KG_RANK_LIST = "http://mobilecdn.kugou.com/api/v3/rank/list?format=json&plat=0&page=1&pagesize=60";
var KG_RANK_SONG = "http://mobilecdn.kugou.com/api/v3/rank/song?format=json";

/* 首页 6 个榜单；id 前綴即音源，key 为上游榜单 id */
var CHARTS = [
  { id: "kg_8888",    name: "酷狗 TOP500",    src: "kg", key: "8888" },
  { id: "kg_24971",   name: "酷狗 DJ热歌榜",  src: "kg", key: "24971" },
  { id: "kg_52767",   name: "酷狗 短视频收藏榜", src: "kg", key: "52767" },
  { id: "wy_3778678", name: "网易 热歌榜",    src: "wy", key: "3778678" },
  { id: "wy_3779629", name: "网易 新歌榜",    src: "wy", key: "3779629" },
  { id: "wy_19723756", name: "网易 飙升榜",   src: "wy", key: "19723756" }
];

/* =====================================================================
   二、小工具
   ===================================================================== */
function S(v) { return v == null ? "" : String(v); }
function trim(v) { return S(v).replace(/^\s+|\s+$/g, ""); }
function hasOwn(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
function say() {
  if (typeof log !== "function") return;
  try { log.apply(null, arguments); } catch (e) { }
}
function enc(v) {
  try { return encodeURIComponent(S(v)); } catch (e) { return ""; }
}
function dec(v) {
  try { return decodeURIComponent(S(v)); } catch (e) { return S(v); }
}
function fmtDur(sec) {
  var n = parseInt(sec, 10) || 0;
  if (!n) return "";
  return Math.floor(n / 60) + ":" + ("0" + (n % 60)).slice(-2);
}
function srcName(src) {
  if (src === "kw") return "酷我音乐";
  if (src === "wy") return "网易云音乐";
  if (src === "kg") return "酷狗音乐";
  return "音乐";
}
/* 酷我 r.s 的伪 JSON 值里会有 &nbsp; \u0026 这类转义，统一还原 */
function unescapeText(t) {
  var s = S(t);
  s = s.replace(/\\u([0-9a-fA-F]{4})/g, function (m, h) {
    try { return String.fromCharCode(parseInt(h, 16)); } catch (e) { return m; }
  });
  s = s.replace(/\\'/g, "'").replace(/\\"/g, "\"");
  s = s.replace(/&nbsp;/gi, " ").replace(/&lt;/gi, "<").replace(/&gt;/gi, ">")
       .replace(/&quot;/gi, "\"").replace(/&#0?39;/g, "'").replace(/&#x27;/gi, "'")
       .replace(/&#(\d{1,6});/g, function (m, d) {
         try { return String.fromCharCode(parseInt(d, 10)); } catch (e) { return m; }
       })
       .replace(/&amp;/gi, "&");
  return trim(s);
}
function normName(t) {
  return S(t).toLowerCase()
    .replace(/[\s\-_·・.,，。!！?？'"“”‘’()（）\[\]【】<>《》~～&+*／\/|]/g, "");
}

/* =====================================================================
   三、HTTP（同步 req，永不抛出）＋ 记忆体快取
   ===================================================================== */
function net(url, opt) {
  opt = opt || {};
  var headers = { "User-Agent": MUSIC_UA };
  var extra = opt.headers || {}, k;
  for (k in extra) if (hasOwn(extra, k) && extra[k] != null) headers[k] = S(extra[k]);
  var out = { code: 0, content: "", json: null, error: "" };
  try {
    var options = {
      method: S(opt.method || (opt.body != null ? "POST" : "GET")).toUpperCase(),
      headers: headers,
      timeout: Number(opt.timeout) || MUSIC_TIMEOUT
    };
    if (opt.body != null) options.body = S(opt.body);
    var a = req(S(url), options);
    if (typeof a === "string") {
      out.content = a;
      out.code = a ? 200 : 0;
    } else if (a) {
      out.code = Number(a.code) || 0;
      var t = a.content != null ? a.content : "";
      if (typeof t !== "string") { try { t = JSON.stringify(t); } catch (e) { t = ""; } }
      out.content = t;
      if (a.failed) out.error = S(a.failed);
      else if (a.error) out.error = S(a.error);
    }
  } catch (e) {
    out.error = S(e && e.message || e);
    say("[音乐] 请求异常 " + S(url) + "：" + out.error);
  }
  if (out.content) { try { out.json = JSON.parse(out.content); } catch (e2) { out.json = null; } }
  return out;
}

var CACHE = {
  m: {}, n: 0,
  get: function (k) {
    var e = this.m[k];
    if (!e) return null;
    if (e.t < (new Date()).getTime()) { delete this.m[k]; return null; }
    return e.v;
  },
  set: function (k, v, ttl) {
    if (this.n > 80) { this.m = {}; this.n = 0; }
    this.m[k] = { v: v, t: (new Date()).getTime() + (ttl || 120000) };
    this.n++;
    return v;
  }
};

/* =====================================================================
   四、歌曲 ID 编码
   vod_id = 源@上游ID@附加@歌名@歌手@封面@专辑@时长
   歌名/歌手/封面/专辑 全部 encodeURIComponent，故 @ $ # 不会冲突
   ===================================================================== */
function makeId(p) {
  return S(p.src) + "@" + S(p.key) + "@" + S(p.extra || "") + "@" + enc(p.name)
    + "@" + enc(p.artist) + "@" + enc(p.cover) + "@" + enc(p.album) + "@" + S(p.dur || "");
}
function parseId(id) {
  var a = S(id).split("@");
  return {
    src: S(a[0]),
    key: S(a[1]),
    extra: S(a[2]),
    name: dec(a[3]),
    artist: dec(a[4]),
    cover: dec(a[5]),
    album: dec(a[6]),
    dur: S(a[7])
  };
}

function vodOf(p) {
  var id = makeId(p);
  var name = p.name || "未知歌曲";
  var remark = p.artist || "未知歌手";
  if (p.album) remark += " · " + p.album;
  var content = "来源：" + srcName(p.src);
  if (p.dur && fmtDur(p.dur)) content += "／时长：" + fmtDur(p.dur);
  if (p.album) content += "／专辑：" + p.album;
  return {
    vod_id: id,
    vod_name: name,
    vod_pic: p.cover || "",
    vod_remarks: remark,
    vod_content: content,
    vod_actor: p.artist || "",
    vod_year: "",
    vod_area: "",
    vod_lang: "",
    vod_play_from: "高品质 320K$$$标准 128K",
    vod_play_url: "播放$" + id + "$$$" + "播放$" + id
  };
}

/* =====================================================================
   五、榜单
   ===================================================================== */
function chartById(tid) {
  var t = S(tid);
  for (var i = 0; i < CHARTS.length; i++) if (CHARTS[i].id === t) return CHARTS[i];
  return null;
}

/* 酷狗榜单：rank/song 原生分页，一页 30 首 */
function kgRank(rankid, page) {
  var url = KG_RANK_SONG + "&rankid=" + enc(rankid) + "&plat=0&page=" + page + "&pagesize=30&version=9108";
  var d = net(url, { timeout: MUSIC_TIMEOUT }).json;
  var list = (d && d.data && d.data.info) ? d.data.info : [];
  var out = [], i, it, fn, parts, artist, title, cov, h;
  for (i = 0; i < list.length; i++) {
    it = list[i] || {};
    h = S(it.hash);
    if (!h) continue;
    fn = S(it.filename);
    artist = "";
    title = S(it.songname);
    if (fn.indexOf(" - ") > 0) {
      parts = fn.split(" - ");
      artist = trim(parts[0]);
      if (!title) title = trim(parts.slice(1).join(" - "));
    }
    if (!artist) artist = S(it.singername);
    cov = S(it.album_sizable_cover || it.sizable_cover || it.cover || "");
    cov = cov.replace("{size}", "400");
    out.push({
      src: "kg",
      key: h,
      extra: S(it.album_id) + "," + S(it.hash_high || it["320hash"] || "") + "," + S(it.sqhash || ""),
      name: title || "未知歌曲",
      artist: artist || "未知歌手",
      cover: cov,
      album: S(it.album_name || ""),
      dur: S(it.duration || "")
    });
  }
  return out;
}

/* 网易榜单：playlist/detail 一次给 100 首，本地切片分页 */
function wyChart(playlistId, page) {
  var key = "wyc:" + playlistId;
  var tracks = CACHE.get(key);
  if (!tracks) {
    var d = net(WY_LIST + enc(playlistId), { timeout: MUSIC_TIMEOUT }).json;
    var r = d && d.result ? d.result : (d && d.playlist ? d.playlist : null);
    tracks = (r && r.tracks) ? r.tracks : [];
    if (tracks.length) CACHE.set(key, tracks, 180000);
  }
  var start = (page - 1) * 30, out = [], i, s;
  for (i = start; i < tracks.length && i < start + 30; i++) {
    s = wySong(tracks[i]);
    if (s) out.push(s);
  }
  return out;
}

/* 网易单曲归一化（榜单用 artists/album，搜索用 ar/al） */
function wySong(t) {
  if (!t) return null;
  var ar = t.ar || t.artists || [];
  var names = [], i;
  for (i = 0; i < ar.length; i++) names.push(S((ar[i] || {}).name));
  var al = t.al || t.album || {};
  var cover = S(al.picUrl || al.blurPicUrl || "");
  if (cover.indexOf("http://") === 0) cover = "https://" + cover.slice(7);
  var dur = Number(t.dt || t.duration || 0);
  if (dur > 100000) dur = Math.round(dur / 1000);
  return {
    src: "wy",
    key: S(t.id),
    extra: "",
    name: S(t.name) || "未知歌曲",
    artist: names.join("/") || "未知歌手",
    cover: cover,
    album: S(al.name || ""),
    dur: String(dur || "")
  };
}

function chartPage(chart, page) {
  var key = "c:" + chart.id + ":" + page;
  var hit = CACHE.get(key);
  if (hit) return hit;
  var out = chart.src === "kg" ? kgRank(chart.key, page) : wyChart(chart.key, page);
  CACHE.set(key, out, 180000);
  return out;
}

/* =====================================================================
   六、搜索
   ===================================================================== */
/* 酷我旧版搜索：伪 JSON（键值单引号），按 "},{" 切块再逐字段取 */
function kwField(chunk, key) {
  var re = new RegExp("'" + key + "':'((?:[^'\\\\]|\\\\.)*)'");
  var m = re.exec(chunk);
  return m ? m[1] : "";
}

function kwSearch(wd, pn, rn) {
  var url = KW_SEARCH + "?all=" + enc(wd) + "&ft=music&rformat=json&encoding=utf8"
    + "&pn=" + (parseInt(pn, 10) || 0) + "&rn=" + (rn || 30) + "&vipver=1";
  var r = net(url, { timeout: MUSIC_TIMEOUT });
  var text = r.content, out = [], chunks, i, c, rid, pic;
  if (!text) return out;
  chunks = text.split("},{");
  for (i = 0; i < chunks.length; i++) {
    c = chunks[i];
    rid = kwField(c, "MUSICRID").replace(/^MUSIC_/, "");
    if (!rid) continue;
    pic = kwField(c, "web_albumpic_short") || kwField(c, "MVPIC");
    out.push({
      src: "kw",
      key: rid,
      extra: "",
      name: unescapeText(kwField(c, "NAME")) || "未知歌曲",
      artist: unescapeText(kwField(c, "ARTIST")) || "未知歌手",
      cover: pic ? KW_PIC + pic : "",
      album: unescapeText(kwField(c, "ALBUM")),
      dur: kwField(c, "DURATION")
    });
  }
  return out;
}

/* 网易新版搜索：真 JSON，自带专辑封面 */
function wySearch(wd, offset, limit) {
  var url = WY_SEARCH + "?s=" + enc(wd) + "&type=1&limit=" + (limit || 20) + "&offset=" + (offset || 0);
  var d = net(url, { timeout: MUSIC_TIMEOUT }).json;
  var songs = (d && d.result && d.result.songs) ? d.result.songs : [];
  var out = [], i, s;
  for (i = 0; i < songs.length; i++) {
    s = wySong(songs[i]);
    if (s && s.key) out.push(s);
  }
  return out;
}

function search(wd, quick, pg) {
  var q = trim(wd);
  var page = Math.max(1, parseInt(pg, 10) || 1);
  if (!q) return { list: [] };
  var ck = "s:" + q + "|" + page + "|" + (quick ? 1 : 0);
  var hit = CACHE.get(ck);
  if (hit) return { page: page, pagecount: page + 1, limit: 30, list: hit };

  var all = [], seen = {}, i, v;
  function push(list) {
    for (var j = 0; j < list.length; j++) {
      v = list[j];
      var k = normName(v.name) + "|" + normName(v.artist);
      if (seen[k]) continue;
      seen[k] = 1;
      all.push(v);
    }
  }
  /* 酷我优先：中文歌匹配最准、320k 解析最稳。quick 模式减半取数，仍并上网易 */
  try { push(kwSearch(q, page - 1, quick ? 15 : 30)); } catch (e) { say("[音乐] 酷我搜索失败：" + S(e && e.message || e)); }
  try { push(wySearch(q, (page - 1) * (quick ? 10 : 20), quick ? 10 : 20)); } catch (e2) { say("[音乐] 网易搜索失败：" + S(e2 && e2.message || e2)); }
  if (all.length) CACHE.set(ck, all, 120000);

  var vods = [];
  for (i = 0; i < all.length; i++) vods.push(vodOf(all[i]));
  return { page: page, pagecount: all.length >= 20 ? page + 1 : page, limit: all.length, list: vods };
}

/* =====================================================================
   七、分类 / 详情
   ===================================================================== */
function category(tid, page, filter, extend) {
  var chart = chartById(tid) || CHARTS[0];
  var p = Math.max(1, parseInt(page, 10) || 1);
  var songs = chartPage(chart, p);
  var vods = [], i;
  for (i = 0; i < songs.length; i++) vods.push(vodOf(songs[i]));
  return {
    page: p,
    pagecount: songs.length >= 30 ? p + 1 : p,
    limit: 30,
    total: 0,
    list: vods
  };
}

function detail(ids) {
  var raw = (ids && typeof ids !== "string" && ids.length !== undefined) ? ids[0] : ids;
  var p = parseId(raw);
  if (!p.key) throw new Error("无效的歌曲 ID");
  return { list: [vodOf(p)] };
}

/* =====================================================================
   八、解析播放地址
   ===================================================================== */
function lx(src, key, extra, quality) {
  var qs, i, d, u, parts;
  if (src === "kg") {
    parts = S(extra).split(",");
    qs = "source=kg&quality=" + quality + "&songmid=" + enc(key)
      + "&albumId=" + enc(parts[0] || "")
      + "&hash=" + enc(parts[1] || key)
      + "&hq=" + enc(parts[1] || "")
      + "&sq=" + enc(parts[2] || "");
  } else {
    qs = "source=" + src + "&quality=" + quality + "&id=" + enc(key);
  }
  for (i = 0; i < LX_HOSTS.length; i++) {
    d = net(LX_HOSTS[i] + "?" + qs, { timeout: 5000 }).json;
    if (d && Number(d.code) === 200 && d.url) {
      u = S(d.url);
      if (/^https?:\/\//i.test(u)) {
        if (d.quality_fallback) say("[音乐] " + src + " " + key + " 请求 " + quality + "，回退 " + S(d.quality));
        return u;
      }
    }
  }
  return "";
}

/* 酷我 antiserver：返回纯文本直链（128k，兜底） */
function kwAnti(rid) {
  var r = net(KW_ANTI + enc("MUSIC_" + rid), { timeout: 5000 });
  var t = trim(r.content);
  if (/^https?:\/\/[^\s"']+$/i.test(t)) return t;
  return "";
}

/* 酷我 nmobi 带签：返回 JSON，最末级兜底 */
function kwMobi(rid) {
  var d = net(KW_MOBI + enc(rid), { timeout: 5000 }).json;
  var u = (d && d.data && d.data.url) ? S(d.data.url) : "";
  return /^https?:\/\//i.test(u) ? u : "";
}

function pickBest(list, p) {
  var n = normName(p.name), a = normName(p.artist);
  var best = null, score = -1, i, it, inName, inArt, sc;
  for (i = 0; i < list.length; i++) {
    it = list[i];
    inName = normName(it.name);
    inArt = normName(it.artist);
    sc = 0;
    if (inName && inName === n) sc += 100;
    else if (inName && n && (inName.indexOf(n) >= 0 || n.indexOf(inName) >= 0)) sc += 50;
    if (a && inArt && (inArt.indexOf(a) >= 0 || a.indexOf(inArt) >= 0)) sc += 40;
    if (sc > score) { score = sc; best = it; }
  }
  return score >= 50 ? best : null;
}

/* 跨源回退：按「歌名 歌手」在另一家搜索后再解析 */
function byName(p, src) {
  var wd = trim(S(p.name) + " " + S(p.artist));
  if (!wd) return "";
  var list = src === "kw" ? kwSearch(wd, 0, 10) : wySearch(wd, 0, 10);
  var best = pickBest(list, p);
  if (!best) return "";
  var u = "";
  if (src === "kw") {
    u = lx("kw", best.key, "", "320k") || lx("kw", best.key, "", "128k") || kwAnti(best.key);
  } else {
    u = lx("wy", best.key, "", "320k") || lx("wy", best.key, "", "128k");
  }
  if (u) say("[音乐] 跨源回退命中 " + srcName(src) + "：" + best.name + " - " + best.artist);
  return u;
}

function resolveSong(p, high) {
  var order = high ? ["320k", "128k"] : ["128k", "320k"];
  var i, u;
  if (p.src === "kw") {
    for (i = 0; i < order.length; i++) { u = lx("kw", p.key, "", order[i]); if (u) return u; }
    u = kwAnti(p.key); if (u) return u;
    u = kwMobi(p.key); if (u) return u;
    return byName(p, "wy");
  }
  if (p.src === "wy") {
    for (i = 0; i < order.length; i++) { u = lx("wy", p.key, "", order[i]); if (u) return u; }
    return byName(p, "kw");
  }
  for (i = 0; i < order.length; i++) { u = lx("kg", p.key, p.extra, order[i]); if (u) return u; }
  return byName(p, "kw");
}

function play(flag, address, flags) {
  var id = S(address);
  if (id.indexOf("$") >= 0) id = id.slice(id.lastIndexOf("$") + 1);
  var p = parseId(id);
  if (!p.key) throw new Error("播放地址为空");
  var high = S(flag).indexOf("128") < 0;
  say("[音乐] 播放 " + p.name + " - " + p.artist + "（" + srcName(p.src) + "）");
  var url = resolveSong(p, high);
  if (!url) throw new Error("解析失败：" + p.name + " 暂无可播地址（" + srcName(p.src) + "）");
  return { parse: 0, url: url, header: { "User-Agent": MUSIC_UA } };
}

/* =====================================================================
   九、首页
   ===================================================================== */
function init(ext) {
  var o = ext;
  if (typeof o === "string") {
    var t = trim(o);
    if (t.charAt(0) === "{") { try { o = JSON.parse(t); } catch (e) { o = null; } }
    else if (t) o = { timeout: t };
  }
  if (o && typeof o === "object") {
    if (o.timeout) MUSIC_TIMEOUT = Number(o.timeout) || MUSIC_TIMEOUT;
    if (o.ua) MUSIC_UA = S(o.ua);
  }
  say("[音乐] v" + VERSION + " 启动 · 酷我/网易/酷狗 三源");
}

function classes() {
  var out = [], i;
  for (i = 0; i < CHARTS.length; i++) out.push({ type_id: CHARTS[i].id, type_name: CHARTS[i].name });
  return out;
}

function homeList(limit) {
  var list = [], i, vods = [], seen = {}, v;
  try { list = chartPage(CHARTS[3], 1); } catch (e) { list = []; }          /* 网易热歌榜 */
  if (!list.length) { try { list = chartPage(CHARTS[0], 1); } catch (e2) { list = []; } }  /* 退酷狗 TOP500 */
  for (i = 0; i < list.length && vods.length < (limit || 12); i++) {
    v = vodOf(list[i]);
    if (seen[v.vod_id]) continue;
    seen[v.vod_id] = 1;
    vods.push(v);
  }
  return vods;
}

function home(filter) {
  return { class: classes(), filters: {}, list: homeList(12) };
}

function homeVod() {
  return { list: homeList(12) };
}

/* =====================================================================
   十、导出（映匣 __JS_SPIDER__ ＋ 标准 CommonJS module.exports）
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

var GLOBAL_OBJ = null;
if (typeof globalThis !== "undefined") GLOBAL_OBJ = globalThis;
else if (typeof self !== "undefined") GLOBAL_OBJ = self;
else if (typeof global !== "undefined") GLOBAL_OBJ = global;
else if (typeof window !== "undefined") GLOBAL_OBJ = window;
if (!GLOBAL_OBJ) { try { GLOBAL_OBJ = Function("return this")(); } catch (e) { GLOBAL_OBJ = null; } }
if (GLOBAL_OBJ) GLOBAL_OBJ.__JS_SPIDER__ = SPIDER;
if (typeof module !== "undefined" && module && module.exports) module.exports = SPIDER;
})();
