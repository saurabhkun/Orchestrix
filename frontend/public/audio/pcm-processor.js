class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buffer = [];
    this._targetRate = 16000;
    this._phase = 0;
  }

  process(inputs) {
    const input = inputs && inputs[0];
    if (!input || !input[0] || input[0].length === 0) {
      return true;
    }

    const channelData = input[0];
    const ratio = sampleRate / this._targetRate;

    if (ratio <= 1.01) {
      for (let i = 0; i < channelData.length; i++) {
        this._buffer.push(channelData[i]);
      }
      this._phase = 0;
    } else {
      let pos = this._phase;
      while (pos < channelData.length) {
        const idx = Math.floor(pos);
        this._buffer.push(channelData[idx]);
        pos += ratio;
      }
      this._phase = pos - channelData.length;
    }

    while (this._buffer.length >= 512) {
      const chunk = this._buffer.splice(0, 512);
      const pcm = new Int16Array(512);
      for (let i = 0; i < 512; i++) {
        const clamped = Math.max(-1, Math.min(1, chunk[i]));
        pcm[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
      }
      this.port.postMessage(pcm.buffer, [pcm.buffer]);
    }

    return true;
  }
}

registerProcessor('pcm-capture-processor', PcmCaptureProcessor);
