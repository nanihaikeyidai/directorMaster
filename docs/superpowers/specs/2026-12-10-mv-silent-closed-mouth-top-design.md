# 2026-12-10 无人声段闭嘴约束置顶（块 0）— 设计

## 背景
- 11/28 用户审片：无人声时嘴巴还在动。
- 口型栈已有：无人声切段（vocal coverage）、提示词中段的「Vocal timing gate」闭口句、成片闭口 QC。
- 旁支 `feature/mv-character-pack-ui` 上的 meilin-mv skill（f9e1fb3）实测结论：闭口约束写在提示词末尾或中段压不住模型在前奏/间奏/尾奏自发跟唱，**必须放在整条提示词第一行**，并标 `HIGHEST PRIORITY, OVERRIDES EVERYTHING BELOW`。
- 该 skill 与块 0 文本尚未进入口型栈 `feature/mv-vocal-breath-snap-cli`。

## 目标
所有注册的 MV 提示词模板（经各自 build 函数）输出的提示词，第一行就是块 0 闭嘴约束，位于 `subject_definitions:` 之前。

## 规则
- 段模式 `instrumental` / `pre_vocal`（note.kind=instrumental，或段整体在人声进入之前，或 band 模板首段前奏）→ 无人脸版本：
  `INTRO / INTERLUDE / OUTRO — NO FACE AND MOUTH COMPLETELY CLOSED (HIGHEST PRIORITY, OVERRIDES EVERYTHING BELOW):`
- 段模式 `vocal_enters` / `vocal_active` → 演唱安全版本：
  `SILENT PASSAGES — MOUTH MUST BE CLOSED (HIGHEST PRIORITY, OVERRIDES EVERYTHING BELOW):`
  覆盖前奏、句间间奏、尾奏；只在 <Audio 1> 有人声唱句时张嘴，唱句结束立刻闭嘴。
- 代词改为中性「the lead vocalist」，不绑定角色性别。
- 幂等：已以任一块开头则不重复添加。
- 只改提示词文本，不改工作流、不调用 RunningHub。

## 验收标准
1. 7 个注册模板：instrumental 段输出以无人脸块开头；vocal 段输出以演唱安全块开头。
2. 块只出现一次。
3. H3 六段（subject_definitions → non_diegetic_music）顺序不变。
4. pre_vocal（leadSilenceSec 大于段尾）使用无人脸块。
5. `prependSilentPassageClosedMouth` 幂等。
6. `npm test` 全绿，含新 `scripts/test-mv-silent-closed-mouth-top.mjs`。
7. 库不引入 node:。
