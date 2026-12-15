// 央视全频道 · 映匣站點蜘蛛 v1.1.0（分享版）
// 21 個頻道：CCTV-1~17、CCTV-5+、CCTV-4K/8K 超高清、CGTN。
// 維護方式：播放時即時向三個持續維護的公開清單取線（iptv-org、reysc/M3U8、ANOKO1122），
// 逐線驗證挑最高畫質；清單取不到時用內建實測備用線（2026-12-09 驗活）。
// 全部線路失敗會回報每條線的失敗原因，不靜默黑屏。

const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

const SOURCES = [
  {label: "iptv-org", url: "https://iptv-org.github.io/iptv/countries/cn.m3u"},
  {label: "reysc", url: "https://raw.githubusercontent.com/reysc/M3U8/master/museall.m3u"},
  {label: "anoko", url: "https://iptv-zb-zy.pages.dev/output/ipv4/result.m3u"}
];

const DATA = {"names": {"CCTV1": "CCTV-1 綜合", "CCTV2": "CCTV-2 財經", "CCTV3": "CCTV-3 綜藝", "CCTV4": "CCTV-4 中文國際", "CCTV5": "CCTV-5 體育", "CCTV5+": "CCTV-5+ 體育賽事", "CCTV6": "CCTV-6 電影", "CCTV7": "CCTV-7 國防軍事", "CCTV8": "CCTV-8 電視劇", "CCTV9": "CCTV-9 紀錄", "CCTV10": "CCTV-10 科教", "CCTV11": "CCTV-11 戲曲", "CCTV12": "CCTV-12 社會與法", "CCTV13": "CCTV-13 新聞", "CCTV14": "CCTV-14 少兒", "CCTV15": "CCTV-15 音樂", "CCTV16": "CCTV-16 奧林匹克", "CCTV17": "CCTV-17 農業農村", "CCTV4K": "CCTV-4K 超高清", "CCTV8K": "CCTV-8K 超高清", "CGTN": "CGTN 英語新聞"}, "order": ["CCTV4K", "CCTV8K", "CCTV1", "CCTV2", "CCTV3", "CCTV4", "CCTV5", "CCTV5+", "CCTV6", "CCTV7", "CCTV8", "CCTV9", "CCTV10", "CCTV11", "CCTV12", "CCTV13", "CCTV14", "CCTV15", "CCTV16", "CCTV17", "CGTN"], "fallbacks": {"CCTV4K": [{"url": "http://hlsal-ldvt.qing.mgtv.com/nn_live/nn_x64/dWlwPTEyNy4wLjAuMSZ1aWQ9cWluZy1jbXMmbm5fdGltZXpvbmU9OCZjZG5leF9pZD1hbF9obHNfbGR2dCZ1dWlkPTliODY4NmU5ZTM2YzYwMmMmZT02OTE0NjA0JnY9MSZpZD1ITldTWkdTVCZzPTcwN2RiYTc2YzJjNmJmMTQ4MmUyZGYzOWU2NWM3YWFi/HNWSZGST.m3u8", "h": 2160, "src": "reysc"}, {"url": "http://218.1.145.110:30100/rtp/233.18.204.169:5140", "h": 2160, "src": "reysc"}, {"url": "http://218.1.145.110:30100/rtp/233.18.204.170:5140", "h": 2160, "src": "reysc"}], "CCTV8K": [{"url": "http://192.151.150.154/live/cctv8k.m3u8", "h": 1080, "src": "iptv-org"}], "CCTV1": [{"url": "http://74.91.26.218:82/live/cctv1hd.m3u8", "h": 1080, "src": "iptv-org"}, {"url": "http://113.90.154.189:9901/tsfile/live/0001_1.m3u8?key=txiptv&playlive=1&authid=0", "h": 1080, "src": "anoko"}, {"url": "http://198.204.228.26/live/cctv1hd.m3u8", "h": 720, "src": "anoko"}], "CCTV2": [{"url": "http://218.1.145.110:30100/rtp/233.18.204.68:5140", "h": 1080, "src": "reysc"}, {"url": "http://113.90.154.189:9901/tsfile/live/0002_1.m3u8?key=txiptv&playlive=1&authid=0", "h": 1080, "src": "anoko"}, {"url": "http://221.7.175.154:8445/tsfile/live/1001_1.m3u8?key=txiptv&playlive=1&authid=0", "h": 1080, "src": "anoko"}], "CCTV3": [{"url": "http://218.1.145.110:30100/rtp/233.18.204.69:5140", "h": 1080, "src": "reysc"}, {"url": "http://222.223.41.27:8888/hls/3/index.m3u8", "h": 1080, "src": "anoko"}, {"url": "http://153.0.171.163:9901/tsfile/live/1002_1.m3u8?key=txiptv&playlive=1&authid=0", "h": 1080, "src": "anoko"}], "CCTV4": [{"url": "http://218.1.145.110:30100/rtp/233.18.204.70:5140", "h": 1080, "src": "reysc"}, {"url": "http://113.90.154.189:9901/tsfile/live/0004_1.m3u8?key=txiptv&playlive=1&authid=0", "h": 1080, "src": "anoko"}, {"url": "http://74.91.26.218:82/live/cctv4hd.m3u8", "h": 720, "src": "anoko"}], "CCTV5": [{"url": "http://218.1.145.110:30100/rtp/233.18.204.71:5140", "h": 1080, "src": "reysc"}, {"url": "http://218.1.186.106:9988/rtp/233.18.204.71:5140", "h": 1080, "src": "reysc"}, {"url": "http://113.90.154.189:9901/tsfile/live/0018_1.m3u8?key=txiptv&playlive=1&authid=0", "h": 1080, "src": "anoko"}], "CCTV5+": [{"url": "http://223.112.114.228:50080/newlive/live/hls/180/live.m3u8", "h": 1080, "src": "reysc"}, {"url": "http://218.1.145.110:30100/rtp/233.18.204.67:5140", "h": 1080, "src": "reysc"}, {"url": "http://110.72.84.64:808/hls/14/index.m3u8", "h": 1080, "src": "anoko"}], "CCTV6": [{"url": "http://222.223.41.27:8888/hls/6/index.m3u8", "h": 1080, "src": "anoko"}, {"url": "http://221.7.175.154:8445/tsfile/live/1004_1.m3u8?key=txiptv&playlive=1&authid=0", "h": 1080, "src": "anoko"}, {"url": "http://69.30.245.50/live/cctv6.m3u8", "h": 720, "src": "iptv-org"}], "CCTV7": [{"url": "http://218.1.145.110:30100/rtp/233.18.204.73:5140", "h": 1080, "src": "reysc"}, {"url": "http://113.90.154.189:9901/tsfile/live/0007_1.m3u8?key=txiptv&playlive=1&authid=0", "h": 1080, "src": "anoko"}, {"url": "http://221.7.175.154:8445/tsfile/live/1005_1.m3u8?key=txiptv&playlive=1&authid=0", "h": 1080, "src": "anoko"}], "CCTV8": [{"url": "http://218.1.145.110:30100/rtp/233.18.204.74:5140", "h": 1080, "src": "reysc"}, {"url": "http://113.90.154.189:9901/tsfile/live/0008_1.m3u8?key=txiptv&playlive=1&authid=0", "h": 1080, "src": "anoko"}, {"url": "http://153.0.171.163:9901/tsfile/live/1007_1.m3u8?key=txiptv&playlive=1&authid=0", "h": 1080, "src": "anoko"}], "CCTV9": [{"url": "http://113.90.154.189:9901/tsfile/live/0009_1.m3u8?key=txiptv&playlive=1&authid=0", "h": 1080, "src": "anoko"}, {"url": "http://218.1.186.106:9988/rtp/233.18.204.40:5140", "h": 576, "src": "reysc"}, {"url": "http://218.1.145.110:30100/rtp/233.18.204.40:5140", "h": 576, "src": "reysc"}], "CCTV10": [{"url": "http://113.90.154.189:9901/tsfile/live/0010_1.m3u8?key=txiptv&playlive=1&authid=0", "h": 1080, "src": "anoko"}, {"url": "http://222.223.41.27:8888/hls/10/index.m3u8", "h": 1080, "src": "anoko"}, {"url": "http://74.91.26.218:82/live/cctv10hd.m3u8", "h": 720, "src": "iptv-org"}], "CCTV11": [{"url": "http://113.90.154.189:9901/tsfile/live/0011_1.m3u8?key=txiptv&playlive=1&authid=0", "h": 1080, "src": "anoko"}, {"url": "http://58.54.146.106:85/tsfile/live/0011_1.m3u8?key=txiptv&playlive=1&authid=0", "h": 1080, "src": "anoko"}, {"url": "http://74.91.26.218:82/live/cctv11hd.m3u8", "h": 720, "src": "iptv-org"}], "CCTV12": [{"url": "http://221.7.175.154:8445/tsfile/live/1010_1.m3u8?key=txiptv&playlive=1&authid=0", "h": 1080, "src": "anoko"}, {"url": "http://118.193.115.2:9901/tsfile/live/0012_1.m3u8?key=txiptv", "h": 1080, "src": "anoko"}, {"url": "http://74.91.26.218:82/live/cctv12hd.m3u8", "h": 720, "src": "iptv-org"}], "CCTV13": [{"url": "http://74.91.26.218:82/live/cctv13hd.m3u8", "h": 1080, "src": "iptv-org"}, {"url": "http://ali-m-l.cztv.com/channels/lantian/channel21/1080p.m3u8", "h": 1080, "src": "reysc"}, {"url": "http://120.40.39.246:352/newlive/live/hls/14/live.m3u8", "h": 1080, "src": "anoko"}], "CCTV14": [{"url": "http://74.91.26.218:82/live/cctv14hd.m3u8", "h": 1080, "src": "iptv-org"}, {"url": "http://113.90.154.189:9901/tsfile/live/0014_1.m3u8?key=txiptv&playlive=1&authid=0", "h": 1080, "src": "anoko"}, {"url": "http://218.1.186.106:9988/rtp/233.18.204.33:5140", "h": 576, "src": "reysc"}], "CCTV15": [{"url": "http://74.91.26.218:82/live/cctv15hd.m3u8", "h": 1080, "src": "iptv-org"}, {"url": "http://218.1.145.110:30100/rtp/233.18.204.81:5140", "h": 1080, "src": "reysc"}, {"url": "http://113.90.154.189:9901/tsfile/live/0015_1.m3u8?key=txiptv&playlive=1&authid=0", "h": 1080, "src": "anoko"}], "CCTV16": [{"url": "http://218.1.145.110:30100/rtp/233.18.204.82:5140", "h": 1080, "src": "reysc"}, {"url": "http://183.129.255.66:8480/hls/17/index.m3u8", "h": 1080, "src": "anoko"}, {"url": "http://113.195.172.192:1808/hls/178/index.m3u8", "h": 1080, "src": "anoko"}], "CCTV17": [{"url": "http://74.91.26.218:82/live/cctv17hd.m3u8", "h": 1080, "src": "iptv-org"}, {"url": "http://221.7.175.154:8445/tsfile/live/1009_1.m3u8?key=txiptv&playlive=1&authid=0", "h": 1080, "src": "anoko"}, {"url": "http://113.90.154.189:9901/tsfile/live/0017_1.m3u8?key=txiptv&playlive=1&authid=0", "h": 1080, "src": "anoko"}], "CGTN": [{"url": "https://english-livebkali.cgtn.com/live/encgtn_0.m3u8", "h": 1080, "src": "reysc"}, {"url": "https://arabic-liveali.cgtn.com/hls/LSveq57bErWLinBnxosqjisZ220802LSTefTAS9zc9mpU08y3np9TH220802cd/playlist.m3u8", "h": 1080, "src": "reysc"}, {"url": "https://francais-liveali.cgtn.com/hls/LSvev95OuFZtKLc6CeKEFYXj220802LSTeV6PO0Ut9r71Uq3k5goCA220802cd/playlist.m3u8", "h": 1080, "src": "reysc"}]}};

