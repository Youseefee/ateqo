export interface AnimatedIconProps {
  className?: string;
  active?: boolean;
  animated?: boolean;
  size?: number;
}

const SVG_BASE = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.9,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true as const,
};

const ICON_EASE =
  "[transform-box:fill-box] transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]";

export function AteqoEmblemIcon({
  className = "w-5 h-5",
  active = false,
  animated = false,
  size = 20,
}: AnimatedIconProps) {
  const isEngaged = active || animated;
  return (
    <svg
      {...SVG_BASE}
      width={size}
      height={size}
      className={`${className} overflow-visible`}
    >
      {/* Outer ledger frame */}
      <rect
        x="3.25"
        y="3.25"
        width="17.5"
        height="17.5"
        rx="5"
        className={`${ICON_EASE} origin-center ${
          isEngaged ? "scale-[1.03]" : "group-hover:scale-[1.03]"
        }`}
      />
      {/* Warm geometric Arabic coin / ledger inner ring */}
      <circle
        cx="12"
        cy="12"
        r="4.5"
        className={`${ICON_EASE} origin-center ${
          isEngaged
            ? "rotate-12 scale-105"
            : "group-hover:rotate-12 group-hover:scale-105"
        }`}
      />
      {/* Stylized coin-notch / ledger mark inside */}
      <path
        d="M13.5 9.8c-1.8-.3-3.1.8-3.1 2.2 0 1.3 1.1 2.2 2.9 2.2M10.2 12h3.8"
        className={`${ICON_EASE} origin-center ${
          isEngaged ? "-translate-x-0.5" : "group-hover:-translate-x-0.5"
        }`}
      />
    </svg>
  );
}

export function AnimHomeIcon({
  className = "w-5 h-5",
  active = false,
  animated = false,
  size = 20,
}: AnimatedIconProps) {
  const isEngaged = active || animated;
  return (
    <svg
      {...SVG_BASE}
      width={size}
      height={size}
      className={`${className} overflow-visible`}
    >
      {/* Roof lifts gently */}
      <path
        d="M3 10.75L12 3.5l9 7.25"
        className={`${ICON_EASE} ${
          isEngaged ? "-translate-y-[1.5px]" : "group-hover:-translate-y-[1.5px]"
        }`}
      />
      {/* Walls */}
      <path d="M5.25 9.75V19a1.5 1.5 0 0 0 1.5 1.5h10.5a1.5 1.5 0 0 0 1.5-1.5V9.75" />
      {/* Door */}
      <path
        d="M9.75 20.5v-5.25a1.5 1.5 0 0 1 1.5-1.5h1.5a1.5 1.5 0 0 1 1.5 1.5v5.25"
        className={`${ICON_EASE} origin-bottom ${
          isEngaged ? "scale-y-105" : "group-hover:scale-y-105"
        }`}
      />
    </svg>
  );
}

export function AnimLedgerIcon({
  className = "w-5 h-5",
  active = false,
  animated = false,
  size = 20,
}: AnimatedIconProps) {
  const isEngaged = active || animated;
  return (
    <svg
      {...SVG_BASE}
      width={size}
      height={size}
      className={`${className} overflow-visible`}
    >
      {/* Ledger book body */}
      <rect x="4" y="3.5" width="16" height="17" rx="2.5" />
      <path d="M8 3.5v17" />
      {/* Animated ledger lines */}
      <path
        d="M11 8.5h5.5"
        className={`${ICON_EASE} origin-right ${
          isEngaged ? "translate-x-[1px] opacity-100" : "group-hover:translate-x-[1px]"
        }`}
      />
      <path
        d="M11 12.25h5.5"
        className={`${ICON_EASE} delay-50 origin-right ${
          isEngaged ? "-translate-x-[1px] opacity-100" : "group-hover:-translate-x-[1px]"
        }`}
      />
      <path
        d="M11 16h3.75"
        className={`${ICON_EASE} delay-75 origin-right ${
          isEngaged ? "scale-x-110" : "group-hover:scale-x-110"
        }`}
      />
    </svg>
  );
}

