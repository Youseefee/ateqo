import { useEffect, useRef, useState } from "react";
import { Moon, Sun, WifiOff } from "lucide-react";
import type { Workspace } from "@shared/types";
import {
  AnimChatSparkIcon,
  AnimPlusIcon,
  AnimSettingsIcon,
  AteqoEmblemIcon,
} from "@/components/ui/AnimatedIcons";
import { ateqoRepo } from "@/db/repository";
import { useTheme } from "@/hooks/useTheme";
import { checkApiHealth } from "@/services/aiClient";
import type { AteqoTab } from "./BottomNav";

export interface TopHeaderProps {
  workspaces: Workspace[];
  activeWorkspaceId: string;
  activeTab: AteqoTab;
  onOpenManualEntry: () => void;
  onOpenChat: () => void;
  onOpenSettings: () => void;
}

export function TopHeader({
  workspaces,
  activeWorkspaceId,
  activeTab,
  onOpenManualEntry,
  onOpenChat,
  onOpenSettings,
}: TopHeaderProps) {
  const [isOfflineFallback, setIsOfflineFallback] = useState(false);
  const { isDark, toggleTheme } = useTheme();
  const activeTabBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    let active = true;
    checkApiHealth({ timeoutMs: 4500 })
      .then((res) => {
        if (!active) return;
        setIsOfflineFallback(!(res.ok && res.ai?.configured));
      })
      .catch(() => {
        if (active) setIsOfflineFallback(true);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    activeTabBtnRef.current?.scrollIntoView({
      behavior: "smooth",
      inline: "center",
      block: "nearest",
    });
  }, [activeWorkspaceId]);

  const handleSelectWorkspace = (id: string) => {
    if (id === activeWorkspaceId) return;
    ateqoRepo.setActiveWorkspace(id).catch(() => {
      // ignore transient IndexedDB errors
    });
  };

  const isSettingsActive = activeTab === "settings";

  return (
    <header className="sticky top-0 z-30 bg-canvas/94 backdrop-blur-md border-b border-border/80 safe-top">
      <div className="max-w-2xl mx-auto px-3.5 sm:px-4 pt-1 pb-2.5">
        {/* Compact Brand & Actions Row */}
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-2 min-w-0 group">
            <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-brand text-[#FAF9F5] flex items-center justify-center shadow-[0_4px_12px_rgba(22,66,60,0.18)] shrink-0">
              <AteqoEmblemIcon size={19} className="w-[19px] h-[19px]" />
            </div>
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[19px] sm:text-[22px] font-bold tracking-tight text-ink leading-none truncate">
                عتيقو
              </span>
              {isOfflineFallback && (
                <span
                  title="الوضع المحلي (يعمل بدون اتصال)"
                  aria-label="الوضع المحلي يعمل بدون اتصال"
                  className="inline-flex items-center justify-center text-ink-subtle shrink-0"
                >
                  <WifiOff className="w-3.5 h-3.5" />
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenChat}
              aria-label="اسأل عتيقو"
              className="group inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-full text-[12px] sm:text-[13px] font-semibold bg-brand-soft text-brand hover:bg-brand hover:text-white active:scale-[0.97] ateqo-transition cursor-pointer shrink-0 whitespace-nowrap"
            >
              <AnimChatSparkIcon size={15} className="w-4 h-4 shrink-0" />
              <span>اسأل عتيقو</span>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? "التبديل للوضع النهاري" : "التبديل للوضع الليلي"}
              title={isDark ? "الوضع النهاري" : "الوضع الليلي (دارك مود)"}
              className="group inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-surface border border-border text-ink-muted hover:text-accent hover:border-border-strong hover:bg-surface-muted active:scale-95 ateqo-transition cursor-pointer shrink-0"
            >
              {isDark ? <Sun className="w-[17px] h-[17px] text-accent" /> : <Moon className="w-[17px] h-[17px]" />}
            </button>

            <button
              type="button"
              onClick={onOpenManualEntry}
              aria-label="إضافة معاملة يدوية"
              title="تسجيل يدوي"
              className="group inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-surface border border-border text-ink hover:border-border-strong hover:bg-surface-muted active:scale-95 ateqo-transition cursor-pointer shrink-0"
            >
              <AnimPlusIcon size={17} className="w-[17px] h-[17px]" />
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="الإعدادات"
              aria-current={isSettingsActive ? "page" : undefined}
              title="الإعدادات"
              className={`group inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-xl border active:scale-95 ateqo-transition cursor-pointer shrink-0 ${
                isSettingsActive
                  ? "bg-brand text-white border-brand shadow-[0_4px_12px_rgba(22,66,60,0.2)]"
                  : "bg-surface text-ink-muted border-border hover:text-ink hover:border-border-strong hover:bg-surface-muted"
              }`}
            >
              <AnimSettingsIcon
                size={17}
                active={isSettingsActive}
                className="w-[17px] h-[17px]"
              />
            </button>
          </div>
        </div>

        {/* Connected Workspace Segmented Control (scrollable, zero-clipping on narrow phones) */}
        <div
          role="tablist"
          aria-label="مساحات العمل"
          className="flex items-center gap-1 p-1 rounded-xl bg-surface-muted overflow-x-auto no-scrollbar scroll-smooth"
        >
          <button
            ref={activeWorkspaceId === "all" ? activeTabBtnRef : undefined}
            type="button"
            role="tab"
            aria-selected={activeWorkspaceId === "all"}
            onClick={() => handleSelectWorkspace("all")}
            className={`shrink-0 px-3 py-1.5 rounded-lg text-[12px] sm:text-[13px] whitespace-nowrap ateqo-transition cursor-pointer ${
              activeWorkspaceId === "all"
                ? "bg-surface text-ink font-bold shadow-xs"
                : "text-ink-muted font-medium hover:text-ink"
            }`}
          >
            الكل
          </button>

          {workspaces.map((ws) => {
            const isActive = activeWorkspaceId === ws.id;
            return (
              <button
                key={ws.id}
                ref={isActive ? activeTabBtnRef : undefined}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => handleSelectWorkspace(ws.id)}
                className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[12px] sm:text-[13px] whitespace-nowrap ateqo-transition cursor-pointer ${
                  isActive
                    ? "bg-surface text-ink font-bold shadow-xs"
                    : "text-ink-muted font-medium hover:text-ink"
                }`}
              >
                <span
                  aria-hidden="true"
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: ws.color }}
                />
                <span>{ws.name}</span>
              </button>
            );
          })}
        </div>
      </div>
    </header>
  );
}
