# 硬约束提示词块（按曲风/种族替换模板）

这些块解决的是梅林工作流里「提示词普通描述压不住模型自发倾向」的问题。共同特点：**互斥式表述**——不仅说要什么，还说绝不要什么，并给出物理因果（光源位置、曝光关系）。

以下以「亚洲女性 / 海边 / 正面光」为例。换种族、换场景、换曲风时替换对应名词，结构与句式保留。

## 块 A — 正面光（写进 summary + detailed_description）

```text
LIGHTING IS HARD FRONTAL, NOT BACKLIT: a strong key light sits directly beside the camera and points straight at her face, exactly like a beauty dish on the camera. Her face is the BRIGHTEST and most evenly lit area of the entire frame: bright, flat, shadowless illumination across her forehead, eyes, cheeks, nose, chin and neck. There are NO shadows on her face at all: no shadow under her chin, no shadow on her cheeks, no shadow in her eye sockets, no dark side of her face. The sea and sky behind her are exposed DARKER than her face - her face is clearly brighter than the background. Her hair is MATTE: NO glowing edge, NO bright rim light, NO light halo around the hair, NO bright light on the top of her head coming from behind. NO backlight, NO backlit, NO contre-jour, NO silhouette, NO lens flare, NO sun in the frame. The sun is behind the viewer, never behind her.
```

替换点：`the sea and sky behind her` → 对应场景背景。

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

人声进入前闭口、间奏停唱闭口等规则见 `docs/MV_STUDIO.md`「声音驱动演唱」。

## 组合顺序

subject_definitions（含 Picture/Audio 定义 + 块 B 身份 + 块 E 口型）
→ summary（机位 + 块 A 光线 + 块 C 构图）
→ retention_analysis（块 B 重复句 + 块 D 机位锁定 + 光线恒定）
→ detailed_description（写死一个机位的可执行拍摄描述 + 块 A + 块 C）
→ overall_soundscape（块 E）
→ non_diegetic_music: None
