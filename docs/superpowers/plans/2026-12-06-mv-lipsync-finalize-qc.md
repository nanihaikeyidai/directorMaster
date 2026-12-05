# 口型试片封装后自动接抽帧 QC Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让 `mv-lipsync-finalize` 和 MV 页单段官方成片在封装原曲后自动带上抽帧 QC 报告，QC 失败时默认整体不通过但保留 mux。

**Architecture:** 新增无 `node:` 的 `lib/mv-lipsync-finalize-qc.mjs`，组合已有 `planLipsyncFinalize` 与 `planLipsyncQc` / `planLipsyncQcFromRgbaFrames`。抽帧仍只在 CLI 与本机 compose API 进行。

**Tech Stack:** Node.js ESM，无新 npm 依赖。

## Global Constraints

- 基于最新栈 `feature/mv-local-digital-human`。
- 库不引入 `node:`。
- 不改近脸/闭口 QC 规则本身。
- 不多段整首误跑单一 purpose QC。
- 不提交密钥或大生成物。

---

### Task 1: 规划器、CLI、单段官方导出接线与测试

**Files:**
- Create: `docs/superpowers/specs/2026-12-06-mv-lipsync-finalize-qc-design.md`
- Create: `docs/superpowers/plans/2026-12-06-mv-lipsync-finalize-qc.md`
- Create: `lib/mv-lipsync-finalize-qc.mjs`
- Create: `lib/mv-lipsync-finalize-qc.d.ts`
- Create: `scripts/test-mv-lipsync-finalize-qc.mjs`
- Modify: `cli/director-master.mjs`
- Modify: `app/mv/page.tsx`
- Modify: `vite-plugins/local-runtime.ts`
- Modify: `package.json`
- Modify: `docs/ITERATION_PLAN.md`
- Modify: `docs/ITERATION_NOTES.md`

- [ ] **Step 1: Write failing tests** in `scripts/test-mv-lipsync-finalize-qc.mjs`
- [ ] **Step 2: Implement** 规划器、CLI `--qc`、compose API 与 MV 页单段官方导出接线，并把测试接入 `npm test`
- [ ] **Step 3: Run** `node scripts/test-mv-lipsync-finalize-qc.mjs` 与 `npm test`
