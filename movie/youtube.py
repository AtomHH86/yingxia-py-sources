# YouTube FongMi 爬虫 v1.0.5（Roman，2026-12-03）
import hashlib
import json
import re
import time
import unicodedata
import urllib.parse

try:
    from base.spider import Spider as BaseSpider
except Exception:
    class BaseSpider(object):
        pass


# ==== 宿主垫片（net / local）====
# 原版面向 FongMi 宿主：net（请求＋缓存）与 local（持久 KV）由基类提供，
# 本文件自己从不定义。映匣等基类没有这两个属性时，Spider 初始化时用
# hasattr 判断、缺了才装上下面这套自带实现；基类本来就有的不覆盖、
# 原行为不变。
import os as _os
import tempfile as _tempfile
import threading as _threading

try:
    import requests as _requests
except Exception:
    _requests = None


class _ShimNet(object):
    # 缓存进程内共享：宿主每次调用可能新建 Spider 实例，缓存不能跟实例走。
    _cache = {}
    _cache_lock = _threading.Lock()

    def req(self, url, options=None):
        options = options or {}
        method = str(options.get("method") or "GET").upper()
        headers = options.get("headers") or {}
        try:
            timeout = float(options.get("timeout") or 8000) / 1000.0
        except Exception:
            timeout = 8.0
        data = options.get("data")
        post_type = str(options.get("postType") or "")
        if _requests is not None:
            return self._req_requests(url, method, headers, timeout, data, post_type)
        return self._req_urllib(url, method, headers, timeout, data, post_type)

    def _resp_dict(self, code, content, headers):
        return {
            "code": int(code or 0),
            "content": content if isinstance(content, str) else "",
            "headers": headers or {},
        }

    def _err_dict(self, exc):
        return {
            "code": 0,
            "content": "",
            "headers": {},
            "error": str(exc),
        }

    def _req_requests(self, url, method, headers, timeout, data, post_type):
        kwargs = {
            "headers": headers,
            "timeout": timeout,
        }
        if method != "GET" and data is not None:
            if post_type == "json":
                kwargs["json"] = data
            else:
                kwargs["data"] = data
        try:
            resp = _requests.request(method, url, **kwargs)
        except Exception as exc:
            return self._err_dict(exc)
        out_headers = {}
        try:
            for key, value in resp.headers.items():
                out_headers[key] = value
        except Exception:
            pass
        try:
            raw_headers = getattr(getattr(resp, "raw", None), "headers", None)
            getlist = getattr(raw_headers, "getlist", None)
            if getlist is not None:
                cookies = getlist("Set-Cookie")
                if cookies:
                    out_headers["Set-Cookie"] = list(cookies)
        except Exception:
            pass
        try:
            text = resp.text
        except Exception:
            text = ""
        return self._resp_dict(resp.status_code, text, out_headers)

    def _req_urllib(self, url, method, headers, timeout, data, post_type):
        import urllib.error
        import urllib.request

        body = None
        hdrs = dict(headers or {})
        if method != "GET" and data is not None:
            if post_type == "json":
                body = json.dumps(data).encode("utf-8")
                hdrs.setdefault("Content-Type", "application/json")
            elif isinstance(data, dict):
                body = urllib.parse.urlencode(data).encode("utf-8")
                hdrs.setdefault(
                    "Content-Type", "application/x-www-form-urlencoded"
                )
            elif isinstance(data, str):
                body = data.encode("utf-8")
            else:
                body = data
        request = urllib.request.Request(
            url, data=body, headers=hdrs, method=method
        )
        try:
            with urllib.request.urlopen(request, timeout=timeout) as resp:
                text = resp.read().decode("utf-8", "replace")
                out_headers = dict(resp.headers.items())
                cookies = resp.headers.get_all("Set-Cookie")
                if cookies:
                    out_headers["Set-Cookie"] = list(cookies)
                return self._resp_dict(resp.getcode(), text, out_headers)
        except urllib.error.HTTPError as err:
            try:
                text = err.read().decode("utf-8", "replace")
            except Exception:
                text = ""
            out_headers = {}
            try:
                out_headers = dict(err.headers.items())
                cookies = err.headers.get_all("Set-Cookie")
                if cookies:
                    out_headers["Set-Cookie"] = list(cookies)
            except Exception:
                pass
            return self._resp_dict(err.code, text, out_headers)
        except Exception as exc:
            return self._err_dict(exc)

    def cached(self, key, options, producer):
        options = options or {}
        try:
            ttl = float(options.get("ttl") or 0)
        except Exception:
            ttl = 0
        stale = bool(options.get("stale"))
        now = time.time() * 1000.0
        with _ShimNet._cache_lock:
            entry = _ShimNet._cache.get(key)
        if entry is not None and now < entry[1]:
            return entry[0]
        try:
            value = producer()
        except Exception:
            if stale and entry is not None:
                return entry[0]
            raise
        expire = now + ttl if ttl > 0 else float("inf")
        with _ShimNet._cache_lock:
            _ShimNet._cache[key] = (value, expire)
        return value

    def peek(self, key):
        now = time.time() * 1000.0
        with _ShimNet._cache_lock:
            entry = _ShimNet._cache.get(key)
        if entry is None:
            return None
        if now >= entry[1]:
            return None
        return entry[0]

    def clearCache(self, key=None):
        with _ShimNet._cache_lock:
            if key is None:
                _ShimNet._cache.clear()
            else:
                _ShimNet._cache.pop(key, None)

    def sleep(self, ms):
        try:
            time.sleep(float(ms) / 1000.0)
        except Exception:
            pass

    def batch(self, items):
        items = list(items or [])
        if not items:
            return []
        results = [None] * len(items)

        def run(index, item):
            try:
                results[index] = self.req(item.get("url"), item.get("options"))
            except Exception as exc:
                results[index] = self._err_dict(exc)

        try:
            from concurrent.futures import ThreadPoolExecutor

            with ThreadPoolExecutor(max_workers=min(8, len(items))) as pool:
                futures = [
                    pool.submit(run, index, item)
                    for index, item in enumerate(items)
                ]
                for future in futures:
                    future.result()
        except Exception:
            for index, item in enumerate(items):
                if results[index] is None:
                    run(index, item)
        # 并发下个别请求传输失败（code 0）的，逐个顺序重试一次：
        # 慢出口环境里并发连接互相拖超时，顺序单发往往能过；
        # 与原版「batch 抛错就逐个 req 兜底」的思路一致，只补失败槽位。
        for index, item in enumerate(items):
            result = results[index]
            if (
                isinstance(result, dict)
                and not result.get("code")
                and result.get("error")
            ):
                run(index, item)
        return results


class _ShimLocal(object):
    # 进程内共享存储＋临时目录文件落盘（尽力而为，落盘失败只用内存）。
    _store = {}
    _loaded = False
    _lock = _threading.Lock()

    def _path(self):
        return _os.path.join(_tempfile.gettempdir(), "yt_spider_local.json")

    def _ensure_loaded(self):
        with _ShimLocal._lock:
            if _ShimLocal._loaded:
                return
            _ShimLocal._loaded = True
            try:
                with open(self._path(), "r", encoding="utf-8") as fh:
                    data = json.load(fh)
                if isinstance(data, dict):
                    _ShimLocal._store.update(data)
            except Exception:
                pass

    def _persist(self):
        try:
            text = json.dumps(_ShimLocal._store, ensure_ascii=False)
        except Exception:
            return
        try:
            tmp_path = self._path() + ".tmp"
            with open(tmp_path, "w", encoding="utf-8") as fh:
                fh.write(text)
            _os.replace(tmp_path, self._path())
        except Exception:
            pass

    def get(self, key):
        self._ensure_loaded()
        with _ShimLocal._lock:
            return _ShimLocal._store.get(key)

    def set(self, key, value):
        self._ensure_loaded()
        with _ShimLocal._lock:
            _ShimLocal._store[key] = value
            self._persist()

    def delete(self, key):
        self._ensure_loaded()
        with _ShimLocal._lock:
            _ShimLocal._store.pop(key, None)
            self._persist()


def _install_host_shims(spider):
    try:
        has_net = hasattr(spider, "net")
    except Exception:
        has_net = False
    if not has_net:
        try:
            spider.net = _ShimNet()
        except Exception:
            pass
    try:
        has_local = hasattr(spider, "local")
    except Exception:
        has_local = False
    if not has_local:
        try:
            spider.local = _ShimLocal()
        except Exception:
            pass


DEFAULT_HOST = "https://www.youtube.com"
QUALITY_WORKER = "https://yt-quality.yishengheqiu7679.workers.dev"
BRAND_NAME = "蝴蝶影视"
HL = "zh-CN"
GL = "US"
TV_UA = "Mozilla/5.0 (ChromiumStylePlatform) Cobalt/25.lts.30.1034943-gold (unlike Gecko), Unknown_TV_Unknown_0/Unknown (Unknown, Unknown)"
VIS_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_7_3) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15"
AND_UA = "com.google.android.youtube/20.10.38 (Linux; U; Android 14; Pixel 8) gzip"
VR_UA = "com.google.android.apps.youtube.vr.oculus/1.60.19 (Linux; U; Android 12; Quest 3) gzip"
IOS_UA = "com.google.ios.youtube/21.26.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)"
WEB_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
OAUTH_CLIENT_ID = "861556708454-d6dlm3lh05idd8npek18k6be8ba3oc68.apps.googleusercontent.com"
OAUTH_CLIENT_SECRET = "SboVhoG9s0rNafixCSGGKXAT"
OAUTH_SCOPE = "http://gdata.youtube.com https://www.googleapis.com/auth/youtube-paid-content"
AUTH_KINDS = [
    "VISIONOS",
    "ANDROID",
    "TVHTML5",
    "IOS",
]
VID_RE = re.compile(r"^[A-Za-z0-9_-]{11}$")
STATIC_LADDER = [
    2160,
    1440,
    1080,
    720,
    480,
    360,
    240,
    144,
]

TOPICS = [
    {
        "id": "music",
        "name": "音乐",
        "browseId": "FEtopics_music",
        "kw": "音乐",
        "kws": [
            "音乐",
            "歌曲",
            "华语音乐",
            "MV",
            "流行音乐",
        ],
    },
    {
        "id": "gaming",
        "name": "游戏",
        "browseId": "FEtopics_gaming",
        "kw": "游戏",
        "kws": [
            "游戏",
            "游戏实况",
            "电竞",
            "游戏解说",
        ],
    },
    {
        "id": "news",
        "name": "新闻",
        "browseId": "FEtopics_news",
        "kw": "新闻",
        "kws": [
            "新闻",
            "今日新闻",
            "国际新闻",
            "时事新闻",
        ],
    },
    {
        "id": "hktw",
        "name": "港台新闻",
        "browseId": "",
        "kw": "香港新闻直播",
        "searchOnly": True,
        "liveSp": True,
        "liveOnly": True,
        "kws": [
            "香港新闻直播",
            "台湾新闻直播",
            "TVBS直播",
            "无线新闻直播",
            "有线新闻直播",
            "新闻直播",
        ],
    },
    {
        "id": "sports",
        "name": "体育",
        "browseId": "FEtopics_sports",
        "kw": "体育",
        "kws": [
            "体育",
            "体育新闻",
            "足球",
            "篮球",
        ],
    },
    {
        "id": "live",
        "name": "直播",
        "browseId": "FEtopics_live",
        "kw": "直播",
        "liveSp": True,
        "kws": [
            "直播",
            "新闻直播",
            "体育直播",
        ],
    },
    {
        "id": "movies",
        "name": "电影",
        "browseId": "",
        "kw": "电影",
        "searchOnly": True,
        "kws": [
            "电影",
            "最新电影",
            "动作电影",
            "喜剧电影",
            "爱情电影",
            "悬疑电影",
            "科幻电影",
            "战争电影",
            "剧情电影",
        ],
        "filtersDef": [
            {
                "key": "genre",
                "name": "类型",
                "options": [
                    {
                        "value": "",
                        "name": "全部",
                    },
                    {
                        "value": "动作电影",
                        "name": "动作",
                    },
                    {
                        "value": "喜剧电影",
                        "name": "喜剧",
                    },
                    {
                        "value": "爱情电影",
                        "name": "爱情",
                    },
                    {
                        "value": "悬疑电影",
                        "name": "悬疑",
                    },
                    {
                        "value": "科幻电影",
                        "name": "科幻",
                    },
                    {
                        "value": "战争电影",
                        "name": "战争",
                    },
                    {
                        "value": "剧情电影",
                        "name": "剧情",
                    },
                ],
            },
        ],
    },
    {
        "id": "drama",
        "name": "电视剧",
        "browseId": "",
        "kw": "电视剧",
        "searchOnly": True,
        "kws": [
            "电视剧",
            "国产剧",
            "热播剧",
            "古装剧",
            "都市剧",
            "悬疑剧",
        ],
        "filtersDef": [
            {
                "key": "genre",
                "name": "类型",
                "options": [
                    {
                        "value": "",
                        "name": "全部",
                    },
                    {
                        "value": "古装剧",
                        "name": "古装",
                    },
                    {
                        "value": "都市剧",
                        "name": "都市",
                    },
                    {
                        "value": "悬疑剧",
                        "name": "悬疑",
                    },
                    {
                        "value": "爱情剧",
                        "name": "爱情",
                    },
                    {
                        "value": "家庭剧",
                        "name": "家庭",
                    },
                ],
            },
        ],
    },
    {
        "id": "shortdrama",
        "name": "短剧",
        "browseId": "",
        "kw": "短剧",
        "searchOnly": True,
        "kws": [
            "短剧",
            "短剧全集",
            "新剧",
            "霸总短剧",
            "逆袭短剧",
            "甜宠短剧",
            "古装短剧",
        ],
        "filtersDef": [
            {
                "key": "genre",
                "name": "类型",
                "options": [
                    {
                        "value": "",
                        "name": "全部",
                    },
                    {
                        "value": "霸总短剧",
                        "name": "霸总",
                    },
                    {
                        "value": "逆袭短剧",
                        "name": "逆袭",
                    },
                    {
                        "value": "甜宠短剧",
                        "name": "甜宠",
                    },
                    {
                        "value": "古装短剧",
                        "name": "古装",
                    },
                ],
            },
        ],
    },
]

LOGIN_CATS = [
    {
        "id": "home_rec",
        "name": "首页推荐",
        "browseId": "default",
    },
    {
        "id": "subs",
        "name": "订阅",
        "browseId": "FEsubscriptions",
    },
    {
        "id": "history",
        "name": "历史记录",
        "browseId": "FEhistory",
    },
    {
        "id": "watchlater",
        "name": "稍后观看",
        "browseId": "VLWL",
    },
    {
        "id": "liked",
        "name": "我喜欢的",
        "browseId": "VLLL",
    },
    {
        "id": "playlists",
        "name": "我的播放列表",
        "browseId": "FEplaylist_aggregation",
    },
]

