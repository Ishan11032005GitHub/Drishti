// Capture complete 32 ms blocks off the UI thread. Output stays silent.
// Web Audio resampling and transmission are handled by the live-call controller.
class DrishtiMicCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.block = new Float32Array(Math.max(128, Math.round(sampleRate * .032)));
    this.used = 0;
  }
  process(inputs, outputs) {
    for (const channel of (outputs[0] || [])) channel.fill(0);
    const data = inputs[0] && inputs[0][0];
    if (data) {
      for (let i = 0; i < data.length; i++) {
        this.block[this.used++] = data[i];
        if (this.used === this.block.length) {
          const block = this.block;
          const size = block.length;
          this.port.postMessage(block, [block.buffer]);
          this.block = new Float32Array(size);
          this.used = 0;
        }
      }
    }
    return true;
  }
}
registerProcessor('drishti-mic-capture', DrishtiMicCapture);
