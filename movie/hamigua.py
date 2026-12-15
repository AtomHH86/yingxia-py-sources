# -*- coding: utf-8 -*-
"""
哈密瓜动漫 (hmgdm.com) 爬虫 - 增强版（修复“大家在看”无数据）
- 修复 watched 分类数据接口路径
- 分类列表每页最多 40 条（如果 API 支持）
- 首页推荐每类取 15 条，总上限 80 条
- 剧集从第 1 集开始排序
- 适配 TVBox / 影视仓
"""

import re
import json
import logging
import urllib.parse
import os
import sys
import time
# --- py578 adaptation: requests/urllib3 soft-import with embedded shim (Yingxia may lack requests) ---
class _Py578Retry:
    def __init__(self, *a, **kw):
        pass


class _Py578HTTPAdapter:
    def __init__(self, *a, **kw):
        pass

    def init_poolmanager(self, *a, **kw):
        pass

    def build_connection_pool_key_attributes(self, *a, **kw):
        return ({}, {})


class _Py578Urllib3Stub:
    class exceptions:
        class InsecureRequestWarning(Warning):
            pass

    @staticmethod
    def disable_warnings(*a, **kw):
        pass


class _Py578AdaptersNS:
    HTTPAdapter = _Py578HTTPAdapter


class _Py578PackagesNS:
    urllib3 = _Py578Urllib3Stub
try:
    import requests
except Exception:
    requests = None
