import { useEffect, useState } from "react";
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

  const handleSelectWorkspace = (id: string) => {
    if (id === activeWorkspaceId) return;
    ateqoRepo.setActiveWorkspace(id).catch(() => {
      // ignore transient IndexedDB errors
    });
  };

  const isSettingsActive = activeTab === "settings";

  return (
    <header className="sticky top-0 z-30 bg-canvas/92 backdrop-blur-md border-b border-border/80">
      <div className="max-w-2xl mx-auto px-4 pt-3 pb-2.5">
        {/* Compact Brand & Actions Row */}
        <div className="flex items-center justify-between gap-3 mb-2.5">
          <div className="flex items-center gap-2.5 min-w-0 group">
            <div className="w-9 h-9 rounded-xl bg-brand text-[#FAF9F5] flex items-center justify-center shadow-[0_4px_12px_rgba(22,66,60,0.18)] shrink-0">
              <AteqoEmblemIcon size={20} className="w-5 h-5" />
            </div>
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[22px] font-bold tracking-tight text-ink leading-none">
                عتيقو
              </span>
              {isOfflineFallback && (
                <span
                  title="الوضع المحلي (يعمل بدون اتصال)"
                  aria-label="الوضع المحلي يعمل بدون اتصال"
                  className="inline-flex items-center justify-center text-ink-subtle"
                >
                  <WifiOff className="w-4 h-4" />
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenChat}
              aria-label="اسأل عتيقو"
              className="group inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-[13px] font-semibold bg-brand-soft text-brand hover:bg-brand hover:text-white active:scale-[0.97] ateqo-transition cursor-pointer shrink-0"
            >
              <AnimChatSparkIcon size={16} className="w-4 h-4" />
              <span>اسأل عتيقو</span>
            </button>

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

        {/* Connected Workspace Segmented Control */}
        <div
          role="tablist"
          aria-label="مساحات العمل"
          className="flex items-center gap-0.5 p-1 rounded-xl bg-surface-muted overflow-x-auto no-scrollbar"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeWorkspaceId === "all"}
            onClick={() => handleSelectWorkspace("all")}
            className={`flex-1 min-w-fit px-3 py-1.5 rounded-lg text-[13px] whitespace-nowrap ateqo-transition cursor-pointer ${
              activeWorkspaceId === "all"
                ? "bg-surface text-ink font-semibold shadow-xs"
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
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => handleSelectWorkspace(ws.id)}
                className={`flex-1 min-w-fit px-3 py-1.5 rounded-lg text-[13px] whitespace-nowrap ateqo-transition cursor-pointer ${
                  isActive
                    ? "bg-surface text-ink font-semibold shadow-xs"
                    : "text-ink-muted font-medium hover:text-ink"
                }`}
              >
                {ws.name}
              </button>
            );
          })}
        </div>
      </div>
    </header>
  );
}
