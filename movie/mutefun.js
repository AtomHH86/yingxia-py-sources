// MuteFun动漫映匣通用版 v1.0.3
// 作者：Bolinxxlin
// id: mutefun-yingxia-generic
// 说明：本地维护版。站点搜索在机房网络会触发图片验证码；本脚本不绕验证码，改用公开列表页做本地索引兜底。
// 分类/详情/播放走站点公开页面；播放直链来自播放页 DPlayer 配置。

let HOST = 'https://www.mutedm.com';
const FALLBACK_HOSTS = ['https://www.2kdm.com'];
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
const MEDIA_RE = /https?:\/\/[^"'\s<>]+?\.(?:m3u8|mp4|m4v|flv|mkv|mov|ts|mpd)(?:\?[^"'\s<>]*)?/i;

function clean(text) {
  return String(text || '').replace(/\s+/g, ' ').trim();
}

function absUrl(url, base) {
  const raw = clean(url);
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  if (raw.startsWith('//')) return 'https:' + raw;
  try { return new URL(raw, base || HOST + '/').toString(); } catch (e) { return raw; }
}

function pathOf(url) {
  try {
    const u = new URL(url);
    return u.pathname + u.search;
  } catch (e) {
    return String(url || '').replace(/^https?:\/\/[^/]+/i, '') || '/';
  }
}

function fetchPage(url, referer) {
  const target = absUrl(url, HOST + '/');
  const headers = { 'User-Agent': UA, 'Referer': referer || HOST + '/' };
  let r = req(target, { headers, timeout: 16000, racers: 2, hedge: 1000 });
  let code = Number(r && r.code) || 0;
  let html = r && r.content ? String(r.content) : '';
  if ((!code || code >= 500) && target.startsWith(HOST)) {
    for (const base of FALLBACK_HOSTS) {
      const alt = base + pathOf(target);
      const rr = req(alt, { headers: { 'User-Agent': UA, 'Referer': base + '/' }, timeout: 10000, racers: 2, hedge: 1000 });
      const cc = Number(rr && rr.code) || 0;
      if (cc >= 200 && cc < 400 && rr.content) {
        return { code: cc, url: rr.url || alt, html: String(rr.content), via: base };
      }
    }
  }
  return { code, url: (r && r.url) || target, html, via: HOST };
}

function isCaptcha(page) {
  const html = page && page.html ? page.html : '';
  return page.code === 403 && (html.includes('captcha/verify') || html.includes('安全验证') || html.includes('请输入图片中的'));
}

function diagnosticItem(title, message, remarks) {
  return {
    vod_id: 'diagnostic|' + encodeURIComponent(message),
    vod_name: title,
    vod_pic: '',
    vod_remarks: remarks || '诊断',
    vod_content: message,
  };
}

function pageCountOf(html, page) {
  let max = page || 1;
  const re = /page=(\d+)/g;
  let m;
  while ((m = re.exec(html || ''))) {
    const n = parseInt(m[1], 10);
    if (n > max) max = n;
  }
  return max;
}

function cardsOf(html, base) {
  const list = [];
  const seen = new Set();
  for (const item of pdfa(html, 'a.video-card')) {
    const link = pd(item, 'a&&href', base || HOST + '/');
    const name = clean(pdfh(item, '.video-card-title&&Text'));
    if (!name || !link || seen.has(link)) continue;
    seen.add(link);
    const pic = pdfh(item, 'img&&src') || pdfh(item, 'img&&data-src') || pdfh(item, 'img&&data-original');
    list.push({
      vod_id: link,
      vod_name: name,
      vod_pic: absUrl(pic, base || HOST + '/'),
      vod_remarks: clean(pdfh(item, '.poster-status&&Text')),
    });
  }
  if (list.length) return list;
  // 兜底：选择器失效时按 /video/<id> 链接抽取，避免静默空列表。
  const re = /href=["']([^"']*\/video\/\d+[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html || ''))) {
    const link = absUrl(m[1], base || HOST + '/');
    const inner = m[2] || '';
    const titleMatch = inner.match(/video-card-title[^>]*>([\s\S]*?)<\/span>/i);
    const name = clean((titleMatch ? titleMatch[1] : inner).replace(/<[^>]+>/g, ' '));
    if (!name || seen.has(link)) continue;
    seen.add(link);
    const picMatch = inner.match(/<img[^>]+(?:src|data-src)=["']([^"']+)["']/i);
    const remarksMatch = inner.match(/poster-status[^>]*>([\s\S]*?)<\/span>/i);
    list.push({
      vod_id: link,
      vod_name: name,
      vod_pic: absUrl(picMatch ? picMatch[1] : '', base || HOST + '/'),
      vod_remarks: clean(remarksMatch ? remarksMatch[1].replace(/<[^>]+>/g, ' ') : ''),
    });
  }
  return list;
}

function categoryUrl(tid, page) {
  const p = Math.max(1, parseInt(page, 10) || 1);
  if (tid === 'recommend') return HOST + '/';
  if (tid === 'new1') return `${HOST}/new?tab=1&page=${p}`;
  if (tid === 'today') return p > 1 ? `${HOST}/new?tab=0&page=${p}` : `${HOST}/new?tab=0`;
  if (tid === 'week') return `${HOST}/week`;
  const cat = { cat20: '20', cat24: '24', cat25: '25', cat26: '26' }[tid];
  if (cat) return `${HOST}/category/${cat}?page=${p}`;
  return HOST + '/';
}

function listResult(page, pagecount, list) {
  const limit = list.length;
  return { page, pagecount, limit, total: pagecount > 1 ? pagecount * Math.max(limit, 1) : limit, list };
}

function localIndexSearch(wd) {
  const needle = clean(wd).replace(/\s+/g, '').toLowerCase();
  if (!needle) return [];
  const urls = [HOST + '/', `${HOST}/new?tab=1&page=1`, `${HOST}/category/20?page=1`, `${HOST}/category/20?page=2`];
  const out = [];
  const seen = new Set();
  for (const url of urls) {
    const page = fetchPage(url, HOST + '/');
    if (!page.html || isCaptcha(page)) continue;
    for (const item of cardsOf(page.html, page.url)) {
      const nameKey = clean(item.vod_name).replace(/\s+/g, '').toLowerCase();
      if (!nameKey.includes(needle) || seen.has(item.vod_id)) continue;
      seen.add(item.vod_id);
      out.push({ ...item, vod_remarks: item.vod_remarks ? `${item.vod_remarks} · 本地索引` : '本地索引命中' });
      if (out.length >= 30) return out;
    }
  }
  return out;
}

function parseLibraryConfig(html) {
  const m = String(html || '').match(/<script[^>]+id=["']member-library-config["'][^>]*>([\s\S]*?)<\/script>/i);
  if (!m) return null;
  try { return JSON.parse(m[1]); } catch (e) { return null; }
}

function episodeNumber(label) {
  const m = String(label || '').match(/(\d+)/);
  return m ? parseInt(m[1], 10) : 999999;
}

function decodeEscaped(text) {
  return String(text || '')
    .replace(/\\u([0-9a-fA-F]{4})/g, (m, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\\//g, '/')
    .replace(/\\"/g, '"')
    .replace(/\\'/g, "'");
}

function mediaOf(html) {
  if (!html) return '';
  const text = decodeEscaped(String(html));
  const m = text.match(MEDIA_RE);
  return m ? m[0] : '';
}

function playSourceOf(html) {
  const text = String(html || '');
  const m = text.match(/MXPRO_DPLAYER_CONFIG\s*=\s*\{[\s\S]*?source:\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')/);
  if (m) {
    const raw = m[1];
    try {
      const src = raw.startsWith('"') ? JSON.parse(raw) : decodeEscaped(raw.slice(1, -1));
      if (MEDIA_RE.test(src)) return src;
      if (/^https?:\/\//i.test(src)) return src;
    } catch (e) { /* fall through */ }
  }
  return mediaOf(text);
}

export default {
  init(ext) {
    const raw = typeof ext === 'string' ? ext.trim() : '';
    if (!raw) return;
    try {
      const obj = JSON.parse(raw);
      if (obj && typeof obj.host === 'string' && /^https?:\/\//i.test(obj.host)) HOST = obj.host.replace(/\/$/, '');
    } catch (e) {
      if (/^https?:\/\//i.test(raw)) HOST = raw.replace(/\/$/, '');
    }
  },

  home() {
    return {
      class: [
        { type_id: 'recommend', type_name: '推荐' },
        { type_id: 'new1', type_name: '新片上线' },
        { type_id: 'today', type_name: '今日更新' },
        { type_id: 'cat20', type_name: '日漫' },
        { type_id: 'cat24', type_name: '美漫' },
        { type_id: 'cat25', type_name: '特摄' },
        { type_id: 'cat26', type_name: '日剧' },
        { type_id: 'week', type_name: '追番周表' },
      ],
      filters: {},
    };
  },

  homeVod() {
    const page = fetchPage(HOST + '/', HOST + '/');
    const list = cardsOf(page.html, page.url).slice(0, 24);
    if (list.length) return { list };
    return { list: [diagnosticItem('MuteFun 首页暂无列表', `首页请求返回 HTTP ${page.code || 0}，未解析到视频卡片。地址：${page.url}`, '首页诊断')] };
  },

  category(tid, pg) {
    const pageNo = Math.max(1, parseInt(pg, 10) || 1);
    if (tid === 'recommend' && pageNo > 1) return listResult(pageNo, 1, []);
    if (tid === 'week' && pageNo > 1) return listResult(pageNo, 1, []);
    const url = categoryUrl(tid, pageNo);
    const page = fetchPage(url, HOST + '/');
    if (isCaptcha(page)) {
      return listResult(pageNo, 1, [diagnosticItem('MuteFun 分类需要安全验证', `分类页触发图片验证码（HTTP ${page.code}）。脚本不绕验证码；请换家里网络/真机再试。地址：${page.url}`, '验证码')]);
    }
    const list = cardsOf(page.html, page.url);
    if (list.length) return listResult(pageNo, pageCountOf(page.html, pageNo), list);
    if (tid === 'today' && page.html.includes('今日暂无更新')) {
      return listResult(pageNo, 1, [diagnosticItem('今日暂无更新', '站点“今日更新”页当前显示“今日暂无更新”（按北京时间统计）。可以先看“新片上线”或“推荐”。', '暂无更新')]);
    }
    return listResult(pageNo, 1, [diagnosticItem('MuteFun 分类暂无列表', `分类请求返回 HTTP ${page.code || 0}，未解析到视频卡片。地址：${page.url}`, '分类诊断')]);
  },

  search(wd) {
    const keyword = clean(wd);
    if (!keyword) return { list: [] };
    const url = `${HOST}/search?q=${encodeURIComponent(keyword)}`;
    const page = fetchPage(url, HOST + '/');
    const list = cardsOf(page.html, page.url);
    if (list.length) return { list };
    const local = localIndexSearch(keyword);
    if (local.length) return { list: local };
    if (isCaptcha(page)) {
      return { list: [diagnosticItem('MuteFun 搜索需要安全验证', `站点搜索触发图片验证码（HTTP ${page.code}），本地索引也未命中“${keyword}”。脚本不绕验证码；家里网络/真机可能可直接搜。`, '搜索诊断')] };
    }
    return { list: [diagnosticItem('MuteFun 搜索暂无结果', `搜索“${keyword}”返回 HTTP ${page.code || 0}，站点搜索与本地索引均未命中。`, '搜索诊断')] };
  },

  detail(id) {
    const rawId = String(id || '');
    if (rawId.startsWith('diagnostic|')) {
      let message = rawId.slice('diagnostic|'.length);
      try { message = decodeURIComponent(message); } catch (e) { /* keep raw */ }
      return { list: [{ vod_id: rawId, vod_name: 'MuteFun 诊断', vod_pic: '', vod_remarks: '诊断', vod_content: message, vod_play_from: '', vod_play_url: '' }] };
    }
    const url = /^https?:\/\//i.test(rawId) ? rawId : `${HOST}/video/${rawId}`;
    const page = fetchPage(url, HOST + '/');
    if (isCaptcha(page)) {
      return { list: [{ vod_id: url, vod_name: 'MuteFun 详情需要安全验证', vod_pic: '', vod_remarks: '验证码', vod_content: `详情页触发图片验证码（HTTP ${page.code}）。脚本不绕验证码；请换家里网络/真机再试。地址：${page.url}`, vod_play_from: '', vod_play_url: '' }] };
    }
    const html = page.html;
    const config = parseLibraryConfig(html);
    const video = config && config.video ? config.video : {};
    const metaSpans = pdfa(html, '.detail-meta > span').map((x) => clean(pdfh(x, 'span&&Text'))).filter((x) => x && x !== '收藏');
    const genres = pdfa(html, '.detail-genre').map((x) => clean(pdfh(x, 'a&&Text'))).filter(Boolean);
    const year = metaSpans.find((x) => /^(19|20)\d{2}$/.test(x)) || '';
    const remarks = video.remarks || metaSpans.find((x) => /集|全|OVA|剧场版|更新/.test(x)) || clean(pdfh(html, '.poster-status&&Text'));
    const area = metaSpans.find((x) => x !== year && x !== remarks) || '';
    const roads = [];
    const names = [];
    for (const panel of pdfa(html, '.episode-panel')) {
      const eps = [];
      const seen = new Set();
      for (const a of pdfa(panel, '.episode-list a')) {
        const href = pd(a, 'a&&href', HOST + '/');
        const label = clean(pdfh(a, '.episode-label&&Text') || pdfh(a, 'a&&Text'));
        if (!href || !label || seen.has(href)) continue;
        seen.add(href);
        eps.push({ label, href, n: episodeNumber(label) });
      }
      if (!eps.length) continue;
      eps.sort((a, b) => a.n - b.n);
      const head = clean(pdfh(panel, '.episode-source-title&&Text') || pdfh(panel, 'h3&&Text') || pdfh(panel, 'h2&&Text') || `线路${names.length + 1}`).replace(/\s*·\s*\d+\s*集\s*$/, '');
      names.push(head || `线路${names.length + 1}`);
      roads.push(eps.map((e) => `${e.label}$${e.href}`).join('#'));
    }
    const name = video.title || clean(pdfh(html, 'h1&&Text'));
    const content = clean(pdfh(html, '.detail-summary&&Text') || pdfh(html, 'meta[property="og:description"]&&content'));
    if (!roads.length) {
      return { list: [{ vod_id: url, vod_name: name || 'MuteFun 详情暂无选集', vod_pic: absUrl(video.cover || pdfh(html, 'meta[property="og:image"]&&content'), HOST + '/'), vod_remarks: remarks || '无选集', vod_year: year, vod_area: area, vod_content: content || `详情页返回 HTTP ${page.code || 0}，未解析到选集。地址：${page.url}`, vod_play_from: '', vod_play_url: '' }] };
    }
    return {
      list: [{
        vod_id: video.url || url,
        vod_name: name,
        vod_pic: absUrl(video.cover || pdfh(html, 'meta[property="og:image"]&&content'), HOST + '/'),
        vod_remarks: remarks,
        vod_year: year,
        vod_area: area,
        vod_content: genres.length ? `${content}\n类型：${genres.join(' / ')}` : content,
        vod_play_from: names.join('$$$'),
        vod_play_url: roads.join('$$$'),
      }],
    };
  },

  play(flag, id) {
    const url = String(id || '');
    if (url.startsWith('diagnostic|')) {
      let message = url.slice('diagnostic|'.length);
      try { message = decodeURIComponent(message); } catch (e) { /* keep raw */ }
      return { parse: 0, url: '', errMsg: message, msg: message };
    }
    if (MEDIA_RE.test(url)) return { parse: 0, url, header: { 'User-Agent': UA, 'Referer': HOST + '/' } };
    const detailUrl = url.replace(/\/play\/\d+\/\d+.*$/, '');
    const page = fetchPage(url, detailUrl || HOST + '/');
    if (isCaptcha(page)) {
      const message = `播放页触发图片验证码（HTTP ${page.code}）。脚本不绕验证码；请换家里网络/真机再试。`;
      return { parse: 0, url: '', errMsg: message, msg: message };
    }
    const src = playSourceOf(page.html);
    if (src && MEDIA_RE.test(src)) {
      return { parse: 0, url: src, header: { 'User-Agent': UA, 'Referer': url }, retryHeader: { 'User-Agent': UA, 'Referer': url } };
    }
    if (src && /^https?:\/\//i.test(src)) {
      return { parse: 1, url: src, header: { 'User-Agent': UA, 'Referer': url }, msg: '播放页给出的是页面地址，已交给映匣嗅探' };
    }
    return { parse: 1, url, header: { 'User-Agent': UA, 'Referer': detailUrl || HOST + '/' }, msg: `未在播放页找到直链（HTTP ${page.code || 0}），已交给映匣嗅探` };
  },
};
