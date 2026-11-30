import { useMemo, useState } from "react";
import { ChevronLeft, ShieldCheck } from "lucide-react";
import type { AteqoDataBundle } from "@/hooks/useAteqoData";
import { buildNasehAmeenTips, type NasehAmeenTip } from "@/utils/nasehAmeen";

export interface NasehAmeenCardProps {
  data: AteqoDataBundle;
  onAction: (action: NasehAmeenTip["ctaAction"]) => void;
  onNotify?: (msg: string) => void;
}

export function NasehAmeenCard({ data, onAction }: NasehAmeenCardProps) {
  const tips = useMemo(() => buildNasehAmeenTips(data), [data]);
  const [index, setIndex] = useState(0);

  const activeTip = tips[index % Math.max(1, tips.length)];
  if (!activeTip) return null;

  const toneGradient = (() => {
    switch (activeTip.tone) {
      case "urgent":
        return "from-[#BD3C4B] to-[#D45261]";
      case "warning":
        return "from-[#C98212] to-[#E09B24]";
      case "positive":
        return "from-[#147A5E] to-[#1C9B77]";
      case "checkin":
        return "from-[#5C4FB3] to-[#7466CF]";
      default:
        return "from-[#1B668E] to-[#2680AE]";
    }
  })();

  return (
    <section
      aria-label="ناصح أمين"
      className={`ateqo-shimmer-card relative overflow-hidden rounded-[24px] bg-gradient-to-br ${toneGradient} p-4.5 text-white ring-1 ring-inset ring-white/18 shadow-[0_12px_30px_rgba(10,10,10,0.13)] dark:shadow-[0_14px_34px_rgba(0,0,0,0.48)] animate-ateqo-card`}
    >
      {/* Harmonized circular arc watermark matching Hero Card */}
      <svg
        aria-hidden="true"
        viewBox="0 0 360 150"
        fill="none"
        preserveAspectRatio="xMidYMid slice"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.14]"
      >
        <circle cx="48" cy="20" r="88" stroke="#FFFFFF" strokeWidth="1.4" />
        <circle cx="48" cy="20" r="136" stroke="#FFFFFF" strokeWidth="1" />
        <circle cx="328" cy="136" r="68" fill="#FFFFFF" fillOpacity="0.45" />
      </svg>

      <div className="relative space-y-2.5">
        {/* Top Row */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/18 text-white">
              <ShieldCheck className="h-4.5 w-4.5" />
            </span>
            <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
              <span className="text-[13px] font-extrabold text-white">ناصح أمين</span>
              <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-bold text-white">
                {activeTip.badge}
              </span>
            </div>
          </div>

          {tips.length > 1 && (
            <button
              type="button"
              onClick={() => setIndex((prev) => (prev + 1) % tips.length)}
              className="shrink-0 cursor-pointer rounded-full bg-white/18 hover:bg-white/28 px-2.5 py-1 text-[11px] font-bold text-white ateqo-transition active:scale-95"
            >
              التالي ({(index % tips.length) + 1}/{tips.length})
            </button>
          )}
        </div>

        {/* Advice Copy (concise) */}
        <div className="space-y-0.5">
          <h3 className="text-[15px] sm:text-base font-extrabold text-white leading-snug">
            {activeTip.title}
          </h3>
          <p className="text-[13px] text-white/90 leading-relaxed">
            {activeTip.message}
          </p>
        </div>

        {/* Action Row */}
        <div className="flex items-center gap-2 pt-0.5">
          <button
            type="button"
            onClick={() => onAction(activeTip.ctaAction)}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-surface px-3.5 py-2 text-[13px] font-bold text-ink shadow-xs ateqo-transition hover:opacity-95 active:scale-[0.98]"
          >
            <span>{activeTip.ctaLabel}</span>
            <ChevronLeft className="h-4 w-4" />
          </button>
        </div>
      </div>
    </section>
  );
}

export default NasehAmeenCard;
