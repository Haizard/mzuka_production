# Video AI provider routing

Mzuka keeps the editor timeline, transcript phrase cuts, source index, short-form job creation, FFmpeg cleanup, revision comparison, and review workflow in-house. These operations remain usable with the existing Gemini + worker setup.

Gemini is still the default planner and visual-understanding provider. The editor intentionally does not claim that Gemini alone provides reliable temporal object tracking, object removal, background replacement, relighting, generative extension, speaker diarization, or source-separation audio cleanup. The **Provider capability check** in Advanced AI workflows shows this distinction.

## Recommended specialist providers

| Capability | Recommended provider options | Integration status |
| --- | --- | --- |
| Extend, reframe, and modify video | Luma Ray, Runway Aleph, Adobe Firefly | Queue workflow exists; provider adapter is the next integration step |
| Object removal and inpainting | Runway Inpainting, fal.ai video inpainting | Queue workflow exists; requires provider API credentials |
| Motion/performance reference | Runway Act-Two, Luma Ray | Reference collection exists; provider-specific motion adapter required |
| Speaker diarization | ElevenLabs Scribe v3, WhisperX/pyannote | Current app suggests speakers from transcript labels; real diarization requires one of these engines |
| Voice isolation/source separation | ElevenLabs Voice Isolator, Demucs | Current app provides FFmpeg cleanup; source separation requires one of these engines |

Configure optional credentials in `.env` or the worker environment:

```text
RUNWAY_API_KEY=
LUMA_API_KEY=
LUMA_AGENTS_API_KEY=
ELEVENLABS_API_KEY=
ELEVENLABS_STT_MODEL=scribe_v3
VIDEO_EDITOR_TRANSCRIPTION_PROVIDER=ELEVENLABS
VIDEO_EDITOR_AUDIO_PROVIDER=ELEVENLABS
FAL_KEY=
```

`VIDEO_EDITOR_TRANSCRIPTION_PROVIDER=ELEVENLABS` enables word timestamps and speaker IDs through the ElevenLabs Speech-to-Text endpoint. `VIDEO_EDITOR_AUDIO_PROVIDER=ELEVENLABS` extracts each source soundtrack, sends it to Audio Isolation, and remuxes the isolated dialogue into the worker’s temporary working copy. The original asset remains untouched.

Do not expose these keys to the browser. Video provider adapters should upload a private source, submit the provider job, poll it, download the result into the configured R2/S3 storage, and leave the original take untouched for comparison and approval.
