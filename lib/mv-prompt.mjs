const DEFAULT_STYLE =
  "premium photorealistic live-action concert cinematography with real adult performers, natural skin texture, physically accurate hair, fabric, metal, instruments, stage lighting, reflections, lens behavior, and motion blur";

const DEFAULT_MEMBERS =
  "Use the uploaded performer descriptions and Picture order to preserve every member's identity, role, instrument, and stage position; never exchange faces, instruments, or positions.";

const DEFAULT_STAGE =
  "Use the uploaded scene descriptions as the authoritative stage architecture, spatial layout, lighting palette, and performer-placement reference.";

const DEFAULT_WARDROBE =
  "Keep every performer's wardrobe, hair, makeup, accessories, and instrument consistent throughout the segment and across adjacent segments unless explicitly directed otherwise.";

const DEFAULT_PERFORMANCE =
  "Keep instrument playing physically credible and synchronized to the beat. The visible lead vocalist follows the source vocal phrasing with natural mouth, jaw, breath, and shoulder movement.";

const DEFAULT_CONTINUITY =
  "Preserve performer identity, screen direction, stage geography, wardrobe, props, lighting progression, instrument ownership, and the previous segment's exit pose.";

const DEFAULT_CAMERA_STABILITY =
  "Favor stable, mostly locked-off tripod or stabilized compositions. Hold each framing for most of its shot and allow at most one subtle, slow micro-adjustment when it clarifies the performance. Do not use continuous tracking, orbiting, crane movement, handheld shake, or a long uninterrupted push-in; create editorial energy through motivated cuts, changed scale, changed angle, and changed subject focus instead.";

function clean(value, fallback = "") {
  return String(value ?? "").trim() || fallback;
}

function segmentTimestamp(seconds) {
  const safe = Math.max(0, Number(seconds) || 0);
  const minutes = Math.floor(safe / 60);
  const remainder = safe - minutes * 60;
  return `${String(minutes).padStart(2, "0")}:${remainder.toFixed(3).padStart(6, "0")}`;
}

function lyricLanguage(value) {
  if (/[一-鿿]/u.test(value)) return "Chinese";
  if (/[぀-ヿ]/u.test(value)) return "Japanese";
  if (/[가-힯]/u.test(value)) return "Korean";
  return "English";
}

function subjectDefinition(asset, pictureIndex, subjectIndex) {
  const description = clean(
    asset.description,
    asset.category === "场景"
      ? "An uploaded concert environment whose architecture, layout, lighting anchors, palette, and stage geography must be preserved."
      : "An uploaded adult performer reference whose facial identity, hairstyle, body proportions, wardrobe, accessories, role, and instrument must be preserved.",
  );
  if (asset.category === "场景") {
    return `<Subject ${subjectIndex}> is the concert environment shown in <Picture ${pictureIndex}>: ${description} Preserve every described architectural, spatial, material, lighting, and staging anchor; ignore accidental text, logos, borders, and UI.`;
  }
  return `<Subject ${subjectIndex}> is the adult performer or performer group shown in <Picture ${pictureIndex}>: ${description} Preserve every separately described person's face, adult age, body proportions, skin tone, hair, makeup, wardrobe, accessories, role, instrument, and assigned position; ignore printed labels, reference-sheet borders, and poses that are not requested for the target shot.`;
}

function retentionLine(asset, pictureIndex, subjectIndex, shotList) {
  if (asset.category === "场景") {
    return `<Subject ${subjectIndex}> (from <Picture ${pictureIndex}>, appears in ${shotList}): fully_preserved - preserve the described stage architecture, spatial orientation, floor, background, lighting anchors, palette, props, audience relationship, and performer geography.`;
  }
  return `<Subject ${subjectIndex}> (from <Picture ${pictureIndex}>, appears in ${shotList}): fully_preserved - preserve every described performer identity, adult appearance, face, body proportions, hair, makeup, wardrobe, accessories, role, instrument, and assigned position without merging or swapping people.`;
}

/**
 * Build the shared Director Master MiniMax H3 full-reference band-MV prompt.
 * Picture numbering always follows the supplied asset order, including mixed
 * performer and scene assets. One Subject is assigned to every Picture so the
 * reference audit can remain deterministic even when one image is a group sheet.
 */

/**
 * Block 0 from the meilin-mv skill: silent passages must keep the mouth closed.
 * It has to be the FIRST lines of the prompt (before subject_definitions); the
 * same sentence placed at the end does not stop the model from mouthing along
 * during intro / interlude / outro.
 */
export const SILENT_PASSAGE_CLOSED_MOUTH_TOP = [
  "SILENT PASSAGES — MOUTH MUST BE CLOSED (HIGHEST PRIORITY, OVERRIDES EVERYTHING BELOW):",
  "The instrumental parts of <Audio 1> — the INTRO before the first sung line, every INTERLUDE between sung lines, and the OUTRO after the last sung line — contain NO singing voice. During EVERY ONE of these instrumental passages the lead vocalist's mouth is COMPLETELY CLOSED: lips gently together, teeth and tongue NOT visible, jaw relaxed, a calm closed-mouth expression. The lead vocalist does NOT open the mouth, does NOT part the lips, does NOT mouth words, does NOT lip-sync, does NOT hum, does NOT sing along, does NOT breathe through an open mouth, and makes NO mouth movement at all. The lips part and move ONLY while a sung vocal line is actually audible in <Audio 1>. The moment a vocal line begins, the mouth opens in sync; the moment it ends, the mouth closes again IMMEDIATELY and stays closed until the next vocal line. This applies to the intro, to every interlude between lines, and to the outro.",
].join("\n");

export const NO_FACE_CLOSED_MOUTH_TOP = [
  "INTRO / INTERLUDE / OUTRO — NO FACE AND MOUTH COMPLETELY CLOSED (HIGHEST PRIORITY, OVERRIDES EVERYTHING BELOW):",
  "The lead vocalist's face, chin, lips and mouth are NEVER in the frame at any time. <Audio 1> has NO vocals in this shot, so there is no singing and no lip movement: if any part of the face ever appears, the mouth is COMPLETELY CLOSED — lips together, no mouth opening, no mouthing words.",
].join("\n");

const CLOSED_MOUTH_TOP_PREFIXES = [
  "SILENT PASSAGES — MOUTH MUST BE CLOSED",
  "INTRO / INTERLUDE / OUTRO — NO FACE AND MOUTH COMPLETELY CLOSED",
];

/**
 * Prepend the closed-mouth block for silent passages.
 * instrumental / pre_vocal → no-face variant; vocal_enters / vocal_active → singing-safe variant.
 * Idempotent.
 */
export function prependSilentPassageClosedMouth(prompt, vocalMode) {
  const text = String(prompt ?? "");
  if (CLOSED_MOUTH_TOP_PREFIXES.some((prefix) => text.startsWith(prefix))) return text;
  const noVocal = vocalMode === "instrumental" || vocalMode === "pre_vocal";
  const block = noVocal ? NO_FACE_CLOSED_MOUTH_TOP : SILENT_PASSAGE_CLOSED_MOUTH_TOP;
  return `${block}\n\n${text}`;
}

export function getSegmentVocalTiming(segment, note = {}, settings = {}, leadSilenceSec = 0) {
  const duration = Math.max(0.25, Number(segment.duration) || 0.25);
  const segmentStart = Math.max(0, Number(segment.start) || 0);
  const vocalStartOnTrack = Math.max(0, Number(leadSilenceSec) || 0) + Math.max(0, Number(settings.vocalStartSec) || 0);
  if (note.kind === "instrumental") return { mode: "instrumental", vocalStartOnTrack, relativeStart: null };
  if (segmentStart + duration <= vocalStartOnTrack + 0.001)
    return { mode: "pre_vocal", vocalStartOnTrack, relativeStart: null };
  if (segmentStart < vocalStartOnTrack)
    return { mode: "vocal_enters", vocalStartOnTrack, relativeStart: vocalStartOnTrack - segmentStart };
  return { mode: "vocal_active", vocalStartOnTrack, relativeStart: 0 };
}

function segmentShotPlan(segment, duration, performerCount = 1) {
  const index = Math.max(1, Number(segment.index) || 1);
  // Keep very short clips readable, but use the available duration to create
  // real editorial contrast instead of stretching one generic shot. At the
  // 15-second ceiling, four beats are still long enough for H3 to render a
  // distinct action in each beat.
  const shotCount = duration < 4 ? 1 : duration < 8 ? 2 : duration < 12 ? 3 : 4;
  const plans = [
    {
      name: "locked-wide-lead-musician-payoff",
      opening: "locked-off low wide 24 mm full-band establishing frame",
      middle: "locked-off 50 mm three-quarter lead-vocalist close-up from camera-left",
      ending: "locked-off 85 mm close-up of the featured instrumentalist's hands and instrument",
      closing: "locked-off 35 mm frontal lead-vocalist medium shot",
      targets: ["the complete band in a distant full-band establishing composition", "the lead vocalist in a clearly angled three-quarter close-up", "MUSICIAN_CLOSE", "the lead vocalist in a frontal emotional close-up"],
    },
    {
      name: "locked-profile-musician-lead-payoff",
      opening: "locked-off side-profile 35 mm wide stage tableau",
      middle: "locked-off 85 mm side close-up of the featured instrumentalist with compressed background",
      ending: "locked-off high-angle 28 mm audience-side stage geography tableau",
      closing: "locked-off 50 mm lead-vocalist profile close-up from the opposite screen side",
      targets: ["the band in a side-profile wide establishing composition", "MUSICIAN_CLOSE", "the audience and stage relationship in a high-angle wide composition", "the lead vocalist in a profile emotional close-up"],
    },
    {
      name: "locked-audience-lead-musician-wide",
      opening: "locked-off audience-side 28 mm distant stage view",
      middle: "locked-off low-angle 50 mm lead-vocalist close-up",
      ending: "locked-off 100 mm detail of the featured instrumentalist's hands, strings, keys, or drumsticks",
      closing: "locked-off 35 mm medium-wide full-band tableau",
      targets: ["the audience-side relationship to the complete band in a distant wide composition", "the lead vocalist in a low-angle close-up", "MUSICIAN_CLOSE", "the complete band in a medium-wide closing composition"],
    },
    {
      name: "locked-rear-musician-stage-lead",
      opening: "locked-off rear-stage 32 mm wide silhouette and depth composition",
      middle: "locked-off 70 mm side close-up of the featured instrumentalist",
      ending: "locked-off 24 mm elevated stage-geometry wide shot",
      closing: "locked-off 85 mm lead-vocalist frontal close-up",
      targets: ["the full band from a distant rear-stage wide composition", "MUSICIAN_CLOSE", "the stage geometry and audience depth in an elevated wide composition", "the lead vocalist in a tight frontal emotional close-up"],
    },
    {
      name: "locked-high-lead-musician-side",
      opening: "locked-off high-angle 24 mm formation map",
      middle: "locked-off tight 85 mm lead-vocalist eye-line close-up",
      ending: "locked-off 50 mm close-up of the featured instrumentalist's shoulder, hands, and instrument",
      closing: "locked-off 32 mm side wide full-band frame",
      targets: ["the entire formation in a distant high-angle wide composition", "the lead vocalist in a tight eye-line close-up", "MUSICIAN_CLOSE", "the full band in a side-oriented wide closing composition"],
    },
    {
      name: "locked-telephoto-lead-audience-payoff",
      opening: "locked-off long-lens 100 mm layered full-band compression",
      middle: "locked-off 50 mm lead-vocalist three-quarter close-up",
      ending: "locked-off 35 mm audience-side rear-stage medium-wide composition",
      closing: "locked-off 85 mm lead-vocalist frontal close-up",
      targets: ["the full band layered into a distant telephoto composition", "the lead vocalist in a three-quarter close-up", "the audience and rear-stage depth in a medium-wide composition", "the lead vocalist in a frontal closing close-up"],
    },
  ];
  const plan = plans[(index - 1) % plans.length];
  const previous = plans[(index - 2 + plans.length) % plans.length];
  const fractions = shotCount === 2 ? [0.5] : shotCount === 3 ? [0.3, 0.67] : shotCount === 4 ? [0.24, 0.5, 0.76] : [];
  const cuts = [];
  fractions.forEach((fraction, cutIndex) => {
    cuts.push(Math.min(duration - 0.2, Math.max((cuts[cutIndex - 1] || 0) + 0.35, duration * fraction)));
  });
  const cut2 = cuts[0] || null;
  const cut3 = cuts[1] || null;
  const cut4 = cuts[2] || null;
  const targetByShot = shotPlanTargets(plan, performerCount).slice(0, shotCount);
  return {
    index,
    shotCount,
    plan,
    previous,
    cut2,
    cut3,
    cut4,
    targets: targetByShot,
    performerCount,
    timingRule: shotCount === 1
      ? "The segment is very short; use one readable continuous shot and do not force a distracting cut."
      : shotCount === 2
        ? `Use two stable shot beats, cutting once at ${segmentTimestamp(cut2)} after the first musical phrase or action beat; make the second beat a clearly different subject, scale, angle, and lens, not a small crop change.`
        : shotCount === 3
          ? `Use three stable shot beats, cutting at ${segmentTimestamp(cut2)} and ${segmentTimestamp(cut3)} on motivated musical or performance accents; include a lead or instrumentalist close-up and a large change of scale or depth, with no similar adjacent compositions.`
          : `Use four stable shot beats, cutting at ${segmentTimestamp(cut2)}, ${segmentTimestamp(cut3)}, and ${segmentTimestamp(cut4)} on motivated musical or performance accents; include a distant or wide setup, a lead-vocalist close-up, a featured instrumentalist close-up, and a contrasting payoff without repeating adjacent framing.`,
  };
}

function shotPlanTargets(plan, performerCount) {
  const musicianTarget = performerCount > 1
    ? "a distinct close-up of the other instrumentalist or backing performer assigned in the uploaded references"
    : "a tight close-up of the lead performer's assigned instrument and hands";
  return plan.targets.map((target) => target === "MUSICIAN_CLOSE" ? musicianTarget : target);
}

const SHOT_FOCUS_PRESETS = {
  lead: {
    title: "主唱特写",
    target: "the lead vocalist identified by the uploaded performer descriptions",
    action: "Frame the identified lead vocalist as the unmistakable subject; capture expressive eyes, natural breath, microphone distance, and mouth movement driven only by audible vocals. Keep all other performers secondary and never invent lyrics.",
    cameras: ["locked-off 85 mm intimate lead-vocal close-up", "locked-off 50 mm three-quarter lead-vocal close-up", "locked-off 100 mm eye-and-microphone detail", "locked-off 70 mm profile lead-vocal close-up"],
  },
  guitar: {
    title: "吉他手演奏特写",
    target: "the guitarist explicitly identified by the uploaded performer descriptions; if the source is a group reference, isolate its guitar-playing member without changing identity or role",
    action: "Feature the assigned guitarist's face, fretting hand, picking hand, and guitar in a physically credible performance; show only the strings and gestures that match the audible music. Do not transfer the guitar to another member.",
    cameras: ["locked-off 70 mm three-quarter guitarist close-up with guitar neck visible", "locked-off 85 mm side close-up of the guitarist's fretting and picking hands", "locked-off 50 mm low-angle guitarist performance close-up", "locked-off 100 mm detail of guitar strings and the assigned player's hands"],
  },
  drums: {
    title: "鼓手演奏特写",
    target: "the drummer explicitly identified by the uploaded performer descriptions; if the source is a group reference, isolate its drummer without changing identity or role",
    action: "Feature the assigned drummer's face, sticks, hands, and drum kit; show physically credible strikes that follow audible percussion, with sticks contacting the correct drums and cymbals. Do not assign the drum kit to another member.",
    cameras: ["locked-off 70 mm side close-up of the drummer and kit", "locked-off 85 mm detail of drumsticks striking the snare or cymbal", "locked-off 50 mm low-angle drummer portrait framed through the kit", "locked-off 100 mm overhead-leaning detail of the drummer's hands and cymbals"],
  },
  bass: {
    title: "贝斯手演奏特写",
    target: "the bassist explicitly identified by the uploaded performer descriptions; if the source is a group reference, isolate its bass-playing member without changing identity or role",
    action: "Feature the assigned bassist and bass guitar, with credible fretting and plucking synchronized to the audible bass rhythm. Keep the bass with its described owner; do not exchange instruments or member identities.",
    cameras: ["locked-off 70 mm side close-up of the bassist with bass neck visible", "locked-off 85 mm detail of plucking fingers and bass strings", "locked-off 50 mm low-angle bassist performance close-up", "locked-off 100 mm detail of fretting hand on the bass neck"],
  },
  audience: {
    title: "观众反应特写",
    target: "a small, believable group of concert audience members reacting naturally in the foreground while the referenced band and stage remain recognizable in the background",
    action: "Show a concise audience reaction close-up—focused faces, restrained cheering, or raised light sticks—then retain enough stage context to connect the reaction to this performance. Do not add readable signs, lyrics, logos, or a crowd that overwhelms the band.",
    cameras: ["locked-off 85 mm audience reaction close-up with the stage softly visible behind", "locked-off 50 mm side close-up of a few audience silhouettes and light sticks", "locked-off 70 mm over-shoulder audience view toward the stage", "locked-off 35 mm audience-and-stage reaction composition"],
  },
  wide: {
    title: "乐队全景",
    target: "the complete referenced band in its uploaded member order, instrument assignments, and stage positions",
    action: "Keep the complete band formation and stage geography readable; every member retains the instrument and position assigned by the uploaded references. Do not crop out or duplicate performers.",
    cameras: ["locked-off 24 mm full-band wide establishing frame", "locked-off 35 mm side-wide formation frame", "locked-off 28 mm elevated full-stage tableau", "locked-off 32 mm rear-stage wide silhouette and depth composition"],
  },
};

const ACTION_PRESETS = {
  opening_wait: { title: "开场等待", role: "wide", camera: "locked-off 24 mm extreme long shot from the far rear of the venue, framing the full dark stage before any performance light switches on", action: "This is the pre-show opening wait, seen from a distant extreme-wide viewpoint. The stage performance lights remain completely OFF throughout this shot: no spotlights, wash lights, beams, strobes, LED-wall glow, or audience light show. The band members appear only as small, dim human silhouettes marking their assigned stage positions; use only the faintest venue house or safety spill, just enough to suggest occupied positions. Keep every face unreadable and lost in shadow: no identifiable facial features, eyes, expressions, skin detail, or individual portrait framing. Do not reveal or clearly feature every member's face; do not turn the lineup into a row of portraits. Add a very faint, distant, diffuse wash of fans cheering from far across the concert venue to establish a live-show atmosphere; keep every voice indistinct and unintelligible, with no clear words, chants, or foreground calls, and well below the music. The performers wait with instruments ready, making only subtle natural breathing or settling movements; no singing, lip-sync, or dialogue. Do not turn on any stage light during this shot; the next shot may begin the lighting cue." },
  lead_front: { title: "主唱正面近景", role: "lead", camera: "locked-off 85 mm frontal tight close-up", action: "Frame the lead vocalist from the front, capturing expressive eyes, microphone distance, breath, and mouth movement only during audible syllables." },
  lead_three_quarter: { title: "主唱三分之四侧脸特写", role: "lead", camera: "locked-off 70 mm three-quarter close-up from camera-left", action: "Feature the lead vocalist at a three-quarter angle; keep the microphone, facial expression, and natural vocal articulation clear." },
  lead_profile: { title: "主唱侧脸特写", role: "lead", camera: "locked-off 100 mm clean side-profile close-up from camera-right", action: "Capture the lead vocalist's side profile and microphone silhouette, with the jaw and lips following only the audible vocal phrasing." },
  lead_low_angle: { title: "主唱低机位仰拍特写", role: "lead", camera: "locked-off 50 mm low-angle close-up", action: "Frame the lead vocalist from a restrained low angle against the stage lights; preserve a natural face and audio-driven mouth movement." },
  lead_eye_mic: { title: "主唱眼神与麦克风细节", role: "lead", camera: "locked-off 100 mm eye-line and microphone detail", action: "Hold a tight detail on the lead vocalist's eyes, microphone, and subtle breath; do not crop the mouth when audible singing is present." },
  guitar_full: { title: "吉他手全身演奏特写", role: "guitar", camera: "locked-off 50 mm full-body guitarist portrait", action: "Show the assigned guitarist head-to-toe with the complete guitar and readable stance; keep the guitar attached to its described owner and strumming physically credible." },
  guitar_hands: { title: "吉他手手部指法特写", role: "guitar", camera: "locked-off 100 mm macro close-up of fretting and picking hands", action: "Show the assigned guitarist's fretting and picking hands on the correct guitar strings, with physically accurate finger placement synchronized to the music." },
  drums_full: { title: "鼓手全身演奏特写", role: "drums", camera: "locked-off 50 mm full-body drummer portrait framed with the complete kit", action: "Show the assigned drummer head-to-toe behind the complete drum kit, preserving posture and credible stick movement synchronized to audible percussion." },
  drums_hands: { title: "鼓手手部鼓槌特写", role: "drums", camera: "locked-off 100 mm detail of drumsticks, hands, snare, and cymbal", action: "Show the assigned drummer's hands and sticks striking the correct drum or cymbal in time; preserve contact points and realistic rebound." },
  bass_full: { title: "贝斯手全身演奏特写", role: "bass", camera: "locked-off 50 mm full-body bassist portrait", action: "Show the assigned bassist head-to-toe with the complete bass guitar, stable stance, and credible performance; do not exchange the instrument owner." },
  bass_hands: { title: "贝斯手手部指法特写", role: "bass", camera: "locked-off 100 mm close-up of plucking fingers and bass fretboard", action: "Show the assigned bassist's plucking and fretting hands on the bass strings, following the audible rhythm with correct finger placement." },
  audience: { title: "观众反应近景", role: "audience", camera: "locked-off 85 mm close-up of a few audience members with the stage softly visible behind", action: "Show a small believable audience reaction and light sticks, retaining recognizable stage context without overwhelming the band." },
  band_wide: { title: "乐队全景", role: "wide", camera: "locked-off 24 mm distant full-band establishing frame", action: "Show all referenced members in their assigned order, roles, instruments, and stage positions; keep the complete stage geography readable." },
};

