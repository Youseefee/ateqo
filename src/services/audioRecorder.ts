export type RecorderState = "idle" | "requesting" | "recording" | "stopping";

export type AutoStopReason = "max_duration" | "silence";

export interface RecordingResult {
  blob: Blob;
  mimeType: string;
  durationMs: number;
  /** Instant Arabic transcript captured live via Web Speech API (if supported by browser). */
  liveTranscript?: string;
}

export interface AudioRecorderOptions {
  /** Maximum recording duration in ms. Defaults to 90_000 (90s). */
  maxDurationMs?: number;
  /** Auto-stop after this many ms of silence following detected speech (0 disables). Defaults to 2400ms. */
  autoStopOnSilenceMs?: number;
  /** Target audio bitrate for compact speech uploads. Defaults to 24_000 (24 kbps). */
  audioBitsPerSecond?: number;
  /** SpeechRecognition language. Defaults to "ar-EG". */
  speechLang?: string;
  /** Number of waveform bars to emit in onAmplitude. Defaults to 24. */
  barCount?: number;
  /** Real-time normalized amplitude bars (values 0..1) for waveform UI. */
  onAmplitude?: (bars: number[]) => void;
  /** Live partial/final Arabic transcript while speaking (when Web Speech API is available). */
  onLiveTranscript?: (transcript: string) => void;
  /** Elapsed recording duration in milliseconds. */
  onDuration?: (durationMs: number) => void;
  /** Called when maxDurationMs or trailing silence triggers auto-stop. */
  onAutoStop?: (result: RecordingResult, reason: AutoStopReason) => void;
  /** Called if an unexpected recording error occurs. */
  onError?: (error: AudioRecorderError) => void;
}

export type AudioRecorderErrorCode =
  | "UNSUPPORTED"
  | "PERMISSION_DENIED"
  | "NO_MICROPHONE"
  | "MICROPHONE_BUSY"
  | "EMPTY_RECORDING"
  | "RECORDING_FAILED";

export class AudioRecorderError extends Error {
  readonly code: AudioRecorderErrorCode;

  constructor(message: string, code: AudioRecorderErrorCode) {
    super(message);
    this.name = "AudioRecorderError";
    this.code = code;
  }
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

const MIME_CASCADE = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4",
] as const;

export const DEFAULT_MAX_DURATION_MS = 90_000;
export const DEFAULT_SPEECH_BITRATE = 24_000;
export const DEFAULT_SILENCE_STOP_MS = 2_400;

/** Returns true if the current browser supports MediaRecorder + getUserMedia. */
export function isAudioRecordingSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof navigator !== "undefined" &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== "undefined"
  );
}

/** Returns Web Speech API constructor if supported (Chrome, Edge, Android Chrome, Safari). */
function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

export function isLiveSpeechSupported(): boolean {
  return Boolean(getSpeechRecognitionCtor());
}

/** Picks the best supported audio MIME type in the cascade, or "" for browser default. */
export function pickSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return "";
  }
  for (const candidate of MIME_CASCADE) {
    if (MediaRecorder.isTypeSupported(candidate)) {
      return candidate;
    }
  }
  return "";
}

function mapGetUserMediaError(err: unknown): AudioRecorderError {
  if (err instanceof AudioRecorderError) return err;
  const name = err instanceof DOMException ? err.name : "";

  if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") {
    return new AudioRecorderError(
      "مفيش إذن للمايكروفون. اسمح للمتصفح باستخدام المايك من الإعدادات وجرب تاني.",
      "PERMISSION_DENIED"
    );
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return new AudioRecorderError(
      "مش لاقي مايكروفون متوصل بالجهاز.",
      "NO_MICROPHONE"
    );
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return new AudioRecorderError(
      "المايكروفون مستخدم حالياً في تطبيق تاني، اقفله وجرب تاني.",
      "MICROPHONE_BUSY"
    );
  }
  return new AudioRecorderError(
    "حصلت مشكلة أثناء تشغيل المايكروفون، جرب تاني.",
    "RECORDING_FAILED"
  );
}

/**
 * Low-latency hybrid voice recorder:
 * 1. Captures compact 24kbps mono speech audio via MediaRecorder (fallback path).
 * 2. Runs native Web Speech API (ar-EG) in parallel for instant live transcription.
 * 3. Drives waveform bars via AnalyserNode and auto-stops cleanly after sustained trailing silence.
 */
export class AudioRecorder {
  private state: RecorderState = "idle";
  private options: AudioRecorderOptions;
  private mediaRecorder: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private recognition: SpeechRecognitionLike | null = null;
  private finalTranscript = "";
  private interimTranscript = "";
  private chunks: Blob[] = [];
  private startedAt = 0;
  private speechDetected = false;
  private lastVoiceAt = 0;
  private durationTimer: number | null = null;
  private maxDurationTimer: number | null = null;
  private rafId: number | null = null;
  private chosenMimeType = "";
  private stopPromise: Promise<RecordingResult> | null = null;

  constructor(options: AudioRecorderOptions = {}) {
    this.options = options;
  }

