import { useMemo, useState, type FormEvent } from "react";
import { Briefcase, Car, Pencil, Plus, Store, TrendingDown, TrendingUp, X } from "lucide-react";
import type { Transaction, Workspace } from "@shared/types";
import { computeWorkspaceSummary } from "@/db/calculations";
import { ateqoRepo } from "@/db/repository";
import { formatCurrency } from "@/utils/format";

export interface CapitalProjectsStripProps {
  workspaces: Workspace[];
  transactions: Transaction[];
  onSelectWorkspace?: (workspaceId: string) => void;
  onNotify: (msg: string) => void;
}

const PROJECT_THEMES = [
  { from: "#147A5E", to: "#1C9B77", color: "#147A5E" },
  { from: "#1B668E", to: "#2680AE", color: "#1B668E" },
  { from: "#5C4FB3", to: "#7466CF", color: "#5C4FB3" },
  { from: "#C98212", to: "#E09B24", color: "#C98212" },
  { from: "#B85928", to: "#D16F3B", color: "#B85928" },
];

export function CapitalProjectsStrip({
  workspaces,
  transactions,
  onSelectWorkspace,
  onNotify,
}: CapitalProjectsStripProps) {
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [capitalInput, setCapitalInput] = useState("");
  const [colorIdx, setColorIdx] = useState(2);
  const [saving, setSaving] = useState(false);

  const projects = useMemo(
    () =>
      workspaces.filter(
        (w) =>
          !w.archived &&
          (w.isCapitalProject || w.slug === "shop" || w.slug === "car" || !w.isDefault)
      ),
    [workspaces]
  );

  const totalCapital = useMemo(
    () => projects.reduce((sum, p) => sum + (Number(p.capitalAmount) || 0), 0),
    [projects]
  );

  const projectNetMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of projects) {
      map.set(p.id, computeWorkspaceSummary(transactions, p.id, "month").net);
    }
    return map;
  }, [projects, transactions]);

  const handleCreateProject = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSaving(true);
    try {
      const cap = Math.max(0, Number(capitalInput) || 0);
      const theme = PROJECT_THEMES[colorIdx % PROJECT_THEMES.length];
      await ateqoRepo.createWorkspace({
        name: name.trim(),
        color: theme.color,
        icon: "Briefcase",
        isCapitalProject: true,
        capitalAmount: cap,
      });
      onNotify(`تم إضافة مشروع "${name.trim()}" إلى رأس المال`);
      setName("");
      setCapitalInput("");
      setAdding(false);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCapital = async (e: FormEvent, projectId: string, projectName: string) => {
    e.preventDefault();
    const cap = Math.max(0, Number(capitalInput) || 0);
    await ateqoRepo.updateWorkspace(projectId, {
      isCapitalProject: true,
      capitalAmount: cap,
    });
    onNotify(`تم تحديث رأس مال "${projectName}" إلى ${formatCurrency(cap)}`);
    setEditingId(null);
    setCapitalInput("");
  };

  return (
    <section aria-label="رأس المال والمشاريع" className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-baseline gap-2 min-w-0">
          <h2 className="text-base font-bold text-ink truncate">المشاريع</h2>
          {totalCapital > 0 && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-lg text-[13px] font-extrabold bg-accent-soft text-accent ateqo-num shrink-0">
              {formatCurrency(totalCapital)}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingId(null);
            setName("");
            setCapitalInput("");
            setAdding((v) => !v);
          }}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[12px] font-bold bg-brand-soft hover:bg-brand text-brand hover:text-[#FAF9F5] ateqo-transition active:scale-95 cursor-pointer shrink-0"
        >
          {adding ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
          <span>{adding ? "إغلاق" : "جديد"}</span>
        </button>
      </div>

      {/* Add New Project Inline Form */}
      {adding && (
        <form
          onSubmit={handleCreateProject}
          className="ateqo-card p-3.5 space-y-2.5 animate-ateqo-fade-up"
        >
          <p className="text-sm font-bold text-ink">مشروع جديد</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="اسم المشروع"
              className="rounded-xl border border-border bg-surface-muted/60 px-3 py-2 text-[14px] text-ink placeholder:text-ink-subtle focus:border-brand focus:bg-surface focus:outline-none"
            />
            <input
              type="number"
              inputMode="decimal"
              min="0"
              step="any"
              value={capitalInput}
              onChange={(e) => setCapitalInput(e.target.value)}
              placeholder="رأس المال (ج.م)"
              className="rounded-xl border border-border bg-surface-muted/60 px-3 py-2 text-[14px] font-bold text-ink ateqo-num placeholder:text-ink-subtle focus:border-brand focus:bg-surface focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {PROJECT_THEMES.map((t, i) => (
                <button
                  key={t.color}
                  type="button"
                  onClick={() => setColorIdx(i)}
                  style={{ backgroundColor: t.color }}
                  aria-label={`لون ${i + 1}`}
                  className={`h-6 w-6 rounded-full cursor-pointer ateqo-transition ${
                    colorIdx === i ? "ring-2 ring-offset-2 ring-ink scale-110" : "opacity-75 hover:opacity-100"
                  }`}
                />
              ))}
            </div>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-xl text-[13px] font-bold bg-brand hover:bg-brand-hover text-[#FAF9F5] cursor-pointer disabled:opacity-50"
            >
              {saving ? "حفظ..." : "إضافة"}
            </button>
          </div>
        </form>
      )}

      {/* Horizontal / Grid Project Cards */}
      <div className="flex items-stretch gap-3 overflow-x-auto no-scrollbar pb-1 -mx-3.5 px-3.5 sm:mx-0 sm:px-0 snap-x snap-mandatory">
        {projects.map((project, idx) => {
          const theme = PROJECT_THEMES[idx % PROJECT_THEMES.length];
          const monthNet = projectNetMap.get(project.id) ?? 0;
          const isUp = monthNet >= 0;
          const isEditingThis = editingId === project.id;

          return (
            <div
              key={project.id}
              style={{
                background: `linear-gradient(135deg, ${theme.from} 0%, ${theme.to} 100%)`,
              }}
              className="relative overflow-hidden min-w-[200px] sm:min-w-[210px] flex-1 snap-start rounded-[22px] p-3 shadow-[0_8px_22px_rgba(26,25,22,0.12)] hover:shadow-[0_12px_28px_rgba(26,25,22,0.18)] ateqo-transition space-y-2.5 animate-ateqo-card"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 200 120"
                fill="none"
                preserveAspectRatio="none"
                className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.12]"
              >
                <circle cx="28" cy="18" r="44" fill="#FFFFFF" />
                <circle cx="170" cy="108" r="46" fill="#FFFFFF" fillOpacity="0.55" />
              </svg>

              <div className="relative flex items-center justify-between gap-2 text-white">
                <button
                  type="button"
                  onClick={() => onSelectWorkspace?.(project.id)}
                  className="flex items-center gap-2 min-w-0 cursor-pointer text-right"
                >
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/18 text-white">
                    {project.slug === "shop" ? (
                      <Store className="w-4 h-4" />
                    ) : project.slug === "car" ? (
                      <Car className="w-4 h-4" />
                    ) : (
                      <Briefcase className="w-4 h-4" />
                    )}
                  </span>
                  <span className="truncate text-[15px] font-bold text-white">
                    {project.name}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (isEditingThis) {
                      setEditingId(null);
                    } else {
                      setEditingId(project.id);
                      setCapitalInput(String(project.capitalAmount ?? 0));
                    }
                  }}
                  title="تعديل رأس المال"
                  aria-label={`تعديل رأس مال ${project.name}`}
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/18 hover:bg-white/30 text-white cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              </div>

              {isEditingThis ? (
                <form
                  onSubmit={(e) => handleSaveCapital(e, project.id, project.name)}
                  className="relative flex items-center gap-1.5 rounded-[14px] bg-surface p-2"
                >
                  <input
                    type="number"
                    min="0"
                    step="any"
                    autoFocus
                    value={capitalInput}
                    onChange={(e) => setCapitalInput(e.target.value)}
                    className="w-full min-w-0 rounded-lg border border-border bg-surface-muted px-2 py-1 text-sm font-bold text-ink ateqo-num focus:border-brand focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="shrink-0 rounded-lg bg-brand px-2.5 py-1 text-xs font-bold text-[#FAF9F5] cursor-pointer"
                  >
                    حفظ
                  </button>
                </form>
              ) : (
                <div className="relative rounded-[15px] bg-surface px-3 py-2 text-center shadow-[0_4px_12px_rgba(0,0,0,0.12)]">
                  <p className="text-[11px] font-semibold text-ink-muted">رأس المال</p>
                  <p className="text-lg font-extrabold text-ink ateqo-num leading-tight">
                    {formatCurrency(project.capitalAmount ?? 0)}
                  </p>
                </div>
              )}

              {/* Monthly net performance indicator */}
              <div className="relative flex items-center justify-between gap-2 text-[12px] font-semibold text-white/95">
                <span className="inline-flex items-center gap-1">
                  {isUp ? (
                    <TrendingUp className="w-3.5 h-3.5 text-[#86EFAC]" />
                  ) : (
                    <TrendingDown className="w-3.5 h-3.5 text-[#FCA5A5]" />
                  )}
                  <span>الشهر:</span>
                </span>
                <span className="font-extrabold ateqo-num">
                  {formatCurrency(monthNet, { showSign: monthNet !== 0 })}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default CapitalProjectsStrip;
