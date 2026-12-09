import assert from 'node:assert/strict';
import {
  buildMvPromptForTemplate,
  listMvPromptTemplates,
  prependSilentPassageClosedMouth,
  SILENT_PASSAGE_CLOSED_MOUTH_TOP,
  NO_FACE_CLOSED_MOUTH_TOP,
} from '../lib/mv-prompt.mjs';

const assets = [
  {
    mediaType: 'image',
    category: '人物',
    description: 'Camilla is an adult solo folk singer with silver-white layered hair and an acoustic guitar.',
  },
  {
    mediaType: 'image',
    category: '人物',
    description: 'An adult guitarist companion with an acoustic guitar.',
  },
  {
    mediaType: 'image',
    category: '场景',
    description: 'Golden-hour beach shore with wet sand and ocean horizon.',
  },
];

const CANON = [
  'subject_definitions:',
  'summary:',
  'retention_analysis:',
  'detailed_description:',
  'overall_soundscape:',
  'non_diegetic_music:',
];

function build(templateId, note, segment = { index: 2, start: 10, end: 20, duration: 10 }) {
  return buildMvPromptForTemplate(templateId, { projectName: 'Closed Mouth Top Test', segment, note, assets });
}

const templates = listMvPromptTemplates().map((t) => t.id);
assert.ok(templates.length >= 7, 'expected all registered templates');

for (const id of templates) {
  // instrumental segment → no-face closed-mouth block is the very first line
  const instrumental = build(id, { kind: 'instrumental', lyrics: '', direction: '纯伴奏间奏。' });
  assert.ok(
    instrumental.startsWith('INTRO / INTERLUDE / OUTRO — NO FACE AND MOUTH COMPLETELY CLOSED (HIGHEST PRIORITY'),
    `${id}: instrumental prompt must start with the no-face closed-mouth block, got: ${instrumental.slice(0, 80)}`,
  );
  assert.ok(instrumental.startsWith(NO_FACE_CLOSED_MOUTH_TOP), `${id}: instrumental block text mismatch`);

  // vocal segment → singing-safe silent-passage block first (covers interludes inside the segment)
  const vocal = build(id, { kind: 'vocal', lyrics: '海风吹过', direction: '' });
  assert.ok(
    vocal.startsWith('SILENT PASSAGES — MOUTH MUST BE CLOSED (HIGHEST PRIORITY'),
    `${id}: vocal prompt must start with the silent-passage closed-mouth block, got: ${vocal.slice(0, 80)}`,
  );
  assert.ok(vocal.startsWith(SILENT_PASSAGE_CLOSED_MOUTH_TOP), `${id}: vocal block text mismatch`);
  assert.match(vocal, /INTERLUDE between sung lines/, `${id}: block must cover interludes between lines`);

  // canonical H3 sections still in order after the prefix
  for (const prompt of [instrumental, vocal]) {
    let cursor = -1;
    for (const section of CANON) {
      const index = prompt.indexOf(section);
      assert.ok(index > cursor, `${id}: ${section} must exist in canonical order`);
      cursor = index;
    }
    assert.ok(prompt.indexOf('subject_definitions:') > 0, `${id}: prefix must precede subject_definitions`);
  }

  // appears exactly once
  const occurrences = vocal.split('HIGHEST PRIORITY, OVERRIDES EVERYTHING BELOW').length - 1;
  assert.equal(occurrences, 1, `${id}: top block must appear once`);
}

// pre_vocal via lead silence → no-face variant
{
  const pre = buildMvPromptForTemplate('folk-solo', {
    projectName: 'x',
    segment: { index: 3, start: 0, end: 5, duration: 5 },
    note: { kind: 'vocal', lyrics: '' },
    assets,
    leadSilenceSec: 7,
  });
  assert.ok(pre.startsWith(NO_FACE_CLOSED_MOUTH_TOP), 'pre_vocal should use the no-face closed-mouth block');
}

// idempotent helper
{
  const once = prependSilentPassageClosedMouth('subject_definitions:\nfoo', 'vocal_active');
  const twice = prependSilentPassageClosedMouth(once, 'vocal_active');
  assert.equal(once, twice);
  const onceNo = prependSilentPassageClosedMouth('subject_definitions:\nfoo', 'instrumental');
  assert.equal(onceNo, prependSilentPassageClosedMouth(onceNo, 'instrumental'));
}

console.log('test-mv-silent-closed-mouth-top: ok');
