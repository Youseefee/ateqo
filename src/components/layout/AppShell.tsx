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

  return (
    <div
      dir="rtl"
      className="relative min-h-dvh bg-canvas text-ink flex flex-col selection:bg-brand/15 selection:text-brand overflow-x-clip"
    >
      {/* Subtle Ambient Floating Motion Backdrop */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div className="absolute -top-24 -right-24 w-72 h-72 rounded-full bg-brand/10 dark:bg-brand/18 blur-3xl animate-ateqo-float" />
        <div className="absolute top-1/3 -left-28 w-80 h-80 rounded-full bg-accent/10 dark:bg-accent/12 blur-3xl animate-ateqo-float-reverse" />
        <div className="absolute bottom-20 right-1/4 w-64 h-64 rounded-full bg-transfer/8 dark:bg-transfer/12 blur-3xl animate-ateqo-float" />
      </div>

      <TopHeader
        workspaces={workspaces}
        activeWorkspaceId={activeWorkspaceId}
        activeTab={activeTab}
        onOpenManualEntry={onOpenManualEntry}
        onOpenChat={onOpenChat}
        onOpenSettings={() => onSelectTab("settings")}
      />

      <main className="relative z-10 flex-1 w-full max-w-2xl mx-auto px-3.5 sm:px-4 pt-4 sm:pt-5 pb-[calc(6.75rem+var(--ateqo-safe-bottom))] animate-ateqo-fade-up">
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
