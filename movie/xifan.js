// 稀饭动漫 Next（映匣通用版）
// 作者：Bolinxxlin
// 版本：1.0.0
// 标识：xifan-anime-yingxia-generic（后续版本保持此标识不变）
// 适用：映匣（Yingxia）JavaScript 爬虫；Mac（Node）与 iPhone/iPad/Apple TV（QuickJS-ng 0.17）均可运行
// 功能：首页（最近更新 / 排行榜 / 热门 / 形式分类 / 连载状态）/ 分页 / 年份筛选 / 搜索 / 详情 / 多条线路取流
// 说明：
// - 站点是 Next.js 前端 + Supabase 后端（api.xifanacg.com），本脚本只读它公开的 REST 表与公开取流函数，不解析 HTML：
//   列表 GET /rest/v1/animes?select=…&order=…&limit=&offset=（Prefer: count=exact 取总数，总数在 content-range 头）
//   详情 GET /rest/v1/animes?id=eq.{id} + GET /rest/v1/episodes?anime_id=eq.{id}
//   取流 POST /functions/v1/issue-web-playback  body {"action":"fallback","episode_id":…}
//   返回 candidates[]（每条为一路线：source_name + 签名直链），签名带 expires_at，所以 play() 每次现取，不缓存地址。
// - play() 会对各路线做一次 Range 小探针（0-255 字节），探通的排前面；探不通的仍附在后面由播放器兜底，
//   因为不同出口（台湾家宽 / 日本机房 / 美国）能到的 CDN 不同，探针以使用者当前网络为准。
// - 纯 JS 实现，只用映匣 prelude 的 req / local / console，不使用 require / process / Intl / Node crypto。
// - 失败一律回可见诊断（带 HTTP 码与被试地址），不静默返回空数组。
// - 本文件只做公开数据读取；不登录、不绕过验证码、不解析付费内容。
// 本文件仅供学习与研究使用，请勿用于商业用途或侵犯他人合法权益。

"use strict";

const SITE_KEY = "xifan-anime-yingxia-generic";
const API = "https://api.xifanacg.com";
const SITE = "https://next.xifanacg.com";
// Supabase 公开 anon（publishable）键：站点前端 JS 内公开下发，仅能读公开表与调用公开函数
const KEY = "sb_publishable_OBIVAWACIX6lPXrO98_z24_HcsmalkA";
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const PAGE_SIZE = 24;

const SEL = "id,title,cover_url,release_year,total_episodes,current_episodes,is_finished,bangumi_score,format,region,view_count";

// 形式分类：站点 /browse/format/{值}
const FORMATS = [
  { type_id: "tv", type_name: "TV 动画" },
  { type_id: "movie", type_name: "剧场版" },
  { type_id: "ova", type_name: "OVA" },
  { type_id: "web", type_name: "Web 动画" },
  { type_id: "other", type_name: "其他" }
];

// 年份筛选项（站点浏览页同口径，2010 以前归「更早」）
const YEAR_ITEMS = (function () {
  const arr = [{ n: "全部", v: "" }];
  for (let y = 2026; y >= 2010; y--) arr.push({ n: String(y), v: String(y) });
  arr.push({ n: "更早", v: "old" });
  return arr;
})();

const SORT_ITEMS = [
  { n: "最新更新", v: "latest" },
  { n: "评分最高", v: "score" },
  { n: "热度最高", v: "hot" }
];

function j(o) { return JSON.stringify(o); }
function logw(m) { try { console.log("[稀饭] " + m); } catch (e) { /* 忽略 */ } }
function num(v, d) { const n = Number(v); return isFinite(n) ? n : d; }
function enc(s) { return encodeURIComponent(String(s == null ? "" : s)); }

function headerOf(headers, name) {
  if (!headers) return "";
  const low = String(name).toLowerCase();
  for (const k in headers) {
    if (String(k).toLowerCase() === low) return String(headers[k]);
  }
  return "";
}

