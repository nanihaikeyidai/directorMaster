# 2026-12-04 MV 伴奏闭口占比按有指标帧计

## 背景

2026-12-02 的闭口 QC 把 `closedMouthRatio` 定义为 `closedMouthCount / frameCount`，未知帧不计为闭口，但仍留在分母里。2026-12-03 用 `mv-lipsync-qc --video` 抽检 12/01 SelfLift 十八段成片的前奏 0–7.010s 时：0–2s 三帧找到头框且判闭口，3–6s 四帧是无头吉他/手部特写（正确地 `known: false`，不把音孔当开口），窗口却因 3/7 < 0.8 被判 `OPEN_MOUTH_ON_INSTRUMENTAL`。目视这些有脸帧是闭口弹唱，不是开口演唱。分母含无脸演奏特写，会把本应通过的伴奏窗拉失败。

本夜只改这一条规则。不新开曲风，不把 QC 接到 finalize / MV 页，不提交付费任务。

## 目标

伴奏/无人声段的闭口占比只在「有嘴巴开合指标」的帧上计算：分母改为 `mouthKnownCount`。无脸的演奏特写或远景不计入分母，也不当作开口或闭口。

## 行为

1. `planLipsyncQc` 的 `closedMouthRatio`：
   - `mouthKnownCount > 0` 时为 `closedMouthCount / mouthKnownCount`。
   - `mouthKnownCount === 0`（无帧或全部未知）时为 0。
   - 报告仍带 `frameCount`、`closedMouthCount`、`mouthKnownCount`。人声路径不因开口失败，也不因本规则改变近脸覆盖判定（近脸占比分母仍是全部抽帧）。

2. 伴奏/无人声判定顺序不变：
   - `mouthKnownCount === 0`：未开 `requireMouthMetrics` 时 `mouthCheck: 'skipped'` 并通过（与 11/28、12/02 兼容）；开启后仍为 `MISSING_MOUTH_METRICS`。
   - `0 < mouthKnownCount < minFrames`：仍为 `MISSING_MOUTH_METRICS`（例如间奏 3 帧里只有 1 帧有指标）。
   - `mouthKnownCount >= minFrames` 且 `closedMouthRatio < minClosedMouthRatio`：`OPEN_MOUTH_ON_INSTRUMENTAL`。理由写 `closedMouthCount/mouthKnownCount`，并说明无指标帧不计入分母。
   - 否则通过。理由同样用有指标帧作分母。

3. CLI `mv-lipsync-qc` 文本输出的闭口行改用 `mouthKnownCount` 作分母；JSON 字段名不变，只是 `closedMouthRatio` 语义更新。`--min-closed-ratio` / `--require-mouth` 行为不变。

4. 库约束不变：`lib/mv-lipsync-qc.mjs` 不引入 `node:`，不跑 ffmpeg。

## 非目标

- 不改开口估计器、抽帧、切段规划器，不改 `DEFAULT_LIPSYNC_QC_MOUTH_OPEN_RATIO_MAX`。
- 不把 QC 硬接到 finalize 或 MV 页。
- 不在积分不足时自动提交云端试片。

## 验收

- 回归 12/03 前奏形态：3 帧闭口 + 4 帧无指标演奏特写，伴奏目的应通过，`closedMouthRatio === 1`，`code` 为空。
- 有指标帧里开口过多仍失败：1 帧闭口 + 3 帧开口 + 若干无指标帧，`OPEN_MOUTH_ON_INSTRUMENTAL`，占比按 1/4 计。
- 既有「全部帧都有指标」的 4/5 通过、2/5 失败、指标不足、全无指标跳过／`--require-mouth` 用例保持绿色。
- CLI JSON 对「闭口 + 无指标演奏特写」返回 `ok: true` 且占比为 1；文本闭口行分母为有指标帧数。
- `npm test` 全绿。
