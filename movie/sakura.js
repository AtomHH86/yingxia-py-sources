// 樱花动漫 yhdm.one（映匣通用版）
// 作者：Bolinxxlin
// 版本：1.0.0
// 标识：yhdm-sakura-yingxia-generic（后续版本保持此标识不变）
// 适用：映匣（Yingxia）JavaScript 爬虫；Mac（Node）与 iPhone/iPad/Apple TV（QuickJS-ng 0.17）均可运行
// 功能：最近更新 / 日本·国产·欧美分类 / 题材筛选 / 分页 / 搜索 / 详情 / 多线路 HLS 取流
// 说明：
// - 站点为传统服务端渲染页面，列表与详情用 pdfh/pdfa 解析；取流走站内公开 JSON：
//   播放页 /vod-play/{番剧id}/{集id}.html 由前端请求 GET /_get_plays/{番剧id}/{集id}，
//   返回 video_plays[].play_data 即 m3u8 直链（多来源时逐条列出）。2026-12-09 实测全链通。
// - play() 每次现取 /_get_plays（地址短时效），不缓存；多来源时按来源名给出多条线路。
// - 纯 JS 实现，只用映匣 prelude 的 req / pdfh / pdfa / console，不使用 require / process / Intl / Node crypto。
// - 失败一律回可见诊断（带 HTTP 码与地址），不静默返回空数组。
// - 本文件只做公开页面采集；不登录、不绕过验证码、不解析付费内容。
// 本文件仅供学习与研究使用，请勿用于商业用途或侵犯他人合法权益。

"use strict";

const HOST = "https://yhdm.one";
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";

// 题材筛选项（站点 /list/?genre={slug}）
const GENRES = [
  { n: "全部", v: "" },
  { n: "热血", v: "re-xue" },
  { n: "奇幻", v: "qi-huan" },
  { n: "冒险", v: "mao-xian" },
  { n: "恋爱", v: "ai-qing" },
  { n: "日常", v: "ri-chang" },
  { n: "搞笑", v: "gao-xiao" },
  { n: "科幻", v: "ke-huan" },
  { n: "悬疑", v: "xuan-yi" },
  { n: "剧情", v: "ju-qing" },
  { n: "青春", v: "qing-chun" },
  { n: "温情", v: "wen-qing" },
  { n: "家庭", v: "jia-ting" },
  { n: "儿童", v: "er-tong" },
  { n: "短片", v: "duan-pian" }
];

function j(o) { return JSON.stringify(o); }
function logw(m) { try { console.log("[樱花] " + m); } catch (e) { /* 忽略 */ } }
function clean(s) { return String(s == null ? "" : s).replace(/\s+/g, " ").trim(); }
function abs(u) {
  const s = clean(u);
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) return s;
  if (s.charAt(0) === "/") return HOST + s;
  return HOST + "/" + s;
}
function stripTags(s) { return String(s == null ? "" : s).replace(/<[^>]*>/g, ""); }
function num(v, d) { const n = Number(v); return isFinite(n) ? n : d; }

function get(url, referer) {
  try {
    const r = req(url, {
      headers: {
        "User-Agent": UA,
        "Referer": referer || (HOST + "/"),
        "Accept": "text/html,application/json,*/*"
      },
      timeout: 15000
    });
    if (!r || !r.code) return { ok: false, code: 0, msg: "网络失败（无响应）" };
    if (r.code >= 400) return { ok: false, code: r.code, msg: "HTTP " + r.code };
    return { ok: true, code: r.code, body: String(r.content == null ? "" : r.content) };
  } catch (e) {
    return { ok: false, code: 0, msg: "请求异常：" + (e && e.message ? e.message : e) };
  }
}

function diagItem(msg, extra) {
  return {
    vod_id: "诊断",
    vod_name: "樱花动漫：" + msg,
    vod_remarks: "点进查看诊断",
    vod_content: String(extra || msg)
  };
}

