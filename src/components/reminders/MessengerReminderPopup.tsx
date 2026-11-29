import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  ArrowRight,
  Camera,
  Check,
  ImagePlus,
  Loader2,
  Lock,
  Mic,
  PenLine,
  ScanLine,
  Send,
  Square,
  X,
} from "lucide-react";
import type {
  AIParseContextPayload,
  AIParseResponse,
  EntrySource,
} from "@shared/types";
import { AteqoEmblemIcon } from "@/components/ui/AnimatedIcons";
import {
  parseReceiptWithAI,
  parseTextWithAI,
  parseVoiceWithAI,
} from "@/services/aiClient";
import {
  AudioRecorder,
  AudioRecorderError,
  type RecordingResult,
} from "@/services/audioRecorder";
import type { PendingMessengerReminder } from "@/services/hourlyReminders";
import { compressReceiptImage } from "@/utils/imageCompress";

export interface MessengerReminderPopupProps {
  reminder: PendingMessengerReminder | null;
  minimized?: boolean;
  onToggleMinimize?: (minimized: boolean) => void;
  buildContext: () => AIParseContextPayload;
  onParsedResult: (response: AIParseResponse, source: EntrySource) => Promise<void> | void;
  onOpenManualEntry: () => void;
  onDecline: () => void;
  onNotify: (msg: string) => void;
}

