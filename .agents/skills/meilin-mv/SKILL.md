---
name: meilin-mv
description: 用本地 ComfyUI + MiniMax H3「梅林」数字人对口型工作流制作完整 MV 的端到端 skill。覆盖工作流改造（关欧美化 LoRA、max 身份保真、正面光、AddGuide 段间续接）、参考图 pad、三机位交叉剪辑、提示词硬约束、串行生成与验收。适用于任意曲风/语言/歌词的 MV，不绑定特定歌曲或角色。当用户要求用梅林/H3 本地工作流做 MV、数字人演唱视频、对口型片段，或遇到欧美化、背光、头顶裁切、段间接缝问题时使用。
---

# Meilin MV — MiniMax H3 本地 MV 制作

用本地 ComfyUI 的「梅林」数字人对口型工作流（`H3数字人对口型-VRGDG-AudioDrive-Meilin-*`）把一首歌做成完整 MV。这个 skill 沉淀了实测有效的画面质量与连续性方案，**不绑定任何曲风、语言或角色**——曲风、人物、场景、机位节奏全部由当次素材与歌词决定。

核心信条：**先把画面质量变量逐个锁定并单独验证，再串成整片；一次反馈 = 一次修改 = 一次生成，未经确认不得连续多次生成。**

## 何时用 / 不用

- 用：本地梅林/H3 MV、数字人演唱、对口型视频、段间接缝修复、人物身份/光线/构图纠偏。
- 不用：云端 RunningHub 出片（走 `docs/MV_STUDIO.md`）、纯 Seedance、无演唱的短剧。
- 与 `shotlist-builder` 的关系：`shotlist-builder` 负责文学剧本 → H3 单元提示词；本 skill 负责**已经切成段的歌曲 MV**在本地梅林工作流上的画面落地与质量控制。歌词/唱句切分沿用 `docs/mv-song-split.md` 与 `MV_STUDIO.md`。

## 环境基线（本机实测）

- ComfyUI：`F:/Work-Fisher纯净包2026.8.7/ComfyUI`，Python `F:/Work-Fisher纯净包2026.8.7/python/python.exe`，端口 8188。
- 梅林工作流模板：`F:/Work-Fisher纯净包2026.8.7/ComfyUI/user/default/workflows/H3数字人对口型-VRGDG-AudioDrive-Meilin-mystxx0.5-896x512.json`。
- 默认规格：896×512、24fps、6 步、`res_multistep`、shiftVideo 12 / shiftAudio 3，单段 6–15s。
- 关键节点 ID（模板固定，改造时按 ID 定位）：`136`=MiniMaxH3ReferenceToVideo（R2V）、`137`/`139`=人物/场景 LoadImage、`144`=提示词、`225`=主音频 LoadAudio、`119`/`120`=VAE/AudioVAE、`179`=turbo LoRA(0.75)、`239`=MysticXXX LoRA(0.5)。
- 启动：用户自己用整合包启动器开 ComfyUI；需要时可用后台方式临时拉起，但验证完不要留常驻。就绪判断 `GET /system_stats` 返回 200。

## 工作流改造（一次改到位，另存新文件，绝不改原模板）

每一步都另存一个新的工作流 JSON，spec 的 `workflow` 字段指向它。命名体现改动，如 `Meilin-asianface-maxref-896x512.json`。

### 改造 1 — 身份保真（必做，解决欧美化）

海外风格 LoRA 会把亚洲脸拉成「大圆眼、深眼窝、高鼻梁、厚唇、长脸」，压过参考图。两处同时改：

1. **`239` MysticXXX LoRA `strength_model`: 0.5 → 0.0**（保留 `179` turbo LoRA=0.75 维持 6 步加速）。
2. **`136` R2V `ref_image_size`: `match` → `max`**。`match` 把参考图缩到生成分辨率（896×512），身份细节丢失；官方 tooltip 明确 `max` 走 2048px 短边参考管线，用于 *best identity fidelity*。这是身份保真的关键开关。

> 只关 LoRA 不改 max：改善有限（眼略小、脸略短，仍偏欧美）。只改 max 不关 LoRA：仍被拉偏。**两者必须同时做。**

