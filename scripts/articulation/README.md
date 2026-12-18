# Streaming articulation model

The browser uses the same PCM that goes to Web Audio. It classifies acoustically similar phones into 15 visual groups and rest. It cannot transcribe speech or distinguish homophenes such as /p/, /b/ and /m/ by sight. The weights were trained locally on synthetic voices. Generalization to Gemini and to real Hindi and English speakers remains unverified.

## Runtime

- The browser loads the 8-bit weights and classifier before live-voice.js. There are no network calls for inference and no access to mic audio. The server already serves scripts from faces.
- The feature extractor resamples a private copy to 16 kHz, windows 20 ms of audio every 10 ms and computes a 28-band normalized log-mel spectrum and log energy. A 128/80 hidden-unit MLP classifies seven time offsets spanning 60 ms before and after each frame. The energy envelope and hysteresis reject silence. They never choose the mouth shape.
- Each predicted interval starts at the scheduled PCM start plus its sample offset. Contiguous packets share filter history, fractional sample phase and model context. Rate changes, discontinuities and end of turn flush the tail. When playback catches the lookahead the last window uses padded context. Interruptions clear both samples and predictions immediately.
- The atlas requests the current gesture immediately before painting. The clock uses getOutputTimestamp when available and accounts for hardware latency otherwise. Neighbor probabilities blend continuously using separate opening and closing kernels and wider anticipatory and carryover windows for shape. A shorter kernel preserves seals and lower-lip contact. A null pose decays back to rest. The original playback speed, buffers, blink and expression layers remain in place.
- The 16 classes map to aperture, width, teeth, seal, bite and tongue controls. The renderer resamples the small lip patch, retaining each portrait's original texture. Tooth and tongue shading approximate occlusion. Inspect these especially on Dev's moustache. Diagnostic renderers support fewer controls and are identified in the UI. If the model fails the user sees an error. If the atlas fails it retries and discloses any limited animation while recovering.

## Alternatives reviewed

| Approach | Deployment assessment |
| --- | --- |
| Existing six-column atlas and acoustic rules | Cheap to render. Limited shape differences and output-gain coupling. Kept the identity and expression assets. |
| [MuseTalk](https://github.com/TMElyralab/MuseTalk) | Neural facial generation. The project reports over 30 FPS on a Tesla V100. This would require a separate inference and latency evaluation for this web app. |
| [Wav2Lip](https://github.com/Rudrabha/Wav2Lip) | Audio-conditioned face generation. Its public model restricts commercial use. Excluded from the product. |
| Transcript-to-phoneme alignment | Precise with reliable time-aligned text. Streaming transcripts can arrive late or be revised and are especially ambiguous during code switching. |
| Local phoneme-group classifier plus atlas | Implemented on CPU with a small lookahead. No new paid service. Synthetic training and the limited underlying atlas constrain fidelity. |

The comparison above is architectural. Only the original and modified Drishti paths were run. See [browser replay and results](../../tests/lip-replay/README.md).

## Rebuilding the model

Use an isolated development checkout. No training dependency is required in production. The training scripts expect Node 24, Linux Flite 2 with the rms, awb, kal16 and slt voices and Python with NumPy 2.3.5, SciPy 1.17.0 and scikit-learn 1.8.0. The pinned third-party eSpeak NG JavaScript synthesizer is only used offline. Its worker and data files are excluded from Git and verified before running. Review the upstream license before redistributing any synthesis tooling.

```sh
cd scripts/articulation
mkdir -p js
source_url=https://raw.githubusercontent.com/pettarin/espeakng.js-cdn/c023eaca5609b4523613f674d0ee67bd761502f1/js
for suffix in js data; do
  curl --fail --location "$source_url/espeakng.worker.$suffix" --output "js/espeakng.worker.$suffix"
done
node data.cjs
python flite.py
OPENBLAS_NUM_THREADS=2 python train.py train ../../faces/speech-weights.js
```

Use an empty training directory for a new run. The corpus comprises 490 English and Hindi eSpeak utterances plus 310 English Flite utterances. The fixed split reserves every 14th sorted filename for validation. The training labels come from phoneme events and Flite segment boundaries. The arrays in train.py document the complete mapping including aspirates and diphthongs. Individual words and voice families can recur across splits. The final unquantized model scored 90.28% on 24,721 held-out synthetic frames. This is a development metric. It measures neither word intelligibility nor live Gemini accuracy.
