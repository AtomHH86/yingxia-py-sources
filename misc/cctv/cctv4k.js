// 央视4K · 映匣站點蜘蛛 v1.0.0（分享版）
// 頻道：CCTV-4K 超高清、CCTV-8K 超高清
// 播放時逐線驗證（抓清單、挑最高畫質變體），失敗自動切備用線，全部失敗回真實原因。
// 線路來源：央視官方 CDN + 公開彙整源（2026-12-09 實測）。

const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

const CHANNELS = {
  cctv4k: {
    name: "CCTV-4K 超高清",
    pic: "https://live.fanmingming.com/tv/CCTV4K.png",
    lines: [
      {label: "官方4K", url: "https://liveali-tp4k.cctv.cn/live/4K10M.stream/playlist.m3u8", referer: "https://tv.cctv.com/"},
      {label: "高清備用", url: "http://38.75.136.137:98/gslb/dsdqpub/cctv4k.m3u8?auth=testpub", referer: ""}
    ]
  },
  cctv8k: {
    name: "CCTV-8K 超高清",
    pic: "https://live.fanmingming.com/tv/CCTV8K.png",
    lines: [
      {label: "高清線", url: "http://192.151.150.154/live/cctv8k.m3u8", referer: ""}
    ]
  }
};

function json(value) { return JSON.stringify(value); }

function fetchText(url, referer) {
  const headers = {"User-Agent": UA};
  if (referer) headers["Referer"] = referer;
  const r = req(url, {headers});
  if (!r || r.code === 0) return {ok: false, why: "網路失敗"};
  if (r.code >= 400) return {ok: false, why: "HTTP " + r.code};
  const text = r.content || "";
  if (!text.includes("#EXTM3U")) return {ok: false, why: "不是播放清單"};
  return {ok: true, text};
}

// 主清單挑最高畫質變體；媒體清單直接用
function pickVariant(text, baseUrl) {
  if (!text.includes("#EXT-X-STREAM-INF")) return baseUrl;
  const lines = text.split(/\r?\n/);
  let best = null;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/RESOLUTION=(\d+)x(\d+)/);
    if (lines[i].startsWith("#EXT-X-STREAM-INF") && lines[i + 1]) {
      const h = m ? Number(m[2]) : 0;
      const uri = joinUrl(baseUrl, lines[i + 1].trim());
      if (!best || h > best.h) best = {h, uri};
    }
  }
  return best ? best.uri : baseUrl;
}

function channelCard(key) {
  const c = CHANNELS[key];
  return {vod_id: key, vod_name: c.name, vod_pic: c.pic, vod_remarks: "直播"};
}

async function init(ext) {}

async function home(filter) {
  return json({
    class: [
      {type_id: "cctv4k", type_name: "央视4K"},
      {type_id: "cctv8k", type_name: "央视8K"}
    ],
    filters: {},
    list: [channelCard("cctv4k"), channelCard("cctv8k")]
  });
}

async function homeVod() {
  return json({list: [channelCard("cctv4k"), channelCard("cctv8k")]});
}

async function category(tid, pg, filter, extend) {
  const list = CHANNELS[tid] ? [channelCard(tid)] : [];
  return json({page: 1, pagecount: 1, limit: list.length, total: list.length, list});
}

async function detail(id) {
  const c = CHANNELS[id];
  if (!c) throw new Error("未知頻道: " + id);
  const from = c.lines.map(l => l.label).join("$$$");
  const urls = c.lines.map(l => "直播$" + id + "|" + l.label).join("$$$");
  return json({list: [{
    vod_id: id,
    vod_name: c.name,
    vod_pic: c.pic,
    vod_content: c.name + " 直播。播放時自動驗證線路，官方4K不可用時切高清備用線。",
    vod_play_from: from,
    vod_play_url: urls
  }]});
}

async function search(wd, quick, pg) {
  const kw = String(wd || "").toLowerCase();
  const list = Object.keys(CHANNELS)
    .filter(k => CHANNELS[k].name.toLowerCase().includes(kw) || k.includes(kw))
    .map(channelCard);
  return json({list, page: 1, pagecount: 1});
}

async function play(flag, id, flags) {
  const parts = String(id).split("|");
  const c = CHANNELS[parts[0]];
  if (!c) throw new Error("未知頻道: " + id);
  // 先試使用者選的線，再依序試其餘線
  const ordered = [...c.lines].sort((a, b) => (a.label === parts[1] ? -1 : b.label === parts[1] ? 1 : 0));
  const failures = [];
  for (const line of ordered) {
    const got = fetchText(line.url, line.referer);
    if (got.ok) {
      const url = pickVariant(got.text, line.url);
      const header = {"User-Agent": UA};
      if (line.referer) header["Referer"] = line.referer;
      return json({parse: 0, url, header});
    }
    failures.push(line.label + ": " + got.why);
  }
  throw new Error(c.name + " 全部線路不可用（" + failures.join("；") + "）");
}

export default {init, home, homeVod, category, detail, search, play};
