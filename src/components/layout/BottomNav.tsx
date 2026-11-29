import type { ComponentType } from "react";
import {
  AnimBudgetIcon,
  AnimChatSparkIcon,
  AnimHomeIcon,
  AnimLedgerIcon,
  AnimReportsIcon,
  type AnimatedIconProps,
} from "@/components/ui/AnimatedIcons";

export type AteqoTab =
  | "home"
  | "ledger"
  | "assistant"
  | "planning"
  | "reports"
  | "settings";

export interface BottomNavProps {
  activeTab: AteqoTab;
  onSelectTab: (tab: AteqoTab) => void;
  hidden?: boolean;
}

interface NavTabItem {
  id: Exclude<AteqoTab, "settings" | "assistant">;
  label: string;
  Icon: ComponentType<AnimatedIconProps>;
}

const RIGHT_TABS: NavTabItem[] = [
  { id: "home", label: "الرئيسية", Icon: AnimHomeIcon },
  { id: "ledger", label: "السجل", Icon: AnimLedgerIcon },
];

const LEFT_TABS: NavTabItem[] = [
  { id: "planning", label: "الميزانية", Icon: AnimBudgetIcon },
  { id: "reports", label: "التقارير", Icon: AnimReportsIcon },
];

export function BottomNav({
  activeTab,
  onSelectTab,
  hidden = false,
}: BottomNavProps) {
  if (hidden) return null;

  const isBotActive = activeTab === "assistant";

  const renderTab = ({ id, label, Icon }: NavTabItem) => {
    const isActive = activeTab === id;
    return (
      <button
        key={id}
        type="button"
        onClick={() => onSelectTab(id)}
        aria-current={isActive ? "page" : undefined}
        className={`group relative flex flex-col items-center justify-center gap-1 py-1.5 rounded-2xl ateqo-transition cursor-pointer active:scale-95 ${
          isActive ? "text-brand" : "text-ink-muted hover:text-ink"
        }`}
      >
        {isActive && (
          <span
            aria-hidden="true"
            className="absolute -top-1.5 w-6 h-0.5 rounded-full bg-brand"
          />
        )}
        <Icon
          size={21}
          active={isActive}
          className="w-[21px] h-[21px]"
        />
        <span
          className={`text-[11px] sm:text-[12px] leading-none whitespace-nowrap ${
            isActive ? "font-bold text-brand" : "font-medium"
          }`}
        >
          {label}
        </span>
      </button>
    );
  };

  return (
    <nav
      aria-label="التنقل الرئيسي"
      className="fixed bottom-0 inset-x-0 z-40 bg-surface/95 backdrop-blur-lg border-t border-border safe-bottom"
    >
      <div className="max-w-2xl mx-auto px-2 pt-1.5 pb-1 grid grid-cols-5 items-end gap-1">
        {RIGHT_TABS.map(renderTab)}

        {/* Dedicated Center Ateqo Bot Tab */}
        <button
          type="button"
          onClick={() => onSelectTab("assistant")}
          aria-current={isBotActive ? "page" : undefined}
          aria-label="مساعد عتيقو الذكي"
          className="group relative flex flex-col items-center justify-center gap-1 pb-1 cursor-pointer active:scale-95"
        >
          <span
            className={`w-[52px] h-[52px] -mt-5 rounded-full flex items-center justify-center ring-4 ring-canvas ateqo-transition ${
              isBotActive
                ? "bg-gradient-to-br from-[#147A5E] to-[#1C9B77] text-white shadow-[0_8px_24px_rgba(20,122,94,0.42)] scale-[1.05]"
                : "bg-brand hover:bg-brand-hover text-[#FAF9F5] animate-ateqo-aura group-hover:scale-[1.04]"
            }`}
          >
            <AnimChatSparkIcon size={23} active={isBotActive} className="w-[23px] h-[23px]" />
          </span>
          <span
            className={`text-[11px] sm:text-[12px] leading-none whitespace-nowrap ${
              isBotActive ? "font-bold text-brand" : "font-semibold text-ink-muted group-hover:text-brand"
            }`}
          >
            مساعد عتيقو
          </span>
        </button>

        {LEFT_TABS.map(renderTab)}
      </div>
    </nav>
  );
}
