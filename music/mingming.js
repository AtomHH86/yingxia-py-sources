var HOST = "https://music.lzmhhh.com";
var UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

var CHARTS = [
  {
    id: "3778678",
    name: "热歌榜"
  },
  {
    id: "3779629",
    name: "新歌榜"
  },
  {
    id: "19723756",
    name: "飙升榜"
  },
  {
    id: "2884035",
    name: "原创榜"
  },
  {
    id: "10520166",
    name: "电音榜"
  },
  {
    id: "71385702",
    name: "ACG榜"
  },
  {
    id: "180106",
    name: "欧美榜"
  },
  {
//‍​​‌‌​​​‌​​‌‌​​‌‌​​‌‌‌​​‌​​‌‌‌​​‌​​‌‌​‌‌‌​​‌‌​‌‌​​​‌‌​‌‌‌​​‌‌​​‌​​​‌‌​​​​​​‌‌​‌‌​‍
    id: "60198",
    name: "Billboard榜"
  }
];

function json(value) {
  return JSON.stringify(value);
}

function cookie() {
  try {
    return local.get("mingming", "cookie") || "";
  } catch (e) {
    return "";
  }
}

function saveCookie(value) {
  try {
    local.set("mingming", "cookie", value);
  } catch (e) {
  }
}

function captureCookie(resp) {
  if (!resp || !resp.headers) {
    return;
  }
  var raw = resp.headers["set-cookie"] || resp.headers["Set-Cookie"] || "";
  if (!raw) {
    return;
  }
  var parts = String(raw).split(/,(?=[^;]+?=)/);
  var jar = {};
  var old = cookie() ? cookie().split("; ") : [];
  for (var i = 0; i < old.length; i++) {
    var eq = old[i].indexOf("=");
    if (eq > 0) {
      jar[old[i].slice(0, eq)] = old[i].slice(eq + 1);
    }
  }
  for (var j = 0; j < parts.length; j++) {
    var pair = parts[j].split(";")[0].trim();
    var eq2 = pair.indexOf("=");
    if (eq2 > 0) {
      jar[pair.slice(0, eq2)] = pair.slice(eq2 + 1);
    }
  }
  var out = [];
  for (var key in jar) {
    out.push(key + "=" + jar[key]);
  }
  saveCookie(out.join("; "));
}

function headers(extra) {
  var h = {
    "User-Agent": UA,
    "Referer": HOST + "/",
    "Origin": HOST
  };
  var c = cookie();
  if (c) {
    h["Cookie"] = c;
  }
  if (extra) {
    for (var k in extra) {
      h[k] = extra[k];
    }
  }
  return h;
}

function formBody(obj) {
  var parts = [];
  for (var k in obj) {
    parts.push(encodeURIComponent(k) + "=" + encodeURIComponent(String(obj[k])));
  }
  return parts.join("&");
}
//‍​​‌‌​​​‌​​‌‌​​‌‌​​‌‌‌​​‌​​‌‌‌​​‌​​‌‌​‌‌‌​​‌‌​‌‌​​​‌‌​‌‌‌​​‌‌​​‌​​​‌‌​​​​​​‌‌​‌‌​‍

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch (e) {
    return null;
  }
}

function apiPost(path, obj) {
  var opt = {
    method: "POST",
    headers: headers({
      "Content-Type": "application/x-www-form-urlencoded"
    }),
    data: formBody(obj)
  };
  var resp = req(HOST + path, opt);
  captureCookie(resp);
  var data = parseJson(resp && resp.content);
  if (data && data.error === "NEED_PASS") {
    var pass = req(HOST + "/api/music-pass", {
      headers: headers()
    });
    captureCookie(pass);
    opt.headers = headers({
      "Content-Type": "application/x-www-form-urlencoded"
    });
    resp = req(HOST + path, opt);
    captureCookie(resp);
    data = parseJson(resp && resp.content);
  }
  return data;
}

function apiGet(path) {
  var resp = req(HOST + path, {
    headers: headers()
  });
  return parseJson(resp && resp.content);
}

