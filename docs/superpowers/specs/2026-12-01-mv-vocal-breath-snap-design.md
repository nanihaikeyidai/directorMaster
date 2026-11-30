# 2026-12-01 MV 超长人声切段贴近呼吸点

## 背景

`planVocalCoverageSegments` 已能把 ≥2 秒无人声区做成远景闭口段，并把短于 2 秒的空隙并入相邻人声段。但一段连续人声（人声图里中间没有空隙，或能量 hops 一直被标成 vocal）超过 15 秒时，仍按上限在 15.000 / 30.000 处硬切。用户规则是：切点只落在乐句/句尾、呼吸或人声空白处，禁止按固定秒数硬切。卡米拉人声图里 81.73–139.94s（约 58 秒）就会被切成整 15 秒块。11/29 笔记把「超长连续人声在 15s 上限内尽量落在更靠近呼吸点的位置」列为后续项。本夜补这一块。无新曲风。

## 目标

在不超过 `maxSegmentSec`（默认 15）的前提下，超长人声段优先切在附近的呼吸点（能量谷或显式呼吸时间戳），而不是固定秒数。没有可用呼吸点时，才回退硬切并仍标记 `max-duration`。不传呼吸点或 hops 时，行为与 11/29 规划器完全一致。

## 行为

1. `findBreathPoints(hops, opts)`：从能量 hops 里找出可切的呼吸点。
   - 默认 `hopSec = 0.25`，`minProminenceDb = 6`。
   - 能量取 `rmsDb` 与 `midDb` 中有限值的较大者（更能代表人声中频是否落下）。
   - 连续一段相对两侧更安静、落差达到 `minProminenceDb` 的 hop 视为一次呼吸；切点取这段安静 hops 的结束时刻（呼吸之后）。
   - 短于 `minInstrumentalSec`（默认 2）的非人声空隙，也把它的结束时刻收成呼吸点。
   - 返回升序、去重、保留 3 位小数的时间戳数组。核心库不引入 `node:`。
2. `planVocalCoverageSegments` 增补可选 `breathPoints`、`hops`、`hopSec`、`minProminenceDb`、`minSnapSec`（默认 4：第一段人声至少保留 4 秒才允许贴呼吸点，避免在句头切开）。
   - 若未传 `breathPoints` 但传了 `hops`，内部调用 `findBreathPoints`。
   - 当一段连续人声超过上限、需要切开时：在 `(packStart + minSnapSec, packStart + maxSegmentSec]` 内取**最靠近上限的**呼吸点（也就是窗口内最晚的点），`cutReason: "breath-snap"`。
   - 窗口内没有呼吸点 → 仍在上限硬切，`cutReason: "max-duration"`。
   - 切完后的残余短于 `MIN_SEGMENT_SEC`（0.25）时，沿用现有逻辑并入前一段。
   - 不传呼吸信息时，卡米拉夹具与「40 秒纯人声硬切 15/30」的既有断言不变。
3. CLI `mv-vocal-plan --hops-json` 把 hops 传给规划器（不只收成 regions），以便自动贴呼吸点。`mv-cut` 在走 `--vocal-map` 且同时提供 `--hops-json` 时同样传入 hops。
4. `PlannedVocalSegment.cutReason` 增加 `"breath-snap"`。

## 非目标

- 不改 2 秒伴奏门槛，不把短呼吸空隙拆成独立远景段。
- 不做口型开合视觉检测，不抽帧，不改计费预检。
- 不把民谣模板升到 v5。
- 不在积分不足时提交云端试片。

## 验收

见 `docs/superpowers/plans/2026-12-01-mv-vocal-breath-snap.md`。`npm test` 全绿，含扩展后的 `test-mv-vocal-coverage`。无呼吸点时卡米拉 18 段规划不变；有呼吸点或 hops 时，超长人声切点落在 15 秒窗口内最晚的可用呼吸点。
