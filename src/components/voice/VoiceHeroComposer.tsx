import { useEffect, useRef, useState, type FormEvent } from "react";
import { Loader2, Send } from "lucide-react";
import type {
  AIParseContextPayload,
  AIParseResponse,
  EntrySource,
} from "@shared/types";
import { AnimMicIcon, AnimPlusIcon } from "@/components/ui/AnimatedIcons";
import { enqueueVoiceBlob } from "@/db/voiceQueue";
import {
  AIClientError,
  checkApiHealth,
  parseTextWithAI,
  parseVoiceWithAI,
} from "@/services/aiClient";
import {
  AudioRecorder,
  AudioRecorderError,
  type RecordingResult,
} from "@/services/audioRecorder";
import { RecordingOverlay } from "./RecordingOverlay";

export interface VoiceHeroComposerProps {
  keyboardOpen?: boolean;
  activeWorkspaceId: string;
  buildContext: () => AIParseContextPayload;
  onOpenManualEntry: () => void;
  onParseComplete: (response: AIParseResponse, source: EntrySource) => Promise<void> | void;
  onNotify: (msg: string) => void;
  externalTextTrigger?: { id: number; text: string } | null;
  externalVoiceTriggerId?: number;
}

let lastHandledVoiceTriggerId = 0;

export function VoiceHeroComposer({
  activeWorkspaceId,
  buildContext,
  onOpenManualEntry,
  onParseComplete,
  onNotify,
  externalTextTrigger,
  externalVoiceTriggerId,
}: VoiceHeroComposerProps) {
  const [text, setText] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [isStopping, setIsStopping] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [bars, setBars] = useState<number[]>([]);
  const [durationMs, setDurationMs] = useState(0);
  const [liveTranscript, setLiveTranscript] = useState("");

  const recorderRef = useRef<AudioRecorder | null>(null);
  const lastTriggerIdRef = useRef<number>(0);

  const processVoiceRecording = async (result: RecordingResult) => {
    setIsParsing(true);
    try {
      const ctx = buildContext();
      const instantText = result.liveTranscript?.trim() || "";

      // Fast Path A: If browser Web Speech API already transcribed Arabic live,
      // send text-only to Gemini Flash-Lite (~0.8-1.5s vs ~10s for multimodal audio).
      if (instantText.length >= 2) {
        try {
          const response = await parseTextWithAI(instantText, ctx);
          await onParseComplete(response, "voice");
          return;
        } catch (textErr) {
          // If network/offline, fall through to offline queue handling below
          const isNet =
            !navigator.onLine ||
            (textErr instanceof AIClientError &&
              (textErr.code === "NETWORK" || textErr.code === "TIMEOUT"));
          if (isNet) throw textErr;
          // Otherwise fall back to compressed audio upload
        }
      }

      // Path B: Upload compact 24kbps mono audio to Gemini multimodal
      const response = await parseVoiceWithAI(result.blob, ctx);
      await onParseComplete(response, "voice");
    } catch (err) {
      const isNetworkIssue =
        !navigator.onLine ||
        (err instanceof AIClientError && (err.code === "NETWORK" || err.code === "TIMEOUT"));

      if (isNetworkIssue) {
        await enqueueVoiceBlob({
          audioBlob: result.blob,
          mimeType: result.mimeType,
          durationMs: result.durationMs,
          workspaceId: activeWorkspaceId,
        });
        onNotify("مفيش نت دلوقتي، حفظنا تسجيلك الصوتي محلياً وهنقدر نبعته أول ما النت يرجع.");
      } else {
        onNotify(
          err instanceof Error
            ? err.message
            : "حصلت مشكلة أثناء تحليل الصوت، جرب تاني."
        );
      }
    } finally {
      setIsParsing(false);
    }
  };

  const submitText = async (rawText: string) => {
    const clean = rawText.trim();
    if (!clean || isParsing) return;

    setIsParsing(true);
    try {
      const ctx = buildContext();
      const response = await parseTextWithAI(clean, ctx);
      setText("");
      await onParseComplete(response, "text");
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : "تعذر تحليل النص دلوقتي، جرب تاني أو سجّل يدوياً."
      );
    } finally {
      setIsParsing(false);
    }
  };

  const handleStartRecording = async () => {
    if (isRecording || isParsing) return;

    // Warm up Vercel serverless function while the user is speaking (zero blocking)
    if (navigator.onLine) {
      checkApiHealth({ timeoutMs: 4000 }).catch(() => {
        // silent warmup
      });
    }

    setLiveTranscript("");

    const recorder = new AudioRecorder({
      barCount: 22,
      autoStopOnSilenceMs: 2400,
      onAmplitude: (nextBars) => setBars(nextBars),
      onLiveTranscript: (transcript) => setLiveTranscript(transcript),
      onDuration: (ms) => setDurationMs(ms),
      onAutoStop: (result, reason) => {
        recorderRef.current = null;
        setIsRecording(false);
        setIsStopping(false);
        setBars([]);
        setLiveTranscript("");
        if (reason === "max_duration") {
          onNotify("وصلنا للحد الأقصى للتسجيل (٩٠ ثانية)، جاري الفهم...");
        }
        processVoiceRecording(result);
      },
      onError: (err) => {
        setIsRecording(false);
        setIsStopping(false);
        setLiveTranscript("");
        onNotify(err.message);
      },
    });

    recorderRef.current = recorder;
    try {
      await recorder.start();
      setIsRecording(true);
      setDurationMs(0);
    } catch (err) {
      const msg =
        err instanceof AudioRecorderError
          ? err.message
          : "تعذر تشغيل المايكروفون، تأكد من الإذن وجرب تاني.";
      onNotify(msg);
    }
  };

  useEffect(() => {
    if (
      externalTextTrigger &&
      externalTextTrigger.id !== lastTriggerIdRef.current &&
      externalTextTrigger.text.trim()
    ) {
      lastTriggerIdRef.current = externalTextTrigger.id;
      submitText(externalTextTrigger.text);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalTextTrigger]);

  useEffect(() => {
    if (
      externalVoiceTriggerId &&
      externalVoiceTriggerId > 0 &&
      externalVoiceTriggerId !== lastHandledVoiceTriggerId
    ) {
      lastHandledVoiceTriggerId = externalVoiceTriggerId;
      handleStartRecording();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalVoiceTriggerId]);

  useEffect(() => {
    return () => {
      recorderRef.current?.cancel();
    };
  }, []);

  const handleCancelRecording = () => {
    recorderRef.current?.cancel();
    recorderRef.current = null;
    setIsRecording(false);
    setIsStopping(false);
    setBars([]);
    setDurationMs(0);
    setLiveTranscript("");
  };

  const handleStopAndParse = async () => {
    if (!recorderRef.current || isStopping) return;
    setIsStopping(true);
    try {
      const result = await recorderRef.current.stop();
      recorderRef.current = null;
      setIsRecording(false);
      setIsStopping(false);
      setBars([]);
      setLiveTranscript("");
      await processVoiceRecording(result);
    } catch (err) {
      setIsRecording(false);
      setIsStopping(false);
      setLiveTranscript("");
      onNotify(
        err instanceof Error ? err.message : "حصلت مشكلة أثناء إنهاء التسجيل."
      );
    }
  };

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    submitText(text);
  };

  const hasText = text.trim().length > 0;

  return (
    <div className="space-y-2">
      <form
        onSubmit={handleFormSubmit}
        className="flex items-center gap-2 p-2 rounded-2xl bg-surface border border-border-strong/70 focus-within:border-brand/60 focus-within:shadow-[0_6px_24px_rgba(22,66,60,0.10)] shadow-[0_4px_18px_rgba(26,25,22,0.06)] ateqo-transition"
      >
        {/* Manual + button */}
        <button
          type="button"
          onClick={onOpenManualEntry}
          aria-label="تسجيل يدوي"
          title="تسجيل يدوي"
          className="group w-11 h-11 rounded-xl bg-surface-muted hover:bg-brand-soft text-ink-muted hover:text-brand flex items-center justify-center shrink-0 ateqo-transition active:scale-95 cursor-pointer"
        >
          <AnimPlusIcon size={20} />
        </button>

        {/* Text Input */}
        <input
          type="text"
          value={text}
          disabled={isParsing}
          onChange={(e) => setText(e.target.value)}
          placeholder="اكتب أو اتكلم... مثلاً: صرفت ١٥٠ كهربا للمحل"
          className="flex-1 min-w-0 bg-transparent text-[15px] text-ink placeholder:text-ink-subtle focus:outline-none px-1.5 py-2"
        />

        {/* Send or Deep Forest Mic CTA */}
        {hasText ? (
          <button
            type="submit"
            disabled={isParsing}
            aria-label="إرسال النص للفهم"
            className="w-11 h-11 rounded-xl bg-brand hover:bg-brand-hover text-[#FAF9F5] flex items-center justify-center shrink-0 shadow-[0_4px_12px_rgba(22,66,60,0.22)] active:scale-95 ateqo-transition cursor-pointer disabled:opacity-50"
          >
            {isParsing ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <Send className="w-5 h-5 -scale-x-100" />
            )}
          </button>
        ) : (
          <button
            type="button"
            disabled={isParsing}
            onClick={handleStartRecording}
            aria-label="سجّل بصوتك"
            title="سجّل بصوتك"
            className="group w-11 h-11 rounded-xl bg-brand hover:bg-brand-hover text-[#FAF9F5] flex items-center justify-center shrink-0 shadow-[0_4px_14px_rgba(22,66,60,0.24)] active:scale-95 ateqo-transition cursor-pointer disabled:opacity-50"
          >
            {isParsing ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <AnimMicIcon size={21} />
            )}
          </button>
        )}
      </form>

      {isParsing && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 px-1 text-[13px] font-semibold text-brand"
        >
          <Loader2 className="w-4 h-4 animate-spin shrink-0" />
          <span>عتيقو بيفهم كلامك...</span>
        </div>
      )}

      {isRecording && (
        <RecordingOverlay
          bars={bars}
          durationMs={durationMs}
          liveTranscript={liveTranscript}
          isStopping={isStopping}
          onCancel={handleCancelRecording}
          onStopAndParse={handleStopAndParse}
        />
      )}
    </div>
  );
}
