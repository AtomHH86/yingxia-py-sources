// ruyi.js — 如意资源 CMS 接口片源（TVBox JS 蜘蛛）
//
// 接口（苹果 CMS v10 标准）：
//   https://cj.rycjapi.com/api.php/provide/vod/?ac=list                    分类 + 最新数据
//   ?ac=detail&t=<type_id>&pg=<page>                                      分类列表（带播放地址）
//   ?ac=detail&ids=<vod_id>                                               详情
//   ?ac=detail&wd=<关键词>&pg=<page>                                     搜索
//
// 这个接口的 vod_play_url 有两条线路：rym3u8 是可直接播的 m3u8，ruyi 是网页分享页。
// 蜘蛛只保留 m3u8 线路，iPhone 上就不用等网页嗅探，点开就能播。
//
// 只用 Mac(Node) 与 iPhone/iPad/Apple TV(QuickJS) 都有的能力：
// 全局 req()、JSON.parse、encodeURIComponent、Array#map，# 不用 require / Buffer / fs / Intl。

var HOST = 'https://cj.rycjapi.com/api.php/provide/vod/';
var UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
var PAGESIZE = 20;

// 一次 GET，接口本身返回 JSON，不用正则抠页面
function api(query) {
    var res = req(HOST + '?' + query, {
        headers: { 'User-Agent': UA, 'Accept': 'application/json' },
    });
    if (!res || !res.content) {
        throw new Error('接口没有返回内容：' + query);
    }
    try {
        return JSON.parse(res.content);
    } catch (e) {
        throw new Error('接口返回的不是 JSON（' + query + '）：' + String(res.content).slice(0, 120));
    }
}

// CMS 的 vod 对象 → TVBox 的电影对象
function toVod(v) {
    return {
        vod_id: String(v.vod_id),
        vod_name: v.vod_name || '',
        vod_pic: v.vod_pic || '',
        vod_remarks: v.vod_remarks || '',
        type_name: v.type_name || '',
        vod_year: v.vod_year || '',
        vod_area: v.vod_area || '',
        vod_lang: v.vod_lang || '',
        vod_actor: v.vod_actor || '',
        vod_director: v.vod_director || '',
        vod_content: v.vod_blurb || v.vod_content || '',
    };
}

// 只留能直接播的 m3u8 线路，返回 {from, url} 两个 $$$ 拼接的字符串
function pickM3u8(from, url) {
    var lines = (from || '').split('$$$');
    var groups = (url || '').split('$$$');
    var keepFrom = [];
    var keepUrl = [];
    for (var i = 0; i < groups.length; i++) {
        var g = groups[i] || '';
        if (g.indexOf('.m3u8') < 0) continue;   // 分享页 / 需要解析的线路丢掉
        keepFrom.push(lines[i] || ('线路' + (i + 1)));
        keepUrl.push(g);
    }
    return { from: keepFrom.join('$$$'), url: keepUrl.join('$$$') };
}

async function init(ext) { }

async function home(filter) {
    var d = api('ac=list');
    var classes = d['class'] || [];
    var tops = [];
    var filters = {};
    for (var i = 0; i < classes.length; i++) {
        var c = classes[i];
        if (Number(c.type_pid) !== 0) continue;
        var tid = String(c.type_id);
        tops.push({ type_id: tid, type_name: c.type_name });
        var subs = [];
        for (var j = 0; j < classes.length; j++) {
            if (String(classes[j].type_pid) === tid) {
                subs.push({ n: classes[j].type_name, v: String(classes[j].type_id) });
            }
        }
        if (subs.length) {
            filters[tid] = [{
                key: 'type',
                name: '类型',
                value: [{ n: '全部', v: '' }].concat(subs),
            }];
        }
    }
    return JSON.stringify({ class: tops, filters: filters });
}

async function homeVod() {
    // 首页推荐：接口默认给的最新 20 条
    var d = api('ac=detail&pg=1');
    return JSON.stringify({ list: (d.list || []).map(toVod) });
}

async function category(tid, pg, filter, extend) {
    var type = (extend && extend.type) ? String(extend.type) : String(tid);
    var page = Math.max(1, Number(pg) || 1);
    var d = api('ac=detail&t=' + type + '&pg=' + page);
    var list = (d.list || []).map(toVod);
    return JSON.stringify({
        page: page,
        pagecount: Number(d.pagecount) || 1,
        limit: Number(d.limit) || PAGESIZE,
        total: Number(d.total) || 0,
        list: list,
    });
}

async function detail(id) {
    var d = api('ac=detail&ids=' + encodeURIComponent(String(id)));
    var raw = (d.list || [])[0];
    if (!raw) return JSON.stringify({ list: [] });
    var vod = toVod(raw);
    var picked = pickM3u8(raw.vod_play_from, raw.vod_play_url);
    vod.vod_play_from = picked.from;
    vod.vod_play_url = picked.url;
    return JSON.stringify({ list: [vod] });
}

async function search(wd, quick, pg) {
    var page = Math.max(1, Number(pg) || 1);
    var d = api('ac=detail&wd=' + encodeURIComponent(String(wd)) + '&pg=' + page);
    return JSON.stringify({
        page: page,
        pagecount: Number(d.pagecount) || 1,
        list: (d.list || []).map(toVod),
    });
}

async function play(flag, id, flags) {
    // 接口给的就是 m3u8 地址本身，不需要嗅探，也不需要解析
    return JSON.stringify({
        parse: 0,
        url: id,
        header: { 'User-Agent': UA },
    });
}

export default { init, home, homeVod, category, detail, search, play };