function performerForRole(role, performers) {
  const patterns = {
    lead: [/主唱|主唱兼|lead\s*vocal|vocalist|singer/i],
    guitar: [/吉他手|吉他|guitarist|guitar\s*player/i],
    drums: [/鼓手|架子鼓|drummer|drums?/i],
    bass: [/贝斯手|贝斯|bass\s*player|bassist/i],
  };
  if (role === "audience" || role === "wide") return null;
  const patternsForRole = patterns[role] || [];
  const candidates = performers.filter(({ asset }) => patternsForRole.some((pattern) => pattern.test(`${clean(asset.description)} ${clean(asset.name)}`)));
  if (!candidates.length) throw new Error(`当前人物素材描述中找不到${({ lead: "主唱", guitar: "吉他手", drums: "鼓手", bass: "贝斯手" })[role] || role}，请先补全素材角色描述`);
  // Prefer an explicitly named role over a performer who merely holds that instrument.
  const explicit = candidates.filter(({ asset }) => {
    const description = `${clean(asset.description)} ${clean(asset.name)}`;
    return role === "guitar" ? /吉他手|guitarist|guitar\s*player/i.test(description)
      : role === "lead" ? /主唱|lead\s*vocal|vocalist|singer/i.test(description)
        : role === "drums" ? /鼓手|drummer/i.test(description)
          : /贝斯手|bassist|bass\s*player/i.test(description);
  });
  return (explicit.length ? explicit : candidates)[0];
}

function actionTarget(action, performers, memberId) {
  if (action.role === "audience") return "a few believable audience members in the foreground, with the referenced stage visible behind";
  if (action.role === "wide") return `the complete band (${performers.map(({ subjectIndex }) => `<Subject ${subjectIndex}>`).join(", ")}) in the uploaded member order and assigned stage positions`;
  const rolePatterns = { lead: /主唱|lead\s*vocal|vocalist|singer/i, guitar: /吉他手|吉他|guitarist|guitar\s*player/i, drums: /鼓手|架子鼓|drummer|drums?/i, bass: /贝斯手|贝斯|bass\s*player|bassist/i };
  const performer = memberId
    ? performers.find(({ asset }) => String(asset.id || "") === String(memberId) && rolePatterns[action.role]?.test(`${clean(asset.description)} ${clean(asset.name)}`)) || performerForRole(action.role, performers)
    : performerForRole(action.role, performers);
  const assetLabel = clean(performer.asset.name, clean(performer.asset.description).split(/[，,。；;]/)[0]);
  return `<Subject ${performer.subjectIndex}> (${assetLabel}, the ${action.role === "lead" ? "lead vocalist" : action.role === "guitar" ? "guitarist" : action.role === "drums" ? "drummer" : "bassist"} identified by <Picture ${performer.pictureIndex}>)`;
}

export function defaultBandMvActions(shotType = "auto", duration = 10) {
  const seconds = Math.max(0.25, Number(duration) || 0.25);
  const count = Math.max(1, seconds >= 8 ? 3 : seconds >= 4 ? 2 : 1);
  const sequences = {
    auto: ["band_wide", "lead_three_quarter", "guitar_hands"],
    lead: ["lead_front", "lead_three_quarter", "lead_profile", "lead_low_angle", "lead_eye_mic"],
    guitar: ["guitar_full", "guitar_hands", "guitar_full"],
    drums: ["drums_full", "drums_hands", "drums_full"],
    bass: ["bass_full", "bass_hands", "bass_full"],
    audience: ["audience", "band_wide", "audience"],
    wide: ["band_wide", "lead_three_quarter", "band_wide"],
  };
  const targetCount = shotType === "lead" && seconds >= 1.5
    ? Math.min(5, Math.max(3, count))
    : ["guitar", "drums", "bass"].includes(shotType) && seconds >= 1
      ? Math.max(2, count)
      : count;
  const chosen = (sequences[shotType] || sequences.auto).slice(0, targetCount);
  return chosen.map((type) => ({ type, duration: Number((Number(duration) / count).toFixed(3)) }));
}

function inferShotType(target = "") {
  if (/audience/i.test(target)) return "观众反应特写";
  if (/lead vocalist/i.test(target)) return "主唱特写";
  if (/band|full.band|complete band|formation/i.test(target)) return "乐队全景";
  if (/instrumentalist|instrument|hands|musician/i.test(target)) return "乐手演奏特写";
  return "演出镜头";
}

export function buildStandardBandMvPrompt({ projectName, segment, note = {}, assets = [], settings = {}, leadSilenceSec = 0 }) {
  const usableAssets = assets.filter((asset) => asset?.mediaType !== "audio");
  const performers = usableAssets
    .map((asset, index) => ({ asset, pictureIndex: index + 1, subjectIndex: index + 1 }))
    .filter(({ asset }) => asset.category !== "场景");
  const scenes = usableAssets
    .map((asset, index) => ({ asset, pictureIndex: index + 1, subjectIndex: index + 1 }))
    .filter(({ asset }) => asset.category === "场景");

  if (!performers.length) throw new Error("乐队 MV 提示词至少需要一张人物素材");
  if (!scenes.length) throw new Error("乐队 MV 提示词至少需要一张场景素材");

  const duration = Math.max(0.25, Number(segment.duration) || 0.25);
  const segmentLabel = String(segment.index || 1).padStart(2, "0");
  const lead = `<Subject ${performers[0].subjectIndex}>`;
  const secondary = performers[1] ? `<Subject ${performers[1].subjectIndex}>` : lead;
  const performerLabels = performers.map(({ subjectIndex }) => `<Subject ${subjectIndex}>`).join(", ");
  const sceneLabels = scenes.map(({ subjectIndex }) => `<Subject ${subjectIndex}>`).join(", ");
  const primaryScene = scenes[0];
  const shotPlan = segmentShotPlan(segment, duration, performers.length);
  const customActions = Array.isArray(note.shotActions)
    ? note.shotActions.map((action) => ({ ...action, preset: ACTION_PRESETS[action?.type] })).filter((action) => action.preset).slice(0, 8)
    : [];
  const hasOpeningWait = customActions.some((action) => action.type === "opening_wait");
  if (customActions.length) {
    shotPlan.shotCount = customActions.length;
    shotPlan.targets = customActions.map((action) => actionTarget(action.preset, performers, action.memberId));
    const customCuts = [];
    let elapsed = 0;
    customActions.slice(0, -1).forEach((action) => {
      elapsed += Math.max(0.25, Number(action.duration) || 0.25);
      customCuts.push(Math.min(duration - 0.1, elapsed));
    });
    shotPlan.cut2 = customCuts[0] ?? null;
    shotPlan.cut3 = customCuts[1] ?? null;
    shotPlan.cut4 = customCuts[2] ?? null;
    shotPlan.timingRule = `Use the user's ${customActions.length}-action shot sequence with the individually assigned durations: ${customActions.map((action) => `${action.preset.title} ${Number(action.duration).toFixed(2)} seconds`).join(" → ")}. Cut at each listed boundary; fit the final action exactly to the ${duration.toFixed(3)}-second segment.`;
  }
  const shotFocus = SHOT_FOCUS_PRESETS[note.shotType] || null;
  if (shotFocus && !customActions.length) {
    shotPlan.plan = {
      ...shotPlan.plan,
      opening: shotFocus.cameras[0],
      middle: shotFocus.cameras[1],
      ending: shotFocus.cameras[2],
      closing: shotFocus.cameras[3],
    };
    shotPlan.targets = Array.from({ length: shotPlan.shotCount }, () => shotFocus.target);
    shotPlan.timingRule = `${shotPlan.timingRule} Primary shot type: ${shotFocus.title}. Keep this selected subject/action as the segment's visual anchor while varying shot size, angle, depth, and camera side at every cut.`;
  }
  const lyric = clean(note.lyrics);
  // SEG 01 is always the visual opening/prelude, even when the user trims
  // the source track and its absolute start is no longer 00:00.
  const isOpeningPrelude = Number(segment.index || 0) === 1;
  const direction = clean(
    note.direction,
    shotPlan.shotCount === 1
      ? "Use one readable continuous preparation or performance beat; do not force a cut into a very short segment."
      : shotPlan.shotCount === 2
        ? "Build two clearly different shot beats with one motivated cut after the first musical or action beat."
        : "Build a clear multi-shot performance arc with a strong change of scale, angle, and camera placement at each cut while keeping each shot mostly stable and readable.",
  );
  const style = clean(settings.style, DEFAULT_STYLE);
  const members = clean(settings.members, DEFAULT_MEMBERS);
  const stage = clean(settings.stage, DEFAULT_STAGE);
  const wardrobe = clean(settings.wardrobe, DEFAULT_WARDROBE);
  const performance = clean(settings.performance, DEFAULT_PERFORMANCE);
  const continuity = clean(settings.continuity, DEFAULT_CONTINUITY);
  const vocalTiming = isOpeningPrelude
    ? { ...getSegmentVocalTiming(segment, note, settings, leadSilenceSec), mode: "pre_vocal", relativeStart: null }
    : getSegmentVocalTiming(segment, note, settings, leadSilenceSec);

  const definitions = usableAssets.map((asset, index) => subjectDefinition(asset, index + 1, index + 1));
  const retentions = usableAssets.map((asset, index) =>
    retentionLine(asset, index + 1, index + 1, Array.from({ length: shotPlan.shotCount }, (_, shotIndex) => `[Shot ${shotIndex + 1}]`).join(", ") + " as visible or compositionally relevant"),
  );
  const lyricInstruction = isOpeningPrelude
    ? "This opening prelude is preparation only. Do not perform, lip-sync, or display the lyric text in this segment; any supplied lyric note belongs to a later segment and must not trigger mouth movement here."
    : lyric
      ? `The complete sung phrase is <d>[${lyricLanguage(lyric)}] ${lyric}</d>. Preserve its exact words, pronunciation, phrase timing, and release from <Audio 1>; every visible singing mouth follows the audible syllable attacks without inventing lyrics.`
      : note.kind === "instrumental"
        ? "This is an instrumental passage. All visible mouths remain naturally closed except for nonverbal performance breathing; do not invent singing or dialogue."
        : "No lyric transcript is supplied. Follow <Audio 1>'s audible vocal syllables and phrase boundaries without inventing, displaying, or paraphrasing lyrics.";
  const vocalGate = vocalTiming.mode === "instrumental"
    ? "This entire segment is instrumental: every performer keeps naturally closed lips and never mimics singing; use only breathing, eye focus, posture, restrained body rhythm, and physically credible instrument performance."
    : vocalTiming.mode === "pre_vocal"
      ? "No audible vocal occurs in this segment: the lead never sings or lip-syncs. Keep the mouth naturally closed and stage an intentional pre-vocal introduction with a composed hero pose, calm breathing, focused gaze, microphone held away from the lips or hands prepared on the instrument, and restrained movement driven only by the music."
      : vocalTiming.mode === "vocal_enters"
        ? `The lead begins singing only when the first audible vocal syllable in <Audio 1> starts at ${segmentTimestamp(vocalTiming.relativeStart)}. Before that exact moment, keep the mouth naturally closed and use an intentional pre-vocal pose, controlled breathing, eye focus, and instrument or microphone preparation. At the audible onset, begin natural mouth and jaw articulation; never anticipate the voice.`
      : "The lead sings only while a vocal is audibly present in <Audio 1>. Every mouth opening, jaw motion, breath, syllable attack, hold, and phrase release must be driven by that audio signal; during any vocal pause, the lips settle naturally closed and never continue phantom singing.";

  const adjacentCutRule = isOpeningPrelude
    ? "This is the first segment and must function as a prelude: begin with a deliberate preparation action, not a singing performance. Keep every mouth closed and do not lip-sync, even if a vocal appears later in the source file; the next segment will take over audible singing. Keep the opening composition stable and let the preparation action, not camera motion, carry the beat."
    : `This is segment ${segmentLabel}. Use the ${shotPlan.plan.name} camera grammar and make the transition from the previous segment visibly large through a new subject, scale, angle, or camera placement: the previous pattern is ${shotPlan.previous.name}, so do not reuse its opening scale, lens family, camera direction, or subject focus. Change at least three of shot size, subject identity, camera height, screen side, lens compression, depth relationship, and axis while preserving the stage geography and performer identity; movement direction is only a secondary accent, never continuous motion. Within this segment, do not repeat the same framing: rotate between ${shotPlan.targets.join(", ")}.`;
  const hardCutContract = "Adjacent-shot hard-cut contract: every neighboring shot must differ in at least three visual dimensions, including at least one of subject identity, shot size, lens family, camera height, screen side, depth relationship, or axis. Never place the same subject at the same scale with the same lens family in consecutive shots. Use a motivated hard cut on the musical accent; do not carry one continuous camera move across the cut.";
  const shotTitle = (shotIndex) => customActions[shotIndex]?.preset.title || shotFocus?.title || inferShotType(shotPlan.targets[shotIndex] || "");
  const shotAction = shotFocus?.action || "Use the uploaded member and scene descriptions to keep this action physically credible, recognizable, and consistent with the assigned roles.";
  const openingAction = isOpeningPrelude
    ? shotFocus
      ? `This opening prelude is preparation only. Keep the lead vocalist naturally closed-lipped and do not lip-sync; ${shotAction}`
      : "The lead performs a deliberate pre-vocal preparation action: hears the opening music, adjusts posture, checks the microphone or instrument, takes one controlled breath, and fixes a focused gaze; keep lips naturally closed."
    : "On the opening musical accent from <Audio 1>, stage lights and performer movement begin in a physically plausible way.";
  const shotSections = customActions.length ? customActions.map((action, index) => {
    const preset = action.preset;
    const target = shotPlan.targets[index];
    const start = customActions.slice(0, index).reduce((sum, prior) => sum + Math.max(0.25, Number(prior.duration) || 0.25), 0);
    const cameraBase = preset.camera.replace(/^locked-off\s*/i, "");
    const moveType = action.moveType || "locked";
    const moveDuration = Math.max(0, Math.min(Number(action.duration) || 0, Number(action.moveDuration) || 0));
    const moveDescriptions = {
      slow_push: "a slow, straight push-in",
      slow_pull: "a slow, straight pull-back",
      pan_left: "a slow pan to camera-left",
      pan_right: "a slow pan to camera-right",
      tilt_up: "a slow upward tilt",
      tilt_down: "a slow downward tilt",
    };
    const camera = moveType === "locked" || !moveDescriptions[moveType]
      ? `locked-off ${cameraBase}`
      : `stable tripod ${cameraBase}; during the first ${moveDuration.toFixed(2)} seconds, perform ${moveDescriptions[moveType]}, then settle into a fully locked composition for the remainder of this shot`;
    const intro = index === 0 ? "" : `At ${segmentTimestamp(start)}, hard cut from the previous action; change subject or framing, lens scale, angle, and depth clearly. `;
    const scene = index === 0 ? ` Establish ${sceneLabels}, using <Picture ${primaryScene.pictureIndex}> as the primary spatial and lighting reference without copying it as a first frame.` : "";
    const vocal = action.type === "opening_wait"
      ? " This is a pre-show waiting shot: all visible performers keep their mouths naturally closed and do not sing, lip-sync, or speak."
      : preset.role === "lead"
      ? ` ${vocalGate} ${lyricInstruction}`
      : " Keep the lead vocalist in any background naturally lip-synced only to audible vocals; never show phantom singing during silence.";
    return `[Shot ${index + 1}] 【动作类型：${preset.title}】 ${intro}${camera} focuses on ${target}.${scene} ${preset.action}${vocal} Hold this distinct composition for ${Math.max(0.25, Number(action.duration) || 0.25).toFixed(2)} seconds. Preserve identity, instrument ownership, stage geography, and natural motion blur.`;
  }) : [
    `[Shot 1] 【动作类型：${shotTitle(0)}】 ${shotPlan.plan.opening} establishes ${sceneLabels}, using <Picture ${primaryScene.pictureIndex}> as the primary spatial and lighting reference without copying it as a first frame. ${shotFocus ? `${shotAction} The selected segment focus is ${shotFocus.target}.` : `Show ${shotPlan.shotCount === 1 ? "the most important readable action" : "the complete readable band formation"} with ${performerLabels} in the positions and roles stated by the uploaded descriptions and global member rules.`} ${openingAction} Musicians may play only what is audible. Hands remain correctly connected to microphones, drumsticks, keys, strings, and instruments; no member or instrument changes owner.`,
  ];
  if (!customActions.length && shotPlan.shotCount >= 2) {
    shotSections.push(
      `[Shot 2] 【动作类型：${shotTitle(1)}】 At ${segmentTimestamp(shotPlan.cut2)}, hard cut to ${shotPlan.plan.middle} focused on ${shotFocus?.target || secondary}. The editorial target is ${shotPlan.targets[1]}; ${shotFocus ? shotAction : `make the change obvious from Shot 1 through a different subject, scale, camera height, lens family, and screen side, not a small crop adjustment or a continued move. If ${secondary} is the lead, its pose, gaze, breath, microphone distance, mouth, and jaw obey the vocal timing gate exactly: keep closed lips before vocals and during pauses; if it is another performer, show only that person's assigned instrument and physically credible playing while the lead remains recognizable in the composition.`} ${lyricInstruction}`,
    );
  }
  if (!customActions.length && shotPlan.shotCount >= 3) {
    shotSections.push(
      `[Shot 3] 【动作类型：${shotTitle(2)}】 At ${segmentTimestamp(shotPlan.cut3)}, hard cut on a strong beat to ${shotPlan.plan.ending}. The editorial target is ${shotPlan.targets[2]}; ${shotFocus ? shotAction : "show a clearly changed spatial relationship and depth, not another front-facing portrait."} Keep the referenced performers' identities, positions, and instruments stable, show only the subjects and stage relationships appropriate to this shot, and do not invent readable signs or unrelated people. ${lead} follows only the audible vocal state from <Audio 1>, never phantom-singing through silence or instrumental gaps.`,
    );
  }
  if (!customActions.length && shotPlan.shotCount >= 4) {
    shotSections.push(
      `[Shot 4] 【动作类型：${shotTitle(3)}】 At ${segmentTimestamp(shotPlan.cut4)}, make a final hard change to ${shotPlan.plan.closing}. The editorial target is ${shotPlan.targets[3]}; ${shotFocus ? shotAction : "use a distinctly different lens distance, subject relationship, and screen direction from Shot 3, then settle instead of adding another small pan."} ${lead}'s mouth, jaw, breath, gaze, and microphone distance remain driven only by <Audio 1>. End at ${segmentTimestamp(duration)} on a stable composition that keeps ${shotFocus?.target || "the complete formation"} readable, preserves all instruments and stage geography, follows the audible phrase boundary, and gives the next segment a clean continuation pose.`,
    );
  }

  return prependSilentPassageClosedMouth([
    "subject_definitions:",
    ...definitions,
    `<Audio 1> is the exact exported ${duration.toFixed(3)}-second source music segment from the current edited SOURCE TRACK. Preserve the complete music, silence, lead vocal, rhythm, phrasing, dynamics, loudness, and timing without replacement or remixing. It is the sole authoritative trigger for singing: visible mouths may sing only while vocals are audibly present in <Audio 1>.`,
    "",
    "summary:",
    `[reference generation + audio reuse] Create a ${duration.toFixed(3)}-second 16:9 photorealistic live-action band-performance MV shot for segment ${segmentLabel} of “${clean(projectName, "Band MV")}”. ${performerLabels} perform in ${sceneLabels}; ${lead} is the visual lead unless the segment direction states otherwise. Reuse <Audio 1> as the complete final soundtrack and do not use any uploaded image as a literal first frame. ${shotPlan.timingRule}`,
    "",
    "retention_analysis:",
    ...retentions,
    "<Audio 1>: fully_copy - reuse the exact source signal as the complete synchronized final soundtrack, preserving its vocal identity, instruments, mix balance, tempo, beat, phrase ending, dynamics, and duration.",
    "",
    "detailed_description:",
    `The target video uses ${style}. It must look like footage captured by a professional cinema camera at a real concert, never anime, illustration, game art, doll-like CGI, or a character sheet. ${members} ${stage} ${wardrobe} ${performance}`,
    `Camera stability rule: ${clean(settings.cameraStability, DEFAULT_CAMERA_STABILITY)}`,
    `Vocal timing gate: ${vocalGate}`,
    `Segment-specific direction: ${direction}`,
    `Camera timing and adjacency rule: ${adjacentCutRule} ${hardCutContract}`,
    ...shotSections,
    `Continuity: ${continuity} Preserve the previous segment's exit pose only as a continuity anchor, but make this segment's first composition and stable camera treatment visibly different. Do not reproduce reference-sheet backgrounds, printed labels, signatures, logos, subtitles, captions, lyric text, watermarks, or other readable text. Do not create extra musicians, duplicate performers, exchange faces, swap instruments, move a member away from the described role, deform hands, or turn an instrumental band performance into unrelated choreography.`,
    "",
    "overall_soundscape:",
    hasOpeningWait
      ? "<Audio 1> is the authoritative synchronized soundtrack. Preserve the original vocal, instruments, mix balance, timing, phrase ending, dynamics, and loudness relationships exactly. Only during the shot labeled 开场等待, add a very faint, distant, diffuse crowd cheer as venue ambience: voices must remain indistinct and unintelligible, with no clear words, chants, applause, or foreground calls, and must stay well below the music. Do not continue the crowd sound into later shots. Elsewhere, add only extremely subtle natural stage-room reflections when necessary."
      : "<Audio 1> is the authoritative synchronized soundtrack. Preserve the original vocal, instruments, mix balance, timing, phrase ending, dynamics, and loudness relationships exactly. Add only extremely subtle natural stage-room reflections when necessary; no crowd chanting, dialogue, applause, or unrelated effects may compete with the music.",
    "",
    "non_diegetic_music:",
    "Use <Audio 1> unchanged as the complete final music track. Do not compose, replace, extend, shorten, fade, remix, time-stretch, pitch-shift, or add a second music layer. After video generation, restore the exported original segment as the final master audio and remove any generated audio track.",
  ].join("\n"), vocalTiming.mode);
}

