import { useMemo, useState, type FormEvent } from "react";
import { BellRing, CalendarClock, Check, Plus, Trash2, X } from "lucide-react";
import type { Wallet, Workspace } from "@shared/types";
import { toLocalDateISO, type RecurringStatusView } from "@/db/calculations";
import { ateqoRepo } from "@/db/repository";
import { formatCurrency, formatShortDate } from "@/utils/format";

export interface GameyatSectionProps {
  recurringStatuses: RecurringStatusView[];
  wallets: Wallet[];
  workspaces: Workspace[];
  defaultWalletId: string;
  onNotify: (msg: string) => void;
}

const GAMEYA_THEMES = [
  { from: "#5C4FB3", to: "#7466CF" },
  { from: "#C98212", to: "#E09B24" },
  { from: "#147A5E", to: "#1C9B77" },
  { from: "#1B668E", to: "#2680AE" },
];

export function GameyatSection({
  recurringStatuses,
  wallets,
  workspaces,
  defaultWalletId,
  onNotify,
}: GameyatSectionProps) {
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [nextDueDate, setNextDueDate] = useState(() => toLocalDateISO(new Date()));
  const [totalMonths, setTotalMonths] = useState("10");
  const [payoutMonth, setPayoutMonth] = useState("");
  const [walletId, setWalletId] = useState(defaultWalletId || wallets[0]?.id || "wal-cash");
  const [payingId, setPayingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const gameyat = useMemo(
    () =>
      recurringStatuses.filter(
        ({ item }) =>
          item.kind === "gameya" || /جمعي[ةه]/i.test(item.title)
      ),
    [recurringStatuses]
  );

  const totalMonthlyGameyat = useMemo(
    () =>
      gameyat
        .filter((g) => g.item.isActive)
        .reduce((sum, g) => sum + g.item.amount, 0),
    [gameyat]
  );

  const handleAddGameya = async (e: FormEvent) => {
    e.preventDefault();
    const numAmt = Number(amount);
    if (!title.trim() || !Number.isFinite(numAmt) || numAmt <= 0) return;

    setSaving(true);
    try {
      const dueDay = Number(nextDueDate.slice(8, 10)) || new Date().getDate();
      const months = Math.max(0, Math.round(Number(totalMonths) || 0));
      const cleanTitle = /جمعي[ةه]/i.test(title) ? title.trim() : `جمعية ${title.trim()}`;
      await ateqoRepo.createRecurringItem({
        title: cleanTitle,
        kind: "gameya",
        type: "expense",
        amount: numAmt,
        workspaceId: workspaces[0]?.id || "ws-personal",
        walletId: walletId || defaultWalletId || wallets[0]?.id || "wal-cash",
        categoryId: "cat-installments",
        cadence: "monthly",
        dueDay,
        nextDueDate,
        totalInstallments: months > 0 ? months : undefined,
        paidInstallments: 0,
        payoutMonth: payoutMonth.trim() || undefined,
        isActive: true,
        notes: payoutMonth.trim() ? `ميعاد القبض: ${payoutMonth.trim()}` : undefined,
      });

      onNotify(`تمت إضافة "${cleanTitle}" وتفعيل التذكير بميعادها`);
      setTitle("");
      setAmount("");
      setPayoutMonth("");
      setAdding(false);
    } finally {
      setSaving(false);
    }
  };

  const handlePayGameya = async (view: RecurringStatusView) => {
    setPayingId(view.item.id);
    try {
      await ateqoRepo.payRecurringItem(view.item.id, view.item.walletId);
      onNotify(`تم دفع قسط "${view.item.title}" (${formatCurrency(view.item.amount)}) وتحديث الميعاد القادم`);
    } finally {
      setPayingId(null);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    await ateqoRepo.deleteRecurringItem(id);
    onNotify(`تم حذف "${name}"`);
  };

  return (
    <section aria-label="الجمعيات ومواعيدها" className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-baseline gap-2 min-w-0">
          <h2 className="text-base font-bold text-ink flex items-center gap-1.5">
            <BellRing className="w-4 h-4 text-accent" />
            <span>الجمعيات</span>
          </h2>
          {totalMonthlyGameyat > 0 && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-lg text-[13px] font-extrabold bg-accent-soft text-accent ateqo-num shrink-0">
              {formatCurrency(totalMonthlyGameyat)}/شهر
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setAdding((v) => !v)}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-[12px] font-bold bg-brand-soft hover:bg-brand text-brand hover:text-brand-fg ateqo-transition cursor-pointer shrink-0"
        >
          {adding ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          <span>{adding ? "إغلاق" : "جديدة"}</span>
        </button>
      </div>

      {adding && (
        <form onSubmit={handleAddGameya} className="ateqo-card p-3.5 space-y-2.5 animate-ateqo-fade-up">
          <p className="text-sm font-bold text-ink">جمعية جديدة</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="اسم الجمعية"
              className="rounded-xl border border-border bg-surface-muted/60 px-3 py-2 text-[14px] text-ink placeholder:text-ink-subtle focus:border-brand focus:bg-surface focus:outline-none"
            />
            <input
              type="number"
              required
              min="1"
              step="any"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="القسط الشهري (ج.م)"
              className="rounded-xl border border-border bg-surface-muted/60 px-3 py-2 text-[14px] font-bold text-ink ateqo-num placeholder:text-ink-subtle focus:border-brand focus:bg-surface focus:outline-none"
            />
            <div>
              <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                الميعاد القادم
              </label>
              <input
                type="date"
                required
                value={nextDueDate}
                onChange={(e) => setNextDueDate(e.target.value)}
                className="w-full rounded-xl border border-border bg-surface-muted/60 px-3 py-2 text-[14px] text-ink tabular-nums focus:border-brand focus:bg-surface focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                المحفظة
              </label>
              <select
                value={walletId}
                onChange={(e) => setWalletId(e.target.value)}
                className="w-full rounded-xl border border-border bg-surface-muted/60 px-3 py-2 text-[14px] text-ink focus:border-brand focus:bg-surface focus:outline-none"
              >
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
            <input
              type="number"
              min="1"
              max="60"
              value={totalMonths}
              onChange={(e) => setTotalMonths(e.target.value)}
              placeholder="عدد الشهور"
              className="rounded-xl border border-border bg-surface-muted/60 px-3 py-2 text-[14px] text-ink tabular-nums placeholder:text-ink-subtle focus:border-brand focus:bg-surface focus:outline-none"
            />
            <input
              type="text"
              value={payoutMonth}
              onChange={(e) => setPayoutMonth(e.target.value)}
              placeholder="شهر القبض (اختياري)"
              className="rounded-xl border border-border bg-surface-muted/60 px-3 py-2 text-[14px] text-ink placeholder:text-ink-subtle focus:border-brand focus:bg-surface focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 rounded-xl text-sm font-bold bg-brand hover:bg-brand-hover text-brand-fg cursor-pointer disabled:opacity-50"
          >
            {saving ? "حفظ..." : "حفظ"}
          </button>
        </form>
      )}

      {gameyat.length === 0 ? (
        <div className="ateqo-card p-3.5 text-center text-[13px] text-ink-muted">
          مفيش جمعيات مسجلة
        </div>
      ) : (
        <div className="space-y-2">
          {gameyat.map((view, idx) => {
            const { item, status, daysUntilDue } = view;
            const theme = GAMEYA_THEMES[idx % GAMEYA_THEMES.length];
            const dueBadge =
              !item.isActive
                ? "مكتملة"
                : status === "overdue"
                  ? `متأخرة ${Math.abs(daysUntilDue)} يوم`
                  : daysUntilDue === 0
                    ? "النهارده"
                    : `بعد ${daysUntilDue} يوم`;

            const paid = item.paidInstallments ?? 0;
            const total = item.totalInstallments ?? 0;

            return (
              <div
                key={item.id}
                style={{
                  background: `linear-gradient(140deg, ${theme.from} 0%, ${theme.to} 100%)`,
                }}
                className="ateqo-list-item relative overflow-hidden rounded-[24px] p-3.5 ring-1 ring-inset ring-white/18 shadow-[0_10px_26px_rgba(10,10,10,0.12)] hover:shadow-[0_14px_32px_rgba(10,10,10,0.18)] dark:shadow-[0_12px_30px_rgba(0,0,0,0.45)] ateqo-transition space-y-2.5 animate-ateqo-card"
              >
                <svg
                  aria-hidden="true"
                  viewBox="0 0 320 130"
                  fill="none"
                  preserveAspectRatio="xMidYMid slice"
                  className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.14]"
                >
                  <circle cx="44" cy="18" r="80" stroke="#FFFFFF" strokeWidth="1.4" />
                  <circle cx="44" cy="18" r="122" stroke="#FFFFFF" strokeWidth="1" />
                  <circle cx="290" cy="112" r="56" fill="#FFFFFF" fillOpacity="0.42" />
                </svg>
                <div className="relative flex items-center gap-3">
                  {/* Amount Box */}
                  <div className="shrink-0 min-w-[116px] rounded-[16px] bg-surface px-3 py-2.5 text-center shadow-[0_4px_12px_rgba(0,0,0,0.14)]">
                    <p className="text-lg sm:text-xl font-extrabold text-ink ateqo-num leading-tight">
                      {formatCurrency(item.amount)}
                    </p>
                    <span
                      className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        status === "overdue"
                          ? "bg-expense-soft text-expense"
                          : status === "due"
                            ? "bg-accent-soft text-warning"
                            : "bg-brand-soft text-brand"
                      }`}
                    >
                      {dueBadge}
                    </span>
                  </div>

                  {/* Info */}
                  <div className="min-w-0 flex-1 space-y-1 text-white">
                    <h3 className="truncate text-[16px] font-bold text-white">{item.title}</h3>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[12px] font-medium text-white/90 tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        <CalendarClock className="w-3.5 h-3.5" />
                        <span>الميعاد: {formatShortDate(item.nextDueDate)}</span>
                      </span>
                      {total > 0 && (
                        <span>
                          · مدفوع {paid} من {total} شهر
                        </span>
                      )}
                      {item.payoutMonth && <span>· القبض: {item.payoutMonth}</span>}
                    </div>
                    {total > 0 && (
                      <div className="h-1.5 w-full max-w-[200px] overflow-hidden rounded-full bg-white/25">
                        <div
                          className="h-full rounded-full bg-white"
                          style={{ width: `${Math.min(100, Math.round((paid / total) * 100))}%` }}
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* Actions */}
                <div className="relative flex items-center gap-2 pt-0.5">
                  {item.isActive && (
                    <button
                      type="button"
                      disabled={payingId === item.id}
                      onClick={() => handlePayGameya(view)}
                      className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-surface px-3 py-2 text-[13px] font-bold text-ink shadow-xs ateqo-transition hover:opacity-95 disabled:opacity-50"
                    >
                      <Check className="w-4 h-4 text-income" />
                      <span>{payingId === item.id ? "جاري الدفع..." : "دفع القسط الآن"}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id, item.title)}
                    aria-label="حذف الجمعية"
                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl bg-white/18 text-white hover:bg-white/28"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export default GameyatSection;
