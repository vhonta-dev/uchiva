import workletUrl from "./voice-capture.worklet.js?url&no-inline";

export type CaptureEvent =
  | { type: "ready" }
  | { type: "speech" }
  | { type: "discarded" }
  | { type: "clip"; audio: ArrayBuffer };

export async function openVoiceMicrophone(
  signal: AbortSignal,
  onCapture: (event: CaptureEvent) => void,
  onLost: () => void,
) {
  if (
    !navigator.mediaDevices?.getUserMedia ||
    typeof AudioWorkletNode === "undefined"
  ) {
    throw new Error(
      "This browser can't capture voice here. Open the scoreboard over HTTPS in a supported browser.",
    );
  }
  const context = new AudioContext();
  let stream: MediaStream | undefined;
  const stop = () => {
    for (const track of stream?.getTracks() ?? []) track.stop();
    if (context.state !== "closed") void context.close().catch(() => undefined);
  };
  signal.addEventListener("abort", stop, { once: true });
  try {
    await context.resume();
    signal.throwIfAborted();
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1 },
    });
    signal.throwIfAborted();
    await context.audioWorklet.addModule(workletUrl);
    signal.throwIfAborted();
    const worklet = new AudioWorkletNode(context, "uchiva-voice");
    worklet.port.onmessage = ({ data }: MessageEvent<CaptureEvent>) =>
      onCapture(data);
    worklet.onprocessorerror = onLost;
    context.createMediaStreamSource(stream).connect(worklet);
    worklet.connect(context.destination);
    for (const track of stream.getAudioTracks())
      track.addEventListener("ended", onLost, { once: true });
  } catch (error) {
    stop();
    throw error;
  }
}