export const BAND_MV_PROMPT_TEMPLATE_VERSION = "band-live-ref2va-v8-timed-multi-action-role-mapping";

const FOLK_NO_INVENTED_MIC =
  "Do not invent a microphone, microphone stand, boom arm, or other mic hardware unless it is visibly present in the scene reference; keep only the props shown there, such as the acoustic guitar.";

const FOLK_CLOSEUP_SCENE_HOLD =
  "Even in a tight facial close-up, keep the referenced scene softly visible in the background—the same location, lighting, and props; never an indoor gray stage, theatrical stage lighting, or a black studio void. " + FOLK_NO_INVENTED_MIC;

const FOLK_CLOSEUP_SCENE_CAMERA_TAIL =
  "keep the referenced scene softly visible in the background (same location, lighting, and props; never an indoor gray stage, theatrical stage lighting, or a black studio void); " + FOLK_NO_INVENTED_MIC;

const FOLK_SOLO_STYLE =
  "premium photorealistic live-action folk performance cinematography with one real adult soloist, natural skin texture, physically accurate hair, fabric, wood and metal of an acoustic guitar, environmental light, reflections, lens behavior, and motion blur";

const FOLK_SOLO_PERFORMANCE =
  "Keep acoustic-guitar playing physically credible and synchronized to the beat. When vocals are audible in <Audio 1>, the soloist's mouth, jaw, breath, and shoulders follow the sung phrasing; when vocals are absent, lips stay naturally closed.";

const FOLK_SOLO_CAMERA =
  "When vocals are audible in <Audio 1> and the soloist is singing, keep the camera completely locked-off on a tripod for the entire shot: no pan, tilt, roll, zoom, push-in, pull-out, handheld shake, drift, or micro-adjustment; only the performer may move. Use a reasoned mix of facial close-ups and upper-body singing close-ups so lip sync stays readable; do not use landscape wides during sung lyrics. When vocals are absent, use locked-off wide venue/landscape or guitar-hands coverage only, never a singer face close-up. Create editorial rhythm through motivated hard cuts at lyric-phrase boundaries, changing scale and angle between face close-up and upper-body singing, and reserving wides for passages with no lyrics.";

const DUAL_SHEET_RE = /character\s*sheet|人设表|reference\s*sheet|left\s*panel|right\s*panel|双人构图|两个一样|two\s+(identical\s+)?(copies|figures|people|persons)|split\s*panel/i;

function assertFolkSoloAssets(assets) {
  const usable = assets.filter((asset) => asset?.mediaType !== "audio");
  const performers = usable.filter((asset) => asset.category !== "场景");
  const scenes = usable.filter((asset) => asset.category === "场景");
  if (!performers.length) throw new Error("民谣独唱 MV 提示词至少需要一张人物素材");
  if (!scenes.length) throw new Error("民谣独唱 MV 提示词至少需要一张场景素材");
  for (const asset of performers) {
    const blob = `${clean(asset.description)} ${clean(asset.name)}`;
    if (DUAL_SHEET_RE.test(blob)) {
      throw new Error("folk-solo 禁止双人构图/人设表参考图：请改用单人单镜头定妆（dual character sheet rejected）");
    }
  }
  return { usable, performers: performers.map((asset, index) => {
    const pictureIndex = usable.indexOf(asset) + 1;
    return { asset, pictureIndex, subjectIndex: pictureIndex };
  }), scenes: scenes.map((asset) => {
    const pictureIndex = usable.indexOf(asset) + 1;
    return { asset, pictureIndex, subjectIndex: pictureIndex };
  }) };
}


function folkPhraseAwareCuts(duration, shotCount, phraseEndsSec = []) {
  const ends = (Array.isArray(phraseEndsSec) ? phraseEndsSec : [])
    .map(Number)
    .filter((time) => Number.isFinite(time) && time > 0.4 && time < duration - 0.15)
    .sort((a, b) => a - b);
  const unique = [];
  for (const time of ends) {
    if (!unique.length || time - unique[unique.length - 1] >= 0.4) unique.push(time);
  }
  const maxCuts = Math.max(0, (shotCount || 1) - 1);
  if (unique.length && maxCuts > 0) {
    let chosen = unique;
    if (unique.length > maxCuts) {
      chosen = [];
      for (let step = 1; step <= maxCuts; step += 1) {
        const index = Math.min(unique.length - 1, Math.max(0, Math.round((step * unique.length) / (maxCuts + 1)) - 1));
        const time = unique[index];
        if (!chosen.includes(time)) chosen.push(time);
      }
      if (chosen.length < maxCuts) {
        for (const time of unique) {
          if (chosen.length >= maxCuts) break;
          if (!chosen.includes(time)) chosen.push(time);
        }
      }
      chosen.sort((a, b) => a - b);
    }
    return chosen.slice(0, maxCuts);
  }
  const fractions = shotCount === 2 ? [0.5] : shotCount === 3 ? [0.34, 0.68] : shotCount === 4 ? [0.25, 0.5, 0.75] : [];
  const cuts = [];
  fractions.forEach((fraction, cutIndex) => {
    cuts.push(Math.min(duration - 0.2, Math.max((cuts[cutIndex - 1] || 0) + 0.4, duration * fraction)));
  });
  return cuts;
}

function folkSoloShotPlan(segment, duration, vocalMode, relativeStart = null, phraseEndsSec = []) {
  const index = Math.max(1, Number(segment.index) || 1);
  const shotCount = duration < 4 ? 1 : duration < 8 ? 2 : duration < 12 ? 3 : 4;
  const instrumentalPlans = [
    {
      name: "folk-instrumental-wide-hands",
      cameras: [
        "locked-off 24 mm distant venue/landscape establishing frame with the soloist small in frame or only as a non-facial silhouette",
        "locked-off 100 mm acoustic-guitar fretting and strumming hands detail",
        "locked-off 35 mm wide environmental geography shot emphasizing place, light, and guitar body—not the face",
        "locked-off 85 mm instrument/wood-grain and string vibration detail",
      ],
      targets: [
        "the performance venue or landscape in a distant wide establishing composition without a singer face close-up",
        "the soloist's acoustic-guitar hands and strings only",
        "the venue/landscape relationship with guitar body readable and no face close-up",
        "tight instrument and hands detail only",
      ],
      titles: ["场地远景", "琴弦手部特写", "场地远景", "乐器细节"],
    },
    {
      name: "folk-instrumental-hands-wide",
      cameras: [
        "locked-off 90 mm acoustic-guitar hands and fretboard detail",
        "locked-off 28 mm wide shore/venue establishing frame",
        "locked-off 100 mm bridge, strings, and picking-hand detail",
        "locked-off 32 mm wide environmental closing frame without face CU",
      ],
      targets: [
        "guitar hands and strings only",
        "wide venue establishing composition with no singer face close-up",
        "instrument detail only",
        "wide venue closing composition without face close-up",
      ],
      titles: ["琴弦手部特写", "场地远景", "乐器细节", "场地远景"],
    },
  ];
  const vocalPlans = [
    {
      name: "folk-vocal-face-priority",
      cameras: [
        "completely locked-off static 85 mm soloist facial close-up for lip sync; no pan, tilt, zoom, push-in, or handheld movement; " + FOLK_CLOSEUP_SCENE_CAMERA_TAIL,
        "completely locked-off static 50 mm three-quarter upper-body singing close-up with guitar and a readable face; no camera movement; " + FOLK_CLOSEUP_SCENE_CAMERA_TAIL,
        "completely locked-off static 100 mm intimate eye-and-mouth close-up; no camera movement; " + FOLK_CLOSEUP_SCENE_CAMERA_TAIL,
        "completely locked-off static 70 mm frontal facial close-up payoff; no camera movement; " + FOLK_CLOSEUP_SCENE_CAMERA_TAIL,
      ],
      targets: [
        "prefer singer face close-up for lip sync",
        "upper-body singing close-up of the soloist with a readable face",
        "tight facial close-up emphasizing mouth and eyes",
        "prefer singer face close-up payoff",
      ],
      titles: ["歌手面部特写", "半身弹唱特写", "歌手面部特写", "歌手面部特写"],
    },
    {
      name: "folk-vocal-close-then-upper",
      cameras: [
        "completely locked-off static 70 mm frontal facial close-up of the soloist; no camera movement; " + FOLK_CLOSEUP_SCENE_CAMERA_TAIL,
        "completely locked-off static 50 mm upper-body singing close-up with guitar and a readable face; no camera movement; " + FOLK_CLOSEUP_SCENE_CAMERA_TAIL,
        "completely locked-off static 100 mm intimate eye-and-mouth close-up; no camera movement; " + FOLK_CLOSEUP_SCENE_CAMERA_TAIL,
        "completely locked-off static 50 mm three-quarter singing close-up payoff with a readable face; no camera movement; " + FOLK_CLOSEUP_SCENE_CAMERA_TAIL,
      ],
      targets: [
        "prefer singer face close-up for lip sync",
        "upper-body singing close-up of the soloist with a readable face",
        "tight facial close-up emphasizing mouth and eyes",
        "upper-body singing close-up payoff with a readable face",
      ],
      titles: ["歌手面部特写", "半身弹唱特写", "歌手面部特写", "半身弹唱特写"],
    },
  ];
  const noFace = vocalMode === "instrumental" || vocalMode === "pre_vocal";
  const enterAt = vocalMode === "vocal_enters" && relativeStart != null ? Math.max(0.5, Number(relativeStart) || 0) : null;
  const plans = noFace ? instrumentalPlans : vocalPlans;
  const plan = plans[(index - 1) % plans.length];
  const previous = plans[(index - 2 + plans.length) % plans.length];
  let cuts = [];
  if (enterAt != null && shotCount >= 2) {
    // First hard cut lands at/after vocal onset; earlier coverage stays wide/hands.
    const first = Math.min(duration - 0.25, Math.max(0.5, enterAt));
    cuts = [first];
    if (shotCount >= 3) cuts.push(Math.min(duration - 0.2, first + (duration - first) * 0.5));
    if (shotCount >= 4) cuts.push(Math.min(duration - 0.15, first + (duration - first) * 0.75));
  } else {
    cuts = folkPhraseAwareCuts(duration, shotCount, phraseEndsSec);
  }
  const cameras = plan.cameras.slice(0, shotCount);
  const targets = plan.targets.slice(0, shotCount);
  const titles = plan.titles.slice(0, shotCount);
  const faceSafe = [];
  if (enterAt != null) {
    // Force pre-vocal shots to instrumental vocabulary.
    for (let i = 0; i < shotCount; i += 1) {
      const startsAt = i === 0 ? 0 : cuts[i - 1];
      if (startsAt + 0.05 < enterAt) {
        cameras[i] = instrumentalPlans[0].cameras[i % 2];
        targets[i] = instrumentalPlans[0].targets[i % 2];
        titles[i] = instrumentalPlans[0].titles[i % 2];
        faceSafe[i] = true;
      } else {
        cameras[i] = vocalPlans[0].cameras[i % 3];
        targets[i] = vocalPlans[0].targets[i % 3];
        titles[i] = vocalPlans[0].titles[i % 3];
        faceSafe[i] = false;
      }
    }
  } else {
    for (let i = 0; i < shotCount; i += 1) faceSafe[i] = noFace;
  }
  const phraseCutRule =
    "Never cut in the mid-lyric line or mid-syllable. Place every hard cut only on a phrase boundary, breath, or vocal gap in <Audio 1>; if a planned cut time falls inside a sung word, delay or advance it to the nearest phrase/breath/vocal gap.";
  const modeRule = noFace
    ? "Instrumental/no-vocal shot vocabulary only: wide venue/landscape establishing OR acoustic-guitar hands/instrument detail. Do not frame the soloist's face; never use a singer face close-up while there is no audible vocal."
    : enterAt != null
      ? `Vocal-enters hybrid: before ${segmentTimestamp(enterAt)} use only wide venue or guitar-hands coverage with no singer face close-up; after the audible vocal onset prefer singer face close-ups for lip sync.`
      : "Vocal-active shot vocabulary: keep the camera completely locked-off and static. Use a reasoned mix of singer face close-ups and upper-body singing close-ups so lip sync to <Audio 1> stays readable; do not use landscape wides while lyrics are being sung. Guitar hands are a brief accent between phrases only.";
  return {
    shotCount,
    plan: enterAt != null ? { name: "folk-vocal-enters-hybrid" } : plan,
    previous,
    cut2: cuts[0] || null,
    cut3: cuts[1] || null,
    cut4: cuts[2] || null,
    targets,
    titles,
    cameras,
    faceSafe,
    timingRule:
      (shotCount === 1
        ? "The segment is very short; use one readable continuous shot and do not force a distracting cut. "
        : `Use ${shotCount} stable shot beats with motivated hard cuts` +
          (shotCount >= 2 ? ` near ${cuts.map(segmentTimestamp).join(", ")}` : "") +
          ". ") +
      phraseCutRule +
      " " +
      modeRule,
  };
}

function folkSoloSubjectDefinition(asset, pictureIndex, subjectIndex) {
  if (asset.category === "场景") {
    return `<Subject ${subjectIndex}> is the folk performance environment shown in <Picture ${pictureIndex}>: ${clean(asset.description, "An uploaded outdoor or intimate venue whose geography, light, and palette must be preserved.")} Preserve architecture or landscape anchors; ignore labels and UI.`;
  }
  return `<Subject ${subjectIndex}> is the single adult folk soloist shown in <Picture ${pictureIndex}>: ${clean(asset.description, "An uploaded adult solo performer with acoustic guitar.")} Preserve exact face, adult age, hair, wardrobe, and guitar; this is a single performer only—never duplicate the person into a second figure; ignore character-sheet borders and multi-panel layouts.`;
}

/**
 * MiniMax H3 Ref2VA folk-solo MV prompt. Same six-section contract as the band
 * template, with solo guitar vocabulary and instrumental/vocal shot gates.
 */
