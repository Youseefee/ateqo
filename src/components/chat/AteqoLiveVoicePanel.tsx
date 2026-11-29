import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  Headphones,
  Loader2,
  Mic,
  MicOff,
  PhoneCall,
  PhoneOff,
  Radio,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { AIChatSummaryCard } from "@shared/types";
import { ateqoRepo } from "@/db/repository";
import type { AteqoDataBundle } from "@/hooks/useAteqoData";
import {
  GeminiLiveVoiceController,
  LIVE_VOICE_OPTIONS,
  isGeminiLiveSupported,
  prefetchLiveVoiceToken,
  type LiveTurnEvent,
  type LiveVoiceName,
  type LiveVoiceStatus,
} from "@/services/geminiLiveClient";
import { formatCurrency, formatTime } from "@/utils/format";

export interface AteqoLiveVoicePanelProps {
  data: AteqoDataBundle;
  onNotify: (msg: string, undoAction?: () => Promise<void>) => void;
  onSyncTurnToChat?: (turn: {
    role: "user" | "assistant";
    text: string;
    summaryCard?: AIChatSummaryCard;
    actionSummary?: string;
    undoTxIds?: string[];
  }) => void;
  onActiveChange?: (active: boolean) => void;
}

interface LiveFeedEntry {
  id: string;
  role: "user" | "assistant" | "system";
  text: string;
  createdAt: string;
  isFinal: boolean;
  summaryCard?: AIChatSummaryCard;
  actionNotice?: string;
}

const VOICE_STORAGE_KEY = "ateqo_live_voice_name_v1";

const LIVE_QUICK_PROMPTS = [
  "قولي تقرير النهارده",
  "تقرير الشهر ده عامل إيه؟",
  "معايا كام في المحافظ دلوقتي؟",
  "مين عليه فلوس ليا؟",
  "حالة الميزانية والفواتير اللي جاية",
];

function loadSavedVoice(): LiveVoiceName {
  try {
    const raw = localStorage.getItem(VOICE_STORAGE_KEY) as LiveVoiceName | null;
    if (raw && LIVE_VOICE_OPTIONS.some((v) => v.id === raw)) {
      return raw;
    }
  } catch {
    // ignore
  }
  return "Puck";
}

