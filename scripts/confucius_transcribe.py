"""Confucius4-R2T2 offline transcription worker for director-master.

Runs inside the comfyui-confucius-r2t2-t8 node's pinned Python 3.12 worker
(the .pyd CUDA extension is cp312; system Python won't work). Reuses the node's
NativeQ8Engine + SegmentedStream so every cue owns text actually decoded from
that time span. Text is never redistributed across invented spans.

Usage:
  <worker-python> confucius_transcribe.py <wav16k> <out.json> [language] [segment_seconds]

Environment:
  CONFUCIUS_NODE_ROOT   optional override for the node directory.
"""
from __future__ import annotations

import json
import os
import sys
import time
import wave
from pathlib import Path

DEFAULT_NODE_ROOT = r"F:\Work-Fisher纯净包2026.8.7\ComfyUI\custom_nodes\comfyui-confucius-r2t2-t8"
NODE_ROOT = Path(os.environ.get("CONFUCIUS_NODE_ROOT", DEFAULT_NODE_ROOT))
sys.path.insert(0, str(NODE_ROOT))
sys.path.insert(0, str(NODE_ROOT.parent))

import numpy as np  # noqa: E402

from r2t2_core.native import NativeQ8Engine  # noqa: E402
from r2t2_core.segmented import SegmentedStream  # noqa: E402

AUDIO = Path(sys.argv[1])
OUT_JSON = Path(sys.argv[2])
LANGUAGE = sys.argv[3] if len(sys.argv) > 3 else "Chinese"
SEGMENT_SECONDS = int(sys.argv[4]) if len(sys.argv) > 4 else 5

with wave.open(str(AUDIO), "rb") as wf:
    if wf.getsampwidth() != 2:
        raise SystemExit("expected 16-bit PCM wav")
    raw = wf.readframes(wf.getnframes())
    rate = wf.getframerate()
pcm = np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768.0
if rate != 16000:
    raise SystemExit(f"expected 16000 Hz wav, got {rate}")
print(f"audio: {len(pcm) / 16000:.2f}s, {len(pcm)} samples", flush=True)

t0 = time.perf_counter()
engine = NativeQ8Engine(n_ctx=8192, n_batch=1024, n_threads=8, gpu_layers=-1, hash_files=False)
print(f"engine ready in {time.perf_counter() - t0:.1f}s: {engine.model_name}", flush=True)

session = SegmentedStream(engine, language=LANGUAGE, segment_seconds=SEGMENT_SECONDS, offline=True)
t1 = time.perf_counter()
for pos in range(0, len(pcm), 640):
    session.feed(pcm[pos:pos + 640])
terminal = session.finish()
elapsed = time.perf_counter() - t1

result = {
    "text": session.stable_text,
    "language": session.detected_language or LANGUAGE,
    "status": "truncated" if session.truncated else "requires_review",
    "quality_status": "segmented_offline_custom",
    "truncated": session.truncated,
    "finish_reason": terminal.get("finish_reason"),
    "segments": session.segments,
    "forced_boundaries": session.forced_boundaries,
    "audio_samples_16k": len(pcm),
    "audio_seconds": len(pcm) / 16000,
    "elapsed_ms": round(elapsed * 1000, 1),
    "segment_seconds_budget": SEGMENT_SECONDS,
    "model": engine.model_name,
    "projector": engine.projector_name,
    "mode": "offline",
    "mode_executed": "segmented_offline_custom_budget",
    "language_hint": LANGUAGE,
    "sample_rate": 16000,
}

OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
OUT_JSON.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
print(f"done in {elapsed:.1f}s | segments={len(session.segments)} | forced={session.forced_boundaries}", flush=True)