export function buildFolkSoloMvPrompt({ projectName, segment, note = {}, assets = [], settings = {}, leadSilenceSec = 0 }) {
  const { usable, performers, scenes } = assertFolkSoloAssets(assets);
  const duration = Math.max(0.25, Number(segment.duration) || 0.25);
  const segmentLabel = String(segment.index || 1).padStart(2, "0");
  const solo = `<Subject ${performers[0].subjectIndex}>`;
  const sceneLabels = scenes.map(({ subjectIndex }) => `<Subject ${subjectIndex}>`).join(", ");
  const primaryScene = scenes[0];
  const vocalTiming = getSegmentVocalTiming(segment, note, settings, leadSilenceSec);
  const shotPlan = folkSoloShotPlan(segment, duration, vocalTiming.mode, vocalTiming.relativeStart, note.phraseEndsSec);
  const lyric = clean(note.lyrics);
  const direction = clean(
    note.direction,
    vocalTiming.mode === "instrumental" || vocalTiming.mode === "pre_vocal"
      ? "During accompaniment without vocals, stay on wide venue or guitar-hands coverage; do not cut to the singer's face."
      : "During audible singing, prefer soloist face close-ups for lip sync; cut only on phrase boundaries.",
  );
  const style = clean(settings.style, FOLK_SOLO_STYLE);
  const performance = clean(settings.performance, FOLK_SOLO_PERFORMANCE);
  const continuity = clean(
    settings.continuity,
    "Preserve the soloist's identity, guitar, wardrobe, screen direction, and venue geography across shots and segments.",
  );

  const lyricInstruction = lyric
    ? `The complete sung phrase is <d>[${lyricLanguage(lyric)}] ${lyric}</d>. Preserve its exact words and phrase timing from <Audio 1>; never invent lyrics or cut mid-line inside this phrase.`
    : note.kind === "instrumental"
      ? "This is an instrumental passage. Keep the mouth naturally closed; do not invent singing."
      : "No lyric transcript is supplied. Follow <Audio 1> phrase boundaries without inventing lyric text.";

  const vocalGate =
    vocalTiming.mode === "instrumental"
      ? "This entire segment is instrumental: keep lips naturally closed and never mimic singing; cover only wide venue/landscape or guitar hands/instrument detail—do not frame the soloist's face."
      : vocalTiming.mode === "pre_vocal"
        ? "No audible vocal occurs in this segment: keep the mouth naturally closed. Use wide venue establishing or guitar-hands preparation only; do not frame the soloist's face for a close-up."
        : vocalTiming.mode === "vocal_enters"
          ? `The soloist begins singing only when the first audible vocal syllable in <Audio 1> starts at ${segmentTimestamp(vocalTiming.relativeStart)}. Before that exact moment, keep the mouth closed and prefer wide or hands coverage without a face close-up. At the audible onset, prefer a singer face close-up and begin natural mouth and jaw articulation; never anticipate the voice.`
          : "The soloist sings only while a vocal is audibly present in <Audio 1>. Prefer singer face close-ups so lip sync stays readable. Every mouth opening must follow that audio; during pauses, lips close and coverage may briefly go to hands or wide—never phantom-sing.";

  const definitions = usable.map((asset, index) => folkSoloSubjectDefinition(asset, index + 1, index + 1));
  const retentions = usable.map((asset, index) =>
    retentionLine(asset, index + 1, index + 1, Array.from({ length: shotPlan.shotCount }, (_, shotIndex) => `[Shot ${shotIndex + 1}]`).join(", ") + " as visible or compositionally relevant"),
  );

  const shotSections = [];
  for (let i = 0; i < shotPlan.shotCount; i += 1) {
    const cutAt = i === 0 ? null : [shotPlan.cut2, shotPlan.cut3, shotPlan.cut4][i - 1];
    const intro = i === 0
      ? `Establish ${sceneLabels}, using <Picture ${primaryScene.pictureIndex}> as the primary spatial and lighting reference without copying it as a literal first frame.`
      : `At ${segmentTimestamp(cutAt)}, hard cut only on a phrase boundary, breath, or vocal gap—never cut mid-lyric line—to ${shotPlan.cameras[i]} focused on ${shotPlan.targets[i]}.`;
    const preFace = shotPlan.faceSafe?.[i] || vocalTiming.mode === "instrumental" || vocalTiming.mode === "pre_vocal";
    const faceGate = preFace
        ? " Do not frame the soloist's face; no singer face close-up in this instrumental/no-vocal coverage."
        : i === 0 && vocalTiming.mode === "vocal_enters"
          ? ` ${vocalGate}`
          : ` Prefer readable lip sync on the soloist's face when vocals are audible. ${lyricInstruction}`;
    const openExtra = i === 0 ? ` ${vocalGate} ${lyricInstruction}` : faceGate;
    shotSections.push(
      `[Shot ${i + 1}] 【动作类型：${shotPlan.titles[i]}】 ${i === 0 ? shotPlan.cameras[i] + ". " : ""}${intro} Focus on ${shotPlan.targets[i]}. ${solo} is the single adult folk soloist with acoustic guitar—never duplicate this performer into a second person.${openExtra}${preFace ? "" : " " + FOLK_CLOSEUP_SCENE_HOLD} Hold this distinct composition; preserve identity, guitar ownership, and natural motion blur.`,
    );
  }

  return prependSilentPassageClosedMouth([
    "subject_definitions:",
    ...definitions,
    `<Audio 1> is the exact exported ${duration.toFixed(3)}-second source music segment from the current edited SOURCE TRACK. Preserve the complete music, silence, lead vocal, rhythm, phrasing, dynamics, loudness, and timing without replacement or remixing. It is the sole authoritative trigger for singing: visible mouths may sing only while vocals are audibly present in <Audio 1>.`,
    "",
    "summary:",
    `[reference generation + audio reuse] Create a ${duration.toFixed(3)}-second 16:9 photorealistic live-action folk-solo MV shot for segment ${segmentLabel} of “${clean(projectName, "Folk Solo MV")}”. ${solo} performs alone with an acoustic guitar in ${sceneLabels}. Reuse <Audio 1> as the complete final soundtrack and do not use any uploaded image as a literal first frame. Single performer only—never duplicate the soloist. ${shotPlan.timingRule}`,
    "",
    "retention_analysis:",
    ...retentions,
    "<Audio 1>: fully_copy - reuse the exact source signal as the complete synchronized final soundtrack, preserving its vocal identity, instruments, mix balance, tempo, beat, phrase ending, dynamics, and duration.",
    "",
    "detailed_description:",
    `The target video uses ${style}. It must look like footage captured by a professional cinema camera of a real adult folk performance, never anime, illustration, game art, doll-like CGI, or a multi-panel character sheet. ${performance}`,
    `Camera stability rule: ${clean(settings.cameraStability, FOLK_SOLO_CAMERA)}`,
    `Vocal timing gate: ${vocalGate}`,
    `Cut discipline: Never cut mid-lyric line. Every hard cut must land on a phrase boundary, breath, or vocal gap in <Audio 1>.`,
    `Segment-specific direction: ${direction}`,
    `Camera timing and adjacency rule: Use the ${shotPlan.plan.name} grammar. Change scale, angle, or subject focus at each cut while preserving venue geography and soloist identity. Previous pattern: ${shotPlan.previous.name}.`,
    ...shotSections,
    `Continuity: ${continuity} Do not reproduce reference-sheet backgrounds, printed labels, signatures, logos, subtitles, captions, lyric text, watermarks, or other readable text. Do not create extra musicians, duplicate the soloist, exchange faces, deform hands, or invent a second identical person. ${FOLK_NO_INVENTED_MIC}`,
    "",
    "overall_soundscape:",
    "<Audio 1> is the authoritative synchronized soundtrack. Preserve the original vocal, instruments, mix balance, timing, phrase ending, dynamics, and loudness relationships exactly. Add only extremely subtle natural environmental reflections when necessary; no crowd chanting, dialogue, or unrelated effects may compete with the music.",
    "",
    "non_diegetic_music:",
    "Use <Audio 1> unchanged as the complete final music track. Do not compose, replace, extend, shorten, fade, remix, time-stretch, pitch-shift, or add a second music layer. After video generation, restore the exported original segment as the final master audio and remove any generated audio track.",
  ].join("\n"), vocalTiming.mode);
}

export const FOLK_SOLO_MV_PROMPT_TEMPLATE_VERSION = "folk-solo-ref2va-v4";

const FOLK_DUO_STYLE =
  "premium photorealistic live-action intimate acoustic duo cinematography with two real adult performers (singer + guitarist), natural skin texture, physically accurate hair, fabric, wood and metal of an acoustic guitar, environmental light, reflections, lens behavior, and motion blur";

const FOLK_DUO_PERFORMANCE =
  "Keep acoustic-guitar playing physically credible and synchronized to the beat on the guitarist. When vocals are audible in <Audio 1>, the singer's mouth, jaw, breath, and shoulders follow the sung phrasing while the guitarist continues playing; when vocals are absent, the singer's lips stay naturally closed.";

const FOLK_DUO_CAMERA =
  "When vocals are audible in <Audio 1> and the singer is singing, keep the camera completely locked-off on a tripod for the entire shot: no pan, tilt, roll, zoom, push-in, pull-out, handheld shake, drift, or micro-adjustment; only the performers may move. Use a reasoned mix of singer facial close-ups and upper-body singing close-ups so lip sync stays readable; do not use landscape wides during sung lyrics. When vocals are absent, use locked-off wide venue/landscape or guitarist-hands coverage only, never a singer face close-up. Create editorial rhythm through motivated hard cuts at lyric-phrase boundaries, changing scale and angle between singer face close-up, upper-body singing, and guitarist accents, and reserving wides for passages with no lyrics.";

const FOLK_DUO_IDENTICAL_COPY_RE =
  /两个一样|two\s+identical|identical\s+(copies|twins|people|persons|figures)|copy\s+of\s+the\s+same|同一张脸|同一个(人|脸)|duplicate\s+(the\s+)?same\s+(face|person|performer)/i;

function assertFolkDuoAssets(assets) {
  const usable = assets.filter((asset) => asset?.mediaType !== "audio");
  const performers = usable.filter((asset) => asset.category !== "场景");
  const scenes = usable.filter((asset) => asset.category === "场景");
  if (performers.length < 2) throw new Error("民谣双人 MV 提示词至少需要两张人物素材（主唱 + 吉他手）");
  if (!scenes.length) throw new Error("民谣双人 MV 提示词至少需要一张场景素材");
  for (const asset of performers) {
    const blob = `${clean(asset.description)} ${clean(asset.name)}`;
    if (FOLK_DUO_IDENTICAL_COPY_RE.test(blob)) {
      throw new Error("folk-duo 禁止把两人做成同一张脸的复制体（identical twin/copy description rejected）");
    }
  }
  const mappedPerformers = performers.map((asset) => {
    const pictureIndex = usable.indexOf(asset) + 1;
    return { asset, pictureIndex, subjectIndex: pictureIndex };
  });
  const mappedScenes = scenes.map((asset) => {
    const pictureIndex = usable.indexOf(asset) + 1;
    return { asset, pictureIndex, subjectIndex: pictureIndex };
  });
  return { usable, performers: mappedPerformers, scenes: mappedScenes };
}

function assignFolkDuoRoles(performers) {
  const singerRe = /主唱|singer|vocal|lead/i;
  const guitarRe = /吉他|guitar/i;
  let singer = null;
  let guitarist = null;
  for (const entry of performers) {
    const blob = `${clean(entry.asset.description)} ${clean(entry.asset.name)}`;
    if (!singer && singerRe.test(blob)) singer = entry;
    if (!guitarist && guitarRe.test(blob)) guitarist = entry;
  }
  if (singer && guitarist && singer !== guitarist) {
    return { singer, guitarist };
  }
  // Default: first performer = singer, second = guitarist (skip if already claimed).
  const fallbackSinger = singer || performers[0];
  const fallbackGuitarist =
    guitarist && guitarist !== fallbackSinger
      ? guitarist
      : performers.find((entry) => entry !== fallbackSinger) || performers[1];
  return { singer: fallbackSinger, guitarist: fallbackGuitarist };
}

function folkDuoShotPlan(segment, duration, vocalMode, relativeStart = null, phraseEndsSec = []) {
  const index = Math.max(1, Number(segment.index) || 1);
  const shotCount = duration < 4 ? 1 : duration < 8 ? 2 : duration < 12 ? 3 : 4;
  const instrumentalPlans = [
    {
      name: "folk-duo-instrumental-wide-guitar-hands",
      cameras: [
        "locked-off 24 mm distant venue/landscape establishing frame with the duo small in frame or only as non-facial silhouettes",
        "locked-off 100 mm guitarist fretting and strumming hands / acoustic-guitar strings detail",
        "locked-off 35 mm wide environmental geography shot emphasizing place, light, and guitar body—not the singer's face",
        "locked-off 85 mm guitarist instrument/wood-grain and string vibration detail",
      ],
      targets: [
        "the performance venue or landscape in a distant wide establishing composition without a singer face close-up",
        "the guitarist's acoustic-guitar hands and strings only",
        "the venue/landscape relationship with guitar body readable and no singer face close-up",
        "tight guitarist instrument and hands detail only",
      ],
      titles: ["场地远景", "吉他手手部特写", "场地远景", "乐器细节"],
    },
    {
      name: "folk-duo-instrumental-hands-wide",
      cameras: [
        "locked-off 90 mm guitarist acoustic-guitar hands and fretboard detail",
        "locked-off 28 mm wide shore/venue establishing frame of the duo without face CU",
        "locked-off 100 mm bridge, strings, and guitarist picking-hand detail",
        "locked-off 32 mm wide environmental closing frame without singer face CU",
      ],
      targets: [
        "guitarist hands and strings only",
        "wide venue establishing composition with no singer face close-up",
        "guitarist instrument detail only",
        "wide venue closing composition without singer face close-up",
      ],
      titles: ["吉他手手部特写", "场地远景", "乐器细节", "场地远景"],
    },
  ];
  const vocalPlans = [
    {
      name: "folk-duo-vocal-singer-face-priority",
      cameras: [
        "completely locked-off static 85 mm singer facial close-up for lip sync; no pan, tilt, zoom, push-in, or handheld movement; " + FOLK_CLOSEUP_SCENE_CAMERA_TAIL,
        "completely locked-off static 50 mm three-quarter upper-body singing close-up of the singer with a readable face and optional guitarist accent; no camera movement; " + FOLK_CLOSEUP_SCENE_CAMERA_TAIL,
        "completely locked-off static 100 mm intimate singer eye-and-mouth close-up; no camera movement; " + FOLK_CLOSEUP_SCENE_CAMERA_TAIL,
        "completely locked-off static 70 mm frontal singer facial close-up payoff; no camera movement; " + FOLK_CLOSEUP_SCENE_CAMERA_TAIL,
      ],
      targets: [
        "prefer singer face close-up for lip sync",
        "upper-body singing close-up of the singer with a readable face and optional guitarist accent",
        "tight singer facial close-up emphasizing mouth and eyes",
        "prefer singer face close-up payoff",
      ],
      titles: ["主唱面部特写", "主唱半身特写", "主唱面部特写", "主唱面部特写"],
    },
    {
      name: "folk-duo-vocal-close-then-upper",
      cameras: [
        "completely locked-off static 70 mm frontal facial close-up of the singer; no camera movement; " + FOLK_CLOSEUP_SCENE_CAMERA_TAIL,
        "completely locked-off static 50 mm upper-body singing close-up of the singer with a readable face; no camera movement; " + FOLK_CLOSEUP_SCENE_CAMERA_TAIL,
        "completely locked-off static 100 mm intimate singer eye-and-mouth close-up; no camera movement; " + FOLK_CLOSEUP_SCENE_CAMERA_TAIL,
        "completely locked-off static 50 mm duo medium singing payoff with the singer's face readable; no camera movement; " + FOLK_CLOSEUP_SCENE_CAMERA_TAIL,
      ],
      targets: [
        "prefer singer face close-up for lip sync",
        "upper-body singing close-up of the singer with a readable face",
        "tight singer facial close-up emphasizing mouth and eyes",
        "prefer singer face readable in a duo medium payoff",
      ],
      titles: ["主唱面部特写", "主唱半身特写", "主唱面部特写", "双人中景"],
    },
  ];
  const noFace = vocalMode === "instrumental" || vocalMode === "pre_vocal";
  const enterAt = vocalMode === "vocal_enters" && relativeStart != null ? Math.max(0.5, Number(relativeStart) || 0) : null;
  const plans = noFace ? instrumentalPlans : vocalPlans;
  const plan = plans[(index - 1) % plans.length];
  const previous = plans[(index - 2 + plans.length) % plans.length];
  let cuts = [];
  if (enterAt != null && shotCount >= 2) {
    const first = Math.min(duration - 0.25, Math.max(0.5, enterAt));
    cuts = [first];
    if (shotCount >= 3) cuts.push(Math.min(duration - 0.2, first + (duration - first) * 0.5));
    if (shotCount >= 4) cuts.push(Math.min(duration - 0.15, first + (duration - first) * 0.75));
  } else {
    cuts = folkPhraseAwareCuts(duration, shotCount, phraseEndsSec);
  }
  const cameras = plan.cameras.slice(0, shotCount);
  const targets = plan.targets.slice(0, shotCount);
  const titles = plan.titles.slice(0, shotCount);
  const faceSafe = [];
  if (enterAt != null) {
    for (let i = 0; i < shotCount; i += 1) {
      const startsAt = i === 0 ? 0 : cuts[i - 1];
      if (startsAt + 0.05 < enterAt) {
        cameras[i] = instrumentalPlans[0].cameras[i % 2];
        targets[i] = instrumentalPlans[0].targets[i % 2];
        titles[i] = instrumentalPlans[0].titles[i % 2];
        faceSafe[i] = true;
      } else {
        cameras[i] = vocalPlans[0].cameras[i % 3];
        targets[i] = vocalPlans[0].targets[i % 3];
        titles[i] = vocalPlans[0].titles[i % 3];
        faceSafe[i] = false;
      }
    }
  } else {
    for (let i = 0; i < shotCount; i += 1) faceSafe[i] = noFace;
  }
  const phraseCutRule =
    "Never cut in the mid-lyric line or mid-syllable. Place every hard cut only on a phrase boundary, breath, or vocal gap in <Audio 1>; if a planned cut time falls inside a sung word, delay or advance it to the nearest phrase/breath/vocal gap.";
  const modeRule = noFace
    ? "Instrumental/no-vocal shot vocabulary only: wide venue/landscape establishing OR guitarist hands/instrument detail. Do not frame the singer's face; never use a singer face close-up while there is no audible vocal."
    : enterAt != null
      ? `Vocal-enters hybrid: before ${segmentTimestamp(enterAt)} use only wide venue or guitar-hands coverage with no singer face close-up; after the audible vocal onset prefer singer face close-ups for lip sync, with the guitarist as accent.`
      : "Vocal-active shot vocabulary: keep the camera completely locked-off and static. Use a reasoned mix of singer face close-ups and upper-body singing close-ups so lip sync to <Audio 1> stays readable; do not use landscape wides while lyrics are being sung. Guitarist hands or duo medium shots are brief accents between phrases only.";
  return {
    shotCount,
    plan: enterAt != null ? { name: "folk-duo-vocal-enters-hybrid" } : plan,
    previous,
    cut2: cuts[0] || null,
    cut3: cuts[1] || null,
    cut4: cuts[2] || null,
    targets,
    titles,
    cameras,
    faceSafe,
    timingRule:
      (shotCount === 1
        ? "The segment is very short; use one readable continuous shot and do not force a distracting cut. "
        : `Use ${shotCount} stable shot beats with motivated hard cuts` +
          (shotCount >= 2 ? ` near ${cuts.map(segmentTimestamp).join(", ")}` : "") +
          ". ") +
      phraseCutRule +
      " " +
      modeRule,
  };
}

function folkDuoSubjectDefinition(asset, pictureIndex, subjectIndex, role = null) {
  if (asset.category === "场景") {
    return `<Subject ${subjectIndex}> is the folk duo performance environment shown in <Picture ${pictureIndex}>: ${clean(asset.description, "An uploaded intimate outdoor or venue space whose geography, light, and palette must be preserved.")} Preserve architecture or landscape anchors; ignore labels and UI.`;
  }
  if (role === "singer") {
    return `<Subject ${subjectIndex}> is the adult folk lead singer (主唱) shown in <Picture ${pictureIndex}>: ${clean(asset.description, "An uploaded adult lead singer for lip-sync close-ups.")} Preserve exact face, adult age, hair, and wardrobe; this singer is distinct from the guitarist—never duplicate or swap faces; ignore character-sheet borders.`;
  }
  if (role === "guitarist") {
    return `<Subject ${subjectIndex}> is the adult folk guitarist (吉他手) shown in <Picture ${pictureIndex}>: ${clean(asset.description, "An uploaded adult guitarist with acoustic guitar.")} Preserve exact face, adult age, hair, wardrobe, and guitar; this guitarist is distinct from the singer—never duplicate or swap faces; ignore character-sheet borders.`;
  }
  return `<Subject ${subjectIndex}> is an adult folk duo performer shown in <Picture ${pictureIndex}>: ${clean(asset.description, "An uploaded adult folk performer.")} Preserve exact face, adult age, hair, wardrobe, and instrument; keep this person distinct from the other performer—never duplicate into an identical twin.`;
}

/**
 * MiniMax H3 Ref2VA folk-duo MV prompt. Same six-section contract as folk-solo,
 * with singer + guitarist cast and dual shot vocabulary.
 */