if requests is None:
    # --- embedded requests-compatible shim (urllib based) for Yingxia adaptation ---
    # Inserted by py578 adaptation: used only when real `requests` is unavailable.
    import json as _json
    import ssl as _ssl
    import urllib.error as _uerr
    import urllib.parse as _uparse
    import urllib.request as _ureq
    import http.cookiejar as _cookiejar


    class _ReqExc(Exception):
        pass


    class _Timeout(_ReqExc):
        pass


    class _ConnectionError(_ReqExc):
        pass


    class _HTTPError(_ReqExc):
        pass


    class _CaseDict(dict):
        def get(self, k, d=None):
            for kk, vv in self.items():
                if kk.lower() == str(k).lower():
                    return vv
            return d

        def __getitem__(self, k):
            v = self.get(k)
            if v is None:
                raise KeyError(k)
            return v


    class _Response:
        def __init__(self, status_code=0, headers=None, content=b"", url="", cookies=None):
            self.status_code = status_code
            self.headers = _CaseDict(headers or {})
            self.content = content or b""
            self.url = url
            self.cookies = cookies or {}
            self.encoding = None
            self._text = None

        @property
        def text(self):
            if self._text is None:
                enc = self.encoding
                if not enc:
                    ct = self.headers.get("Content-Type", "")
                    m = _uparse.parse_qs(ct.replace(";", "&")) if False else None
                    enc = "utf-8"
                    if "charset=" in ct:
                        enc = ct.split("charset=")[-1].split(";")[0].strip() or "utf-8"
                try:
                    self._text = self.content.decode(enc, "ignore")
                except Exception:
                    self._text = self.content.decode("utf-8", "ignore")
            return self._text

        def json(self):
            return _json.loads(self.text)

        def raise_for_status(self):
            if self.status_code >= 400:
                raise _HTTPError("HTTP %s" % self.status_code)

        def iter_content(self, chunk_size=65536):
            for i in range(0, len(self.content), chunk_size):
                yield self.content[i:i + chunk_size]

        def close(self):
            pass


    class _Session:
        def __init__(self):
            self.headers = {"User-Agent": "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36"}
            self.cookies = {}
            self._jar = _cookiejar.CookieJar()
            self._ctx = _ssl._create_unverified_context()
            self._opener = _ureq.build_opener(
                _ureq.HTTPCookieProcessor(self._jar),
                _ureq.HTTPSHandler(context=self._ctx))

        def request(self, method, url, headers=None, timeout=15, data=None,
                    json=None, params=None, cookies=None, verify=False,
                    allow_redirects=True, stream=False, **kw):
            if params:
                qs = _uparse.urlencode(params, doseq=True)
                url = url + ("&" if "?" in url else "?") + qs
            hd = dict(self.headers)
            if headers:
                hd.update(headers)
            body = None
            if json is not None:
                body = _json.dumps(json, ensure_ascii=False).encode("utf-8")
                hd.setdefault("Content-Type", "application/json")
            elif isinstance(data, dict):
                body = _uparse.urlencode(data, doseq=True).encode("utf-8")
                hd.setdefault("Content-Type", "application/x-www-form-urlencoded")
            elif isinstance(data, str):
                body = data.encode("utf-8")
            elif isinstance(data, (bytes, bytearray)):
                body = bytes(data)
            if cookies:
                hd["Cookie"] = "; ".join("%s=%s" % kv for kv in cookies.items())
            elif self.cookies:
                hd.setdefault("Cookie", "; ".join("%s=%s" % kv for kv in self.cookies.items()))
            req = _ureq.Request(url, data=body, headers=hd, method=method.upper())
            try:
                to = timeout
                if isinstance(to, (tuple, list)):
                    to = max(to)
                if to and float(to) > 120:
                    to = float(to) / 1000.0
                with self._opener.open(req, timeout=to or 15) as resp:
                    content = resp.read()
                    hdrs = dict(resp.headers.items())
                    final = resp.geturl()
                    status = resp.status
            except _uerr.HTTPError as e:
                try:
                    content = e.read()
                except Exception:
                    content = b""
                hdrs = dict(e.headers.items()) if e.headers else {}
                final = e.geturl() if hasattr(e, "geturl") else url
                status = e.code
            except Exception as e:
                raise _ConnectionError(str(e))
            for c in self._jar:
                self.cookies[c.name] = c.value
            return _Response(status, hdrs, content, final, dict(self.cookies))

        def get(self, url, **kw):
            return self.request("GET", url, **kw)

        def post(self, url, data=None, **kw):
            return self.request("POST", url, data=data, **kw)

        def head(self, url, **kw):
            return self.request("HEAD", url, **kw)

        def close(self):
            pass


    class _Exceptions:
        RequestException = _ReqExc
        Timeout = _Timeout
        ConnectTimeout = _Timeout
        ReadTimeout = _Timeout
        ConnectionError = _ConnectionError
        HTTPError = _HTTPError
        SSLError = _ConnectionError


    class _RequestsShim:
        Session = _Session
        exceptions = _Exceptions
        Response = _Response

        @staticmethod
        def request(method, url, **kw):
            return _Session().request(method, url, **kw)

        @staticmethod
        def get(url, **kw):
            return _Session().request("GET", url, **kw)

        @staticmethod
        def post(url, data=None, **kw):
            return _Session().request("POST", url, data=data, **kw)

        @staticmethod
        def head(url, **kw):
            return _Session().request("HEAD", url, **kw)


    requests = _RequestsShim
    # --- end embedded requests shim ---

    _Session.mount = lambda self, prefix, adapter=None: None
    _Session.put = lambda self, url, data=None, **kw: self.request("PUT", url, data=data, **kw)
    _Session.delete = lambda self, url, **kw: self.request("DELETE", url, **kw)
    _RequestsShim.adapters = _Py578AdaptersNS
    _RequestsShim.packages = _Py578PackagesNS
    _RequestsShim.RequestException = _ReqExc
    _RequestsShim.Timeout = _Timeout
    _RequestsShim.ConnectionError = _ConnectionError
    _RequestsShim.HTTPError = _HTTPError
    _RequestsShim.put = staticmethod(lambda url, data=None, **kw: _Session().request("PUT", url, data=data, **kw))
    _RequestsShim.delete = staticmethod(lambda url, **kw: _Session().request("DELETE", url, **kw))
    _Response.apparent_encoding = property(lambda self: "utf-8")
    _Response.ok = property(lambda self: self.status_code < 400)
    _Response.history = []
    _Response.reason = ""
    _Response.elapsed = None

    class _Py578CookieJar(dict):
        def set(self, name, value, **kw):
            self[name] = value

        def get_dict(self):
            return dict(self)

    _py578_sess_init = _Session.__init__

    def _py578_session_init(self):
        _py578_sess_init(self)
        self.cookies = _Py578CookieJar(self.cookies)
        self.verify = False

    _Session.__init__ = _py578_session_init
    _py578_resp_init = _Response.__init__

    def _py578_response_init(self, *a, **kw):
        _py578_resp_init(self, *a, **kw)
        self.cookies = _Py578CookieJar(self.cookies or {})

    _Response.__init__ = _py578_response_init

    class _Py578Utils:
        quote = staticmethod(_uparse.quote)
        unquote = staticmethod(_uparse.unquote)
        urlencode = staticmethod(_uparse.urlencode)

    _RequestsShim.utils = _Py578Utils
    _py578_orig_request = _Session.request

    def _py578_request(self, method, url, headers=None, auth=None, files=None,
                       allow_redirects=True, **kw):
        hd = dict(headers or {})
        if isinstance(auth, (tuple, list)) and len(auth) == 2:
            import base64 as _b64
            hd["Authorization"] = "Basic " + _b64.b64encode(
                ("%s:%s" % (auth[0], auth[1])).encode("utf-8")).decode("ascii")
        data = kw.pop("data", None)
        if files:
            import uuid as _uuid
            boundary = "----py578" + _uuid.uuid4().hex
            chunks = []
            for fname, fval in files.items():
                if isinstance(fval, (tuple, list)):
                    fn = fval[0] if len(fval) > 0 else fname
                    content = fval[1] if len(fval) > 1 else b""
                    ctype = fval[2] if len(fval) > 2 else "application/octet-stream"
                else:
                    fn, content, ctype = fname, fval, "application/octet-stream"
                if isinstance(content, str):
                    content = content.encode("utf-8")
                chunks.append(("--%s\r\nContent-Disposition: form-data; name=\"%s\"; filename=\"%s\"\r\nContent-Type: %s\r\n\r\n"
                               % (boundary, fname, fn, ctype)).encode("utf-8") + bytes(content or b"") + b"\r\n")
            if isinstance(data, dict):
                for k, v in data.items():
                    chunks.append(("--%s\r\nContent-Disposition: form-data; name=\"%s\"\r\n\r\n%s\r\n"
                                   % (boundary, k, v)).encode("utf-8"))
            chunks.append(("--%s--\r\n" % boundary).encode("utf-8"))
            hd["Content-Type"] = "multipart/form-data; boundary=%s" % boundary
            return _py578_orig_request(self, method, url, headers=hd,
                                       data=b"".join(chunks), allow_redirects=allow_redirects, **kw)
        if not allow_redirects:
            class _NoRedirect(_ureq.HTTPRedirectHandler):
                def redirect_request(self, req, fp, code, msg, headers, newurl):
                    return None

            _saved = self._opener
            try:
                self._opener = _ureq.build_opener(
                    _ureq.HTTPCookieProcessor(self._jar),
                    _ureq.HTTPSHandler(context=self._ctx),
                    _NoRedirect())
                return _py578_orig_request(self, method, url, headers=hd, data=data,
                                           allow_redirects=False, **kw)
            finally:
                self._opener = _saved
        return _py578_orig_request(self, method, url, headers=hd, data=data,
                                   allow_redirects=allow_redirects, **kw)

    _Session.request = _py578_request