export function AnimMicIcon({
  className = "w-5 h-5",
  active = false,
  animated = false,
  size = 20,
}: AnimatedIconProps) {
  const isEngaged = active || animated;
  return (
    <svg
      {...SVG_BASE}
      width={size}
      height={size}
      className={`${className} overflow-visible`}
    >
      {/* Mic capsule */}
      <rect
        x="9"
        y="3.5"
        width="6"
        height="10"
        rx="3"
        className={`${ICON_EASE} origin-center ${
          isEngaged ? "scale-[1.04]" : "group-hover:scale-[1.04]"
        }`}
      />
      {/* Stand arc & stem */}
      <path d="M6.5 11.25a5.5 5.5 0 0 0 11 0" />
      <path d="M12 16.75v3.75" />
      <path d="M9 20.5h6" />
      {/* Radiating sound wave arcs */}
      <path
        d="M4.2 8.2a6.4 6.4 0 0 0 0 5.6"
        className={`${ICON_EASE} ${
          isEngaged
            ? "animate-ateqo-wave opacity-100"
            : "opacity-0 group-hover:opacity-85 group-hover:-translate-x-0.5"
        }`}
      />
      <path
        d="M19.8 8.2a6.4 6.4 0 0 1 0 5.6"
        className={`${ICON_EASE} ${
          isEngaged
            ? "animate-ateqo-wave opacity-100"
            : "opacity-0 group-hover:opacity-85 group-hover:translate-x-0.5"
        }`}
      />
    </svg>
  );
}

export function AnimBudgetIcon({
  className = "w-5 h-5",
  active = false,
  animated = false,
  size = 20,
}: AnimatedIconProps) {
  const isEngaged = active || animated;
  return (
    <svg
      {...SVG_BASE}
      width={size}
      height={size}
      className={`${className} overflow-visible`}
    >
      {/* Main pie body */}
      <path d="M20.5 13.2A8.5 8.5 0 1 1 10.8 3.5V12h9.7z" />
      {/* Pop-out slice */}
      <path
        d="M13.5 3.6a8.2 8.2 0 0 1 6.9 6.9h-6.9V3.6z"
        className={`${ICON_EASE} ${
          isEngaged
            ? "translate-x-[1.6px] -translate-y-[1.6px]"
            : "group-hover:translate-x-[1.6px] group-hover:-translate-y-[1.6px]"
        }`}
      />
    </svg>
  );
}

export function AnimReportsIcon({
  className = "w-5 h-5",
  active = false,
  animated = false,
  size = 20,
}: AnimatedIconProps) {
  const isEngaged = active || animated;
  return (
    <svg
      {...SVG_BASE}
      width={size}
      height={size}
      className={`${className} overflow-visible`}
    >
      {/* Baseline */}
      <path d="M3.5 20h17" />
      {/* 3 bars with staggered rise */}
      <rect
        x="5.25"
        y="12.5"
        width="3.2"
        height="7.5"
        rx="1.2"
        className={`${ICON_EASE} origin-bottom ${
          isEngaged ? "animate-ateqo-bar" : "group-hover:scale-y-110"
        }`}
      />
      <rect
        x="10.4"
        y="7"
        width="3.2"
        height="13"
        rx="1.2"
        style={isEngaged ? { animationDelay: "55ms" } : undefined}
        className={`${ICON_EASE} origin-bottom delay-50 ${
          isEngaged ? "animate-ateqo-bar" : "group-hover:scale-y-110"
        }`}
      />
      <rect
        x="15.55"
        y="10"
        width="3.2"
        height="10"
        rx="1.2"
        style={isEngaged ? { animationDelay: "110ms" } : undefined}
        className={`${ICON_EASE} origin-bottom delay-100 ${
          isEngaged ? "animate-ateqo-bar" : "group-hover:scale-y-110"
        }`}
      />
    </svg>
  );
}

export function AnimSettingsIcon({
  className = "w-5 h-5",
  active = false,
  animated = false,
  size = 20,
}: AnimatedIconProps) {
  const isEngaged = active || animated;
  return (
    <svg
      {...SVG_BASE}
      width={size}
      height={size}
      className={`${className} overflow-visible`}
    >
      <g
        className={`${ICON_EASE} origin-center ${
          isEngaged ? "rotate-[60deg]" : "group-hover:rotate-[60deg]"
        }`}
      >
        <circle cx="12" cy="12" r="3.1" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
      </g>
    </svg>
  );
}

