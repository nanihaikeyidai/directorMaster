## 当前最高优先级（2026-12-12）

已完成：近脸回退开/闭口判定校准——仅回退路径（双眼锚点）增加「微张宽度」判据（段长 ≥ 2 px 的最长连续列数 / 眼距 ≥ 0.05 → 开口）与「中心窗口近空时横向滑动搜索」，并以眼睛形状校验（眼部特征高度 ≤ 0.35 × 眼距）排除吉他音孔。共享闭口阈值 0.25 与原路径不变。2 fps：11/24 开口 16/20 → 19/20，11/26 16/18 → 18/18；SelfLift 12/01 前奏仍 3/3 闭口通过。

下一优先：
1. 回退定位偏差：x23 #19 嘴部窗口落在眼/脸颊仍判闭口；threeview 远景帧回退双眼对不在脸上却给出 known。
2. 原路径已知但误框吉他/腿、左眼/头发的帧：回退交叉校验；回退头框延伸到胸口对近脸占比的影响。
3. 口型试片（云端需 remainPoint ≥ 约 97–103；本地梅林不在凌晨生成）。
4. 合入旁支 `feature/mv-character-pack-ui` 的 mv-song-split。
5. open PR 合并卫生（11/15 起多为 compare 链接）。

# 迭代计划

## V0.1 基础接线

- [x] 识别 MiniMaxH3Director UI/API 工作流
- [x] 当前 ComfyUI 端口发现，不启动新实例
- [x] 红绳素材与片段 8 测试数据核验

## V0.2 核心工作台

- [x] 暗色扁平化四页面信息架构
- [x] 无限网格时间线与分段审核器
- [x] 素材数量、选择、描述与自动索引
- [x] 六段式提示词与连续性/冲突审核

## V0.3 生成闭环

- [x] 本地文件桥、素材上传、API 工作流补丁
- [x] 队列、进度、节点错误和输出展示
- [x] Agent CLI 与示例项目规范

## V0.4 验收

- [x] lint/build/核心逻辑测试
- [ ] EP02 首采真实生成（旧二采测试已按用户要求中断）
- [ ] 使用文档和问题排查文档

## V0.5 双语字幕

- [x] V0：cue 归一化 + 双语 SRT/ASS 导出 + 离线 CLI（无 RH 调用）
- [x] V0：`detectSubtitleWorkflowKind` adapter 骨架（启发式，不提交云端）
- [ ] 接入 RunningHub Confucius4-R2T2 语音转录（参考帖 https://www.runninghub.cn/post/2104649076645130241）
- [ ] 成片 → ASR cues → 双语 SRT/ASS → 可选烧录
- [ ] 详见 docs/SUBTITLE_BILINGUAL_PLAN.md

## V0.6 产品迭代路线（2026-10-25 定稿 · MV 优先）

用户确认顺序：**Sprint 1 MV → Sprint 2 RunningHub 加固 → Sprint 3 字幕 V1**。

### Sprint 0 — 文档与基线

- [x] 合入字幕 V0 + Superpowers 文档（PR #3）；关闭重叠的 #1/#2
- [x] 本路线写入本文件与 `docs/superpowers/plans/`

### Sprint 1 — MV 生产正确性（审核+续跑+音画对齐 lib/CLI 已落地）

- [x] 分段审核状态：`pending` / `approved` / `submitted` / `failed`；批量与一键云端默认只提交 `approved`
- [x] 可恢复任务：段级 `jobId`、错误摘要、取消、失败重试、刷新后断点续跑
- [x] 音画对齐检查：`lib/mv-av-alignment.mjs` + CLI `mv-align-check`（导出前报告；有 `videoDuration`/`audioDuration` 时由合成门禁一并硬拦）
- [x] 最终合成校验（P0-5）：`lib/mv-compose-validate.mjs` + CLI `mv-compose-check`（合成前报告；mux 预检）+ UI/API 硬门禁（`planMvComposeGate`）
- 实现计划：`docs/superpowers/plans/2026-10-25-mv-review-and-resume.md`、`docs/superpowers/plans/2026-10-26-mv-av-alignment.md`、`docs/superpowers/plans/2026-11-12-mv-compose-validate.md`、`docs/superpowers/plans/2026-11-14-mv-compose-ui-gate.md`

