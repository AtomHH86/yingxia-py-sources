# 映匣 / TVBox 源合集

GitHub Pages 托管的分类源，不需要 Cloudflare。每个分类目录一条 `tvbox.json` 订阅。
手机端导航首页（可一键唤起映匣导入）：<https://atomhh86.github.io/yingxia-sources/>

## 目录

1. [订阅地址](#一订阅地址)
   - [点播订阅](#11-点播订阅)
   - [直播订阅](#12-直播订阅)
2. [功能组件](#二功能组件)
3. [分类规则](#三分类规则)
4. [目录结构](#四目录结构)
5. [已知限制](#五已知限制)
6. [自动检测与隐藏](#六自动检测与隐藏)
7. [维护更新](#七维护更新)

---

## 一、订阅地址

### 1.1 点播订阅

在 映匣 › 设置 › 订阅 › 新增 中粘贴对应地址。

| 分类 | 订阅地址 | 内容 |
| --- | --- | --- |
| Sup | `https://atomhh86.github.io/yingxia-sources/sup/tvbox.json` | SupJAV、MissAV、MissAV18、AVJB18、InsAV、黑桃短剧、半糖直播18、9Sex、aman漫画，另含成人 IPTV 列表 |
| 影视 | `https://atomhh86.github.io/yingxia-sources/movie/tvbox.json` | 全站聚合 ×2、茶杯狐、暴风、蝴蝶影院、4K-AV、如意资源 |
| 动漫 | `https://atomhh86.github.io/yingxia-sources/anime/tvbox.json` | 稀饭、樱花、MX、MuteFun、哈密瓜、爱站动漫 |
| 短剧 | `https://atomhh86.github.io/yingxia-sources/drama/tvbox.json` | 红果4K、红果弹幕版、短剧聚合八合一 |
| 音乐 | `https://atomhh86.github.io/yingxia-sources/music/tvbox.json` | 全网音乐、明明音乐、Spotify、网易云、酷狗、酷我、咪咕、聚合音乐 |
| 网盘 | `https://atomhh86.github.io/yingxia-sources/netdisk/tvbox.json` | 玩偶（夸克 / 115） |
| 小说 | `https://atomhh86.github.io/yingxia-sources/novel/tvbox.json` | 275听书、易听书（有声书） |
| 漫画 | `https://atomhh86.github.io/yingxia-sources/comic/tvbox.json` | 暂无，保留分类 |
| 其他 | `https://atomhh86.github.io/yingxia-sources/misc/tvbox.json` | YouTube |

### 1.2 直播订阅

| 分类 | 订阅地址 | 内容 |
| --- | --- | --- |
| 直播 | `https://atomhh86.github.io/yingxia-sources/live/tvbox.json` | 已合并：原 m3u 列表（约 92 台）+ 央视全频道 / 央视4K 站点 + 央视 lives 列表（319 台），只需订阅这一条 |

> Sup 分类另含成人 IPTV m3u 直播表；按成人优先规则不并入通用直播订阅。

> 备用地址（不走 Pages，直接取仓库原文）：
> `https://raw.githubusercontent.com/AtomHH86/yingxia-sources/main/<分类>/tvbox.json`

**添加时显示 `atomhh86.github.io` 怎么办？**
在添加页的「名称（可选）」里手填中文名（如 `映匣影视`）即可；留空时映匣只会用域名和文件名当标题，不会读取 json 内部的 `name`。已添加的订阅可在订阅管理里改名。

---

## 二、功能组件

这些不是点播分类，不能统一当成影视 `tvbox.json` 订阅；按「添加位置」单独配置。

| 组件 | 目录 | 地址 / 文件 | 添加位置 |
| --- | --- | --- | --- |
| CatPaw 猫源包 | `catpaw/` | `https://atomhh86.github.io/yingxia-sources/catpaw/index.js.md5` | 订阅管理 › 新增订阅（CatPaw 合集，一条含多站） |
| SubHD 字幕 | `subtitle/` | `https://atomhh86.github.io/yingxia-sources/subtitle/subhd.js` | 设置 › 字幕 › 字幕来源 |
| 迅雷字幕 | `subtitle/` | `https://atomhh86.github.io/yingxia-sources/subtitle/thunder-sub.js` | 设置 › 字幕 › 字幕来源 |
| 弹幕接口 | `danmaku/` | 暂未收集到弹幕脚本，目录已预留 | 设置 › 播放 › 弹幕接口 |

---

## 三、分类规则

- **成人优先**：只要源疑似成人 / 擦边内容，哪怕形态是短剧、动漫或聚合，也一律先归 `sup/`，不按内容形态分到其它目录。黑桃短剧因此在 `sup/`。
- **形态分离**：字幕、弹幕、CatPaw 等不是「点播站点合集」的内容，各自独立目录；通用直播统一进 `live/tvbox.json`，不混进影视 json。
- **直播合并与例外**：通用 m3u 和央视包合并为 `live/tvbox.json`，央视包作为 `live/cctv/` 运行依赖存在，不再单独发订阅地址；成人直播 / 成人 IPTV 按成人优先规则留在 `sup/`。

## 四、目录结构

```
yingxia-sources/
├── sup/  movie/  anime/  drama/  music/  netdisk/  # 点播分类
├── novel/  comic/  misc/                    # 预留 / 其他
├── live/                                    # 直播（tvbox.json + live.m3u + cctv/）
├── catpaw/  subtitle/  danmaku/             # 功能组件与弹幕占位
├── docs/                                    # 使用说明原文
└── README.md
```

每个分类目录包含 `tvbox.json`（订阅入口）、ASCII 文件名的源文件和 `说明.txt`；
文件名一律 ASCII，中文名放在 json 的 `name` 字段，避免 CDN 对空格和括号编码后 404。

## 五、已知限制

- 点播目录发布的是 `.yxjs` / `.yxpy` 私有脚本，只有映匣 App 能解密运行；命令行不能执行加密产物，排障需修改本机 `源/` 明文后重新生成。
- `live/cctv/` 直播蜘蛛和 `subtitle/` 字幕脚本保持原格式，未做点播私有转换。
- `netdisk/wanou.yxjs` 需要夸克或 115 Cookie；`misc/youtube.yxpy` 需先在源内登录 YouTube。
- 命令行自检受出口地区影响：国内 CDN 可能对境外出口和机房 IP 返回 403 / 限速，不代表 iPhone 真机不可用。

## 六、自动检测与隐藏

每次更新先用 `yingxia check` 检测明文点播源：失败的源不写进对应 `tvbox.json`（文件仍保留在目录里），
下次更新检测通过会自动恢复显示。
- 私有脚本（`.yxjs` / `.yxpy`）命令行不能执行，不参与检测，始终显示。
- 需要 Cookie / 登录的源（如玩偶）命令行无法代测，始终显示。
- 检测走本机网络出口，可能受地区限制出现假失败；被隐藏的源可以在下次更新自动恢复，或临时用 `--skip-health` 沿用上次状态。

本次检测隐藏（10 个）：

| 分类 | 名称 | 失败阶段 | 原因 |
| --- | --- | --- | --- |
| Sup | SupJAV | media | media URL failed: avdb.stream27.com: ECONNRESET |
| Sup | MissAV18 | all-empty | home/category empty and search found nothing (searchable=1) |
| Sup | 9Sex | all-empty | home/category empty and search found nothing (searchable=1) |
| Sup | aman漫画 | home | home/category empty; upstream network request failed: PY_HTTP_FAILED aman3.org HTTPSConnectionPool(host='aman3.org', por |
| 影视 | 茶杯狐 | media | all 3 lines failed: 蝴蝶专线: media URL returned HTTP 404; 线路2: media URL returned HTTP 403; 相关推荐: media URL returned HTTP 4 |
| 影视 | 暴风资源18 | media | media URL returned HTTP 404 |
| 影视 | 4K-AV | home | home/category empty; upstream network request failed: PY_HTTP_FAILED 4k-av.com HTTPSConnectionPool(host='4k-av.com', por |
| 动漫 | 樱花动漫 | media | media URL returned HTTP 404 |
| 小说 | 275听书 | media | media URL failed: audio.xmcdn.com: UND_ERR_SOCKET |
| 小说 | 易听书 | home | home/category empty; upstream network request failed: PY_HTTP_FAILED www.yitingshu.com HTTPSConnectionPool(host='www.yit |

## 七、维护更新

新源放进本机 `tvbox/源/` 根目录或 `源/py/`，然后执行：

```sh
tvbox/tools/sync-sources.sh
```

脚本会调用 `tools/build-sources.py` 重新生成全部目录、提交并推送；
新分类需在 `CATS` / `ENTRIES` 登记，未登记的新 `.py` 会临时归入 `movie/` 并在终端提醒。