// 读 REST 公开表；返回 {ok, data, total, code, msg}
function rest(path, extra) {
  const headers = {
    "apikey": KEY,
    "Authorization": "Bearer " + KEY,
    "Accept": "application/json",
    "Origin": SITE,
    "Referer": SITE + "/"
  };
  if (extra) for (const k in extra) headers[k] = extra[k];
  let res;
  try {
    res = req(API + "/rest/v1/" + path, { headers: headers, timeout: 20000 });
  } catch (e) {
    return { ok: false, code: 0, msg: "请求异常：" + (e && e.message ? e.message : e), total: -1, data: [] };
  }
  if (!res || !res.code) return { ok: false, code: 0, msg: "网络失败（无响应）", total: -1, data: [] };
  if (res.code >= 400) {
    let msg = "";
    try { msg = String(res.content || "").slice(0, 160); } catch (e2) { msg = ""; }
    return { ok: false, code: res.code, msg: "HTTP " + res.code + (msg ? "：" + msg : ""), total: -1, data: [] };
  }
  let data = null;
  try { data = JSON.parse(String(res.content)); } catch (e3) {
    return { ok: false, code: res.code, msg: "返回不是 JSON（" + path + "）", total: -1, data: [] };
  }
  let total = -1;
  const cr = headerOf(res.headers, "content-range");
  if (cr) {
    const m = cr.split("/");
    if (m.length === 2 && /^\d+$/.test(m[1])) total = parseInt(m[1], 10);
  }
  return { ok: true, data: Array.isArray(data) ? data : [data], total: total, code: res.code };
}

function remarkOf(a) {
  const total = num(a.total_episodes, 0);
  const cur = num(a.current_episodes, 0);
  if (a.is_finished) return total > 0 ? "全 " + total + " 集" : "已完结";
  if (cur > 0 && total > 0) return "更新至 " + cur + "/" + total + " 集";
  if (cur > 0) return "更新至 " + cur + " 集";
  return "连载中";
}

function itemOf(a) {
  const o = {
    vod_id: String(a.id),
    vod_name: String(a.title || "未知番剧"),
    vod_pic: String(a.cover_url || ""),
    vod_remarks: remarkOf(a),
    vod_year: a.release_year ? String(a.release_year) : "",
    vod_area: String(a.region || ""),
    vod_actor: "",
    vod_director: "",
    vod_content: ""
  };
  if (a.bangumi_score != null) o.vod_score = String(a.bangumi_score);
  return o;
}

function orderOf(tid, ext) {
  const sort = String((ext && ext.sort) || "");
  if (sort === "score") return "bangumi_score.desc.nullslast";
  if (sort === "hot") return "view_count.desc";
  if (sort === "latest") return "updated_at.desc";
  if (tid === "rank") return "bangumi_score.desc.nullslast";
  if (tid === "hot") return "view_count.desc";
  return "updated_at.desc";
}

function filterQs(tid, ext) {
  const qs = ["nsfw=eq.false", "is_published=eq.true"];
  if (tid === "rank") qs.push("bangumi_score=not.is.null");
  if (tid === "ongoing") qs.push("is_finished=eq.false");
  if (tid === "finished") qs.push("is_finished=eq.true");
  for (let i = 0; i < FORMATS.length; i++) {
    if (FORMATS[i].type_id === tid) qs.push("format=eq." + FORMATS[i].type_id);
  }
  const year = String((ext && ext.year) || "");
  if (year === "old") qs.push("release_year=lt.2010");
  else if (/^\d{4}$/.test(year)) qs.push("release_year=eq." + year);
  return qs;
}

async function init(ext) {
  let cfg = {};
  try {
    if (ext) cfg = typeof ext === "string" ? JSON.parse(ext) : ext;
  } catch (e) { cfg = {}; }
  if (cfg && cfg.debug) logw("初始化：" + JSON.stringify(cfg));
  return;
}

async function home() {
  const cls = [
    { type_id: "latest", type_name: "最近更新" },
    { type_id: "rank", type_name: "排行榜" },
    { type_id: "hot", type_name: "热门" }
  ];
  for (let i = 0; i < FORMATS.length; i++) cls.push({ type_id: FORMATS[i].type_id, type_name: FORMATS[i].type_name });
  cls.push({ type_id: "ongoing", type_name: "连载中" });
  cls.push({ type_id: "finished", type_name: "完结" });

  const filters = {};
  for (let i = 0; i < cls.length; i++) {
    filters[cls[i].type_id] = [
      { key: "year", name: "年份", value: YEAR_ITEMS },
      { key: "sort", name: "排序", value: SORT_ITEMS }
    ];
  }
  return j({ class: cls, filters: filters });
}

