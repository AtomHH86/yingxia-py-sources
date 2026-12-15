# 映匣 / TVBox 源合集

按功能分类的源，每个目录一条订阅地址。GitHub Pages 托管，不需要 Cloudflare。

## 订阅地址

| 分类 | 目录 | 订阅 | 内容 |
| --- | --- | --- | --- |
| 成人 AV | `sup/` | `https://atomhh86.github.io/yingxia-sources/sup/tvbox.json` | SupJAV、MissAV、AVJB18、InsAV |
| 影视 | `movie/` | `https://atomhh86.github.io/yingxia-sources/movie/tvbox.json` | 全站聚合 ×2、茶杯狐、暴风、蝴蝶影院、4K-AV、YouTube、动漫五站 |
| 音乐 | `music/` | `https://atomhh86.github.io/yingxia-sources/music/tvbox.json` | 全网音乐、明明音乐、Spotify |
| 短剧 | `drama/` | `https://atomhh86.github.io/yingxia-sources/drama/tvbox.json` | 红果 ×2、短剧聚合八合一、黑桃短剧 |
| 网盘 | `netdisk/` | `https://atomhh86.github.io/yingxia-sources/netdisk/tvbox.json` | 玩偶（夸克 / 115） |
| 小说 | `novel/` | `https://atomhh86.github.io/yingxia-sources/novel/tvbox.json` | 暂无 |
| 漫画 | `comic/` | `https://atomhh86.github.io/yingxia-sources/comic/tvbox.json` | 暂无 |
| 其他 | `misc/` | `https://atomhh86.github.io/yingxia-sources/misc/tvbox.json` | 直播电视 92 台、CCTV 全频道、字幕源 |

备用（不依赖 Pages）：把域名换成

```
https://raw.githubusercontent.com/AtomHH86/yingxia-sources/main/<分类>/tvbox.json
```

## 单独的两条

- 猫源包 CatPawOpen（影视聚合，本身是一条订阅）：`movie/catpaw/index.js.md5`
- 字幕源（不是点播源，在 设置 › 字幕 › 字幕来源 里填 URL）：`misc/subhd.js`、`misc/thunder-sub.js`

## 目录约定

```
yingxia-sources/
├── sup/      movie/    music/   drama/
├── netdisk/  novel/    comic/   misc/
└── docs/
```

每个分类目录里：`tvbox.json`（订阅入口）+ ASCII 文件名的源文件 + `说明.txt`。
文件名一律 ASCII，中文名放在 json 的 `name` 里，避免 CDN 上空格和括号被重写。

## 已知限制

- `.yxjs` / `.yxpy` 是加密脚本，只有映匣 App 能解密，命令行自检会直接报错，属正常。
- `netdisk/wanou.js` 要夸克或 115 Cookie；`movie/youtube.py` 要先在源里登录 YouTube。
- 命令行自检受出口地区影响：这批源多是国内 CDN，境外出口与机房 IP 都会被按地区拒绝或限速。
- 藏了成人内容的源只在 `sup/`，其它分类不含。

## 维护

源文件放本机 `tvbox/源/`，重新生成并推送：

```sh
tvbox/tools/sync-sources.sh
```

生成逻辑在 `tools/build-sources.py`，新增源按 `ENTRIES` 登记一行即可；
没登记的新 py 会被临时放进 `movie/` 并给出提醒。
