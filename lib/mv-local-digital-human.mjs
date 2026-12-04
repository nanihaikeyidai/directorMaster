/**
 * Local Meilin digital-human (MiniMaxH3ReferenceToVideo + VRGDG AudioDrive) helpers.
 * Used by lib/workflow.ts, the MV page, the CLI, and tests.
 */
function workflowEntries(workflow) {
  if (Array.isArray(workflow?.nodes)) {
    return workflow.nodes
      .filter((node) => node && node.type && node.type !== 'MarkdownNote')
      .map((node) => [String(node.id), node, 'ui']);
  }
  return Object.entries(workflow || {})
    .filter(([, value]) => value && typeof value === 'object' && value.class_type)
    .map(([id, node]) => [String(id), node, 'api']);
}

function classOf(node, format) {
  return format === 'ui' ? node.type : node.class_type;
}

function ensureInputs(node, format) {
  if (format === 'ui') {
    throw new Error('VRGDG 数字人工作流目前只支持 API JSON（请先转成 API 格式再提交）');
  }
  return node.inputs || (node.inputs = {});
}

export function collectClassTypes(workflow) {
  const classes = new Set();
  for (const [, node, format] of workflowEntries(workflow)) {
    const cls = classOf(node, format);
    if (cls) classes.add(cls);
  }
  return classes;
}

export function detectLocalWorkflowKind(workflow) {
  const classes = collectClassTypes(workflow);
  if (classes.has('MiniMaxH3Director')) return 'director';
  if (classes.has('MiniMaxH3ReferenceToVideo') && classes.has('VRGDG_MiniMaxH3AudioDrive')) {
    return 'digital-human';
  }
  return null;
}

export function isSupportedLocalWorkflow(workflow) {
  const kind = detectLocalWorkflowKind(workflow);
  return kind === 'director' || kind === 'digital-human';
}

export const LEGACY_MV_LOCAL_MARKER = 'workspace\\workflows\\mv-local';
export const LEGACY_MV_LOCAL_MARKER_POSIX = 'workspace/workflows/mv-local';

export function resolveSavedLocalWorkflowPath(saved, defaultPath, previousDefaults = []) {
  const value = String(saved || '').trim();
  if (!value) return defaultPath;
  if (value.includes(LEGACY_MV_LOCAL_MARKER) || value.includes(LEGACY_MV_LOCAL_MARKER_POSIX)) {
    return defaultPath;
  }
  const previous = new Set(previousDefaults.map((item) => String(item)));
  if (previous.has(value)) return defaultPath;
  return value;
}

function nextNodeId(workflow) {
  const ids = Object.keys(workflow).map(Number).filter(Number.isFinite);
  return Math.max(300, ...ids) + 1;
}

function findNodes(workflow, classType) {
  return workflowEntries(workflow).filter(([, node, format]) => classOf(node, format) === classType);
}

function promptLabels(prompt, prefix) {
  return Array.from(
    new Set(Array.from(String(prompt || '').matchAll(new RegExp(`<${prefix}\\s+(\\d+)>`, 'g')), (match) => Number(match[1]))),
  ).sort((a, b) => a - b);
}

function assetFileName(asset) {
  return String(asset?.fileName || '').trim();
}

function audioNodeId(link) {
  return Array.isArray(link) && link.length >= 1 ? String(link[0]) : null;
}

/**
 * Patch one segment into a VRGDG digital-human API graph.
 * Multi-segment Director timelines are not supported here — call once per clip.
 */