const CATS = [
  {type_id: "all", type_name: "全部央视"},
  {type_id: "uhd", type_name: "超高清"},
  {type_id: "news", type_name: "新聞財經"},
  {type_id: "show", type_name: "影視綜藝"},
  {type_id: "sport", type_name: "體育"},
  {type_id: "life", type_name: "科教生活"}
];
const CATMAP = {
  uhd: ["CCTV4K", "CCTV8K", "CCTV16"],
  news: ["CCTV1", "CCTV2", "CCTV4", "CCTV13", "CGTN"],
  show: ["CCTV3", "CCTV6", "CCTV8", "CCTV11", "CCTV15"],
  sport: ["CCTV5", "CCTV5+", "CCTV16"],
  life: ["CCTV7", "CCTV9", "CCTV10", "CCTV12", "CCTV14", "CCTV17"]
};

function json(value) { return JSON.stringify(value); }
function pic(key) { return "https://live.fanmingming.com/tv/" + key.replace("+", "5PLUS") + ".png"; }

function normKey(name) {
  const n = String(name || "").toUpperCase().replace(/[\s\-]/g, "");
  if (n.includes("4K")) return "CCTV4K";
  if (n.includes("8K")) return "CCTV8K";
  const m = n.match(/CCTV(\d+)(\+|PLUS)?/);
  if (m) return "CCTV" + m[1] + (m[2] ? "+" : "");
  if (n.includes("CGTN")) return "CGTN";
  return null;
}

