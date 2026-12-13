// Runs on the audio rendering thread, including when the tab's timers are throttled.
// A disconnected input or closed gate writes digital silence. No input is buffered.
export class VoiceGate {
  configure({ enabled = false, ptt = false, sensitivity = .026, auto = false } = {}) {
    this.enabled = enabled;
    this.threshold = sensitivity;
    this.auto = auto;
    this.ptt = ptt;
    this.tail = 0;
    this.floor = .004;
    this.samples = 0;
    this.sum = 0;
  }
  render(input, output, rate) {
    if (!this.enabled || !input?.length) {
      output.fill(0);
      this.tail = 0;
      return;
    }
    let energy = 0;
    for (let i = 0; i < input.length; i++) energy += input[i] * input[i];
    const rms = Math.sqrt(energy / input.length);
    // Learn the initial noise floor even if ambient sound exceeds the default.
    if (this.auto && !this.ptt && this.samples < rate / 2) {
      this.samples += input.length;
      this.sum += energy;
      this.floor = Math.min(.04, Math.sqrt(this.sum / this.samples));
      output.fill(0);
      return;
    }
    const threshold = this.auto ? Math.min(.12, Math.max(.012, this.floor * 3)) : this.threshold;
    if (this.auto && rms < threshold && this.tail <= 0) {
      this.floor += (rms - this.floor) * (1 - Math.exp(-input.length / rate));
    }
    if (rms >= threshold) this.tail = rate * .18;
    if (this.ptt || this.tail > 0) output.set(input);
    else output.fill(0);
    this.tail -= input.length;
  }
}

if (typeof registerProcessor === 'function') {
  registerProcessor('larpie-input', class extends AudioWorkletProcessor {
    constructor() {
      super();
      this.gate = new VoiceGate();
      this.gate.configure();
      this.port.onmessage = ({ data }) => this.gate.configure(data);
    }
    process(inputs, outputs) {
      this.gate.render(inputs[0]?.[0], outputs[0][0], sampleRate);
      return true;
    }
  });
}
