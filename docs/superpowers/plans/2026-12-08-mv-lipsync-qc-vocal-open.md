# 人声段开口 QC Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 人声成片在近脸通过且有足够嘴巴指标时，开口占比不足则判 `CLOSED_MOUTH_ON_VOCAL`。

**Architecture:** 扩展现有浏览器安全库 `planLipsyncQc`（不引入 node:）。开口计数由已有 `mouthKnownCount - closedMouthCount` 得出；人声在近脸门禁之后、指标足够时再做开口门禁。CLI 与 `planLipsyncFinalizeQc` 只做参数透传和文案。

**Tech Stack:** Node.js ESM libraries, CLI `director-master`, `node:assert` / `spawnSync` tests, `npm test`.

## Global Constraints

- `lib/mv-lipsync-qc.mjs` 不引入 `node:`，不跑 ffmpeg。
- 不改伴奏闭口规则、近脸分母、开口估计器默认阈值。
- 无人声指标时默认跳过开口检查，保持既有近脸-only 用例绿色。
- 默认 `minOpenMouthRatio = 0.2`。
- 先写失败测试，再写最小实现，最后 `npm test` 全绿。

---

## File map

- Modify: `lib/mv-lipsync-qc.mjs`, `lib/mv-lipsync-qc.d.ts`
- Modify: `lib/mv-lipsync-finalize-qc.mjs`, `lib/mv-lipsync-finalize-qc.d.ts`
- Modify: `cli/director-master.mjs`
- Modify: `scripts/test-mv-lipsync-qc.mjs`, `scripts/test-mv-lipsync-finalize-qc.mjs`
- Docs already added: `docs/superpowers/specs/2026-12-08-mv-lipsync-qc-vocal-open-design.md`, this plan

### Task 1: Failing tests for vocal open-mouth QC

**Files:**
- Modify: `scripts/test-mv-lipsync-qc.mjs`
- Modify: `scripts/test-mv-lipsync-finalize-qc.mjs`

- [ ] **Step 1: Write failing tests** in `test-mv-lipsync-qc.mjs`:
  - default `DEFAULT_LIPSYNC_QC_MIN_OPEN_MOUTH_RATIO === 0.2`
  - 5 close-up closed frames → `CLOSED_MOUTH_ON_VOCAL`, `openMouthCount === 0`
  - 1 open + 4 closed close-ups → pass, `openMouthRatio === 0.2`
  - 5 mid-shot open frames → still `LOW_CLOSEUP_COVERAGE`
  - 7/10 close-ups and no mouth metrics → pass, `mouthCheck === 'skipped'`
  - `requireMouthMetrics: true` and no metrics → `MISSING_MOUTH_METRICS`
  - 1 known closed + 4 unknown, no require → pass, `mouthCheck === 'skipped'`
  - CLI JSON/text for all-closed close-ups
- [ ] **Step 2: Add finalize-qc failing case** — vocal purpose, finalize ok, 5 closed close-ups, default gate → overall fail, `qc.code === 'CLOSED_MOUTH_ON_VOCAL'`, mux retained.
- [ ] **Step 3: Run tests and confirm they fail** because the constant / code / open-mouth gate is missing, not because of typos.

```bash
node scripts/test-mv-lipsync-qc.mjs
node scripts/test-mv-lipsync-finalize-qc.mjs
```

### Task 2: Library + typings

**Files:**
- Modify: `lib/mv-lipsync-qc.mjs`, `lib/mv-lipsync-qc.d.ts`
- Modify: `lib/mv-lipsync-finalize-qc.mjs`, `lib/mv-lipsync-finalize-qc.d.ts`

- [ ] **Step 1: Implement** `DEFAULT_LIPSYNC_QC_MIN_OPEN_MOUTH_RATIO`, `openMouthCount` / `openMouthRatio` / `minOpenMouthRatio` on the report, and the vocal branch described in the spec.
- [ ] **Step 2: Pass `minOpenMouthRatio` through `planLipsyncFinalizeQc`.**
- [ ] **Step 3: Re-run the two test files; they should pass.** Existing instrumental cases stay green.

### Task 3: CLI flags and copy

**Files:**
- Modify: `cli/director-master.mjs` (`mvLipsyncQc`, `printMvLipsyncQc`, `attachLipsyncFinalizeQc`, help string)

- [ ] **Step 1: Wire `--min-open-ratio`.** Vocal text title becomes 「口型试片近脸/开口 QC」; print an 开口 line using `mouthKnownCount` as the denominator.
- [ ] **Step 2: Re-run QC tests including CLI assertions.**
- [ ] **Step 3: Run full `npm test`.**

### Task 4: Notes and commit

- [ ] Update `docs/ITERATION_NOTES.md` and `docs/ITERATION_PLAN.md` after verification (and after the lipsync trial or skip is known).
- [ ] Commit in the usual three-step shape if not already split: docs design/plan, feat, notes.

## Self-review

- Spec coverage: missing frames, close-up first, skip/require metrics, default 0.2 pass/fail, finalize passthrough, CLI — each has a task.
- No placeholders.
- Names stay `CLOSED_MOUTH_ON_VOCAL`, `minOpenMouthRatio`, `openMouthCount`, `openMouthRatio`.
