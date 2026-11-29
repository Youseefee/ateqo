import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { Camera, ImagePlus, Loader2, ReceiptText, ScanLine, Send, X } from "lucide-react";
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
  parseReceiptWithAI,
  parseTextWithAI,
  parseVoiceWithAI,
} from "@/services/aiClient";
import {
  AudioRecorder,
  AudioRecorderError,
  type RecordingResult,
} from "@/services/audioRecorder";
import { compressReceiptImage } from "@/utils/imageCompress";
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
  const [parsingKind, setParsingKind] = useState<"voice" | "text" | "receipt">("voice");
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string | null>(null);
  const [receiptPickerOpen, setReceiptPickerOpen] = useState(false);
  const [bars, setBars] = useState<number[]>([]);
  const [durationMs, setDurationMs] = useState(0);
  const [liveTranscript, setLiveTranscript] = useState("");

  const recorderRef = useRef<AudioRecorder | null>(null);
  const lastTriggerIdRef = useRef<number>(0);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);

  const processVoiceRecording = async (result: RecordingResult) => {
    setParsingKind("voice");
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
          const isNet =
            !navigator.onLine ||
            (textErr instanceof AIClientError &&
              (textErr.code === "NETWORK" || textErr.code === "TIMEOUT"));
          if (isNet) throw textErr;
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

  const processReceiptFile = async (file: File) => {
    if (isParsing || isRecording) return;
    setReceiptPickerOpen(false);
    setParsingKind("receipt");
    setIsParsing(true);

    const preview = URL.createObjectURL(file);
    setReceiptPreviewUrl(preview);

    try {
      if (!navigator.onLine) {
        onNotify("محتاج اتصال بالإنترنت عشان عتيقو يقرأ الفاتورة ويحسبها.");
        return;
      }

      const compressed = await compressReceiptImage(file, {
        maxDimension: 1600,
        quality: 0.84,
      });
      const ctx = buildContext();
      const response = await parseReceiptWithAI(compressed, ctx);
      await onParseComplete(response, "receipt");
    } catch (err) {
      onNotify(
        err instanceof Error
          ? err.message
          : "تعذر قراءة الفاتورة، تأكد إنها واضحة وجرب تاني."
      );
    } finally {
      setIsParsing(false);
      setReceiptPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return null;
      });
    }
  };

  const handleReceiptInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    void processReceiptFile(file);
  };

  const submitText = async (rawText: string) => {
    const clean = rawText.trim();
    if (!clean || isParsing) return;

    setParsingKind("text");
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
    setReceiptPickerOpen(false);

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
    <div className="space-y-2.5">
      {/* Hidden native camera & gallery file inputs */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleReceiptInputChange}
        className="hidden"
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        onChange={handleReceiptInputChange}
        className="hidden"
      />

      <form
        onSubmit={handleFormSubmit}
        className="flex items-center gap-1.5 sm:gap-2 p-1.5 sm:p-2 rounded-2xl bg-surface border border-border-strong/70 focus-within:border-brand/60 focus-within:shadow-[0_6px_24px_rgba(22,66,60,0.10)] shadow-[0_4px_18px_rgba(26,25,22,0.06)] ateqo-transition"
      >
        {/* Manual + button */}
        <button
          type="button"
          onClick={onOpenManualEntry}
          aria-label="تسجيل يدوي"
          title="تسجيل يدوي"
          className="group w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-surface-muted hover:bg-brand-soft text-ink-muted hover:text-brand flex items-center justify-center shrink-0 ateqo-transition active:scale-95 cursor-pointer"
        >
          <AnimPlusIcon size={19} />
        </button>

        {/* Text Input */}
        <input
          type="text"
          value={text}
          disabled={isParsing}
          onChange={(e) => setText(e.target.value)}
          placeholder="اكتب، اتكلم، أو صوّر فاتورة..."
          className="flex-1 min-w-0 bg-transparent text-[14px] sm:text-[15px] text-ink placeholder:text-ink-subtle focus:outline-none px-1.5 py-2"
        />

        {/* Receipt Scanner CTA */}
        <button
          type="button"
          disabled={isParsing || isRecording}
          onClick={() => setReceiptPickerOpen((v) => !v)}
          aria-label="مسح فاتورة بالكاميرا أو المعرض"
          aria-expanded={receiptPickerOpen}
          title="مسح فاتورة (كاميرا / صورة)"
          className={`w-10 h-10 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center shrink-0 ateqo-transition active:scale-95 cursor-pointer disabled:opacity-50 ${
            receiptPickerOpen
              ? "bg-accent text-white shadow-[0_4px_12px_rgba(184,125,40,0.28)]"
              : "bg-accent-soft text-accent hover:bg-accent hover:text-white"
          }`}
        >
          <ScanLine className="w-[19px] h-[19px]" />
        </button>

        {/* Send or Deep Forest Mic CTA */}
        {hasText ? (
          <button
            type="submit"
            disabled={isParsing}
            aria-label="إرسال النص للفهم"
            className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-brand hover:bg-brand-hover text-[#FAF9F5] flex items-center justify-center shrink-0 shadow-[0_4px_12px_rgba(22,66,60,0.22)] active:scale-95 ateqo-transition cursor-pointer disabled:opacity-50"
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
            className="group w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-brand hover:bg-brand-hover text-[#FAF9F5] flex items-center justify-center shrink-0 shadow-[0_4px_14px_rgba(22,66,60,0.24)] active:scale-95 ateqo-transition cursor-pointer disabled:opacity-50"
          >
            {isParsing && parsingKind === "voice" ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : (
              <AnimMicIcon size={20} />
            )}
          </button>
        )}
      </form>

      {/* Receipt Source Picker (Camera vs Gallery) */}
      {receiptPickerOpen && !isParsing && (
        <div className="ateqo-card p-3 space-y-2.5 animate-ateqo-fade-up border-accent/35">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-7 h-7 rounded-lg bg-accent-soft text-accent flex items-center justify-center shrink-0">
                <ReceiptText className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <p className="text-[13px] font-bold text-ink leading-tight">مسح فاتورة أو إيصال بالذكاء الاصطناعي</p>
                <p className="text-[11px] text-ink-muted truncate">
                  عتيقو هيحسب الإجمالي ويضيفها في خانتها زي التسجيل الصوتي
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setReceiptPickerOpen(false)}
              aria-label="إغلاق"
              className="p-1 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-muted cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-[13px] font-bold bg-brand hover:bg-brand-hover text-[#FAF9F5] shadow-xs active:scale-[0.98] ateqo-transition cursor-pointer"
            >
              <Camera className="w-4 h-4 shrink-0" />
              <span>تصوير بالكاميرا</span>
            </button>

            <button
              type="button"
              onClick={() => galleryInputRef.current?.click()}
              className="flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-[13px] font-bold bg-surface-muted hover:bg-brand-soft text-ink hover:text-brand border border-border active:scale-[0.98] ateqo-transition cursor-pointer"
            >
              <ImagePlus className="w-4 h-4 shrink-0" />
              <span>اختيار صورة</span>
            </button>
          </div>
        </div>
      )}

      {isParsing && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-brand-soft/60 border border-brand/20 text-[13px] font-semibold text-brand"
        >
          {receiptPreviewUrl ? (
            <img
              src={receiptPreviewUrl}
              alt="معاينة الفاتورة"
              className="w-9 h-9 rounded-lg object-cover border border-brand/25 shrink-0"
            />
          ) : (
            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
          )}
          <div className="flex items-center gap-2 min-w-0">
            {receiptPreviewUrl && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
            <span className="truncate">
              {parsingKind === "receipt"
                ? "عتيقو بيقرأ الفاتورة وبيحسب الإجمالي والتصنيف..."
                : "عتيقو بيفهم كلامك..."}
            </span>
          </div>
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