### 改造 2 — 正面光硬约束（解决背光）

梅林在海边/逆光场景会自发给人物加轮廓光。普通「顺光描述」压不住，必须用**互斥式硬约束**，同时写进 `summary` 和 `detailed_description`：

```
LIGHTING IS HARD FRONTAL, NOT BACKLIT: a strong key light sits directly beside the camera and points straight at her face, exactly like a beauty dish on the camera. Her face is the BRIGHTEST and most evenly lit area of the entire frame: bright, flat, shadowless illumination across forehead, eyes, cheeks, nose, chin and neck. There are NO shadows on her face at all: no shadow under chin, no shadow on cheeks, no shadow in eye sockets. The sea and sky behind her are exposed DARKER than her face. Her hair is MATTE: NO glowing edge, NO bright rim light, NO halo. NO backlight, NO backlit, NO contre-jour, NO silhouette, NO lens flare, NO sun in the frame. The sun is behind the viewer, never behind her.
```

验收标准：脸是画面最亮区、脸上无阴影、头发无发光边缘、肩臂无后方亮边。

**全身/远景机位必须换成全身版光线块**（`LIGHTING IS HARD FRONTAL ON HER WHOLE BODY ... lit from the FRONT from head to toe ... Her whole body is BRIGHTER than the background`）。脸部版在全身镜头里会漏——模型只打亮脸，给身体加逆光轮廓光。全身版要把受光部位逐项列全（脸/颈/肩/胸/腹/双臂/双手/双腿/双脚），并额外否定身体轮廓光。全文与差异见 [reference/PROMPT_BLOCKS.md](reference/PROMPT_BLOCKS.md) 块 A2。

### 改造 3 — 种族/身份硬约束（当人物是亚洲脸时）

在 `subject_definitions` 之后插入最高优先级约束块，并在 `retention_analysis` 重复一句：

```
ASIAN FACE — HARD IDENTITY LOCK, HIGHEST PRIORITY:
She is East Asian. Her face MUST match <Picture 1> EXACTLY in bone structure and proportions: a small narrow oval face, a short softly rounded chin, a small delicate straight nose with a LOW nose bridge, thin small lips, small ALMOND-SHAPED eyes with a subtle inner double eyelid, a flat brow ridge, narrow eye openings. NO Western/Caucasian features whatsoever: NO large round eyes, NO deep-set eyes, NO high sharp nose bridge, NO thick full lips, NO long face, NO strong square jaw, NO heavy eye makeup. Copy the exact face and features from <Picture 1>; do NOT Westernize her face under any circumstance.
```

曲风/种族不同就替换这段的种族与目标特征（欧美脸、拉美脸等按参考图改写），结构不变。

### 改造 4 — 段间续接（AddGuide，动态注入）

**不改静态工作流**，用 `scripts/run_chain_test.py` 在提交 API 前动态插入官方 `MiniMaxH3AddGuide` 节点：

- 取上一段最后 N 帧（`VHS_LoadVideoPath`，`skip_first_frames=总帧数-N`，`frame_load_cap=N`）锚定到下一段 `frame_idx 0`。
- 这 N 帧对应的源音频裁出来接 `AddGuide.audio`。
- AddGuide 只输出 positive，latent 仍走 R2V → AudioDrive → Sampler 原链路（口型驱动不受影响）。
- 主音频含 N 帧重叠；生成后裁掉前 N 帧（`select=gte(n\,N)`）再与上段拼接，音轨从源音频重新封装。
- N=22 帧（0.92s）实测够用；每段多生成 N 帧，耗时 +30% 左右，且必须串行。

实测效果：接缝帧差从独立生成的 **52.92** 降到 **8.23**（降 84%，落入段内相邻帧差 6–10 的正常区间），亮度跳变 +5.2 → +0.4。`scripts/verify_chain.py` 做数值验收。

## 参考图 pad（解决头顶裁切）

特写镜头头顶贴边/出画，根因是参考图是满幅大头，模型照着裁。解法是把参考图做成「人物缩小 + 顶部留白」的 pad 图：