let cache = null;
function loadLines() {
  if (cache) return cache;
  const map = {};
  for (const src of SOURCES) {
    try {
      const r = req(src.url, {headers: {"User-Agent": UA}});
      if (!r || r.code !== 200 || !r.content) continue;
      let name = null;
      for (const raw of r.content.split(/\r?\n/)) {
        const line = raw.trim();
        if (line.startsWith("#EXTINF")) name = line.slice(line.lastIndexOf(",") + 1).trim();
        else if (line && !line.startsWith("#") && name) {
          const k = normKey(name);
          if (k && DATA.names[k]) {
            (map[k] = map[k] || []).push({url: line, src: src.label});
          }
          name = null;
        }
      }
    } catch (e) { /* 單一清單失敗不影響其他清單 */ }
  }
  cache = map;
  return map;
}

function linesFor(key) {
  const live = (loadLines()[key] || []).map(x => ({...x, live: true}));
  const fb = (DATA.fallbacks[key] || []).map(x => ({url: x.url, src: x.src + " 備用", h: x.h}));
  const seen = new Set(); const out = [];
  const hi = fb.filter(x => x.h >= 2160);
  const rest = fb.filter(x => x.h < 2160);
  for (const l of [...hi, ...live, ...rest]) {
    if (seen.has(l.url)) continue;
    seen.add(l.url); out.push(l);
  }
  return out;
}

