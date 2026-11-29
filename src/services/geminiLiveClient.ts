import {
  EndSensitivity,
  GoogleGenAI,
  Modality,
  StartSensitivity,
  type LiveServerMessage,
  type Session,
} from "@google/genai";
import type { AIChatSummaryCard, AILiveTokenResponse } from "@shared/types";
import type { AteqoDataBundle } from "@/hooks/useAteqoData";
import { fetchLiveVoiceToken } from "@/services/aiClient";
import {
  ATEQO_LIVE_FUNCTION_DECLARATIONS,
  buildLiveVoiceSystemInstruction,
  executeAteqoLiveTool,
  getToolStatusLabel,
} from "@/services/geminiLiveTools";

export type LiveVoiceStatus =
  | "idle"
  | "connecting"
  | "listening"
  | "thinking"
  | "speaking"
  | "error";

export type LiveVoiceName = "Puck" | "Aoede" | "Charon" | "Kore" | "Fenrir";

export interface LiveVoiceOption {
  id: LiveVoiceName;
  label: string;
  hint: string;
}

export const LIVE_VOICE_OPTIONS: LiveVoiceOption[] = [
  { id: "Puck", label: "صوت حيوي", hint: "سريع وودود" },
  { id: "Aoede", label: "صوت هادئ", hint: "واضح ومريح" },
  { id: "Charon", label: "صوت رزين", hint: "عميق وواثق" },
  { id: "Kore", label: "صوت ناعم", hint: "سلس وطبيعي" },
];

export interface LiveTurnEvent {
  role: "user" | "assistant";
  text: string;
  isFinal: boolean;
}

export interface GeminiLiveControllerOptions {
  voiceName?: LiveVoiceName;
  getLatestData: () => AteqoDataBundle;
  onStatusChange?: (status: LiveVoiceStatus, detail?: string) => void;
  onToolStatus?: (label: string | null) => void;
  onTranscript?: (event: LiveTurnEvent) => void;
  onSummaryCard?: (card: AIChatSummaryCard) => void;
  onActionApplied?: (notice: string, undoTxIds?: string[]) => void;
  onAudioLevel?: (bars: number[], source: "mic" | "speaker") => void;
  onModelReady?: (model: string) => void;
  onError?: (message: string) => void;
}

const INPUT_TARGET_SAMPLE_RATE = 16_000;
const OUTPUT_DEFAULT_SAMPLE_RATE = 24_000;
const PREFETCH_TOKEN_TTL_MS = 85_000; // Safely within 2-minute newSessionExpireTime

let prefetchedToken: { payload: AILiveTokenResponse; fetchedAt: number } | null = null;
let prefetchInFlight: Promise<AILiveTokenResponse> | null = null;

/**
 * Pre-warms a single-use ephemeral token while the user opens the Live Voice tab
 * so clicking "Start Call" connects the WebSocket immediately without waiting on /api/ai/live-token.
 */
export function prefetchLiveVoiceToken(): void {
  if (
    prefetchedToken &&
    Date.now() - prefetchedToken.fetchedAt < PREFETCH_TOKEN_TTL_MS
  ) {
    return;
  }
  if (prefetchInFlight) return;

  prefetchInFlight = fetchLiveVoiceToken()
    .then((payload) => {
      prefetchedToken = { payload, fetchedAt: Date.now() };
      return payload;
    })
    .finally(() => {
      prefetchInFlight = null;
    });

  // Swallow background prefetch errors; connect() will surface real errors on user click
  prefetchInFlight.catch(() => {});
}

async function consumeOrFetchLiveToken(): Promise<AILiveTokenResponse> {
  if (
    prefetchedToken &&
    Date.now() - prefetchedToken.fetchedAt < PREFETCH_TOKEN_TTL_MS
  ) {
    const cached = prefetchedToken.payload;
    prefetchedToken = null;
    return cached;
  }
  prefetchedToken = null;

  if (prefetchInFlight) {
    try {
      const payload = await prefetchInFlight;
      prefetchedToken = null;
      return payload;
    } catch {
      // Retry fresh below
    }
  }
  return fetchLiveVoiceToken();
}

