# Experimental neural portrait renderer

This is an opt-in research prototype, not a production claim. Normal calls use
the original renderer. To try the neural model, open the deployment of this
branch with `/?portrait=neural`, then start an AI video call for Acharya Dev or
Gauri in a WebGPU-capable desktop browser (Chrome/Edge). No API key is required.
The existing source portraits are used; no user camera, audio, transcript,
birth details or conversation state is sent to the neural model or its hosts.
The worker receives only a crop of the AI-generated portrait and bounded
numeric visual controls already exposed by the current call renderer.

- **Model:** [LP-Distilled0.1 ONNX](https://huggingface.co/slperez/LP-Distilled0.1-ONNX)
  research model, 256x256. It actually synthesizes each frame from the source
  image and extracted appearance features, unlike the old shader.
- **Appearance model:** [FasterLivePortrait](https://huggingface.co/warmshao/FasterLivePortrait/blob/546090197de915e0b2dabcffb870471b8023c6b6/liveportrait_onnx/appearance_feature_extractor.onnx).
  Existing manually measured landmarks replace the detector, so no InsightFace
  detection weights are used. The model revisions and SHA-256 digests are pinned.
- **Runtime:** ONNX Runtime Web 1.20.1, WebGPU with supported WASM execution provider
  fallback for operators. Served by jsDelivr, weights retrieved from Hugging Face.
  The worker is terminated on hangup or failure. The main UI never waits
  for inference; one frame is outstanding at a time. Render stays a Node server
  serving static assets: no weights, Python, CUDA, npm additions, or build downloads.
- **Limitations:** first call has roughly 75 MiB of model downloads, plus runtime;
  internet/CDN and supported hardware are required. If setup fails, a frame
  stalls, or sustained frame time exceeds 650 ms, the original still portrait
  is shown (not the distorted shader). The model is experimental, latent controls
  need tuning and its card warns against production use. Verify upstream training
  data/weight rights before commercial release; MIT labels alone are insufficient.
  The official LivePortrait is larger, needs a driving signal and is unsuitable
  for realtime CPU inference on the free Render service. The distilled model
  is selected for evaluation, not claimed equivalent to the full model.

## Acceptance checks
1. Load the branch deployment without the query parameter: old behavior unchanged.
2. With `?portrait=neural`, start a call. While loading the still portrait is
   visible. Inspect the host element `#lvFace .avp`; its
   `data-portrait-renderer` should become `neural-active` after a model frame.
   `neural-fallback` means failure, not neural animation. DevTools console
   reports the cause. `data-portrait-frame-ms` shows last inference latency.
3. Test both identities, listening, speaking, serious and warm replies, interruption,
   hangup/reconnect, and network failure. Confirm no voice change or extra audio.
4. Verify ID likeness, eye/mouth quality and latency. Real visual/lipsync accuracy
   needs team testing; no such verification is asserted by the code.
5. To revert the experiment, omit the query parameter or revert this PR.
