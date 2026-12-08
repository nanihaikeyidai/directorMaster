# 硬约束提示词块（按曲风/种族替换模板）

这些块解决的是梅林工作流里「提示词普通描述压不住模型自发倾向」的问题。共同特点：**互斥式表述**——不仅说要什么，还说绝不要什么，并给出物理因果（光源位置、曝光关系）。

以下以「亚洲女性 / 海边 / 正面光」为例。换种族、换场景、换曲风时替换对应名词，结构与句式保留。

## 块 0 — 前奏 / 间奏 / 尾奏闭嘴（最高优先级，写在**整条提示词最顶部**）

**这是所有块里优先级最高的一条，必须放在 `finalPrompt` 的第一行（在 `subject_definitions` 之前）**，并标 `HIGHEST PRIORITY, OVERRIDES EVERYTHING BELOW`。原因：模型被音频驱动时，只要画面里有人脸，就会在无人声的伴奏段自发张嘴跟唱，段首前奏、句间间奏、段尾尾奏都会出现「没唱却在动嘴」。写在末尾压不住，必须置顶。

```text
SILENT PASSAGES — MOUTH MUST BE CLOSED (HIGHEST PRIORITY, OVERRIDES EVERYTHING BELOW):
The instrumental parts of <Audio 1> — the INTRO before the first sung line, every INTERLUDE between sung lines, and the OUTRO after the last sung line — contain NO singing voice. During EVERY ONE of these instrumental passages her mouth is COMPLETELY CLOSED: lips gently together, teeth and tongue NOT visible, jaw relaxed, a calm closed-mouth expression. She does NOT open her mouth, does NOT part her lips, does NOT mouth words, does NOT lip-sync, does NOT hum, does NOT sing along, does NOT breathe through an open mouth, and makes NO mouth movement at all. Her lips part and move ONLY while a sung vocal line is actually audible in <Audio 1>. The moment a vocal line begins, her mouth opens in sync; the moment it ends, her mouth closes again IMMEDIATELY and stays closed until the next vocal line. This applies to the intro, to every interlude between lines, and to the outro.
```

同时在 `retention_analysis` 末尾重复一句（强化保持）：

```text
During the intro, during every interlude between sung lines, and during the outro, her mouth stays COMPLETELY CLOSED — no mouth opening, no parted lips, no mouthing words. She sings only while a vocal line is audible, and closes her mouth immediately when it ends.
```

在 `detailed_description` 末尾再重复一句：

```text
During the intro, every interlude between sung lines, and the outro her lips stay fully closed and relaxed, teeth not visible, with no mouth movement at all; her mouth opens only while a sung vocal line is audible.
```

**无人声镜头（手部/器乐特写）用这一版**，同样置顶：

```text
INTRO / INTERLUDE / OUTRO — NO FACE AND MOUTH COMPLETELY CLOSED (HIGHEST PRIORITY, OVERRIDES EVERYTHING BELOW):
Her face, chin, lips and mouth are NEVER in the frame at any time. <Audio 1> has NO vocals in this shot, so there is no singing and no lip movement: if any part of her face ever appears, her mouth is COMPLETELY CLOSED — lips together, no mouth opening, no mouthing words.
```

要点：
- 覆盖**前奏 + 间奏 + 尾奏**三类，不能只写「before the first sung line」——句与句之间的间奏同样会张嘴。
- 用互斥式否定（不张嘴 / 不分开嘴唇 / 不对口型 / 不哼唱 / 不用嘴呼吸），不要只写「mouth closed」。
- 写清切换时机：「vocal 开始即张、vocal 一停立刻闭」，避免整段僵住不动。
- 这条**只改提示词，不改工作流**；生效仍需抽帧验收，段首前奏与间奏是重点抽查位置。

## 块 A — 正面光（写进 summary + detailed_description）

```text
LIGHTING IS HARD FRONTAL, NOT BACKLIT: a strong key light sits directly beside the camera and points straight at her face, exactly like a beauty dish on the camera. Her face is the BRIGHTEST and most evenly lit area of the entire frame: bright, flat, shadowless illumination across her forehead, eyes, cheeks, nose, chin and neck. There are NO shadows on her face at all: no shadow under her chin, no shadow on her cheeks, no shadow in her eye sockets, no dark side of her face. The sea and sky behind her are exposed DARKER than her face - her face is clearly brighter than the background. Her hair is MATTE: NO glowing edge, NO bright rim light, NO light halo around the hair, NO bright light on the top of her head coming from behind. NO backlight, NO backlit, NO contre-jour, NO silhouette, NO lens flare, NO sun in the frame. The sun is behind the viewer, never behind her.
```

替换点：`the sea and sky behind her` → 对应场景背景。

### 块 A2 — 全身正面光（全身/远景机位用）

脸部版在全身镜头里会漏：模型只打亮脸，给身体加逆光轮廓光。全身机位必须换成这一版，把受光对象**逐部位列全**：

