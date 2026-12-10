# 趋势工作台方向变化 → 企业微信推送（轮询版）

## 先说结论

工作台本身不往外推消息，它的方向只算在浏览器里。所以接线办法不是改工作台，
而是**另起一个轮询脚本**，每 90 秒问一次工作台本机服务，拿同一套官方算法
算方向，变了才推。工作台不用重装、不用改代码，关了工作台轮询就空等，
不会乱推。

## 工作台监测代码在哪（查的官方源码 v2.0.0，和电脑上装的同一版）

| 东西 | 位置 |
|---|---|
| 自选监测轮询 | `work/chan-market/lib/watch-monitor.ts`：`createWatchMonitor()`，最多 12 个标的，每轮至少隔 60 秒，每轮每个标的调一次 `/api/candles`，算完调 `onSnapshot` 交出去；它自己**不判断方向变化**，注释写明去重/基线由调用方负责 |
| 监测界面（开关、表格） | `work/chan-market/components/watch-monitor.tsx` |
| 监测接进页面的地方 | `work/chan-market/app/page.tsx` 里的 `onWatchSnapshot`：非当前标的的快照交给 `observe`（预判记录）和 `observeDirection`（方向记分卡），只记新变化 |
| 方向字段 | `MarketForecast.direction`（`work/chan-market/lib/forecast-types.ts`）：只有 `long` / `short` / `neutral` 三种；`Analysis.bias`（`work/chan-market/lib/market-types.ts`）：`{long: %, short: %, label}`，多方/空方占比 |
| 方向怎么定的 | `work/chan-market/lib/forecast.ts` 的 `buildForecast()`：结构模式下多方占比 ≥60% 为 `long`，空方占比 ≥60% 为 `short`，其余 `neutral`；高周期不认同会把方向打回 `neutral`；历史不足 35 根已完成 K 线时方向不可用。`direction` 是预判方向，不是胜率 |
| 方向从哪算 | `work/chan-market/lib/chan.ts` 的 `analyze()`（缠论笔/线段/中枢）+ `buildForecast()`；自选监测每轮就是这么调的，参数是 `penMode:'new', skipCalibration:true, skipTradePlans:true`，还会用 `higher-from-primary.ts` 从本周期推高周期 |
| 本机服务 | `work/local-workbench/server.mjs`：只绑 `127.0.0.1`，默认端口 `43127`（启动器从 `build-info.json` 的 `port` 读），只读 GET；`/health` 看服务在不在，`/api/candles?market=crypto&symbol=BTCUSDT&interval=1h&limit=800` 拿 K 线；关掉工作台窗口 5 秒后服务自己停 |
| 打包要用的 Node | `runtime\node.exe`，版本 24.14.1（`work/local-workbench/fetch_runtime.py` 里定的），自带 TypeScript 类型擦除，不用装 npm、不用编译 |

## 为什么选轮询，不改工作台源码

- 改源码要重打包：官方构建要 Node 24 + npm + Python 3.11，`npm ci` 下几百 MB，
  2015 年的电脑 + 手机热点跑不动，改完的包以后官方一更新就被顶掉。
- 工作台不存方向到磁盘：方向记分卡存在浏览器 IndexedDB 里（`lib/direction-storage.ts`，
  库名 `trend-direction-scorecard-v1`），从磁盘读浏览器数据库又脆弱又容易读错。
- 轮询直接问本机服务拿 K 线，再跑**同一套官方算法**算方向，结果和屏幕上
  看到的一致；工作台原封不动，关了就停，最稳。

## 这个文件夹里的东西