function songArtist(song) {
  var names = song.ar || song.artists || song.artist || song.singer || "";
  if (Array.isArray(names)) {
    return names.map(function (x) {
      return typeof x === "string" ? x : (x.name || "");
    }).filter(Boolean).join(" / ");
  }
  return String(names || "");
}

function songAlbum(song) {
  var v = song.al || song.album || "";
  if (v && typeof v === "object") {
    return v.name || "";
  }
  return String(v || "");
}

function songCover(song) {
  var v = song.picUrl || (song.al && song.al.picUrl) || song.coverPath || song.image || song.pic || "";
  if (typeof v === "string" && v.indexOf("http") === 0) {
    return v.replace(/^http:\/\//, "https://");
  }
  return "";
}

function songVod(song, type) {
  var id = String(song.id || song.songId || song.mid || song.hash || "");
  var title = String(song.name || song.title || "未命名歌曲");
  var artist = songArtist(song);
  return {
    vod_id: type + ":" + id + ":" + encodeURIComponent(title) + ":" + encodeURIComponent(artist),
    vod_name: title,
    vod_pic: songCover(song),
    vod_remarks: artist,
    vod_year: "",
    vod_area: songAlbum(song)
  };
}

function extractTracks(data) {
  var payload = (data && data.data) || data || {};
  if (Array.isArray(payload)) {
    return payload;
  }
  if (payload.playlist && Array.isArray(payload.playlist.tracks)) {
    return payload.playlist.tracks;
//‍​​‌‌​​​‌​​‌‌​​‌‌​​‌‌‌​​‌​​‌‌‌​​‌​​‌‌​‌‌‌​​‌‌​‌‌​​​‌‌​‌‌‌​​‌‌​​‌​​​‌‌​​​​​​‌‌​‌‌​‍
  }
  if (Array.isArray(payload.tracks)) {
    return payload.tracks;
  }
  if (Array.isArray(payload.songs)) {
    return payload.songs;
  }
  if (Array.isArray(payload.items)) {
    return payload.items;
  }
  return [];
}

function chartTracks(chartId) {
  var data = apiPost("/api/music/list", {
    id: chartId,
    type: "wy"
  });
  return extractTracks(data);
}

async function init(ext) {
}

async function home(filter) {
  var classes = CHARTS.map(function (c) {
    return {
      type_id: "chart:" + c.id,
      type_name: c.name
    };
  });
  classes.push({
    type_id: "playlists",
    type_name: "推荐歌单"
  });
  return json({
    class: classes,
    filters: {}
  });
}

async function homeVod() {
  var tracks = chartTracks(CHARTS[0].id);
  var list = tracks.slice(0, 30).map(function (s) {
    return songVod(s, "wy");
  });
  return json({
    list: list
  });
}

async function category(tid, pg, filter, extend) {
  var page = Math.max(1, Number(pg) || 1);
  if (tid === "playlists") {
    var offset = (page - 1) * 30;
    var data = apiGet("/api/netease/catplaylists?cat=" + encodeURIComponent("全部歌单") + "&limit=30&offset=" + offset);
    var playlists = (data && data.playlists) || [];
    var list = playlists.map(function (p) {
      return {
        vod_id: "playlist:" + p.id + ":" + encodeURIComponent(String(p.name || "歌单")),
        vod_name: String(p.name || "歌单"),
        vod_pic: String(p.coverImgUrl || "").replace(/^http:\/\//, "https://"),
        vod_remarks: (p.trackCount || 0) + " 首"
      };
    });
    return json({
      page: page,
      pagecount: list.length >= 30 ? page + 1 : page,
      limit: list.length,
      total: list.length,
      list: list
    });
  }
  var chartId = String(tid || "").replace(/^chart:/, "") || CHARTS[0].id;
  var tracks = chartTracks(chartId);
  var start = (page - 1) * 50;
  var pageTracks = tracks.slice(start, start + 50);
  var vods = pageTracks.map(function (s) {
    return songVod(s, "wy");
  });
  return json({
    page: page,
    pagecount: Math.max(1, Math.ceil(tracks.length / 50)),
    limit: vods.length,
    total: tracks.length,
    list: vods
  });
}
//‍​​‌‌​​​‌​​‌‌​​‌‌​​‌‌‌​​‌​​‌‌‌​​‌​​‌‌​‌‌‌​​‌‌​‌‌​​​‌‌​‌‌‌​​‌‌​​‌​​​‌‌​​​​​​‌‌​‌‌​‍

async function detail(id) {
  var parts = String(id || "").split(":");
  if (parts[0] === "playlist") {
    var playlistId = parts[1] || "";
    var name = decodeURIComponent(parts[2] || "歌单");
    var tracks = chartTracks(playlistId);
    var episodes = tracks.slice(0, 500).map(function (s) {
      var sid = String(s.id || s.songId || s.mid || s.hash || "");
      var title = String(s.name || s.title || "未命名歌曲");
      var artist = songArtist(s);
      return title + (artist ? " - " + artist : "") + "$wy:" + sid;
    });
    return json({
      list: [
        {
          vod_id: id,
          vod_name: name,
          vod_pic: "",
          vod_content: "🦋 蝴蝶影视 · 明明音乐歌单，共 " + episodes.length + " 首",
          vod_play_from: "🦋 蝴蝶专线",
          vod_play_url: episodes.join("#")
        }
      ]
    });
  }
  var type = parts[0] || "wy";
  var songId = parts[1] || "";
  var title = decodeURIComponent(parts[2] || "歌曲");
  var artist = decodeURIComponent(parts[3] || "");
  return json({
    list: [
      {
        vod_id: id,
        vod_name: title,
        vod_pic: "",
        vod_actor: artist,
        vod_content: "🦋 蝴蝶影视 · 明明音乐",
        vod_play_from: "🦋 蝴蝶专线",
        vod_play_url: title + (artist ? " - " + artist : "") + "$" + type + ":" + songId
      }
    ]
  });
}

async function search(wd, quick, pg) {
  var page = Math.max(1, Number(pg) || 1);
  var types = ["wy", "qq", "kg"];
  var list = [];
  for (var i = 0; i < types.length; i++) {
    var data = apiPost("/api/music/search", {
      name: wd,
      type: types[i],
      page: page,
      limit: 20,
      format: 1
    });
    var tracks = extractTracks(data);
    for (var j = 0; j < tracks.length; j++) {
      var vod = songVod(tracks[j], types[i]);
      vod.vod_remarks = vod.vod_remarks + " · " + (types[i] === "wy" ? "网易云" : types[i] === "qq" ? "QQ" : "酷狗");
      list.push(vod);
    }
  }
  return json({
    page: page,
    pagecount: list.length >= 60 ? page + 1 : page,
    limit: list.length,
    total: list.length,
    list: list
  });
}

async function play(flag, id, flags) {
  var parts = String(id || "").split(":");
  var type = parts[0] || "wy";
  var songId = parts[1] || "";
  var data = apiPost("/api/music/url", {
    id: songId,
    type: type
//‍​​‌‌​​​‌​​‌‌​​‌‌​​‌‌‌​​‌​​‌‌‌​​‌​​‌‌​‌‌‌​​‌‌​‌‌​​​‌‌​‌‌‌​​‌‌​​‌​​​‌‌​​​​​​‌‌​‌‌​‍
  });
  var url = "";
  if (data && typeof data.data === "string") {
    url = data.data;
  } else if (data && data.data && typeof data.data.url === "string") {
    url = data.data.url;
  } else if (data && typeof data.url === "string") {
    url = data.url;
  }
  if (!url || url.indexOf("http") !== 0) {
    throw new Error("未取到播放地址（可能版权受限）");
  }
  return json({
    parse: 0,
    url: url.replace(/^http:\/\//, "https://"),
    header: {
      "User-Agent": UA,
      "Referer": HOST + "/"
    }
  });
}

export default {
  init: init,
  home: home,
  homeVod: homeVod,
  category: category,
  detail: detail,
  search: search,
  play: play
};

// --- System Signature ---
//‍​​‌‌​​​‌​​‌‌​​‌‌​​‌‌‌​​‌​​‌‌‌​​‌​​‌‌​‌‌‌​​‌‌​‌‌​​​‌‌​‌‌‌​​‌‌​​‌​​​‌‌​​​​​​‌‌​‌‌​‍