export function AnimChatSparkIcon({
  className = "w-5 h-5",
  active = false,
  animated = false,
  size = 20,
}: AnimatedIconProps) {
  const isEngaged = active || animated;
  return (
    <svg
      {...SVG_BASE}
      width={size}
      height={size}
      className={`${className} overflow-visible`}
    >
      {/* Speech bubble */}
      <path d="M12.5 4.25H7.25A3.75 3.75 0 0 0 3.5 8v5.25A3.75 3.75 0 0 0 7.25 17H8l3 3 3-3h2.75A3.75 3.75 0 0 0 20.5 13.25V12" />
      {/* Primary sparkle */}
      <path
        d="M17.5 3.25v3.5M15.75 5h3.5"
        className={`${ICON_EASE} origin-center ${
          isEngaged
            ? "animate-ateqo-sparkle"
            : "group-hover:scale-125 group-hover:rotate-12"
        }`}
      />
      {/* Secondary sparkle */}
      <path
        d="M11.2 10.4h.01M14.2 10.4h.01"
        strokeWidth={2.4}
        className={`${ICON_EASE} ${
          isEngaged ? "opacity-100" : "group-hover:scale-110"
        }`}
      />
      <path
        d="M8.2 10.4h.01"
        strokeWidth={2.4}
        className={`${ICON_EASE} ${
          isEngaged ? "opacity-100" : "group-hover:scale-110"
        }`}
      />
    </svg>
  );
}

export function AnimWalletIcon({
  className = "w-5 h-5",
  active = false,
  animated = false,
  size = 20,
}: AnimatedIconProps) {
  const isEngaged = active || animated;
  return (
    <svg
      {...SVG_BASE}
      width={size}
      height={size}
      className={`${className} overflow-visible`}
    >
      {/* Top flap */}
      <path
        d="M5.5 7.25V6a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1.25"
        className={`${ICON_EASE} ${
          isEngaged ? "-translate-y-[1.2px]" : "group-hover:-translate-y-[1.2px]"
        }`}
      />
      {/* Wallet body */}
      <rect x="3.5" y="7.25" width="17" height="12.5" rx="2.75" />
      {/* Clasp pocket & coin dot */}
      <path d="M15.25 11.75h5.25v3.5h-5.25a1.75 1.75 0 0 1 0-3.5z" />
      <circle
        cx="16"
        cy="13.5"
        r="0.7"
        fill="currentColor"
        stroke="none"
        className={`${ICON_EASE} ${
          isEngaged ? "translate-x-[1px]" : "group-hover:translate-x-[1px]"
        }`}
      />
    </svg>
  );
}

export function AnimTransferIcon({
  className = "w-5 h-5",
  active = false,
  animated = false,
  size = 20,
}: AnimatedIconProps) {
  const isEngaged = active || animated;
  return (
    <svg
      {...SVG_BASE}
      width={size}
      height={size}
      className={`${className} overflow-visible`}
    >
      {/* Top arrow slides right */}
      <g
        className={`${ICON_EASE} ${
          isEngaged ? "translate-x-[2px]" : "group-hover:translate-x-[2px]"
        }`}
      >
        <path d="M4.5 8.5h14.5" />
        <path d="M15 4.75L19 8.5l-4 3.75" />
      </g>
      {/* Bottom arrow slides left */}
      <g
        className={`${ICON_EASE} ${
          isEngaged ? "-translate-x-[2px]" : "group-hover:-translate-x-[2px]"
        }`}
      >
        <path d="M19.5 15.5H5" />
        <path d="M9 11.75L5 15.5l4 3.75" />
      </g>
    </svg>
  );
}

export function AnimIncomeIcon({
  className = "w-5 h-5",
  active = false,
  animated = false,
  size = 20,
}: AnimatedIconProps) {
  const isEngaged = active || animated;
  return (
    <svg
      {...SVG_BASE}
      width={size}
      height={size}
      className={`${className} overflow-visible`}
    >
      <g
        className={`${ICON_EASE} ${
          isEngaged
            ? "-translate-x-[1.5px] translate-y-[1.5px]"
            : "group-hover:-translate-x-[1.5px] group-hover:translate-y-[1.5px]"
        }`}
      >
        <path d="M17.5 6.5L6.5 17.5" />
        <path d="M15.5 17.5h-9v-9" />
      </g>
    </svg>
  );
}

export function AnimExpenseIcon({
  className = "w-5 h-5",
  active = false,
  animated = false,
  size = 20,
}: AnimatedIconProps) {
  const isEngaged = active || animated;
  return (
    <svg
      {...SVG_BASE}
      width={size}
      height={size}
      className={`${className} overflow-visible`}
    >
      <g
        className={`${ICON_EASE} ${
          isEngaged
            ? "translate-x-[1.5px] -translate-y-[1.5px]"
            : "group-hover:translate-x-[1.5px] group-hover:-translate-y-[1.5px]"
        }`}
      >
        <path d="M6.5 17.5L17.5 6.5" />
        <path d="M8.5 6.5h9v9" />
      </g>
    </svg>
  );
}

