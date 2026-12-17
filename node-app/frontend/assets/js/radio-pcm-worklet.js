class RadioInput extends AudioWorkletProcessor {
  constructor() {
    super();
    this.samples = new Float32Array(Math.round(sampleRate / 10));
    this.offset = 0;
  }

  process(inputs) {
    const channel = inputs[0][0];
    if (!channel) return true;
    let start = 0;
    while (start < channel.length) {
      const length = Math.min(channel.length - start,this.samples.length - this.offset);
      this.samples.set(channel.subarray(start,start + length),this.offset);
      this.offset += length;
      start += length;
      if (this.offset === this.samples.length) {
        this.port.postMessage(this.samples,[this.samples.buffer]);
        this.samples = new Float32Array(Math.round(sampleRate / 10));
        this.offset = 0;
      }
    }
    return true;
  }
}

registerProcessor('radio-input',RadioInput);
