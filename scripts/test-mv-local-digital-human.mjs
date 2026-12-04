import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  detectLocalWorkflowKind,
  isSupportedLocalWorkflow,
  patchDigitalHumanWorkflow,
  resolveSavedLocalWorkflowPath,
  validateDigitalHumanReferences,
} from '../lib/mv-local-digital-human.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const workflowPath = path.join(root, 'workspace/workflows/mv/local/minimax_h3_vrgdg_digital_human.json');
const template = JSON.parse(readFileSync(workflowPath, 'utf8'));

const defaultPath = path.join(root, 'workspace/workflows/mv/local/minimax_h3_vrgdg_digital_human.json');
const hybrid = path.join(root, 'workspace/workflows/mv/local/minimax_h3_director_hybrid_8step.json');

assert.equal(detectLocalWorkflowKind(template), 'digital-human');
assert.equal(isSupportedLocalWorkflow(template), true);
assert.equal(
  resolveSavedLocalWorkflowPath(null, defaultPath, [hybrid]),
  defaultPath,
);
assert.equal(
  resolveSavedLocalWorkflowPath(hybrid, defaultPath, [hybrid]),
  defaultPath,
);
assert.equal(
  resolveSavedLocalWorkflowPath('D:\\HermesWorkspace\\directorMaster\\workspace\\workflows\\mv-local\\old.json', defaultPath, [hybrid]),
  defaultPath,
);
const custom = 'D:\\HermesWorkspace\\directorMaster\\workspace\\workflows\\mv\\local\\custom.json';
assert.equal(resolveSavedLocalWorkflowPath(custom, defaultPath, [hybrid]), custom);

const segment = {
  id: 'seg-A',
  prompt: 'A locked shot of <Picture 1> singing on the beach from <Picture 2> in sync with <Audio 1>.',
  pictures: [
    { fileName: 'CamillaMJ_beach_face_v2.png', path: 'C:\\\\stills\\\\CamillaMJ_beach_face_v2.png' },
    { fileName: 'CamillaMJ_beach_full_v2.png', path: 'C:\\\\stills\\\\CamillaMJ_beach_full_v2.png' },
  ],
  audios: [
    { fileName: 'camilla-phrase.wav', path: 'C:\\\\audio\\\\camilla-phrase.wav' },
  ],
};

const patched = patchDigitalHumanWorkflow(template, segment, {
  width: 896,
  height: 512,
  steps: 6,
  sampler: 'res_multistep',
  seed: 42,
  shiftVideo: 12,
  shiftAudio: 3,
  frameRate: 24,
});

const ref = Object.values(patched).find((node) => node.class_type === 'MiniMaxH3ReferenceToVideo');
const drive = Object.values(patched).find((node) => node.class_type === 'VRGDG_MiniMaxH3AudioDrive');
const images = Object.entries(patched).filter(([, node]) => node.class_type === 'LoadImage');
const audio = Object.entries(patched).find(([, node]) => node.class_type === 'LoadAudio');
const prompt = Object.values(patched).find((node) => node.class_type === 'CR Prompt Text');
const noise = Object.values(patched).find((node) => node.class_type === 'RandomNoise');
const combine = Object.values(patched).find((node) => node.class_type === 'VHS_VideoCombine');

assert.equal(images[0][1].inputs.image, 'CamillaMJ_beach_face_v2.png');
assert.equal(images[1][1].inputs.image, 'CamillaMJ_beach_full_v2.png');
assert.equal(audio[1].inputs.audio, 'camilla-phrase.wav');
assert.deepEqual(ref.inputs['ref_images.ref_image_0'], [images[0][0], 0]);
assert.deepEqual(ref.inputs['ref_images.ref_image_1'], [images[1][0], 0]);
assert.deepEqual(ref.inputs['ref_audios.ref_audio_0'], [audio[0], 0]);
assert.deepEqual(drive.inputs.source_audio, [audio[0], 0]);
assert.deepEqual(drive.inputs.av_latent, ['136', 1]);
assert.equal(ref.inputs.width, 896);
assert.equal(ref.inputs.height, 512);
assert.equal(prompt.inputs.prompt, segment.prompt);
assert.equal(noise.inputs.noise_seed, 42);
assert.equal(combine.inputs.filename_prefix, 'video/director-mv-digital-human-seg-A');
assert.equal(combine.inputs.audio[0], '238');
assert.equal(Object.values(patched).find((node) => node.class_type === 'CLIPLoader').inputs.clip_name, 'qwen3vl_32b_minimax_h3_nvfp4_awq.safetensors');

const report = validateDigitalHumanReferences(patched, [segment]);
assert.equal(report.ok, true);
assert.equal(report.kind, 'digital-human');

assert.throws(
  () => validateDigitalHumanReferences(patched, [segment, segment]),
  /每次只能校验/,
);
assert.throws(
  () => patchDigitalHumanWorkflow(template, { ...segment, pictures: [] }),
  /至少需要一张/,
);

const directorStub = { '1': { class_type: 'MiniMaxH3Director', inputs: {} } };
const official = JSON.parse(readFileSync(path.join(root, 'workspace/workflows/mv/local/h3-digital-lipsync-cao-rh-official-api.json'), 'utf8'));
assert.equal(detectLocalWorkflowKind(official), 'digital-human');
assert.equal(isSupportedLocalWorkflow(official), true);
const hybridWorkflow = JSON.parse(readFileSync(hybrid, 'utf8'));
assert.equal(detectLocalWorkflowKind(hybridWorkflow), 'director');
assert.equal(isSupportedLocalWorkflow(hybridWorkflow), true);

assert.equal(detectLocalWorkflowKind(directorStub), 'director');
assert.equal(detectLocalWorkflowKind({ '1': { class_type: 'LoadImage', inputs: {} } }), null);

console.log('test-mv-local-digital-human: ok');