async function homeVod() {
  const r = rest("animes?select=" + SEL + "&nsfw=eq.false&is_published=eq.true&order=updated_at.desc&limit=12", { "Prefer": "count=exact" });
  if (!r.ok) {
    return j({
      list: [{
        vod_id: "诊断",
        vod_name: "稀饭动漫：首页读取失败（" + r.msg + "）",
        vod_remarks: "点进查看诊断",
        vod_content: "列表接口 " + API + "/rest/v1/animes 返回 " + r.msg
      }]
    });
  }
  return j({ list: r.data.map(itemOf) });
}

async function category(tid, pg, filter, extend) {
  const page = num(pg, 1) < 1 ? 1 : num(pg, 1);
  const ext = extend || {};
  const qs = filterQs(tid, ext);
  const path = "animes?select=" + SEL + "&" + qs.join("&") +
    "&order=" + orderOf(tid, ext) +
    "&limit=" + PAGE_SIZE + "&offset=" + ((page - 1) * PAGE_SIZE);
  const r = rest(path, { "Prefer": "count=exact" });
  if (!r.ok) {
    return j({
      page: page, pagecount: 1, limit: PAGE_SIZE, total: 0,
      list: [{
        vod_id: "诊断",
        vod_name: "稀饭动漫：分类读取失败（" + r.msg + "）",
        vod_remarks: "点进查看诊断",
        vod_content: "接口 " + API + "/rest/v1/animes 返回 " + r.msg + "；分类 " + tid + "，第 " + page + " 页"
      }]
    });
  }
  const total = r.total >= 0 ? r.total : r.data.length;
  const pagecount = total > 0 ? Math.ceil(total / PAGE_SIZE) : 1;
  return j({
    page: page,
    pagecount: pagecount > 0 ? pagecount : 1,
    limit: PAGE_SIZE,
    total: total,
    list: r.data.map(itemOf)
  });
}

async function detail(id) {
  const aid = String(id || "").replace(/[^0-9]/g, "");
  if (!aid) return j({ list: [] });
  const r = rest("animes?select=" + SEL + ",description,director,title_original,meta_tags&id=eq." + aid + "&limit=1", null);
  if (!r.ok || !r.data.length) {
    return j({
      list: [{
        vod_id: aid,
        vod_name: "稀饭动漫：详情读取失败",
        vod_remarks: "诊断",
        vod_content: "animes?id=eq." + aid + " 返回 " + (r.ok ? "空数据" : r.msg)
      }]
    });
  }
  const a = r.data[0];
  const e = rest("episodes?select=id,episode_number,title,kind&anime_id=eq." + aid + "&order=episode_number.asc&limit=1000", null);
  if (!e.ok) {
    return j({
      list: [{
        vod_id: aid,
        vod_name: String(a.title || "稀饭动漫"),
        vod_pic: String(a.cover_url || ""),
        vod_remarks: "剧集读取失败",
        vod_content: "episodes?anime_id=eq." + aid + " 返回 " + e.msg
      }]
    });
  }
  const eps = e.data.filter(function (x) { return x && x.id; });
  if (!eps.length) {
    return j({
      list: [{
        vod_id: aid,
        vod_name: String(a.title || "稀饭动漫"),
        vod_pic: String(a.cover_url || ""),
        vod_remarks: "未收录剧集",
        vod_content: "站方该番剧尚无剧集记录（episodes 为空），暂不可播。"
      }]
    });
  }
  const names = [];
  const urls = [];
  for (let i = 0; i < eps.length; i++) {
    const n = num(eps[i].episode_number, i + 1);
    const label = "第" + n + "集" + (eps[i].title ? " " + String(eps[i].title) : "");
    names.push(label + "$" + String(eps[i].id));
  }
  const tagTxt = Array.isArray(a.meta_tags) ? a.meta_tags.join(" / ") : "";
  const content = [
    a.description ? String(a.description) : "",
    "",
    "年份：" + (a.release_year || "未知") + (a.region ? " · 地区：" + a.region : "") + (a.bangumi_score != null ? " · 评分：" + a.bangumi_score : ""),
    a.director ? "导演：" + a.director : "",
    tagTxt ? "标签：" + tagTxt : "",
    "剧集：" + eps.length + " 集（站方收录）"
  ].join("\n").trim();

  const o = itemOf(a);
  o.vod_pic = String(a.cover_url || "");
  o.vod_content = content;
  o.vod_play_from = "稀饭动漫";
  o.vod_play_url = names.join("#");
  return j({ list: [o] });
}

