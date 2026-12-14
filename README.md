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

| key | 显示名 | 文件 | 状态 |
| --- | --- | --- | --- |
| hongguo | 红果_4K融合版 | hongguo.py | ✅ 可播（MP4） |
| quanzhanhe | 全站聚合（优化版+全季连播） | quanzhanhe.py | ✅ 可播（HLS） |
| quanzhanqn | 全站聚合-全能版（壳子专属） | quanzhanqn.py | ✅ 可播（HLS） |
| hudie18 | 蝴蝶影院18 | hudie18.py | ✅ 可播（HLS） |
| baofeng18 | 暴风资源18 | baofeng18.py | ⚠️ 接口通，播放地址 404（站方 CDN） |
| chabeihu | 茶杯狐 | chabeihu.py | ⚠️ 详情通，播放地址 404（站方 CDN） |
| yingtan4k | 影探4K-自主ai融合优化版 | yingtan4k.py | ❌ CMS 域名全部 403 |
| bantang18 | 半糖直播18 | bantang18.py | ❌ 接口返回 code=0；IP 直连证书校验失败 |
| missav18 | MissAV18 | missav18.py | ❌ 站点 403 |
| 4kav | 4K-AV | 4kav.py | ❌ 域名 SSL 握手中断（当前网络不可达） |
| bantang18 | 半糖直播18 | bantang18.py | ⚠️ 0.3.0 起可出流（Mac FLV）；iPhone 上 media 403，时好时坏 |

判定标准：`yingxia check` 走完 home → detail → play → media，media 必须真取到视频字节 / HLS 播放列表。
「⚠️」是脚本三个阶段都正常、但站方给的播放地址本身失效；「❌」是更上游就断了。
这些失败都在站点侧，不是脚本或客户端问题，站点恢复后自动可用。

**别拿 App 订阅页的绿点当能播**：那个点只表示站点首页拉得到内容。
暴风资源18、茶杯狐在这里都是绿的，但每条线路的播放地址都是 404/403。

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