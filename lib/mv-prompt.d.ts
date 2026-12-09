export type BandMvAsset = {
  mediaType?: "image" | "audio" | "video";
  category?: "人物" | "场景";
  description?: string;
};

export type BandMvSegment = {
  index: number;
  start?: number;
  end?: number;
  duration: number;
};

export type BandMvNote = {
  kind?: "vocal" | "instrumental";
  lyrics?: string;
  direction?: string;
  shotType?: "auto" | "lead" | "guitar" | "drums" | "bass" | "audience" | "wide";
  coverage?: "singing-closeup" | "instrumental-wide";
  phraseEndsSec?: number[];
  shotActions?: { type: string; duration: number; memberId?: string; moveType?: string; moveDuration?: number }[];
};

export type BandMvSettings = Partial<Record<"members" | "style" | "stage" | "wardrobe" | "performance" | "continuity" | "cameraStability" | "vocalStartSec", string>>;

export type BandMvVocalTiming = {
  mode: "instrumental" | "pre_vocal" | "vocal_enters" | "vocal_active";
  vocalStartOnTrack: number;
  relativeStart: number | null;
};

export const SILENT_PASSAGE_CLOSED_MOUTH_TOP: string;
export const NO_FACE_CLOSED_MOUTH_TOP: string;
/** Prepend block 0 (silent-passage closed mouth) before subject_definitions. instrumental/pre_vocal → no-face variant. Idempotent. */
export function prependSilentPassageClosedMouth(prompt: string, vocalMode?: string): string;

export function getSegmentVocalTiming(
  segment: BandMvSegment,
  note?: BandMvNote,
  settings?: BandMvSettings,
  leadSilenceSec?: number,
): BandMvVocalTiming;

export function buildStandardBandMvPrompt(input: {
  projectName: string;
  segment: BandMvSegment;
  note?: BandMvNote;
  assets: BandMvAsset[];
  settings?: BandMvSettings;
  leadSilenceSec?: number;
}): string;

export function defaultBandMvActions(shotType?: string, duration?: number): { type: string; duration: number }[];

export const BAND_MV_PROMPT_TEMPLATE_VERSION: "band-live-ref2va-v8-timed-multi-action-role-mapping";

export function buildFolkSoloMvPrompt(input: {
  projectName: string;
  segment: BandMvSegment;
  note?: BandMvNote;
  assets: BandMvAsset[];
  settings?: BandMvSettings;
  leadSilenceSec?: number;
}): string;

export const FOLK_SOLO_MV_PROMPT_TEMPLATE_VERSION: string;

export function buildFolkDuoMvPrompt(input: {
  projectName: string;
  segment: BandMvSegment;
  note?: BandMvNote;
  assets: BandMvAsset[];
  settings?: BandMvSettings;
  leadSilenceSec?: number;
}): string;

export const FOLK_DUO_MV_PROMPT_TEMPLATE_VERSION: string;

export function buildPianoBalladMvPrompt(input: {
  projectName: string;
  segment: BandMvSegment;
  note?: BandMvNote;
  assets: BandMvAsset[];
  settings?: BandMvSettings;
  leadSilenceSec?: number;
}): string;

export const PIANO_BALLAD_MV_PROMPT_TEMPLATE_VERSION: string;

export function buildRockSoloMvPrompt(input: {
  projectName: string;
  segment: BandMvSegment;
  note?: BandMvNote;
  assets: BandMvAsset[];
  settings?: BandMvSettings;
  leadSilenceSec?: number;
}): string;

export const ROCK_SOLO_MV_PROMPT_TEMPLATE_VERSION: string;

export function buildDanceEdmMvPrompt(input: {
  projectName: string;
  segment: BandMvSegment;
  note?: BandMvNote;
  assets: BandMvAsset[];
  settings?: BandMvSettings;
  leadSilenceSec?: number;
}): string;

export const DANCE_EDM_MV_PROMPT_TEMPLATE_VERSION: string;

export function buildRapHiphopMvPrompt(input: {
  projectName: string;
  segment: BandMvSegment;
  note?: BandMvNote;
  assets: BandMvAsset[];
  settings?: BandMvSettings;
  leadSilenceSec?: number;
}): string;

export const RAP_HIPHOP_MV_PROMPT_TEMPLATE_VERSION: string;

export type MvPromptTemplateId = "band" | "folk-solo" | "folk-duo" | "piano-ballad" | "rock-solo" | "dance-edm" | "rap-hiphop";
export interface MvPromptTemplateEntry {
  id: MvPromptTemplateId;
  label: string;
  version: string;
  build: typeof buildPianoBalladMvPrompt;
}
export const MV_PROMPT_TEMPLATES: Readonly<Record<MvPromptTemplateId, MvPromptTemplateEntry>>;
export function normalizeMvPromptTemplateId(raw?: string | null): MvPromptTemplateId;
export function listMvPromptTemplates(): Array<{ id: MvPromptTemplateId; label: string; version: string }>;
export function buildMvPromptForTemplate(templateId: string, input: Parameters<typeof buildPianoBalladMvPrompt>[0]): string;

export type MvRecommendVocalDensity = "sparse" | "medium" | "dense" | number;
export type MvRecommendEnergy = "low" | "medium" | "high";

export type MvRecommendSignals = {
  bpm?: number;
  vocalDensity?: MvRecommendVocalDensity;
  energy?: MvRecommendEnergy;
  instruments?: string[];
  performers?: number;
  hints?: string;
};

export type MvRecommendAlternative = {
  templateId: MvPromptTemplateId;
  label: string;
  confidence: number;
};

export type MvRecommendResult = {
  templateId: MvPromptTemplateId;
  label: string;
  version: string;
  confidence: number;
  reasons: string[];
  alternatives: MvRecommendAlternative[];
};

export function recommendMvPromptTemplate(signals?: MvRecommendSignals): MvRecommendResult;