- 画布 896×512 灰底（128,128,128），人物块等比缩到画框高度的 ~78%，顶部留白 ~15%（75px），水平居中。
- 脚本模式见 `templates/make_pad_refs.py`。
- **注意**：留白力度要按验收结果迭代——15% 留白时头部仍可能贴边（模型会把头放大）。若仍裁切，逐步加大 `TOP_GAP`（例如 75→110→140px）或缩小人物块高度，直到头顶完整入画且上方有可见留白。
- 中景机位必用 pad 图；特写机位也用 pad 图，但要在「头顶留白」和「脸部特写感」之间取平衡——留白过大脸会变小、失去特写力度。
- 参考图本人必须是目标种族的脸。若侧面参考图与正面不像同一人，先统一参考图再生成。

## 三机位交叉剪辑

避免「一个镜头一直播」，按歌词句界轮换：

| 机位 | 参考图 | 构图 | 光线块 |
|---|---|---|---|
| 全身正面 | pad 版全身图 | 头到脚完整、头顶与脚下留白 | 块 A2 全身版 |
| 中景 | pad 版正面/全身图 | 人物完整、头顶留白、乐器/道具完整 | 块 A 脸部版 |
| 脸部近景 | pad 版正面图 | 正脸、点头完整、嘴部可读 | 块 A 脸部版 |
| 侧面近景 | pad 版侧面图 | 3/4 侧面朝画面一侧、点头完整 | 块 A 脸部版 |

每个机位单独做 spec（独立 seed），但都用同一套改造后的工作流。机位切换点对齐歌词句界；续接只在**同机位相邻段**之间做，跨机位切换用硬切（本来就换视角，接缝不敏感）。

## 提示词结构（spec 六段式）

**先判定段落类型再写提示词**：用 `scripts/classify_sections.py` 读歌词 SRT + 分段切点，自动分辨每段是**前奏 / 间奏 / 尾奏 / 演唱 / 纯器乐**，并输出段内无人声空隙。不同类型套不同模板，模板全文见 [reference/SECTION_TEMPLATES.md](reference/SECTION_TEMPLATES.md)。前奏/独立间奏/尾奏优先不出脸；演唱段内的前奏空隙、句间间奏、段尾尾奏必须闭嘴（块 0 置顶）。

```bash
python .agents/skills/meilin-mv/scripts/classify_sections.py --srt <歌词.srt> --cuts 0,9,20,36.2,... --out sections.json
```

沿用 `docs/MV_STUDIO.md` 的六段：`subject_definitions` / `summary` / `retention_analysis` / `detailed_description` / `overall_soundscape` / `non_diegetic_music`。梅林本地版要点：

- `subject_definitions`：`<Picture 1>`=人物身份、`Picture 2`=场景、`<Audio 1>`=演唱音频权威；明确「 clothing and background in Picture 1 are NOT used」。
- 光线/种族硬约束按改造 2/3 插入。
- `retention_analysis`：锁定「no head turning / no bobbing / no zoom / single continuous shot」，口型跟随音频，光线恒定。
- `detailed_description`：**可执行拍摄描述**，写死一个机位/景别/朝向，不写「可以……或……」的选项式语言。
- `non_diegetic_music`: None。
- spec 字段：`workflow` / `settings{frameRate,width,height,steps,seed,sampler,shiftVideo,shiftAudio}` / `segments[]{id,finalPrompt,assets[]}`；assets 用 `mediaType`(=image/audio) + `fileName` + `path`（path 相对仓库根，Windows 反斜杠）。

## 标准流程（分阶段，每阶段门禁）

