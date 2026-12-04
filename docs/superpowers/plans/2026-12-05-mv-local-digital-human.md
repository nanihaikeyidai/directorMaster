# 本地默认 VRGDG Audio Drive 数字人工作流 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]` ) syntax for tracking.

**Goal:** 把梅林本地默认 MV 工作流切到 VRGDG Audio Drive 数字人图，并让 CLI / 应用 / 校验在最新栈上可验证。

**Architecture:** 新增无 `node:` 依赖的 `lib/mv-local-digital-human.mjs`，由 `lib/workflow.ts`、CLI 和 MV 页调用。Director 路径保持原编译器；数字人路径按段 patch。测试覆盖识别、路径迁移、patch/validate。

**Tech Stack:** Node.js ESM，无新 npm 依赖。工作流 JSON 为 Comfy API 格式。

## Global Constraints

- 基于最新栈 `feature/mv-lipsync-qc-known-ratio`，不从过期的 `feature/mv-character-pack-ui` 快进。
- 不把梅林工作区里的 bossa / 无关 WIP 带进本分支。
- 不提交密钥或大生成物。
- 数字人工作流每次只编译一个片段。

---

### Task 1: 接入默认图、库、CLI、页面与测试

**Files:**
- Create: `docs/superpowers/specs/2026-12-05-mv-local-digital-human-design.md`
- Create: `docs/superpowers/plans/2026-12-05-mv-local-digital-human.md`
- Create: `lib/mv-local-digital-human.mjs`
- Create: `lib/mv-local-digital-human.d.ts`
- Create: `scripts/test-mv-local-digital-human.mjs`
- Create: `workspace/workflows/mv/local/minimax_h3_vrgdg_digital_human.json`
- Create: `workspace/workflows/mv/local/h3-digital-lipsync-cao-rh-official-api.json`
- Modify: `lib/workflow.ts`
- Modify: `cli/director-master.mjs`
- Modify: `app/mv/page.tsx`
- Modify: `package.json`
- Modify: `docs/ITERATION_PLAN.md`
- Modify: `docs/ITERATION_NOTES.md`

- [x] **Step 1: Write tests** in `scripts/test-mv-local-digital-human.mjs`（识别默认图/官方图/混合图、路径迁移、patch 绑定与校验）。
- [x] **Step 2: Implement** 库、默认图、`workflow.ts` / CLI / MV 页默认路径与按段提交、把测试接入 `npm test`。
- [x] **Step 3: Run** `node scripts/test-mv-local-digital-human.mjs` 与 `npm test`。