async function search(wd, quick, pg) {
  const kw = String(wd || "").trim();
  const page = num(pg, 1) < 1 ? 1 : num(pg, 1);
  if (!kw) return j({ list: [] });
  const k = enc(kw);
  // 站方同时维护中文标题、日文原名与拼音检索字段，三个都查一遍再合并去重
  const path = "animes?select=" + SEL + "&nsfw=eq.false&is_published=eq.true" +
    "&or=(title.ilike.*" + k + "*,search_title.ilike.*" + k + "*,pinyin_search.ilike.*" + k + "*)" +
    "&order=view_count.desc&limit=" + PAGE_SIZE + "&offset=" + ((page - 1) * PAGE_SIZE);
  const r = rest(path, { "Prefer": "count=exact" });
  if (!r.ok) {
    return j({
      list: [{
        vod_id: "诊断",
        vod_name: "稀饭动漫：搜索失败（" + r.msg + "）",
        vod_remarks: "点进查看诊断",
        vod_content: "搜索关键词「" + kw + "」，接口返回 " + r.msg
      }]
    });
  }
  return j({ list: r.data.map(itemOf) });
}

// 单条路线探针：Range 取前 256 字节，能拿到 2xx 即算可达
function probe(url) {
  try {
    const r = req(url, {
      headers: { "Range": "bytes=0-255", "User-Agent": UA },
      timeout: 6000
    });
    if (!r || !r.code) return false;
    if (r.code >= 400) return false;
    return true;
  } catch (e) {
    return false;
  }
}

async function play(flag, id, flags) {
  const eid = String(id || "").replace(/[^0-9]/g, "");
  if (!eid) return j({ parse: 0, url: "", errMsg: "缺少剧集 id，无法取流" });
  let res;
  try {
    res = req(API + "/functions/v1/issue-web-playback", {
      method: "POST",
      headers: {
        "apikey": KEY,
        "Authorization": "Bearer " + KEY,
        "Content-Type": "application/json",
        "Accept": "application/json",
        "Origin": SITE,
        "Referer": SITE + "/"
      },
      data: { action: "fallback", episode_id: Number(eid) },
      postType: "json",
      timeout: 20000
    });
  } catch (e) {
    return j({ parse: 0, url: "", errMsg: "取流请求异常：" + (e && e.message ? e.message : e) });
  }
  if (!res || !res.code) return j({ parse: 0, url: "", errMsg: "取流接口无响应（网络失败）" });
  if (res.code >= 400) {
    return j({ parse: 0, url: "", errMsg: "取流接口 HTTP " + res.code + "（episode_id=" + eid + "）" });
  }
  let d = null;
  try { d = JSON.parse(String(res.content)); } catch (e2) {
    return j({ parse: 0, url: "", errMsg: "取流返回不是 JSON（episode_id=" + eid + "）" });
  }
  if (!d || d.ok !== true) {
    const reason = d && (d.error || d.message) ? String(d.error || d.message) : "未知错误";
    return j({ parse: 0, url: "", errMsg: "站方未给出播放地址：" + reason + "（episode_id=" + eid + "）" });
  }
  const cands = Array.isArray(d.candidates) ? d.candidates : [];
  const seen = {};
  const hit = [];
  const miss = [];
  for (let i = 0; i < cands.length; i++) {
    const c = cands[i];
    if (!c || !c.url) continue;
    const u = String(c.url);
    if (seen[u]) continue;
    seen[u] = 1;
    let label = String(c.source_name || c.source_code || ("线路 " + (i + 1)));
    if (c.quality) label = label + " " + String(c.quality);
    const row = { label: label, url: u, ok: false };
    if (probe(u)) { row.ok = true; hit.push(row); } else { miss.push(row); }
  }
  const all = hit.concat(miss);
  if (!all.length) {
    return j({
      parse: 0,
      url: "",
      errMsg: "站方返回 ok 但没有可用直链（episode_id=" + eid + "，candidates=" + cands.length + "）"
    });
  }
  const pairs = [];
  for (let i = 0; i < all.length; i++) {
    pairs.push(all[i].label);
    pairs.push(all[i].url);
  }
  let errMsg = "";
  if (!hit.length) errMsg = "所有线路探针均未通过（可能是当前网络到 CDN 不通），已按站方顺序附上全部线路，播放器会逐个尝试。";
  logw("play ep " + eid + " 线路 " + all.length + " 条，探通 " + hit.length + " 条");
  return j({
    parse: 0,
    url: pairs,
    header: { "User-Agent": UA },
    errMsg: errMsg,
    duration: 0
  });
}

export default { init, home, homeVod, category, detail, search, play };