export function buildFolkDuoMvPrompt({ projectName, segment, note = {}, assets = [], settings = {}, leadSilenceSec = 0 }) {
  const { usable, performers, scenes } = assertFolkDuoAssets(assets);
  const { singer, guitarist } = assignFolkDuoRoles(performers);
  const duration = Math.max(0.25, Number(segment.duration) || 0.25);
  const segmentLabel = String(segment.index || 1).padStart(2, "0");
  const singerLabel = `<Subject ${singer.subjectIndex}>`;
  const guitaristLabel = `<Subject ${guitarist.subjectIndex}>`;
  const sceneLabels = scenes.map(({ subjectIndex }) => `<Subject ${subjectIndex}>`).join(", ");
  const primaryScene = scenes[0];
  const vocalTiming = getSegmentVocalTiming(segment, note, settings, leadSilenceSec);
  const shotPlan = folkDuoShotPlan(segment, duration, vocalTiming.mode, vocalTiming.relativeStart, note.phraseEndsSec);
  const lyric = clean(note.lyrics);
  const direction = clean(
    note.direction,
    vocalTiming.mode === "instrumental" || vocalTiming.mode === "pre_vocal"
      ? "During accompaniment without vocals, stay on wide venue or guitarist-hands coverage; do not cut to the singer's face."
      : "During audible singing, prefer singer face close-ups for lip sync; use guitarist hands or duo medium as accents; cut only on phrase boundaries.",
  );
  const style = clean(settings.style, FOLK_DUO_STYLE);
  const performance = clean(settings.performance, FOLK_DUO_PERFORMANCE);
  const continuity = clean(
    settings.continuity,
    "Preserve both performers' distinct identities, the guitarist's guitar, wardrobes, screen direction, and venue geography across shots and segments.",
  );

  const lyricInstruction = lyric
    ? `The complete sung phrase is <d>[${lyricLanguage(lyric)}] ${lyric}</d>. Preserve its exact words and phrase timing from <Audio 1>; never invent lyrics or cut mid-line inside this phrase.`
    : note.kind === "instrumental"
      ? "This is an instrumental passage. Keep the singer's mouth naturally closed; do not invent singing."
      : "No lyric transcript is supplied. Follow <Audio 1> phrase boundaries without inventing lyric text.";

  const vocalGate =
    vocalTiming.mode === "instrumental"
      ? "This entire segment is instrumental: keep the singer's lips naturally closed and never mimic singing; cover only wide venue/landscape or guitarist hands/instrument detail—do not frame the singer's face; never use a singer face close-up."
      : vocalTiming.mode === "pre_vocal"
        ? "No audible vocal occurs in this segment: keep the singer's mouth naturally closed. Use wide venue establishing or guitarist-hands preparation only; do not frame the singer's face for a close-up."
        : vocalTiming.mode === "vocal_enters"
          ? `The singer begins singing only when the first audible vocal syllable in <Audio 1> starts at ${segmentTimestamp(vocalTiming.relativeStart)}. Before that exact moment, keep the mouth closed and prefer wide or guitar-hands coverage with no singer face close-up. At the audible onset, prefer a singer face close-up and begin natural mouth and jaw articulation; never anticipate the voice. The guitarist remains an accent.`
          : "The singer sings only while a vocal is audibly present in <Audio 1>. Prefer singer face close-ups so lip sync stays readable. Every mouth opening must follow that audio; during pauses, lips close and coverage may briefly go to guitarist hands or wide—never phantom-sing.";

  const roleBySubject = new Map([
    [singer.subjectIndex, "singer"],
    [guitarist.subjectIndex, "guitarist"],
  ]);
  const definitions = usable.map((asset, index) => {
    const subjectIndex = index + 1;
    const role = asset.category === "场景" ? null : roleBySubject.get(subjectIndex) || null;
    return folkDuoSubjectDefinition(asset, subjectIndex, subjectIndex, role);
  });
  const retentions = usable.map((asset, index) =>
    retentionLine(asset, index + 1, index + 1, Array.from({ length: shotPlan.shotCount }, (_, shotIndex) => `[Shot ${shotIndex + 1}]`).join(", ") + " as visible or compositionally relevant"),
  );

  const shotSections = [];
  for (let i = 0; i < shotPlan.shotCount; i += 1) {
    const cutAt = i === 0 ? null : [shotPlan.cut2, shotPlan.cut3, shotPlan.cut4][i - 1];
    const intro = i === 0
      ? `Establish ${sceneLabels}, using <Picture ${primaryScene.pictureIndex}> as the primary spatial and lighting reference without copying it as a literal first frame.`
      : `At ${segmentTimestamp(cutAt)}, hard cut only on a phrase boundary, breath, or vocal gap—never cut mid-lyric line—to ${shotPlan.cameras[i]} focused on ${shotPlan.targets[i]}.`;
    const preFace = shotPlan.faceSafe?.[i] || vocalTiming.mode === "instrumental" || vocalTiming.mode === "pre_vocal";
    const faceGate = preFace
        ? " Do not frame the singer's face; no singer face close-up in this instrumental/no-vocal coverage. Prefer wide venue or guitarist hands."
        : i === 0 && vocalTiming.mode === "vocal_enters"
          ? ` ${vocalGate}`
          : ` Prefer readable lip sync on the singer's face when vocals are audible. ${lyricInstruction}`;
    const openExtra = i === 0 ? ` ${vocalGate} ${lyricInstruction}` : faceGate;
    shotSections.push(
      `[Shot ${i + 1}] 【动作类型：${shotPlan.titles[i]}】 ${i === 0 ? shotPlan.cameras[i] + ". " : ""}${intro} Focus on ${shotPlan.targets[i]}. ${singerLabel} is the adult folk lead singer for lip sync; ${guitaristLabel} is the distinct adult guitarist accent—never duplicate either face into an identical twin.${openExtra}${preFace ? "" : " " + FOLK_CLOSEUP_SCENE_HOLD} Hold this distinct composition; preserve both identities, guitar ownership, and natural motion blur.`,
    );
  }

  return prependSilentPassageClosedMouth([
    "subject_definitions:",
    ...definitions,
    `<Audio 1> is the exact exported ${duration.toFixed(3)}-second source music segment from the current edited SOURCE TRACK. Preserve the complete music, silence, lead vocal, rhythm, phrasing, dynamics, loudness, and timing without replacement or remixing. It is the sole authoritative trigger for singing: visible mouths may sing only while vocals are audibly present in <Audio 1>.`,
    "",
    "summary:",
    `[reference generation + audio reuse] Create a ${duration.toFixed(3)}-second 16:9 photorealistic live-action folk-duo MV shot for segment ${segmentLabel} of “${clean(projectName, "Folk Duo MV")}”. ${singerLabel} (singer) and ${guitaristLabel} (guitarist) perform together as two distinct adults with an acoustic guitar in ${sceneLabels}. Reuse <Audio 1> as the complete final soundtrack and do not use any uploaded image as a literal first frame. Two distinct adult performers only—never duplicate either face. ${shotPlan.timingRule}`,
    "",
    "retention_analysis:",
    ...retentions,
    "<Audio 1>: fully_copy - reuse the exact source signal as the complete synchronized final soundtrack, preserving its vocal identity, instruments, mix balance, tempo, beat, phrase ending, dynamics, and duration.",
    "",
    "detailed_description:",
    `The target video uses ${style}. It must look like footage captured by a professional cinema camera of a real adult intimate acoustic duo, never anime, illustration, game art, doll-like CGI, or identical twin copies of one face. ${performance}`,
    `Camera stability rule: ${clean(settings.cameraStability, FOLK_DUO_CAMERA)}`,
    `Vocal timing gate: ${vocalGate}`,
    `Cut discipline: Never cut mid-lyric line. Every hard cut must land on a phrase boundary, breath, or vocal gap in <Audio 1>.`,
    `Segment-specific direction: ${direction}`,
    `Camera timing and adjacency rule: Use the ${shotPlan.plan.name} grammar. Change scale, angle, or subject focus at each cut while preserving venue geography and both performers' distinct identities. Previous pattern: ${shotPlan.previous.name}.`,
    ...shotSections,
    `Continuity: ${continuity} Do not reproduce reference-sheet backgrounds, printed labels, signatures, logos, subtitles, captions, lyric text, watermarks, or other readable text. Do not create extra musicians, duplicate either performer into an identical twin, exchange faces, deform hands, or invent a second copy of the same face. ${FOLK_NO_INVENTED_MIC}`,
    "",
    "overall_soundscape:",
    "<Audio 1> is the authoritative synchronized soundtrack. Preserve the original vocal, instruments, mix balance, timing, phrase ending, dynamics, and loudness relationships exactly. Add only extremely subtle natural environmental reflections when necessary; no crowd chanting, dialogue, or unrelated effects may compete with the music.",
    "",
    "non_diegetic_music:",
    "Use <Audio 1> unchanged as the complete final music track. Do not compose, replace, extend, shorten, fade, remix, time-stretch, pitch-shift, or add a second music layer. After video generation, restore the exported original segment as the final master audio and remove any generated audio track.",
  ].join("\n"), vocalTiming.mode);
}

export const FOLK_DUO_MV_PROMPT_TEMPLATE_VERSION = "folk-duo-ref2va-v4";

const PIANO_BALLAD_STYLE =
  "premium photorealistic live-action piano-ballad cinematography with one real adult singer seated at a piano, natural skin texture, physically accurate hair, fabric, lacquered piano wood, ivory and black keys, felt hammers, environmental light, reflections, lens behavior, and motion blur";

const PIANO_BALLAD_PERFORMANCE =
  "Keep piano playing physically credible: fingers press the correct keys in time with the beat and the sustain pedal moves naturally. When vocals are audible in <Audio 1>, the singer's mouth, jaw, breath, and shoulders follow the sung phrasing while both hands keep playing; when vocals are absent, lips stay naturally closed.";

const PIANO_BALLAD_CAMERA =
  "Favor stable, mostly locked-off or very slow stabilized compositions. Hold each framing for most of its shot. Do not use continuous tracking, orbiting, crane movement, or handheld shake; create editorial energy through motivated hard cuts at phrase boundaries, changed scale, changed angle, and changed subject focus between face, hands on the keys, and the venue.";

const PIANO_INSTRUMENTAL_COVERAGE = [
  { camera: "locked-off 24 mm distant venue establishing frame with the singer-pianist small in frame or as a non-facial silhouette at the piano", target: "the venue and piano in a distant wide composition without a singer face close-up", title: "场地远景" },
  { camera: "locked-off 100 mm overhead or side detail of both hands moving across the piano keys", target: "the hands on the keyboard only", title: "琴键手部特写" },
  { camera: "locked-off 85 mm detail inside the open piano lid showing felt hammers striking strings", target: "piano hammers and strings only", title: "乐器细节" },
  { camera: "locked-off 35 mm wide side profile of the piano body and venue light without the face readable", target: "the piano silhouette and venue light with no face close-up", title: "场地远景" },
];

const PIANO_VOCAL_COVERAGE = [
  { camera: "locked-off 85 mm frontal facial close-up of the singer at the piano for lip sync", target: "prefer singer face close-up for lip sync", title: "歌手面部特写" },
  { camera: "locked-off 50 mm three-quarter upper-body close-up of the singer playing and singing", target: "upper-body singing close-up with the keyboard edge in frame", title: "半身弹唱特写" },
  { camera: "locked-off 100 mm hands-on-keys accent between phrases", target: "piano hands accent only between phrases", title: "琴键手部特写" },
  { camera: "locked-off 100 mm intimate eye-and-mouth close-up", target: "tight facial close-up emphasizing mouth and eyes", title: "歌手面部特写" },
];

function pianoBalladShotPlan(segment, duration, vocalMode, relativeStart = null) {
  const index = Math.max(1, Number(segment.index) || 1);
  const shotCount = duration < 4 ? 1 : duration < 8 ? 2 : duration < 12 ? 3 : 4;
  const noFace = vocalMode === "instrumental" || vocalMode === "pre_vocal";
  const enterAt = vocalMode === "vocal_enters" && relativeStart != null ? Math.max(0.5, Number(relativeStart) || 0) : null;
  const rotate = (list, offset) => list.map((_, i) => list[(i + offset) % list.length]);
  let cuts = [];
  if (enterAt != null && shotCount >= 2) {
    const first = Math.min(duration - 0.25, Math.max(0.5, enterAt));
    cuts = [first];
    if (shotCount >= 3) cuts.push(Math.min(duration - 0.2, first + (duration - first) * 0.5));
    if (shotCount >= 4) cuts.push(Math.min(duration - 0.15, first + (duration - first) * 0.75));
  } else {
    const fractions = shotCount === 2 ? [0.5] : shotCount === 3 ? [0.34, 0.68] : shotCount === 4 ? [0.25, 0.5, 0.75] : [];
    fractions.forEach((fraction, i) => cuts.push(Math.min(duration - 0.2, Math.max((cuts[i - 1] || 0) + 0.4, duration * fraction))));
  }
  const instrumental = rotate(PIANO_INSTRUMENTAL_COVERAGE, (index - 1) % 2);
  // Vocal coverage always opens on a face close-up so lip sync is readable from the first beat.
  const vocal = index % 2 === 0 ? PIANO_VOCAL_COVERAGE : [PIANO_VOCAL_COVERAGE[0], PIANO_VOCAL_COVERAGE[3], PIANO_VOCAL_COVERAGE[2], PIANO_VOCAL_COVERAGE[1]];
  const shots = [];
  for (let i = 0; i < shotCount; i += 1) {
    const startsAt = i === 0 ? 0 : cuts[i - 1];
    let faceSafe = noFace;
    let pick;
    if (enterAt != null) {
      faceSafe = startsAt + 0.05 < enterAt;
      pick = faceSafe ? instrumental[i % 2] : (i === (cuts.findIndex((c) => c >= enterAt - 0.05) + 1) ? PIANO_VOCAL_COVERAGE[0] : vocal[i % vocal.length]);
    } else {
      pick = (noFace ? instrumental : vocal)[i];
    }
    shots.push({ ...pick, faceSafe });
  }
  const name = enterAt != null ? "piano-vocal-enters-hybrid" : noFace ? `piano-instrumental-${(index - 1) % 2 ? "hands-first" : "wide-first"}` : `piano-vocal-${index % 2 ? "face-first" : "face-then-body"}`;
  const modeRule = noFace
    ? "Instrumental/no-vocal shot vocabulary only: wide venue establishing OR hands on the piano keys / hammers detail. Do not frame the singer's face; never use a singer face close-up while there is no audible vocal."
    : enterAt != null
      ? `Vocal-enters hybrid: before ${segmentTimestamp(enterAt)} use only wide venue or piano-keys coverage with no singer face close-up; after the audible vocal onset prefer singer face close-ups for lip sync.`
      : "Vocal-active shot vocabulary: prefer singer face close-ups and upper-body singing close-ups so lip sync to <Audio 1> stays readable; hands on the keys or wide shots are accents between phrases only.";
  return {
    shotCount,
    name,
    cuts,
    shots,
    timingRule:
      (shotCount === 1
        ? "The segment is very short; use one readable continuous shot and do not force a distracting cut. "
        : `Use ${shotCount} stable shot beats with motivated hard cuts near ${cuts.map(segmentTimestamp).join(", ")}. `) +
      "Never cut in the mid-lyric line or mid-syllable. Place every hard cut only on a phrase boundary, breath, or vocal gap in <Audio 1>; if a planned cut time falls inside a sung word, move it to the nearest phrase/breath/vocal gap. " +
      modeRule,
  };
}

function assertPianoBalladAssets(assets) {
  const usable = assets.filter((asset) => asset?.mediaType !== "audio");
  const performers = usable.filter((asset) => asset.category !== "场景");
  const scenes = usable.filter((asset) => asset.category === "场景");
  if (!performers.length) throw new Error("钢琴抒情 MV 提示词至少需要一张人物素材");
  if (!scenes.length) throw new Error("钢琴抒情 MV 提示词至少需要一张场景素材");
  for (const asset of performers) {
    if (DUAL_SHEET_RE.test(`${clean(asset.description)} ${clean(asset.name)}`)) {
      throw new Error("piano-ballad 禁止双人构图/人设表参考图：请改用单人单镜头定妆（dual character sheet rejected）");
    }
  }
  const indexOf = (asset) => usable.indexOf(asset) + 1;
  return { usable, performer: indexOf(performers[0]), scenes: scenes.map(indexOf) };
}

function pianoBalladSubjectDefinition(asset, index) {
  if (asset.category === "场景") {
    return `<Subject ${index}> is the piano-ballad performance environment shown in <Picture ${index}>: ${clean(asset.description, "An uploaded intimate venue whose geography, light, and palette must be preserved.")} Preserve architecture anchors and the piano position; ignore labels and UI.`;
  }
  return `<Subject ${index}> is the single adult singer-pianist shown in <Picture ${index}>: ${clean(asset.description, "An uploaded adult solo singer seated at a piano.")} Preserve exact face, adult age, hair, wardrobe, and piano; this is a single performer only—never duplicate the person into a second figure; ignore character-sheet borders and multi-panel layouts.`;
}

/**
 * MiniMax H3 Ref2VA piano-ballad MV prompt: one adult singer seated at a piano.
 * Same six-section contract as folk-solo with piano vocabulary and face gates.
 */
export function buildPianoBalladMvPrompt({ projectName, segment, note = {}, assets = [], settings = {}, leadSilenceSec = 0 }) {
  const { usable, performer, scenes } = assertPianoBalladAssets(assets);
  const duration = Math.max(0.25, Number(segment.duration) || 0.25);
  const segmentLabel = String(segment.index || 1).padStart(2, "0");
  const singer = `<Subject ${performer}>`;
  const sceneLabels = scenes.map((i) => `<Subject ${i}>`).join(", ");
  const vocalTiming = getSegmentVocalTiming(segment, note, settings, leadSilenceSec);
  const plan = pianoBalladShotPlan(segment, duration, vocalTiming.mode, vocalTiming.relativeStart);
  const noVocal = vocalTiming.mode === "instrumental" || vocalTiming.mode === "pre_vocal";
  const lyric = clean(note.lyrics);
  const direction = clean(
    note.direction,
    noVocal
      ? "During piano accompaniment without vocals, stay on wide venue or hands-on-keys coverage; do not cut to the singer's face."
      : "During audible singing, prefer face close-ups for lip sync; cut only on phrase boundaries.",
  );
  const lyricInstruction = lyric
    ? `The complete sung phrase is <d>[${lyricLanguage(lyric)}] ${lyric}</d>. Preserve its exact words and phrase timing from <Audio 1>; never invent lyrics or cut mid-line inside this phrase.`
    : note.kind === "instrumental"
      ? "This is an instrumental passage. Keep the mouth naturally closed; do not invent singing."
      : "No lyric transcript is supplied. Follow <Audio 1> phrase boundaries without inventing lyric text.";
  const vocalGate =
    vocalTiming.mode === "instrumental"
      ? "This entire segment is instrumental piano: keep lips naturally closed and never mimic singing; cover only the wide venue or hands on the keys / hammers—do not frame the singer's face."
      : vocalTiming.mode === "pre_vocal"
        ? "No audible vocal occurs in this segment: keep the mouth naturally closed. Use wide venue or hands-on-keys coverage only; do not frame the singer's face for a close-up."
        : vocalTiming.mode === "vocal_enters"
          ? `The singer begins singing only when the first audible vocal syllable in <Audio 1> starts at ${segmentTimestamp(vocalTiming.relativeStart)}. Before that moment keep the mouth closed and stay on wide or piano-keys coverage without a face close-up; at the onset cut on the breath to a singer face close-up and begin natural articulation—never anticipate the voice.`
          : "The singer sings only while a vocal is audibly present in <Audio 1>. Prefer singer face close-ups so lip sync stays readable; during pauses lips close and coverage may briefly go to hands on the keys or wide—never phantom-sing.";
  const style = clean(settings.style, PIANO_BALLAD_STYLE);
  const performance = clean(settings.performance, PIANO_BALLAD_PERFORMANCE);
  const continuity = clean(settings.continuity, "Preserve the singer's identity, wardrobe, piano, screen direction, and venue geography across shots and segments.");
  const shotList = Array.from({ length: plan.shotCount }, (_, i) => `[Shot ${i + 1}]`).join(", ");
  const shotSections = plan.shots.map((shot, i) => {
    const intro = i === 0
      ? `${shot.camera}. Establish ${sceneLabels}, using <Picture ${scenes[0]}> as the primary spatial and lighting reference without copying it as a literal first frame.`
      : `At ${segmentTimestamp(plan.cuts[i - 1])}, hard cut only on a phrase boundary, breath, or vocal gap—never cut mid-lyric line—to ${shot.camera}.`;
    const gate = shot.faceSafe
      ? " Do not frame the singer's face; no singer face close-up in this instrumental/no-vocal coverage."
      : ` Prefer readable lip sync on the singer's face when vocals are audible. ${lyricInstruction}`;
    const extra = i === 0 ? ` ${vocalGate}${shot.faceSafe ? gate : ` ${lyricInstruction}`}` : gate;
    return `[Shot ${i + 1}] 【动作类型：${shot.title}】 ${intro} Focus on ${shot.target}. ${singer} is the single adult singer-pianist—never duplicate this performer into a second person.${extra} Hold this distinct composition; preserve identity, piano ownership, correct finger-to-key contact, and natural motion blur.`;
  });
  return prependSilentPassageClosedMouth([
    "subject_definitions:",
    ...usable.map((asset, i) => pianoBalladSubjectDefinition(asset, i + 1)),
    `<Audio 1> is the exact exported ${duration.toFixed(3)}-second source music segment from the current edited SOURCE TRACK. Preserve the complete music, silence, lead vocal, rhythm, phrasing, dynamics, loudness, and timing without replacement or remixing. It is the sole authoritative trigger for singing: visible mouths may sing only while vocals are audibly present in <Audio 1>.`,
    "",
    "summary:",
    `[reference generation + audio reuse] Create a ${duration.toFixed(3)}-second 16:9 photorealistic live-action piano-ballad MV shot for segment ${segmentLabel} of “${clean(projectName, "Piano Ballad MV")}”. ${singer} sings alone while playing a piano in ${sceneLabels}. Reuse <Audio 1> as the complete final soundtrack and do not use any uploaded image as a literal first frame. Single performer only—never duplicate the singer. ${plan.timingRule}`,
    "",
    "retention_analysis:",
    ...usable.map((asset, i) => retentionLine(asset, i + 1, i + 1, `${shotList} as visible or compositionally relevant`)),
    "<Audio 1>: fully_copy - reuse the exact source signal as the complete synchronized final soundtrack, preserving its vocal identity, instruments, mix balance, tempo, beat, phrase ending, dynamics, and duration.",
    "",
    "detailed_description:",
    `The target video uses ${style}. It must look like footage captured by a professional cinema camera of a real adult piano performance, never anime, illustration, game art, doll-like CGI, or a multi-panel character sheet. ${performance}`,
    `Camera stability rule: ${clean(settings.cameraStability, PIANO_BALLAD_CAMERA)}`,
    `Vocal timing gate: ${vocalGate}`,
    "Cut discipline: Never cut mid-lyric line. Every hard cut must land on a phrase boundary, breath, or vocal gap in <Audio 1>.",
    `Segment-specific direction: ${direction}`,
    `Camera timing and adjacency rule: Use the ${plan.name} grammar. Change scale, angle, or subject focus at each cut while preserving venue geography and singer identity.`,
    ...shotSections,
    `Continuity: ${continuity} Do not reproduce reference-sheet backgrounds, printed labels, signatures, logos, subtitles, captions, lyric text, watermarks, or other readable text. Do not create extra musicians, duplicate the singer, exchange faces, deform hands or fingers, add extra keys, or invent a second identical person.`,
    "",
    "overall_soundscape:",
    "<Audio 1> is the authoritative synchronized soundtrack. Preserve the original vocal, piano, mix balance, timing, phrase ending, dynamics, and loudness relationships exactly. Add only extremely subtle natural room reflections when necessary; no crowd noise, dialogue, or unrelated effects may compete with the music.",
    "",
    "non_diegetic_music:",
    "Use <Audio 1> unchanged as the complete final music track. Do not compose, replace, extend, shorten, fade, remix, time-stretch, pitch-shift, or add a second music layer. After video generation, restore the exported original segment as the final master audio and remove any generated audio track.",
  ].join("\n"), vocalTiming.mode);
}

