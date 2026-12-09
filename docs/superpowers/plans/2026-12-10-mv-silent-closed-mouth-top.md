# 2026-12-10 无人声段闭嘴约束置顶 — 实施计划

基线：`feature/mv-vocal-breath-snap-cli`（fd50c68）。分支：`feature/mv-silent-closed-mouth-top`。

1. 在 `lib/mv-prompt.mjs` 新增 `SILENT_PASSAGE_CLOSED_MOUTH_TOP`、`NO_FACE_CLOSED_MOUTH_TOP`、`prependSilentPassageClosedMouth(prompt, vocalMode)`。
2. 7 个 build 函数的返回改为 `prependSilentPassageClosedMouth([...].join("\n"), vocalTiming.mode)`。
3. 新测试 `scripts/test-mv-silent-closed-mouth-top.mjs`，接入 `npm test` 与 `test:mv-silent-closed-mouth-top`。
4. `lib/mv-prompt.d.ts` 补导出声明。
5. 迭代笔记 + backlog 勾选。
6. commit / push，开 PR（base = 栈顶分支）。
