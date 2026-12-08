# 2026-12-09 MV vocal-plan 呼吸吸附 CLI 与短尾合并

## 背景

12/01 已在 `planVocalCoverageSegments` 落地 breath-snap：传入 hops 后，超长人声在 15s 上限内贴到最晚呼吸点。`mv-cut --vocal-map --hops-json` 已正确把 hops 传给规划器。

但 `mv-vocal-plan` 在同时给 `--map` 与 `--hops-json` 时只读 map、**丢弃 hops**，导致卡米拉 81.73–139.94s 等超长人声仍显示 `max-duration` 硬切。本夜用真实 hops 复跑：库内传入 hops 时切点变为 breath-snap（如 96.25 / 111 / 121 / 135.75），而同一份输入的 CLI 仍输出硬切——这是阻塞「用卡米拉真实 hops 重跑 breath-snap」的 CLI 缺口。

另外 breath-snap 后偶发短于 2 秒的人声残段（卡米拉尾段约 213.75–214.92 = 1.17s），不适合作独立口型生成任务。

## 目标

1. `mv-vocal-plan --map <vocal-map> --hops-json <hops>` 与 `mv-cut` 一样把 hops 交给规划器，从而启用 breath-snap。
2. 规划结束后合并过短的人声段（默认 `minUsableVocalSec = 2`），避免 1s 级残段单独出片。
3. 用卡米拉真实 hops 写出可复用的 breath-snap 规划结果示例，供整首重跑。

## 行为

### A. CLI 同时传 map + hops

`mvVocalPlan()`：
- 仍要求至少 `--map` 或 `--hops-json` 之一。
- 若有 `--map`：用 `regionsFromVocalMap` 填 `regions` / `durationSec`（与现网一致）。
- 若同时有 `--hops-json`：解析 hops 数组写入 `input.hops`（及可选 `hopSec`），**即使已有 map 也不丢弃**。
- 仅 `--hops-json`：行为不变（`regionsFromEnergyHops` + hops）。

### B. 短人声尾合并（库）

在 `planVocalCoverageSegments` 建完 `segments` 之后、生成 `cuts` 之前：

1. 新增 `DEFAULT_MIN_USABLE_VOCAL_SEC = 2`；输入 `minUsableVocalSec` 非法或 `<= 0` 时回落默认；`0` 表示关闭合并。
2. 从左到右扫描：若当前段 `kind === 'vocal'` 且 `duration < minUsableVocalSec`：
   - 优先并入**前一段**（若前一段也是 vocal）：扩展前段 `end`/`duration`，删除当前段；前段 `cutReason` 保持不变。
   - 否则并入**后一段**（若后一段是 vocal）：把后段 `start` 提前到当前 `start`，重算 duration，删除当前段。
   - 两边都不是 vocal：保留（例如夹在两个 instrumental 之间的短人声；本夜不改 instrumental 规则）。
3. 伴奏/instrumental 短段（如 3.22s 间奏）**不**走本规则。
4. 并入前一段时，结果时长可能略超过 `maxSegmentSec`（超出量通常 < `minUsableVocalSec`）。这是有意的：1s 级独立口型任务更差；需要硬上限时用 `--min-usable-vocal 0`。
5. 合并后重算 `cuts` / `notes` / `index`。
6. CLI 增加 `--min-usable-vocal`（秒）；省略则用默认 2；显式 `0` 关闭。

### C. 示例与验收数据

- 新增 `examples/mv-vocal-breath-snap-camilla-plan.json`：对卡米拉 vocal-map + 真实 hops、默认参数跑出的规划摘要（segments 的 start/end/duration/kind/cutReason，不含大 media）。
- 测试覆盖：
  - CLI `--map` + `--hops-json` → 卡米拉 81.73 起不再连续三个 `max-duration`，出现 `breath-snap`。
  - 仅 `--map` 仍为 18 段硬切计划（回归）。
  - 合成：breath-snap 后留下 `<2s` 人声残段时被并入前一段；`minUsableVocalSec: 0` 时保留残段。

## 非目标

- 不改 `findBreathPoints` / breath-snap 选点公式。
- 不改 hops-only 的 `regionsFromEnergyHops` 阈值（卡米拉整曲 hops-only 仍会碎，需继续用官方 vocal-map）。
- 不合并 open PR；不在积分不足时烧 RunningHub。
- 不启动梅林 Comfy（本夜 :8188/:8191 均 down；不碰 Spark）。

## 验收

- `mv-vocal-plan --map examples/mv-vocal-map-camilla.json --hops-json <真实hops>` 对 81.73–140 区间至少有一段 `cutReason === 'breath-snap'`。
- 同 map 不带 hops：仍 18 段，含 `max-duration`。
- 残段 `1.17s` vocal 在默认 `minUsableVocalSec=2` 下被并入前一段，最终无 `duration < 2` 的 vocal 段（除非夹在两个 instrumental 之间无法合并）。
- `npm test` 全绿；库 `mv-vocal-coverage.mjs` 不引入新的 `node:` 依赖。
