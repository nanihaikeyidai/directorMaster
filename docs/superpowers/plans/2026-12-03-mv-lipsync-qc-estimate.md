# 成片自动抽帧与开口估计 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 从成片像素估计嘴巴开合，让 `planLipsyncQc` 不必再靠人工注入指标，即可抽检伴奏段是否还在做演唱口型。

**Architecture:** 新增浏览器安全的 `lib/mv-lipsync-qc-estimate.mjs`（RGBA → `mouthOpenRatio`，再交给既有 QC）。PPM 解析同库。ffmpeg 抽帧放在仅 CLI 使用的 `lib/mv-lipsync-qc-extract.mjs`。测试先红后绿，用合成肖像和短片，不提交真实成片。

**Tech Stack:** Node.js ESM，ffmpeg/ffprobe（仅抽帧路径），无新 npm 依赖。

## Global Constraints

- `lib/mv-lipsync-qc-estimate.mjs` 不引入 `node:`，不跑 ffmpeg。
- 不改 `DEFAULT_LIPSYNC_QC_MOUTH_OPEN_RATIO_MAX`（0.25）的语义。
- 文件名不得当作开口或近脸证据。
- 人声路径仍只按近脸覆盖判定，不因开口失败。
- 不提交密钥或大生成物。

---

### Task 1: 开口估计、PPM 解析与 CLI --video

**Files:**
- Create: `lib/mv-lipsync-qc-estimate.mjs`
- Create: `lib/mv-lipsync-qc-estimate.d.ts`
- Create: `lib/mv-lipsync-qc-extract.mjs`
- Create: `lib/mv-lipsync-qc-extract.d.ts`
- Create: `scripts/test-mv-lipsync-qc-estimate.mjs`
- Modify: `cli/director-master.mjs`（`mvLipsyncQc` 支持 `--video` / `--fps` / `--ss` / `--duration`）
- Modify: `package.json`（`npm test` 接入新测试）
- Create: `docs/superpowers/specs/2026-12-03-mv-lipsync-qc-estimate-design.md`
- Create: `docs/superpowers/plans/2026-12-03-mv-lipsync-qc-estimate.md`

**Interfaces:**
- Produces: `MOUTH_FULL_OPEN_FACE_RATIO = 0.2`
- Produces: `estimateMouthFromRgba({ width, height, data }) => { known, mouthOpenRatio, mouthClosed, mouthOpen, faceHeightRatio, faceBox, reason, signals }`
- Produces: `planLipsyncQcFromRgbaFrames({ frames, purpose, ... }) => LipsyncQcPlan`
- Produces: `parsePpmSequence(buffer) => { width, height, data }[]`
- Produces: `extractVideoRgbaFrames(videoPath, options) => { width, height, data, tSec }[]`

- [ ] **Step 1: Write the failing tests** in `scripts/test-mv-lipsync-qc-estimate.mjs`.
- [ ] **Step 2: Run** `node scripts/test-mv-lipsync-qc-estimate.mjs` — expected FAIL（模块未导出或估计器不存在）。
- [ ] **Step 3: Minimal implementation** in the estimate/extract libraries + typings + CLI `--video`.
- [ ] **Step 4: Run** `node scripts/test-mv-lipsync-qc-estimate.mjs` then `npm test` — expected PASS.
- [ ] **Step 5: Commit** design/plan, then feat + tests, then iteration notes after the nightly trial.
