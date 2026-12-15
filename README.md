# 映匣 / TVBox 源合集

按功能分类的源，每个目录一条订阅地址。GitHub Pages 托管，不需要 Cloudflare。

## 订阅地址（点播 / 直播）

| 分类 | 目录 | 订阅 | 内容 |
| --- | --- | --- | --- |
| 成人 AV | `sup/` | `https://atomhh86.github.io/yingxia-sources/sup/tvbox.json` | SupJAV、MissAV、MissAV18、AVJB18、InsAV、黑桃短剧（疑似成人优先） |
| 影视 | `movie/` | `https://atomhh86.github.io/yingxia-sources/movie/tvbox.json` | 全站聚合 ×2、茶杯狐、暴风、蝴蝶影院、4K-AV、YouTube、动漫五站 |
| 短剧 | `drama/` | `https://atomhh86.github.io/yingxia-sources/drama/tvbox.json` | 红果 ×2、短剧聚合八合一 |
| 音乐 | `music/` | `https://atomhh86.github.io/yingxia-sources/music/tvbox.json` | 全网音乐、明明音乐、Spotify |
| 网盘 | `netdisk/` | `https://atomhh86.github.io/yingxia-sources/netdisk/tvbox.json` | 玩偶（夸克 / 115） |
| 直播 | `live/` | `https://atomhh86.github.io/yingxia-sources/live/tvbox.json` | 直播电视 92 台 + CCTV 全频道仓 |
| 小说 | `novel/` | `https://atomhh86.github.io/yingxia-sources/novel/tvbox.json` | 暂无 |
| 漫画 | `comic/` | `https://atomhh86.github.io/yingxia-sources/comic/tvbox.json` | 暂无 |
| 弹幕 | `danmaku/` | `https://atomhh86.github.io/yingxia-sources/danmaku/tvbox.json` | 弹幕接口（暂未收集，占位） |
| 其他 | `misc/` | `https://atomhh86.github.io/yingxia-sources/misc/tvbox.json` | 其他 |

备用（不依赖 Pages）：把域名换成

```
https://raw.githubusercontent.com/AtomHH86/yingxia-sources/main/<分类>/tvbox.json
```

## 功能组件（不是点播订阅，按说明单独添加）

| 组件 | 目录 | 可直接使用的地址 | 添加位置 |
| --- | --- | --- | --- |
| CatPaw 猫源包 | `catpaw/` | `https://atomhh86.github.io/yingxia-sources/catpaw/index.js.md5` | 订阅管理里新增这一条 |
| SubHD 字幕 | `subtitle/` | `https://atomhh86.github.io/yingxia-sources/subtitle/subhd.js` | 设置 › 字幕 › 字幕来源 |
| 迅雷字幕 | `subtitle/` | `https://atomhh86.github.io/yingxia-sources/subtitle/thunder-sub.js` | 设置 › 字幕 › 字幕来源 |
| 弹幕接口 | `danmaku/` | 暂无文件，拿到弹幕 js 后放这里 | 设置 › 播放 › 弹幕接口 |

直播有两份互相独立的内容：`live/tvbox.json` 挂原 `live.m3u`（约 92 台）；`live/cctv/` 是央视全频道专包，自带两个站点和 319 台列表，需另加订阅 `live/cctv/subscription.json`。

## 分类规则

- **成人优先**：只要源疑似成人 / 擦边内容（哪怕形态是短剧、动漫、聚合），一律先归 `sup/`，不再按短剧等形态分到其它目录。
- 黑桃短剧因此放在 `sup/`。
- 直播、字幕、弹幕、CatPaw 这类不是「点播站点合集」的，各自独立目录，不混进影视 json。

## 目录约定

```
yingxia-sources/
├── sup/  movie/  drama/  music/  netdisk/
├── live/ novel/  comic/  danmaku/ misc/
├── catpaw/  subtitle/  docs/
└── README.md
```

每个分类目录里：`tvbox.json`（订阅入口）+ ASCII 文件名的源文件 + `说明.txt`。
文件名一律 ASCII，中文名放在 json 的 `name` 里，避免 CDN 上空格和括号被重写。

## 已知限制

- `.yxjs` / `.yxpy` 是加密脚本，只有映匣 App 能解密，命令行自检会直接报错，属正常。
- `netdisk/wanou.js` 要夸克或 115 Cookie；`movie/youtube.py` 要先在源里登录 YouTube。
- 命令行自检受出口地区影响：这批源多是国内 CDN，境外出口与机房 IP 都会被按地区拒绝或限速。

## 维护

源文件放本机 `tvbox/源/`（新 py 丢 `源/py/`），重新生成并推送：

```sh
tvbox/tools/sync-sources.sh
```

生成逻辑在 `tools/build-sources.py`，新增源按 `ENTRIES` 登记一行即可；
没登记的新 py 会被临时放进 `movie/` 并给出提醒。
