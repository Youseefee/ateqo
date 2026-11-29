import { useEffect, useRef, useState } from "react";
import { Moon, Sun, WifiOff } from "lucide-react";
import type { Workspace } from "@shared/types";
import {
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
    <header className="sticky top-0 z-30 bg-canvas/95 backdrop-blur-md border-b border-border/80 safe-top">
      <div className="max-w-2xl mx-auto px-3.5 sm:px-4 pb-2.5">
        {/* Clean Brand & Actions Row (zero truncation on any phone width) */}
        <div className="flex items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-brand text-[#FAF9F5] flex items-center justify-center shadow-[0_4px_12px_rgba(22,66,60,0.18)] shrink-0">
              <AteqoEmblemIcon size={20} className="w-5 h-5" />
            </div>
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[21px] font-extrabold tracking-tight text-ink leading-none whitespace-nowrap">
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
              onClick={toggleTheme}
              aria-label={isDark ? "التبديل للوضع النهاري" : "التبديل للوضع الليلي"}
              title={isDark ? "الوضع النهاري" : "الوضع الليلي (دارك مود)"}
              className="group inline-flex items-center justify-center w-9 h-9 rounded-xl bg-surface border border-border text-ink-muted hover:text-accent hover:border-border-strong hover:bg-surface-muted active:scale-95 ateqo-transition cursor-pointer shrink-0"
            >
              {isDark ? <Sun className="w-[18px] h-[18px] text-accent" /> : <Moon className="w-[18px] h-[18px]" />}
            </button>

            <button
              type="button"
              onClick={onOpenManualEntry}
              aria-label="إضافة معاملة يدوية"
              title="تسجيل يدوي"
              className="group inline-flex items-center justify-center w-9 h-9 rounded-xl bg-surface border border-border text-ink hover:border-border-strong hover:bg-surface-muted active:scale-95 ateqo-transition cursor-pointer shrink-0"
            >
              <AnimPlusIcon size={18} className="w-[18px] h-[18px]" />
            </button>

            <button
              type="button"
              onClick={onOpenSettings}
              aria-label="الإعدادات"
              aria-current={isSettingsActive ? "page" : undefined}
              title="الإعدادات"
              className={`group inline-flex items-center justify-center w-9 h-9 rounded-xl border active:scale-95 ateqo-transition cursor-pointer shrink-0 ${
                isSettingsActive
                  ? "bg-brand text-white border-brand shadow-[0_4px_12px_rgba(22,66,60,0.2)]"
                  : "bg-surface text-ink-muted border-border hover:text-ink hover:border-border-strong hover:bg-surface-muted"
              }`}
            >
              <AnimSettingsIcon
                size={18}
                active={isSettingsActive}
                className="w-[18px] h-[18px]"
              />
            </button>
          </div>
        </div>

        {/* Connected Workspace Segmented Control (scrollable, crisp pills) */}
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
            className={`shrink-0 px-2.5 py-1.5 rounded-lg text-[12px] sm:text-[13px] whitespace-nowrap ateqo-transition cursor-pointer ${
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
                className={`shrink-0 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[12px] sm:text-[13px] whitespace-nowrap ateqo-transition cursor-pointer ${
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