### Sprint 2 — RunningHub 加固

- [ ] 非导演多段：禁止静默 `segments[0]`（显式 400 或按段串行）
- [ ] 可移植密钥/根目录（优先 `RUNNINGHUB_API_KEY`）
- [ ] 工作流选择可测 + 任务可观测 + `RUNNINGHUB.md` 对齐

### Sprint 3 — 双语字幕 V1

- [ ] RH Confucius4-R2T2 → `normalizeCues`；成片入口；可选 burn；cue 可编辑再导出

### 每晚轮转

阻塞主路径 bug 当夜修；否则按 Sprint 1→2→3 取下一块。结果汇报到本聊天。

### MV 提示词模板库（Approach A）

- [x] folk-solo（`buildFolkSoloMvPrompt` + CLI `--template folk-solo`；feature 分支 / PR #11 栈）
- [x] folk-duo（`buildFolkDuoMvPrompt` + CLI `--template folk-duo`；feature 分支 / PR #12 栈）
- [x] piano-ballad（`buildPianoBalladMvPrompt` + 注册表 + CLI `mv-templates`；feature 分支 / PR #13 栈）
- [x] rock-solo（`buildRockSoloMvPrompt` + 注册表；`feature/rock-solo-mv-template`）
- [x] UI 模板 picker（`listMvPromptTemplates` 下拉 + `buildMvPromptForTemplate` + `promptTemplateId` 持久化；本夜 `feature/mv-ui-template-picker`）
- [x] dance-edm（`buildDanceEdmMvPrompt` + 注册表；`feature/dance-edm-mv-template`，base UI picker）
- [x] rap-hiphop（`buildRapHiphopMvPrompt` + 注册表；`feature/rap-hiphop-mv-template`，base dance-edm）
- [x] 音乐信号 → 模板推荐（`recommendMvPromptTemplate` + CLI `mv-recommend`；本夜 `feature/mv-template-recommend`，base rap-hiphop）
- [x] 口型试片门禁：人声活跃比 + 近脸参考（`lib/mv-lipsync-prep.mjs` + CLI `mv-lipsync-prep`；本夜 `feature/mv-lipsync-prep`，base template-recommend）
- [x] 音频能量 hops → 推荐模板（`extractMusicSignalsFromHops` + CLI `mv-recommend --audio/--hops-json`；本夜 `feature/mv-recommend-from-audio`，base lipsync-prep）
- [x] 人物一致性包（三视图/近脸锁脸 + CLI `mv-character-pack`；本夜 `feature/mv-character-consistency`，base recommend-from-audio）
- [x] 人物一致性包接入 mv-cut / 口型试片（`applyCharacterPackToAssets` + identity lock；本夜 `feature/mv-character-pack-apply`，base character-consistency）
- [x] 最终合成校验（P0-5：原曲唯一音轨 + 段顺序/空洞/重复/总时长；`checkMvCompose` + CLI `mv-compose-check` + mux 预检；本夜 `feature/mv-compose-validate`，base character-pack-apply）
- [x] 口型试片工作流默认 + 成片封装原曲（`resolveLipsyncWorkflow` + `planLipsyncFinalize` + CLI `mv-lipsync-finalize`；默认迅风幻影自动版，像素幻想为备选；本夜 `feature/mv-lipsync-finalize`，base compose-validate）
- [x] UI/API 合成硬门禁（`planMvComposeGate` + `/api/local/mv/compose` 预检 + 页面预检 + CLI `mv-compose-gate`；官方成片必须原曲母带；本夜 `feature/mv-compose-ui-gate`，base lipsync-finalize）
- [x] 切镜句界门禁（`checkMvCuts` + CLI `mv-cut-check`：歌词句界优先，否则人声能量谷；禁止句中硬切；本夜 `feature/mv-cut-gate`，base compose-ui-gate）
- [x] 切镜门禁接入 `mv-cut`（`planMvCutGate` 硬门禁 + 可选 `--snap-cuts` 吸附到句界后复检；本夜 `feature/mv-cut-apply`，base cut-gate）
- [x] MV 页切点句界预检（`planMvCutPrecheck` + 页面 autoSplit/generatePrompts/generateFullMv；本夜 `feature/mv-cut-ui-precheck`，base cut-apply）
- [x] 口型试片提交前预检（`mv-lipsync-preflight` + ledger；本夜 `feature/mv-lipsync-preflight`，base cut-ui-precheck）
- [x] mv-generate 云端整片提交前硬门禁（`planMvGeneratePreflight` + `runMvGenerate --watch`；本夜 `feature/mv-generate-budget-gate`，base lipsync-preflight）
- [x] MV 页「一键云端出完整 MV」/「云端批量生成」接入同一预算预估与硬门禁（本夜 `feature/mv-generate-ui-preflight`，base mv-generate-budget-gate）
- [x] MV 页人物一致性包预检与应用（`planMvCharacterPackUi` + 角色下拉 / 整理顺序 / 提示词注入 identity lock + 生成与云端硬门禁；本夜 `feature/mv-character-pack-ui`，base mv-generate-ui-preflight）
- [x] RunningHub 积分余额接入钱包解析、门禁与费用记录（`remainPoint` / `chargedPoint`；本夜 `feature/mv-rh-points-billing`，base mv-character-pack-ui）
- [x] 2026-11-22 按实扣 chargedPoint 校准 POINT 预估（像素幻想 15s / 116.28）
- [x] 2026-11-25 特写镜头场景锁定（folk-solo/duo v3 + sceneLockText）
- [x] 2026-11-26 口型预检按实际试片窗口时长计门槛，并写入 11/24 像素幻想 10s / 82.28 观测（15s→155，10s→103）
- [x] 2026-11-27 禁止凭空生成话筒支架（sceneLockText + folk-solo/duo v4）
- [x] 2026-12-12 近脸回退开/闭口判定校准（微张宽度 + 偏位横向搜索；`feature/mv-lipsync-qc-mouth-calibration`，base mv-lipsync-qc-closeup-mouth）
- [x] 2026-11-28 口型试片成片近脸覆盖 QC（`planLipsyncQc` + CLI `mv-lipsync-qc`）
- [x] 2026-11-29 按人声/伴奏覆盖自动切段 + 无人声闭口笔记（planVocalCoverageSegments + CLI mv-vocal-plan + mv-cut --vocal-map）
- [x] 2026-12-01 超长人声切段贴近呼吸点（findBreathPoints + cutReason breath-snap；CLI mv-vocal-plan / mv-cut 传入 hops）
- [x] 2026-12-02 伴奏/无人声成片闭口 QC（assessOutputFrameMouth + OPEN_MOUTH_ON_INSTRUMENTAL / MISSING_MOUTH_METRICS；CLI --min-closed-ratio / --require-mouth）
- [x] 2026-12-03 成片自动抽帧与开口估计（estimateMouthFromRgba + planLipsyncQcFromRgbaFrames + CLI --video；全身块切头框，沙滩不吞脸，无头吉他特写不得把音孔当开口）
- [x] 2026-12-04 伴奏闭口占比按 mouthKnownCount 计（无脸演奏特写不计入分母；12/03 前奏 0–7.010s 由 3/7 误判改为 3/3 通过）
- [x] 2026-12-06 封装原曲后自动接抽帧 QC（`planLipsyncFinalizeQc` + CLI `mv-lipsync-finalize --qc` + 单段官方导出；QC 失败默认否决但保留 mux）
- [x] 2026-12-08 人声段开口 QC（openMouthRatio 默认门槛 0.2 + CLOSED_MOUTH_ON_VOCAL；CLI --min-open-ratio；透传到 finalize --qc）
- [x] 2026-12-09 vocal-plan map+hops 启用 breath-snap + 短人声尾合并（DEFAULT_MIN_USABLE_VOCAL_SEC=2；示例 examples/mv-vocal-breath-snap-camilla-plan.json）
- [x] 2026-12-10 无人声段闭嘴约束置顶（meilin-mv 块 0 接入 7 个模板输出第一行；`prependSilentPassageClosedMouth`）
- [ ] 下一晚：合入旁支 mv-song-split；改进近脸帧人脸/嘴部定位；余额或梅林可用时跑试片；open PR 合并卫生


