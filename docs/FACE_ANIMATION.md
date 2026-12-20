# Face animation (mesh renderer)

## Why the old default looked wrong
- `atlas-portrait.js` crossfaded six 256 px neural tiles over a 768 px photo: tiny mouth opening, a visibly softer lower face (the boundary between animated and static skin), and a detached "sticker" overlay (`speechLayer`) when it failed three times.
- Per-10 ms audio features drove the mouth with no velocity or acceleration limit.

## What replaced it (default renderer)
- `faces/mesh-face.js`: a triangle-mesh warp of the original photo. Jaw, lips, corners, cheeks, nasolabial folds, chin, eyelids, brows and head pose are smooth compact-support displacement fields. Lip corners stay anchored. A duplicated seam row separates the lips without tearing the texture. All pixels come from the original photo, so there is no seam or soft patch.
- `faces/face-articulator.js`: per-channel rate- and acceleration-limited followers, look-ahead coarticulation (round 110 ms, spread 90 ms, jaw 55 ms), bilabial closure anticipation, independent blink, gaze, nod, sway and mood layers.
- `faces/mesh-portrait.js`: WebGL view (mesh pass and a shader-drawn mouth interior with teeth, cavity and tongue). On failure it retries (150/600/2500/5000 ms) before delegating to atlas, then legacy, then a still photo. `?portrait=legacy|neural|atlas` still forces the older renderers.
- `live-voice.js`: only a read-only `mouthAhead()` look-ahead feed was added. The Gemini Live logic is unchanged.

## Known limits (audio-only lip sync)
- /n/ looks like /m/ (nasal murmur); weak /f/ /s/ hiss reads as silence; F/V lip-to-teeth is not driven.
- Bilabial detection is a spectral heuristic, validated only on synthetic formant speech (24/27 closures). Exact M/B/P needs phoneme timing from Gemini's output transcription.

## Neural alternatives (not adopted)
| Option | Quality | Streaming latency | Hardware / cost |
|---|---|---|---|
| MuseTalk | Good lip sync, but works on a 256 px face crop and blends it back, so boundary softness returns | Near real-time only on a GPU, needs buffered audio | Dedicated GPU server (about a 24 GB class card), always on |
| LivePortrait + audio motion | Excellent identity and head motion; lip sync needs a separate audio-to-motion model | Fast render, but the audio model adds delay | GPU server |
| NVIDIA Audio2Face | Very good blendshapes, streaming gRPC | Low | Needs an NVIDIA GPU and a rigged 3D head; does not drive a single photo |
All three need server GPUs and per-session streaming video, far above the current static-hosting cost. Revisit only if the mesh renderer is judged insufficient in real sessions.
