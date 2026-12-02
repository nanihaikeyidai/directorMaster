# 2026-12-03 MV 成片自动抽帧与开口估计

## 背景

2026-12-02 的闭口 QC 已能在调用方注入 `mouthOpenRatio` / `mouthClosed` 后，把「伴奏段还在做演唱口型」判为不合格。但实际成片仍要人工提供嘴巴指标；迭代笔记写明「自动抽帧+开口估计仍未做」，因此还不能对 12/01 十八段成片的前奏/间奏/尾奏做可重复抽检。

本夜只补这一块。不新开曲风，不把 QC 硬接到 `mv-lipsync-finalize` 或 MV 页，不提交付费任务。

## 目标

从成片像素估计嘴巴开合，并把结果接到既有 `planLipsyncQc`。核心估计库只吃已解码的 RGBA，不引入 `node:`、不跑 ffmpeg。CLI 可用 ffmpeg 按固定帧率抽帧后自动估计。

## 行为

1. `estimateMouthFromRgba({ width, height, data })`：
   - `data` 为 RGBA（`Uint8Array` / `Uint8ClampedArray` / `Buffer`），长度至少 `width * height * 4`。
   - 宽高无效或像素不足：`known: false`，不给 `mouthOpenRatio`，reason 写明像素无效。
   - 用 RGB+YCbCr 肤色规则找最大连通肤色块作为人脸；人脸高度小于 24 像素或面积过小则视为未找到脸：`known: false`。
   - 在人脸下部中央（高度约 60%–92%、宽度约 25%–75%）统计「非肤色且亮度明显低于脸部肤色中位」的暗行；最长连续暗行高度为口腔高度 `cavityHeight`。
   - `mouthOpenRatio = clamp(cavityHeight / (faceHeight * MOUTH_FULL_OPEN_FACE_RATIO), 0, 1)`，其中 `MOUTH_FULL_OPEN_FACE_RATIO = 0.2`（口腔高度达到脸高 20% 视为完全开口 1.0）。完全没有暗行时比值为 0。
   - `mouthClosed` / `mouthOpen` 按既有 `DEFAULT_LIPSYNC_QC_MOUTH_OPEN_RATIO_MAX`（0.25）切分：比值 ≤ 0.25 为闭口。
   - 同时返回 `faceHeightRatio = faceHeight / imageHeight`、`faceBox` 与 `signals`。路径/文件名不得作为开口或近脸证据。

2. `planLipsyncQcFromRgbaFrames({ frames, purpose, ...qcOptions })`：对每帧调用估计器，把 `mouthOpenRatio` / `mouthClosed` / `mouthOpen` / `faceHeightRatio` 交给 `planLipsyncQc`。伴奏段在估计出足够嘴巴指标后，可因 `OPEN_MOUTH_ON_INSTRUMENTAL` 失败；人声段仍只按近脸覆盖判定，不因开口失败。

3. `parsePpmSequence(buffer)`：解析一个或多个串联的二进制 P6 PPM，返回 `{ width, height, data }[]`（RGBA，A=255）。用于测试与 ffmpeg `image2pipe` 输出。

4. `extractVideoRgbaFrames(videoPath, { fps, ss, duration, execFile, ffmpeg, ffprobe, maxWidth })`（`lib/mv-lipsync-qc-extract.mjs`，仅 CLI/测试导入）：
   - 用注入的 `execFile` 调 ffprobe 取宽高，再按 `fps`（默认 1）抽成 PPM 管道；默认把宽度限制到 `maxWidth=480` 以加快估计。
   - 可选 `ss` / `duration` 截取时间窗。
   - 解析后返回带 `tSec` 的 RGBA 帧。缺视频路径或工具失败时抛错。
   - 本文件可以使用 `node:child_process` 作为默认 `execFile`，核心估计库不得引用本文件。

5. CLI `mv-lipsync-qc` 在现有 `--frames-json` 之外增加：
   - `--video <file>`：抽帧并估计后再跑 QC。与 `--frames-json` 互斥，必须提供其中之一。
   - `--fps <n>`（默认 1）、`--ss <sec>`、`--duration <sec>`
   - 既有 `--purpose` / `--min-closed-ratio` / `--require-mouth` / `--json` 等开关不变。


实现时补上这些收紧，避免把身体或道具当成脸：

- 最大肤色块若更像全身，则在块的上部再切出紧凑头框（颈缩或约 1.25 倍头宽）；切不出头框则 `known: false`。无头的胸腹/吉他特写不得把音孔判成开口。
- 肤色规则要求 `R-G >= 30`，以免沙滩等高亮偏黄区域吞掉人脸。
- `mouthOpenRatio` 的分母为 `max(12, faceHeight * 0.2)`，避免小人脸上 2–3 像素唇缝被抬成开口。

## 非目标

- 不引入 OpenCV、MediaPipe 或新 npm 依赖。
- 不把闭口 QC 硬接到 finalize 或 MV 页导出。
- 不改 `assessOutputFrameMouth` 的阈值语义，不改切段规划器。
- 不在积分不足时自动提交云端试片。

## 验收

见对应 plan 中的测试断言：合成闭口肖像比值 ≤ 0.25 且 `known`；合成开口肖像比值 > 0.25；无脸/坏像素为未知；纯肤色脸比值为 0（闭口）；`planLipsyncQcFromRgbaFrames` 对开口伴奏帧失败、对人声开口近脸通过；`parsePpmSequence` 往返一致；CLI `--video` 对合成短片给出与库一致的判定；既有 `test-mv-lipsync-qc` 保持绿色；估计库无 `node:`；`npm test` 全绿。
