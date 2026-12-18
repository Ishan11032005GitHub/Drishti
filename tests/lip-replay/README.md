# Lip articulation replay

**Acceptance is still open.** There has been no blinded human lip-reading study and no live Gemini test. This is a synthetic, closed-vocabulary browser experiment. It cannot establish whether a viewer can identify words in a real call.

## Recorded runs

The comparison uses the original a36aec1 and the new dd45f4e client. Each replay sends 100 ms packets of 24 kHz signed mono PCM through the call's WebSocket message handler. The test substitutes a silent mic, local asset metadata, token responses and a fake socket. The browser actually schedules the sources, samples the Web Audio output clock and draws the avatar on the production canvas. The harness does not send phoneme labels or words to the avatar.

Two approximately 29-second eSpeak NG tracks use different pitches. Each has six isolated challenge words, six reference pronunciations at a different pitch and tempo, slow English, Hindi, rapid Hindi, a mixed-language sequence with a pause, and a longer rapid English answer. Each avatar received identical audio before and after. There were no measured gaps between scheduled audio buffers. The mixed-language sequence joins two synthesized segments and does not represent spontaneous code switching.

The runs used offscreen Qt WebEngine 5.15.2 with Chromium 83 on Linux, software rendering and a 44.1 kHz AudioContext. JPEG encoding took place after each run. The harness captured the 512 px portrait canvas, excluding surrounding call UI and CSS motion. The comparison MP4s pair the captured frames with the scheduled source PCM. They do not record a physical speaker or a display.

| Portrait | Version | Render FPS | Capture FPS | Visible releases | Median absolute offset | Same-face words | Other-face words |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Acharya Dev | Before | 44.19 | 29.87 | 4/13 | 105.8 ms | 6/6 | 1/6 |
| Acharya Dev | After | 44.83 | 29.92 | 13/13 | 33.7 ms | 6/6 | 4/6 |
| Gauri | Before | 40.01 | 29.35 | 8/13 | 44.4 ms | 5/6 | 2/6 |
| Gauri | After | 43.49 | 29.70 | 13/13 | 28.9 ms | 5/6 | 4/6 |

- **Visible releases.** The synchronization proxy finds the largest mouth-pixel change within 120 ms either side of a synthesized vowel onset after /m/, /p/, /b/ or their aspirated equivalents. Only the vowel set in score.py and vowels at least 55 ms long qualify. A change below 5 RMS RGB levels counts as missed. Offsets measure the first captured frame after this change relative to the audio label. Misses are excluded from medians. A peak can be unrelated motion, and a sample at 30 FPS is roughly 33 ms wide. The offsets do not measure end-to-end device latency. Both after medians were positive, indicating later visible movement.
- **Same-face words.** A nearest-template matcher uses only mouth pixels and known word boundaries. It time-normalizes the clips to 16 samples, then uses constrained dynamic time warping against another rendition of the six alternatives. The score was unchanged at 11/12. After the change, Gauri's “moon” matched “फूल”.
- **Other-face words.** An exploratory second check subtracts the neutral image and uses only the other portrait's visual templates. It scored 3/12 before and 8/12 after. That suggests more consistent visible patterns across portraits. The small vocabulary, shared synthesizer and repeated utterances limit the result. Neither test measures human comprehension.
- **Connected speech.** Comparing the predicted group at the nearest captured frame to mapped synthesis labels at phone midpoints gave Dev 46/51 Hindi, 80/87 English and 27/29 mixed. Gauri scored 47/51, 83/87 and 27/29. Unmapped phones, pauses and phones shorter than 40 ms are excluded. This measures the controller, independently of whether the rendered shape was intelligible.

## Reproduce

For the Node regression suite, run the following from the repository root. The audio fixtures are offline eSpeak NG speech. The Hindi and English samples in phonemes.json use pitch 50 and 160 words per minute. The vowel fixture describes its own format.

```sh
node --test tests/articulation.test.js tests/atlas-portrait.test.js tests/live-call-regression.test.js tests/neural-portrait.test.js tests/ui-contract.test.js
```

For the replay, install the pinned synthesis files described in [the model notes](../../scripts/articulation/README.md). Use FFmpeg, DejaVu Sans and Python with Pillow, NumPy, SciPy and scikit-learn. The included Playwright runner is a portable alternative to the Qt host used for the measurements. It has not been run in this environment. Browser builds and hardware affect the measurements. Allow disk space for the per-frame logs. Use an isolated directory with the current checkout named drishti.

```sh
git -C drishti worktree add --detach ../base a36aec1be08b0a0e8e44df910ebf3573ed927a8a
npm install --no-save playwright
npx playwright install chromium
T=drishti/tests/lip-replay
node "$T/cases.cjs"
for id in dev gauri; do
  ffmpeg -y -f s16le -ar 22050 -i "$id.pcm" -ar 24000 "$id.wav"
done
python "$T/build.py"
node "$T/run.cjs"
python "$T/score.py" basedev basegauri drishtidev drishtigauri
python "$T/transfer.py"
python "$T/encode.py" dev gauri
```

For a human evaluation, use fresh Gemini responses in both languages and natural code switching. Randomize before and after clips, remove sound, captions and answer cues, and have unfamiliar viewers independently write down words before exposing the answers. Report raw answers, word counts and confusions separately per language and portrait. Check for awkward teeth, beard distortion and missed closures at normal call size. Test interruptions, reconnects and long sessions on representative mobile hardware before a production rollout.