export const PIANO_BALLAD_MV_PROMPT_TEMPLATE_VERSION = "piano-ballad-ref2va-v1";


const ROCK_SOLO_STYLE =
  "premium photorealistic live-action rock-solo cinematography with one real adult singer performing on stage with an electric guitar, natural skin texture, physically accurate hair, fabric, guitar lacquer, frets, strings, amp grille cloth, pedalboard, stage haze, spotlights, environmental light, reflections, lens behavior, and motion blur";

const ROCK_SOLO_PERFORMANCE =
  "Keep electric-guitar playing physically credible: fretting hand shifts along the neck and picking/strumming hand strikes the strings in time with the beat; amp and pedalboard stay grounded on stage. When vocals are audible in <Audio 1>, the singer's mouth, jaw, breath, and shoulders follow the sung phrasing while the guitar remains in play; when vocals are absent, lips stay naturally closed.";

const ROCK_SOLO_CAMERA =
  "Favor stable, mostly locked-off or very slow stabilized compositions. Hold each framing for most of its shot. Do not use continuous tracking, orbiting, crane movement, or handheld shake; create editorial energy through motivated hard cuts at phrase boundaries, changed scale, changed angle, and changed subject focus between face, electric-guitar hands/neck, amp and pedalboard, and the stage.";

const ROCK_INSTRUMENTAL_COVERAGE = [
  { camera: "locked-off 24 mm distant stage establishing frame with the singer small in frame or as a non-facial silhouette holding an electric guitar", target: "the stage and electric guitar in a distant wide composition without a singer face close-up", title: "舞台远景" },
  { camera: "locked-off 100 mm detail of both hands on the electric-guitar neck and strings", target: "the fretting and picking hands on the electric guitar only", title: "电吉他手部特写" },
  { camera: "locked-off 85 mm detail of the guitar amp grille and pedalboard on the stage floor", target: "amp and pedalboard detail only", title: "音箱踏板细节" },
  { camera: "locked-off 35 mm wide side silhouette of the performer and stage lights without the face readable", target: "the stage silhouette and electric guitar with no face close-up", title: "舞台远景" },
];

const ROCK_VOCAL_COVERAGE = [
  { camera: "locked-off 85 mm frontal facial close-up of the singer with electric guitar for lip sync", target: "prefer singer face close-up for lip sync", title: "歌手面部特写" },
  { camera: "locked-off 50 mm three-quarter upper-body close-up of the singer playing and singing", target: "upper-body singing close-up with the electric guitar neck in frame", title: "半身弹唱特写" },
  { camera: "locked-off 100 mm electric-guitar hands accent between phrases", target: "electric-guitar hands accent only between phrases", title: "电吉他手部特写" },
  { camera: "locked-off 100 mm intimate eye-and-mouth close-up", target: "tight facial close-up emphasizing mouth and eyes", title: "歌手面部特写" },
];

function rockSoloShotPlan(segment, duration, vocalMode, relativeStart = null) {
  const index = Math.max(1, Number(segment.index) || 1);
  const shotCount = duration < 4 ? 1 : duration < 8 ? 2 : duration < 12 ? 3 : 4;
  const noFace = vocalMode === "instrumental" || vocalMode === "pre_vocal";
  const enterAt = vocalMode === "vocal_enters" && relativeStart != null ? Math.max(0.5, Number(relativeStart) || 0) : null;
  const rotate = (list, offset) => list.map((_, i) => list[(i + offset) % list.length]);
  let cuts = [];
  if (enterAt != null && shotCount >= 2) {
    const first = Math.min(duration - 0.25, Math.max(0.5, enterAt));
    cuts = [first];
    if (shotCount >= 3) cuts.push(Math.min(duration - 0.2, first + (duration - first) * 0.5));
    if (shotCount >= 4) cuts.push(Math.min(duration - 0.15, first + (duration - first) * 0.75));
  } else {
    const fractions = shotCount === 2 ? [0.5] : shotCount === 3 ? [0.34, 0.68] : shotCount === 4 ? [0.25, 0.5, 0.75] : [];
    fractions.forEach((fraction, i) => cuts.push(Math.min(duration - 0.2, Math.max((cuts[i - 1] || 0) + 0.4, duration * fraction))));
  }
  const instrumental = rotate(ROCK_INSTRUMENTAL_COVERAGE, (index - 1) % 2);
  // Vocal coverage always opens on a face close-up so lip sync is readable from the first beat.
  const vocal = index % 2 === 0 ? ROCK_VOCAL_COVERAGE : [ROCK_VOCAL_COVERAGE[0], ROCK_VOCAL_COVERAGE[3], ROCK_VOCAL_COVERAGE[2], ROCK_VOCAL_COVERAGE[1]];
  const shots = [];
  for (let i = 0; i < shotCount; i += 1) {
    const startsAt = i === 0 ? 0 : cuts[i - 1];
    let faceSafe = noFace;
    let pick;
    if (enterAt != null) {
      faceSafe = startsAt + 0.05 < enterAt;
      pick = faceSafe ? instrumental[i % 2] : (i === (cuts.findIndex((c) => c >= enterAt - 0.05) + 1) ? ROCK_VOCAL_COVERAGE[0] : vocal[i % vocal.length]);
    } else {
      pick = (noFace ? instrumental : vocal)[i];
    }
    shots.push({ ...pick, faceSafe });
  }
  const name = enterAt != null ? "rock-vocal-enters-hybrid" : noFace ? `rock-instrumental-${(index - 1) % 2 ? "hands-first" : "wide-first"}` : `rock-vocal-${index % 2 ? "face-first" : "face-then-body"}`;
  const modeRule = noFace
    ? "Instrumental/no-vocal shot vocabulary only: wide stage establishing OR electric-guitar hands / neck / amp / pedal detail. Do not frame the singer's face; never use a singer face close-up while there is no audible vocal."
    : enterAt != null
      ? `Vocal-enters hybrid: before ${segmentTimestamp(enterAt)} use only wide stage or electric-guitar hands/amp/pedal coverage with no singer face close-up; after the audible vocal onset prefer singer face close-ups for lip sync.`
      : "Vocal-active shot vocabulary: prefer singer face close-ups and upper-body singing close-ups so lip sync to <Audio 1> stays readable; electric-guitar hands or wide stage shots are accents between phrases only.";
  return {
    shotCount,
    name,
    cuts,
    shots,
    timingRule:
      (shotCount === 1
        ? "The segment is very short; use one readable continuous shot and do not force a distracting cut. "
        : `Use ${shotCount} stable shot beats with motivated hard cuts near ${cuts.map(segmentTimestamp).join(", ")}. `) +
      "Never cut in the mid-lyric line or mid-syllable. Place every hard cut only on a phrase boundary, breath, or vocal gap in <Audio 1>; if a planned cut time falls inside a sung word, move it to the nearest phrase/breath/vocal gap. " +
      modeRule,
  };
}

function assertRockSoloAssets(assets) {
  const usable = assets.filter((asset) => asset?.mediaType !== "audio");
  const performers = usable.filter((asset) => asset.category !== "场景");
  const scenes = usable.filter((asset) => asset.category === "场景");
  if (!performers.length) throw new Error("摇滚独唱 MV 提示词至少需要一张人物素材");
  if (!scenes.length) throw new Error("摇滚独唱 MV 提示词至少需要一张场景素材");
  for (const asset of performers) {
    if (DUAL_SHEET_RE.test(`${clean(asset.description)} ${clean(asset.name)}`)) {
      throw new Error("rock-solo 禁止双人构图/人设表参考图：请改用单人单镜头定妆（dual character sheet rejected）");
    }
  }
  const indexOf = (asset) => usable.indexOf(asset) + 1;
  return { usable, performer: indexOf(performers[0]), scenes: scenes.map(indexOf) };
}

function rockSoloSubjectDefinition(asset, index) {
  if (asset.category === "场景") {
    return `<Subject ${index}> is the rock-solo performance stage environment shown in <Picture ${index}>: ${clean(asset.description, "An uploaded rock stage whose geography, light, amp, and pedalboard must be preserved.")} Preserve architecture anchors, stage lights, and amp/pedal placement; ignore labels and UI.`;
  }
  return `<Subject ${index}> is the single adult rock singer with electric guitar shown in <Picture ${index}>: ${clean(asset.description, "An uploaded adult solo rock singer holding an electric guitar on stage.")} Preserve exact face, adult age, hair, wardrobe, and electric guitar; this is a single performer only—never duplicate the person into a second figure; ignore character-sheet borders and multi-panel layouts.`;
}

/**
 * MiniMax H3 Ref2VA rock-solo MV prompt: one adult singer with electric guitar on stage.
 * Same six-section contract as folk-solo / piano-ballad with rock vocabulary and face gates.
 */
export function buildRockSoloMvPrompt({ projectName, segment, note = {}, assets = [], settings = {}, leadSilenceSec = 0 }) {
  const { usable, performer, scenes } = assertRockSoloAssets(assets);
  const duration = Math.max(0.25, Number(segment.duration) || 0.25);
  const segmentLabel = String(segment.index || 1).padStart(2, "0");
  const singer = `<Subject ${performer}>`;
  const sceneLabels = scenes.map((i) => `<Subject ${i}>`).join(", ");
  const vocalTiming = getSegmentVocalTiming(segment, note, settings, leadSilenceSec);
  const plan = rockSoloShotPlan(segment, duration, vocalTiming.mode, vocalTiming.relativeStart);
  const noVocal = vocalTiming.mode === "instrumental" || vocalTiming.mode === "pre_vocal";
  const lyric = clean(note.lyrics);
  const direction = clean(
    note.direction,
    noVocal
      ? "During electric-guitar accompaniment without vocals, stay on wide stage or guitar hands / amp / pedal coverage; do not cut to the singer's face."
      : "During audible singing, prefer face close-ups for lip sync; cut only on phrase boundaries.",
  );
  const lyricInstruction = lyric
    ? `The complete sung phrase is <d>[${lyricLanguage(lyric)}] ${lyric}</d>. Preserve its exact words and phrase timing from <Audio 1>; never invent lyrics or cut mid-line inside this phrase.`
    : note.kind === "instrumental"
      ? "This is an instrumental passage. Keep the mouth naturally closed; do not invent singing."
      : "No lyric transcript is supplied. Follow <Audio 1> phrase boundaries without inventing lyric text.";
  const vocalGate =
    vocalTiming.mode === "instrumental"
      ? "This entire segment is instrumental electric-guitar rock: keep lips naturally closed and never mimic singing; cover only the wide stage or electric-guitar hands / neck / amp / pedal—do not frame the singer's face."
      : vocalTiming.mode === "pre_vocal"
        ? "No audible vocal occurs in this segment: keep the mouth naturally closed. Use wide stage or electric-guitar hands / amp / pedal coverage only; do not frame the singer's face for a close-up."
        : vocalTiming.mode === "vocal_enters"
          ? `The singer begins singing only when the first audible vocal syllable in <Audio 1> starts at ${segmentTimestamp(vocalTiming.relativeStart)}. Before that moment keep the mouth closed and stay on wide stage or electric-guitar hands/amp/pedal coverage without a face close-up; at the onset cut on the breath to a singer face close-up and begin natural articulation—never anticipate the voice.`
          : "The singer sings only while a vocal is audibly present in <Audio 1>. Prefer singer face close-ups so lip sync stays readable; during pauses lips close and coverage may briefly go to electric-guitar hands or wide stage—never phantom-sing.";
  const style = clean(settings.style, ROCK_SOLO_STYLE);
  const performance = clean(settings.performance, ROCK_SOLO_PERFORMANCE);
  const continuity = clean(settings.continuity, "Preserve the singer's identity, wardrobe, electric guitar, screen direction, and stage geography across shots and segments.");
  const shotList = Array.from({ length: plan.shotCount }, (_, i) => `[Shot ${i + 1}]`).join(", ");
  const shotSections = plan.shots.map((shot, i) => {
    const intro = i === 0
      ? `${shot.camera}. Establish ${sceneLabels}, using <Picture ${scenes[0]}> as the primary spatial and lighting reference without copying it as a literal first frame.`
      : `At ${segmentTimestamp(plan.cuts[i - 1])}, hard cut only on a phrase boundary, breath, or vocal gap—never cut mid-lyric line—to ${shot.camera}.`;
    const gate = shot.faceSafe
      ? " Do not frame the singer's face; no singer face close-up in this instrumental/no-vocal coverage."
      : ` Prefer readable lip sync on the singer's face when vocals are audible. ${lyricInstruction}`;
    const extra = i === 0 ? ` ${vocalGate}${shot.faceSafe ? gate : ` ${lyricInstruction}`}` : gate;
    return `[Shot ${i + 1}] 【动作类型：${shot.title}】 ${intro} Focus on ${shot.target}. ${singer} is the single adult rock singer with electric guitar—never duplicate this performer into a second person.${extra} Hold this distinct composition; preserve identity, guitar ownership, correct fretting and picking contact, and natural motion blur.`;
  });
  return prependSilentPassageClosedMouth([
    "subject_definitions:",
    ...usable.map((asset, i) => rockSoloSubjectDefinition(asset, i + 1)),
    `<Audio 1> is the exact exported ${duration.toFixed(3)}-second source music segment from the current edited SOURCE TRACK. Preserve the complete music, silence, lead vocal, rhythm, phrasing, dynamics, loudness, and timing without replacement or remixing. It is the sole authoritative trigger for singing: visible mouths may sing only while vocals are audibly present in <Audio 1>.`,
    "",
    "summary:",
    `[reference generation + audio reuse] Create a ${duration.toFixed(3)}-second 16:9 photorealistic live-action rock-solo MV shot for segment ${segmentLabel} of “${clean(projectName, "Rock Solo MV")}”. ${singer} sings alone while playing an electric guitar on stage in ${sceneLabels}. Reuse <Audio 1> as the complete final soundtrack and do not use any uploaded image as a literal first frame. Single performer only—never duplicate the singer. ${plan.timingRule}`,
    "",
    "retention_analysis:",
    ...usable.map((asset, i) => retentionLine(asset, i + 1, i + 1, `${shotList} as visible or compositionally relevant`)),
    "<Audio 1>: fully_copy - reuse the exact source signal as the complete synchronized final soundtrack, preserving its vocal identity, instruments, mix balance, tempo, beat, phrase ending, dynamics, and duration.",
    "",
    "detailed_description:",
    `The target video uses ${style}. It must look like footage captured by a professional cinema camera of a real adult rock stage performance, never anime, illustration, game art, doll-like CGI, or a multi-panel character sheet. ${performance}`,
    `Camera stability rule: ${clean(settings.cameraStability, ROCK_SOLO_CAMERA)}`,
    `Vocal timing gate: ${vocalGate}`,
    "Cut discipline: Never cut mid-lyric line. Every hard cut must land on a phrase boundary, breath, or vocal gap in <Audio 1>.",
    `Segment-specific direction: ${direction}`,
    `Camera timing and adjacency rule: Use the ${plan.name} grammar. Change scale, angle, or subject focus at each cut while preserving stage geography and singer identity.`,
    ...shotSections,
    `Continuity: ${continuity} Do not reproduce reference-sheet backgrounds, printed labels, signatures, logos, subtitles, captions, lyric text, watermarks, or other readable text. Do not create extra musicians, duplicate the singer, exchange faces, deform hands or fingers, add extra frets, or invent a second identical person.`,
    "",
    "overall_soundscape:",
    "<Audio 1> is the authoritative synchronized soundtrack. Preserve the original vocal, electric guitar, mix balance, timing, phrase ending, dynamics, and loudness relationships exactly. Add only extremely subtle natural room reflections when necessary; no crowd noise, dialogue, or unrelated effects may compete with the music.",
    "",
    "non_diegetic_music:",
    "Use <Audio 1> unchanged as the complete final music track. Do not compose, replace, extend, shorten, fade, remix, time-stretch, pitch-shift, or add a second music layer. After video generation, restore the exported original segment as the final master audio and remove any generated audio track.",
  ].join("\n"), vocalTiming.mode);
}

export const ROCK_SOLO_MV_PROMPT_TEMPLATE_VERSION = "rock-solo-ref2va-v1";



const DANCE_EDM_STYLE =
  "premium photorealistic live-action dance-edm / club performance cinematography with one real adult singer-performer on a festival or club stage, LED walls, lasers, stage fog, club lighting, natural skin texture, physically accurate hair, fabric, sequins, deck/controller hardware, environmental light, reflections, lens behavior, and motion blur";

const DANCE_EDM_PERFORMANCE =
  "Keep dance moves physically credible and grounded: weight shifts, hip and shoulder accents, and arm gestures stay in time with the beat without cartoon exaggeration. When a DJ deck or controller is shown, hands land on faders, knobs, and pads with believable contact. When vocals are audible in <Audio 1>, the singer's mouth, jaw, breath, and shoulders follow the sung phrasing; when vocals are absent, lips stay naturally closed.";

const DANCE_EDM_CAMERA =
  "Favor stable, mostly locked-off or very slow stabilized compositions. Hold each framing for most of its shot. Do not use continuous tracking, orbiting, crane movement, or handheld shake; create editorial energy through motivated hard cuts at phrase boundaries, changed scale, changed angle, and changed subject focus between face, deck/controller hands, fog and laser beams, LED panels, and the club stage.";

const DANCE_EDM_INSTRUMENTAL_COVERAGE = [
  { camera: "locked-off 24 mm distant club/festival stage establishing with LED wall — performer small or non-facial silhouette", target: "the club stage and LED wall in a distant wide composition without a singer face close-up", title: "舞台远景" },
  { camera: "locked-off 100 mm detail of hands on DJ deck / controller / mixer faders", target: "the hands on the DJ deck or controller only", title: "Deck手部特写" },
  { camera: "locked-off 85 mm fog/laser beam + LED panel detail without readable face", target: "fog, laser beams, and LED panel detail only", title: "雾激光细节" },
  { camera: "locked-off 35 mm wide side silhouette of dancer/performer under strobes without face readable", target: "the stage silhouette under strobes with no face close-up", title: "舞台远景" },
];

const DANCE_EDM_VOCAL_COVERAGE = [
  { camera: "locked-off 85 mm frontal facial close-up of the singer for lip sync", target: "prefer singer face close-up for lip sync", title: "歌手面部特写" },
  { camera: "locked-off 50 mm three-quarter upper-body singing/dancing close-up", target: "upper-body singing and dancing close-up", title: "半身唱跳特写" },
  { camera: "locked-off 100 mm deck/controller hands accent between phrases", target: "deck/controller hands accent only between phrases", title: "Deck手部特写" },
  { camera: "locked-off 100 mm intimate eye-and-mouth close-up", target: "tight facial close-up emphasizing mouth and eyes", title: "歌手面部特写" },
];