function formatDuration(ms: number): string {
  const sec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function MessengerReminderPopup({
  reminder,
  minimized = false,
  onToggleMinimize,
  buildContext,
  onParsedResult,
  onOpenManualEntry,
  onDecline,
  onNotify,
}: MessengerReminderPopupProps) {
  const [step, setStep] = useState<"ask" | "record">("ask");
  const [text, setText] = useState("");
  const [isRecording, setIsRecording] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [parsingLabel, setParsingLabel] = useState("عتيقو بيفهم كلامك...");
  const [bars, setBars] = useState<number[]>([]);
  const [durationMs, setDurationMs] = useState(0);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [lockNotice, setLockNotice] = useState(false);
  const [showReceiptSource, setShowReceiptSource] = useState(false);

  const recorderRef = useRef<AudioRecorder | null>(null);
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const galleryRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!reminder?.active) {
      recorderRef.current?.cancel();
      recorderRef.current = null;
      setIsRecording(false);
      setIsParsing(false);
      setText("");
      setShowReceiptSource(false);
      setLockNotice(false);
      return;
    }
    setStep(reminder.autoExpandRecord ? "record" : "ask");
    setLockNotice(false);
  }, [reminder]);

  useEffect(() => {
    return () => {
      recorderRef.current?.cancel();
    };
  }, []);

  if (!reminder?.active) return null;

  const triggerBackdropShake = () => {
    setLockNotice(true);
    window.setTimeout(() => setLockNotice(false), 2600);
  };

  const handleVoiceResult = async (result: RecordingResult) => {
    setParsingLabel("عتيقو بيفهم تسجيلك...");
    setIsParsing(true);
    try {
      const ctx = buildContext();
      const live = result.liveTranscript?.trim() || "";
      if (live.length >= 2) {
        try {
          const parsed = await parseTextWithAI(live, ctx);
          await onParsedResult(parsed, "voice");
          return;
        } catch {
          // fallback to multimodal audio
        }
      }
      const parsed = await parseVoiceWithAI(result.blob, ctx);
      await onParsedResult(parsed, "voice");
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "تعذر تحليل الصوت، جرب تاني أو اكتب المعاملة."
      );
    } finally {
      setIsParsing(false);
    }
  };

  const startRecording = async () => {
    if (isRecording || isParsing) return;
    setShowReceiptSource(false);
    setLiveTranscript("");
    setDurationMs(0);

    const recorder = new AudioRecorder({
      barCount: 16,
      autoStopOnSilenceMs: 2400,
      onAmplitude: (b) => setBars(b),
      onDuration: (ms) => setDurationMs(ms),
      onLiveTranscript: (t) => setLiveTranscript(t),
      onAutoStop: (result) => {
        recorderRef.current = null;
        setIsRecording(false);
        setBars([]);
        setLiveTranscript("");
        void handleVoiceResult(result);
      },
      onError: (err) => {
        recorderRef.current = null;
        setIsRecording(false);
        setBars([]);
        onNotify(err.message);
      },
    });

    recorderRef.current = recorder;
    try {
      await recorder.start();
      setIsRecording(true);
    } catch (err) {
      onNotify(
        err instanceof AudioRecorderError
          ? err.message
          : "تعذر تشغيل المايكروفون، تأكد من الإذن."
      );
    }
  };

  const stopRecording = async () => {
    if (!recorderRef.current) return;
    try {
      const result = await recorderRef.current.stop();
      recorderRef.current = null;
      setIsRecording(false);
      setBars([]);
      setLiveTranscript("");
      await handleVoiceResult(result);
    } catch (err) {
      setIsRecording(false);
      setBars([]);
      onNotify(err instanceof Error ? err.message : "تعذر إنهاء التسجيل.");
    }
  };

  const cancelRecording = () => {
    recorderRef.current?.cancel();
    recorderRef.current = null;
    setIsRecording(false);
    setBars([]);
    setLiveTranscript("");
  };

  const handleTextSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean || isParsing) return;
    setParsingLabel("عتيقو بيحلل المصروف...");
    setIsParsing(true);
    try {
      const parsed = await parseTextWithAI(clean, buildContext());
      setText("");
      await onParsedResult(parsed, "text");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "تعذر تحليل النص، جرب تاني.");
    } finally {
      setIsParsing(false);
    }
  };

  const handleReceiptPick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || isParsing) return;
    setShowReceiptSource(false);
    setParsingLabel("عتيقو بيقرأ الفاتورة وبيحسبها...");
    setIsParsing(true);
    try {
      const compressed = await compressReceiptImage(file, { maxDimension: 1600, quality: 0.84 });
      const parsed = await parseReceiptWithAI(compressed, buildContext());
      await onParsedResult(parsed, "receipt");
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "تعذر قراءة الفاتورة، جرب تصوّرها أوضح."
      );
    } finally {
      setIsParsing(false);
    }
  };

  // Minimized Floating Messenger Chat-Head Bubble (persists until user saves or taps No)
  if (minimized) {
    return (
      <button
        type="button"
        onClick={() => onToggleMinimize?.(false)}
        aria-label="فتح تذكير عتيقو المنبثق"
        style={{ top: "calc(var(--ateqo-safe-top) + 4.5rem)" }}
        className="fixed left-3.5 z-[60] group flex items-center gap-2 rounded-full bg-brand text-[#FAF9F5] p-1.5 pl-3.5 shadow-[0_12px_30px_rgba(22,66,60,0.42)] ring-2 ring-surface animate-ateqo-aura cursor-pointer active:scale-95 ateqo-transition"
      >
        <span className="relative flex h-11 w-11 items-center justify-center rounded-full bg-white/15">
          <AteqoEmblemIcon size={22} className="w-5 h-5" />
          <span className="absolute -top-0.5 -right-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-expense px-1 text-[11px] font-extrabold text-white ring-2 ring-brand">
            1
          </span>
          <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full bg-[#34D399] ring-2 ring-brand" />
        </span>
        <span className="text-[12px] font-bold whitespace-nowrap">صرفت حاجة؟</span>
      </button>
    );
  }

  return (
    <div
      dir="rtl"
      onClick={triggerBackdropShake}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#0D1110]/60 backdrop-blur-sm px-4 py-6"
    >
      {/* Hidden Camera & Gallery inputs */}
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleReceiptPick}
        className="hidden"
      />
      <input
        ref={galleryRef}
        type="file"
        accept="image/*"
        onChange={handleReceiptPick}
        className="hidden"
      />

      {/* Centered Floating Cloud Card from "بوت العتيق" */}
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="ateqo-messenger-title"
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-sm animate-ateqo-sheet-in"
      >
        {/* Fluffy Cloud Puffs Top Silhouette */}
        <div aria-hidden="true" className="pointer-events-none relative mx-auto -mb-6 flex items-end justify-center">
          <span className="h-12 w-12 -ml-3 rounded-full bg-surface border border-border-strong/60 shadow-sm" />
          <span className="h-16 w-16 z-10 rounded-full bg-surface border border-border-strong/60 shadow-md flex items-center justify-center">
            <span className="relative flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-brand to-[#147A5E] text-[#FAF9F5] shadow-[0_6px_18px_rgba(22,66,60,0.35)]">
              <AteqoEmblemIcon size={24} className="w-6 h-6" />
              <span className="absolute bottom-0 right-0 h-3.5 w-3.5 rounded-full bg-[#34D399] ring-2 ring-surface" />
            </span>
          </span>
          <span className="h-11 w-11 -mr-3 rounded-full bg-surface border border-border-strong/60 shadow-sm" />
        </div>

        <div
          className={`relative z-20 rounded-[36px] bg-surface border border-border-strong/80 shadow-[0_28px_72px_rgba(0,0,0,0.38)] overflow-hidden ${
            lockNotice ? "ring-2 ring-accent" : ""
          }`}
        >
          {/* Bot Sender Header */}
          <div className="px-5 pt-7 pb-3 bg-gradient-to-b from-brand-soft/75 to-surface border-b border-border/70 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 id="ateqo-messenger-title" className="text-[16px] font-extrabold text-ink leading-tight truncate">
                  بوت العتيق
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full bg-brand/12 px-2 py-0.5 text-[10px] font-bold text-brand">
                  <Lock className="w-2.5 h-2.5" />
                  <span>رسالة ثابتة</span>
                </span>
              </div>
              <p className="text-[12px] text-ink-muted truncate mt-0.5">
                باعتلك رسالة دلوقتي · الآن
              </p>
            </div>

            {step === "record" && (
              <button
                type="button"
                onClick={() => {
                  cancelRecording();
                  setShowReceiptSource(false);
                  setStep("ask");
                }}
                className="inline-flex items-center gap-1 rounded-full bg-surface-muted hover:bg-border/60 px-3 py-1.5 text-[12px] font-bold text-ink cursor-pointer shrink-0 ateqo-transition"
              >
                <ArrowRight className="w-3.5 h-3.5" />
                <span>رجوع</span>
              </button>
            )}
          </div>

          {/* Incoming Messenger Chat Bubble Body */}
          <div className="p-4 space-y-4 bg-canvas">
          <div className="flex items-start gap-2.5">
            <div className="flex-1 rounded-2xl rounded-tr-sm bg-surface border border-border px-4 py-3 shadow-[0_2px_10px_rgba(26,25,22,0.05)] space-y-1">
              <p className="text-[16px] font-extrabold text-ink leading-snug">
                {reminder.title}
              </p>
              <p className="text-[13px] text-ink-muted leading-relaxed">
                {reminder.body}
              </p>
            </div>
          </div>

          {lockNotice && (
            <div className="rounded-xl bg-accent-soft border border-accent/30 px-3 py-2 text-[12px] font-bold text-accent text-center animate-ateqo-fade-up">
              الإشعار ده مش هيروح غير لما تدوس «آه» وتسجّل، أو تدوس «لأ، مصرفتش حاجة»
            </div>
          )}

          {step === "ask" ? (
            <div className="grid grid-cols-1 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setStep("record")}
                className="w-full py-3.5 px-4 rounded-2xl bg-brand hover:bg-brand-hover text-[#FAF9F5] text-[15px] font-extrabold shadow-[0_8px_20px_rgba(22,66,60,0.26)] active:scale-[0.98] ateqo-transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <Check className="w-5 h-5" />
                <span>آه، صرفت — سجّل دلوقتي</span>
              </button>

              <button
                type="button"
                onClick={onDecline}
                className="w-full py-3 px-4 rounded-2xl bg-surface hover:bg-expense-soft text-ink-muted hover:text-expense border border-border hover:border-expense/30 text-[14px] font-bold active:scale-[0.98] ateqo-transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <X className="w-4 h-4" />
                <span>لأ، مصرفتش حاجة</span>
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Recording live panel */}
              {isRecording ? (
                <div className="rounded-2xl bg-brand-soft/80 border border-brand/30 p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2 text-[13px] font-bold text-brand min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full bg-expense animate-pulse shrink-0" />
                      <span className="truncate">
                        {liveTranscript ? `"${liveTranscript}"` : "اتكلم دلوقتي..."}
                      </span>
                    </span>
                    <span className="text-[13px] font-extrabold tabular-nums text-brand shrink-0">
                      {formatDuration(durationMs)}
                    </span>
                  </div>

                  <div className="h-8 flex items-center justify-center gap-1">
                    {(bars.length > 0 ? bars : Array.from({ length: 16 }, () => 0.25)).map(
                      (lvl, i) => (
                        <span
                          key={i}
                          style={{ height: `${Math.round(Math.max(18, lvl * 100))}%` }}
                          className={`w-1.5 rounded-full transition-[height] duration-75 ${
                            lvl > 0.6 ? "bg-accent" : "bg-brand"
                          }`}
                        />
                      )
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={cancelRecording}
                      className="px-3.5 py-2.5 rounded-xl text-[13px] font-bold bg-expense-soft text-expense cursor-pointer"
                    >
                      إلغاء
                    </button>
                    <button
                      type="button"
                      onClick={() => void stopRecording()}
                      className="flex-1 py-2.5 px-4 rounded-xl text-[13px] font-extrabold bg-brand hover:bg-brand-hover text-[#FAF9F5] flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Square className="w-3.5 h-3.5 fill-current" />
                      <span>إيقاف وحفظ</span>
                    </button>
                  </div>
                </div>
              ) : isParsing ? (
                <div className="rounded-2xl bg-surface border border-brand/25 p-4 flex items-center justify-center gap-2.5 text-[14px] font-bold text-brand">
                  <Loader2 className="w-5 h-5 animate-spin shrink-0" />
                  <span>{parsingLabel}</span>
                </div>
              ) : (
                <>
                  {/* Quick Action Tiles: Voice + Receipt Scan */}
                  <div className="grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => void startRecording()}
                      className="py-3.5 px-3 rounded-2xl bg-brand hover:bg-brand-hover text-[#FAF9F5] font-bold text-[13px] shadow-sm flex flex-col items-center justify-center gap-1.5 active:scale-[0.98] ateqo-transition cursor-pointer"
                    >
                      <Mic className="w-5 h-5" />
                      <span>سجّل بصوتك</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setShowReceiptSource((v) => !v)}
                      className="py-3.5 px-3 rounded-2xl bg-accent-soft hover:bg-accent text-accent hover:text-white border border-accent/25 font-bold text-[13px] flex flex-col items-center justify-center gap-1.5 active:scale-[0.98] ateqo-transition cursor-pointer"
                    >
                      <ScanLine className="w-5 h-5" />
                      <span>امسح فاتورة</span>
                    </button>
                  </div>

                  {showReceiptSource && (
                    <div className="grid grid-cols-2 gap-2 p-2 rounded-xl bg-surface border border-border animate-ateqo-fade-up">
                      <button
                        type="button"
                        onClick={() => cameraRef.current?.click()}
                        className="py-2 px-2.5 rounded-lg bg-brand text-[#FAF9F5] text-[12px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5" />
                        <span>الكاميرا</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => galleryRef.current?.click()}
                        className="py-2 px-2.5 rounded-lg bg-surface-muted text-ink text-[12px] font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <ImagePlus className="w-3.5 h-3.5" />
                        <span>المعرض</span>
                      </button>
                    </div>
                  )}

                  {/* Quick Text Input */}
                  <form
                    onSubmit={handleTextSubmit}
                    className="flex items-center gap-1.5 p-1.5 rounded-2xl bg-surface border border-border focus-within:border-brand"
                  >
                    <input
                      type="text"
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                      placeholder="أو اكتب هنا: صرفت ٦٠ قهوة..."
                      className="flex-1 min-w-0 bg-transparent px-2.5 py-2 text-[14px] text-ink placeholder:text-ink-subtle focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={!text.trim()}
                      aria-label="إرسال"
                      className="w-9 h-9 rounded-xl bg-brand hover:bg-brand-hover text-[#FAF9F5] flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-40"
                    >
                      <Send className="w-4 h-4 -scale-x-100" />
                    </button>
                  </form>

                  {/* Manual Entry shortcut + No option */}
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        onToggleMinimize?.(true);
                        onOpenManualEntry();
                      }}
                      className="inline-flex items-center gap-1.5 text-[12px] font-bold text-brand hover:underline cursor-pointer"
                    >
                      <PenLine className="w-3.5 h-3.5" />
                      <span>فتح التسجيل اليدوي</span>
                    </button>

                    <button
                      type="button"
                      onClick={onDecline}
                      className="text-[12px] font-semibold text-ink-muted hover:text-expense cursor-pointer"
                    >
                      مصرفتش حاجة (إغلاق)
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default MessengerReminderPopup;