export function patchDigitalHumanWorkflow(original, segment, settings = {}) {
  if (!segment) throw new Error('至少需要一个片段');
  const workflow = structuredClone(original);
  if (Array.isArray(workflow.nodes)) {
    throw new Error('VRGDG 数字人工作流目前只支持 API JSON');
  }
  const refEntry = findNodes(workflow, 'MiniMaxH3ReferenceToVideo')[0];
  const driveEntry = findNodes(workflow, 'VRGDG_MiniMaxH3AudioDrive')[0];
  if (!refEntry) throw new Error('缺少 MiniMaxH3ReferenceToVideo 节点');
  if (!driveEntry) throw new Error('缺少 VRGDG_MiniMaxH3AudioDrive 节点');
  const refInputs = ensureInputs(refEntry[1], 'api');
  const driveInputs = ensureInputs(driveEntry[1], 'api');

  const pictures = Array.isArray(segment.pictures) ? segment.pictures : [];
  const audios = Array.isArray(segment.audios) ? segment.audios : [];
  if (!pictures.length) throw new Error('数字人工作流至少需要一张人物或场景图片');
  if (!audios.length) throw new Error('数字人工作流至少需要一条源音频（用于 Audio Drive 口型锁定）');
  if (pictures.length > 9) throw new Error('数字人工作流最多支持 9 张参考图');

  let nextId = nextNodeId(workflow);
  const imageNodes = findNodes(workflow, 'LoadImage');
  pictures.forEach((asset, index) => {
    const fileName = assetFileName(asset);
    if (!fileName) throw new Error(`第 ${index + 1} 张参考图缺少文件名`);
    const nodeId = imageNodes[index]?.[0] || String(nextId++);
    workflow[nodeId] = { class_type: 'LoadImage', inputs: { image: fileName }, _meta: workflow[nodeId]?._meta || { title: `加载图像 · Picture ${index + 1}` } };
    refInputs[`ref_images.ref_image_${index}`] = [nodeId, 0];
  });
  for (let index = pictures.length; index < 9; index += 1) {
    delete refInputs[`ref_images.ref_image_${index}`];
  }
  // Unused leftover LoadImage nodes beyond the current picture count would still
  // execute in Comfy if referenced; they are left in the graph but unlinked.

  const audioFile = assetFileName(audios[0]);
  if (!audioFile) throw new Error('源音频缺少文件名');
  const existingAudio = findNodes(workflow, 'LoadAudio')[0];
  const audioId = existingAudio?.[0] || String(nextId++);
  workflow[audioId] = {
    class_type: 'LoadAudio',
    inputs: { audio: audioFile, audioUI: '' },
    _meta: workflow[audioId]?._meta || { title: '加载音频 · Audio 1' },
  };
  const audioLink = [audioId, 0];

  const trimEntry = findNodes(workflow, 'TrimAudioDuration')[0];
  let drivenAudio = audioLink;
  if (trimEntry) {
    const trimInputs = ensureInputs(trimEntry[1], 'api');
    trimInputs.audio = audioLink;
    drivenAudio = [trimEntry[0], 0];
  }

  const lengthEntry = findNodes(workflow, 'SoundFlow_GetLength')[0];
  if (lengthEntry) ensureInputs(lengthEntry[1], 'api').audio = drivenAudio;

  driveInputs.source_audio = drivenAudio;
  driveInputs.av_latent = driveInputs.av_latent || [refEntry[0], 1];
  refInputs['ref_audios.ref_audio_0'] = drivenAudio;
  for (let index = 1; index < 3; index += 1) delete refInputs[`ref_audios.ref_audio_${index}`];

  if (settings.width) refInputs.width = Number(settings.width);
  if (settings.height) refInputs.height = Number(settings.height);

  const promptText = String(segment.prompt || '');
  const promptEntry = findNodes(workflow, 'CR Prompt Text')[0];
  if (promptEntry) ensureInputs(promptEntry[1], 'api').prompt = promptText;
  else refInputs.prompt = promptText;

  const scheduler = findNodes(workflow, 'BasicScheduler')[0];
  if (scheduler?.[1]?.inputs && settings.steps != null) scheduler[1].inputs.steps = Number(settings.steps);
  const sampler = findNodes(workflow, 'KSamplerSelect')[0];
  if (sampler?.[1]?.inputs && settings.sampler) sampler[1].inputs.sampler_name = settings.sampler;
  const noise = findNodes(workflow, 'RandomNoise')[0];
  if (noise?.[1]?.inputs && settings.seed != null) noise[1].inputs.noise_seed = Number(settings.seed);
  const shift = findNodes(workflow, 'MiniMaxH3SigmaShift')[0];
  if (shift?.[1]?.inputs) {
    if (settings.shiftVideo != null) shift[1].inputs.shift_video = Number(settings.shiftVideo);
    if (settings.shiftAudio != null) shift[1].inputs.shift_audio = Number(settings.shiftAudio);
  }
  const combine = findNodes(workflow, 'VHS_VideoCombine')[0];
  if (combine?.[1]?.inputs) {
    const prefixBase = 'video/director-mv-digital-human';
    const segId = String(segment.id || '').replace(/[^\w\-]+/g, '') || '';
    combine[1].inputs.filename_prefix = segId ? `${prefixBase}-${segId}` : prefixBase;
    if (settings.frameRate) combine[1].inputs.frame_rate = Number(settings.frameRate);
  }
  return workflow;
}