function danceEdmShotPlan(segment, duration, vocalMode, relativeStart = null) {
  const index = Math.max(1, Number(segment.index) || 1);
  const shotCount = duration < 4 ? 1 : duration < 8 ? 2 : duration < 12 ? 3 : 4;
  const noFace = vocalMode === "instrumental" || vocalMode === "pre_vocal";
  const enterAt = vocalMode === "vocal_enters" && relativeStart != null ? Math.max(0.5, Number(relativeStart) || 0) : null;
  const rotate = (list, offset) => list.map((_, i) => list[(i + offset) % list.length]);
  let cuts = [];
  if (enterAt != null && shotCount >= 2) {
    const first = Math.min(duration - 0.25, Math.max(0.5, enterAt));
    cuts = [first];
    if (shotCount >= 3) cuts.push(Math.min(duration - 0.2, first + (duration - first) * 0.5));
    if (shotCount >= 4) cuts.push(Math.min(duration - 0.15, first + (duration - first) * 0.75));
  } else {
    const fractions = shotCount === 2 ? [0.5] : shotCount === 3 ? [0.34, 0.68] : shotCount === 4 ? [0.25, 0.5, 0.75] : [];
    fractions.forEach((fraction, i) => cuts.push(Math.min(duration - 0.2, Math.max((cuts[i - 1] || 0) + 0.4, duration * fraction))));
  }
  const instrumental = rotate(DANCE_EDM_INSTRUMENTAL_COVERAGE, (index - 1) % 2);
  // Vocal coverage always opens on a face close-up so lip sync is readable from the first beat.
  const vocal = index % 2 === 0 ? DANCE_EDM_VOCAL_COVERAGE : [DANCE_EDM_VOCAL_COVERAGE[0], DANCE_EDM_VOCAL_COVERAGE[3], DANCE_EDM_VOCAL_COVERAGE[2], DANCE_EDM_VOCAL_COVERAGE[1]];
  const shots = [];
  for (let i = 0; i < shotCount; i += 1) {
    const startsAt = i === 0 ? 0 : cuts[i - 1];
    let faceSafe = noFace;
    let pick;
    if (enterAt != null) {
      faceSafe = startsAt + 0.05 < enterAt;
      pick = faceSafe ? instrumental[i % 2] : (i === (cuts.findIndex((c) => c >= enterAt - 0.05) + 1) ? DANCE_EDM_VOCAL_COVERAGE[0] : vocal[i % vocal.length]);
    } else {
      pick = (noFace ? instrumental : vocal)[i];
    }
    shots.push({ ...pick, faceSafe });
  }
  const name = enterAt != null ? "dance-edm-vocal-enters-hybrid" : noFace ? `dance-edm-instrumental-${(index - 1) % 2 ? "deck-first" : "wide-first"}` : `dance-edm-vocal-${index % 2 ? "face-first" : "face-then-body"}`;
  const modeRule = noFace
    ? "Instrumental/no-vocal shot vocabulary only: wide club/LED/stage establishing OR deck/controller hands OR fog/laser silhouette. Do not frame the singer's face; never use a singer face close-up while there is no audible vocal."
    : enterAt != null
      ? `Vocal-enters hybrid: before ${segmentTimestamp(enterAt)} use only wide club/LED/stage, deck/controller hands, or fog/laser coverage with no singer face close-up; after the audible vocal onset prefer singer face close-ups for lip sync.`
      : "Vocal-active shot vocabulary: prefer singer face close-ups and upper-body singing/dancing close-ups so lip sync to <Audio 1> stays readable; deck/controller hands or wide club/LED shots are accents between phrases only.";
  return {
    shotCount,
    name,
    cuts,
    shots,
    timingRule:
      (shotCount === 1
        ? "The segment is very short; use one readable continuous shot and do not force a distracting cut. "
        : `Use ${shotCount} stable shot beats with motivated hard cuts near ${cuts.map(segmentTimestamp).join(", ")}. `) +
      "Never cut in the mid-lyric line or mid-syllable. Place every hard cut only on a phrase boundary, breath, or vocal gap in <Audio 1>; if a planned cut time falls inside a sung word, move it to the nearest phrase/breath/vocal gap. " +
      modeRule,
  };
}

function assertDanceEdmAssets(assets) {
  const usable = assets.filter((asset) => asset?.mediaType !== "audio");
  const performers = usable.filter((asset) => asset.category !== "场景");
  const scenes = usable.filter((asset) => asset.category === "场景");
  if (!performers.length) throw new Error("电子舞曲 MV 提示词至少需要一张人物素材");
  if (!scenes.length) throw new Error("电子舞曲 MV 提示词至少需要一张场景素材");
  for (const asset of performers) {
    if (DUAL_SHEET_RE.test(`${clean(asset.description)} ${clean(asset.name)}`)) {
      throw new Error("dance-edm 禁止双人构图/人设表参考图：请改用单人单镜头定妆（dual character sheet rejected）");
    }
  }
  const indexOf = (asset) => usable.indexOf(asset) + 1;
  return { usable, performer: indexOf(performers[0]), scenes: scenes.map(indexOf) };
}

function danceEdmSubjectDefinition(asset, index) {
  if (asset.category === "场景") {
    return `<Subject ${index}> is the dance-edm club/festival stage environment shown in <Picture ${index}>: ${clean(asset.description, "An uploaded club stage whose LED wall, lasers, fog, and deck placement must be preserved.")} Preserve architecture anchors, LED panels, laser/fog cues, and deck placement; ignore labels and UI.`;
  }
  return `<Subject ${index}> is the single adult dance-edm singer-performer shown in <Picture ${index}>: ${clean(asset.description, "An uploaded adult solo singer-performer on a club stage.")} Preserve exact face, adult age, hair, wardrobe, and stage styling; this is a single performer only—never duplicate the person into a second figure; ignore character-sheet borders and multi-panel layouts.`;
}

/**
 * MiniMax H3 Ref2VA dance-edm MV prompt: one adult singer-performer on a club/festival stage.
 * Same six-section contract as rock-solo / piano-ballad with dance-edm vocabulary and face gates.
 */
export function buildDanceEdmMvPrompt({ projectName, segment, note = {}, assets = [], settings = {}, leadSilenceSec = 0 }) {
  const { usable, performer, scenes } = assertDanceEdmAssets(assets);
  const duration = Math.max(0.25, Number(segment.duration) || 0.25);
  const segmentLabel = String(segment.index || 1).padStart(2, "0");
  const singer = `<Subject ${performer}>`;
  const sceneLabels = scenes.map((i) => `<Subject ${i}>`).join(", ");
  const vocalTiming = getSegmentVocalTiming(segment, note, settings, leadSilenceSec);
  const plan = danceEdmShotPlan(segment, duration, vocalTiming.mode, vocalTiming.relativeStart);
  const noVocal = vocalTiming.mode === "instrumental" || vocalTiming.mode === "pre_vocal";
  const lyric = clean(note.lyrics);
  const direction = clean(
    note.direction,
    noVocal
      ? "During dance-edm accompaniment without vocals, stay on wide club/LED/stage, deck/controller hands, or fog/laser coverage; do not cut to the singer's face."
      : "During audible singing, prefer face close-ups for lip sync; cut only on phrase boundaries.",
  );
  const lyricInstruction = lyric
    ? `The complete sung phrase is <d>[${lyricLanguage(lyric)}] ${lyric}</d>. Preserve its exact words and phrase timing from <Audio 1>; never invent lyrics or cut mid-line inside this phrase.`
    : note.kind === "instrumental"
      ? "This is an instrumental passage. Keep the mouth naturally closed; do not invent singing."
      : "No lyric transcript is supplied. Follow <Audio 1> phrase boundaries without inventing lyric text.";
  const vocalGate =
    vocalTiming.mode === "instrumental"
      ? "This entire segment is instrumental dance-edm: keep lips naturally closed and never mimic singing; cover only the wide club/LED/stage, deck/controller hands, or fog/laser silhouette—do not frame the singer's face."
      : vocalTiming.mode === "pre_vocal"
        ? "No audible vocal occurs in this segment: keep the mouth naturally closed. Use wide club/LED/stage, deck/controller hands, or fog/laser coverage only; do not frame the singer's face for a close-up."
        : vocalTiming.mode === "vocal_enters"
          ? `The singer begins singing only when the first audible vocal syllable in <Audio 1> starts at ${segmentTimestamp(vocalTiming.relativeStart)}. Before that moment keep the mouth closed and stay on wide club/LED/stage, deck/controller hands, or fog/laser coverage without a face close-up; at the onset cut on the breath to a singer face close-up and begin natural articulation—never anticipate the voice.`
          : "The singer sings only while a vocal is audibly present in <Audio 1>. Prefer singer face close-ups so lip sync stays readable; during pauses lips close and coverage may briefly go to deck/controller hands or wide club/LED stage—never phantom-sing.";
  const style = clean(settings.style, DANCE_EDM_STYLE);
  const performance = clean(settings.performance, DANCE_EDM_PERFORMANCE);
  const continuity = clean(settings.continuity, "Preserve the singer's identity, wardrobe, screen direction, and club stage geography across shots and segments.");
  const shotList = Array.from({ length: plan.shotCount }, (_, i) => `[Shot ${i + 1}]`).join(", ");
  const shotSections = plan.shots.map((shot, i) => {
    const intro = i === 0
      ? `${shot.camera}. Establish ${sceneLabels}, using <Picture ${scenes[0]}> as the primary spatial and lighting reference without copying it as a literal first frame.`
      : `At ${segmentTimestamp(plan.cuts[i - 1])}, hard cut only on a phrase boundary, breath, or vocal gap—never cut mid-lyric line—to ${shot.camera}.`;
    const gate = shot.faceSafe
      ? " Do not frame the singer's face; no singer face close-up in this instrumental/no-vocal coverage."
      : ` Prefer readable lip sync on the singer's face when vocals are audible. ${lyricInstruction}`;
    const extra = i === 0 ? ` ${vocalGate}${shot.faceSafe ? gate : ` ${lyricInstruction}`}` : gate;
    return `[Shot ${i + 1}] 【动作类型：${shot.title}】 ${intro} Focus on ${shot.target}. ${singer} is the single adult dance-edm singer-performer—never duplicate this performer into a second person.${extra} Hold this distinct composition; preserve identity, credible dance/deck contact, and natural motion blur.`;
  });
  return prependSilentPassageClosedMouth([
    "subject_definitions:",
    ...usable.map((asset, i) => danceEdmSubjectDefinition(asset, i + 1)),
    `<Audio 1> is the exact exported ${duration.toFixed(3)}-second source music segment from the current edited SOURCE TRACK. Preserve the complete music, silence, lead vocal, rhythm, phrasing, dynamics, loudness, and timing without replacement or remixing. It is the sole authoritative trigger for singing: visible mouths may sing only while vocals are audibly present in <Audio 1>.`,
    "",
    "summary:",
    `[reference generation + audio reuse] Create a ${duration.toFixed(3)}-second 16:9 photorealistic live-action dance-edm MV shot for segment ${segmentLabel} of “${clean(projectName, "Dance EDM MV")}”. ${singer} performs alone as a singer-performer on a club/festival stage in ${sceneLabels}. Reuse <Audio 1> as the complete final soundtrack and do not use any uploaded image as a literal first frame. Single performer only—never duplicate the singer. ${plan.timingRule}`,
    "",
    "retention_analysis:",
    ...usable.map((asset, i) => retentionLine(asset, i + 1, i + 1, `${shotList} as visible or compositionally relevant`)),
    "<Audio 1>: fully_copy - reuse the exact source signal as the complete synchronized final soundtrack, preserving its vocal identity, instruments, mix balance, tempo, beat, phrase ending, dynamics, and duration.",
    "",
    "detailed_description:",
    `The target video uses ${style}. It must look like footage captured by a professional cinema camera of a real adult dance-edm / club stage performance, never anime, illustration, game art, doll-like CGI, or a multi-panel character sheet. ${performance}`,
    `Camera stability rule: ${clean(settings.cameraStability, DANCE_EDM_CAMERA)}`,
    `Vocal timing gate: ${vocalGate}`,
    "Cut discipline: Never cut mid-lyric line. Every hard cut must land on a phrase boundary, breath, or vocal gap in <Audio 1>.",
    `Segment-specific direction: ${direction}`,
    `Camera timing and adjacency rule: Use the ${plan.name} grammar. Change scale, angle, or subject focus at each cut while preserving stage geography and singer identity.`,
    ...shotSections,
    `Continuity: ${continuity} Do not reproduce reference-sheet backgrounds, printed labels, signatures, logos, subtitles, captions, lyric text, watermarks, or other readable text. Do not create extra performers, duplicate the singer, exchange faces, deform hands or fingers, or invent a second identical person.`,
    "",
    "overall_soundscape:",
    "<Audio 1> is the authoritative synchronized soundtrack. Preserve the original vocal, electronic instruments, mix balance, timing, phrase ending, dynamics, and loudness relationships exactly. Add only extremely subtle natural room reflections when necessary; no crowd noise, dialogue, or unrelated effects may compete with the music.",
    "",
    "non_diegetic_music:",
    "Use <Audio 1> unchanged as the complete final music track. Do not compose, replace, extend, shorten, fade, remix, time-stretch, pitch-shift, or add a second music layer. After video generation, restore the exported original segment as the final master audio and remove any generated audio track.",
  ].join("\n"), vocalTiming.mode);
}

export const DANCE_EDM_MV_PROMPT_TEMPLATE_VERSION = "dance-edm-ref2va-v1";


const RAP_HIPHOP_STYLE =
  "premium photorealistic live-action rap-hiphop performance cinematography with one real adult rapper on a night street, rooftop, or underground stage, graffiti walls, neon signs, sodium streetlight and hard rim light, natural skin texture, physically accurate hair, streetwear fabric, jewelry, a handheld microphone, DJ turntable hardware, environmental light, reflections, lens behavior, and motion blur";

const RAP_HIPHOP_PERFORMANCE =
  "Keep the rapper's body language physically credible and grounded: head nods, shoulder bounces, and free-hand gestures land on the kick and snare without cartoon exaggeration; the other hand holds the handheld microphone close to the mouth with a believable grip. Rap delivery is dense: the mouth, jaw, tongue, and breath must articulate rapid syllables in exact sync with every audible word in <Audio 1>, with crisp consonant closures and visible breath catches at bar ends. When a DJ turntable is shown, hands land on the record and crossfader with believable contact. When vocals are absent, lips stay naturally closed.";

const RAP_HIPHOP_CAMERA =
  "Favor stable, mostly locked-off or very slow stabilized compositions, including low-angle hero framings. Hold each framing for most of its shot. Do not use continuous tracking, orbiting, crane movement, fisheye distortion, or handheld shake; create editorial energy through motivated hard cuts at bar/phrase boundaries, changed scale, changed angle, and changed subject focus between face and microphone, gesturing hands, turntable hands, graffiti and neon details, and the street or stage.";

const RAP_HIPHOP_INSTRUMENTAL_COVERAGE = [
  { camera: "locked-off 24 mm distant night street / rooftop / stage establishing with graffiti and neon — rapper small or non-facial silhouette", target: "the street or stage geography with graffiti and neon in a distant wide composition without a rapper face close-up", title: "街头远景" },
  { camera: "locked-off 100 mm detail of DJ hands scratching a vinyl record on the turntable and riding the crossfader", target: "the turntable hands only", title: "搓碟手部特写" },
  { camera: "locked-off 85 mm graffiti wall / neon sign / sneaker-on-pavement detail without readable face", target: "graffiti, neon, and streetwear detail only", title: "街头细节" },
  { camera: "locked-off 35 mm low-angle wide backlit silhouette of the rapper against streetlight haze with face unreadable", target: "the backlit silhouette with no face close-up", title: "街头远景" },
];

const RAP_HIPHOP_VOCAL_COVERAGE = [
  { camera: "locked-off 85 mm frontal facial close-up of the rapper with the handheld microphone near the mouth for lip sync", target: "prefer rapper face close-up for lip sync of dense rapid syllables", title: "歌手面部特写" },
  { camera: "locked-off 35 mm low-angle hero upper-body shot with free-hand gestures on the beat", target: "upper-body delivery with microphone and hand gestures", title: "半身说唱手势" },
  { camera: "locked-off 100 mm gesturing hand / microphone grip accent between bars", target: "hand gesture or microphone grip accent only between bars", title: "手势麦克风特写" },
  { camera: "locked-off 100 mm intimate eye-and-mouth close-up", target: "tight facial close-up emphasizing mouth articulation and eyes", title: "歌手面部特写" },
];

function rapHiphopShotPlan(segment, duration, vocalMode, relativeStart = null) {
  const index = Math.max(1, Number(segment.index) || 1);
  const shotCount = duration < 4 ? 1 : duration < 8 ? 2 : duration < 12 ? 3 : 4;
  const noFace = vocalMode === "instrumental" || vocalMode === "pre_vocal";
  const enterAt = vocalMode === "vocal_enters" && relativeStart != null ? Math.max(0.5, Number(relativeStart) || 0) : null;
  const rotate = (list, offset) => list.map((_, i) => list[(i + offset) % list.length]);
  let cuts = [];
  if (enterAt != null && shotCount >= 2) {
    const first = Math.min(duration - 0.25, Math.max(0.5, enterAt));
    cuts = [first];
    if (shotCount >= 3) cuts.push(Math.min(duration - 0.2, first + (duration - first) * 0.5));
    if (shotCount >= 4) cuts.push(Math.min(duration - 0.15, first + (duration - first) * 0.75));
  } else {
    const fractions = shotCount === 2 ? [0.5] : shotCount === 3 ? [0.34, 0.68] : shotCount === 4 ? [0.25, 0.5, 0.75] : [];
    fractions.forEach((fraction, i) => cuts.push(Math.min(duration - 0.2, Math.max((cuts[i - 1] || 0) + 0.4, duration * fraction))));
  }
  const instrumental = rotate(RAP_HIPHOP_INSTRUMENTAL_COVERAGE, (index - 1) % 2);
  // Vocal coverage always opens on a face close-up so lip sync is readable from the first beat.
  const vocal = index % 2 === 0 ? RAP_HIPHOP_VOCAL_COVERAGE : [RAP_HIPHOP_VOCAL_COVERAGE[0], RAP_HIPHOP_VOCAL_COVERAGE[3], RAP_HIPHOP_VOCAL_COVERAGE[2], RAP_HIPHOP_VOCAL_COVERAGE[1]];
  const shots = [];
  for (let i = 0; i < shotCount; i += 1) {
    const startsAt = i === 0 ? 0 : cuts[i - 1];
    let faceSafe = noFace;
    let pick;
    if (enterAt != null) {
      faceSafe = startsAt + 0.05 < enterAt;
      pick = faceSafe ? instrumental[i % 2] : (i === (cuts.findIndex((c) => c >= enterAt - 0.05) + 1) ? RAP_HIPHOP_VOCAL_COVERAGE[0] : vocal[i % vocal.length]);
    } else {
      pick = (noFace ? instrumental : vocal)[i];
    }
    shots.push({ ...pick, faceSafe });
  }
  const name = enterAt != null ? "rap-hiphop-vocal-enters-hybrid" : noFace ? `rap-hiphop-instrumental-${(index - 1) % 2 ? "turntable-first" : "wide-first"}` : `rap-hiphop-vocal-${index % 2 ? "face-first" : "face-then-gesture"}`;
  const modeRule = noFace
    ? "Instrumental/no-vocal shot vocabulary only: wide street/stage establishing OR turntable hands OR graffiti/neon detail OR backlit silhouette. Do not frame the singer's face; never use a singer face close-up while there is no audible vocal."
    : enterAt != null
      ? `Vocal-enters hybrid: before ${segmentTimestamp(enterAt)} use only wide street/stage, turntable hands, or graffiti/neon/silhouette coverage with no singer face close-up; after the audible vocal onset prefer singer face close-ups for lip sync.`
      : "Vocal-active shot vocabulary: prefer singer face close-ups and low-angle upper-body delivery shots so lip sync of dense rap syllables to <Audio 1> stays readable; hand-gesture/microphone or wide street shots are accents between bars only.";
  return {
    shotCount,
    name,
    cuts,
    shots,
    timingRule:
      (shotCount === 1
        ? "The segment is very short; use one readable continuous shot and do not force a distracting cut. "
        : `Use ${shotCount} stable shot beats with motivated hard cuts near ${cuts.map(segmentTimestamp).join(", ")}. `) +
      "Never cut in the mid-lyric line or mid-syllable. Place every hard cut only on a bar/phrase boundary, breath, or vocal gap in <Audio 1>; if a planned cut time falls inside a sung word, move it to the nearest phrase/breath/vocal gap. " +
      modeRule,
  };
}

function assertRapHiphopAssets(assets) {
  const usable = assets.filter((asset) => asset?.mediaType !== "audio");
  const performers = usable.filter((asset) => asset.category !== "场景");
  const scenes = usable.filter((asset) => asset.category === "场景");
  if (!performers.length) throw new Error("说唱 MV 提示词至少需要一张人物素材");
  if (!scenes.length) throw new Error("说唱 MV 提示词至少需要一张场景素材");
  for (const asset of performers) {
    if (DUAL_SHEET_RE.test(`${clean(asset.description)} ${clean(asset.name)}`)) {
      throw new Error("rap-hiphop 禁止双人构图/人设表参考图：请改用单人单镜头定妆（dual character sheet rejected）");
    }
  }
  const indexOf = (asset) => usable.indexOf(asset) + 1;
  return { usable, performer: indexOf(performers[0]), scenes: scenes.map(indexOf) };
}

