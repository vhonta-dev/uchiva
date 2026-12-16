const outputRate = 16000;
const endPauseFrames = 50; // One second of silence at 20 ms per frame.
const speechStartFrames = 3;

function wave(frames, frameSize) {
  const input = new Float32Array(frames.length * frameSize);
  for (const [index, frame] of frames.entries())
    input.set(frame, index * frameSize);
  const ratio = sampleRate / outputRate;
  const count = Math.floor(input.length / ratio);
  const bytes = new ArrayBuffer(44 + count * 2);
  const header = new DataView(bytes);
  header.setUint32(0, 0x52494646); // RIFF
  header.setUint32(4, bytes.byteLength - 8, true);
  header.setUint32(8, 0x57415645); // WAVE
  header.setUint32(12, 0x666d7420); // fmt
  header.setUint32(16, 16, true);
  header.setUint16(20, 1, true);
  header.setUint16(22, 1, true);
  header.setUint32(24, outputRate, true);
  header.setUint32(28, outputRate * 2, true);
  header.setUint16(32, 2, true);
  header.setUint16(34, 16, true);
  header.setUint32(36, 0x64617461); // data
  header.setUint32(40, count * 2, true);
  for (let i = 0; i < count; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.max(start + 1, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += input[j];
    const sample = Math.max(-1, Math.min(1, sum / (end - start)));
    header.setInt16(44 + i * 2, sample * 32767, true);
  }
  return bytes;
}

class VoiceCaptureWorklet extends AudioWorkletProcessor {
  frameSize = Math.round(sampleRate / 50);
  frame = new Float32Array(this.frameSize);
  offset = 0;
  leadIn = [];
  speech = null;
  discard = false;
  noiseFloor = 0.002;
  calibration = [];
  speechFrames = 0;
  quietFrames = 0;

  process(inputs) {
    const samples = inputs[0]?.[0];
    if (!samples) return true;
    for (const sample of samples) {
      this.frame[this.offset++] = sample;
      if (this.offset === this.frameSize) {
        this.processFrame(this.frame);
        this.frame = new Float32Array(this.frameSize);
        this.offset = 0;
      }
    }
    return true;
  }

  processFrame(frame) {
    const rms = Math.sqrt(
      frame.reduce((sum, sample) => sum + sample ** 2, 0) / frame.length,
    );
    if (this.calibration) {
      this.calibration.push(rms);
      if (this.calibration.length >= 16) {
        this.calibration.sort((left, right) => left - right);
        this.noiseFloor = Math.max(0.002, this.calibration[3]);
        this.calibration = null;
        this.port.postMessage({ type: "ready" });
      }
      return;
    }
    const loud = rms > Math.max(0.006, this.noiseFloor * 2.2);
    this.speechFrames = loud ? this.speechFrames + 1 : 0;

    if (this.discard) {
      this.quietFrames = loud ? 0 : this.quietFrames + 1;
      this.noiseFloor = this.noiseFloor * 0.98 + rms * 0.02;
      if (this.quietFrames >= 20) this.discard = false;
      return;
    }
    if (this.speech) {
      // A brief spike alone does not restart the end-of-command pause.
      this.quietFrames =
        this.speechFrames >= speechStartFrames ? 0 : this.quietFrames + 1;
      this.speech.push(frame);
      if (this.speech.length > 298) {
        this.speech = null;
        this.discard = true;
        this.port.postMessage({ type: "discarded" });
      } else if (
        this.quietFrames >= endPauseFrames &&
        this.speechFrames === 0
      ) {
        const audio = wave(
          this.speech.slice(0, -(this.quietFrames - 10)),
          this.frameSize,
        );
        this.speech = null;
        this.port.postMessage({ type: "clip", audio }, [audio]);
      }
      return;
    }
    if (!loud) this.noiseFloor = this.noiseFloor * 0.98 + rms * 0.02;
    this.leadIn.push(frame);
    if (this.leadIn.length > 12) this.leadIn.shift();
    if (this.speechFrames >= speechStartFrames) {
      this.speech = this.leadIn;
      this.leadIn = [];
      this.quietFrames = 0;
      this.port.postMessage({ type: "speech" });
    }
  }
}

registerProcessor("uchiva-voice", VoiceCaptureWorklet);