export function validateDigitalHumanReferences(workflow, segments) {
  if (!Array.isArray(segments) || segments.length !== 1) {
    throw new Error('引用校验失败：VRGDG 数字人工作流每次只能校验 / 编译一个片段');
  }
  const segment = segments[0];
  const issues = [];
  const kind = detectLocalWorkflowKind(workflow);
  if (kind !== 'digital-human') issues.push('不是 MiniMaxH3ReferenceToVideo + VRGDG_MiniMaxH3AudioDrive 数字人工作流');

  const refEntry = findNodes(workflow, 'MiniMaxH3ReferenceToVideo')[0];
  const driveEntry = findNodes(workflow, 'VRGDG_MiniMaxH3AudioDrive')[0];
  const refInputs = refEntry?.[1]?.inputs || {};
  const driveInputs = driveEntry?.[1]?.inputs || {};
  const pictures = Array.isArray(segment.pictures) ? segment.pictures : [];
  const audios = Array.isArray(segment.audios) ? segment.audios : [];

  const allAssets = [...pictures, ...audios];
  const sourcesByFileName = new Map();
  allAssets.forEach((asset) => {
    const source = String(asset.path || asset.id || asset.fileName).toLowerCase();
    const sources = sourcesByFileName.get(asset.fileName) || new Set();
    sources.add(source);
    sourcesByFileName.set(asset.fileName, sources);
  });
  const collisions = Array.from(sourcesByFileName.entries())
    .filter(([, sources]) => sources.size > 1)
    .map(([fileName]) => fileName);
  if (collisions.length) issues.push('存在来源不同、会在 ComfyUI 上传区互相覆盖的同名素材：' + collisions.join('、'));

  const pictureLabels = promptLabels(segment.prompt, 'Picture');
  const audioLabels = promptLabels(segment.prompt, 'Audio');
  const expectedPictures = pictures.map((_, index) => index + 1);
  const expectedAudios = audios.map((_, index) => index + 1);
  if (JSON.stringify(pictureLabels) !== JSON.stringify(expectedPictures)) {
    issues.push(`Picture 标签与所选图片数量/顺序不一致（提示词: ${pictureLabels.join(',') || '无'}；素材: ${expectedPictures.join(',') || '无'}）`);
  }
  if (JSON.stringify(audioLabels) !== JSON.stringify(expectedAudios)) {
    issues.push(`Audio 标签与所选音频数量/顺序不一致（提示词: ${audioLabels.join(',') || '无'}；素材: ${expectedAudios.join(',') || '无'}）`);
  }

  pictures.forEach((asset, index) => {
    const link = refInputs[`ref_images.ref_image_${index}`];
    const nodeId = audioNodeId(link);
    const node = nodeId ? workflow[nodeId] : null;
    const fileName = assetFileName(asset);
    if (!node || node.class_type !== 'LoadImage' || node.inputs?.image !== fileName) {
      issues.push(`<Picture ${index + 1}> 未正确绑定 ${fileName}`);
    }
  });
  for (let index = pictures.length; index < 9; index += 1) {
    if (refInputs[`ref_images.ref_image_${index}`]) {
      issues.push(`多余的 ref_image_${index} 仍连在 ReferenceToVideo 上`);
    }
  }

  const audioFile = assetFileName(audios[0]);
  const refAudioLink = refInputs['ref_audios.ref_audio_0'];
  const driveAudioLink = driveInputs.source_audio;
  const loadAudio = findNodes(workflow, 'LoadAudio')[0];
  if (!loadAudio || loadAudio[1]?.inputs?.audio !== audioFile) {
    issues.push(`LoadAudio 未绑定源音频 ${audioFile}`);
  }
  if (!refAudioLink) issues.push('MiniMaxH3ReferenceToVideo 未连接 ref_audios.ref_audio_0');
  if (!driveAudioLink) issues.push('VRGDG_MiniMaxH3AudioDrive 未连接 source_audio');
  if (refAudioLink && driveAudioLink && JSON.stringify(refAudioLink) !== JSON.stringify(driveAudioLink)) {
    issues.push('ref_audio_0 与 AudioDrive source_audio 必须接到同一条修剪/源音频');
  }
  if (driveAudioLink && loadAudio) {
    const first = audioNodeId(driveAudioLink);
    const firstNode = first ? workflow[first] : null;
    const okDirect = first === loadAudio[0];
    const okTrim = firstNode?.class_type === 'TrimAudioDuration' && audioNodeId(firstNode.inputs?.audio) === loadAudio[0];
    if (!okDirect && !okTrim) issues.push('AudioDrive / ref_audio_0 没有连到本段 LoadAudio（或它的 TrimAudioDuration）');
  }

  const promptNode = findNodes(workflow, 'CR Prompt Text')[0];
  if (promptNode && promptNode[1]?.inputs?.prompt !== String(segment.prompt || '')) {
    issues.push('CR Prompt Text 未写入本段提示词');
  }

  if (issues.length) throw new Error('素材引用契约校验未通过：\n- ' + issues.join('\n- '));
  return { ok: true, kind: 'digital-human', segmentCount: 1, assetCount: allAssets.length };
}

export function assertSingleDigitalHumanSegment(segments) {
  if (!Array.isArray(segments) || !segments.length) throw new Error('至少需要一个片段');
  if (segments.length !== 1) {
    throw new Error('VRGDG 数字人工作流每次只能编译一个片段，请按段提交');
  }
  return segments[0];
}
