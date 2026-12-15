// MX动漫 (MXdm) 映匣通用版
// 作者：Bolinxxlin
// 版本：1.0.1
// 标识：mxdm-yingxia-generic（后续版本保持此标识不变）
// 适用：映匣（Yingxia）JavaScript 爬虫；Mac（Node）与 iPhone/iPad/Apple TV（QuickJS-ng 0.17）均可运行
// 说明：
// - 由 Kazumi 规则 MXdm v2.4 转换版（2026-12-02）维护而来；站点 https://www.880nnn.com（原 dcc3.com 已迁移至此）。
// - v1.0.1 改动：补 homeVod（首页「日本动漫」最新一页），原先首页没有任何影片；其余抓取与取流逻辑保持不变。
// - 2026-12-09 实测：分类 36 条 / 详情 38 集 / 取流 HLS，媒体首包 HTTP 200。
// - 纯 JS 实现，只用映匣 prelude 的 req / pdfa / pdfh / pd，不使用 require / process / Intl / Node crypto。
// - 本文件只做公开页面采集；不登录、不绕过验证码、不解析付费内容。
// 本文件仅供学习与研究使用，请勿用于商业用途或侵犯他人合法权益。

const HOST = 'https://www.880nnn.com';
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

function text(url, referer) {
  const r = req(url, { headers: { 'User-Agent': UA, 'Referer': referer || HOST + '/' } });
  return r.content || '';
}
function abs(u, base) { try { return new URL(u, base || HOST + '/').href; } catch { return u || ''; } }
function cards(html) {
  const list = [];
  for (const item of pdfa(html, '.search li')) {
    const name = pdfh(item, 'h3 a&&Text');
    const link = pd(item, 'h3 a&&href', HOST + '/');
    if (!name || !link) continue;
    const m = pdfh(item, '&&Text').match(/状态：\s*([^\s]+)/);
    list.push({
      vod_id: link, vod_name: name,
      vod_pic: abs(pdfh(item, 'img.lazy&&data-original')),
      vod_remarks: m ? m[1] : '',
    });
  }
  if (!list.length) {
    for (const item of pdfa(html, '.main li')) {
      const name = pdfh(item, 'a&&title') || pdfh(item, '.txt a&&Text');
      const link = pd(item, 'a&&href', HOST + '/');
      if (!name || !link || !link.includes('/detail/')) continue;
      list.push({
        vod_id: link, vod_name: name,
        vod_pic: abs(pdfh(item, 'img.lazy&&data-original')),
        vod_remarks: pdfh(item, '.date&&Text'),
      });
    }
  }
  return list;
}
function mediaOf(html) {
  const h = html.replace(/\\\//g, '/').replace(/\\u0026/g, '&');
  const m = h.match(/https?:\/\/[^\s"'<>]+\.(?:m3u8|mp4)(?:\?[^\s"'<>]*)?/i);
  return m ? m[0] : '';
}

export default {
  home() {
    return { class: [
      { type_id: 'riman', type_name: '日本动漫' }, { type_id: 'guoman', type_name: '国产动漫' },
      { type_id: 'oman', type_name: '欧美动漫' }, { type_id: 'dmfilm', type_name: '动漫电影' },
    ] };
  },
  homeVod() {
    const list = cards(text(`${HOST}/type/riman/`));
    if (list.length) return { list };
    return { list: [{
      vod_id: '诊断',
      vod_name: 'MX动漫：首页读取失败（分类页没有解析到条目）',
      vod_remarks: '点进查看诊断',
      vod_content: '请求 ' + HOST + '/type/riman/ 未解析出影片卡片，站点可能改版或当前网络受阻。',
    }] };
  },
  category(tid, pg) {
    const page = parseInt(pg, 10) || 1;
    const url = page <= 1 ? `${HOST}/type/${tid}/` : `${HOST}/type/${tid}/${page}/`;
    const list = cards(text(url));
    return { page, pagecount: page + (list.length ? 1 : 0), limit: list.length, total: list.length, list };
  },
  search(wd) {
    return { list: cards(text(`${HOST}/search/?wd=${encodeURIComponent(wd)}`)) };
  },
  detail(id) {
    const url = abs(id);
    const html = text(url);
    const tabs = pdfa(html, '.playlist .tabs a').map((t) => pdfh(t, '&&Text').trim()).filter(Boolean);
    const roads = [];
    for (const ul of pdfa(html, '.playlist .row ul')) {
      const eps = pdfa(ul, 'li a').map((a) => `${pdfh(a, 'a&&Text')}$${pd(a, 'a&&href', url)}`).filter((e) => e.includes('$http'));
      if (eps.length) roads.push(eps.join('#'));
    }
    const title = pdfh(html, 'h2&&Text') || pdfh(html, 'title&&Text').split('-')[0].trim();
    return { list: [{
      vod_id: url,
      vod_name: title,
      vod_pic: abs(pdfh(html, '.detail img&&data-original') || pdfh(html, 'img.lazy&&data-original')),
      vod_remarks: '',
      vod_content: pdfh(html, '.detail&&Text').slice(0, 300),
      vod_play_from: roads.map((_, i) => tabs[i] || `线路${i + 1}`).join('$$$'),
      vod_play_url: roads.join('$$$'),
    }] };
  },
  play(flag, id) {
    const url = abs(id);
    const html = text(url);
    const m = mediaOf(html);
    if (m) return { parse: 0, url: m, header: { 'User-Agent': UA, 'Referer': url } };
    const ifr = pdfh(html, 'iframe&&src');
    if (ifr) {
      const iu = abs(ifr, url);
      const m2 = mediaOf(text(iu, url));
      if (m2) return { parse: 0, url: m2, header: { 'User-Agent': UA, 'Referer': iu } };
      return { parse: 1, url: iu };
    }
    return { parse: 1, url };
  },
};