const PCM_CAPTURE_WORKLET_CODE = `
class AteqoPcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._buffer = [];
    this._length = 0;
    // Target ~40ms audio chunks for ultra-low voice streaming latency
    this._targetSize = Math.max(512, Math.round(sampleRate * 0.04));
  }

  process(inputs) {
    const input = inputs[0];
    if (input && input[0] && input[0].length > 0) {
      const channel = input[0];
      const copy = new Float32Array(channel.length);
      copy.set(channel);
      this._buffer.push(copy);
      this._length += copy.length;

      if (this._length >= this._targetSize) {
        const merged = new Float32Array(this._length);
        let offset = 0;
        for (const chunk of this._buffer) {
          merged.set(chunk, offset);
          offset += chunk.length;
        }
        this.port.postMessage(merged, [merged.buffer]);
        this._buffer = [];
        this._length = 0;
      }
    }
    return true;
  }
}
registerProcessor("ateqo-pcm-capture", AteqoPcmCaptureProcessor);
`;

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === "undefined") return null;
  return (
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext ||
    null
  );
}

/** Linearly resamples Float32 audio from sourceRate to 16kHz Int16 PCM (little-endian). */
export function float32ToPcm16(input: Float32Array, sourceRate: number): Int16Array {
  if (sourceRate === INPUT_TARGET_SAMPLE_RATE) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const s = Math.max(-1, Math.min(1, input[i]));
      out[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
    }
    return out;
  }

  const ratio = sourceRate / INPUT_TARGET_SAMPLE_RATE;
  const outLength = Math.max(1, Math.floor(input.length / ratio));
  const out = new Int16Array(outLength);

  for (let i = 0; i < outLength; i++) {
    const srcPos = i * ratio;
    const idx = Math.floor(srcPos);
    const frac = srcPos - idx;
    const s0 = input[idx] ?? 0;
    const s1 = input[Math.min(idx + 1, input.length - 1)] ?? s0;
    const sample = Math.max(-1, Math.min(1, s0 + (s1 - s0) * frac));
    out[i] = sample < 0 ? Math.round(sample * 0x8000) : Math.round(sample * 0x7fff);
  }
  return out;
}

export function int16ToBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64Pcm16ToFloat32(base64: string): Float32Array<ArrayBuffer> {
  const binary = atob(base64);
  const byteLength = binary.length;
  const bytes = new Uint8Array(byteLength);
  for (let i = 0; i < byteLength; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  const sampleCount = Math.floor(byteLength / 2);
  const view = new DataView(bytes.buffer, bytes.byteOffset, sampleCount * 2);
  const out = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    out[i] = view.getInt16(i * 2, true) / 32768;
  }
  return out;
}

function parseSampleRateFromMime(mimeType: string | undefined): number {
  if (!mimeType) return OUTPUT_DEFAULT_SAMPLE_RATE;
  const match = mimeType.match(/rate=(\d+)/i);
  if (!match) return OUTPUT_DEFAULT_SAMPLE_RATE;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) && parsed >= 8000 && parsed <= 96000
    ? parsed
    : OUTPUT_DEFAULT_SAMPLE_RATE;
}

function mapMicError(err: unknown): string {
  const name = err instanceof DOMException ? err.name : "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") {
    return "مفيش إذن للمايكروفون. اسمح للمتصفح باستخدام المايك عشان تكلم عتيقو.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "مش لاقي مايكروفون متوصل بالجهاز.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "المايكروفون مستخدم في تطبيق تاني حالياً، اقفله وجرب تاني.";
  }
  return err instanceof Error ? err.message : "تعذر تشغيل المحادثة الصوتية المباشرة.";
}

export function isGeminiLiveSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    Boolean(getAudioContextCtor())
  );
}

/**
 * Full-duplex bidirectional voice session controller powered by Gemini 3.8 Live.
 * Captures 16kHz PCM mic audio, streams it over WebSocket using an ephemeral token,
 * executes local Dexie financial tools in real time, and plays back 24kHz PCM audio with barge-in.
 */
export class GeminiLiveVoiceController {
  private options: GeminiLiveControllerOptions;
  private status: LiveVoiceStatus = "idle";
  private muted = false;
  private disposed = false;

  private session: Session | null = null;
  private setupReady = false;
  private mediaStream: MediaStream | null = null;
  private inputCtx: AudioContext | null = null;
  private inputAnalyser: AnalyserNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private scriptProcessor: ScriptProcessorNode | null = null;
  private workletUrl: string | null = null;

  private outputCtx: AudioContext | null = null;
  private outputAnalyser: AnalyserNode | null = null;
  private activeSources = new Set<AudioBufferSourceNode>();
  private nextPlayTime = 0;