  getState(): RecorderState {
    return this.state;
  }

  private getCurrentTranscript(): string {
    return `${this.finalTranscript} ${this.interimTranscript}`.replace(/\s+/g, " ").trim();
  }

  async start(): Promise<void> {
    if (this.state !== "idle") return;

    if (!isAudioRecordingSupported()) {
      throw new AudioRecorderError(
        "المتصفح ده مش بيدعم التسجيل الصوتي، تقدر تكتب المعاملة نصياً.",
        "UNSUPPORTED"
      );
    }

    this.state = "requesting";
    this.chunks = [];
    this.finalTranscript = "";
    this.interimTranscript = "";
    this.speechDetected = false;
    this.lastVoiceAt = 0;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          sampleRate: 16000,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      this.stream = stream;
    } catch (err) {
      this.state = "idle";
      throw mapGetUserMediaError(err);
    }

    try {
      this.chosenMimeType = pickSupportedAudioMimeType();
      const bitrate = this.options.audioBitsPerSecond ?? DEFAULT_SPEECH_BITRATE;
      const recorderOptions: MediaRecorderOptions = {
        audioBitsPerSecond: bitrate,
        ...(this.chosenMimeType ? { mimeType: this.chosenMimeType } : {}),
      };

      let recorder: MediaRecorder;
      try {
        recorder = new MediaRecorder(this.stream, recorderOptions);
      } catch {
        // Fallback if browser rejects custom bitrate option
        recorder = this.chosenMimeType
          ? new MediaRecorder(this.stream, { mimeType: this.chosenMimeType })
          : new MediaRecorder(this.stream);
      }

      this.mediaRecorder = recorder;

      recorder.ondataavailable = (event: BlobEvent) => {
        if (event.data && event.data.size > 0) {
          this.chunks.push(event.data);
        }
      };

      this.setupAnalyser(this.stream);
      this.setupLiveSpeech();

      this.startedAt = Date.now();
      this.lastVoiceAt = this.startedAt;
      this.state = "recording";
      recorder.start(250);

      // Elapsed duration timer + silence guard
      this.options.onDuration?.(0);
      const silenceStopMs = this.options.autoStopOnSilenceMs ?? DEFAULT_SILENCE_STOP_MS;

      this.durationTimer = window.setInterval(() => {
        if (this.state !== "recording") return;
        const elapsed = Date.now() - this.startedAt;
        this.options.onDuration?.(elapsed);

        if (
          silenceStopMs > 0 &&
          this.speechDetected &&
          elapsed >= 1200 &&
          Date.now() - this.lastVoiceAt >= silenceStopMs
        ) {
          this.triggerAutoStop("silence");
        }
      }, 120);

      // Max duration guard (default 90s)
      const maxMs = this.options.maxDurationMs ?? DEFAULT_MAX_DURATION_MS;
      this.maxDurationTimer = window.setTimeout(() => {
        if (this.state === "recording") {
          this.triggerAutoStop("max_duration");
        }
      }, maxMs);
    } catch (err) {
      this.cleanup();
      this.state = "idle";
      throw mapGetUserMediaError(err);
    }
  }

  private triggerAutoStop(reason: AutoStopReason): void {
    this.stop()
      .then((result) => {
        this.options.onAutoStop?.(result, reason);
      })
      .catch((err) => {
        const mapped =
          err instanceof AudioRecorderError
            ? err
            : new AudioRecorderError("تعذر إنهاء التسجيل الصوتي.", "RECORDING_FAILED");
        this.options.onError?.(mapped);
      });
  }

  /** Stop recording and return the final audio Blob + instant live transcript if available. */
  async stop(): Promise<RecordingResult> {
    if (this.stopPromise) return this.stopPromise;

    if (!this.mediaRecorder || this.state !== "recording") {
      this.cleanup();
      this.state = "idle";
      throw new AudioRecorderError("مفيش تسجيل شغال حالياً.", "EMPTY_RECORDING");
    }

    const recorder = this.mediaRecorder;
    this.state = "stopping";
    this.stopLiveSpeech(false);

    this.stopPromise = new Promise<RecordingResult>((resolve, reject) => {
      recorder.onstop = () => {
        const durationMs = Math.max(0, Date.now() - this.startedAt);
        const mimeType = recorder.mimeType || this.chosenMimeType || "audio/webm";
        const blob = new Blob(this.chunks, { type: mimeType });
        const liveTranscript = this.getCurrentTranscript();

        this.cleanup();
        this.state = "idle";
        this.stopPromise = null;

        if (blob.size === 0 && !liveTranscript) {
          reject(
            new AudioRecorderError(
              "التسجيل فاضي، جرب تتكلم قريب من المايك وتجرب تاني.",
              "EMPTY_RECORDING"
            )
          );
          return;
        }

        resolve({
          blob,
          mimeType,
          durationMs,
          ...(liveTranscript ? { liveTranscript } : {}),
        });
      };

      recorder.onerror = () => {
        this.cleanup();
        this.state = "idle";
        this.stopPromise = null;
        reject(
          new AudioRecorderError(
            "حصلت مشكلة أثناء حفظ التسجيل الصوتي.",
            "RECORDING_FAILED"
          )
        );
      };

      try {
        recorder.stop();
      } catch {
        this.cleanup();
        this.state = "idle";
        this.stopPromise = null;
        reject(
          new AudioRecorderError(
            "حصلت مشكلة أثناء إيقاف التسجيل.",
            "RECORDING_FAILED"
          )
        );
      }
    });

    return this.stopPromise;
  }

  /** Cancel recording and immediately release the microphone without returning audio. */
  cancel(): void {
    this.stopLiveSpeech(true);
    if (this.mediaRecorder && this.mediaRecorder.state !== "inactive") {
      this.mediaRecorder.onstop = null;
      this.mediaRecorder.onerror = null;
      try {
        this.mediaRecorder.stop();
      } catch {
        // ignore
      }
    }
    this.cleanup();
    this.state = "idle";
    this.stopPromise = null;
  }

  private setupLiveSpeech(): void {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;

    try {
      const rec = new Ctor();
      rec.lang = this.options.speechLang || "ar-EG";
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onresult = (event: SpeechRecognitionEventLike) => {
        let finalPart = this.finalTranscript;
        let interimPart = "";

        for (let i = event.resultIndex; i < event.results.length; i++) {
          const res = event.results[i];
          const text = res?.[0]?.transcript?.trim() || "";
          if (!text) continue;
          if (res.isFinal) {
            finalPart = finalPart ? `${finalPart} ${text}` : text;
          } else {
            interimPart = interimPart ? `${interimPart} ${text}` : text;
          }
        }

        this.finalTranscript = finalPart;
        this.interimTranscript = interimPart;

        const combined = this.getCurrentTranscript();
        if (combined.length > 0) {
          this.speechDetected = true;
          this.lastVoiceAt = Date.now();
          this.options.onLiveTranscript?.(combined);
        }
      };

      rec.onerror = () => {
        // Live speech is a progressive acceleration layer; never fail recording if it errors
      };

      rec.onend = () => {
        // Auto-restart if still recording on Chrome mobile where SpeechRecognition stops after short pauses
        if (this.state === "recording" && this.recognition === rec) {
          try {
            rec.start();
          } catch {
            // ignore
          }
        }
      };

      this.recognition = rec;
      rec.start();
    } catch {
      this.recognition = null;
    }
  }

  private stopLiveSpeech(abort: boolean): void {
    const rec = this.recognition;
    this.recognition = null;
    if (!rec) return;
    rec.onend = null;
    rec.onerror = null;
    try {
      if (abort) rec.abort();
      else rec.stop();
    } catch {
      // ignore
    }
  }

  private setupAnalyser(stream: MediaStream): void {
    const needsSilence = (this.options.autoStopOnSilenceMs ?? DEFAULT_SILENCE_STOP_MS) > 0;
    if (!this.options.onAmplitude && !needsSilence) return;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    try {
      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.78;
      source.connect(analyser);

      this.audioContext = ctx;
      this.analyser = analyser;

      const freqData = new Uint8Array(analyser.frequencyBinCount);
      const barCount = Math.max(4, this.options.barCount ?? 24);

      const tick = () => {
        if (this.state !== "recording" || !this.analyser) return;
        this.analyser.getByteFrequencyData(freqData);

        const bars: number[] = [];
        const usableBins = Math.min(freqData.length, 64);
        const step = Math.max(1, Math.floor(usableBins / barCount));
        let peakEnergy = 0;

        for (let i = 0; i < barCount; i++) {
          let sum = 0;
          const start = i * step;
          for (let j = 0; j < step && start + j < usableBins; j++) {
            sum += freqData[start + j];
          }
          const avg = sum / step / 255;
          if (avg > peakEnergy) peakEnergy = avg;
          bars.push(Number(Math.min(1, Math.max(0.05, avg)).toFixed(3)));
        }

        // Detect real speech energy above ambient mic noise floor
        if (peakEnergy >= 0.14) {
          this.speechDetected = true;
          this.lastVoiceAt = Date.now();
        }

        this.options.onAmplitude?.(bars);
        this.rafId = window.requestAnimationFrame(tick);
      };

      this.rafId = window.requestAnimationFrame(tick);
    } catch {
      // Waveform visualization is optional; never block recording
    }
  }

  private cleanup(): void {
    this.stopLiveSpeech(true);
    if (this.durationTimer !== null) {
      window.clearInterval(this.durationTimer);
      this.durationTimer = null;
    }
    if (this.maxDurationTimer !== null) {
      window.clearTimeout(this.maxDurationTimer);
      this.maxDurationTimer = null;
    }
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    if (this.audioContext) {
      this.audioContext.close().catch(() => {
        // ignore
      });
      this.audioContext = null;
    }
    this.analyser = null;
    this.mediaRecorder = null;
    this.chunks = [];
    this.finalTranscript = "";
    this.interimTranscript = "";
    this.speechDetected = false;
  }
}