function card(key) {
  const fb = DATA.fallbacks[key] || [];
  const best = fb.length ? Math.max(...fb.map(x => x.h)) : 0;
  return {vod_id: key, vod_name: DATA.names[key], vod_pic: pic(key),
          vod_remarks: best >= 2160 ? "4K 直播" : "直播"};
}

function fetchPlaylist(url) {
  const r = req(url, {headers: {"User-Agent": UA}});
  if (!r || r.code === 0) return {ok: false, why: "網路失敗"};
  if (r.code >= 400) return {ok: false, why: "HTTP " + r.code};
  const text = r.content || "";
  if (!text.includes("#EXTM3U")) return {ok: false, why: "不是播放清單"};
  return {ok: true, text};
}

function pickVariant(text, baseUrl) {
  if (!text.includes("#EXT-X-STREAM-INF")) return {url: baseUrl, h: 720};
  const ls = text.split(/\r?\n/);
  let best = null;
  for (let i = 0; i < ls.length; i++) {
    if (ls[i].startsWith("#EXT-X-STREAM-INF") && ls[i + 1]) {
      const m = ls[i].match(/RESOLUTION=(\d+)x(\d+)/);
      const h = m ? Number(m[2]) : 0;
      if (!best || h > best.h) best = {h, uri: joinUrl(baseUrl, ls[i + 1].trim())};
    }
  }
  return best ? {url: best.uri, h: best.h} : {url: baseUrl, h: 720};
}

async function init(ext) {}

async function home(filter) {
  return json({class: CATS, filters: {}, list: DATA.order.map(card)});
}

async function homeVod() {
  return json({list: DATA.order.map(card)});
}

async function category(tid, pg, filter, extend) {
  const keys = tid === "all" ? DATA.order : (CATMAP[tid] || []);
  const list = keys.map(card);
  return json({page: 1, pagecount: 1, limit: list.length, total: list.length, list});
}

async function detail(id) {
  if (!DATA.names[id]) throw new Error("未知頻道: " + id);
  const lines = linesFor(id);
  const labels = lines.map((l, i) => "線路" + (i + 1) + "·" + l.src);
  return json({list: [{
    vod_id: id,
    vod_name: DATA.names[id],
    vod_pic: pic(id),
    vod_content: DATA.names[id] + " 直播。線路即時取自持續維護的公開清單，播放時逐線驗證、自動挑最高畫質。",
    vod_play_from: labels.join("$$$") || "自動",
    vod_play_url: lines.map((l, i) => "直播$" + id + "|" + i).join("$$$") || ("直播$" + id + "|0")
  }]});
}

async function search(wd, quick, pg) {
  const kw = String(wd || "").toLowerCase();
  const list = DATA.order.filter(k => DATA.names[k].toLowerCase().includes(kw) || k.toLowerCase().includes(kw)).map(card);
  return json({list, page: 1, pagecount: 1});
}

async function play(flag, id, flags) {
  const parts = String(id).split("|");
  const key = parts[0];
  if (!DATA.names[key]) throw new Error("未知頻道: " + id);
  const lines = linesFor(key);
  const start = Math.min(Number(parts[1]) || 0, Math.max(lines.length - 1, 0));
  const ordered = [...lines.slice(start), ...lines.slice(0, start)];
  const failures = [];
  let best = null;
  let tried = 0;
  for (const line of ordered) {
    const got = fetchPlaylist(line.url);
    tried++;
    if (got.ok) {
      const v = pickVariant(got.text, line.url);
      if (!best || v.h > best.h) best = v;
      if (best.h >= 2160 || tried >= 8) break;
    } else {
      failures.push(line.src + ": " + got.why);
    }
  }
  if (best) return json({parse: 0, url: best.url, header: {"User-Agent": UA}});
  throw new Error(DATA.names[key] + " 全部線路不可用（" + failures.slice(0, 6).join("；") + "）");
}

export default {init, home, homeVod, category, detail, search, play};