  private rafId: number | null = null;
  private currentUserTranscript = "";
  private currentAssistantTranscript = "";
  private activeToolCalls = 0;
  private turnGenerationDone = true;

  constructor(options: GeminiLiveControllerOptions) {
    this.options = options;
  }

  getStatus(): LiveVoiceStatus {
    return this.status;
  }

  isMuted(): boolean {
    return this.muted;
  }

  private setStatus(next: LiveVoiceStatus, detail?: string): void {
    if (this.status === next && !detail) return;
    this.status = next;
    this.options.onStatusChange?.(next, detail);
  }

  async connect(voiceOverride?: LiveVoiceName): Promise<void> {
    if (this.status === "connecting" || this.session) return;

    if (!isGeminiLiveSupported()) {
      const msg = "المتصفح ده مش بيدعم المحادثة الصوتية المباشرة.";
      this.setStatus("error", msg);
      this.options.onError?.(msg);
      return;
    }

    this.disposed = false;
    this.muted = false;
    this.setupReady = false;
    this.currentUserTranscript = "";
    this.currentAssistantTranscript = "";
    this.activeToolCalls = 0;
    this.turnGenerationDone = true;

    this.setStatus("connecting", "جاري الاتصال بـ Gemini 3.8 Live...");

    try {
      // 1. Create AudioContexts immediately during the user click gesture (autoplay safety)
      const AudioCtx = getAudioContextCtor()!;
      this.inputCtx = new AudioCtx({ sampleRate: INPUT_TARGET_SAMPLE_RATE });
      this.outputCtx = new AudioCtx({ sampleRate: OUTPUT_DEFAULT_SAMPLE_RATE });
      await Promise.all([
        this.inputCtx.resume().catch(() => {}),
        this.outputCtx.resume().catch(() => {}),
      ]);

      this.outputAnalyser = this.outputCtx.createAnalyser();
      this.outputAnalyser.fftSize = 128;
      this.outputAnalyser.smoothingTimeConstant = 0.72;
      this.outputAnalyser.connect(this.outputCtx.destination);

      // 2. Request microphone access & consume pre-warmed ephemeral token in parallel
      const [stream, tokenRes] = await Promise.all([
        navigator.mediaDevices.getUserMedia({
          audio: {
            channelCount: 1,
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
        }),
        consumeOrFetchLiveToken(),
      ]);

      if (this.disposed) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }

      this.mediaStream = stream;
      this.options.onModelReady?.(tokenRes.model);

      // 3. Connect directly to Gemini 3.8 Live using the single-use ephemeral token
      const voiceName = voiceOverride ?? this.options.voiceName ?? "Puck";
      const systemInstruction = buildLiveVoiceSystemInstruction(this.options.getLatestData());

      const ai = new GoogleGenAI({
        apiKey: tokenRes.token,
        httpOptions: { apiVersion: tokenRes.apiVersion },
      });

      this.session = await ai.live.connect({
        model: tokenRes.model,
        config: {
          responseModalities: [Modality.AUDIO],
          systemInstruction,
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName,
              },
            },
          },
          realtimeInputConfig: {
            automaticActivityDetection: {
              startOfSpeechSensitivity: StartSensitivity.START_SENSITIVITY_HIGH,
              endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_HIGH,
              prefixPaddingMs: 120,
              silenceDurationMs: 400,
            },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          tools: [
            {
              functionDeclarations: ATEQO_LIVE_FUNCTION_DECLARATIONS,
            },
          ],
        },
        callbacks: {
          onopen: () => {
            if (this.disposed) return;
            this.setStatus("connecting", "جاري تجهيز المساعد الصوتي...");
          },
          onmessage: (msg) => {
            if (this.disposed) return;
            this.handleServerMessage(msg);
          },
          onerror: (evt) => {
            if (this.disposed) return;
            const reason =
              evt instanceof ErrorEvent && evt.message
                ? evt.message
                : "انقطع الاتصال الصوتي مع عتيقو.";
            this.setStatus("error", reason);
            this.options.onError?.(reason);
          },
          onclose: (evt) => {
            if (this.disposed) return;
            const unexpected = evt && evt.code !== 1000 && evt.code !== 1005;
            this.cleanupAudioAndRefs();
            if (unexpected) {
              const reason = evt.reason
                ? `انتهت الجلسة: ${evt.reason}`
                : "انقطع الاتصال الصوتي، جرب تبدأ المكالمة تاني.";
              this.setStatus("error", reason);
              this.options.onError?.(reason);
            } else {
              this.setStatus("idle");
            }
          },
        },
      });