1. **Phase 1 需求锁定**：曲风、人物、场景、BGM 文件、歌词/唱句切点、目标时长、画幅。切分沿用 `docs/mv-song-split.md`，单段 ≤15s。
1.5. **Phase 1.5 段落判定（必做）**：跑 `scripts/classify_sections.py`，得到每段类型（前奏/间奏/尾奏/演唱/纯器乐）与段内无人声空隙，据此选模板（`reference/SECTION_TEMPLATES.md`）。切点尽量避开唱句中间；≥3s 的无人声空隙优先单独切段。
2. **Phase 2 素材准备**：人物（正面/侧面/全身）+ 场景图；pad 版参考图；逐段 WAV。**先确认参考图是目标种族的同一人**。
3. **Phase 3 工作流改造**：另存改造 1–4 的工作流（登记表见 `reference/WORKFLOW_MODIFICATIONS.md`）。
4. **Phase 4 质量变量逐项验证**（关键，不可跳过）：用同一段 6s 音频依次单独验证并目视+数值验收——
   - a. 身份保真（改造 1）→ 对比参考图，脸型/眼/鼻/唇一致；
   - b. 正面光（改造 2）→ 脸最亮无阴影；
   - c. 种族锁定（改造 3）→ 亚洲脸/目标种族不被拉偏；
   - d. 头顶留白（pad）→ 迭代留白力度直到头顶完整；
   - e. 续接（改造 4）→ 抽相邻段接缝帧差 ≤ 段内相邻帧差上限。
   每验证一次生成一次，出对比图给用户确认后才进入下一项。
5. **Phase 5 三机位样片**：各机位跑一条 6s 样片，确认光线/身份/构图一致、无头顶裁切。
6. **Phase 6 完整 MV**：全部变量锁定后串行生成。同机位相邻段用续接，跨机位硬切。每段完成后即时抽帧 QA。
7. **Phase 7 合成**：按段序 concat 视频，音轨从源音频重新封装（不用模型生成音频），B-roll 插片最后叠。
8. **Phase 8 验收交付**：接缝连续帧图、整体概览图、最新成片置顶交付。默认不写复盘文档（除非明确要求）。

## 硬性规则

- **前奏 / 间奏 / 尾奏必须闭嘴（最高优先级）**：音频里没有人声的段落——段首前奏、句与句之间的间奏、段尾尾奏——人物嘴巴必须完全闭合，不张嘴、不分唇、不对口型、不哼唱。这条约束**必须写在 `finalPrompt` 的最顶部第一行**并标 `HIGHEST PRIORITY, OVERRIDES EVERYTHING BELOW`，写在末尾压不住模型自发跟唱。原文见 [reference/PROMPT_BLOCKS.md](reference/PROMPT_BLOCKS.md) 块 0。无人声镜头（手部/器乐特写）改用「脸上五官不入画 + 若入画则闭嘴」版本。验收重点抽查段首前奏与间奏位置。
- **一次反馈 = 一次修改 = 一次生成**；未经用户确认不得自动重试或连续多次生成视频。
- **不改原工作流模板**，所有改造另存新文件；平台规矩是「缺节点/模型从网上下载」而非改工作流结构。
- 参考图像素 ≤6 张；本类场景通常 2 人物 + 1 场景 = 3 张。
- 交付时最新视频产物置顶，只给视频不附带文档。
- 每个质量变量单独验证、单独确认，不一次性打包多个改动让用户猜是哪个起效。
- 生成前先用低分辨率/少步数/短时长跑通真实流程，再放大到正式规格。
- 若某段 QA 不达标，停下来报告问题与建议修法，等用户决定，不自行重跑。

## File map

- `reference/WORKFLOW_MODIFICATIONS.md` — 工作流改造逐节点清单与实测前后数据。
- `reference/PROMPT_BLOCKS.md` — 光线/种族/构图硬约束块原文，按曲风/种族替换模板。
- `reference/SECTION_TEMPLATES.md` — 前奏/间奏/尾奏/演唱/纯器乐五套提示词模板与常见坑。
- `scripts/classify_sections.py` — 按歌词时间轴 + 分段切点判定段落类型，输出无人声空隙与模板建议。
- `templates/make_pad_refs.py` — 参考图 pad 生成脚本。
- `templates/meilin_spec.template.json` — 单段 spec 模板。
- `scripts/run_chain_test.py` — AddGuide 续接提交脚本。
- `scripts/verify_chain.py` — 接缝数值验收脚本。
- 上游：`docs/mv-song-split.md`、`docs/MV_STUDIO.md`、`.agents/skills/shotlist-builder/`。