// 通用列表项解析：按 <li> 分块，取 /vod/{id}.html、h6 标题、img 封面、简介
function parseList(html) {
  const out = [];
  const seen = {};
  const chunks = String(html || "").split(/<li[\s>]/i);
  for (let i = 1; i < chunks.length; i++) {
    const c = chunks[i];
    const m = c.match(/\/vod\/(\d+)\.html/);
    if (!m) continue;
    const id = m[1];
    if (seen[id]) continue;
    let title = "";
    const h6 = c.match(/<h6[^>]*>([\s\S]{0,200}?)<\/h6>/i);
    if (h6) title = clean(stripTags(h6[1]));
    if (!title) {
      const at = c.match(/<a[^>]+title=["']([^"']{1,120})["']/i);
      if (at) title = clean(at[1]);
    }
    if (!title) continue;
    seen[id] = 1;
    let pic = "";
    const im = c.match(/<img[^>]+src=["']([^"']+)["']/i);
    if (im) pic = abs(im[1]);
    const smalls = [];
    const sre = /<div[^>]*class=["'][^"']*\bsmall\b[^"']*["'][^>]*>([\s\S]{0,300}?)<\/div>/gi;
    let sm;
    while ((sm = sre.exec(c)) !== null) {
      const t = clean(stripTags(sm[1]));
      if (t) smalls.push(t);
    }
    out.push({
      vod_id: id,
      vod_name: title,
      vod_pic: pic,
      vod_remarks: smalls.length ? smalls[0] : "",
      vod_year: "",
      vod_area: "",
      vod_content: ""
    });
  }
  return out;
}

// 最近更新页（/latest/）解析：<a class="names" href="/vod-play/{番剧id}/{集id}.html"> + span.name / span.ep_name
function parseLatest(html) {
  const out = [];
  const seen = {};
  const chunks = String(html || "").split(/<li[\s>]/i);
  for (let i = 1; i < chunks.length; i++) {
    const c = chunks[i];
    const m = c.match(/\/vod-play\/(\d+)\/([A-Za-z0-9_-]+)\.html/);
    if (!m) continue;
    const id = m[1];
    if (seen[id]) continue;
    const nm = c.match(/<span[^>]*class=["'][^"']*\bname\b[^"']*["'][^>]*>([\s\S]{0,120}?)<\/span>/i);
    if (!nm) continue;
    const title = clean(stripTags(nm[1]));
    if (!title) continue;
    const epn = c.match(/<span[^>]*class=["'][^"']*\bep_name\b[^"']*["'][^>]*>([\s\S]{0,40}?)<\/span>/i);
    const reg = c.match(/<span[^>]*class=["'][^"']*\bregion\b[^"']*["'][^>]*>([\s\S]{0,20}?)<\/span>/i);
    seen[id] = 1;
    out.push({
      vod_id: id,
      vod_name: title,
      vod_pic: "",
      vod_remarks: epn ? clean(stripTags(epn[1])) : "",
      vod_year: "",
      vod_area: reg ? clean(stripTags(reg[1])) : "",
      vod_content: ""
    });
  }
  return out;
}

function itemOf(o) {
  return {
    vod_id: o.vod_id,
    vod_name: o.vod_name,
    vod_pic: o.vod_pic,
    vod_remarks: o.vod_remarks || "",
    vod_year: o.vod_year || "",
    vod_area: o.vod_area || "",
    vod_actor: "",
    vod_director: "",
    vod_content: ""
  };
}

async function init(ext) {
  let cfg = {};
  try { if (ext) cfg = typeof ext === "string" ? JSON.parse(ext) : ext; } catch (e) { cfg = {}; }
  if (cfg && cfg.debug) logw("初始化：" + JSON.stringify(cfg));
  return;
}

async function home() {
  const cls = [
    { type_id: "latest", type_name: "最近更新" },
    { type_id: "jp", type_name: "日本动漫" },
    { type_id: "cn", type_name: "国产动漫" },
    { type_id: "us", type_name: "欧美动漫" }
  ];
  const filters = {};
  for (let i = 0; i < cls.length; i++) {
    filters[cls[i].type_id] = [{ key: "genre", name: "题材", value: GENRES }];
  }
  return j({ class: cls, filters: filters });
}

async function homeVod() {
  const r = get(HOST + "/latest/");
  if (!r.ok) return j({ list: [diagItem("首页读取失败（" + r.msg + "）", HOST + "/latest/ 返回 " + r.msg)] });
  let rows = parseLatest(r.body);
  if (!rows.length) rows = parseList(r.body);
  rows = rows.slice(0, 24);
  if (!rows.length) return j({ list: [diagItem("首页没有解析到条目", "页面可能改版，需更新选择器")] });
  return j({ list: rows.map(itemOf) });
}

async function category(tid, pg, filter, extend) {
  const page = num(pg, 1) < 1 ? 1 : num(pg, 1);
  const ext = extend || {};
  let url;
  if (tid === "latest") {
    // 站点 /latest/ 不分页，改用「最近更新」排序的全量列表
    url = HOST + "/list/?order=update&page=" + page;
  } else {
    url = HOST + "/list/?country=" + encodeURIComponent(tid);
    if (ext.genre) url += "&genre=" + encodeURIComponent(String(ext.genre));
    url += "&page=" + page;
  }
  const r = get(url, HOST + "/");
  if (!r.ok) {
    return j({ page: page, pagecount: 1, limit: 30, total: 0, list: [diagItem("分类读取失败（" + r.msg + "）", url + " 返回 " + r.msg)] });
  }
  const rows = parseList(r.body);
  // 分页总数：页面底部分页链接 /list/?…&page=N 的最大值
  let maxPage = page;
  try {
    const links = pdfa(r.body, "a");
    for (let i = 0; i < links.length; i++) {
      const h = String(pdfh(links[i], "href") || "").replace(/&amp;/g, "&");
      const m = h.match(/[?&]page=(\d+)/);
      if (m) maxPage = Math.max(maxPage, parseInt(m[1], 10));
    }
  } catch (e) { /* 忽略 */ }
  if (!rows.length) {
    return j({ page: page, pagecount: page === 1 ? 1 : page - 1, limit: 30, total: 0, list: [] });
  }
  return j({
    page: page,
    pagecount: maxPage || 1,
    limit: rows.length,
    total: maxPage * rows.length,
    list: rows.map(itemOf)
  });
}

async function detail(id) {
  const vid = String(id || "").replace(/[^0-9]/g, "");
  if (!vid) return j({ list: [] });
  const url = HOST + "/vod/" + vid + ".html";
  const r = get(url, HOST + "/");
  if (!r.ok) return j({ list: [diagItem("详情读取失败（" + r.msg + "）", url + " 返回 " + r.msg)] });
  const html = r.body;
  const name = clean(pdfh(html, "h1&&Text")) || "樱花动漫 " + vid;
  let pic = abs(pdfh(html, "img&&src"));
  if (!pic) pic = HOST + "/cover/" + vid + ".jpg";

  // 基本信息：地区 / 年代 / 类型 / 标签 / 更新至
  const meta = clean(pdfh(html, "body&&Text"));
  const area = (meta.match(/地区[:：]\s*([^\s]{1,10})/) || [])[1] || "";
  const year = (meta.match(/年代[:：]\s*(\d{4})/) || [])[1] || "";
  const types = (meta.match(/类型[:：]\s*(.{0,40}?)\s*标签/) || [])[1] || "";
  const tags = (meta.match(/标签[:：]\s*(.{0,40}?)\s*更新至/) || [])[1] || "";
  const latest = (meta.match(/更新至\s*(第?\s*\d+\s*[集话])/) || [])[1] || "";
  // 简介：站内「动漫介绍」块是唯一的长 div.small，取文本最长的一段
  let intro = "";
  {
    const dre = /<div[^>]*class=["'][^"']*\bsmall\b[^"']*["'][^>]*>([\s\S]{0,2000}?)<\/div>/gi;
    let dm;
    while ((dm = dre.exec(html)) !== null) {
      const t = clean(stripTags(dm[1]));
      if (t.length > intro.length) intro = t;
    }
    intro = intro.replace(/^简介[:：]\s*/, "");
    if (intro.length < 20) intro = "";
  }

  const eps = [];
  const seenEp = {};
  const ere = /<a[^>]+href=['"]\/vod-play\/(\d+)\/([A-Za-z0-9_-]+)\.html['"][^>]*>([\s\S]{0,80}?)<\/a>/gi;
  let em;
  while ((em = ere.exec(html)) !== null) {
    const key = em[1] + "/" + em[2];
    if (seenEp[key]) continue;
    seenEp[key] = 1;
    const label = clean(stripTags(em[3])) || em[2];
    eps.push({ label: label, vid: em[1], ep: em[2] });
  }
  if (!eps.length) {
    return j({ list: [{
      vod_id: vid,
      vod_name: name,
      vod_pic: pic,
      vod_remarks: "无剧集",
      vod_content: "详情页没有解析到剧集链接（可能改版）：" + url
    }] });
  }

  const names = [];
  for (let i = 0; i < eps.length; i++) names.push(eps[i].label + "$" + eps[i].vid + "/" + eps[i].ep);

  const content = [
    intro,
    "",
    "地区：" + (area || "未知") + " · 年代：" + (year || "未知"),
    types ? "类型：" + clean(types) : "",
    tags ? "标签：" + clean(tags) : "",
    "剧集：" + eps.length + " 集" + (latest ? "（" + latest + "）" : "")
  ].join("\n").trim();

  return j({
    list: [{
      vod_id: vid,
      vod_name: name,
      vod_pic: pic,
      vod_remarks: latest || ("共 " + eps.length + " 集"),
      vod_year: year,
      vod_area: area,
      vod_actor: "",
      vod_director: "",
      vod_content: content,
      vod_play_from: "樱花动漫",
      vod_play_url: names.join("#")
    }]
  });
}

async function search(wd, quick, pg) {
  const kw = clean(wd);
  const page = num(pg, 1) < 1 ? 1 : num(pg, 1);
  if (!kw) return j({ list: [] });
  const url = HOST + "/search?q=" + encodeURIComponent(kw) + (page > 1 ? "&page=" + page : "");
  const r = get(url, HOST + "/");
  if (!r.ok) return j({ list: [diagItem("搜索失败（" + r.msg + "）", url + " 返回 " + r.msg)] });
  const rows = parseList(r.body);
  if (!rows.length) return j({ list: [] });
  return j({ list: rows.map(itemOf) });
}

async function play(flag, id, flags) {
  const raw = clean(id);
  const m = raw.match(/(\d+)\/([A-Za-z0-9_-]+)/);
  if (!m) return j({ parse: 0, url: "", errMsg: "播放 id 形状不对（应为 番剧id/集id）：" + raw });
  const vid = m[1];
  const ep = m[2];
  const pageUrl = HOST + "/vod-play/" + vid + "/" + ep + ".html";
  const apiUrl = HOST + "/_get_plays/" + vid + "/" + ep;
  const r = get(apiUrl, pageUrl);
  if (!r.ok) {
    return j({ parse: 0, url: "", errMsg: "取流失败：GET " + apiUrl + " 返回 " + r.msg + "（页面 " + pageUrl + "）" });
  }
  let d = null;
  try { d = JSON.parse(r.body); } catch (e) {
    return j({ parse: 0, url: "", errMsg: "取流返回不是 JSON（" + apiUrl + "）" });
  }
  const plays = Array.isArray(d && d.video_plays) ? d.video_plays : [];
  const pairs = [];
  const seen = {};
  for (let i = 0; i < plays.length; i++) {
    const u = clean(plays[i] && plays[i].play_data);
    if (!u || seen[u]) continue;
    if (!/^https?:\/\//i.test(u)) continue;
    seen[u] = 1;
    const site = clean(plays[i].src_site) || ("线路" + (i + 1));
    pairs.push(site);
    pairs.push(u);
  }
  if (!pairs.length) {
    return j({ parse: 0, url: "", errMsg: "站方未给出可播地址（" + apiUrl + " 的 video_plays 为空）" });
  }
  // 线路探活排序：Range 取前 512 字节，能回 2xx 的排前面（各来源 CDN 存活情况不一，坏线不占第一位）
  const hit = [];
  const miss = [];
  for (let i = 0; i < pairs.length; i += 2) {
    const row = { label: pairs[i], url: pairs[i + 1], ok: false };
    try {
      const pr = req(row.url, { headers: { "User-Agent": UA, "Referer": pageUrl, "Range": "bytes=0-511" }, timeout: 6000 });
      if (pr && pr.code && pr.code < 400) row.ok = true;
    } catch (e) { row.ok = false; }
    if (row.ok) hit.push(row); else miss.push(row);
  }
  const ordered = hit.concat(miss);
  const out = [];
  for (let i = 0; i < ordered.length; i++) { out.push(ordered[i].label); out.push(ordered[i].url); }
  logw("play " + vid + "/" + ep + " 线路 " + ordered.length + " 条，探通 " + hit.length + " 条");
  return j({
    parse: 0,
    url: out,
    header: { "User-Agent": UA, "Referer": pageUrl },
    errMsg: hit.length ? "" : "所有来源线路探针均未通过（可能是当前网络到 CDN 不通），已按站方顺序附上全部线路。"
  });
}

export default { init, home, homeVod, category, detail, search, play };
