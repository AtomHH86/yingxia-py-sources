# 映匣 Python 源 · 订阅合集

一批 TVBox / 映匣 用的 Python 蜘蛛源，托管成一条订阅地址，iPhone / iPad / Apple TV / Mac 一次加全。

## 订阅地址

```
https://atomhh86.github.io/yingxia-py-sources/tvbox.json
```

备用（不需要 Pages，raw 也能当订阅）：

```
https://raw.githubusercontent.com/AtomHH86/yingxia-py-sources/main/tvbox.json
```

映匣 › 设置 › 新增订阅 › 粘贴地址。json 里的 `api` 都是 `./xxx.py` 相对路径，
所以只要 json 和 py 在同一层目录，换任何静态托管都能用。

## 当前包含

| key | 显示名 | 文件 | 真机播放 |
| --- | --- | --- | --- |
| hongguo | 红果_4K融合版 | hongguo.py | ✅ |
| quanzhanhe | 全站聚合（优化版+全季连播） | quanzhanhe.py | ✅ |
| quanzhanqn | 全站聚合-全能版（壳子专属） | quanzhanqn.py | ✅ |
| hudie18 | 蝴蝶影院18 | hudie18.py | ✅ |
| bantang18 | 半糖直播18 | bantang18.py | ✅ |
| baofeng18 | 暴风资源18 | baofeng18.py | ✅ |
| chabeihu | 茶杯狐 | chabeihu.py | ✅ |
| missav18 | MissAV18 | missav18.py | ✅ |
| 4kav | 4K-AV | 4kav.py | ✅ |
| yingtan4k | 影探4K-自主ai融合优化版 | yingtan4k.py | ❌ CMS 域名全部 403 |

设备端 9/10 可播（2026-12-15，iPhone，国内网络），唯一失效的是影探4K——它依赖的
`m.lyyytv.cn` 等 CMS 域名全部 403，跟设备无关。

**CLI 的 `check` 数字会骗人，注意出口地区。** 这批 py 的播放地址都是国内 CDN，
境外出口会被按地区拒绝（CDN 直接回 `403 The region has been denied.`），
在这台挂着代理的 Mac 上跑只有 3~5 条通过；换到国内出口的机器上，
茶杯狐、两个全站聚合、红果、蝴蝶影院18 就都过了。要在 CLI 上复现真机结论，
得用国内网络的机器跑 `yingxia check`，否则请以 App 里点开播放为准。

判定标准：`yingxia check` 走完 home → detail → play → media，media 必须真取到视频字节 / HLS 播放列表。
App 订阅页的绿点则只表示「站点首页拉得到内容」，比 check 宽松，别拿它当能播的证据。

## 更新方式

源文件统一放 `tvbox/源/py/`（本机收件夹），打包与上传由脚本完成：

```sh
tvbox/tools/sync-py-sources.sh
```

它会：把收件夹里的 `.py` 复制成 ASCII 文件名 → 生成 `tvbox.json` → 同步进本仓库 → 提交推送。
新增 py 只要丢进收件夹，之后跑一次脚本（或让我跑）。

## 说明

- py 均为第三方来源的公开蜘蛛，运行的是别人的代码；介意就别加。
- 只做托管与打包，不保证任何一条能长期可播——站点天天在变。
- 文件名一律 ASCII（`hongguo.py` 这种），避免空格/括号在 CDN 上被重写或 404；映匣里显示的仍是中文名。