_NUM = "[0-9０-９零一二三四五六七八九十百千万亿两廿卅拾佰仟萬壹贰叁肆伍陆柒捌玖億,，]+"
_UNIT = "(个视频|个片段|章节|篇章|学时|课时|集|话|期|首|部|章|回|条|季|段|幕|篇|节|课|卷|册|讲|堂|片段|个)"
_BANNED_RES = [
    re.compile("(共|总|全|一共|合计|全部)(计|有|部|共|剧){0,2}\\s*" + _NUM + "\\s*(余|多|来)?\\s*" + _UNIT),
    re.compile(
        _NUM
        + "\\s*(余|多|来)?\\s*"
        + _UNIT
        + "\\s*(已)?\\s*(完结|全集|完整|全版|更新完|更完|未完结|未完待续|完结撒花)"
    ),
    re.compile(
        "(完结撒花|未完待续|全集版|完结版|完整版|无删减版|未删减版|全集|完结|完整|无删减|未删减)\\s*"
        + _NUM
        + "\\s*"
        + _UNIT
    ),
    re.compile("^\\s*" + _NUM + "\\s*" + _UNIT + "\\s*$"),
    re.compile("(总)?(集|话|期|章|季|节|课|讲|堂|条|首|回|视频|课时|学时|章节)(数|总数)\\s*[:：]?\\s*" + _NUM),
    re.compile("总数\\s*[:：]?\\s*" + _NUM + "\\s*" + _UNIT),
    re.compile("(更新至|更新到|已更新|连载至|更至|更到|连载中|更新中)\\s*第?\\s*" + _NUM + "\\s*" + _UNIT),
    re.compile(_NUM + "\\s*" + _UNIT + "[^0-9A-Za-z\\u3400-\\u9fff]{0,20}(连载中|更新中|未完结|未完待续|完结撒花)"),
    re.compile(r"(all|total)\s+\d+\s+(episodes?|videos?)", re.I),
    re.compile(r"\d+\s+(episodes?|videos?)\s+(total|complete)", re.I),
    re.compile(r"^\d+\s+(episodes?|videos?)$", re.I),
]


class _HttpError(Exception):
    def __init__(self, code):
        Exception.__init__(self, "YouTube 接口请求失败（HTTP %d）" % code)
        self.code = code


class _NotFound(Exception):
    pass


class _CacheMiss(Exception):
    pass


def _text_of(t):
    if not t:
        return ""
    if isinstance(t, str):
        return t
    if isinstance(t, dict):
        if t.get("simpleText"):
            return str(t["simpleText"])
        if t.get("content"):
            return str(t["content"])
        runs = t.get("runs")
        if runs:
            out = ""
            for run in runs:
                if isinstance(run, dict) and run.get("text"):
                    out += str(run["text"])
            return out
    return ""


def _strip_lone_surrogates(s):
    out = []
    for ch in s:
        code = ord(ch)
        if 0xD800 <= code <= 0xDFFF:
            continue
        out.append(ch)
    return "".join(out)


def _trunc(s, n):
    s = str(s or "")
    if len(s) > n:
        s = s[:n]
    return _strip_lone_surrogates(s)


def _ep_name(s, fallback):
    name = str(s or "")
    name = name.replace("$", " ")
    name = name.replace("#", " ")
    name = re.sub(r"\s+", " ", name).strip()
    name = _strip_lone_surrogates(name)
    if not name:
        name = str(fallback or "")
    return name


def _widest_thumb(thumbs):
    if not thumbs:
        return ""
    best = ""
    best_w = -1
    for t in thumbs:
        if isinstance(t, dict) and t.get("url"):
            w = t.get("width") or 0
            if w >= best_w:
                best_w = w
                best = str(t["url"])
    if best.startswith("//"):
        best = "https:" + best
    return best


def _thumb_ratio(thumbs):
    if not thumbs:
        return 0
    best_w = -1
    ratio = 0
    for t in thumbs:
        if isinstance(t, dict) and t.get("url") and t.get("width") and t.get("height"):
            if t["width"] >= best_w:
                best_w = t["width"]
                ratio = t["width"] / t["height"]
    if ratio:
        return round(ratio * 100) / 100
    return 0


def _url_ratio(url):
    u = str(url or "")
    if "maxresdefault" in u or "hq720" in u or "mqdefault" in u:
        return 1.78
    if "hqdefault" in u or "sddefault" in u or "/default" in u:
        return 1.33
    return 0


def _fmt_duration(sec):
    try:
        sec = int(float(sec))
    except Exception:
        sec = 0
    if sec <= 0:
        return ""
    h = sec // 3600
    m = (sec % 3600) // 60
    s = sec % 60
    if h > 0:
        return "%d:%02d:%02d" % (h, m, s)
    return "%d:%02d" % (m, s)


def _status_of(dur_text, live, channel, views):
    parts = []
    if channel:
        parts.append(str(channel))
    if live:
        parts.append("直播中")
    elif dur_text:
        parts.append(str(dur_text))
    if views:
        parts.append(str(views))
    if not parts:
        return BRAND_NAME
    return BRAND_NAME + " | " + " · ".join(parts)


def _is_banned_line(line):
    text = str(line or "")
    if "解析汇聚" in text:
        return True
    compact = re.sub(r"\s+", "", text)
    if compact and re.fullmatch(r"━+", compact):
        return True
    if len(compact) >= 3:
        has_letter = False
        for ch in compact:
            cat = unicodedata.category(ch)
            if cat.startswith("L") or cat.startswith("N"):
                has_letter = True
                break
        if not has_letter:
            return True
    trimmed = text.strip()
    for pat in _BANNED_RES:
        if pat.search(text) or pat.search(trimmed):
            return True
    return False


def _clean_desc(desc):
    kept = []
    for line in str(desc or "").split("\n"):
        if "导演" in line:
            continue
        if _is_banned_line(line):
            continue
        kept.append(line)
    out = " ".join(kept)
    out = re.sub(r"\s+", " ", out).strip()
    return out


def _sanitize_elem(text, fallback):
    s = str(text or "")
    s = s.replace("导演", "导·演")
    s = s.replace("━", "")
    s = re.sub(r"\s+", " ", s).strip()
    s = _strip_lone_surrogates(s)
    if not s or _is_banned_line(s):
        fb = str(fallback or "")
        fb = fb.replace("导演", "导·演")
        fb = re.sub(r"\s+", " ", fb).strip()
        if fb and not _is_banned_line(fb):
            return fb
        return "未命名"
    return s


def _search_sp(stype, sort):
    by_type = {
        "视频": [
            "EgIQAQ==",
            "CAISAhAB",
            "CAMSAhAB",
        ],
        "直播": [
            "EgJAAQ==",
            "CAISAkAB",
            "CAMSAkAB",
        ],
        "播放列表": [
            "EgIQAw==",
            "CAISAhAD",
            "CAMSAhAD",
        ],
        "频道": [
            "EgIQAg==",
            "CAISAhAC",
            "CAMSAhAC",
        ],
    }
    if sort == "上传日期":
        idx = 1
    elif sort == "观看次数":
        idx = 2
    else:
        idx = 0
    row = by_type.get(stype)
    if row:
        return row[idx]
    if sort == "上传日期":
        return "CAISAhAB"
    if sort == "观看次数":
        return "CAMSAhAB"
    return ""


def _filter_search_type(items, stype):
    if stype not in ("视频", "直播", "播放列表", "频道"):
        return items
    out = []
    for it in items:
        iid = str(it.get("id") or "")
        if stype == "播放列表" and iid.startswith("pl:"):
            out.append(it)
        elif stype == "频道" and iid.startswith("ch:"):
            out.append(it)
        elif stype == "直播" and it.get("live"):
            out.append(it)
        elif stype == "视频" and it.get("vid") and not it.get("live"):
            out.append(it)
    return out


def _pick_height(heights, target):
    if not target or not heights:
        return 0
    best = 0
    lowest = 0
    for h in heights:
        if h == target:
            return h
        if h < target and h > best:
            best = h
        if not lowest or h < lowest:
            lowest = h
    return best or lowest