# --- end requests adaptation ---
# --- py578 adaptation: bs4 missing in Yingxia -> minimal BeautifulSoup shim on lxml ---
try:
    from bs4 import BeautifulSoup
except Exception:
    from lxml import html as _lxhtml
    from lxml import etree as _lxetree

    def _bs4_merge(attrs, kw):
        d = dict(attrs or {})
        d.update(kw)
        return d

    def _bs4_match(tag, name, crit):
        if name not in (None, True):
            names = name if isinstance(name, (list, tuple)) else [name]
            if tag.name not in names:
                return False
        for k, v in (crit or {}).items():
            if k == "class_":
                k = "class"
            if k == "string":
                txt = tag.get_text()
                if hasattr(v, "search"):
                    if not v.search(txt):
                        return False
                elif txt.strip() != str(v).strip():
                    return False
                continue
            actual = tag._el.get(k)
            if v is True:
                if actual is None:
                    return False
                continue
            if actual is None:
                return False
            if hasattr(v, "search"):
                if not v.search(actual):
                    return False
            elif k == "class":
                vals = v if isinstance(v, (list, tuple)) else [v]
                have = actual.split()
                if not all(x in have for x in vals):
                    return False
            elif isinstance(v, (list, tuple)):
                if actual not in v:
                    return False
            elif actual != str(v):
                return False
        return True

    class _BS4Tag:
        def __init__(self, el):
            self._el = el

        @property
        def name(self):
            return self._el.tag if isinstance(self._el.tag, str) else None

        @property
        def attrs(self):
            return dict(self._el.attrib)

        def get(self, k, d=None):
            return self._el.get(k, d)

        def __getitem__(self, k):
            return self._el.attrib[k]

        def __contains__(self, k):
            return k in self._el.attrib

        def get_text(self, separator="", strip=False):
            parts = list(self._el.itertext())
            if strip:
                parts = [p.strip() for p in parts if p.strip()]
            return separator.join(parts)

        @property
        def text(self):
            return self.get_text()

        @property
        def string(self):
            t = list(self._el.itertext())
            return t[0] if len(t) == 1 else None

        @property
        def stripped_strings(self):
            return (s.strip() for s in self._el.itertext() if s.strip())

        @property
        def parent(self):
            p = self._el.getparent()
            return _BS4Tag(p) if p is not None else None

        def find_parent(self, name=None, **kw):
            p = self._el.getparent()
            while p is not None:
                t = _BS4Tag(p)
                if _bs4_match(t, name, kw):
                    return t
                p = p.getparent()
            return None

        def _desc(self, recursive=True):
            if recursive:
                for el in self._el.iter():
                    if el is self._el:
                        continue
                    if isinstance(el.tag, str):
                        yield _BS4Tag(el)
            else:
                for el in self._el:
                    if isinstance(el.tag, str):
                        yield _BS4Tag(el)

        def find(self, name=None, attrs=None, recursive=True, string=None, **kw):
            crit = _bs4_merge(attrs, kw)
            if string is not None:
                crit["string"] = string
            for t in self._desc(recursive):
                if _bs4_match(t, name, crit):
                    return t
            return None

        def find_all(self, name=None, attrs=None, recursive=True, string=None, limit=None, **kw):
            crit = _bs4_merge(attrs, kw)
            if string is not None:
                crit["string"] = string
            out = [t for t in self._desc(recursive) if _bs4_match(t, name, crit)]
            return out[:limit] if limit else out

        def select(self, css):
            return [_BS4Tag(el) for el in self._el.cssselect(css)]

        def select_one(self, css):
            r = self._el.cssselect(css)
            return _BS4Tag(r[0]) if r else None

        def decompose(self):
            p = self._el.getparent()
            if p is not None:
                p.remove(self._el)

        def extract(self):
            self.decompose()
            return self

        def __str__(self):
            return _lxetree.tostring(self._el, encoding="unicode", method="html")

        def __repr__(self):
            return str(self)

        def encode(self, *a, **kw):
            return str(self).encode(*(a or ("utf-8",)), **kw)

    class BeautifulSoup(_BS4Tag):
        def __init__(self, markup="", parser=None, *a, **kw):
            if isinstance(markup, bytes):
                markup = markup.decode("utf-8", "ignore")
            markup = markup or "<html></html>"
            try:
                el = _lxhtml.document_fromstring(markup)
            except Exception:
                el = _lxhtml.fromstring(markup)
            super().__init__(el)
