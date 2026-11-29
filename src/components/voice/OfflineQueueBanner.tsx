import { useState } from "react";
import { CloudUpload, RefreshCw } from "lucide-react";
import type {
  AIParseContextPayload,
  AIParseResponse,
  QueuedVoiceItem,
} from "@shared/types";
import { AnimTrashIcon } from "@/components/ui/AnimatedIcons";
import { markVoiceStatus, removeVoiceItem } from "@/db/voiceQueue";
import { parseVoiceWithAI } from "@/services/aiClient";

export interface OfflineQueueBannerProps {
  queue: QueuedVoiceItem[];
  buildContext: () => AIParseContextPayload;
  onParsedResult: (response: AIParseResponse) => void;
  onNotify: (msg: string) => void;
}

export function OfflineQueueBanner({
  queue,
  buildContext,
  onParsedResult,
  onNotify,
}: OfflineQueueBannerProps) {
  const [retrying, setRetrying] = useState(false);

  if (queue.length === 0) return null;

  const handleRetryAll = async () => {
    if (retrying) return;
    setRetrying(true);
    let processedCount = 0;

    try {
      const ctx = buildContext();
      for (const item of queue) {
        try {
          await markVoiceStatus(item.id, "processing");
          const result = await parseVoiceWithAI(item.audioBlob, ctx);
          await removeVoiceItem(item.id);
          processedCount += 1;
          onParsedResult(result);
          // Pause after opening first review drawer so user can confirm cleanly
          break;
        } catch (err) {
          const msg = err instanceof Error ? err.message : "تعذر الإرسال";
          await markVoiceStatus(item.id, "failed", msg);
        }
      }

      if (processedCount === 0) {
        onNotify("لسه مفيش اتصال بالسيرفر، التسجيلات محفوظة بأمان لحد ما النت يرجع.");
      }
    } finally {
      setRetrying(false);
    }
  };

  const handleDiscardOldest = async () => {
    const first = queue[0];
    if (!first) return;
    await removeVoiceItem(first.id);
    onNotify("تم حذف التسجيل المؤجّل.");
  };

  return (
    <div className="p-4 rounded-2xl bg-warning-soft border border-warning/25 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-10 h-10 rounded-xl bg-surface text-warning flex items-center justify-center shrink-0">
          <CloudUpload className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-bold text-ink">
            عندك {queue.length} {queue.length === 1 ? "تسجيل صوتي" : "تسجيلات صوتية"} في انتظار الإرسال
          </p>
          <p className="text-[13px] text-ink-muted">
            اتحفظوا محلياً وقت انقطاع النت وتقدر تبعتهم دلوقتي.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          disabled={retrying}
          onClick={handleRetryAll}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-[13px] font-bold bg-brand hover:bg-brand-hover text-[#FAF9F5] ateqo-transition active:scale-95 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${retrying ? "animate-spin" : ""}`} />
          <span>{retrying ? "جاري الإرسال..." : "إعادة الإرسال"}</span>
        </button>

        <button
          type="button"
          disabled={retrying}
          onClick={handleDiscardOldest}
          aria-label="حذف أقدم تسجيل مؤجل"
          className="group p-2 rounded-xl text-ink-muted hover:text-expense hover:bg-expense-soft ateqo-transition cursor-pointer disabled:opacity-50"
        >
          <AnimTrashIcon size={17} />
        </button>
      </div>
    </div>
  );
}