## 管理方式

- Superpowers 驱动迭代；见 docs/PROJECT_MANAGEMENT.md
- [x] 2026-11-18 口型试片提交前预检 `mv-lipsync-preflight` + 试片台账 `mv-lipsync-ledger`（钱包门槛 / 每日 1 成功 + 1 技术重试 / 非技术失败当晚不重跑）
- [x] 2026-11-19 mv-generate 提交前硬门禁 `planMvGeneratePreflight` + `runMvGenerate --watch`
- [x] 2026-11-20 MV 页生成预算预估与硬门禁 `planMvGenerateUiPreflight`（展示预估；入队与 jobs POST 前硬拦；本地批量不走币门禁）
- [x] 2026-11-21 MV 页人物一致性包预检与应用 `planMvCharacterPackUi`
- [x] 2026-11-21 RunningHub 积分余额接入 `remainPoint` / `chargedPoint`
- [x] 2026-11-26 口型预检按实际试片窗口时长计门槛 + 11/24 像素幻想 10s / 82.28 种子观测
- [x] 2026-11-27 禁止凭空生成话筒支架（sceneLockText + folk-solo/duo v4）
- [x] 2026-11-28 口型试片成片近脸覆盖 QC（`planLipsyncQc` + CLI `mv-lipsync-qc`）
- [x] 2026-11-29 按人声/伴奏覆盖自动切段 + 无人声闭口笔记（planVocalCoverageSegments + CLI mv-vocal-plan + mv-cut --vocal-map）
- [x] 2026-12-01 超长人声切段贴近呼吸点（findBreathPoints + cutReason breath-snap；CLI mv-vocal-plan / mv-cut 传入 hops）
- [x] 2026-12-02 伴奏/无人声成片闭口 QC（assessOutputFrameMouth + OPEN_MOUTH_ON_INSTRUMENTAL / MISSING_MOUTH_METRICS；CLI --min-closed-ratio / --require-mouth）
- [x] 2026-12-03 成片自动抽帧与开口估计（estimateMouthFromRgba + planLipsyncQcFromRgbaFrames + CLI --video；全身块切头框，沙滩不吞脸，无头吉他特写不得把音孔当开口）
- [x] 2026-12-04 伴奏闭口占比按 mouthKnownCount 计（无脸演奏特写不计入分母；12/03 前奏 0–7.010s 由 3/7 误判改为 3/3 通过）
- [x] 2026-12-06 封装原曲后自动接抽帧 QC（`planLipsyncFinalizeQc` + CLI `mv-lipsync-finalize --qc` + 单段官方导出；QC 失败默认否决但保留 mux）
- [x] 2026-12-08 人声段开口 QC（openMouthRatio 默认门槛 0.2 + CLOSED_MOUTH_ON_VOCAL；CLI --min-open-ratio；透传到 finalize --qc）
- [x] 2026-12-09 vocal-plan map+hops 启用 breath-snap + 短人声尾合并（DEFAULT_MIN_USABLE_VOCAL_SEC=2；示例 examples/mv-vocal-breath-snap-camilla-plan.json）
- [x] 2026-12-10 无人声段闭嘴约束置顶（meilin-mv 块 0 接入 7 个模板输出第一行；`prependSilentPassageClosedMouth`）
- [ ] 下一晚：合入旁支 mv-song-split；改进近脸帧人脸/嘴部定位；余额或梅林可用时跑试片；open PR 合并卫生