class Spider(BaseSpider):
    def __init__(self):
        try:
            super(Spider, self).__init__()
        except Exception:
            pass
        self.siteUrl = DEFAULT_HOST
        self._ext_refresh = ""
        self._search_sort = "相关性"
        self._search_type = "全部"
        self._default_quality = "自动"
        self._logout = False
        self._visitor_value = ""
        self._visitor_fetched = False
        self._visitor_cookie = ""
        self._visitor_refetched = False
        self._sts_value = None
        self._token_value = ""
        self._token_refreshed = False
        _install_host_shims(self)

    def init(self, extend=""):
        cfg = {}
        if isinstance(extend, dict):
            cfg = extend
        elif isinstance(extend, str) and extend.strip():
            text = extend.strip()
            if text.startswith("{"):
                try:
                    cfg = json.loads(text)
                except Exception:
                    cfg = {}
            elif text.startswith("http"):
                cfg = {
                    "host": text,
                }
        host = str(cfg.get("host") or "").strip()
        if host.startswith("http"):
            self.siteUrl = host.rstrip("/")
        self._ext_refresh = str(cfg.get("refreshToken") or "").strip()
        sort = str(cfg.get("searchSort") or "").strip()
        if sort in ("相关性", "上传日期", "观看次数"):
            self._search_sort = sort
        stype = str(cfg.get("searchType") or "").strip()
        if stype in ("全部", "视频", "直播", "播放列表", "频道"):
            self._search_type = stype
        quality = str(cfg.get("defaultQuality") or "").strip()
        if quality:
            self._default_quality = quality
        logout_value = cfg.get("logout")
        self._logout = logout_value is True or (
            isinstance(logout_value, str)
            and logout_value.strip().lower() == "true"
        )
        if self._logout:
            self._visitor_value = ""
            self._visitor_fetched = False
            self._visitor_cookie = ""
            self._visitor_refetched = False
            self._sts_value = None
            self._token_value = ""
            self._token_refreshed = False
            try:
                self.local.delete("yt:refresh")
            except Exception:
                pass
            try:
                self.local.delete("yt:device")
            except Exception:
                pass
            try:
                self.net.clearCache()
            except Exception:
                pass

    def _page_of(self, pg):
        try:
            page = int(pg)
        except Exception:
            page = 1
        if page < 1:
            page = 1
        return page

    def _host_key(self):
        return re.sub(r"[^0-9A-Za-z]", "_", self.siteUrl)

    def _refresh_token(self):
        if self._logout:
            return ""
        try:
            stored = self.local.get("yt:refresh")
        except Exception:
            stored = ""
        if stored:
            return str(stored).strip()
        return self._ext_refresh

    def _refresh_tag(self, refresh):
        return hashlib.md5(str(refresh).encode("utf-8")).hexdigest()[:10]

    def _account_tag(self):
        refresh = self._refresh_token()
        if refresh:
            return self._refresh_tag(refresh)
        return "guest"

    def _is_logged_in(self):
        return bool(self._refresh_token())

    def _kv_get(self, key, ttl_ms):
        def miss():
            raise _CacheMiss()

        try:
            return self.net.cached(
                key,
                {
                    "ttl": ttl_ms,
                    "stale": False,
                },
                miss,
            )
        except Exception:
            return None

    def _kv_set(self, key, ttl_ms, value):
        try:
            self.net.clearCache(key)
        except Exception:
            pass
        try:
            self.net.cached(
                key,
                {
                    "ttl": ttl_ms,
                    "stale": False,
                },
                lambda: value,
            )
        except Exception:
            pass

    def _kv_del(self, key):
        try:
            self.net.clearCache(key)
        except Exception:
            pass

    def _page_token_get(self, key, page):
        state = self._kv_get(key + ":" + self._host_key(), 1800000)
        if isinstance(state, dict):
            tokens = state.get("tokens") or {}
            token = tokens.get(str(page))
            if token:
                return str(token)
        return ""

    def _page_token_set(self, key, page, token):
        full_key = key + ":" + self._host_key()
        state = self._kv_get(full_key, 1800000)
        if not isinstance(state, dict):
            state = {
                "tokens": {},
            }
        tokens = state.get("tokens") or {}
        tokens[str(page)] = token
        state["tokens"] = tokens
        self._kv_set(full_key, 1800000, state)

    def _limit_get(self, key):
        value = self._kv_get("yt:lim:" + key + ":" + self._host_key(), 1800000)
        try:
            return int(value)
        except Exception:
            return 0

    def _limit_set(self, key, value):
        if value:
            self._kv_set("yt:lim:" + key + ":" + self._host_key(), 1800000, int(value))

    def _capture_cookie(self, resp):
        try:
            headers = resp.get("headers") or {}
        except Exception:
            return
        if not isinstance(headers, dict):
            return
        raw = None
        for key, value in headers.items():
            if str(key).lower() == "set-cookie":
                raw = value
                break
        if raw is None:
            return
        values = raw if isinstance(raw, list) else [raw]
        pairs = {}
        order = []
        for item in values:
            text = str(item or "")
            for part in re.split(r",\s*(?=[A-Za-z0-9_\-]+=)", text):
                pair = part.split(";", 1)[0].strip()
                if "=" not in pair:
                    continue
                name, value = pair.split("=", 1)
                name = name.strip()
                if not name:
                    continue
                if name not in pairs:
                    order.append(name)
                pairs[name] = value.strip()
        if not order:
            return
        cookie = "; ".join(name + "=" + pairs[name] for name in order)
        self._visitor_cookie = cookie
        self._kv_set("yt:vcookie:" + self._host_key(), 21600000, cookie)

    def _visitor_refetch(self):
        if self._visitor_refetched:
            return self._visitor_value
        self._visitor_refetched = True
        self._visitor_fetched = False
        return self._visitor(True)

    def _visitor(self, force=False):
        if self._visitor_fetched:
            return self._visitor_value
        if not force and self._visitor_value:
            return self._visitor_value
        key = "yt:visitor:" + self._host_key()
        if not force:
            cached = self._kv_get(key, 21600000)
            if cached and str(cached) != "None":
                self._visitor_value = str(cached)
                cookie = self._kv_get("yt:vcookie:" + self._host_key(), 21600000)
                if cookie:
                    self._visitor_cookie = str(cookie)
                return self._visitor_value
        self._visitor_fetched = True
        try:
            resp = self.net.req(
                self.siteUrl + "/",
                {
                    "method": "GET",
                    "headers": {
                        "User-Agent": WEB_UA,
                        "Accept-Language": "zh-CN,zh;q=0.9",
                    },
                    "timeout": 8000,
                },
            )
            if resp.get("error"):
                raise RuntimeError(str(resp["error"]))
            self._capture_cookie(resp)
            m = re.search(r'"visitorData":"([^"]+)"', str(resp.get("content") or ""))
            if not m:
                raise RuntimeError("no visitorData")
            value = m.group(1)
        except Exception:
            return self._visitor_value
        self._visitor_value = value
        self._kv_set(key, 21600000, value)
        return value

    def _access_token(self, force=False):
        refresh = self._refresh_token()
        if not refresh:
            return ""
        if force and self._token_refreshed:
            return self._token_value
        if not force and self._token_value:
            return self._token_value
        tag = self._refresh_tag(refresh)
        key = "yt:access:" + tag
        if not force:
            cached = self._kv_get(key, 3540000)
            if cached:
                self._token_value = str(cached)
                return self._token_value
        if force:
            self._token_refreshed = True
        body = {
            "refresh_token": refresh,
            "client_id": OAUTH_CLIENT_ID,
            "client_secret": OAUTH_CLIENT_SECRET,
            "grant_type": "refresh_token",
        }
        url = self.siteUrl + "/o/oauth2/token"
        token = ""
        try:
            resp = self.net.req(
                url,
                {
                    "method": "POST",
                    "postType": "json",
                    "data": body,
                    "headers": {
                        "User-Agent": TV_UA,
                    },
                    "timeout": 8000,
                },
            )
            data = json.loads(str(resp.get("content") or "{}"))
            token = str(data.get("access_token") or "")
        except Exception:
            token = ""
        if not token:
            try:
                resp = self.net.req(
                    url,
                    {
                        "method": "POST",
                        "postType": "form",
                        "data": body,
                        "headers": {
                            "User-Agent": TV_UA,
                        },
                        "timeout": 8000,
                    },
                )
                data = json.loads(str(resp.get("content") or "{}"))
                token = str(data.get("access_token") or "")
            except Exception:
                token = ""
        if not token:
            if force:
                return self._token_value
            self._kv_del(key)
            return ""
        self._token_value = token
        self._kv_set(key, 3540000, token)
        return token

    def _client_ua(self, kind):
        if kind == "VISIONOS":
            return VIS_UA
        if kind == "ANDROID":
            return AND_UA
        if kind == "ANDROID_VR":
            return VR_UA
        if kind == "IOS":
            return IOS_UA
        if kind in ("WEB", "WEB_REMIX"):
            return WEB_UA
        return TV_UA

    def _client_nv(self, kind):
        table = {
            "TVHTML5": ("TVHTML5", "7.20260901.15.00"),
            "VISIONOS": ("VISIONOS", "1.02"),
            "ANDROID": ("ANDROID", "20.10.38"),
            "ANDROID_VR": ("28", "1.60.19"),
            "IOS": ("IOS", "21.26.4"),
            "WEB": ("WEB", "2.20251201.00.00"),
            "WEB_REMIX": ("WEB_REMIX", "1.20251201.00.00"),
        }
        return table.get(kind, table["TVHTML5"])

    def _client_context(self, kind, visitor):
        if kind == "VISIONOS":
            client = {
                "hl": HL,
                "gl": GL,
                "clientName": "VISIONOS",
                "clientVersion": "1.02",
                "deviceMake": "Apple",
                "deviceModel": "RealityDevice17,1",
                "osName": "visionOS",
                "osVersion": "26.5.23O471",
            }
        elif kind == "ANDROID":
            client = {
                "hl": HL,
                "gl": GL,
                "clientName": "ANDROID",
                "clientVersion": "20.10.38",
                "deviceMake": "Google",
                "deviceModel": "Pixel 8",
                "osName": "Android",
                "osVersion": "14",
                "androidSdkVersion": 34,
            }
        elif kind == "ANDROID_VR":
            client = {
                "hl": HL,
                "gl": GL,
                "clientName": "ANDROID_VR",
                "clientVersion": "1.60.19",
                "deviceMake": "Oculus",
                "deviceModel": "Quest 3",
                "osName": "Android",
                "osVersion": "12",
                "androidSdkVersion": 32,
            }
        elif kind == "IOS":
            client = {
                "hl": HL,
                "gl": GL,
                "clientName": "IOS",
                "clientVersion": "21.26.4",
                "deviceMake": "Apple",
                "deviceModel": "iPhone16,2",
                "osName": "iPhone",
                "osVersion": "18.3.2.22D82",
            }
        elif kind == "WEB_REMIX":
            client = {
                "hl": HL,
                "gl": GL,
                "clientName": "WEB_REMIX",
                "clientVersion": "1.20251201.00.00",
                "platform": "DESKTOP",
                "clientFormFactor": "UNKNOWN_FORM_FACTOR",
                "browserName": "Chrome",
                "browserVersion": "131.0.0.0",
                "utcOffsetMinutes": 480,
                "timeZone": "Asia/Shanghai",
                "originalUrl": "https://music.youtube.com/",
            }
        elif kind == "WEB":
            client = {
                "hl": HL,
                "gl": GL,
                "clientName": "WEB",
                "clientVersion": "2.20251201.00.00",
                "platform": "DESKTOP",
                "clientFormFactor": "UNKNOWN_FORM_FACTOR",
                "browserName": "Chrome",
                "browserVersion": "131.0.0.0",
                "utcOffsetMinutes": 480,
                "timeZone": "Asia/Shanghai",
                "originalUrl": "https://www.youtube.com/",
            }
        else:
            client = {
                "hl": HL,
                "gl": GL,
                "clientName": "TVHTML5",
                "clientVersion": "7.20260901.15.00",
                "tvAppInfo": {
                    "appQuality": "TV_APP_QUALITY_FULL_ANIMATION",
                    "zylonLeftNav": True,
                },
                "webpSupport": False,
                "animatedWebpSupport": True,
            }
        if visitor:
            client["visitorData"] = visitor
        context = {
            "client": client,
        }
        if kind in ("WEB", "WEB_REMIX"):
            context["request"] = {
                "useSsl": True,
                "internalExperimentFlags": [],
                "consistencyTokenJars": [],
            }
            context["user"] = {
                "lockedSafetyMode": False,
            }
        return context

    def _innertube_item(self, endpoint, body, kind, visitor, token):
        num, ver = self._client_nv(kind)
        payload = dict(body)
        payload["context"] = self._client_context(kind, visitor)
        headers = {
            "Content-Type": "application/json",
            "User-Agent": self._client_ua(kind),
            "X-YouTube-Client-Name": num,
            "X-YouTube-Client-Version": ver,
            "Origin": self.siteUrl,
            "Referer": self.siteUrl + "/",
        }
        if visitor:
            headers["X-Goog-Visitor-Id"] = visitor
        if self._visitor_cookie:
            headers["Cookie"] = self._visitor_cookie
        if token:
            headers["Authorization"] = "Bearer " + token
        return {
            "url": self.siteUrl + "/youtubei/v1/" + endpoint + "?prettyPrint=false",
            "options": {
                "method": "POST",
                "postType": "json",
                "data": payload,
                "headers": headers,
                "timeout": 8000,
            },
        }

    def _innertube(self, endpoint, body, kind, use_auth=False):
        visitor = self._visitor()
        token = ""
        if use_auth:
            token = self._access_token()
            if not token and self._refresh_token():
                raise RuntimeError("登录令牌已失效，请在「登录账号」分类重新登录")
        retried_visitor = False
        retried_auth = False
        while True:
            item = self._innertube_item(
                endpoint,
                body,
                kind,
                visitor,
                token if use_auth else "",
            )
            try:
                resp = self.net.req(item["url"], item["options"])
            except Exception:
                raise _HttpError(0)
            status = resp.get("code") or 0
            if resp.get("error") and not status:
                raise _HttpError(0)
            if status in (400, 403) and not retried_visitor:
                retried_visitor = True
                fresh = self._visitor(True)
                if fresh and fresh != visitor:
                    self.net.sleep(600)
                    visitor = fresh
                    continue
            if status == 401 and use_auth and not retried_auth:
                retried_auth = True
                token = self._access_token(True)
                if token:
                    continue
            if status < 200 or status >= 300:
                raise _HttpError(status)
            content = resp.get("content")
            if isinstance(content, str):
                try:
                    data = json.loads(content)
                except Exception:
                    raise _HttpError(status)
            else:
                data = content
            if not isinstance(data, dict):
                raise _HttpError(status)
            err = data.get("error")
            if isinstance(err, dict) and err.get("message"):
                raise RuntimeError("YouTube 接口错误：" + str(err["message"]))
            return data

    def _browse_cached(self, browse_id, use_auth=False):
        key = "yt:browse:" + self._host_key() + ":" + browse_id
        if use_auth:
            key += ":" + self._account_tag()

        def load():
            return self._innertube(
                "browse",
                {
                    "browseId": browse_id,
                },
                "TVHTML5",
                use_auth,
            )

        return self.net.cached(
            key,
            {
                "ttl": 1800000,
                "stale": False,
            },
            load,
        )

    def _browse_peek(self, browse_id, use_auth=False):
        key = "yt:browse:" + self._host_key() + ":" + browse_id
        if use_auth:
            key += ":" + self._account_tag()
        try:
            return self.net.peek(key)
        except Exception:
            return None

    def _tile_item(self, tile):
        if not isinstance(tile, dict):
            return None
        on_tap = tile.get("onSelectCommand") or {}
        endpoint = on_tap.get("watchEndpoint") or on_tap.get("browseEndpoint") or {}
        cid = str(
            tile.get("contentId")
            or endpoint.get("videoId")
            or endpoint.get("browseId")
            or ""
        )
        ctype = str(tile.get("contentType") or "")
        header = tile.get("header") or {}
        tile_header = header.get("tileHeaderRenderer") or {}
        thumbs = tile_header.get("thumbnail") or []
        if isinstance(thumbs, dict):
            thumbs = thumbs.get("thumbnails") or []
        poster = _widest_thumb(thumbs)
        ratio = _thumb_ratio(thumbs)
        dur = ""
        live = False
        for ov in tile_header.get("thumbnailOverlays") or []:
            status = (ov or {}).get("thumbnailOverlayTimeStatusRenderer") or {}
            if status:
                if str(status.get("style") or "") == "LIVE":
                    live = True
                dur = _text_of(status.get("text"))
        meta = (tile.get("metadata") or {}).get("tileMetadataRenderer") or {}
        title = _text_of(meta.get("title")) or cid
        channel = ""
        views = ""
        lines = meta.get("lines") or []
        if lines:
            items0 = (lines[0] or {}).get("lineRenderer", {}).get("items") or []
            if items0:
                channel = _text_of((items0[0] or {}).get("lineItemRenderer", {}).get("text"))
        if len(lines) > 1:
            items1 = (lines[1] or {}).get("lineRenderer", {}).get("items") or []
            if items1:
                views = _text_of((items1[0] or {}).get("lineItemRenderer", {}).get("text"))
        if ctype == "TILE_CONTENT_TYPE_PLAYLIST" or ctype == "PLAYLIST":
            if cid.startswith("VL"):
                cid = cid[2:]
            if not cid:
                return None
            return {
                "id": "pl:" + cid,
                "title": title,
                "poster": poster,
                "ratio": ratio,
                "kind": "playlist",
                "vid": "",
                "live": False,
                "short": 0,
                "channel": "",
                "dur": "",
                "views": "",
            }
        if ctype == "TILE_CONTENT_TYPE_CHANNEL" or ctype == "CHANNEL":
            if not cid.startswith("UC"):
                return None
            return {
                "id": "ch:" + cid,
                "title": title,
                "poster": poster,
                "ratio": ratio,
                "kind": "channel",
                "vid": "",
                "live": False,
                "short": 0,
                "channel": "",
                "dur": "",
                "views": "",
            }
        if not VID_RE.match(cid):
            return None
        return {
            "id": cid,
            "title": title,
            "poster": poster,
            "ratio": ratio,
            "kind": "video",
            "vid": cid,
            "live": live,
            "short": 0,
            "channel": channel,
            "dur": dur,
            "views": views,
        }

    def _lockup_item(self, lockup):
        if not isinstance(lockup, dict):
            return None
        cid = str(lockup.get("contentId") or "")
        ctype = str(lockup.get("contentType") or "")
        if ctype == "LOCKUP_CONTENT_TYPE_SHOW":
            return None
        image = lockup.get("contentImage") or {}
        thumb_view = image.get("thumbnailViewModel") or {}
        thumbs = (thumb_view.get("image") or {}).get("sources") or []
        poster = _widest_thumb(thumbs)
        ratio = _thumb_ratio(thumbs)
        dur = ""
        live = False
        short = 0
        for ov in thumb_view.get("overlays") or []:
            badge_view = ((ov or {}).get("thumbnailBottomOverlayViewModel") or {}).get("badges") or []
            for b in badge_view:
                badge = (b or {}).get("thumbnailBadgeViewModel") or {}
                if badge:
                    if str(badge.get("badgeStyle") or "") == "THUMBNAIL_OVERLAY_BADGE_STYLE_LIVE":
                        live = True
                    text = str(badge.get("text") or "")
                    if text:
                        dur = text
        meta = lockup.get("metadata") or {}
        lmeta = meta.get("lockupMetadataViewModel") or {}
        title = _text_of(lmeta.get("title")) or cid
        channel = ""
        views = ""
        rows = ((lmeta.get("metadata") or {}).get("contentMetadataViewModel") or {}).get("metadataRows") or []
        if rows:
            parts0 = (rows[0] or {}).get("metadataParts") or []
            if parts0:
                channel = _text_of((parts0[0] or {}).get("text"))
        if len(rows) > 1:
            parts1 = (rows[1] or {}).get("metadataParts") or []
            if parts1:
                views = _text_of((parts1[0] or {}).get("text"))
        if ctype == "LOCKUP_CONTENT_TYPE_PLAYLIST":
            return {
                "id": "pl:" + cid,
                "title": title,
                "poster": poster,
                "ratio": ratio,
                "kind": "playlist",
                "vid": "",
                "live": False,
                "short": 0,
                "channel": "",
                "dur": "",
                "views": "",
            }
        if ctype == "LOCKUP_CONTENT_TYPE_CHANNEL":
            if not cid.startswith("UC"):
                return None
            return {
                "id": "ch:" + cid,
                "title": title,
                "poster": poster,
                "ratio": ratio,
                "kind": "channel",
                "vid": "",
                "live": False,
                "short": 0,
                "channel": "",
                "dur": "",
                "views": "",
            }
        if ctype == "LOCKUP_CONTENT_TYPE_SHORT":
            short = 1
        if not VID_RE.match(cid):
            return None
        return {
            "id": cid,
            "title": title,
            "poster": poster,
            "ratio": ratio,
            "kind": "video",
            "vid": cid,
            "live": live,
            "short": short,
            "channel": channel,
            "dur": dur,
            "views": views,
        }

    def _video_renderer_item(self, vr):
        if not isinstance(vr, dict):
            return None
        cid = str(vr.get("videoId") or "")
        if not VID_RE.match(cid):
            return None
        thumbs = (vr.get("thumbnail") or {}).get("thumbnails") or []
        poster = _widest_thumb(thumbs)
        ratio = _thumb_ratio(thumbs)
        live = False
        for badge in vr.get("badges") or []:
            md = (badge or {}).get("metadataBadgeRenderer") or {}
            if str(md.get("style") or "") == "BADGE_STYLE_TYPE_LIVE_NOW":
                live = True
            if "直播" in _text_of(md.get("label")):
                live = True
        dur = _text_of(vr.get("lengthText"))
        for ov in vr.get("thumbnailOverlays") or []:
            status = (ov or {}).get("thumbnailOverlayTimeStatusRenderer") or {}
            if str(status.get("style") or "") == "LIVE":
                live = True
                dur = dur or _text_of(status.get("text"))
        channel = _text_of(vr.get("ownerText")) or _text_of(vr.get("longBylineText")) or _text_of(vr.get("shortBylineText"))
        views = _text_of(vr.get("viewCountText")) or _text_of(vr.get("shortViewCountText"))
        return {
            "id": cid,
            "title": _text_of(vr.get("title")) or cid,
            "poster": poster,
            "ratio": ratio,
            "kind": "video",
            "vid": cid,
            "live": live,
            "short": 0,
            "channel": channel,
            "dur": dur,
            "views": views,
        }

    def _channel_renderer_item(self, cr):
        if not isinstance(cr, dict):
            return None
        cid = str(cr.get("channelId") or "")
        if not cid.startswith("UC"):
            return None
        thumbs = (cr.get("thumbnail") or {}).get("thumbnails") or []
        return {
            "id": "ch:" + cid,
            "title": _text_of(cr.get("title")) or cid,
            "poster": _widest_thumb(thumbs),
            "ratio": _thumb_ratio(thumbs),
            "kind": "channel",
            "vid": "",
            "live": False,
            "short": 0,
            "channel": "",
            "dur": "",
            "views": "",
        }

    def _playlist_renderer_item(self, pr):
        if not isinstance(pr, dict):
            return None
        cid = str(pr.get("playlistId") or "")
        if not cid:
            return None
        thumbs = []
        raw_thumbs = pr.get("thumbnails")
        if isinstance(raw_thumbs, list) and raw_thumbs:
            thumbs = (raw_thumbs[0] or {}).get("thumbnails") or []
        if not thumbs:
            thumbs = (pr.get("thumbnail") or {}).get("thumbnails") or []
        return {
            "id": "pl:" + cid,
            "title": _text_of(pr.get("title")) or cid,
            "poster": _widest_thumb(thumbs),
            "ratio": _thumb_ratio(thumbs),
            "kind": "playlist",
            "vid": "",
            "live": False,
            "short": 0,
            "channel": "",
            "dur": "",
            "views": "",
        }

    def _collect_items(self, node, out, seen, depth=0):
        if node is None or depth > 60:
            return
        if isinstance(node, list):
            for child in node:
                self._collect_items(child, out, seen, depth + 1)
            return
        if not isinstance(node, dict):
            return
        item = None
        if "tileRenderer" in node:
            item = self._tile_item(node.get("tileRenderer"))
        elif "lockupViewModel" in node:
            item = self._lockup_item(node.get("lockupViewModel"))
        elif "videoRenderer" in node:
            item = self._video_renderer_item(node.get("videoRenderer"))
        elif "gridVideoRenderer" in node:
            item = self._video_renderer_item(node.get("gridVideoRenderer"))
        elif "playlistVideoRenderer" in node:
            item = self._video_renderer_item(node.get("playlistVideoRenderer"))
        elif "compactVideoRenderer" in node:
            item = self._video_renderer_item(node.get("compactVideoRenderer"))
        elif "channelRenderer" in node:
            item = self._channel_renderer_item(node.get("channelRenderer"))
        elif "playlistRenderer" in node:
            item = self._playlist_renderer_item(node.get("playlistRenderer"))
        if item and item["id"] not in seen:
            seen[item["id"]] = True
            out.append(item)
        for value in node.values():
            self._collect_items(value, out, seen, depth + 1)

    def _parse_items(self, resp):
        out = []
        seen = {}
        self._collect_items(resp, out, seen)
        return out

    def _find_continuation(self, node, depth=0):
        if node is None or depth > 60:
            return ""
        if isinstance(node, list):
            for child in node:
                token = self._find_continuation(child, depth + 1)
                if token:
                    return token
            return ""
        if not isinstance(node, dict):
            return ""
        ncd = node.get("nextContinuationData")
        if isinstance(ncd, dict) and ncd.get("continuation"):
            return str(ncd["continuation"])
        cmd = node.get("continuationCommand")
        if isinstance(cmd, dict) and cmd.get("token"):
            return str(cmd["token"])
        for value in node.values():
            token = self._find_continuation(value, depth + 1)
            if token:
                return token
        return ""

    def _section_list(self, resp):
        try:
            return resp["contents"]["tvBrowseRenderer"]["content"]["tvSurfaceContentRenderer"]["content"]["sectionListRenderer"]
        except Exception:
            return None

    def _section_token(self, resp):
        section = self._section_list(resp)
        if isinstance(section, dict):
            conts = section.get("continuations") or []
            if conts:
                ncd = (conts[0] or {}).get("nextContinuationData") or {}
                if ncd.get("continuation"):
                    return str(ncd["continuation"])
        return self._find_continuation(resp)

    def _shelves_of(self, resp):
        shelves = []
        section = self._section_list(resp)
        if not isinstance(section, dict):
            return shelves
        for entry in section.get("contents") or []:
            shelf = (entry or {}).get("shelfRenderer")
            if not isinstance(shelf, dict):
                continue
            header = shelf.get("header") or shelf.get("headerRenderer") or {}
            title = ""
            shelf_header = header.get("shelfHeaderRenderer") or {}
            lockup = (shelf_header.get("avatarLockup") or {}).get("avatarLockupRenderer") or {}
            if lockup:
                title = _text_of(lockup.get("title"))
            if not title:
                avatar = header.get("avatarLockupRenderer") or {}
                if avatar:
                    title = _text_of(avatar.get("title"))
            if not title:
                title = _text_of(shelf_header.get("title"))
            items = []
            seen = {}
            self._collect_items(shelf.get("content"), items, seen)
            shelves.append(
                {
                    "title": title,
                    "items": items,
                }
            )
        return shelves

    def _card(self, item):
        ratio = item.get("ratio") or 0
        if not ratio:
            ratio = _url_ratio(item.get("poster")) or 1.78
        kind = item.get("kind")
        if kind == "playlist":
            remarks = BRAND_NAME + " | 播放列表"
        elif kind == "channel":
            remarks = BRAND_NAME + " | 频道"
        else:
            remarks = _status_of(
                item.get("dur"),
                item.get("live"),
                item.get("channel"),
                item.get("views"),
            )
        return {
            "vod_id": str(item.get("id") or ""),
            "vod_name": str(item.get("title") or item.get("id") or ""),
            "vod_pic": str(item.get("poster") or ""),
            "vod_remarks": remarks,
            "style": {
                "type": "rect",
                "ratio": ratio,
            },
        }

    def _cards(self, items):
        return [self._card(item) for item in items]

    def _page_result(self, page, cards, has_next, limit):
        n = len(cards)
        lim = limit or n or 20
        if n == 0:
            if page <= 1:
                return {
                    "list": [],
                    "page": page,
                    "pagecount": 1,
                    "limit": lim,
                    "total": 0,
                }
            return {
                "list": [],
                "page": page,
                "pagecount": page,
                "limit": lim,
                "total": (page - 1) * lim,
            }
        if has_next:
            if n < lim:
                total = (page - 1) * lim + n
            else:
                total = page * lim
            return {
                "list": cards,
                "page": page,
                "pagecount": page + 1,
                "limit": lim,
                "total": total,
            }
        return {
            "list": cards,
            "page": page,
            "pagecount": page,
            "limit": lim,
            "total": (page - 1) * lim + n,
        }

    def _cat_by_id(self, tid):
        for cat in LOGIN_CATS:
            if cat["id"] == tid:
                found = dict(cat)
                found["login"] = True
                return found
        for cat in TOPICS:
            if cat["id"] == tid:
                return dict(cat)
        return None

    def homeContent(self, filter):
        logged = self._is_logged_in()
        classes = []
        if logged:
            for cat in LOGIN_CATS:
                classes.append(
                    {
                        "type_id": cat["id"],
                        "type_name": cat["name"],
                    }
                )
        for cat in TOPICS:
            classes.append(
                {
                    "type_id": cat["id"],
                    "type_name": cat["name"],
                }
            )
        classes.append(
            {
                "type_id": "shorts",
                "type_name": "Shorts",
            }
        )
        classes.append(
            {
                "type_id": "login",
                "type_name": "🔑 账号（已登录）" if logged else "🔑 登录账号",
            }
        )
        result = {
            "class": classes,
        }
        if filter:
            filters = {}
            for cat in TOPICS:
                rows = []
                for fdef in cat.get("filtersDef") or []:
                    options = []
                    for opt in fdef["options"]:
                        options.append(
                            {
                                "n": opt["name"],
                                "v": opt["value"],
                            }
                        )
                    rows.append(
                        {
                            "key": fdef["key"],
                            "name": fdef["name"],
                            "value": options,
                        }
                    )
                if cat.get("browseId"):
                    cached = self._browse_peek(cat["browseId"], False)
                    if cached is not None:
                        shelves = self._shelves_of(cached)
                        if len(shelves) > 1:
                            options = [
                                {
                                    "n": "全部",
                                    "v": "",
                                }
                            ]
                            for idx, shelf in enumerate(shelves):
                                if shelf["title"]:
                                    options.append(
                                        {
                                            "n": shelf["title"],
                                            "v": str(idx),
                                        }
                                    )
                            if len(options) > 1:
                                rows.append(
                                    {
                                        "key": "shelf",
                                        "name": "货架",
                                        "value": options,
                                    }
                                )
                if rows:
                    filters[cat["id"]] = rows
            result["filters"] = filters
        return result

    def homeVideoContent(self):
        items = []
        if self._is_logged_in():
            try:
                resp = self._browse_cached("default", True)
                items = self._parse_items(resp)
            except Exception:
                items = []
            if not items:
                try:
                    resp = self._innertube(
                        "browse",
                        {
                            "browseId": "FEwhat_to_watch",
                        },
                        "WEB",
                        True,
                    )
                    items = self._parse_items(resp)
                except Exception:
                    items = []
        if not items:
            try:
                resp = self._browse_cached("FEtopics_music", False)
                items = self._parse_items(resp)
            except Exception:
                items = []
        return {
            "list": self._cards(items[:24]),
        }

    def _search_body(self, kw, sp):
        body = {
            "query": kw,
        }
        if sp:
            body["params"] = sp
        return body

    def _walk_search_token(self, token_key, kw, sp, target_page):
        resp = self._innertube(
            "search",
            self._search_body(kw, sp),
            "TVHTML5",
            False,
        )
        token = self._find_continuation(resp)
        self._page_token_set(token_key, 2, token)
        page = 2
        while page < target_page and token:
            resp = self._innertube(
                "search",
                {
                    "continuation": token,
                },
                "TVHTML5",
                False,
            )
            token = self._find_continuation(resp)
            self._page_token_set(token_key, page + 1, token)
            page += 1
        if page == target_page:
            return token
        return ""

    def _search_chain_page(self, chain_key, kw, sp, chain_page):
        token_key = "yt:pg:cat:" + chain_key
        token = ""
        if chain_page > 1:
            token = self._page_token_get(token_key, chain_page)
            if not token:
                token = self._walk_search_token(token_key, kw, sp, chain_page)
            if not token:
                return [], False
        if token:
            body = {
                "continuation": token,
            }
        else:
            body = self._search_body(kw, sp)
        resp = self._innertube("search", body, "TVHTML5", False)
        next_tok = self._find_continuation(resp)
        self._page_token_set(token_key, chain_page + 1, next_tok)
        return self._parse_items(resp), bool(next_tok)

    def _search_cat_page(self, cat, page):
        sp = "EgJAAQ==" if cat.get("liveSp") else "EgIQAQ=="
        suffix = ""
        if cat.get("keySuffix"):
            suffix = ":" + str(cat["keySuffix"])
        seen_key = "yt:seen:cat:" + cat["id"] + suffix
        rot_key = "yt:rot:cat:" + cat["id"] + suffix
        kws = cat.get("kws") or [cat.get("kw") or ""]
        state = self._kv_get(rot_key, 3600000)
        use_state = (
            isinstance(state, dict)
            and page > 1
            and page == (state.get("lastPage") or 0) + 1
        )
        if use_state:
            idx = state.get("idx") or 0
            chain_page = state.get("chainPage") or 1
            seen_arr = self._kv_get(seen_key, 3600000) or []
        else:
            idx = 0
            chain_page = page
            seen_arr = []
        seen = {}
        for sid in seen_arr:
            seen[sid] = True
        out = []
        guard = 0
        next_idx = idx
        next_chain = chain_page
        while not out and guard < len(kws) + 1:
            guard += 1
            kw_idx = idx % len(kws)
            kw = kws[kw_idx]
            items, has_next = self._search_chain_page(
                cat["id"] + suffix + ":" + str(kw_idx),
                kw,
                sp,
                chain_page,
            )
            for item in items:
                if cat.get("liveOnly") and not item.get("live"):
                    continue
                if item["id"] in seen:
                    continue
                seen[item["id"]] = True
                seen_arr.append(item["id"])
                out.append(item)
            if out:
                if has_next:
                    next_idx = kw_idx
                    next_chain = chain_page + 1
                else:
                    next_idx = kw_idx + 1
                    next_chain = 1
                    if next_idx >= len(kws):
                        next_idx = 0
                        seen_arr = seen_arr[-300:]
                break
            idx = kw_idx + 1
            chain_page = 1
            next_idx = idx
            next_chain = 1
            if idx >= len(kws):
                idx = 0
                next_idx = 0
                seen_arr = seen_arr[-300:]
                seen = {}
                for sid in seen_arr:
                    seen[sid] = True
        seen_arr = seen_arr[-2000:]
        self._kv_set(seen_key, 3600000, seen_arr)
        self._kv_set(
            rot_key,
            3600000,
            {
                "idx": next_idx,
                "chainPage": next_chain,
                "lastPage": page,
            },
        )
        limit_key = "cat:" + cat["id"] + suffix
        limit = self._limit_get(limit_key)
        if out and not limit:
            limit = len(out)
            self._limit_set(limit_key, limit)
        return out, bool(out), limit

    def _next_chain_page(self, cat, page):
        state_key = "yt:next:" + cat["id"] + ":" + self._account_tag()
        state = self._kv_get(state_key, 3600000)
        if not isinstance(state, dict):
            state = {
                "seeds": [],
                "seen": [],
            }
        seeds = list(state.get("seeds") or [])
        seen_arr = list(state.get("seen") or [])
        seen = {}
        for sid in seen_arr:
            seen[sid] = True
        out = []
        tries = 0
        while len(out) < 10 and seeds and tries < 3:
            tries += 1
            seed = seeds.pop(0)
            try:
                resp = self._innertube(
                    "next",
                    {
                        "videoId": seed,
                    },
                    "TVHTML5",
                    True,
                )
            except Exception:
                continue
            for item in self._parse_items(resp):
                if item["id"] in seen:
                    continue
                seen[item["id"]] = True
                seen_arr.append(item["id"])
                out.append(item)
                if item.get("vid") and len(seeds) < 30:
                    seeds.append(item["vid"])
        self._kv_set(
            state_key,
            3600000,
            {
                "seeds": seeds,
                "seen": seen_arr[-2000:],
            },
        )
        limit_key = "cat:" + cat["id"]
        limit = self._limit_get(limit_key)
        if out and not limit:
            limit = len(out)
            self._limit_set(limit_key, limit)
        return out, bool(out), limit

    def _topic_category(self, cat, page, filters):
        use_auth = bool(cat.get("login"))
        pg_key = "yt:pg:cat:" + cat["id"]
        if use_auth:
            pg_key += ":" + self._account_tag()
        shelf_sel = str(filters.get("shelf") or "")
        genre = str(filters.get("genre") or "")
        if cat.get("searchOnly"):
            if genre:
                gcat = {
                    "id": cat["id"],
                    "kw": genre,
                    "kws": [
                        genre,
                    ],
                    "liveSp": cat.get("liveSp"),
                    "liveOnly": cat.get("liveOnly"),
                    "keySuffix": "g:" + genre,
                }
                return self._search_cat_page(gcat, page)
            return self._search_cat_page(cat, page)
        if page == 1:
            resp = self._browse_cached(cat["browseId"], use_auth)
            shelves = self._shelves_of(resp)
            if shelf_sel:
                try:
                    shelf_idx = int(shelf_sel)
                except Exception:
                    shelf_idx = -1
                if 0 <= shelf_idx < len(shelves):
                    items = shelves[shelf_idx]["items"]
                    ids = [item["id"] for item in items]
                    self._kv_set(
                        "yt:seen:cat:" + cat["id"] + ":shelf" + str(shelf_idx),
                        3600000,
                        ids,
                    )
                    limit_key = "cat:" + cat["id"] + ":shelf" + str(shelf_idx)
                    self._limit_set(limit_key, len(items))
                    return items, bool(items), len(items)
                return [], False, self._limit_get("cat:" + cat["id"])
            items = self._parse_items(resp)
            token = self._section_token(resp)
            if token:
                self._page_token_set(pg_key, 2, token)
            if use_auth and not items:
                web_id = {
                    "home_rec": "FEwhat_to_watch",
                    "playlists": "FEplaylists",
                }.get(cat["id"], cat["browseId"])
                try:
                    web_resp = self._innertube(
                        "browse",
                        {
                            "browseId": web_id,
                        },
                        "WEB",
                        True,
                    )
                    web_items = self._parse_items(web_resp)
                except Exception:
                    web_items = []
                    web_resp = None
                if web_items:
                    items = web_items
                    web_tok = self._find_continuation(web_resp)
                    if web_tok:
                        self._page_token_set(pg_key, 2, "W:" + web_tok)
            if not use_auth and cat.get("kw"):
                ids = [item["id"] for item in items]
                self._kv_set("yt:seen:cat:" + cat["id"], 3600000, ids)
            if use_auth and cat["id"] in ("home_rec", "subs") and items:
                seeds = [item["vid"] for item in items if item.get("vid")][:30]
                ids = [item["id"] for item in items]
                self._kv_set(
                    "yt:next:" + cat["id"] + ":" + self._account_tag(),
                    3600000,
                    {
                        "seeds": seeds,
                        "seen": ids,
                    },
                )
            has_next = bool(token)
            if use_auth and cat["id"] in ("home_rec", "subs") and items:
                has_next = True
            if not use_auth and cat.get("kw") and items:
                has_next = True
            self._limit_set("cat:" + cat["id"], len(items))
            return items, has_next, len(items)
        if shelf_sel:
            resp = self._browse_cached(cat["browseId"], use_auth)
            shelves = self._shelves_of(resp)
            try:
                shelf_idx = int(shelf_sel)
            except Exception:
                shelf_idx = -1
            if 0 <= shelf_idx < len(shelves) and shelves[shelf_idx]["title"]:
                title = shelves[shelf_idx]["title"]
                scat = {
                    "id": cat["id"],
                    "kw": title,
                    "kws": [
                        title,
                    ],
                    "liveSp": cat.get("liveSp"),
                    "liveOnly": cat.get("liveOnly"),
                    "keySuffix": "shelf" + str(shelf_idx),
                }
                return self._search_cat_page(scat, page - 1)
            return [], False, self._limit_get("cat:" + cat["id"])
        token_key = pg_key
        token = self._page_token_get(token_key, page)
        if not token:
            resp = self._browse_cached(cat["browseId"], use_auth)
            token = self._section_token(resp)
            if token:
                self._page_token_set(token_key, 2, token)
                walk_page = 2
                while walk_page < page and token:
                    kind = "WEB" if token.startswith("W:") else "TVHTML5"
                    raw_tok = token[2:] if token.startswith("W:") else token
                    walk_resp = self._innertube(
                        "browse",
                        {
                            "continuation": raw_tok,
                        },
                        kind,
                        use_auth,
                    )
                    token = self._find_continuation(walk_resp)
                    if token and kind == "WEB":
                        token = "W:" + token
                    self._page_token_set(token_key, walk_page + 1, token)
                    walk_page += 1
                if walk_page < page:
                    token = ""
        limit = self._limit_get("cat:" + cat["id"])
        if not token:
            if use_auth and cat["id"] in ("home_rec", "subs"):
                return self._next_chain_page(cat, page)
            if not use_auth and cat.get("kw"):
                return self._search_cat_page(cat, page - 1)
            return [], False, limit
        kind = "WEB" if token.startswith("W:") else "TVHTML5"
        raw_tok = token[2:] if token.startswith("W:") else token
        resp = self._innertube(
            "browse",
            {
                "continuation": raw_tok,
            },
            kind,
            use_auth,
        )
        items = self._parse_items(resp)
        next_tok = self._find_continuation(resp)
        if next_tok:
            stored = ("W:" + next_tok) if kind == "WEB" else next_tok
            self._page_token_set(token_key, page + 1, stored)
        if not items:
            if use_auth and cat["id"] in ("home_rec", "subs"):
                return self._next_chain_page(cat, page)
            if not use_auth and cat.get("kw"):
                return self._search_cat_page(cat, page - 1)
            return [], False, limit
        return items, bool(next_tok), limit

    def _shorts_scan(self, token):
        items = []
        seen = {}
        calls = 0
        cur_token = token
        next_tok = ""
        while len(items) < 12 and calls < 6:
            calls += 1
            if cur_token:
                body = {
                    "continuation": cur_token,
                }
            else:
                body = {
                    "query": "#shorts",
                }
            resp = self._innertube("search", body, "TVHTML5", False)
            for item in self._parse_items(resp):
                if item.get("short") and item["id"] not in seen and len(items) < 40:
                    seen[item["id"]] = True
                    items.append(item)
            next_tok = self._find_continuation(resp)
            cur_token = next_tok
            if not next_tok:
                break
        return items, next_tok

    def _shorts_category(self, page):
        token_key = "yt:pg:shorts"
        token = ""
        if page > 1:
            token = self._page_token_get(token_key, page)
            if not token:
                items, next_tok = self._shorts_scan("")
                self._page_token_set(token_key, 2, next_tok)
                walk_page = 2
                token = next_tok
                while walk_page < page and token:
                    items, next_tok = self._shorts_scan(token)
                    self._page_token_set(token_key, walk_page + 1, next_tok)
                    token = next_tok
                    walk_page += 1
                if walk_page < page:
                    token = ""
            if not token:
                return [], False, self._limit_get("shorts")
        items, next_tok = self._shorts_scan(token)
        self._page_token_set(token_key, page + 1, next_tok)
        if not items and next_tok:
            raise RuntimeError("Shorts 列表暂时取不到条目，请稍后重试")
        limit = self._limit_get("shorts")
        if items and not limit:
            limit = len(items)
            self._limit_set("shorts", limit)
        return items, bool(next_tok), limit

    def categoryContent(self, tid, pg, filter, extend):
        page = self._page_of(pg)
        if tid == "login":
            if page > 1:
                return self._page_result(page, [], False, 1)
            self._poll_device_token()
            logged = self._is_logged_in()
            card = {
                "vod_id": "ytlogin",
                "vod_name": "YouTube 账号（已登录）" if logged else "登录 YouTube 账号",
                "vod_pic": "",
                "vod_remarks": BRAND_NAME,
                "style": {
                    "type": "rect",
                    "ratio": 1.78,
                },
            }
            return self._page_result(page, [card], False, 1)
        if tid == "shorts":
            items, has_next, limit = self._shorts_category(page)
            return self._page_result(page, self._cards(items), has_next, limit)
        cat = self._cat_by_id(tid)
        if cat is None:
            raise RuntimeError("未知分类：" + str(tid))
        if cat.get("login"):
            self._poll_device_token()
            if not self._is_logged_in():
                raise RuntimeError("未登录，请先在「登录账号」分类完成登录，或在 ext 中填入 refreshToken")
        ext = extend if isinstance(extend, dict) else {}
        filters = {
            "shelf": str(ext.get("shelf") or ""),
            "genre": str(ext.get("genre") or ""),
        }
        items, has_next, limit = self._topic_category(cat, page, filters)
        return self._page_result(page, self._cards(items), has_next, limit)

    def searchContent(self, key, quick, pg="1"):
        kw = str(key or "").strip()
        page = self._page_of(pg)
        if not kw:
            return self._page_result(page, [], False, 20)
        sp = _search_sp(self._search_type, self._search_sort)
        kw_tag = hashlib.md5(kw.encode("utf-8")).hexdigest()[:10]
        token_key = (
            "yt:pg:search:"
            + kw_tag
            + ":"
            + self._search_sort
            + ":"
            + self._search_type
        )
        seen_key = (
            "yt:seen:search:"
            + kw_tag
            + ":"
            + self._search_sort
            + ":"
            + self._search_type
        )
        seen_arr = []
        token = ""
        if page > 1:
            token = self._page_token_get(token_key, page)
            seen_arr = self._kv_get(seen_key, 1800000) or []
            if not token:
                walk_page = 1
                walk_token = ""
                while walk_page < page:
                    if walk_token:
                        walk_body = {
                            "continuation": walk_token,
                        }
                    else:
                        walk_body = self._search_body(kw, sp)
                    walk_resp = self._innertube("search", walk_body, "TVHTML5", False)
                    walk_raw = self._parse_items(walk_resp)
                    for item in _filter_search_type(walk_raw, self._search_type):
                        if item["id"] not in seen_arr:
                            seen_arr.append(item["id"])
                    walk_token = self._find_continuation(walk_resp)
                    self._page_token_set(token_key, walk_page + 1, walk_token)
                    walk_page += 1
                    if not walk_token:
                        break
                token = walk_token if walk_page == page else ""
            if not token:
                return self._page_result(page, [], False, self._limit_get(token_key))
        seen = {}
        for sid in seen_arr:
            seen[sid] = True
        items = []
        next_tok = ""
        extra = 0
        cur_token = token
        while True:
            if cur_token:
                body = {
                    "continuation": cur_token,
                }
            else:
                body = self._search_body(kw, sp)
            resp = self._innertube("search", body, "TVHTML5", False)
            raw = self._parse_items(resp)
            next_tok = self._find_continuation(resp)
            limit = self._limit_get(token_key)
            if page == 1 and extra == 0:
                limit = len(raw) or limit
                self._limit_set(token_key, limit)
            for item in _filter_search_type(raw, self._search_type):
                if item["id"] in seen:
                    continue
                seen[item["id"]] = True
                seen_arr.append(item["id"])
                items.append(item)
            self._page_token_set(token_key, page + extra + 1, next_tok)
            if items or not next_tok or extra >= 2:
                break
            cur_token = next_tok
            extra += 1
        self._kv_set(seen_key, 1800000, seen_arr[-2000:])
        limit = self._limit_get(token_key) or len(items)
        return self._page_result(page, self._cards(items), bool(next_tok), limit)

    def _summary(self, body):
        sep = ""
        for _ in range(28):
            sep += "━"
        text = "🦋 蝴蝶影视交流群: @tvshare23\n当前主站: " + self.siteUrl + "\n" + sep
        if body:
            text += "\n" + body
        return text

    def _structured_body(self, elements):
        parts = []
        for text, fallback in elements:
            value = _sanitize_elem(text, fallback)
            if value:
                parts.append(value)
        body = " · ".join(parts)
        while body and _is_banned_line(body):
            idx = body.rfind(" · ")
            if idx < 0:
                body = ""
                break
            body = body[:idx]
        return body

    def _desc_body(self, desc):
        cleaned = _clean_desc(desc)
        cleaned = _clean_desc(_trunc(cleaned, 600))
        if cleaned and not _is_banned_line(cleaned):
            return cleaned
        return ""

    def _quality_line_names(self, main_name, heights):
        if heights:
            if len(heights) == 1:
                return [main_name]
            names = [main_name]
            for h, avc in heights:
                names.append(("%dp" % h) + ("" if avc else " VP9"))
            return names
        names = [main_name]
        for h in STATIC_LADDER:
            names.append(("%dp" % h) + (" VP9" if h > 1080 else ""))
        return names

    def _vod(self, vod_id, name, pic, remarks, actor, vod_class, body, line_names, eps):
        ep_text = "#".join(n + "$" + v for n, v in eps)
        return {
            "vod_id": vod_id,
            "vod_name": name,
            "vod_pic": pic,
            "vod_bg": pic,
            "vod_background": pic,
            "vod_banner": pic,
            "vod_remarks": remarks,
            "vod_actor": actor,
            "vod_director": "",
            "vod_class": vod_class,
            "vod_content": self._summary(body),
            "vod_play_from": "$$$".join(line_names),
            "vod_play_url": "$$$".join([ep_text] * len(line_names)),
        }

    def _notice_vod(self, vod_id, name, pic, remarks, body, msg, actor="", vod_class=""):
        eps = [
            (
                "提示",
                "notice@@" + urllib.parse.quote(msg, safe=""),
            )
        ]
        return self._vod(
            vod_id,
            name,
            pic,
            remarks,
            actor,
            vod_class,
            body,
            ["提示"],
            eps,
        )

    def _find_key(self, node, key, depth=0):
        if depth > 40:
            return None
        if isinstance(node, dict):
            value = node.get(key)
            if isinstance(value, dict):
                return value
            for child in node.values():
                found = self._find_key(child, key, depth + 1)
                if found is not None:
                    return found
        elif isinstance(node, list):
            for child in node:
                found = self._find_key(child, key, depth + 1)
                if found is not None:
                    return found
        return None

    def _find_all(self, node, key, out=None, depth=0):
        if out is None:
            out = []
        if depth > 40:
            return out
        if isinstance(node, dict):
            value = node.get(key)
            if isinstance(value, dict):
                out.append(value)
            for child in node.values():
                self._find_all(child, key, out, depth + 1)
        elif isinstance(node, list):
            for child in node:
                self._find_all(child, key, out, depth + 1)
        return out

    def _sts_peek(self):
        if self._sts_value is not None:
            return self._sts_value
        cached = self._kv_get("yt:sts:" + self._host_key(), 43200000)
        if cached:
            try:
                self._sts_value = int(cached)
                return self._sts_value
            except Exception:
                pass
        return 20786

    def _sts(self):
        if self._sts_value is not None:
            return self._sts_value
        key = "yt:sts:" + self._host_key()
        cached = self._kv_get(key, 43200000)
        if cached:
            try:
                self._sts_value = int(cached)
                return self._sts_value
            except Exception:
                pass
        try:
            resp = self.net.req(
                self.siteUrl + "/iframe_api",
                {
                    "method": "GET",
                    "headers": {
                        "User-Agent": WEB_UA,
                    },
                    "timeout": 8000,
                },
            )
            m = re.search(r"s\\?/player\\?/([A-Za-z0-9_-]+)", str(resp.get("content") or ""))
            if not m:
                raise RuntimeError("no player id")
            resp2 = self.net.req(
                self.siteUrl + "/s/player/" + m.group(1) + "/player_es6.vflset/en_US/base.js",
                {
                    "method": "GET",
                    "headers": {
                        "User-Agent": WEB_UA,
                    },
                    "timeout": 8000,
                },
            )
            m2 = re.search(r"signatureTimestamp:(\d+)", str(resp2.get("content") or ""))
            if not m2:
                raise RuntimeError("no sts")
            sts = int(m2.group(1))
            self._sts_value = sts
            self._kv_set(key, 43200000, sts)
            return sts
        except Exception:
            self._sts_value = 20786
            return 20786

    def _player_cache_key(self, vid, kind):
        return (
            "yt:plr:"
            + self._host_key()
            + ":"
            + self._account_tag()
            + ":"
            + vid
            + ":"
            + kind
        )

    def _player_body(self, vid, sts):
        return {
            "videoId": vid,
            "playbackContext": {
                "contentPlaybackContext": {
                    "signatureTimestamp": sts,
                },
            },
            "racyCheckOk": True,
            "contentCheckOk": True,
        }

    def _slim_player(self, resp):
        sd = resp.get("streamingData") or {}
        return {
            "videoDetails": resp.get("videoDetails"),
            "playabilityStatus": resp.get("playabilityStatus"),
            "streamingData": {
                "hlsManifestUrl": sd.get("hlsManifestUrl"),
                "formats": sd.get("formats"),
            },
            "captions": resp.get("captions"),
        }

    def _player_call(self, vid, kind):
        key = self._player_cache_key(vid, kind)
        cached = self._kv_get(key, 180000)
        if isinstance(cached, dict) and (cached.get("videoDetails") or {}).get("title"):
            return cached
        body = self._player_body(vid, self._sts())
        use_auth = kind in AUTH_KINDS and self._is_logged_in()
        try:
            resp = self._innertube("player", body, kind, use_auth)
        except _HttpError as e:
            if use_auth and e.code in (400, 401):
                resp = self._innertube("player", body, kind, False)
            else:
                raise
        slim = self._slim_player(resp)
        if (slim.get("videoDetails") or {}).get("title"):
            self._kv_set(key, 180000, slim)
        return slim

    def _progressive_pick(self, sd):
        known_heights = {
            18: 360,
            22: 720,
            37: 1080,
            38: 3072,
            59: 480,
            78: 480,
        }
        best_url = ""
        best_itag = 0
        best_rank = None
        for fmt in sd.get("formats") or []:
            if not isinstance(fmt, dict) or not fmt.get("url"):
                continue
            mime = str(fmt.get("mimeType") or "")
            codecs = mime.lower()
            has_audio_codec = (
                "mp4a" in codecs
                or "opus" in codecs
                or "vorbis" in codecs
                or "aac" in codecs
            )
            if "codecs=" in codecs and not has_audio_codec:
                continue
            height = 0
            try:
                height = int(fmt.get("height") or 0)
            except Exception:
                height = 0
            if not height:
                m = re.match(r"^(\d+)p", str(fmt.get("qualityLabel") or ""))
                if m:
                    height = int(m.group(1))
            itag = 0
            try:
                itag = int(fmt.get("itag") or 0)
            except Exception:
                itag = 0
            if not height:
                height = known_heights.get(itag, 0)
            fps = 0
            try:
                fps = int(fmt.get("fps") or 0)
            except Exception:
                fps = 0
            bitrate = 0
            try:
                bitrate = int(fmt.get("bitrate") or 0)
            except Exception:
                bitrate = 0
            rank = (
                height,
                1 if mime.startswith("video/mp4") else 0,
                fps,
                bitrate,
            )
            if best_rank is None or rank > best_rank:
                best_rank = rank
                best_url = str(fmt["url"])
                best_itag = itag
        best_height = best_rank[0] if best_rank else 0
        return best_url, best_itag, best_height

    def _failed_result(self, kind, http, reason):
        return {
            "kind": kind,
            "slim": None,
            "status": "",
            "reason": reason,
            "http": http,
            "master": "",
            "progressive": "",
            "progressive_itag": 0,
            "progressive_height": 0,
            "usable": False,
            "title": "",
        }

    def _classify_slim(self, kind, slim):
        ps = slim.get("playabilityStatus") or {}
        status = str(ps.get("status") or "")
        sd = slim.get("streamingData") or {}
        master = str(sd.get("hlsManifestUrl") or "")
        progressive, progressive_itag, progressive_height = self._progressive_pick(sd)
        return {
            "kind": kind,
            "slim": slim,
            "status": status,
            "reason": str(ps.get("reason") or ""),
            "http": 0,
            "master": master,
            "progressive": progressive,
            "progressive_itag": progressive_itag,
            "progressive_height": progressive_height,
            "usable": status == "OK" and bool(master or progressive),
            "title": str((slim.get("videoDetails") or {}).get("title") or ""),
        }

    def _parse_wave_resp(self, spec, resp):
        kind = spec["kind"]
        if not isinstance(resp, dict):
            resp = {}
        code = resp.get("code") or 0
        if resp.get("error") and not code:
            if spec["is_player"]:
                return self._failed_result(kind, 0, str(resp.get("error")))
            return {
                "data": None,
                "http": 0,
                "reason": str(resp.get("error")),
            }
        if code < 200 or code >= 300:
            if spec["is_player"]:
                return self._failed_result(kind, code, "HTTP %s" % code)
            return {
                "data": None,
                "http": code,
                "reason": "HTTP %s" % code,
            }
        content = resp.get("content")
        if isinstance(content, str):
            try:
                data = json.loads(content)
            except Exception:
                data = None
        else:
            data = content
        if not isinstance(data, dict):
            if spec["is_player"]:
                return self._failed_result(kind, code, "响应解析失败")
            return {
                "data": None,
                "http": code,
                "reason": "响应解析失败",
            }
        err = data.get("error")
        if isinstance(err, dict) and err.get("message"):
            if spec["is_player"]:
                return self._failed_result(
                    kind,
                    code,
                    "YouTube 接口错误：" + str(err["message"]),
                )
            return {
                "data": None,
                "http": code,
                "reason": "YouTube 接口错误：" + str(err["message"]),
            }
        if spec["is_player"]:
            return self._classify_slim(kind, self._slim_player(data))
        return {
            "data": data,
            "http": code,
            "reason": "",
        }

    def _parallel_round(self, specs):
        visitor = self._visitor()
        need_token = False
        for spec in specs:
            if spec["auth"]:
                need_token = True
        token = self._access_token() if need_token else ""
        results = {}
        pending = []
        for spec in specs:
            if spec["auth"] and not token and self._refresh_token():
                if spec["is_player"]:
                    results[spec["tag"]] = self._failed_result(
                        spec["kind"],
                        0,
                        "登录令牌已失效，请在「登录账号」分类重新登录",
                    )
                else:
                    results[spec["tag"]] = {
                        "data": None,
                        "http": 0,
                        "reason": "登录令牌已失效，请在「登录账号」分类重新登录",
                    }
            else:
                pending.append(spec)

        def run_wave(wspecs, wave_visitor, wave_token):
            items = []
            for spec in wspecs:
                items.append(
                    self._innertube_item(
                        spec["endpoint"],
                        spec["body"],
                        spec["kind"],
                        wave_visitor,
                        wave_token if spec["auth"] else "",
                    )
                )
            try:
                resps = self.net.batch(items)
            except Exception:
                resps = []
                for item in items:
                    try:
                        resps.append(self.net.req(item["url"], item["options"]))
                    except Exception as e:
                        resps.append(
                            {
                                "code": 0,
                                "error": str(e),
                            }
                        )
            if not isinstance(resps, list):
                resps = []
            for i, spec in enumerate(wspecs):
                resp = resps[i] if i < len(resps) else {}
                results[spec["tag"]] = self._parse_wave_resp(spec, resp or {})

        if pending:
            run_wave(pending, visitor, token)
        retry = []
        for spec in pending:
            if results[spec["tag"]].get("http") in (400, 403):
                retry.append(spec)
        if retry:
            fresh = self._visitor(True)
            if fresh and fresh != visitor:
                self.net.sleep(600)
                visitor = fresh
                run_wave(retry, visitor, token)
        retry = []
        for spec in pending:
            if spec["auth"] and results[spec["tag"]].get("http") == 401:
                retry.append(spec)
        if retry:
            token = self._access_token(True)
            if token:
                run_wave(retry, visitor, token)
        retry = []
        for spec in pending:
            if (
                spec["is_player"]
                and spec["auth"]
                and results[spec["tag"]].get("http") in (400, 401)
            ):
                unauthed = dict(spec)
                unauthed["auth"] = False
                retry.append(unauthed)
        if retry:
            run_wave(retry, visitor, "")
        return results

    def _player_specs(self, vid, kinds, sts, results, use_cache=True):
        specs = []
        logged_in = self._is_logged_in()
        for kind in kinds:
            cached = None
            if use_cache:
                cached = self._kv_get(self._player_cache_key(vid, kind), 180000)
            if isinstance(cached, dict) and (cached.get("videoDetails") or {}).get("title"):
                results[kind] = self._classify_slim(kind, cached)
            else:
                specs.append(
                    {
                        "tag": kind,
                        "endpoint": "player",
                        "body": self._player_body(vid, sts),
                        "kind": kind,
                        "auth": kind in AUTH_KINDS and logged_in,
                        "is_player": True,
                    }
                )
        return specs

    def _store_round_cache(self, vid, specs, wave):
        for spec in specs:
            res = wave.get(spec["tag"]) or {}
            if res.get("title"):
                self._kv_set(
                    self._player_cache_key(vid, spec["tag"]),
                    180000,
                    res["slim"],
                )

    def _player_round(self, vid, kinds, sts, use_cache=True):
        results = {}
        specs = self._player_specs(vid, kinds, sts, results, use_cache)
        if specs:
            wave = self._parallel_round(specs)
            self._store_round_cache(vid, specs, wave)
            for spec in specs:
                results[spec["tag"]] = wave[spec["tag"]]
        return results

    def _detail_wave(self, vid, kinds):
        results = {}
        specs = [
            {
                "tag": "next",
                "endpoint": "next",
                "body": {
                    "videoId": vid,
                },
                "kind": "TVHTML5",
                "auth": self._is_logged_in(),
                "is_player": False,
            }
        ]
        player_specs = self._player_specs(vid, kinds, self._sts_peek(), results)
        specs.extend(player_specs)
        wave = self._parallel_round(specs)
        self._store_round_cache(vid, player_specs, wave)
        for spec in player_specs:
            results[spec["tag"]] = wave[spec["tag"]]
        next_res = wave.get("next") or {
            "data": None,
            "http": 0,
            "reason": "",
        }
        return results, next_res.get("data"), next_res

    def _round_candidates(self, results, kinds):
        out = []
        for kind in kinds:
            res = results.get(kind)
            if res and res.get("usable"):
                out.append(res)
        return out

    def _round_summary(self, results, kinds):
        saw_ok = False
        saw_lr = False
        error_reason = ""
        last_reason = ""
        for kind in kinds:
            res = results.get(kind)
            if not res:
                continue
            if res.get("reason"):
                last_reason = res["reason"]
            if res.get("status") == "OK":
                saw_ok = True
            elif res.get("status") == "LOGIN_REQUIRED":
                saw_lr = True
            elif res.get("status") == "ERROR" and not error_reason:
                error_reason = res.get("reason") or "视频不存在"
        return saw_ok, saw_lr, error_reason, last_reason

    def _next_meta(self, resp):
        if not isinstance(resp, dict):
            return None

        def unwrap_items(node):
            out = []
            if isinstance(node, list):
                for item in node:
                    out.extend(unwrap_items(item))
            elif isinstance(node, dict):
                section = node.get("itemSectionRenderer")
                if isinstance(section, dict):
                    out.extend(unwrap_items(section.get("contents") or []))
                out.append(node)
            return out

        primaries = []
        secondaries = []
        contents = resp.get("contents") or {}
        watch = contents.get("twoColumnWatchNextResults") or {}
        results = watch.get("results") or {}
        inner = results.get("results") or {}
        for node in (
            inner.get("contents"),
            results.get("contents"),
            watch.get("contents"),
        ):
            for item in unwrap_items(node or []):
                primary = item.get("videoPrimaryInfoRenderer")
                if isinstance(primary, dict):
                    primaries.append(primary)
                secondary = item.get("videoSecondaryInfoRenderer")
                if isinstance(secondary, dict):
                    secondaries.append(secondary)
        seen = set()
        for primary in self._find_all(resp, "videoPrimaryInfoRenderer"):
            if id(primary) not in seen:
                primaries.append(primary)
                seen.add(id(primary))
        seen = set()
        for secondary in self._find_all(resp, "videoSecondaryInfoRenderer"):
            if id(secondary) not in seen:
                secondaries.append(secondary)
                seen.add(id(secondary))
        primary = {}
        title = ""
        for cand in primaries:
            cand_title = _text_of(cand.get("title"))
            if cand_title:
                primary = cand
                title = cand_title
                break
        secondary = {}
        for cand in secondaries:
            owner = (cand.get("owner") or {}).get("videoOwnerRenderer") or {}
            if _text_of(owner.get("title")) or _text_of(cand.get("description")):
                secondary = cand
                break
        if not secondary and secondaries:
            secondary = secondaries[0]
        overlay = self._find_key(resp, "playerOverlayVideoDetailsRenderer") or {}
        if not title and overlay:
            title = _text_of(overlay.get("title"))
        if not title:
            return None
        live = False
        vc = (primary.get("viewCount") or {}).get("videoViewCountRenderer") or {}
        if vc.get("isLive"):
            live = True
        badge_sources = []
        badge_sources.extend(primary.get("badges") or [])
        badge_sources.extend(overlay.get("badges") or [])
        for badge_item in badge_sources:
            badge = (badge_item or {}).get("metadataBadgeRenderer") or {}
            if "LIVE_NOW" in str(badge.get("style") or ""):
                live = True
            if str(badge.get("label") or "") in ("直播", "LIVE"):
                live = True
        owner = (secondary.get("owner") or {}).get("videoOwnerRenderer") or {}
        author = _text_of(owner.get("title"))
        if not author and overlay:
            subtitle = overlay.get("subtitle") or {}
            runs = subtitle.get("runs") or []
            if runs and isinstance(runs[0], dict):
                author = str(runs[0].get("text") or "")
            if not author:
                author = _text_of(subtitle)
        desc = _text_of(secondary.get("description"))
        if not desc:
            desc = _text_of(secondary.get("attributedDescription"))
        return {
            "title": title,
            "author": author,
            "desc": desc,
            "live": live,
        }

    def _oembed_meta(self, vid):
        key = "yt:oembed:" + self._host_key() + ":" + vid
        cached = self._kv_get(key, 3600000)
        if isinstance(cached, dict) and cached.get("title"):
            return cached
        if isinstance(cached, dict) and cached.get("miss"):
            return None
        watch_url = DEFAULT_HOST + "/watch?v=" + vid
        url = (
            DEFAULT_HOST
            + "/oembed?url="
            + urllib.parse.quote(watch_url, safe="")
            + "&format=json"
        )
        try:
            resp = self.net.req(
                url,
                {
                    "method": "GET",
                    "headers": {
                        "User-Agent": WEB_UA,
                    },
                    "timeout": 8000,
                },
            )
            code = resp.get("code") or 0
            if resp.get("error") or code < 200 or code >= 300:
                self._kv_set(
                    key,
                    600000,
                    {
                        "miss": True,
                    },
                )
                return None
            content = resp.get("content")
            if isinstance(content, str):
                data = json.loads(content)
            else:
                data = content
        except Exception:
            self._kv_set(
                key,
                600000,
                {
                    "miss": True,
                },
            )
            return None
        if not isinstance(data, dict):
            self._kv_set(
                key,
                600000,
                {
                    "miss": True,
                },
            )
            return None
        title = str(data.get("title") or "").strip()
        if not title:
            self._kv_set(
                key,
                600000,
                {
                    "miss": True,
                },
            )
            return None
        meta = {
            "title": title,
            "author": str(data.get("author_name") or ""),
            "poster": str(data.get("thumbnail_url") or ""),
        }
        self._kv_set(key, 3600000, meta)
        return meta

    def _subtitle_list(self, player):
        renderer = (player.get("captions") or {}).get("playerCaptionsTracklistRenderer") or {}
        tracks = renderer.get("captionTracks") or []

        def order(track):
            lang = str(track.get("languageCode") or "")
            if lang in ("zh-Hans", "zh-CN"):
                rank = 0
            elif lang == "zh":
                rank = 1
            elif lang in ("zh-Hant", "zh-TW"):
                rank = 2
            elif lang == "en":
                rank = 3
            else:
                rank = 9
            asr = 1 if str(track.get("kind") or "") == "asr" else 0
            return (rank, asr)

        usable = [
            track
            for track in tracks
            if isinstance(track, dict) and track.get("baseUrl")
        ]
        usable.sort(key=order)
        out = []
        has_zh = False
        for track in usable:
            if str(track.get("languageCode") or "").startswith("zh"):
                has_zh = True
                break
        if usable and not has_zh:
            base = str(usable[0]["baseUrl"])
            out.append(
                {
                    "name": "简体中文（自动翻译）",
                    "url": base + "&fmt=vtt&tlang=zh-Hans",
                    "format": "vtt",
                }
            )
            out.append(
                {
                    "name": "繁體中文（自動翻譯）",
                    "url": base + "&fmt=vtt&tlang=zh-Hant",
                    "format": "vtt",
                }
            )
        for track in usable:
            if len(out) >= 10:
                break
            name = _text_of(track.get("name")) or str(track.get("languageCode") or "") or "字幕"
            if str(track.get("kind") or "") == "asr" and "自动" not in name:
                name = name + "（自动）"
            out.append(
                {
                    "name": name,
                    "url": str(track["baseUrl"]) + "&fmt=vtt",
                    "format": "vtt",
                }
            )
        return out

    def _master_heights(self, master_url, ua):
        try:
            resp = self.net.req(
                master_url,
                {
                    "method": "GET",
                    "headers": {
                        "User-Agent": ua,
                    },
                    "timeout": 8000,
                },
            )
            text = str(resp.get("content") or "")
            if resp.get("error") or "#EXTM3U" not in text:
                return False, []
        except Exception:
            return False, []
        by_height = {}
        for line in text.split("\n"):
            if not line.startswith("#EXT-X-STREAM-INF"):
                continue
            m = re.search(r"RESOLUTION=\d+x(\d+)", line)
            if not m:
                continue
            h = int(m.group(1))
            mb = re.search(r"BANDWIDTH=(\d+)", line)
            bw = int(mb.group(1)) if mb else 0
            avc = "avc1" in line
            current = by_height.get(h)
            if current is None:
                by_height[h] = (bw, avc)
            elif bw > current[0]:
                by_height[h] = (bw, avc or current[1])
            else:
                by_height[h] = (current[0], avc or current[1])
        heights = sorted(by_height.keys(), reverse=True)
        return True, [(h, by_height[h][1]) for h in heights]

    def _default_quality_target(self):
        m = re.match(r"^(\d+)p$", self._default_quality)
        if not m:
            return 0
        h = int(m.group(1))
        if h in (2160, 1440, 1080, 720):
            return h
        return 0

    def _worker_url(self, height, master_url):
        return (
            QUALITY_WORKER
            + "/q?h="
            + str(height)
            + "&m="
            + urllib.parse.quote(master_url, safe="")
        )

    def _login_required_vod(self, vid, reason, meta=None):
        msg = "该视频需登录观看"
        if reason:
            msg += "：" + reason
        if self._is_logged_in():
            msg += "。已登录仍被 YouTube 风控拦截，请稍后重试或更换网络"
        else:
            msg += "。请先在「登录账号」分类完成登录后重试"
        name = vid
        pic = "https://i.ytimg.com/vi/" + vid + "/hq720.jpg"
        actor = ""
        if isinstance(meta, dict):
            if str(meta.get("title") or ""):
                name = str(meta["title"])
            if str(meta.get("poster") or ""):
                pic = str(meta["poster"])
            actor = str(meta.get("author") or "")
        elements = [
            (name, vid),
            ("片源：自动", ""),
            ("编号：" + vid, ""),
            ("状态：需登录观看", ""),
        ]
        if reason:
            elements.append((reason, ""))
        body = self._structured_body(elements)
        return self._notice_vod(
            vid,
            name,
            pic,
            BRAND_NAME + " | 需登录观看",
            body,
            msg,
            actor,
        )

    def _video_detail(self, vid):
        kinds = [
            "VISIONOS",
            "ANDROID",
            "ANDROID_VR",
            "TVHTML5",
            "IOS",
        ]
        results, next_data, next_res = self._detail_wave(vid, kinds)
        candidates = self._round_candidates(results, kinds)
        winner = candidates[0] if candidates else None
        meta_slim = None
        meta_kind = ""
        if winner:
            meta_slim = winner["slim"]
            meta_kind = winner["kind"]
        else:
            for kind in kinds:
                res = results.get(kind)
                if res and res.get("title"):
                    meta_slim = res["slim"]
                    meta_kind = kind
                    break
        vd = (meta_slim or {}).get("videoDetails") or {}
        title = str(vd.get("title") or "")
        next_meta = self._next_meta(next_data) if next_data else None
        if not title and next_meta:
            title = next_meta["title"]
        web_status = ""
        web_reason = ""
        if not title:
            try:
                web_player = self._player_call(vid, "WEB")
                web_vd = web_player.get("videoDetails") or {}
                if str(web_vd.get("title") or ""):
                    meta_slim = web_player
                    meta_kind = "WEB"
                    vd = web_vd
                    title = str(web_vd.get("title"))
                else:
                    web_ps = web_player.get("playabilityStatus") or {}
                    web_status = str(web_ps.get("status") or "")
                    web_reason = str(web_ps.get("reason") or "")
            except Exception as e:
                web_reason = str(e)
        saw_ok, saw_lr, error_reason, last_reason = self._round_summary(results, kinds)
        if web_status == "OK":
            saw_ok = True
        elif web_status == "LOGIN_REQUIRED":
            saw_lr = True
        elif web_status == "ERROR" and not error_reason:
            error_reason = web_reason or "视频不存在"
        lr_reason = ""
        first_status = ""
        first_reason = ""
        for kind in kinds:
            res = results.get(kind)
            if not res or not res.get("status"):
                continue
            if not first_status:
                first_status = res["status"]
                first_reason = res.get("reason") or ""
            if res["status"] == "LOGIN_REQUIRED" and not lr_reason:
                lr_reason = res.get("reason") or ""
        if not first_status and web_status:
            first_status = web_status
            first_reason = web_reason
        if web_status == "LOGIN_REQUIRED" and not lr_reason:
            lr_reason = web_reason
        error_decisive = bool(error_reason) and not saw_lr and not saw_ok
        oembed_meta = None
        if not title:
            if error_decisive:
                msg = "未找到该影片"
                if error_reason:
                    msg += "：" + error_reason
                raise _NotFound(msg)
            oembed_meta = self._oembed_meta(vid)
            if oembed_meta:
                title = oembed_meta["title"]
            elif saw_lr:
                return self._login_required_vod(vid, lr_reason, oembed_meta)
            elif first_status:
                raise RuntimeError("YouTube 详情不可用：" + (first_reason or first_status))
            else:
                raise RuntimeError("YouTube 详情请求失败：" + (first_reason or "网络错误"))
        lr_degraded = saw_lr and not saw_ok and winner is None
        self._last_player_kind = meta_kind or "VISIONOS"
        if meta_slim:
            live = bool(vd.get("isLiveContent") or vd.get("isLive"))
            dur = _fmt_duration(vd.get("lengthSeconds"))
            author = str(vd.get("author") or "")
            keywords = vd.get("keywords") or []
            poster = _widest_thumb((vd.get("thumbnail") or {}).get("thumbnails") or [])
            desc = vd.get("shortDescription")
        else:
            live = bool(next_meta.get("live")) if next_meta else False
            dur = ""
            author = next_meta.get("author", "") if next_meta else ""
            if not author and oembed_meta:
                author = oembed_meta.get("author", "")
            keywords = []
            poster = oembed_meta.get("poster", "") if oembed_meta else ""
            desc = next_meta.get("desc") if next_meta else ""
        if not poster:
            poster = "https://i.ytimg.com/vi/" + vid + "/hq720.jpg"
        related = []
        if next_data:
            related = [
                item
                for item in self._parse_items(next_data)
                if item.get("vid") and item["vid"] != vid
            ][:24]
        heights = None
        for cand in candidates:
            if not cand["master"]:
                continue
            ok, found = self._master_heights(
                cand["master"],
                self._client_ua(cand["kind"]),
            )
            if ok:
                heights = found
                break
        line_names = self._quality_line_names("自动", heights)
        eps = [
            (
                _ep_name(title, vid),
                vid,
            )
        ]
        for item in related:
            eps.append(
                (
                    _ep_name(_trunc(item["title"], 36), item["vid"]),
                    item["vid"],
                )
            )
        body = self._desc_body(desc)
        if not body:
            elements = [
                (title, vid),
                ("片源：" + line_names[0], ""),
                ("编号：" + vid, ""),
            ]
            if lr_degraded:
                elements.append(("状态：需登录观看", ""))
                if lr_reason:
                    elements.append((lr_reason, ""))
            if related:
                names = "、".join(
                    _sanitize_elem(item["title"], item["vid"])
                    for item in related[:6]
                )
                elements.append(("相关推荐：" + names, ""))
            body = self._structured_body(elements)
        vod_class = ""
        if keywords:
            vod_class = ",".join(str(k) for k in keywords[:5])
        remarks = _status_of(dur, live, "", "")
        if lr_degraded:
            if remarks == BRAND_NAME:
                remarks = BRAND_NAME + " | 需登录观看"
            else:
                remarks = remarks + " · 需登录观看"
        return self._vod(
            vid,
            title,
            poster,
            remarks,
            author,
            vod_class,
            body,
            line_names,
            eps,
        )

    def _collect_playlist_videos(self, node, out, depth=0):
        if depth > 14 or len(out) >= 200:
            return
        if isinstance(node, list):
            for child in node:
                self._collect_playlist_videos(child, out, depth + 1)
            return
        if not isinstance(node, dict):
            return
        for key in ("playlistPanelVideoRenderer", "playlistVideoRenderer"):
            renderer = node.get(key)
            if isinstance(renderer, dict) and renderer.get("videoId"):
                vid = str(renderer["videoId"])
                out.append(
                    {
                        "vid": vid,
                        "title": _text_of(renderer.get("title")) or vid,
                        "poster": _widest_thumb(
                            (renderer.get("thumbnail") or {}).get("thumbnails") or []
                        ),
                    }
                )
        for value in node.values():
            self._collect_playlist_videos(value, out, depth + 1)

    def _playlist_fallback(self, plid):
        episodes = []
        any_success = False
        last_error = None

        def collect_from(resp):
            raw = []
            self._collect_playlist_videos(resp, raw)
            seen = {}
            eps = []
            for entry in raw:
                if entry["vid"] in seen:
                    continue
                seen[entry["vid"]] = True
                eps.append(entry)
                if len(eps) >= 100:
                    break
            return eps

        if plid.startswith("RD"):
            seed = plid[2:] if len(plid) == 13 else ""
            rd_body = {
                "playlistId": plid,
            }
            if seed:
                rd_body["videoId"] = seed
            try:
                resp = self._innertube(
                    "next",
                    rd_body,
                    "WEB",
                    False,
                )
                any_success = True
                episodes = collect_from(resp)
            except Exception as e:
                last_error = e
        if not episodes:
            try:
                resp = self._innertube(
                    "browse",
                    {
                        "browseId": "VL" + plid,
                    },
                    "WEB",
                    False,
                )
                any_success = True
                episodes = collect_from(resp)
            except _HttpError as e:
                if e.code == 404:
                    any_success = True
                last_error = e
            except Exception as e:
                last_error = e
        return episodes, any_success, last_error

    def _playlist_out(self, plid, title, episodes, poster):
        line_names = self._quality_line_names("自动", None)
        eps = []
        for entry in episodes:
            eps.append(
                (
                    _ep_name(_trunc(entry["title"], 36), entry["vid"]),
                    entry["vid"],
                )
            )
        body = self._structured_body(
            [
                (title, plid),
                ("片源：" + line_names[0], ""),
                ("编号：" + plid, ""),
            ]
        )
        return self._vod(
            "pl:" + plid,
            title,
            poster,
            BRAND_NAME + " | 播放列表",
            "",
            "播放列表",
            body,
            line_names,
            eps,
        )

    def _playlist_detail(self, plid):
        use_auth = self._is_logged_in()
        try:
            resp = self._innertube(
                "browse",
                {
                    "browseId": "VL" + plid,
                },
                "TVHTML5",
                use_auth,
            )
        except Exception as tv_err:
            episodes, any_success, last_error = self._playlist_fallback(plid)
            if episodes:
                return self._playlist_out(plid, "播放列表", episodes, episodes[0]["poster"])
            if any_success or (isinstance(tv_err, _HttpError) and tv_err.code == 404):
                raise _NotFound("未找到该播放列表")
            raise last_error or tv_err
        title = "播放列表"
        entity = self._find_key(resp, "entityMetadataRenderer")
        if entity:
            found_title = _text_of(entity.get("title"))
            if found_title:
                title = found_title
        items = self._parse_items(resp)
        episodes = []
        for item in items:
            if item.get("vid"):
                episodes.append(
                    {
                        "vid": item["vid"],
                        "title": item["title"],
                        "poster": item["poster"],
                    }
                )
        hops = 0
        token = self._find_continuation(resp)
        while token and len(episodes) < 200 and hops < 3:
            hops += 1
            try:
                cresp = self._innertube(
                    "browse",
                    {
                        "continuation": token,
                    },
                    "TVHTML5",
                    use_auth,
                )
            except Exception:
                break
            for item in self._parse_items(cresp):
                if item.get("vid") and len(episodes) < 200:
                    episodes.append(
                        {
                            "vid": item["vid"],
                            "title": item["title"],
                            "poster": item["poster"],
                        }
                    )
            token = self._find_continuation(cresp)
        episodes = episodes[:200]
        poster = ""
        if items:
            poster = items[0]["poster"]
        elif episodes:
            poster = episodes[0]["poster"]
        if not episodes:
            feps, _any, _err = self._playlist_fallback(plid)
            if feps:
                return self._playlist_out(plid, title, feps, poster or feps[0]["poster"])
            raise _NotFound("未找到该播放列表")
        return self._playlist_out(plid, title, episodes, poster)

    def _channel_detail(self, chid):
        resp = self._innertube(
            "browse",
            {
                "browseId": chid,
                "params": "EgZ2aWRlb3PyBgQKAjoA",
            },
            "TVHTML5",
            self._is_logged_in(),
        )
        title = ""
        avatar = ""
        header = self._find_key(resp, "channelHeaderRenderer")
        if header:
            title = _text_of(header.get("title"))
            avatar = _widest_thumb((header.get("avatar") or {}).get("thumbnails") or [])
        if not title:
            lockup = self._find_key(resp, "avatarLockupRenderer")
            if lockup:
                title = _text_of(lockup.get("title"))
                if not avatar:
                    avatar = _widest_thumb(
                        (lockup.get("avatar") or {}).get("thumbnails") or []
                    )
        episodes = []
        for item in self._parse_items(resp):
            if item.get("vid"):
                episodes.append(
                    {
                        "vid": item["vid"],
                        "title": item["title"],
                        "poster": item["poster"],
                    }
                )
                if len(episodes) >= 50:
                    break
        if not episodes and title:
            try:
                sresp = self._innertube(
                    "search",
                    {
                        "query": title,
                        "params": "EgIQAQ==",
                    },
                    "TVHTML5",
                    False,
                )
                for item in self._parse_items(sresp):
                    if item.get("vid"):
                        episodes.append(
                            {
                                "vid": item["vid"],
                                "title": item["title"],
                                "poster": item["poster"],
                            }
                        )
                        if len(episodes) >= 50:
                            break
            except Exception:
                episodes = []
        if not episodes:
            raise _NotFound("未找到该频道")
        name = title or "频道"
        line_names = self._quality_line_names("最新视频", None)
        eps = []
        for entry in episodes:
            eps.append(
                (
                    _ep_name(_trunc(entry["title"], 36), entry["vid"]),
                    entry["vid"],
                )
            )
        body = self._structured_body(
            [
                (name, chid),
                ("片源：最新视频", ""),
                ("编号：" + chid, ""),
            ]
        )
        return self._vod(
            "ch:" + chid,
            name,
            avatar or episodes[0]["poster"],
            BRAND_NAME + " | 频道",
            name,
            "频道",
            body,
            line_names,
            eps,
        )

    def _poll_device_token(self):
        if self._logout:
            return "none"
        try:
            dev = self.local.get("yt:device")
        except Exception:
            dev = None
        if not isinstance(dev, dict) or not dev.get("code"):
            return "none"
        if (dev.get("exp") or 0) <= int(time.time()):
            try:
                self.local.delete("yt:device")
            except Exception:
                pass
            return "expired"
        try:
            resp = self.net.req(
                self.siteUrl + "/o/oauth2/token",
                {
                    "method": "POST",
                    "postType": "json",
                    "data": {
                        "code": dev["code"],
                        "client_id": OAUTH_CLIENT_ID,
                        "client_secret": OAUTH_CLIENT_SECRET,
                        "grant_type": "http://oauth.net/grant_type/device/1.0",
                    },
                    "headers": {
                        "User-Agent": TV_UA,
                    },
                    "timeout": 8000,
                },
            )
            data = json.loads(str(resp.get("content") or "{}"))
        except Exception:
            return "pending"
        if data.get("refresh_token"):
            refresh = str(data["refresh_token"])
            try:
                self.local.set("yt:refresh", refresh)
            except Exception:
                pass
            if data.get("access_token"):
                self._kv_set(
                    "yt:access:" + self._refresh_tag(refresh),
                    3540000,
                    str(data["access_token"]),
                )
            try:
                self.local.delete("yt:device")
            except Exception:
                pass
            return "ok"
        err = str(data.get("error") or "")
        if err == "access_denied":
            try:
                self.local.delete("yt:device")
            except Exception:
                pass
            return "denied"
        if err == "expired_token":
            try:
                self.local.delete("yt:device")
            except Exception:
                pass
            return "expired"
        return "pending"

    def _start_device_code(self):
        try:
            device_id = self.local.get("yt:deviceId")
        except Exception:
            device_id = ""
        if not device_id:
            stamp = str(int(time.time() * 1000))
            suffix = hashlib.md5(stamp.encode("utf-8")).hexdigest()[:8]
            device_id = "yt-" + stamp + "-" + suffix
            try:
                self.local.set("yt:deviceId", device_id)
            except Exception:
                pass
        resp = self.net.req(
            self.siteUrl + "/o/oauth2/device/code",
            {
                "method": "POST",
                "postType": "json",
                "data": {
                    "client_id": OAUTH_CLIENT_ID,
                    "device_id": device_id,
                    "model_name": "ytlr::",
                    "scope": OAUTH_SCOPE,
                },
                "headers": {
                    "User-Agent": TV_UA,
                },
                "timeout": 8000,
            },
        )
        data = json.loads(str(resp.get("content") or "{}"))
        if not data.get("device_code") or not data.get("user_code"):
            raise RuntimeError("获取登录验证码失败")
        dev = {
            "code": str(data["device_code"]),
            "userCode": str(data["user_code"]),
            "exp": int(time.time()) + int(data.get("expires_in") or 1800),
        }
        try:
            self.local.set("yt:device", dev)
        except Exception:
            pass
        return dev

    def _login_detail(self):
        if self._logout:
            try:
                self.local.delete("yt:refresh")
            except Exception:
                pass
            try:
                self.local.delete("yt:device")
            except Exception:
                pass
            try:
                self.net.clearCache()
            except Exception:
                pass
            msg = "已退出登录。如需重新登录，请将 ext 中的 logout 改为 false 后重新进入本页"
            body = self._structured_body(
                [
                    ("YouTube 账号", ""),
                    ("状态：已退出登录", ""),
                    ("指引：如需重新登录，请将 ext 中的 logout 改为 false 后重新进入本页", ""),
                ]
            )
            return self._notice_vod(
                "ytlogin",
                "YouTube 账号（已退出）",
                "",
                BRAND_NAME + " | 已退出登录",
                body,
                msg,
            )
        self._poll_device_token()
        if self._is_logged_in():
            access = self._access_token()
            remarks = BRAND_NAME + (" | 已登录" if access else " | 令牌失效")
            msg = "已登录，可在首页使用订阅、历史记录等分类"
            body = self._structured_body(
                [
                    ("YouTube 账号", ""),
                    ("状态：已登录", ""),
                    ("指引：首页已出现订阅、历史记录等登录分类", ""),
                ]
            )
            return self._notice_vod(
                "ytlogin",
                "YouTube 账号（已登录）",
                "",
                remarks,
                body,
                msg,
            )
        try:
            dev = self.local.get("yt:device")
        except Exception:
            dev = None
        if not isinstance(dev, dict) or (dev.get("exp") or 0) <= int(time.time()):
            dev = self._start_device_code()
        code = str(dev.get("userCode") or "")
        msg = (
            "请在浏览器打开 google.com/device，输入验证码 "
            + code
            + " 完成授权（30 分钟内有效），授权后重新进入登录详情"
        )
        body = self._structured_body(
            [
                ("登录 YouTube 账号", ""),
                ("验证码：" + code, ""),
                ("指引：打开 google.com/device 输入验证码完成授权，授权后重新进入本页", ""),
            ]
        )
        return self._notice_vod(
            "ytlogin",
            "登录 YouTube 账号 · 验证码 " + code,
            "",
            BRAND_NAME + " | 验证码 " + code + "（google.com/device）",
            body,
            msg,
        )

    def _detail(self, raw_id):
        if raw_id == "ytlogin":
            return self._login_detail()
        if raw_id.startswith("pl:"):
            return self._playlist_detail(raw_id[3:])
        if raw_id.startswith("ch:"):
            return self._channel_detail(raw_id[3:])
        return self._video_detail(raw_id)

    def detailContent(self, ids):
        if isinstance(ids, str):
            id_list = [ids]
        elif ids:
            id_list = list(ids)
        else:
            return {
                "list": [],
            }
        if not id_list:
            return {
                "list": [],
            }
        out = []
        for raw in id_list:
            try:
                out.append(self._detail(str(raw)))
            except _NotFound as e:
                return {
                    "list": [],
                    "msg": str(e),
                }
            except Exception as e:
                return {
                    "list": [],
                    "msg": str(e),
                }
        return {
            "list": out,
        }

    def _play_from_candidates(self, results, kinds, target):
        candidates = self._round_candidates(results, kinds)
        for res in candidates:
            if not res["master"]:
                continue
            ua = self._client_ua(res["kind"])
            ok, heights = self._master_heights(res["master"], ua)
            if not ok:
                continue
            url = res["master"]
            if target and len(heights) > 1:
                picked = _pick_height([h for h, _avc in heights], target)
                if picked:
                    url = self._worker_url(picked, res["master"])
            result = {
                "parse": 0,
                "url": url,
                "format": "hls",
                "header": {
                    "User-Agent": ua,
                },
            }
            subs = self._subtitle_list(res["slim"])
            if subs:
                result["subs"] = subs
            return result
        best = None
        for res in candidates:
            if not res["progressive"]:
                continue
            if best is None or res.get("progressive_height", 0) > best.get(
                "progressive_height", 0
            ):
                best = res
        if best is not None:
            result = {
                "parse": 0,
                "url": best["progressive"],
                "format": "mp4",
                "header": {
                    "User-Agent": self._client_ua(best["kind"]),
                },
            }
            subs = self._subtitle_list(best["slim"])
            if subs:
                result["subs"] = subs
            return result
        return None

    def playerContent(self, flag, id, vipFlags):
        pid = str(id or "").strip()
        if pid.startswith("notice@@"):
            return {
                "parse": 0,
                "msg": urllib.parse.unquote(pid[len("notice@@"):]),
            }
        if not pid or pid.startswith("pl:") or pid.startswith("ch:") or pid == "ytlogin":
            return {
                "parse": 0,
                "msg": "缺少视频 ID",
            }
        vid = pid
        logged_in = self._is_logged_in()
        kinds = [
            "VISIONOS",
            "ANDROID",
            "ANDROID_VR",
            "TVHTML5",
            "IOS",
        ]
        m = re.match(r"^(\d+)p", str(flag or ""))
        if m:
            target = int(m.group(1))
        else:
            target = self._default_quality_target()
        results = self._player_round(vid, kinds, self._sts())
        played = self._play_from_candidates(results, kinds, target)
        if played is not None:
            return played
        saw_ok, saw_login_required, error_reason, last_reason = self._round_summary(
            results,
            kinds,
        )
        error_decisive = bool(error_reason) and not saw_login_required and not saw_ok
        if saw_login_required and not saw_ok and not error_decisive:
            self._visitor_refetch()
            self.net.sleep(1000)
            results2 = self._player_round(vid, kinds, self._sts(), use_cache=False)
            played = self._play_from_candidates(results2, kinds, target)
            if played is not None:
                return played
            ok2, lr2, err2, last2 = self._round_summary(results2, kinds)
            saw_ok = saw_ok or ok2
            saw_login_required = saw_login_required or lr2
            if err2:
                error_reason = err2
            if last2:
                last_reason = last2
            error_decisive = bool(error_reason) and not saw_login_required and not saw_ok
        if saw_ok:
            return {
                "parse": 1,
                "url": self.siteUrl + "/watch?v=" + urllib.parse.quote(vid, safe=""),
                "header": {
                    "User-Agent": TV_UA,
                },
            }
        if error_decisive:
            return {
                "parse": 0,
                "msg": "播放解析失败：" + error_reason,
            }
        if saw_login_required:
            if logged_in:
                msg = "播放解析失败：YouTube 风控拦截（LOGIN_REQUIRED），请稍后重试或更换网络"
            else:
                msg = "播放解析失败：YouTube 要求登录验证，请先在「登录账号」分类完成登录后重试"
            if last_reason:
                msg = msg + "（站方返回：" + last_reason + "）"
            return {
                "parse": 0,
                "msg": msg,
            }
        return {
            "parse": 0,
            "msg": "播放解析失败：" + (last_reason or "网络错误"),
        }

    def isVideoFormat(self, url):
        low = str(url or "").lower()
        if not low:
            return False
        if ".m3u8" in low or ".mp4" in low:
            return True
        if "googlevideo" in low and "videoplayback" in low:
            return True
        return False

    def manualVideoCheck(self):
        return False

    def liveContent(self, url):
        return ""

    def destroy(self):
        return None
