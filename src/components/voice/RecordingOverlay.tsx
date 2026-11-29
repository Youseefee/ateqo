import { Send } from "lucide-react";
import {
  AnimChatSparkIcon,
  AnimMicIcon,
  AnimTrashIcon,
} from "@/components/ui/AnimatedIcons";

export interface RecordingOverlayProps {
  bars: number[];
  durationMs: number;
  liveTranscript?: string;
  isStopping?: boolean;
  onCancel: () => void;
  onStopAndParse: () => void;
}

function formatDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function RecordingOverlay({
  bars,
  durationMs,
  liveTranscript = "",
  isStopping = false,
  onCancel,
  onStopAndParse,
}: RecordingOverlayProps) {
  const displayBars = bars.length > 0 ? bars : Array.from({ length: 22 }, () => 0.16);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="التسجيل الصوتي المباشر"
      className="fixed inset-0 z-50 bg-[#1A1916]/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-4"
    >
      <div className="w-full max-w-md ateqo-sheet p-5 space-y-5">
        {/* Top Status + Timer */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-brand-soft text-brand flex items-center justify-center shrink-0">
              <AnimMicIcon active={!isStopping} animated={!isStopping} size={22} />
            </div>
            <div className="min-w-0">
              <h2 className="text-[15px] font-bold text-ink truncate">
                {isStopping ? "جاري تجهيز الصوت..." : "بتسجّل دلوقتي"}
              </h2>
              <p className="text-[13px] text-ink-muted truncate">
                اتكلم بالمصري عادي وهيفهمك فوراً
              </p>
            </div>
          </div>

          <span className="text-lg font-bold tabular-nums text-brand shrink-0">
            {formatDuration(durationMs)}
          </span>
        </div>

        {/* Live Egyptian Arabic Transcript Preview (Instant Mode) */}
        {liveTranscript.trim().length > 0 && (
          <div className="px-4 py-3 rounded-2xl bg-surface-muted/85 flex items-start gap-2.5">
            <AnimChatSparkIcon active size={18} className="text-brand shrink-0 mt-0.5" />
            <p className="text-[15px] font-medium text-ink leading-relaxed line-clamp-3">
              {liveTranscript}
            </p>
          </div>
        )}

        {/* Live Multi-bar Waveform */}
        <div
          aria-hidden="true"
          className="h-16 px-4 rounded-2xl bg-canvas flex items-center justify-center gap-1.5 overflow-hidden"
        >
          {displayBars.map((level, idx) => {
            const heightPct = Math.round(Math.min(100, Math.max(16, level * 100)));
            const isAccentPeak = level > 0.62 || idx % 5 === 2;
            return (
              <span
                key={idx}
                style={{ height: `${heightPct}%` }}
                className={`w-1.5 rounded-full transition-[height] duration-75 ease-out ${
                  isAccentPeak
                    ? "bg-gradient-to-t from-brand via-brand to-accent"
                    : "bg-brand"
                }`}
              />
            );
          })}
        </div>

        {/* Controls */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            disabled={isStopping}
            onClick={onCancel}
            className="group inline-flex items-center justify-center gap-1.5 px-4 py-3 rounded-2xl text-sm font-semibold bg-expense-soft hover:bg-expense/15 text-expense ateqo-transition active:scale-[0.98] cursor-pointer disabled:opacity-50"
          >
            <AnimTrashIcon size={17} />
            <span>إلغاء</span>
          </button>

          <button
            type="button"
            disabled={isStopping}
            onClick={onStopAndParse}
            className="flex-1 inline-flex items-center justify-center gap-2 py-3 px-5 rounded-2xl text-[15px] font-bold bg-brand hover:bg-brand-hover text-[#FAF9F5] shadow-[0_6px_18px_rgba(22,66,60,0.22)] active:scale-[0.98] ateqo-transition cursor-pointer disabled:opacity-60"
          >
            <Send className="w-4 h-4 -scale-x-100" />
            <span>{isStopping ? "جاري الإرسال..." : "إرسال وفهم"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