export function AnimDebtIcon({
  className = "w-5 h-5",
  active = false,
  animated = false,
  size = 20,
}: AnimatedIconProps) {
  const isEngaged = active || animated;
  return (
    <svg
      {...SVG_BASE}
      width={size}
      height={size}
      className={`${className} overflow-visible`}
    >
      {/* Floating coin lifts gently */}
      <g
        className={`${ICON_EASE} ${
          isEngaged ? "-translate-y-[2px]" : "group-hover:-translate-y-[2px]"
        }`}
      >
        <circle cx="14.5" cy="7.25" r="3.25" />
        <path d="M14.5 5.8v2.9" />
      </g>
      {/* Open hand */}
      <path d="M3.5 15.25h3.25l2.5-1.5h4.25a1.75 1.75 0 0 1 0 3.5H10.5" />
      <path d="M3.5 18.75h9.5l5.5-2.75a1.5 1.5 0 0 1 1.35 2.68L13.25 21H3.5" />
    </svg>
  );
}

export function AnimPlusIcon({
  className = "w-5 h-5",
  active = false,
  animated = false,
  size = 20,
}: AnimatedIconProps) {
  const isEngaged = active || animated;
  return (
    <svg
      {...SVG_BASE}
      width={size}
      height={size}
      className={`${className} overflow-visible`}
    >
      <g
        className={`${ICON_EASE} origin-center ${
          isEngaged ? "rotate-90" : "group-hover:rotate-90"
        }`}
      >
        <path d="M12 5v14" />
        <path d="M5 12h14" />
      </g>
    </svg>
  );
}

export function AnimCheckIcon({
  className = "w-5 h-5",
  active = false,
  animated = false,
  size = 20,
}: AnimatedIconProps) {
  const isEngaged = active || animated;
  return (
    <svg
      {...SVG_BASE}
      width={size}
      height={size}
      className={`${className} overflow-visible`}
    >
      <path
        d="M5 12.75l4.25 4.25L19 7.25"
        className={`${ICON_EASE} ${isEngaged ? "animate-ateqo-check" : ""}`}
      />
    </svg>
  );
}

export function AnimRepeatIcon({
  className = "w-5 h-5",
  active = false,
  animated = false,
  size = 20,
}: AnimatedIconProps) {
  const isEngaged = active || animated;
  return (
    <svg
      {...SVG_BASE}
      width={size}
      height={size}
      className={`${className} overflow-visible`}
    >
      <g
        className={`${ICON_EASE} origin-center ${
          isEngaged ? "rotate-180" : "group-hover:rotate-180"
        }`}
      >
        <path d="M17.5 7.5A6.75 6.75 0 0 0 6.2 8.7" />
        <path d="M17.5 3.75v3.75h-3.75" />
        <path d="M6.5 16.5a6.75 6.75 0 0 0 11.3-1.2" />
        <path d="M6.5 20.25V16.5h3.75" />
      </g>
    </svg>
  );
}

export function AnimTrashIcon({
  className = "w-5 h-5",
  active = false,
  animated = false,
  size = 20,
}: AnimatedIconProps) {
  const isEngaged = active || animated;
  return (
    <svg
      {...SVG_BASE}
      width={size}
      height={size}
      className={`${className} overflow-visible`}
    >
      {/* Tilting lid */}
      <g
        className={`[transform-box:view-box] origin-[18px_6.5px] transition-[transform,opacity] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isEngaged
            ? "rotate-[14deg] -translate-y-[1px]"
            : "group-hover:rotate-[14deg] group-hover:-translate-y-[1px]"
        }`}
      >
        <path d="M4.5 6.5h15" />
        <path d="M9.25 6.5V4.75a1.25 1.25 0 0 1 1.25-1.25h3a1.25 1.25 0 0 1 1.25 1.25V6.5" />
      </g>
      {/* Bin body */}
      <path d="M6.5 6.5l.8 12.2a1.75 1.75 0 0 0 1.75 1.65h5.9a1.75 1.75 0 0 0 1.75-1.65l.8-12.2" />
      <path d="M10 10.75v5.5M14 10.75v5.5" />
    </svg>
  );
}