| 文件 | 干嘛的 |
|---|---|
| `trend-watch-push.mjs` | 轮询脚本（我写的）：拉 K 线 → 算方向 → 变了才推 |
| `trend-watch-push.json` | 配置：标的、周期、轮询间隔、端口、推送脚本路径 |
| `trend-watch-push.ps1` | 启动脚本：用工作台自带的 Node 跑轮询 |
| `install-trend-watch-push.ps1` | 安装脚本：从官方仓库下载算方向要用的 15 个源码文件到 `vendor\` |
| `vendor-files.txt` | 下载的 15 个文件清单和地址 |
| `trend-watch-push-state.json` | 运行时自动生成：上次推过的方向（删掉就重新记基线） |
| `trend-watch-push.log` | 运行时自动生成：每轮的记录 |

没有 Secret、没有 Bot ID。推送走的还是电脑上已有的 `wecom_aibot_send.py`，
它读电脑本地的 `wecom-aibot-config.json`。

## 安装步骤（电脑上，一步一步来）

先把这个文件夹整个解压到**文档**里，得到 `文档\trend-watch-push\`。

**第 1 步：装 vendor 文件（下载官方源码文本）。**
在 `trend-watch-push` 文件夹里，空白处按住 Shift 点右键，点
“在此处打开 PowerShell 窗口”，打：

```
powershell -ExecutionPolicy Bypass -File install-trend-watch-push.ps1
```

等它显示“装好了”。这步从 GitHub 下 15 个 `.ts` 文本文件，要联网，
下不动就检查 VPN，再跑一次。

**第 2 步：试跑一轮（只看方向，不推送）。**
先把工作台像平时那样打开，再在同一个蓝窗口里打：

```
powershell -ExecutionPolicy Bypass -File trend-watch-push.ps1 -TestRound
```

看日志里每个标的的方向，和工作台屏幕上的多空方向对一下。
对得上就往下走，对不上先停，截图发我。

**第 3 步：正式跑。**
蓝窗口里打：

```
powershell -ExecutionPolicy Bypass -File trend-watch-push.ps1
```

方向一变就往群里推一条。关掉这个蓝窗口就停推；
工作台关了、电脑关了也停推，不会乱推。

## 改标的、改周期

打开 `trend-watch-push.json`（记事本就行）：

- `symbols`：要盯的标的，照着 `{"market":"crypto","symbol":"BTCUSDT"}` 的样子加，
  最多 12 个。`market` 只能是 `crypto` / `us` / `cn` / `commodity`。
  注意：这里填的标的和工作台界面里的自选是两套，改了界面自选不会自动同步，
  两边要手动对上。
- `interval`：周期，`1h` 是 1 小时，`4h` / `1d` 也行。
- `pollSeconds`：每轮至少隔多少秒，最少 60，默认 90。
- `workbenchPort`：工作台本机服务的端口，默认 43127。
  如果试跑一直说“服务没响应”，打开工作台文件夹里的 `build-info.json`，
  看里面的 `port` 是多少，改成那个数。
- `sendScript`：推送脚本的路径，一般不用改。

改完保存，重启轮询（关掉蓝窗口再跑第 3 步）。

## 方向变化怎么推

- 方向只有三种：偏多 / 偏空 / 中性。多方占比 ≥60% 是偏多，空方 ≥60% 是偏空，
  其余是中性；高周期不认同也会变回中性。
- 第一次跑只记基线，不推；之后方向变了才推一条，带现价和多方占比，
  比如“BTC/USDT 方向：偏空 → 偏多，现价 48998，1小时方向变化 · 多方 62%”。
- 同一方向一直不变就不推；推送失败会留在旧状态，下一轮再试，不会丢变化。
- 70% 是评分不是胜率，推送只说方向，不说买卖、不自动交易。

## 出问题看这里

- “工作台本机服务没响应”：工作台没开，或者刚关。先开工作台，
  再看轮询窗口里有没有恢复。工作台窗口关了 5 秒服务就停，这是正常的。
- “vendor 文件夹里缺官方源码文件”：第 1 步没跑完，重新跑安装脚本。
- 试跑方向和屏幕不一致：先确认 `trend-watch-push.json` 里的 `interval`
  和工作台当前周期一样；再确认版本号，工作台是 v2.0.0，vendor 也是 v2.0.0。
- 推送失败：先看日志最后一行；认证失败是 Bot ID / Secret 不对，
  846607 是群没激活（重新跑 listen、在群里 @ 一下机器人），
  连不上是网络/VPN问题。推送脚本本身已经测通过了。
- 蓝窗口里命令开头多打了一个字母（比如 `cpython`、`BOTpython`）：
  删掉多余的字母，只留 `python` / `powershell` 开头再回车。

## 还没验证的地方

- 轮询脚本在我这边只做了语法检查，没法在用户电脑上实跑：
  第一次试跑（第 2 步）就是验证，方向对得上、日志没报错才算通。
- `/api/candles` 返回的数据结构是按源码里 `MarketData` 的形状写的，
  如果装的工作台版本和 v2.0.0 有出入，试跑时会报“数据格式不对”，
  到时按实际返回的字段再改。
- 轮询算的方向和高周期 veto 逻辑和工作台完全一致的前提是 vendor 文件
  和已装的工作台是同一版（都是 v2.0.0）；以后工作台升级了，
  重新跑一次安装脚本下载新版 vendor 文件就行。
