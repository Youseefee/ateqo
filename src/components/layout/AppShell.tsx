import { useEffect, useState, type ReactNode } from "react";
import type { Workspace } from "@shared/types";
import { BottomNav, type AteqoTab } from "./BottomNav";
import { ToastHost, type ToastItem } from "./ToastHost";
import { TopHeader } from "./TopHeader";

export interface AppShellProps {
  workspaces: Workspace[];
  activeWorkspaceId: string;
  activeTab: AteqoTab;
  onSelectTab: (tab: AteqoTab) => void;
  onOpenManualEntry: () => void;
  onOpenChat: () => void;
  toasts: ToastItem[];
  onDismissToast: (id: string) => void;
  onKeyboardChange?: (isOpen: boolean) => void;
  children: ReactNode;
}

export function AppShell({
  workspaces,
  activeWorkspaceId,
  activeTab,
  onSelectTab,
  onOpenManualEntry,
  onOpenChat,
  toasts,
  onDismissToast,
  onKeyboardChange,
  children,
}: AppShellProps) {
  const [keyboardPinned, setKeyboardPinned] = useState(false);

  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;

    const updateKeyboardState = () => {
      const heightDiff = window.innerHeight - vv.height;
      const activeEl = document.activeElement;
      const isTextFocused =
        activeEl instanceof HTMLInputElement ||
        activeEl instanceof HTMLTextAreaElement;
      const isOpen = heightDiff > 120 && isTextFocused;
      setKeyboardPinned(isOpen);
      onKeyboardChange?.(isOpen);
    };

    vv.addEventListener("resize", updateKeyboardState);
    vv.addEventListener("scroll", updateKeyboardState);
    window.addEventListener("focusin", updateKeyboardState);
    window.addEventListener("focusout", updateKeyboardState);

    return () => {
      vv.removeEventListener("resize", updateKeyboardState);
      vv.removeEventListener("scroll", updateKeyboardState);
      window.removeEventListener("focusin", updateKeyboardState);
      window.removeEventListener("focusout", updateKeyboardState);
    };
  }, [onKeyboardChange]);

  const isFullScreenBot = activeTab === "assistant";

  return (
    <div
      dir="rtl"
      className={
        isFullScreenBot
          ? "relative h-dvh overflow-hidden bg-canvas text-ink flex flex-col selection:bg-brand/15 selection:text-brand"
          : "relative min-h-dvh bg-canvas text-ink flex flex-col selection:bg-brand/15 selection:text-brand overflow-x-clip"
      }
    >
      {/* Global Ambient Diagonal Metallic Sheen Backdrop */}
      <div
        aria-hidden="true"
        className="ateqo-bg-sheen pointer-events-none fixed inset-0 z-0 overflow-hidden"
      />

      {!isFullScreenBot && (
        <TopHeader
          workspaces={workspaces}
          activeWorkspaceId={activeWorkspaceId}
          activeTab={activeTab}
          onOpenManualEntry={onOpenManualEntry}
          onOpenChat={onOpenChat}
          onOpenSettings={() => onSelectTab("settings")}
        />
      )}

      <main
        className={
          isFullScreenBot
            ? `relative z-10 flex-1 min-h-0 w-full max-w-2xl mx-auto flex flex-col pt-[var(--ateqo-safe-top)] ${
                keyboardPinned
                  ? "pb-0"
                  : "pb-[calc(5.25rem+var(--ateqo-safe-bottom))]"
              }`
            : "relative z-10 flex-1 w-full max-w-2xl mx-auto px-3.5 sm:px-4 pt-3.5 sm:pt-4 pb-[calc(6.5rem+var(--ateqo-safe-bottom))]"
        }
      >
        {children}
      </main>

      <ToastHost
        toasts={toasts}
        onDismiss={onDismissToast}
        elevated={!keyboardPinned}
      />

      <BottomNav
        activeTab={activeTab}
        onSelectTab={onSelectTab}
        hidden={keyboardPinned}
      />
    </div>
  );
}
