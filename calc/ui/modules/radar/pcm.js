// O contexto faz a conversão para mono a 16 kHz. A saída de áudio fica em silêncio.
class VoiceFrames extends AudioWorkletProcessor {
  constructor() {
    super();
    this.chunk = new Int16Array(96000);
    this.index = 0;
    this.port.onmessage = ({ data }) => {
      this.paused = data === 'pause';
      this.index = 0;
      this.chunk.fill(0);
    };
  }

  process(inputs) {
    const input = inputs[0]?.[0];
    if (!input || this.paused) return true;
    for (const sample of input) {
      this.chunk[this.index++] = Math.max(-32768, Math.min(32767, Math.round(sample * 32768)));
      if (this.index === this.chunk.length) {
        const data = this.chunk.slice().buffer;
        this.port.postMessage(data, [data]);
        // Meio segundo de sobreposição para não perder palavras na fronteira.
        this.chunk.copyWithin(0, this.index - 8000);
        this.index = 8000;
      }
    }
    return true;
  }
}
registerProcessor('radar-voice', VoiceFrames);