# --- end bs4 shim ---

sys.path.append(os.path.dirname(os.path.abspath(__file__)))
try:
    from base.spider import Spider as BaseSpider
except ImportError:
    BaseSpider = object

logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(levelname)s - %(message)s')
logger = logging.getLogger(__name__)


class Spider(BaseSpider):
    """哈密瓜动漫爬虫 - 增强版（修复 watched）"""

    BASE_URL = "https://hmgdm.com"

    HEADERS = {
        "User-Agent": "Mozilla/5.0 (Linux; Android 12; SM-S908U) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
        "Accept": "application/json, text/plain, */*",
        "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
        "Referer": "https://hmgdm.com/",
        "Connection": "keep-alive",
    }

    # 分类映射
    CATEGORY_MAP = {
        "watched": {"name": "大家在看", "type": "watched"},
        "rhdm":    {"name": "日本动漫", "type": "rhdm"},
        "gcdm":    {"name": "国产动漫", "type": "gcdm"},
        "omdm":    {"name": "欧美动漫", "type": "omdm"},
        "dmdy":    {"name": "动漫电影", "type": "dmdy"},
        "dtmh":    {"name": "动态漫画", "type": "dtmh"},
    }

    def __init__(self):
        try:
            super().__init__()
        except Exception:
            pass
        self.session = requests.Session()
        self.session.headers.update(self.HEADERS)
        self.session.verify = False
        self._cache = {}
        self._cache_ttl = 300

    def init(self, extend=""):
        pass

    def getName(self):
        return "哈密瓜动漫"

    def _get_json(self, url, params=None):
        """请求 JSON 接口"""
        try:
            resp = self.session.get(url, params=params, timeout=15)
            if resp.status_code == 200:
                return resp.json()
            else:
                logger.warning(f"JSON请求失败: {resp.status_code}")
                return None
        except Exception as e:
            logger.error(f"JSON请求异常: {e}")
            return None

    def _get_html(self, url, params=None):
        """请求 HTML 页面（备用）"""
        try:
            resp = self.session.get(url, params=params, timeout=15)
            resp.encoding = "utf-8"
            return resp.text
        except Exception as e:
            logger.error(f"HTML请求失败: {e}")
            return None

    def _fix_pic(self, url):
        if not url:
            return ""
        if url.startswith("//"):
            return "https:" + url
        if url.startswith("/"):
            return self.BASE_URL + url
        if not url.startswith("http"):
            return self.BASE_URL + "/" + url
        return url

    def _parse_api_item(self, item):
        vod_id = str(item.get("id", ""))
        if not vod_id:
            return None
        return {
            "vod_id": vod_id,
            "vod_name": item.get("name", ""),
            "vod_pic": self._fix_pic(item.get("pic", "")),
            "vod_remarks": item.get("remarks", "连载中"),
        }

    # ==================== 首页 ====================
    def homeContent(self, filter=False):
        result = {"class": [], "list": [], "filters": {}}

        # 分类列表
        classes = []
        for cid, cinfo in self.CATEGORY_MAP.items():
            classes.append({
                "type_id": cid,
                "type_name": cinfo["name"],
            })
        result["class"] = classes

        # 首页推荐：从多个分类各取更多条目（每类15条），总上限80条
        all_items = []
        # 优先从“动漫电影”和“日本动漫”获取
        for cid in ["dmdy", "rhdm", "gcdm", "omdm"]:
            data = self._get_json(f"{self.BASE_URL}/data/type/{cid}", params={"page": 1})
            if data and isinstance(data, list):
                for item in data[:15]:
                    parsed = self._parse_api_item(item)
                    if parsed and parsed["vod_name"]:
                        if not any(x["vod_name"] == parsed["vod_name"] for x in all_items):
                            all_items.append(parsed)
                if len(all_items) >= 80:
                    break

        result["list"] = all_items[:80]
        return result

    def homeVideoContent(self):
        return self.homeContent()

    # ==================== 分类 ====================
    def categoryContent(self, tid, pg, filter, extend):
        try:
            page = int(pg) if pg else 1
            type_id = str(tid)

            if type_id not in self.CATEGORY_MAP:
                return {"list": [], "page": page, "pagecount": 1, "limit": 20, "total": 0}

            # 针对不同的分类使用不同的 API 路径
            if type_id == "watched":
                # “大家在看” 使用 /data/watched
                url = f"{self.BASE_URL}/data/watched"
            else:
                # 其他分类使用 /data/type/{type_id}
                url = f"{self.BASE_URL}/data/type/{type_id}"

            params = {"page": page, "limit": 40}  # 尝试每页40条

            data = self._get_json(url, params=params)

            if not data or not isinstance(data, list):
                # 如果 API 失败，降级到 HTML 解析（只支持第一页）
                if page == 1:
                    html_url = f"{self.BASE_URL}/type/{type_id}" if type_id != "watched" else f"{self.BASE_URL}/watched"
                    html = self._get_html(html_url)
                    if html:
                        videos = self._parse_video_list_html(html)
                        return {
                            "list": videos,
                            "page": page,
                            "pagecount": 1,
                            "limit": len(videos),
                            "total": len(videos),
                        }
                return {"list": [], "page": page, "pagecount": 1, "limit": 20, "total": 0}

            # 解析 JSON 数据
            videos = []
            for item in data:
                parsed = self._parse_api_item(item)
                if parsed:
                    videos.append(parsed)

            pagecount = page + 1 if videos else page
            actual_limit = len(videos) if videos else 20

            return {
                "list": videos,
                "page": page,
                "pagecount": pagecount,
                "limit": actual_limit,
                "total": len(videos) * pagecount,
            }
        except Exception as e:
            logger.error(f"获取分类内容失败: {e}")
            return {"list": [], "page": 1, "pagecount": 1, "limit": 20, "total": 0}

    def _parse_video_list_html(self, html):
        """从 HTML 解析视频列表（备用）"""
        videos = []
        soup = BeautifulSoup(html, 'html.parser')
        video_links = soup.find_all('a', class_='video')
        for link in video_links:
            href = link.get('href', '')
            vid_match = re.search(r'/details/(\d+)', href)
            if not vid_match:
                continue
            vid = vid_match.group(1)
            title = ''
            title_div = link.find('div', class_='title')
            if title_div:
                p_tag = title_div.find('p')
                if p_tag:
                    title = p_tag.get_text(strip=True)
            pic = ''
            img_box = link.find('div', class_='img-box')
            if img_box:
                pic = img_box.get('data', '')
                if not pic:
                    style = img_box.get('style', '')
                    bg_match = re.search(r'background-image:\s*url\(([^)]+)\)', style)
                    if bg_match:
                        pic = bg_match.group(1).strip()
                        pic = pic.strip('"\'')
                if pic:
                    pic = self._fix_pic(pic)
            remarks = ''
            desc_div = link.find('div', class_='desc')
            if desc_div:
                desc_p = desc_div.find_all('div')
                if len(desc_p) >= 2:
                    remarks = desc_p[1].get_text(strip=True)
            if title:
                videos.append({
                    "vod_id": vid,
                    "vod_name": title,
                    "vod_pic": pic,
                    "vod_remarks": remarks or "连载中",
                })
        return videos

    # ==================== 详情 ====================
    def detailContent(self, ids):
        try:
            vod_id = ids[0] if isinstance(ids, list) else str(ids)
            url = f"{self.BASE_URL}/details/{vod_id}"
            html = self._get_html(url)
            if not html:
                return {"list": []}

            soup = BeautifulSoup(html, 'html.parser')

            title = ''
            title_tag = soup.find('h1')
            if title_tag:
                title = title_tag.get_text(strip=True)

            poster = ''
            img_box = soup.find('div', class_='img-box')
            if img_box:
                poster = img_box.get('data', '')
                if not poster:
                    style = img_box.get('style', '')
                    bg_match = re.search(r'background-image:\s*url\(([^)]+)\)', style)
                    if bg_match:
                        poster = bg_match.group(1).strip()
                        poster = poster.strip('"\'')
                poster = self._fix_pic(poster)

            content = ''
            desc_div = soup.find('div', class_='player-desc')
            if desc_div:
                content = desc_div.get_text(strip=True)

            play_from_list, play_url_list = self._parse_episodes(html, vod_id)

            vod_item = {
                "vod_id": vod_id,
                "vod_name": title or f"动漫{vod_id}",
                "vod_pic": poster,
                "type_name": "动漫",
                "vod_year": "",
                "vod_area": "",
                "vod_remarks": "",
                "vod_actor": "",
                "vod_director": "",
                "vod_content": content or "暂无简介",
                "vod_play_from": "$$$".join(play_from_list) if play_from_list else "默认线路",
                "vod_play_url": "$$$".join(play_url_list) if play_url_list else "",
            }

            return {"list": [vod_item]}
        except Exception as e:
            logger.error(f"获取详情失败: {e}")
            return {"list": []}

    def _parse_episodes(self, html, vod_id):
        play_from_list = []
        play_url_list = []

        # 方法1: 解析 episodesData
        pattern = r'const\s+episodesData\s*=\s*({[^;]+});'
        match = re.search(pattern, html, re.DOTALL)
        if match:
            try:
                json_str = match.group(1)
                json_str = re.sub(r'//.*?$', '', json_str, flags=re.MULTILINE)
                json_str = re.sub(r'(\w+):', r'"\1":', json_str)
                json_str = re.sub(r',\s*}', '}', json_str)
                json_str = re.sub(r',\s*]', ']', json_str)
                episodes_data = json.loads(json_str)

                for line_name, episodes in episodes_data.items():
                    if not episodes:
                        continue
                    urls = []
                    for ep in episodes:
                        path = ep.get('path', '')
                        name = ep.get('name', '')
                        if path:
                            full_url = self.BASE_URL + path
                            urls.append(f"{name}${full_url}")
                    if urls:
                        urls.sort(key=lambda x: self._extract_episode_num(x))
                        play_from_list.append(line_name)
                        play_url_list.append("#".join(urls))
            except Exception as e:
                logger.error(f"解析episodesData失败: {e}")

        # 方法2: DOM 提取
        if not play_from_list:
            soup = BeautifulSoup(html, 'html.parser')
            playlist_div = soup.find('div', id='playlist')
            if playlist_div:
                links = playlist_div.find_all('a')
                if links:
                    urls = []
                    for link in links:
                        href = link.get('href', '')
                        text = link.get_text(strip=True)
                        if href and text:
                            full_url = self.BASE_URL + href if href.startswith('/') else href
                            urls.append(f"{text}${full_url}")
                    if urls:
                        urls.sort(key=lambda x: self._extract_episode_num(x))
                        play_from_list.append("默认线路")
                        play_url_list.append("#".join(urls))

        # 方法3: 正则提取
        if not play_from_list:
            pattern = r'href=["\'](/player/' + vod_id + r'/\d+)["\'][^>]*>([^<]+)</a>'
            matches = re.findall(pattern, html)
            if matches:
                urls = []
                seen = set()
                for path, name in matches:
                    if path not in seen:
                        seen.add(path)
                        full_url = self.BASE_URL + path
                        urls.append(f"{name}${full_url}")
                if urls:
                    urls.sort(key=lambda x: self._extract_episode_num(x))
                    play_from_list.append("默认线路")
                    play_url_list.append("#".join(urls))

        return play_from_list, play_url_list

    def _extract_episode_num(self, url_str):
        match = re.search(r'第(\d+)集', url_str)
        if match:
            return int(match.group(1))
        match = re.search(r'/(\d+)\$', url_str)
        if match:
            return int(match.group(1))
        match = re.search(r'^(\d+)\$', url_str)
        if match:
            return int(match.group(1))
        return 0

    # ==================== 播放 ====================
    def playerContent(self, flag, id, vipFlags):
        try:
            play_url = urllib.parse.unquote(id) if id else ''

            if '/player/' in play_url or '/play/' in play_url:
                resp = self.session.get(play_url, timeout=15)
                if resp and resp.status_code == 200:
                    html = resp.text

                    pattern = r'initDplayer\s*\(\s*["\']([^"\']+\.m3u8[^"\']*)["\']'
                    match = re.search(pattern, html)
                    if match:
                        video_url = match.group(1)
                        return {
                            "parse": 0,
                            "playUrl": "",
                            "url": video_url,
                            "header": json.dumps({
                                "User-Agent": self.HEADERS["User-Agent"],
                                "Referer": self.BASE_URL + "/",
                            }),
                        }

                    m3u8_match = re.search(r'(https?://[^\s"\'<>]+\.m3u8[^\s"\'<>]*)', html)
                    if m3u8_match:
                        return {
                            "parse": 0,
                            "playUrl": "",
                            "url": m3u8_match.group(1),
                            "header": json.dumps({
                                "User-Agent": self.HEADERS["User-Agent"],
                                "Referer": self.BASE_URL + "/",
                            }),
                        }

                    iframe_match = re.search(r'<iframe[^>]*src=["\']([^"\']+)["\']', html)
                    if iframe_match:
                        iframe_url = iframe_match.group(1)
                        if iframe_url.startswith('//'):
                            iframe_url = 'https:' + iframe_url
                        return {
                            "parse": 1,
                            "playUrl": "",
                            "url": iframe_url,
                            "header": json.dumps({
                                "User-Agent": self.HEADERS["User-Agent"],
                                "Referer": self.BASE_URL + "/",
                            }),
                        }

            return {
                "parse": 0,
                "playUrl": "",
                "url": play_url,
                "header": json.dumps({
                    "User-Agent": self.HEADERS["User-Agent"],
                    "Referer": self.BASE_URL + "/",
                }),
            }
        except Exception as e:
            logger.error(f"解析播放失败: {e}")
            return {"parse": 0, "playUrl": "", "url": ""}

    # ==================== 搜索 ====================
    def searchContent(self, key, quick, pg="1"):
        try:
            page = int(pg) if pg else 1
            encoded_key = urllib.parse.quote(key)

            url = f"{self.BASE_URL}/data/search"
            data = self._get_json(url, params={"kw": key, "page": page})

            if data and isinstance(data, list):
                videos = []
                for item in data:
                    parsed = self._parse_api_item(item)
                    if parsed:
                        videos.append(parsed)
                return {
                    "list": videos,
                    "page": page,
                    "pagecount": 1,
                    "limit": len(videos),
                    "total": len(videos),
                }

            # 降级到 HTML
            html_url = f"{self.BASE_URL}/search?kw={encoded_key}&page={page}"
            html = self._get_html(html_url)
            if html:
                videos = self._parse_video_list_html(html)
                return {
                    "list": videos,
                    "page": page,
                    "pagecount": 1,
                    "limit": len(videos),
                    "total": len(videos),
                }
            return {"list": [], "page": page, "pagecount": 1, "limit": 20, "total": 0}
        except Exception as e:
            logger.error(f"搜索失败: {e}")
            return {"list": [], "page": 1, "pagecount": 1, "limit": 20, "total": 0}

    def isVideoFormat(self, url):
        video_formats = ['.m3u8', '.mp4', '.ts', '.flv', '.avi', '.mkv']
        return any(url.lower().endswith(fmt) for fmt in video_formats)

    def manualVideoCheck(self):
        pass

    def destroy(self):
        pass

    def localProxy(self, params):
        pass


if __name__ == "__main__":
    spider = Spider()
    print("测试“大家在看”分类:")
    watched = spider.categoryContent("watched", 1, {}, {})
    print(f"获取到 {len(watched.get('list', []))} 条数据")
    for item in watched['list'][:5]:
        print(f"  - {item['vod_name']} ({item['vod_remarks']})")