      if (this.disposed) {
        this.disconnect();
        return;
      }

      // 4. Start capturing mic PCM frames and visualizer loop
      await this.startMicPipeline(stream);
      this.startVisualizerLoop();

      // If setupComplete already arrived before mic pipeline resolved, ensure listening state
      if (this.setupReady && this.getStatus() === "connecting") {
        this.setStatus("listening");
      }
    } catch (err) {
      const msg = mapMicError(err);
      this.cleanupAudioAndRefs();
      this.setStatus("error", msg);
      this.options.onError?.(msg);
    }
  }

  private async startMicPipeline(stream: MediaStream): Promise<void> {
    if (!this.inputCtx) return;

    const source = this.inputCtx.createMediaStreamSource(stream);
    const analyser = this.inputCtx.createAnalyser();
    analyser.fftSize = 128;
    analyser.smoothingTimeConstant = 0.76;
    source.connect(analyser);
    this.inputAnalyser = analyser;

    // Silent sink so capture processor is always pulled by the audio graph
    const silentGain = this.inputCtx.createGain();
    silentGain.gain.value = 0;
    silentGain.connect(this.inputCtx.destination);

    const sampleRate = this.inputCtx.sampleRate;
    const handlePcmFrame = (floatFrame: Float32Array) => {
      if (this.disposed || this.muted || !this.session || !this.setupReady) return;
      const pcm16 = float32ToPcm16(floatFrame, sampleRate);
      const base64 = int16ToBase64(pcm16);
      try {
        this.session.sendRealtimeInput({
          audio: {
            data: base64,
            mimeType: `audio/pcm;rate=${INPUT_TARGET_SAMPLE_RATE}`,
          },
        });
      } catch {
        // Ignore transient send errors while closing
      }
    };

    if (this.inputCtx.audioWorklet) {
      try {
        const blob = new Blob([PCM_CAPTURE_WORKLET_CODE], { type: "application/javascript" });
        this.workletUrl = URL.createObjectURL(blob);
        await this.inputCtx.audioWorklet.addModule(this.workletUrl);
        if (this.disposed || !this.inputCtx) return;

        const worklet = new AudioWorkletNode(this.inputCtx, "ateqo-pcm-capture");
        worklet.port.onmessage = (event: MessageEvent<Float32Array>) => {
          if (event.data instanceof Float32Array) {
            handlePcmFrame(event.data);
          }
        };
        source.connect(worklet);
        worklet.connect(silentGain);
        this.workletNode = worklet;
        return;
      } catch {
        // Fall through to ScriptProcessorNode fallback
      }
    }

    const processor = this.inputCtx.createScriptProcessor(2048, 1, 1);
    processor.onaudioprocess = (event: AudioProcessingEvent) => {
      const channel = event.inputBuffer.getChannelData(0);
      handlePcmFrame(channel);
    };
    source.connect(processor);
    processor.connect(silentGain);
    this.scriptProcessor = processor;
  }

  private handleServerMessage(msg: LiveServerMessage): void {
    if (msg.setupComplete) {
      this.setupReady = true;
      if (this.status === "connecting") {
        this.setStatus("listening");
      }
    }

    // Handle tool / function calls against live Dexie financial data
    if (msg.toolCall?.functionCalls && msg.toolCall.functionCalls.length > 0) {
      void this.handleToolCalls(msg.toolCall.functionCalls);
    }

    const sc = msg.serverContent;
    if (!sc) return;

    // Barge-in: user spoke over Ateqo -> immediately flush audio queue
    if (sc.interrupted) {
      this.stopPlayback();
      if (this.currentAssistantTranscript.trim()) {
        this.options.onTranscript?.({
          role: "assistant",
          text: this.currentAssistantTranscript.trim(),
          isFinal: true,
        });
        this.currentAssistantTranscript = "";
      }
      this.turnGenerationDone = true;
      if (this.activeToolCalls === 0) {
        this.setStatus("listening");
      }
    }

    // Live user speech transcription
    if (sc.inputTranscription?.text) {
      this.currentUserTranscript += sc.inputTranscription.text;
      this.options.onTranscript?.({
        role: "user",
        text: this.currentUserTranscript.trim(),
        isFinal: false,
      });
    }

    // When model begins outputting audio or text, finalize user's transcript turn first
    const parts = sc.modelTurn?.parts ?? [];
    const hasAudioPart = parts.some((p) => p.inlineData?.mimeType?.startsWith("audio/"));
    if ((hasAudioPart || sc.outputTranscription?.text) && this.currentUserTranscript.trim()) {
      this.options.onTranscript?.({
        role: "user",
        text: this.currentUserTranscript.trim(),
        isFinal: true,
      });
      this.currentUserTranscript = "";
    }

    // Live assistant speech transcription
    if (sc.outputTranscription?.text) {
      this.currentAssistantTranscript += sc.outputTranscription.text;
      this.options.onTranscript?.({
        role: "assistant",
        text: this.currentAssistantTranscript.trim(),
        isFinal: false,
      });
    }

    // Stream incoming 24kHz PCM audio chunks directly into the Web Audio playback queue
    for (const part of parts) {
      const mimeType = part.inlineData?.mimeType;
      const data = part.inlineData?.data;
      if (mimeType?.startsWith("audio/") && data) {
        this.turnGenerationDone = false;
        this.enqueuePcmPlayback(data, parseSampleRateFromMime(mimeType));
      }
    }

    if (sc.turnComplete) {
      this.turnGenerationDone = true;
      if (this.currentUserTranscript.trim()) {
        this.options.onTranscript?.({
          role: "user",
          text: this.currentUserTranscript.trim(),
          isFinal: true,
        });
        this.currentUserTranscript = "";
      }
      if (this.currentAssistantTranscript.trim()) {
        this.options.onTranscript?.({
          role: "assistant",
          text: this.currentAssistantTranscript.trim(),
          isFinal: true,
        });
        this.currentAssistantTranscript = "";
      }
      if (this.activeSources.size === 0 && this.activeToolCalls === 0) {
        this.setStatus("listening");
      }
    }
  }

  private async handleToolCalls(
    functionCalls: Array<{ id?: string; name?: string; args?: Record<string, unknown> }>
  ): Promise<void> {
    if (!this.session) return;

    this.activeToolCalls += functionCalls.length;
    const firstName = functionCalls[0]?.name ?? "";
    this.options.onToolStatus?.(getToolStatusLabel(firstName));
    if (this.activeSources.size === 0) {
      this.setStatus("thinking", getToolStatusLabel(firstName));
    }

    // Finalize any pending user transcript before tool output cards render
    if (this.currentUserTranscript.trim()) {
      this.options.onTranscript?.({
        role: "user",
        text: this.currentUserTranscript.trim(),
        isFinal: true,
      });
      this.currentUserTranscript = "";
    }

    const functionResponses = await Promise.all(
      functionCalls.map(async (fc) => {
        const name = fc.name || "unknown_tool";
        try {
          const outcome = await executeAteqoLiveTool(name, fc.args, this.options.getLatestData);
          if (outcome.summaryCard) {
            this.options.onSummaryCard?.(outcome.summaryCard);
          }
          if (outcome.actionNotice) {
            this.options.onActionApplied?.(outcome.actionNotice, outcome.undoTxIds);
          }
          return {
            id: fc.id,
            name,
            response: outcome.response,
          };
        } catch (err) {
          return {
            id: fc.id,
            name,
            response: {
              ok: false,
              error: err instanceof Error ? err.message : "حصل خطأ أثناء قراءة البيانات.",
            },
          };
        }
      })
    );

    this.activeToolCalls = Math.max(0, this.activeToolCalls - functionCalls.length);
    if (this.activeToolCalls === 0) {
      this.options.onToolStatus?.(null);
    }

    if (!this.disposed && this.session) {
      try {
        this.session.sendToolResponse({ functionResponses });
      } catch {
        // Ignore if session closed mid-tool
      }
    }
  }

  private enqueuePcmPlayback(base64Data: string, sampleRate: number): void {
    if (!this.outputCtx || !this.outputAnalyser) return;
    if (this.outputCtx.state === "suspended") {
      this.outputCtx.resume().catch(() => {});
    }

    const samples = base64Pcm16ToFloat32(base64Data);
    if (samples.length === 0) return;

    const audioBuffer = this.outputCtx.createBuffer(1, samples.length, sampleRate);
    audioBuffer.copyToChannel(samples, 0);

    const source = this.outputCtx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(this.outputAnalyser);

    const now = this.outputCtx.currentTime;
    const startAt = Math.max(now + 0.008, this.nextPlayTime);
    this.nextPlayTime = startAt + audioBuffer.duration;

    this.activeSources.add(source);
    this.setStatus("speaking");

    source.onended = () => {
      this.activeSources.delete(source);
      if (
        !this.disposed &&
        this.activeSources.size === 0 &&
        this.turnGenerationDone &&
        this.activeToolCalls === 0 &&
        this.status === "speaking"
      ) {
        this.setStatus("listening");
      }
    };

    source.start(startAt);
  }

  /** Stops any queued/playing assistant audio immediately (barge-in or user stop). */
  stopPlayback(): void {
    for (const src of this.activeSources) {
      src.onended = null;
      try {
        src.stop();
      } catch {
        // already stopped
      }
    }
    this.activeSources.clear();
    this.nextPlayTime = 0;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted && this.session && this.setupReady) {
      try {
        this.session.sendRealtimeInput({ audioStreamEnd: true });
      } catch {
        // ignore
      }
    }
  }

  /** Sends a text question into the active Live session so Ateqo answers aloud immediately. */
  sendTextPrompt(text: string): void {
    const clean = text.trim();
    if (!clean || !this.session || !this.setupReady) return;

    this.stopPlayback();
    this.options.onTranscript?.({
      role: "user",
      text: clean,
      isFinal: true,
    });
    this.setStatus("thinking", "عتيقو بيفكر...");

    try {
      this.session.sendClientContent({
        turns: [{ role: "user", parts: [{ text: clean }] }],
        turnComplete: true,
      });
    } catch {
      // ignore
    }
  }

  private startVisualizerLoop(): void {
    if (!this.options.onAudioLevel) return;
    const barCount = 16;
    const micData = new Uint8Array(64);
    const spkData = new Uint8Array(64);

    const tick = () => {
      if (this.disposed) return;

      const isSpeaking = this.activeSources.size > 0 && this.outputAnalyser;
      const analyser = isSpeaking ? this.outputAnalyser : this.inputAnalyser;
      const buf = isSpeaking ? spkData : micData;

      if (analyser && (isSpeaking || !this.muted)) {
        analyser.getByteFrequencyData(buf);
        const usable = Math.min(buf.length, 48);
        const step = Math.max(1, Math.floor(usable / barCount));
        const bars: number[] = [];
        for (let i = 0; i < barCount; i++) {
          let sum = 0;
          const start = i * step;
          for (let j = 0; j < step && start + j < usable; j++) {
            sum += buf[start + j];
          }
          const normalized = sum / step / 255;
          bars.push(Number(Math.min(1, Math.max(0.08, normalized)).toFixed(3)));
        }
        this.options.onAudioLevel?.(bars, isSpeaking ? "speaker" : "mic");
      } else {
        this.options.onAudioLevel?.(
          Array.from({ length: barCount }, () => 0.08),
          "mic"
        );
      }

      this.rafId = window.requestAnimationFrame(tick);
    };

    this.rafId = window.requestAnimationFrame(tick);
  }

  private cleanupAudioAndRefs(): void {
    this.stopPlayback();

    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    if (this.workletNode) {
      this.workletNode.port.onmessage = null;
      try {
        this.workletNode.disconnect();
      } catch {
        // ignore
      }
      this.workletNode = null;
    }

    if (this.scriptProcessor) {
      this.scriptProcessor.onaudioprocess = null;
      try {
        this.scriptProcessor.disconnect();
      } catch {
        // ignore
      }
      this.scriptProcessor = null;
    }

    if (this.workletUrl) {
      URL.revokeObjectURL(this.workletUrl);
      this.workletUrl = null;
    }

    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        track.stop();
      }
      this.mediaStream = null;
    }

    if (this.inputCtx) {
      this.inputCtx.close().catch(() => {});
      this.inputCtx = null;
    }
    this.inputAnalyser = null;

    if (this.outputCtx) {
      this.outputCtx.close().catch(() => {});
      this.outputCtx = null;
    }
    this.outputAnalyser = null;

    this.session = null;
    this.setupReady = false;
    this.activeToolCalls = 0;
    this.options.onToolStatus?.(null);
  }

  disconnect(): void {
    this.disposed = true;
    const activeSession = this.session;
    this.cleanupAudioAndRefs();
    if (activeSession) {
      try {
        activeSession.close();
      } catch {
        // ignore
      }
    }
    this.setStatus("idle");
  }
}
