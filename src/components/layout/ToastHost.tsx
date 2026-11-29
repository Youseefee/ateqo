import { useState } from "react";
import { RotateCcw, X } from "lucide-react";
import { AnimCheckIcon } from "@/components/ui/AnimatedIcons";

export interface ToastItem {
  id: string;
  message: string;
  undoAction?: () => Promise<void>;
}

export interface ToastHostProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
  elevated?: boolean;
}

export function ToastHost({ toasts, onDismiss, elevated = false }: ToastHostProps) {
  const [undoingId, setUndoingId] = useState<string | null>(null);

  if (toasts.length === 0) return null;

  const handleUndo = async (toast: ToastItem) => {
    if (!toast.undoAction || undoingId) return;
    setUndoingId(toast.id);
    try {
      await toast.undoAction();
    } finally {
      setUndoingId(null);
      onDismiss(toast.id);
    }
  };

  return (
    <div
      aria-live="polite"
      style={{
        bottom: elevated
          ? "calc(5.75rem + var(--ateqo-safe-bottom))"
          : "calc(1.25rem + var(--ateqo-safe-bottom))",
      }}
      className="fixed inset-x-0 z-50 pointer-events-none px-3.5 sm:px-4 transition-[bottom,opacity,transform] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)]"
    >
      <div className="max-w-md mx-auto flex flex-col gap-2">
        {toasts.map((toast) => {
          const isUndoing = undoingId === toast.id;
          return (
            <div
              key={toast.id}
              className="pointer-events-auto animate-ateqo-fade-up flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-ink text-[#FAF9F5] shadow-[0_14px_34px_rgba(26,25,22,0.24)] border border-white/10"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-6 h-6 rounded-full bg-income/25 text-[#86DFB2] flex items-center justify-center shrink-0">
                  <AnimCheckIcon animated size={15} className="w-3.5 h-3.5" />
                </span>
                <p className="text-[13px] sm:text-sm font-medium leading-snug break-words">
                  {toast.message}
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {toast.undoAction && (
                  <button
                    type="button"
                    disabled={isUndoing}
                    onClick={() => handleUndo(toast)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[13px] font-semibold bg-white/10 hover:bg-white/16 text-[#E8C078] ateqo-transition cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className={`w-3.5 h-3.5 ${isUndoing ? "animate-spin" : ""}`} />
                    <span>{isUndoing ? "جاري..." : "تراجع"}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onDismiss(toast.id)}
                  aria-label="إغلاق الإشعار"
                  className="p-1.5 rounded-lg text-[#FAF9F5]/70 hover:text-[#FAF9F5] hover:bg-white/10 ateqo-transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
