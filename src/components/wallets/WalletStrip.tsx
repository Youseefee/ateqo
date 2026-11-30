import { AnimTransferIcon, AnimWalletIcon } from "@/components/ui/AnimatedIcons";
import type { WalletBalanceView } from "@/db/calculations";
import { formatCurrency } from "@/utils/format";

export interface WalletStripProps {
  walletBalances: WalletBalanceView[];
  totalBalance: number;
  onOpenTransfer: (fromWalletId?: string) => void;
}

const WALLET_GRADIENTS = [
  ["#147A5E", "#1C9B77"],
  ["#5C4FB3", "#7466CF"],
  ["#C98212", "#E09B24"],
  ["#1B668E", "#2680AE"],
  ["#BD3C4B", "#D45261"],
  ["#B85928", "#D16F3B"],
];

export function WalletStrip({
  walletBalances,
  totalBalance,
  onOpenTransfer,
}: WalletStripProps) {
  return (
    <section aria-label="المحافظ والأرصدة" className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-baseline gap-2.5 min-w-0">
          <h2 className="text-lg font-bold text-ink">المحافظ</h2>
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-lg text-[14px] font-extrabold bg-brand-soft text-brand ateqo-num truncate">
            {formatCurrency(totalBalance)}
          </span>
        </div>

        <button
          type="button"
          onClick={() => onOpenTransfer()}
          className="group inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[13px] font-semibold bg-surface hover:bg-surface-muted text-ink border border-border ateqo-transition active:scale-95 cursor-pointer shrink-0"
        >
          <AnimTransferIcon size={16} />
          <span>تحويل</span>
        </button>
      </div>

      <div className="flex items-stretch gap-3 overflow-x-auto no-scrollbar pb-1 -mx-3.5 px-3.5 sm:mx-0 sm:px-0 snap-x snap-mandatory">
        {walletBalances.map(({ wallet, balance }, idx) => {
          const isNegative = balance < 0;
          const [from, to] = WALLET_GRADIENTS[idx % WALLET_GRADIENTS.length];
          return (
            <button
              key={wallet.id}
              type="button"
              onClick={() => onOpenTransfer(wallet.id)}
              style={{
                background: `linear-gradient(140deg, ${from} 0%, ${to} 100%)`,
              }}
              className="group relative overflow-hidden min-w-[168px] sm:min-w-[178px] flex-shrink-0 snap-start text-right p-3 rounded-[24px] ring-1 ring-inset ring-white/18 shadow-[0_10px_24px_rgba(10,10,10,0.12)] hover:shadow-[0_14px_30px_rgba(10,10,10,0.18)] dark:shadow-[0_12px_28px_rgba(0,0,0,0.45)] ateqo-transition active:scale-[0.98] cursor-pointer space-y-2.5 animate-ateqo-card"
            >
              {/* Harmonized circular arc watermark matching Hero Card */}
              <svg
                aria-hidden="true"
                viewBox="0 0 180 120"
                fill="none"
                preserveAspectRatio="xMidYMid slice"
                className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.14]"
              >
                <circle cx="28" cy="18" r="56" stroke="#FFFFFF" strokeWidth="1.4" />
                <circle cx="28" cy="18" r="90" stroke="#FFFFFF" strokeWidth="1" />
                <circle cx="155" cy="105" r="46" fill="#FFFFFF" fillOpacity="0.45" />
              </svg>

              {/* Wallet Name + Icon Row */}
              <div className="relative flex items-center justify-between gap-2 text-white">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/18 text-white">
                    <AnimWalletIcon size={17} />
                  </span>
                  <span className="truncate text-[14px] font-bold text-white">
                    {wallet.name}
                  </span>
                </div>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-white/18 text-white/95 shrink-0">
                  تحويل
                </span>
              </div>

              {/* Prominent Balance Box */}
              <div className="relative rounded-[16px] bg-surface border border-black/[0.05] dark:border-white/[0.08] px-3 py-2.5 text-center shadow-[0_6px_14px_rgba(0,0,0,0.14)]">
                <p
                  className={`text-xl font-extrabold ateqo-num tracking-tight truncate ${
                    isNegative ? "text-expense" : "text-ink"
                  }`}
                >
                  {formatCurrency(balance)}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