```text
LIGHTING IS HARD FRONTAL ON HER WHOLE BODY, NOT BACKLIT: a strong key light sits directly beside the camera and points straight at her, exactly like a large beauty dish on the camera. She is lit from the FRONT from head to toe: her face, neck, shoulders, chest, stomach, hips, both arms, both hands, both legs and both feet all face the light and are evenly, brightly lit. Her whole body is BRIGHTER than the background behind her. The illumination is flat and shadowless across her entire body: no shadow on her face, no shadow under her chin, no shadow on her chest or stomach, no shadow on her arms, no shadow on her legs, no dark side of her body. The sea, sand and sky behind her are exposed DARKER than she is. Her hair is MATTE: NO glowing edge, NO bright rim light, NO halo. Her shoulders, arms, hips and legs have NO bright glowing outline from behind. NO backlight, NO backlit, NO contre-jour, NO silhouette, NO rim light on her body, NO lens flare, NO sun in the frame. The sun is behind the viewer, never behind her.
```

与块 A 的差异（缺一就退化成只亮脸）：
- 主语从 `points straight at her FACE` → `ON HER WHOLE BODY` / `points straight at her`。
- 受光清单逐部位枚举（脸→脚），不要用 `body` 一个词概括。
- 新增 `Her whole body is BRIGHTER than the background`（原版只说脸）。
- 新增身体轮廓光否定：`shoulders, arms, hips and legs have NO bright glowing outline from behind`、`NO rim light on her body`。
- 阴影否定从只列脸部 → 扩到 chest / stomach / arms / legs。

同样写进 `summary` 和 `detailed_description` 两处。

## 块 B — 种族/身份锁定（写进 subject_definitions 之后 + retention_analysis 一句）

```text
ASIAN FACE — HARD IDENTITY LOCK, HIGHEST PRIORITY:
She is East Asian. Her face MUST match <Picture 1> EXACTLY in bone structure and proportions: a small narrow oval face, a short softly rounded chin, a small delicate straight nose with a LOW nose bridge, thin small lips, small ALMOND-SHAPED eyes with a subtle inner double eyelid, a flat brow ridge, narrow eye openings. NO Western/Caucasian features whatsoever: NO large round eyes, NO deep-set eyes, NO high sharp nose bridge, NO thick full lips, NO long face, NO strong square jaw, NO heavy eye makeup. Copy the exact face and features from <Picture 1>; do NOT Westernize her face under any circumstance.
```

retention_analysis 里重复一句：
```text
Her face stays East Asian and matches Picture 1 exactly in every frame — small almond eyes, low nose bridge, thin lips, small oval face, NO Western features.
```

替换点：目标种族不是东亚时，改写 `She is East Asian` 与特征清单（眼型、鼻梁、唇厚、脸型、下颌），并相应改掉 `NO ...` 的否定项。亚洲脸的核心易错点是被拉成「大圆眼+高鼻+厚唇+长脸」。

## 块 C — 头顶完整 / 构图（写进 summary + detailed_description）

```text
Her whole head, hair, neck and the top of her shoulders fill the frame. The top of her head is fully inside the frame with a clear band of [sky/background] above her hair - her head is NEVER cropped at the top. NO cropped head, no zoom-in, no turning to the camera.
```

注意：提示词只能表达意图，**真正决定是否裁切的是参考图 pad**（见 WORKFLOW_MODIFICATIONS.md 与 make_pad_refs.py）。提示词要与 pad 图配合，不要只靠文字。

## 块 D — 机位锁定（写进 retention_analysis）

中景：
```text
NO head turning, NO head bobbing, NO body sway. Single continuous shot, no camera movement, no zoom, no cut.
```

脸特写：
```text
She stays in a close-up facing [camera / three-quarter] for the entire shot, she does not turn away. Her whole head stays inside the frame, the top of her hair never touches the top edge.
```

侧特写：
```text
She stays in three-quarter side profile facing [right/left] for the entire shot, she does not turn to face the camera. Her whole head stays inside the frame, the top of her hair never touches the top edge.
```

## 块 E — 音频与口型（写进 subject_definitions + overall_soundscape）

```text
<Audio 1> is the source vocal performance for this shot. Mouth shape, breathing, and phrasing must stay in sync with <Audio 1>.
```
```text
Follow <Audio 1> exactly for lip motion and timing; do not add extra voices or repeated syllables.
```

人声进入前闭口、间奏停唱闭口等规则**必须用块 0 置顶写法**（见本文档最上方），不要只在这里补一句。

## 组合顺序

**块 0 闭嘴约束（置顶，`subject_definitions` 之前）**
→ subject_definitions（含 Picture/Audio 定义 + 块 B 身份 + 块 E 口型）
→ summary（机位 + 块 A 光线 + 块 C 构图）
→ retention_analysis（块 B 重复句 + 块 D 机位锁定 + 光线恒定）
→ detailed_description（写死一个机位的可执行拍摄描述 + 块 A + 块 C）
→ overall_soundscape（块 E）
→ non_diegetic_music: None