export function AteqoLiveVoicePanel({
  data,
  onNotify,
  onSyncTurnToChat,
  onActiveChange,
}: AteqoLiveVoicePanelProps) {
  const [status, setStatus] = useState<LiveVoiceStatus>("idle");
  const [statusDetail, setStatusDetail] = useState<string>("");
  const [toolStatus, setToolStatus] = useState<string | null>(null);
  const [voiceName, setVoiceName] = useState<LiveVoiceName>(() => loadSavedVoice());
  const [muted, setMuted] = useState(false);
  const [modelName, setModelName] = useState("gemini-3.8-live");
  const [bars, setBars] = useState<number[]>(() => Array.from({ length: 16 }, () => 0.12));
  const [audioSource, setAudioSource] = useState<"mic" | "speaker">("mic");
  const [feed, setFeed] = useState<LiveFeedEntry[]>([]);

  const dataRef = useRef<AteqoDataBundle>(data);
  dataRef.current = data;

  const controllerRef = useRef<GeminiLiveVoiceController | null>(null);
  const pendingCardRef = useRef<AIChatSummaryCard | undefined>(undefined);
  const pendingActionRef = useRef<{ notice: string; undoTxIds?: string[] } | undefined>(undefined);
  const feedEndRef = useRef<HTMLDivElement | null>(null);

  const isSessionActive =
    status === "connecting" ||
    status === "listening" ||
    status === "thinking" ||
    status === "speaking";

  useEffect(() => {
    onActiveChange?.(isSessionActive);
  }, [isSessionActive, onActiveChange]);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [feed.length, toolStatus]);

  useEffect(() => {
    // Pre-warm an ephemeral token while the user is viewing the Live Voice tab
    if (isGeminiLiveSupported()) {
      prefetchLiveVoiceToken();
    }
    return () => {
      controllerRef.current?.disconnect();
      controllerRef.current = null;
    };
  }, []);

  const handleSelectVoice = (next: LiveVoiceName) => {
    setVoiceName(next);
    try {
      localStorage.setItem(VOICE_STORAGE_KEY, next);
    } catch {
      // ignore
    }
  };

  const handleTranscript = useCallback(
    (evt: LiveTurnEvent) => {
      const clean = evt.text.trim();
      if (!clean) return;

      const attachedCard = evt.role === "assistant" && evt.isFinal ? pendingCardRef.current : undefined;
      const attachedAction =
        evt.role === "assistant" && evt.isFinal ? pendingActionRef.current : undefined;

      if (attachedCard) pendingCardRef.current = undefined;
      if (attachedAction) pendingActionRef.current = undefined;

      setFeed((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.role === evt.role && !last.isFinal) {
          const updated: LiveFeedEntry = {
            ...last,
            text: clean,
            isFinal: evt.isFinal,
            ...(attachedCard ? { summaryCard: attachedCard } : {}),
            ...(attachedAction ? { actionNotice: attachedAction.notice } : {}),
          };
          return [...prev.slice(0, -1), updated];
        }
        return [
          ...prev.slice(-30),
          {
            id: `live-${evt.role}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            role: evt.role,
            text: clean,
            createdAt: new Date().toISOString(),
            isFinal: evt.isFinal,
            ...(attachedCard ? { summaryCard: attachedCard } : {}),
            ...(attachedAction ? { actionNotice: attachedAction.notice } : {}),
          },
        ];
      });

      if (evt.isFinal) {
        onSyncTurnToChat?.({
          role: evt.role,
          text: clean,
          summaryCard: attachedCard,
          actionSummary: attachedAction?.notice,
          undoTxIds: attachedAction?.undoTxIds,
        });
      }
    },
    [onSyncTurnToChat]
  );

  const startCall = async () => {
    if (isSessionActive) return;

    setStatusDetail("");
    setToolStatus(null);
    setMuted(false);
    pendingCardRef.current = undefined;
    pendingActionRef.current = undefined;

    const controller = new GeminiLiveVoiceController({
      voiceName,
      getLatestData: () => dataRef.current,
      onStatusChange: (next, detail) => {
        setStatus(next);
        if (detail !== undefined) setStatusDetail(detail);
        if (next === "listening" || next === "speaking" || next === "idle") {
          setStatusDetail("");
        }
      },
      onToolStatus: (label) => setToolStatus(label),
      onTranscript: handleTranscript,
      onSummaryCard: (card) => {
        pendingCardRef.current = card;
        // Surface the report card immediately so the user can view numbers while Ateqo speaks
        setFeed((prev) => [
          ...prev.slice(-30),
          {
            id: `live-card-${Date.now()}`,
            role: "system",
            text: `${card.title} • ${card.periodLabel}`,
            createdAt: new Date().toISOString(),
            isFinal: true,
            summaryCard: card,
          },
        ]);
      },
      onActionApplied: (notice, undoTxIds) => {
        pendingActionRef.current = { notice, undoTxIds };
        onNotify(
          notice,
          undoTxIds && undoTxIds.length > 0
            ? async () => {
                await ateqoRepo.deleteTransactionsBatch(undoTxIds);
              }
            : undefined
        );
      },
      onAudioLevel: (nextBars, source) => {
        setBars(nextBars);
        setAudioSource(source);
      },
      onModelReady: (model) => setModelName(model),
      onError: (msg) => {
        setStatusDetail(msg);
        onNotify(msg);
      },
    });

    controllerRef.current = controller;
    await controller.connect(voiceName);
  };

  const endCall = () => {
    controllerRef.current?.disconnect();
    controllerRef.current = null;
    setStatus("idle");
    setStatusDetail("");
    setToolStatus(null);
    setMuted(false);
    setBars(Array.from({ length: 16 }, () => 0.12));
  };

  const toggleMute = () => {
    if (!controllerRef.current) return;
    const next = !muted;
    controllerRef.current.setMuted(next);
    setMuted(next);
  };

  const handleInterrupt = () => {
    controllerRef.current?.stopPlayback();
  };

  const handleQuickPrompt = (prompt: string) => {
    if (!controllerRef.current || status === "idle" || status === "connecting") return;
    controllerRef.current.sendTextPrompt(prompt);
  };

  const supported = isGeminiLiveSupported();

  const statusLabel = (() => {
    if (status === "connecting") return statusDetail || "جاري الاتصال بعتيقو...";
    if (status === "thinking") return toolStatus || statusDetail || "عتيقو بيجيبلك البيانات...";
    if (status === "speaking") return "عتيقو بيرد عليك صوتياً...";
    if (status === "listening") return muted ? "المايك مكتوم" : "عتيقو بيسمعك دلوقتي...";
    if (status === "error") return statusDetail || "حصلت مشكلة في الاتصال الصوتي";
    return "اتكلم مع عتيقو مباشرة واسأله عن أي تقرير";
  })();

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-canvas">
      {/* Top Voice Visualizer Stage */}
      <div className="px-4 pt-4 pb-3 shrink-0">
        <div
          className={`rounded-2xl p-4 ateqo-transition border ${
            isSessionActive
              ? "ateqo-hero-card border-brand"
              : "bg-surface border-border shadow-[0_2px_10px_rgba(26,25,22,0.04)]"
          }`}
        >
          {/* Top Status Row */}
          <div className="flex items-center justify-between gap-2 mb-3">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[12px] font-bold ${
                isSessionActive
                  ? "bg-white/12 text-[#FAF9F5]"
                  : "bg-brand-soft text-brand"
              }`}
            >
              {status === "connecting" || status === "thinking" ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : status === "speaking" ? (
                <Volume2 className="w-3.5 h-3.5 text-[#FCD34D]" />
              ) : status === "listening" ? (
                <span
                  className={`w-2 h-2 rounded-full ${
                    muted ? "bg-[#FCA5A5]" : "bg-[#86EFAC] animate-pulse"
                  }`}
                />
              ) : (
                <Radio className="w-3.5 h-3.5" />
              )}
              <span>{modelName}</span>
            </span>

            <span
              className={`text-[12px] font-semibold truncate ${
                isSessionActive ? "text-[#FAF9F5]/85" : "text-ink-muted"
              }`}
            >
              {status === "speaking"
                ? "تقدر تقاطعه بصوتك في أي وقت"
                : status === "listening" && !muted
                  ? "رد صوتي مباشر"
                  : "محادثة صوتية ثنائية الاتجاه"}
            </span>
          </div>

          {/* Central Equalizer + Status */}
          <div className="flex flex-col items-center justify-center py-2.5 gap-2.5">
            <div className="h-12 flex items-center justify-center gap-1.5 w-full max-w-[240px]">
              {bars.map((level, idx) => {
                const pct = isSessionActive
                  ? Math.round(Math.max(18, Math.min(100, level * 125)))
                  : 22 + ((idx * 17) % 24);
                const barColor = !isSessionActive
                  ? "bg-brand/25"
                  : audioSource === "speaker" || status === "speaking"
                    ? idx % 3 === 0
                      ? "bg-[#FCD34D]"
                      : "bg-[#FAF9F5]"
                    : muted
                      ? "bg-white/25"
                      : "bg-[#86EFAC]";

                return (
                  <span
                    key={idx}
                    style={{ height: `${pct}%` }}
                    className={`w-1.5 rounded-full transition-[height,background-color] duration-75 ${barColor}`}
                  />
                );
              })}
            </div>

            <p
              className={`text-sm font-bold text-center ${
                isSessionActive
                  ? "text-[#FAF9F5]"
                  : status === "error"
                    ? "text-expense"
                    : "text-ink"
              }`}
            >
              {statusLabel}
            </p>
          </div>

          {/* Voice Picker (shown before starting the session) */}
          {!isSessionActive && (
            <div className="mt-3 pt-3 border-t border-border/80 flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[12px] font-semibold text-ink-muted flex items-center gap-1.5">
                <Headphones className="w-3.5 h-3.5 text-brand" />
                <span>نبرة صوت عتيقو:</span>
              </span>
              <div className="flex items-center gap-1.5 flex-wrap">
                {LIVE_VOICE_OPTIONS.map((opt) => {
                  const selected = voiceName === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelectVoice(opt.id)}
                      title={opt.hint}
                      className={`px-2.5 py-1 rounded-lg text-[12px] font-semibold ateqo-transition cursor-pointer ${
                        selected
                          ? "bg-brand text-[#FAF9F5]"
                          : "bg-surface-muted text-ink-muted hover:text-ink"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Quick Prompts while live (tap to ask aloud) */}
      {isSessionActive && status !== "connecting" && (
        <div className="px-4 pb-2.5 flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0">
          {LIVE_QUICK_PROMPTS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => handleQuickPrompt(q)}
              className="px-3 py-1.5 rounded-xl text-[12px] font-semibold whitespace-nowrap bg-surface hover:bg-brand-soft text-ink-muted hover:text-brand border border-border hover:border-brand/30 ateqo-transition cursor-pointer shrink-0"
            >
              {q}
            </button>
          ))}
        </div>
      )}

      {/* Live Captions & Report Cards Feed */}
      <div className="flex-1 overflow-y-auto px-4 pb-4 space-y-3">
        {status === "error" && statusDetail && (
          <div className="p-3.5 rounded-xl bg-expense-soft border border-expense/25 flex items-start gap-2.5 text-[13px] text-expense">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="font-semibold leading-relaxed">{statusDetail}</span>
          </div>
        )}

        {feed.length === 0 && status !== "error" && (
          <div className="py-6 px-4 text-center space-y-2.5">
            <p className="text-sm font-bold text-ink">
              جرّب تسأل عتيقو بصوتك أي حاجة زي:
            </p>
            <div className="flex flex-wrap justify-center gap-2 max-w-md mx-auto">
              {[
                "«يا عتيقو إيه تقرير النهارده؟»",
                "«صرفت كام الشهر ده في المحل؟»",
                "«معايا كام في المحافظ؟»",
                "«الحاج سعيد عليه كام؟»",
                "«سجل 50 جنيه قهوة كاش»",
              ].map((sample) => (
                <span
                  key={sample}
                  className="px-3 py-1.5 rounded-xl text-[12px] font-medium bg-surface border border-border text-ink-muted"
                >
                  {sample}
                </span>
              ))}
            </div>
          </div>
        )}

        {feed.map((entry) => {
          if (entry.role === "system" && entry.summaryCard) {
            return (
              <div
                key={entry.id}
                className="p-3.5 rounded-2xl bg-surface border border-brand/25 shadow-[0_2px_10px_rgba(22,66,60,0.06)] space-y-3"
              >
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-sm font-bold text-ink">{entry.summaryCard.title}</p>
                  <span className="text-[12px] font-semibold text-brand shrink-0">
                    {entry.summaryCard.periodLabel}
                  </span>
                </div>

                <div className="grid grid-cols-3 divide-x divide-x-reverse divide-border/80 text-center">
                  <div className="px-1.5">
                    <p className="text-[12px] text-ink-muted">إيرادات</p>
                    <p className="text-base sm:text-lg font-extrabold text-income ateqo-num mt-0.5">
                      {formatCurrency(entry.summaryCard.income)}
                    </p>
                  </div>
                  <div className="px-1.5">
                    <p className="text-[12px] text-ink-muted">مصروفات</p>
                    <p className="text-base sm:text-lg font-extrabold text-expense ateqo-num mt-0.5">
                      {formatCurrency(entry.summaryCard.expense)}
                    </p>
                  </div>
                  <div className="px-1.5">
                    <p className="text-[12px] text-ink-muted">الصافي</p>
                    <p
                      className={`text-base sm:text-lg font-extrabold ateqo-num mt-0.5 ${
                        entry.summaryCard.net < 0 ? "text-expense" : "text-brand"
                      }`}
                    >
                      {formatCurrency(entry.summaryCard.net, {
                        showSign: entry.summaryCard.net !== 0,
                      })}
                    </p>
                  </div>
                </div>

                {entry.summaryCard.highlights.length > 0 && (
                  <ul className="space-y-1 pt-2 border-t border-border/80">
                    {entry.summaryCard.highlights.map((h, i) => (
                      <li
                        key={i}
                        className="text-[12px] text-ink-muted flex items-start gap-2"
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-brand shrink-0 mt-1.5" />
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            );
          }

          if (entry.role === "user") {
            return (
              <div key={entry.id} className="flex justify-start">
                <div className="max-w-[85%] px-4 py-2.5 rounded-2xl rounded-tr-sm bg-brand text-[#FAF9F5] space-y-1">
                  <p className="text-[14px] font-medium leading-relaxed">{entry.text}</p>
                  <p className="text-[11px] text-[#FAF9F5]/70 tabular-nums">
                    {entry.isFinal ? formatTime(entry.createdAt) : "جاري الاستماع..."}
                  </p>
                </div>
              </div>
            );
          }

          return (
            <div key={entry.id} className="flex justify-end">
              <div className="max-w-[90%] px-4 py-3 rounded-2xl rounded-tl-sm bg-surface border border-border shadow-[0_2px_8px_rgba(26,25,22,0.04)] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[12px] font-bold text-brand">
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>عتيقو (رد صوتي)</span>
                  </span>
                  <span className="text-[11px] text-ink-subtle tabular-nums">
                    {entry.isFinal ? formatTime(entry.createdAt) : "يتحدث..."}
                  </span>
                </div>
                <p className="text-[14px] text-ink leading-relaxed">{entry.text}</p>
                {entry.actionNotice && (
                  <div className="pt-2 border-t border-border flex items-center gap-1.5 text-[12px] font-semibold text-income">
                    <Check className="w-3.5 h-3.5" />
                    <span>{entry.actionNotice}</span>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {toolStatus && (
          <div className="flex justify-end">
            <div className="px-3.5 py-2 rounded-xl bg-brand-soft text-brand inline-flex items-center gap-2 text-[13px] font-semibold">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>{toolStatus}</span>
            </div>
          </div>
        )}

        <div ref={feedEndRef} />
      </div>

      {/* Bottom Call Controls */}
      <div className="p-3.5 bg-surface border-t border-border shrink-0">
        {!isSessionActive ? (
          <button
            type="button"
            disabled={!supported}
            onClick={startCall}
            className="w-full py-3.5 px-5 rounded-2xl text-[15px] font-bold bg-brand hover:bg-brand-hover text-[#FAF9F5] shadow-[0_8px_20px_rgba(22,66,60,0.22)] flex items-center justify-center gap-2.5 ateqo-transition active:scale-[0.98] cursor-pointer disabled:opacity-50"
          >
            <PhoneCall className="w-5 h-5" />
            <span>
              {supported
                ? "ابدأ المكالمة الصوتية مع عتيقو"
                : "المتصفح لا يدعم الصوت المباشر"}
            </span>
          </button>
        ) : (
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? "إلغاء كتم المايك" : "كتم المايك"}
              className={`flex-1 py-3 px-4 rounded-2xl text-sm font-bold flex items-center justify-center gap-2 border ateqo-transition cursor-pointer ${
                muted
                  ? "bg-accent-soft text-accent border-accent/30"
                  : "bg-surface-muted hover:bg-border/60 text-ink border-border"
              }`}
            >
              {muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              <span>{muted ? "تشغيل المايك" : "كتم المايك"}</span>
            </button>

            {status === "speaking" && (
              <button
                type="button"
                onClick={handleInterrupt}
                aria-label="إيقاف الصوت"
                title="إيقاف كلام عتيقو"
                className="py-3 px-4 rounded-2xl text-sm font-bold bg-accent-soft hover:bg-accent/20 text-accent border border-accent/30 flex items-center justify-center gap-1.5 ateqo-transition cursor-pointer"
              >
                <VolumeX className="w-4 h-4" />
                <span>اسكت</span>
              </button>
            )}

            <button
              type="button"
              onClick={endCall}
              aria-label="إنهاء المكالمة"
              className="flex-1 py-3 px-4 rounded-2xl text-sm font-bold bg-expense hover:bg-[#A62E3A] text-white flex items-center justify-center gap-2 ateqo-transition active:scale-[0.98] cursor-pointer"
            >
              <PhoneOff className="w-4 h-4" />
              <span>إنهاء المكالمة</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export default AteqoLiveVoicePanel;