function rapHiphopSubjectDefinition(asset, index) {
  if (asset.category === "场景") {
    return `<Subject ${index}> is the rap-hiphop street/rooftop/stage environment shown in <Picture ${index}>: ${clean(asset.description, "An uploaded night street or stage whose graffiti, neon, streetlight, and turntable placement must be preserved.")} Preserve architecture anchors, graffiti, neon signage, streetlight cues, and turntable placement; ignore labels and UI.`;
  }
  return `<Subject ${index}> is the single adult rapper shown in <Picture ${index}>: ${clean(asset.description, "An uploaded adult solo rapper with a handheld microphone.")} Preserve exact face, adult age, hair, streetwear, jewelry, and microphone styling; this is a single performer only—never duplicate the person into a second figure; ignore character-sheet borders and multi-panel layouts.`;
}

/**
 * MiniMax H3 Ref2VA rap-hiphop MV prompt: one adult rapper on a night street / rooftop / stage.
 * Same six-section contract as rock-solo / piano-ballad with rap-hiphop vocabulary (dense-syllable lip sync, mic, turntable, graffiti/neon) and face gates.
 */
export function buildRapHiphopMvPrompt({ projectName, segment, note = {}, assets = [], settings = {}, leadSilenceSec = 0 }) {
  const { usable, performer, scenes } = assertRapHiphopAssets(assets);
  const duration = Math.max(0.25, Number(segment.duration) || 0.25);
  const segmentLabel = String(segment.index || 1).padStart(2, "0");
  const singer = `<Subject ${performer}>`;
  const sceneLabels = scenes.map((i) => `<Subject ${i}>`).join(", ");
  const vocalTiming = getSegmentVocalTiming(segment, note, settings, leadSilenceSec);
  const plan = rapHiphopShotPlan(segment, duration, vocalTiming.mode, vocalTiming.relativeStart);
  const noVocal = vocalTiming.mode === "instrumental" || vocalTiming.mode === "pre_vocal";
  const lyric = clean(note.lyrics);
  const direction = clean(
    note.direction,
    noVocal
      ? "During rap-hiphop beat without vocals without vocals, stay on wide street/stage, turntable hands, or graffiti/neon/silhouette coverage; do not cut to the singer's face."
      : "During audible singing, prefer face close-ups for lip sync; cut only on phrase boundaries.",
  );
  const lyricInstruction = lyric
    ? `The complete sung phrase is <d>[${lyricLanguage(lyric)}] ${lyric}</d>. Preserve its exact words and phrase timing from <Audio 1>; never invent lyrics or cut mid-line inside this phrase.`
    : note.kind === "instrumental"
      ? "This is an instrumental passage. Keep the mouth naturally closed; do not invent singing."
      : "No lyric transcript is supplied. Follow <Audio 1> phrase boundaries without inventing lyric text.";
  const vocalGate =
    vocalTiming.mode === "instrumental"
      ? "This entire segment is an instrumental rap-hiphop beat: keep lips naturally closed and never mimic singing; cover only the wide street/stage, turntable hands, or graffiti/neon/silhouette coverage—do not frame the singer's face."
      : vocalTiming.mode === "pre_vocal"
        ? "No audible vocal occurs in this segment: keep the mouth naturally closed. Use wide street/stage, turntable hands, or graffiti/neon/silhouette coverage only; do not frame the singer's face for a close-up."
        : vocalTiming.mode === "vocal_enters"
          ? `The singer begins singing only when the first audible rap syllable in <Audio 1> starts at ${segmentTimestamp(vocalTiming.relativeStart)}. Before that moment keep the mouth closed and stay on wide street/stage, turntable hands, or graffiti/neon/silhouette coverage without a face close-up; at the onset cut on the breath to a rapper face close-up and begin natural articulation—never anticipate the voice.`
          : "The rapper raps only while a vocal is audibly present in <Audio 1>. Prefer rapper face close-ups so dense-syllable lip sync stays readable; during pauses lips close and coverage may briefly go to hand-gesture/microphone accents or the wide street/stage—never phantom-sing.";
  const style = clean(settings.style, RAP_HIPHOP_STYLE);
  const performance = clean(settings.performance, RAP_HIPHOP_PERFORMANCE);
  const continuity = clean(settings.continuity, "Preserve the singer's identity, wardrobe, screen direction, and street/stage geography across shots and segments.");
  const shotList = Array.from({ length: plan.shotCount }, (_, i) => `[Shot ${i + 1}]`).join(", ");
  const shotSections = plan.shots.map((shot, i) => {
    const intro = i === 0
      ? `${shot.camera}. Establish ${sceneLabels}, using <Picture ${scenes[0]}> as the primary spatial and lighting reference without copying it as a literal first frame.`
      : `At ${segmentTimestamp(plan.cuts[i - 1])}, hard cut only on a bar/phrase boundary, breath, or vocal gap—never cut mid-lyric line—to ${shot.camera}.`;
    const gate = shot.faceSafe
      ? " Do not frame the singer's face; no singer face close-up in this instrumental/no-vocal coverage."
      : ` Prefer readable lip sync on the singer's face when vocals are audible. ${lyricInstruction}`;
    const extra = i === 0 ? ` ${vocalGate}${shot.faceSafe ? gate : ` ${lyricInstruction}`}` : gate;
    return `[Shot ${i + 1}] 【动作类型：${shot.title}】 ${intro} Focus on ${shot.target}. ${singer} is the single adult rapper—never duplicate this performer into a second person.${extra} Hold this distinct composition; preserve identity, credible microphone grip, gesture, and turntable contact, and natural motion blur.`;
  });
  return prependSilentPassageClosedMouth([
    "subject_definitions:",
    ...usable.map((asset, i) => rapHiphopSubjectDefinition(asset, i + 1)),
    `<Audio 1> is the exact exported ${duration.toFixed(3)}-second source music segment from the current edited SOURCE TRACK. Preserve the complete music, silence, lead vocal, rhythm, phrasing, dynamics, loudness, and timing without replacement or remixing. It is the sole authoritative trigger for singing: visible mouths may sing only while vocals are audibly present in <Audio 1>.`,
    "",
    "summary:",
    `[reference generation + audio reuse] Create a ${duration.toFixed(3)}-second 16:9 photorealistic live-action rap-hiphop MV shot for segment ${segmentLabel} of “${clean(projectName, "Rap Hiphop MV")}”. ${singer} performs alone as a rapper with a handheld microphone on a night street, rooftop, or stage in ${sceneLabels}. Reuse <Audio 1> as the complete final soundtrack and do not use any uploaded image as a literal first frame. Single performer only—never duplicate the singer. ${plan.timingRule}`,
    "",
    "retention_analysis:",
    ...usable.map((asset, i) => retentionLine(asset, i + 1, i + 1, `${shotList} as visible or compositionally relevant`)),
    "<Audio 1>: fully_copy - reuse the exact source signal as the complete synchronized final soundtrack, preserving its vocal identity, instruments, mix balance, tempo, beat, phrase ending, dynamics, and duration.",
    "",
    "detailed_description:",
    `The target video uses ${style}. It must look like footage captured by a professional cinema camera of a real adult rap-hiphop street or stage performance, never anime, illustration, game art, doll-like CGI, or a multi-panel character sheet. ${performance}`,
    `Camera stability rule: ${clean(settings.cameraStability, RAP_HIPHOP_CAMERA)}`,
    `Vocal timing gate: ${vocalGate}`,
    "Cut discipline: Never cut mid-lyric line or mid-bar. Every hard cut must land on a phrase boundary, breath, or vocal gap in <Audio 1>.",
    `Segment-specific direction: ${direction}`,
    `Camera timing and adjacency rule: Use the ${plan.name} grammar. Change scale, angle, or subject focus at each cut while preserving stage geography and singer identity.`,
    ...shotSections,
    `Continuity: ${continuity} Do not reproduce reference-sheet backgrounds, printed labels, signatures, logos, subtitles, captions, lyric text, watermarks, or other readable text. Do not create extra performers, duplicate the singer, exchange faces, deform hands or fingers, or invent a second identical person.`,
    "",
    "overall_soundscape:",
    "<Audio 1> is the authoritative synchronized soundtrack. Preserve the original rap vocal, beat, bass, and samples, mix balance, timing, phrase ending, dynamics, and loudness relationships exactly. Add only extremely subtle natural room reflections when necessary; no crowd noise, dialogue, or unrelated effects may compete with the music.",
    "",
    "non_diegetic_music:",
    "Use <Audio 1> unchanged as the complete final music track. Do not compose, replace, extend, shorten, fade, remix, time-stretch, pitch-shift, or add a second music layer. After video generation, restore the exported original segment as the final master audio and remove any generated audio track.",
  ].join("\n"), vocalTiming.mode);
}

export const RAP_HIPHOP_MV_PROMPT_TEMPLATE_VERSION = "rap-hiphop-ref2va-v1";


/** Registry of production MV prompt templates. Add new genres here; CLI/UI read from it. */
export const MV_PROMPT_TEMPLATES = Object.freeze({
  band: Object.freeze({ id: "band", label: "乐队现场（band live）", version: BAND_MV_PROMPT_TEMPLATE_VERSION, build: buildStandardBandMvPrompt }),
  "folk-solo": Object.freeze({ id: "folk-solo", label: "民谣独唱（吉他弹唱）", version: FOLK_SOLO_MV_PROMPT_TEMPLATE_VERSION, build: buildFolkSoloMvPrompt }),
  "folk-duo": Object.freeze({ id: "folk-duo", label: "民谣双人（主唱 + 吉他手）", version: FOLK_DUO_MV_PROMPT_TEMPLATE_VERSION, build: buildFolkDuoMvPrompt }),
  "piano-ballad": Object.freeze({ id: "piano-ballad", label: "钢琴抒情独唱（自弹自唱）", version: PIANO_BALLAD_MV_PROMPT_TEMPLATE_VERSION, build: buildPianoBalladMvPrompt }),
  "rock-solo": Object.freeze({ id: "rock-solo", label: "摇滚独唱（电吉他舞台）", version: ROCK_SOLO_MV_PROMPT_TEMPLATE_VERSION, build: buildRockSoloMvPrompt }),
  "dance-edm": Object.freeze({ id: "dance-edm", label: "电子舞曲（舞台/俱乐部）", version: DANCE_EDM_MV_PROMPT_TEMPLATE_VERSION, build: buildDanceEdmMvPrompt }),
  "rap-hiphop": Object.freeze({ id: "rap-hiphop", label: "说唱嘻哈（街头/舞台）", version: RAP_HIPHOP_MV_PROMPT_TEMPLATE_VERSION, build: buildRapHiphopMvPrompt }),
});

/** Soft-normalize template id for UI restore / PUT persistence. Unknown → band. */
export function normalizeMvPromptTemplateId(raw) {
  const id = String(raw ?? "").trim();
  if (!id || !MV_PROMPT_TEMPLATES[id]) return "band";
  return id;
}

export function listMvPromptTemplates() {
  return Object.values(MV_PROMPT_TEMPLATES).map(({ id, label, version }) => ({ id, label, version }));
}

export function buildMvPromptForTemplate(templateId, input) {
  const entry = MV_PROMPT_TEMPLATES[String(templateId || "").trim()];
  if (!entry) throw new Error(`未知 MV 模板「${templateId}」；可选：${Object.keys(MV_PROMPT_TEMPLATES).join("、")}`);
  return entry.build(input);
}

/** Normalize vocalDensity: label or syllables/sec number → sparse|medium|dense|null */
function normalizeVocalDensity(raw) {
  if (raw == null || raw === "") return null;
  if (typeof raw === "number" && Number.isFinite(raw)) {
    if (raw < 2.5) return "sparse";
    if (raw < 4) return "medium";
    return "dense";
  }
  const s = String(raw).trim().toLowerCase();
  if (s === "sparse" || s === "medium" || s === "dense") return s;
  const n = Number(s);
  if (Number.isFinite(n)) return normalizeVocalDensity(n);
  return null;
}

function normalizeInstruments(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((x) => String(x ?? "").trim().toLowerCase().replace(/[_\s]+/g, "-"))
    .filter(Boolean);
}

function normalizeEnergy(raw) {
  if (raw == null || raw === "") return null;
  const s = String(raw).trim().toLowerCase();
  if (s === "low" || s === "medium" || s === "high") return s;
  return null;
}

/**
 * Heuristic music-signal → MV prompt template recommend (deterministic, no ML).
 * @param {object} [signals]
 * @returns {{ templateId: string, label: string, version: string, confidence: number, reasons: string[], alternatives: Array<{templateId:string,label:string,confidence:number}> }}
 */
export function recommendMvPromptTemplate(signals = {}) {
  const src = signals && typeof signals === "object" ? signals : {};
  const bpm = typeof src.bpm === "number" && Number.isFinite(src.bpm) ? src.bpm : null;
  const vocalDensity = normalizeVocalDensity(src.vocalDensity);
  const energy = normalizeEnergy(src.energy);
  const instruments = normalizeInstruments(src.instruments);
  const performers = typeof src.performers === "number" && Number.isFinite(src.performers) ? src.performers : null;
  const hints = String(src.hints ?? "");

  const scores = Object.create(null);
  const reasonBags = Object.create(null);
  for (const id of Object.keys(MV_PROMPT_TEMPLATES)) {
    scores[id] = 0;
    reasonBags[id] = [];
  }

  const bump = (id, points, reason) => {
    if (!scores[id] && scores[id] !== 0) return;
    scores[id] += points;
    if (reason) reasonBags[id].push(reason);
  };

  // --- hints / keywords (hard preference) ---
  if (hints) {
    if (/说唱|rap|hip[-\s]?hop/i.test(hints)) bump("rap-hiphop", 9, "hints 命中说唱/rap/hip-hop");
    if (/edm|电子舞|club|disco/i.test(hints)) bump("dance-edm", 9, "hints 命中电子舞/EDM/club");
    if (/摇滚|rock|电吉他/i.test(hints)) bump("rock-solo", 9, "hints 命中摇滚/rock/电吉他");
    if (/钢琴|piano|ballad/i.test(hints)) bump("piano-ballad", 9, "hints 命中钢琴/ballad");
    if (/民谣双人|folk[-\s]?duo|\bduo\b|二人/i.test(hints)) bump("folk-duo", 9, "hints 命中民谣双人/duo");
    else if (/民谣|folk|木吉他|acoustic/i.test(hints)) bump("folk-solo", 8, "hints 命中民谣/folk/木吉他");
    if (/乐队|band\s*live|\bband\b/i.test(hints)) bump("band", 8, "hints 命中乐队/band");
    if (/urban|街头|street|cypher|涂鸦/i.test(hints)) bump("rap-hiphop", 3.5, "hints 含都市/街头意象");
  }

  // --- instruments ---
  const has = (name) => instruments.includes(name);
  if (has("synth") || has("synthesizer") || has("controller")) bump("dance-edm", 2.5, "乐器含 synth");
  if (has("turntable") || has("dj")) bump("rap-hiphop", 3, "乐器含 turntable/DJ");
  if (has("piano") || has("grand-piano") || has("keyboard") && !has("synth")) {
    if (has("piano") || has("grand-piano")) bump("piano-ballad", 3.5, "乐器含 piano");
  }
  if (has("electric-guitar") || has("elec-guitar")) bump("rock-solo", 3.5, "乐器含 electric-guitar");
  if (has("acoustic-guitar") || has("acoustic") || has("木吉他")) {
    bump("folk-solo", 2.5, "乐器含 acoustic-guitar");
    bump("folk-duo", 2.0, "乐器含 acoustic-guitar（双人候选）");
  }
  if (has("drums") || has("drum-kit")) {
    bump("band", 1.2, "乐器含 drums");
    bump("rock-solo", 0.8, "乐器含 drums");
    bump("dance-edm", 0.6, "乐器含 drums");
  }

  // --- bpm / energy / density / performers ---
  if (bpm != null) {
    if (bpm >= 128) {
      bump("dance-edm", 2.5, `BPM ${bpm}≥128 偏电子舞`);
      bump("rap-hiphop", 1.0, `BPM ${bpm} 偏快`);
    } else if (bpm <= 90) {
      bump("piano-ballad", 2.5, `BPM ${bpm}≤90 偏抒情`);
      bump("folk-solo", 1.5, `BPM ${bpm} 偏慢`);
    } else if (bpm >= 100 && bpm < 128) {
      bump("rock-solo", 1.0, `BPM ${bpm} 中快`);
      bump("rap-hiphop", 1.2, `BPM ${bpm} 中快`);
      bump("band", 0.8, `BPM ${bpm} 中快`);
    }
  }

  if (energy === "high") {
    bump("dance-edm", 2.0, "能量 high");
    bump("rock-solo", 2.0, "能量 high");
    bump("rap-hiphop", 1.2, "能量 high");
  } else if (energy === "low") {
    bump("piano-ballad", 2.0, "能量 low");
    bump("folk-solo", 1.5, "能量 low");
  } else if (energy === "medium") {
    bump("band", 0.8, "能量 medium");
    bump("folk-duo", 0.5, "能量 medium");
  }

  if (vocalDensity === "dense") {
    bump("rap-hiphop", 4.0, "人声密度 dense，偏说唱");
  } else if (vocalDensity === "sparse") {
    bump("piano-ballad", 2.0, "人声密度 sparse");
    bump("folk-solo", 1.5, "人声密度 sparse");
  } else if (vocalDensity === "medium") {
    bump("folk-solo", 0.8, "人声密度 medium");
    bump("band", 0.6, "人声密度 medium");
  }

  if (performers != null) {
    if (performers >= 2) {
      bump("folk-duo", 4.5, `表演者 ${performers} 人，偏双人`);
      bump("band", 1.5, `表演者 ${performers} 人`);
    } else if (performers === 1) {
      bump("folk-solo", 1.0, "单人表演");
      bump("piano-ballad", 0.8, "单人表演");
      bump("rock-solo", 0.8, "单人表演");
      bump("rap-hiphop", 0.6, "单人表演");
      bump("dance-edm", 0.6, "单人表演");
    }
  }

  // Combo bonuses (design sketch)
  if (bpm != null && bpm >= 128 && energy === "high" && (has("synth") || has("synthesizer"))) {
    bump("dance-edm", 3.0, "BPM≥128 + high + synth 组合");
  }
  if (bpm != null && bpm <= 90 && vocalDensity === "sparse" && (has("piano") || has("grand-piano"))) {
    bump("piano-ballad", 3.0, "慢速 + sparse + piano 组合");
  }
  if ((has("electric-guitar") || has("elec-guitar")) && energy === "high") {
    bump("rock-solo", 3.0, "电吉他 + high 能量组合");
  }
  if (performers != null && performers >= 2 && (has("acoustic-guitar") || has("acoustic"))) {
    bump("folk-duo", 3.0, "双人 + 木吉他组合");
  }
  if (vocalDensity === "dense" && /urban|街头|street|cypher/i.test(hints)) {
    bump("rap-hiphop", 2.5, "dense + 都市 hints 组合");
  }

  const hasAnySignal =
    bpm != null ||
    vocalDensity != null ||
    energy != null ||
    instruments.length > 0 ||
    performers != null ||
    hints.trim().length > 0;

  if (!hasAnySignal) {
    bump("band", 1.0, "信号不足，默认推荐乐队现场（band）");
  }

  const ranked = Object.keys(scores)
    .map((id) => ({ id, score: scores[id], reasons: reasonBags[id] }))
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));

  const top = ranked[0];
  const maxScore = Math.max(top.score, 0.0001);
  // Confidence: empty → ~0.25; strong hint/combo → up to ~0.95
  const rawConf = hasAnySignal ? Math.min(0.95, 0.35 + maxScore / 18) : 0.25;
  const confidence = Math.round(rawConf * 1000) / 1000;

  const entry = MV_PROMPT_TEMPLATES[top.id];
  const reasons = top.reasons.length
    ? top.reasons.slice(0, 6)
    : ["综合信号得分最高"];

  const alternatives = ranked
    .slice(1)
    .filter((r) => r.score > 0)
    .slice(0, 2)
    .map((r) => {
      const e = MV_PROMPT_TEMPLATES[r.id];
      const c = Math.round(Math.min(0.9, 0.3 + r.score / 18) * 1000) / 1000;
      return { templateId: r.id, label: e.label, confidence: c };
    });

  return {
    templateId: top.id,
    label: entry.label,
    version: entry.version,
    confidence,
    reasons,
    alternatives,
  };
}
