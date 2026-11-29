import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  AlertTriangle,
  Headphones,
  Loader2,
  MessageSquareText,
  Radio,
  RotateCcw,
  Send,
  Square,
  UserRound,
  Volume2,
  WifiOff,
  X,
} from "lucide-react";
import type {
  AIChatHistoryMessage,
  AIChatOperation,
  AIChatResponse,
  AIChatSummaryCard,
  AIParseContextPayload,
} from "@shared/types";
import { AteqoLiveVoicePanel } from "@/components/chat/AteqoLiveVoicePanel";
import {
  AnimChatSparkIcon,
  AnimCheckIcon,
  AnimMicIcon,
  AnimTrashIcon,
} from "@/components/ui/AnimatedIcons";
import { toLocalDateISO, toMonthKey } from "@/db/calculations";
import { ateqoRepo } from "@/db/repository";
import { useAteqoData } from "@/hooks/useAteqoData";
import { chatWithAI, parseVoiceWithAI } from "@/services/aiClient";
import {
  AudioRecorder,
  AudioRecorderError,
  type RecordingResult,
} from "@/services/audioRecorder";
import { buildAIChatSnapshot } from "@/utils/chatSnapshot";
import { formatCurrency, formatRelativeDate, formatTime } from "@/utils/format";

export type AteqoDrawerMode = "chat" | "live";

export interface AteqoChatDrawerProps {
  open: boolean;
  initialMode?: AteqoDrawerMode;
  embedded?: boolean;
  onClose: () => void;
  onNotify: (msg: string, undoAction?: () => Promise<void>) => void;
}

type BubbleActionStatus =
  | "none"
  | "applied"
  | "undone"
  | "pending_confirm"
  | "confirmed"
  | "cancelled"
  | "failed";

interface ChatBubble {
  id: string;
  role: "user" | "assistant";
  text: string;
  createdAt: string;
  mode?: "gemini" | "live" | "fallback";
  summaryCard?: AIChatSummaryCard;
  operations?: AIChatOperation[];
  requiresConfirmation?: boolean;
  actionStatus?: BubbleActionStatus;
  actionSummary?: string;
  undoTxIds?: string[];
  undoBudgetIds?: string[];
  undoRecurringIds?: string[];
  undoWalletIds?: string[];
  undoWorkspaceIds?: string[];
}

const DESTRUCTIVE_KINDS = new Set<AIChatOperation["kind"]>([
  "delete_transactions",
  "delete_debt",
  "delete_budget",
  "delete_recurring",
  "delete_wallet",
  "delete_workspace",
]);

const STORAGE_KEY = "ateqo_chatbot_history_v1";
const MAX_STORED_TURNS = 40;

const QUICK_SUGGESTIONS = [
  "اديني نصيحة مالية يا ناصح أمين",
  "ملخص النهارده",
  "إيه الجمعيات اللي معادها قرب؟",
  "صرفت كام الشهر ده في المحل؟",
  "مين عليه فلوس ليا؟",
  "احذف آخر معاملة",
];

function normalizeArabic(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي");
}

function loadStoredBubbles(): ChatBubble[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(-MAX_STORED_TURNS);
  } catch {
    return [];
  }
}

function saveStoredBubbles(bubbles: ChatBubble[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(bubbles.slice(-MAX_STORED_TURNS)));
  } catch {
    // ignore storage quota errors
  }
}

function formatRecDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function AteqoChatDrawer({
  open,
  initialMode = "chat",
  embedded = false,
  onClose,
  onNotify,
}: AteqoChatDrawerProps) {
  const data = useAteqoData({ period: "month" });
  const {
    workspaces,
    wallets,
    categories,
    transactions,
    debts,
    budgets,
    recurringItems,
    settings,
    activeWorkspaceId,
  } = data;

  const [drawerMode, setDrawerMode] = useState<AteqoDrawerMode>(initialMode);
  const [liveActive, setLiveActive] = useState(false);
  const [bubbles, setBubbles] = useState<ChatBubble[]>(() => loadStoredBubbles());
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [bars, setBars] = useState<number[]>([]);
  const [durationMs, setDurationMs] = useState(0);

  const recorderRef = useRef<AudioRecorder | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (open) {
      setDrawerMode(initialMode);
    } else {
      setLiveActive(false);
    }
  }, [open, initialMode]);

  useEffect(() => {
    saveStoredBubbles(bubbles);
  }, [bubbles]);

  useEffect(() => {
    if (open && drawerMode === "chat") {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [open, drawerMode, bubbles.length, sending]);

  useEffect(() => {
    return () => {
      recorderRef.current?.cancel();
    };
  }, []);

  const handleSyncLiveTurn = useCallback(
    (turn: {
      role: "user" | "assistant";
      text: string;
      summaryCard?: AIChatSummaryCard;
      actionSummary?: string;
      undoTxIds?: string[];
    }) => {
      const nextBubble: ChatBubble = {
        id: `live-sync-${turn.role}-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        role: turn.role,
        text: turn.text,
        createdAt: new Date().toISOString(),
        mode: turn.role === "assistant" ? "live" : undefined,
        ...(turn.summaryCard ? { summaryCard: turn.summaryCard } : {}),
        ...(turn.actionSummary
          ? {
              actionStatus: "applied" as const,
              actionSummary: turn.actionSummary,
              undoTxIds: turn.undoTxIds,
            }
          : {}),
      };
      setBubbles((prev) => [...prev, nextBubble]);
    },
    []
  );

  const workspaceMap = useMemo(() => new Map(workspaces.map((w) => [w.id, w])), [workspaces]);
  const walletMap = useMemo(() => new Map(wallets.map((w) => [w.id, w])), [wallets]);
  const txMap = useMemo(() => new Map(transactions.map((t) => [t.id, t])), [transactions]);
  const debtMap = useMemo(() => new Map(debts.map((d) => [d.id, d])), [debts]);
  const budgetMap = useMemo(() => new Map(budgets.map((b) => [b.id, b])), [budgets]);
  const recurringMap = useMemo(
    () => new Map(recurringItems.map((r) => [r.id, r])),
    [recurringItems]
  );

  const resolveCategoryId = useCallback(
    (name: string | undefined, fallbackKind: "expense" | "income" = "expense"): string => {
      if (name) {
        const norm = normalizeArabic(name);
        const exact = categories.find((c) => normalizeArabic(c.name) === norm);
        if (exact) return exact.id;
        const partial = categories.find(
          (c) =>
            normalizeArabic(c.name).includes(norm) ||
            norm.includes(normalizeArabic(c.name))
        );
        if (partial) return partial.id;
      }
      const billsCat = categories.find((c) => c.id === "cat-bills");
      if (fallbackKind === "expense" && billsCat) return billsCat.id;
      return (
        categories.find((c) => c.kind === fallbackKind || c.kind === "both")?.id ||
        categories[0]?.id ||
        "cat-other"
      );
    },
    [categories]
  );

  const resolveWorkspaceId = useCallback(
    (hint: string | undefined): string => {
      const fallback =
        activeWorkspaceId !== "all" ? activeWorkspaceId : workspaces[0]?.id || "ws-personal";
      if (!hint) return fallback;
      const norm = normalizeArabic(hint);
      const found = workspaces.find(
        (w) =>
          w.id === hint ||
          normalizeArabic(w.slug) === norm ||
          normalizeArabic(w.name) === norm ||
          normalizeArabic(w.name).includes(norm)
      );
      return found?.id ?? fallback;
    },
    [activeWorkspaceId, workspaces]
  );

  const resolveWalletId = useCallback(
    (hint: string | undefined): string => {
      const fallback = settings.defaultWalletId || wallets[0]?.id || "wal-cash";
      if (!hint) return fallback;
      const norm = normalizeArabic(hint);
      const found = wallets.find(
        (w) =>
          w.id === hint ||
          normalizeArabic(w.type) === norm ||
          normalizeArabic(w.name) === norm ||
          normalizeArabic(w.name).includes(norm)
      );
      return found?.id ?? fallback;
    },
    [settings.defaultWalletId, wallets]
  );

  const executeOperations = useCallback(
    async (
      operations: AIChatOperation[],
      allowDestructive: boolean
    ): Promise<{
      appliedCount: number;
      undoTxIds: string[];
      undoBudgetIds: string[];
      undoRecurringIds: string[];
      undoWalletIds: string[];
      undoWorkspaceIds: string[];
      summaryParts: string[];
    }> => {
      const undoTxIds: string[] = [];
      const undoBudgetIds: string[] = [];
      const undoRecurringIds: string[] = [];
      const undoWalletIds: string[] = [];
      const undoWorkspaceIds: string[] = [];
      const summaryParts: string[] = [];
      let appliedCount = 0;

      const fallbackWs =
        activeWorkspaceId !== "all" ? activeWorkspaceId : workspaces[0]?.id || "ws-personal";
      const fallbackWal = settings.defaultWalletId || wallets[0]?.id || "wal-cash";

      for (const op of operations) {
        if (op.kind === "add_transactions" && op.drafts.length > 0) {
          const res = await ateqoRepo.addDraftTransactions(op.drafts, {
            fallbackWorkspaceId: fallbackWs,
            fallbackWalletId: fallbackWal,
            source: "text",
          });
          undoTxIds.push(...res.createdIds);
          appliedCount += res.transactions.length;
          summaryParts.push(`تمت إضافة ${res.transactions.length} معاملة`);
        } else if (op.kind === "update_transaction") {
          const patch: Record<string, unknown> = {};
          if (op.amount !== undefined) patch.amount = op.amount;
          if (op.note !== undefined) patch.note = op.note;
          if (op.type !== undefined) patch.type = op.type;
          if (op.occurredAt !== undefined) patch.occurredAt = op.occurredAt;
          if (op.workspaceHint) patch.workspaceId = resolveWorkspaceId(op.workspaceHint);
          if (op.walletHint) patch.walletId = resolveWalletId(op.walletHint);
          if (op.categoryName) {
            const catId = resolveCategoryId(op.categoryName);
            patch.categoryId = catId;
            patch.categoryName = categories.find((c) => c.id === catId)?.name ?? op.categoryName;
          }
          await ateqoRepo.updateTransaction(op.transactionId, patch);
          appliedCount += 1;
          summaryParts.push("تم تعديل المعاملة");
        } else if (op.kind === "settle_debt") {
          const walletId = resolveWalletId(op.walletHint);
          const res = await ateqoRepo.settleDebt({
            debtId: op.debtId,
            amount: op.amount,
            walletId,
            note: op.note,
          });
          undoTxIds.push(res.transaction.id);
          appliedCount += 1;
          summaryParts.push(`تم تسجيل سداد ${formatCurrency(op.amount)}`);
        } else if (op.kind === "add_budget") {
          const workspaceId = resolveWorkspaceId(op.workspaceHint);
          const cat = op.categoryName
            ? categories.find(
                (c) => normalizeArabic(c.name) === normalizeArabic(op.categoryName!)
              )
            : undefined;
          const budget = await ateqoRepo.upsertBudget({
            month: toMonthKey(),
            workspaceId,
            categoryId: cat?.id,
            limitAmount: op.limitAmount,
          });
          undoBudgetIds.push(budget.id);
          appliedCount += 1;
          summaryParts.push(`تم ضبط ميزانية ${formatCurrency(op.limitAmount)}`);
        } else if (op.kind === "add_recurring") {
          const workspaceId = resolveWorkspaceId(op.workspaceHint);
          const walletId = resolveWalletId(op.walletHint);
          const categoryId = resolveCategoryId(op.categoryName, op.type);
          const today = new Date();
          const dueDay = op.dueDay ?? today.getDate();
          const nextDueDate =
            op.nextDueDate ||
            toLocalDateISO(
              new Date(
                today.getFullYear(),
                today.getMonth(),
                Math.min(dueDay, new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate())
              )
            );
          const item = await ateqoRepo.createRecurringItem({
            title: op.title,
            type: op.type,
            amount: op.amount,
            workspaceId,
            walletId,
            categoryId,
            cadence: op.cadence ?? "monthly",
            dueDay,
            nextDueDate,
            isActive: true,
            notes: op.notes,
          });
          undoRecurringIds.push(item.id);
          appliedCount += 1;
          summaryParts.push(`تمت إضافة التزام "${item.title}"`);
        } else if (op.kind === "update_recurring") {
          const patch: Record<string, unknown> = {};
          if (op.title !== undefined) patch.title = op.title;
          if (op.amount !== undefined) patch.amount = op.amount;
          if (op.cadence !== undefined) patch.cadence = op.cadence;
          if (op.dueDay !== undefined) patch.dueDay = op.dueDay;
          if (op.nextDueDate !== undefined) patch.nextDueDate = op.nextDueDate;
          if (op.isActive !== undefined) patch.isActive = op.isActive;
          if (op.workspaceHint) patch.workspaceId = resolveWorkspaceId(op.workspaceHint);
          if (op.walletHint) patch.walletId = resolveWalletId(op.walletHint);
          await ateqoRepo.updateRecurringItem(op.recurringId, patch);
          appliedCount += 1;
          summaryParts.push("تم تعديل الالتزام المتكرر");
        } else if (op.kind === "pay_recurring") {
          const walletId = op.walletHint ? resolveWalletId(op.walletHint) : undefined;
          const res = await ateqoRepo.payRecurringItem(op.recurringId, walletId);
          undoTxIds.push(res.transaction.id);
          appliedCount += 1;
          summaryParts.push(`تم دفع ${res.recurring.title}`);
        } else if (op.kind === "add_wallet") {
          const wal = await ateqoRepo.createWallet({
            name: op.name,
            type: op.walletType ?? "custom",
            openingBalance: op.openingBalance ?? 0,
            color: op.color,
          });
          undoWalletIds.push(wal.id);
          appliedCount += 1;
          summaryParts.push(`تمت إضافة محفظة "${wal.name}"`);
        } else if (op.kind === "update_wallet") {
          const patch: { name?: string; openingBalance?: number } = {};
          if (op.name !== undefined) patch.name = op.name;
          if (op.openingBalance !== undefined) patch.openingBalance = op.openingBalance;
          await ateqoRepo.updateWallet(op.walletId, patch);
          appliedCount += 1;
          summaryParts.push("تم تعديل المحفظة");
        } else if (op.kind === "add_workspace") {
          const ws = await ateqoRepo.createWorkspace({
            name: op.name,
            color: op.color,
          });
          undoWorkspaceIds.push(ws.id);
          appliedCount += 1;
          summaryParts.push(`تمت إضافة مساحة "${ws.name}"`);
        } else if (op.kind === "update_workspace") {
          const patch: { name?: string; color?: string } = {};
          if (op.name !== undefined) patch.name = op.name;
          if (op.color !== undefined) patch.color = op.color;
          await ateqoRepo.updateWorkspace(op.workspaceId, patch);
          appliedCount += 1;
          summaryParts.push("تم تعديل مساحة العمل");
        } else if (op.kind === "add_category") {
          const cat = await ateqoRepo.createCategory({
            name: op.name,
            kind: op.categoryKind ?? "expense",
            workspaceScope: op.workspaceScope ?? "all",
            icon: "Tag",
            color: op.color ?? "#16423C",
          });
          appliedCount += 1;
          summaryParts.push(`تمت إضافة تصنيف "${cat.name}"`);
        } else if (op.kind === "update_settings") {
          const patch: Partial<{
            autoSaveVoice: boolean;
            activeWorkspaceId: string;
            defaultWalletId: string;
          }> = {};
          if (typeof op.autoSaveVoice === "boolean") patch.autoSaveVoice = op.autoSaveVoice;
          if (op.activeWorkspaceHint) {
            patch.activeWorkspaceId =
              normalizeArabic(op.activeWorkspaceHint) === "الكل" ||
              op.activeWorkspaceHint === "all"
                ? "all"
                : resolveWorkspaceId(op.activeWorkspaceHint);
          }
          if (op.defaultWalletHint) {
            patch.defaultWalletId = resolveWalletId(op.defaultWalletHint);
          }
          await ateqoRepo.updateSettings(patch);
          appliedCount += 1;
          summaryParts.push("تم تحديث الإعدادات");
        } else if (op.kind === "delete_transactions" && allowDestructive) {
          if (op.targetIds.length > 0) {
            await ateqoRepo.deleteTransactionsBatch(op.targetIds);
            appliedCount += op.targetIds.length;
            summaryParts.push(`تم حذف ${op.targetIds.length} معاملة`);
          }
        } else if (op.kind === "delete_debt" && allowDestructive) {
          await ateqoRepo.deleteDebt(op.debtId);
          appliedCount += 1;
          summaryParts.push("تم حذف الدين");
        } else if (op.kind === "delete_budget" && allowDestructive) {
          await ateqoRepo.deleteBudget(op.budgetId);
          appliedCount += 1;
          summaryParts.push("تم حذف الميزانية");
        } else if (op.kind === "delete_recurring" && allowDestructive) {
          await ateqoRepo.deleteRecurringItem(op.recurringId);
          appliedCount += 1;
          summaryParts.push("تم حذف الالتزام المتكرر");
        } else if (op.kind === "delete_wallet" && allowDestructive) {
          await ateqoRepo.archiveWallet(op.walletId, true);
          appliedCount += 1;
          summaryParts.push("تم حذف المحفظة");
        } else if (op.kind === "delete_workspace" && allowDestructive) {
          await ateqoRepo.archiveWorkspace(op.workspaceId, true);
          appliedCount += 1;
          summaryParts.push("تم حذف مساحة العمل");
        }
      }

      return {
        appliedCount,
        undoTxIds,
        undoBudgetIds,
        undoRecurringIds,
        undoWalletIds,
        undoWorkspaceIds,
        summaryParts,
      };
    },
    [
      activeWorkspaceId,
      workspaces,
      settings.defaultWalletId,
      wallets,
      categories,
      resolveWalletId,
      resolveWorkspaceId,
      resolveCategoryId,
    ]
  );

  const sendMessage = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      if (!text || sending) return;

      const userBubble: ChatBubble = {
        id: `u-${Date.now()}`,
        role: "user",
        text,
        createdAt: new Date().toISOString(),
      };

      const history: AIChatHistoryMessage[] = bubbles
        .slice(-10)
        .map((b) => ({ role: b.role, text: b.text }));

      setBubbles((prev) => [...prev, userBubble]);
      setInput("");
      setSending(true);

      try {
        const snapshot = buildAIChatSnapshot(data);
        const res: AIChatResponse = await chatWithAI(text, history, snapshot);

        const hasDestructive = res.operations.some((op) => DESTRUCTIVE_KINDS.has(op.kind));
        const needsConfirm = res.requiresConfirmation || hasDestructive;

        let actionStatus: BubbleActionStatus = "none";
        let actionSummary: string | undefined;
        let undoTxIds: string[] = [];
        let undoBudgetIds: string[] = [];
        let undoRecurringIds: string[] = [];
        let undoWalletIds: string[] = [];
        let undoWorkspaceIds: string[] = [];

        if (res.operations.length > 0) {
          if (needsConfirm) {
            actionStatus = "pending_confirm";
          } else {
            const exec = await executeOperations(res.operations, false);
            if (exec.appliedCount > 0) {
              actionStatus = "applied";
              actionSummary = exec.summaryParts.join(" · ");
              undoTxIds = exec.undoTxIds;
              undoBudgetIds = exec.undoBudgetIds;
              undoRecurringIds = exec.undoRecurringIds;
              undoWalletIds = exec.undoWalletIds;
              undoWorkspaceIds = exec.undoWorkspaceIds;
            }
          }
        }

        const assistantBubble: ChatBubble = {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: res.reply,
          createdAt: new Date().toISOString(),
          mode: res.mode,
          summaryCard: res.summaryCard,
          operations: res.operations,
          requiresConfirmation: needsConfirm,
          actionStatus,
          actionSummary,
          undoTxIds,
          undoBudgetIds,
          undoRecurringIds,
          undoWalletIds,
          undoWorkspaceIds,
        };

        setBubbles((prev) => [...prev, assistantBubble]);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "تعذر الاتصال بمساعد عتيقو دلوقتي، جرب تاني.";
        setBubbles((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: "assistant",
            text: msg,
            createdAt: new Date().toISOString(),
            mode: "fallback",
            actionStatus: "failed",
          },
        ]);
      } finally {
        setSending(false);
      }
    },
    [sending, bubbles, data, executeOperations]
  );

  const handleConfirmOperation = async (bubble: ChatBubble) => {
    if (!bubble.operations || bubble.operations.length === 0) return;
    try {
      const exec = await executeOperations(bubble.operations, true);
      const isDeleteOnly = bubble.operations.every((op) => DESTRUCTIVE_KINDS.has(op.kind));

      setBubbles((prev) =>
        prev.map((b) =>
          b.id === bubble.id
            ? {
                ...b,
                actionStatus: "confirmed",
                actionSummary: isDeleteOnly
                  ? exec.summaryParts.join(" · ") || "تم الحذف"
                  : exec.summaryParts.join(" · ") || "تم التنفيذ",
                undoTxIds: exec.undoTxIds,
                undoBudgetIds: exec.undoBudgetIds,
                undoRecurringIds: exec.undoRecurringIds,
                undoWalletIds: exec.undoWalletIds,
                undoWorkspaceIds: exec.undoWorkspaceIds,
              }
            : b
        )
      );
      onNotify(isDeleteOnly ? "تم الحذف بنجاح" : "تم تنفيذ العملية بنجاح");
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "حصلت مشكلة أثناء التنفيذ.");
    }
  };

  const handleCancelOperation = (bubbleId: string) => {
    setBubbles((prev) =>
      prev.map((b) =>
        b.id === bubbleId
          ? { ...b, actionStatus: "cancelled", actionSummary: "تم الإلغاء" }
          : b
      )
    );
  };

  const handleUndoBubble = async (bubble: ChatBubble) => {
    try {
      if (bubble.undoTxIds && bubble.undoTxIds.length > 0) {
        await ateqoRepo.deleteTransactionsBatch(bubble.undoTxIds);
      }
      if (bubble.undoBudgetIds && bubble.undoBudgetIds.length > 0) {
        for (const id of bubble.undoBudgetIds) {
          await ateqoRepo.deleteBudget(id);
        }
      }
      if (bubble.undoRecurringIds && bubble.undoRecurringIds.length > 0) {
        for (const id of bubble.undoRecurringIds) {
          await ateqoRepo.deleteRecurringItem(id);
        }
      }
      if (bubble.undoWalletIds && bubble.undoWalletIds.length > 0) {
        for (const id of bubble.undoWalletIds) {
          await ateqoRepo.archiveWallet(id, true);
        }
      }
      if (bubble.undoWorkspaceIds && bubble.undoWorkspaceIds.length > 0) {
        for (const id of bubble.undoWorkspaceIds) {
          await ateqoRepo.archiveWorkspace(id, true);
        }
      }
      setBubbles((prev) =>
        prev.map((b) =>
          b.id === bubble.id
            ? { ...b, actionStatus: "undone", actionSummary: "تم التراجع" }
            : b
        )
      );
      onNotify("تم التراجع عن العملية.");
    } catch {
      onNotify("تعذر التراجع عن العملية.");
    }
  };

  const handleVoiceResult = useCallback(
    async (result: RecordingResult) => {
      const live = result.liveTranscript?.trim();
      if (live) {
        await sendMessage(live);
        return;
      }

      // Fallback when browser doesn't support live Web Speech API transcript
      setSending(true);
      try {
        const ctx: AIParseContextPayload = {
          activeWorkspaceId,
          activeWorkspaceName:
            workspaces.find((w) => w.id === activeWorkspaceId)?.name ?? "الكل",
          workspaces: workspaces.map((w) => ({ id: w.id, name: w.name, slug: w.slug })),
          wallets: wallets.map((w) => ({ id: w.id, name: w.name, type: w.type })),
          categories: categories.map((c) => ({ id: c.id, name: c.name, kind: c.kind })),
          clientNowISO: new Date().toISOString(),
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        };
        const parsed = await parseVoiceWithAI(result.blob, ctx);
        setSending(false);
        if (parsed.transcript?.trim()) {
          await sendMessage(parsed.transcript.trim());
        } else {
          onNotify("مسمعتش كلام واضح، جرب تتكلم تاني أو اكتب رسالتك.");
        }
      } catch (err) {
        setSending(false);
        onNotify(
          err instanceof Error
            ? err.message
            : "تعذر فهم الصوت في المتصفح ده، جرب الكتابة."
        );
      }
    },
    [activeWorkspaceId, workspaces, wallets, categories, sendMessage, onNotify]
  );

  const startVoiceRecording = async () => {
    if (isRecording || sending) return;
    setLiveTranscript("");
    setDurationMs(0);

    const recorder = new AudioRecorder({
      barCount: 18,
      onAmplitude: (next) => setBars(next),
      onDuration: (ms) => setDurationMs(ms),
      onLiveTranscript: (txt) => setLiveTranscript(txt),
      onAutoStop: (result) => {
        recorderRef.current = null;
        setIsRecording(false);
        setBars([]);
        handleVoiceResult(result);
      },
      onError: (err) => {
        recorderRef.current = null;
        setIsRecording(false);
        setBars([]);
        onNotify(err.message);
      },
    });

    recorderRef.current = recorder;
    try {
      await recorder.start();
      setIsRecording(true);
    } catch (err) {
      const msg =
        err instanceof AudioRecorderError
          ? err.message
          : "تعذر تشغيل المايكروفون.";
      onNotify(msg);
    }
  };

  const stopVoiceRecording = async () => {
    if (!recorderRef.current) return;
    try {
      const result = await recorderRef.current.stop();
      recorderRef.current = null;
      setIsRecording(false);
      setBars([]);
      await handleVoiceResult(result);
    } catch (err) {
      setIsRecording(false);
      setBars([]);
      onNotify(err instanceof Error ? err.message : "تعذر إنهاء التسجيل.");
    }
  };

  const cancelVoiceRecording = () => {
    recorderRef.current?.cancel();
    recorderRef.current = null;
    setIsRecording(false);
    setLiveTranscript("");
    setBars([]);
  };

  const handleClearHistory = () => {
    setBubbles([]);
    localStorage.removeItem(STORAGE_KEY);
    onNotify("تم مسح سجل المحادثة.");
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    sendMessage(input);
  };

  if (!open) return null;

  const panelContent = (
    <div
      role={embedded ? "region" : "dialog"}
      aria-modal={embedded ? undefined : true}
      aria-label="مساعد عتيقو الذكي"
      onClick={embedded ? undefined : (e) => e.stopPropagation()}
      className={
        embedded
          ? "w-full h-[calc(100dvh-13.25rem-var(--ateqo-safe-top)-var(--ateqo-safe-bottom))] min-h-[360px] rounded-3xl bg-surface border border-border shadow-[0_6px_28px_rgba(26,25,22,0.06)] flex flex-col overflow-hidden"
          : "w-full sm:max-w-xl h-[calc(92dvh-var(--ateqo-safe-top))] sm:h-[85dvh] ateqo-sheet flex flex-col overflow-hidden"
      }
    >
      {/* Header */}
      <div className="px-4 py-3.5 bg-surface border-b border-border space-y-3 shrink-0">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-brand text-[#FAF9F5] flex items-center justify-center shrink-0">
              {drawerMode === "live" ? (
                <Headphones className="w-5 h-5" />
              ) : (
                <AnimChatSparkIcon active size={20} />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="text-[15px] font-bold text-ink truncate">مساعد عتيقو</h2>
              <p className="text-[13px] text-ink-muted truncate">
                {drawerMode === "live"
                  ? "محادثة صوتية مباشرة بالعامية المصرية (Gemini 3.8 Live)"
                  : "اسأل عن أي يوم أو مصروف، أو أضف واحذف بالكلام"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {drawerMode === "chat" && bubbles.length > 0 && (
              <button
                type="button"
                onClick={handleClearHistory}
                title="مسح المحادثة"
                className="group inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[13px] font-semibold bg-surface-muted hover:bg-expense-soft text-ink-muted hover:text-expense ateqo-transition cursor-pointer"
              >
                <AnimTrashIcon size={15} />
                <span className="hidden sm:inline">مسح</span>
              </button>
            )}
            {!embedded && (
              <button
                type="button"
                onClick={onClose}
                aria-label="إغلاق"
                className="p-2 rounded-xl bg-surface-muted hover:bg-border/60 text-ink-muted hover:text-ink ateqo-transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

          {/* Mode Switcher: Text Chat vs Gemini 3.8 Live Voice */}
          <div
            role="tablist"
            aria-label="وضع المحادثة"
            className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-surface-muted"
          >
            <button
              type="button"
              role="tab"
              aria-selected={drawerMode === "chat"}
              onClick={() => setDrawerMode("chat")}
              className={`py-2 px-3 rounded-lg text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 ateqo-transition cursor-pointer ${
                drawerMode === "chat"
                  ? "bg-surface text-ink shadow-xs"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              <MessageSquareText className="w-4 h-4" />
              <span>شات كتابي</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={drawerMode === "live"}
              onClick={() => {
                cancelVoiceRecording();
                setDrawerMode("live");
              }}
              className={`py-2 px-3 rounded-lg text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 ateqo-transition cursor-pointer ${
                drawerMode === "live"
                  ? "bg-brand text-[#FAF9F5] shadow-xs"
                  : "text-ink-muted hover:text-brand"
              }`}
            >
              {liveActive ? (
                <span className="w-2 h-2 rounded-full bg-[#86EFAC] animate-pulse" />
              ) : (
                <Radio className="w-4 h-4" />
              )}
              <span>رد صوتي مباشر (Live)</span>
            </button>
          </div>
        </div>

        {drawerMode === "live" ? (
          <AteqoLiveVoicePanel
            data={data}
            onNotify={onNotify}
            onSyncTurnToChat={handleSyncLiveTurn}
            onActiveChange={setLiveActive}
          />
        ) : (
          <>
            {/* Quick Suggestion Row */}
            <div className="px-4 py-2.5 bg-canvas border-b border-border flex items-center gap-2 overflow-x-auto no-scrollbar shrink-0">
              {QUICK_SUGGESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={sending}
                  onClick={() => sendMessage(q)}
                  className="px-3 py-1.5 rounded-xl text-[13px] font-medium whitespace-nowrap bg-surface hover:bg-brand-soft/65 text-ink-muted hover:text-brand border border-border hover:border-brand/30 ateqo-transition cursor-pointer shrink-0 disabled:opacity-50"
                >
                  {q}
                </button>
              ))}
            </div>

            {/* Messages Feed */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-canvas">
              {bubbles.length === 0 && (
                <div className="py-10 px-4 text-center space-y-3.5">
                  <div className="w-14 h-14 mx-auto rounded-2xl bg-brand-soft text-brand flex items-center justify-center">
                    <AnimChatSparkIcon active size={26} />
                  </div>
                  <h3 className="text-lg font-bold text-ink">أهلاً بيك في مساعد عتيقو</h3>
                  <p className="text-sm text-ink-muted max-w-sm mx-auto leading-relaxed">
                    اسألني عن مصاريف النهارده أو امبارح، الديون اللي ليك أو عليك، أو اطلب مني أضيف معاملة أو أحذف غلطة بالكتابة أو بالصوت.
                  </p>
                  <button
                    type="button"
                    onClick={() => setDrawerMode("live")}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold bg-brand hover:bg-brand-hover text-[#FAF9F5] shadow-[0_6px_16px_rgba(22,66,60,0.2)] ateqo-transition active:scale-[0.98] cursor-pointer"
                  >
                    <Headphones className="w-4 h-4" />
                    <span>جرّب المحادثة الصوتية المباشرة (Gemini 3.8 Live)</span>
                  </button>
                </div>
              )}

          {bubbles.map((bubble) => {
            if (bubble.role === "user") {
              return (
                <div key={bubble.id} className="flex justify-start">
                  <div className="max-w-[85%] px-4 py-3 rounded-2xl rounded-tr-sm bg-brand text-[#FAF9F5] shadow-[0_4px_14px_rgba(22,66,60,0.16)] space-y-1">
                    <p className="text-[15px] font-medium leading-relaxed">{bubble.text}</p>
                    <p className="text-[13px] text-[#FAF9F5]/70 tabular-nums">
                      {formatTime(bubble.createdAt)}
                    </p>
                  </div>
                </div>
              );
            }

            const pendingOps =
              bubble.actionStatus === "pending_confirm" ? bubble.operations ?? [] : [];
            const deleteTxOp = pendingOps.find((o) => o.kind === "delete_transactions");
            const deleteDebtOp = pendingOps.find((o) => o.kind === "delete_debt");
            const deleteBudgetOps = pendingOps.filter((o) => o.kind === "delete_budget");
            const deleteRecurringOps = pendingOps.filter((o) => o.kind === "delete_recurring");
            const deleteWalletOps = pendingOps.filter((o) => o.kind === "delete_wallet");
            const deleteWorkspaceOps = pendingOps.filter((o) => o.kind === "delete_workspace");
            const hasAnyDeleteOp = pendingOps.some((o) => DESTRUCTIVE_KINDS.has(o.kind));

            return (
              <div key={bubble.id} className="flex justify-end">
                <div className="max-w-[92%] w-full sm:w-auto sm:min-w-[280px] p-4 rounded-2xl rounded-tl-sm bg-surface border border-border shadow-[0_2px_10px_rgba(26,25,22,0.04)] space-y-3">
                  {/* Top Metadata */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-brand">
                      {bubble.mode === "live" ? (
                        <>
                          <Volume2 className="w-3.5 h-3.5" />
                          <span>مساعد عتيقو (رد صوتي Live)</span>
                        </>
                      ) : bubble.mode === "gemini" ? (
                        <>
                          <AnimChatSparkIcon size={14} />
                          <span>مساعد عتيقو</span>
                        </>
                      ) : (
                        <>
                          <WifiOff className="w-3.5 h-3.5 text-accent" />
                          <span className="text-accent">مساعد محلي</span>
                        </>
                      )}
                    </span>
                    <span className="text-[13px] text-ink-subtle tabular-nums">
                      {formatTime(bubble.createdAt)}
                    </span>
                  </div>

                  {/* Reply */}
                  <p className="text-[15px] text-ink leading-relaxed whitespace-pre-line">
                    {bubble.text}
                  </p>

                  {/* Optional Summary Section */}
                  {bubble.summaryCard && (
                    <div className="p-3.5 rounded-xl bg-surface-muted/70 space-y-3">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="text-sm font-bold text-ink">
                          {bubble.summaryCard.title}
                        </p>
                        <span className="text-[13px] font-semibold text-brand shrink-0">
                          {bubble.summaryCard.periodLabel}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 divide-x divide-x-reverse divide-border/80 text-center">
                        <div className="px-1.5">
                          <p className="text-[13px] text-ink-muted">إيرادات</p>
                          <p className="text-base sm:text-lg font-extrabold text-income ateqo-num mt-0.5">
                            {formatCurrency(bubble.summaryCard.income)}
                          </p>
                        </div>
                        <div className="px-1.5">
                          <p className="text-[13px] text-ink-muted">مصروفات</p>
                          <p className="text-base sm:text-lg font-extrabold text-expense ateqo-num mt-0.5">
                            {formatCurrency(bubble.summaryCard.expense)}
                          </p>
                        </div>
                        <div className="px-1.5">
                          <p className="text-[13px] text-ink-muted">الصافي</p>
                          <p
                            className={`text-base sm:text-lg font-extrabold ateqo-num mt-0.5 ${
                              bubble.summaryCard.net < 0 ? "text-expense" : "text-brand"
                            }`}
                          >
                            {formatCurrency(bubble.summaryCard.net, {
                              showSign: bubble.summaryCard.net !== 0,
                            })}
                          </p>
                        </div>
                      </div>

                      {bubble.summaryCard.highlights.length > 0 && (
                        <ul className="space-y-1.5 pt-2.5 border-t border-border/80">
                          {bubble.summaryCard.highlights.map((h, i) => (
                            <li
                              key={i}
                              className="text-[13px] text-ink-muted flex items-start gap-2"
                            >
                              <span className="w-1.5 h-1.5 rounded-full bg-brand shrink-0 mt-2" />
                              <span>{h}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}

                  {/* Applied + Undo */}
                  {bubble.actionStatus === "applied" && (
                    <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-border">
                      <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-income">
                        <AnimCheckIcon active size={16} />
                        <span>{bubble.actionSummary || "تم التنفيذ"}</span>
                      </span>

                      {((bubble.undoTxIds && bubble.undoTxIds.length > 0) ||
                        (bubble.undoBudgetIds && bubble.undoBudgetIds.length > 0) ||
                        (bubble.undoRecurringIds && bubble.undoRecurringIds.length > 0) ||
                        (bubble.undoWalletIds && bubble.undoWalletIds.length > 0) ||
                        (bubble.undoWorkspaceIds && bubble.undoWorkspaceIds.length > 0)) && (
                        <button
                          type="button"
                          onClick={() => handleUndoBubble(bubble)}
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-xl text-[13px] font-semibold bg-accent-soft hover:bg-accent/20 text-accent ateqo-transition cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>تراجع</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Pending Confirmation (Destructive or Confirmable) */}
                  {bubble.actionStatus === "pending_confirm" && (
                    <div className="p-3.5 rounded-xl bg-expense-soft/75 space-y-3">
                      <div className="flex items-center gap-1.5 text-sm font-bold text-expense">
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>تأكيد قبل التنفيذ</span>
                      </div>

                      {deleteTxOp && deleteTxOp.kind === "delete_transactions" && (
                        <div className="space-y-1.5">
                          {deleteTxOp.targetIds.map((id) => {
                            const tx = txMap.get(id);
                            if (!tx) {
                              return (
                                <p key={id} className="text-[13px] text-ink-muted">
                                  معاملة ({id})
                                </p>
                              );
                            }
                            return (
                              <div
                                key={id}
                                className="px-3 py-2 rounded-xl bg-surface flex items-center justify-between gap-2 text-[13px]"
                              >
                                <div className="min-w-0">
                                  <p className="font-semibold text-ink truncate">
                                    {tx.note || tx.categoryName || "معاملة"}
                                  </p>
                                  <p className="text-[13px] text-ink-muted">
                                    {walletMap.get(tx.walletId)?.name ?? "محفظة"} ·{" "}
                                    {formatRelativeDate(tx.occurredAt)}
                                  </p>
                                </div>
                                <span className="font-bold tabular-nums text-expense shrink-0">
                                  {formatCurrency(tx.amount)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {deleteDebtOp && deleteDebtOp.kind === "delete_debt" && (
                        <div className="px-3 py-2 rounded-xl bg-surface flex items-center justify-between gap-2 text-[13px]">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <UserRound className="w-4 h-4 text-accent shrink-0" />
                            <span className="font-semibold text-ink truncate">
                              {debtMap.get(deleteDebtOp.debtId)?.counterpartyName ?? "سجل دين"}
                            </span>
                          </div>
                          <span className="font-bold tabular-nums text-accent shrink-0">
                            {formatCurrency(
                              debtMap.get(deleteDebtOp.debtId)?.remainingAmount ?? 0
                            )}
                          </span>
                        </div>
                      )}

                      {deleteBudgetOps.map((op) => {
                        const bItem = budgetMap.get(op.budgetId);
                        return (
                          <div
                            key={op.budgetId}
                            className="px-3 py-2 rounded-xl bg-surface flex items-center justify-between gap-2 text-[13px]"
                          >
                            <span className="font-semibold text-ink truncate">
                              ميزانية{" "}
                              {bItem ? workspaceMap.get(bItem.workspaceId)?.name ?? "" : ""}
                            </span>
                            <span className="font-bold tabular-nums text-expense shrink-0">
                              {bItem ? formatCurrency(bItem.limitAmount) : op.reason}
                            </span>
                          </div>
                        );
                      })}

                      {deleteRecurringOps.map((op) => {
                        const rItem = recurringMap.get(op.recurringId);
                        return (
                          <div
                            key={op.recurringId}
                            className="px-3 py-2 rounded-xl bg-surface flex items-center justify-between gap-2 text-[13px]"
                          >
                            <span className="font-semibold text-ink truncate">
                              {rItem?.title ?? "التزام متكرر"}
                            </span>
                            <span className="font-bold tabular-nums text-expense shrink-0">
                              {rItem ? formatCurrency(rItem.amount) : op.reason}
                            </span>
                          </div>
                        );
                      })}

                      {deleteWalletOps.map((op) => (
                        <div
                          key={op.walletId}
                          className="px-3 py-2 rounded-xl bg-surface flex items-center justify-between gap-2 text-[13px]"
                        >
                          <span className="font-semibold text-ink truncate">
                            محفظة: {walletMap.get(op.walletId)?.name ?? op.walletId}
                          </span>
                          <span className="text-[13px] font-semibold text-expense">
                            أرشفة وحذف
                          </span>
                        </div>
                      ))}

                      {deleteWorkspaceOps.map((op) => (
                        <div
                          key={op.workspaceId}
                          className="px-3 py-2 rounded-xl bg-surface flex items-center justify-between gap-2 text-[13px]"
                        >
                          <span className="font-semibold text-ink truncate">
                            مساحة عمل: {workspaceMap.get(op.workspaceId)?.name ?? op.workspaceId}
                          </span>
                          <span className="text-[13px] font-semibold text-expense">
                            أرشفة وحذف
                          </span>
                        </div>
                      ))}

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => handleConfirmOperation(bubble)}
                          className="flex-1 py-2.5 px-3 rounded-xl text-sm font-bold bg-expense hover:bg-[#A62E3A] text-white ateqo-transition cursor-pointer"
                        >
                          {hasAnyDeleteOp ? "تأكيد الحذف" : "تأكيد"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCancelOperation(bubble.id)}
                          className="py-2.5 px-4 rounded-xl text-sm font-semibold bg-surface hover:bg-surface-muted text-ink border border-border ateqo-transition cursor-pointer"
                        >
                          إلغاء
                        </button>
                      </div>
                    </div>
                  )}

                  {(bubble.actionStatus === "confirmed" ||
                    bubble.actionStatus === "cancelled" ||
                    bubble.actionStatus === "undone") &&
                    bubble.actionSummary && (
                      <p className="text-[13px] font-semibold text-ink-muted pt-2 border-t border-border">
                        {bubble.actionSummary}
                      </p>
                    )}
                </div>
              </div>
            );
          })}

          {sending && (
            <div className="flex justify-end">
              <div className="px-4 py-2.5 rounded-2xl bg-surface border border-border inline-flex items-center gap-2 text-sm font-medium text-ink-muted">
                <Loader2 className="w-4 h-4 text-brand animate-spin" />
                <span>عتيقو بيفكر...</span>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Bottom Composer */}
        <div className="p-3 bg-surface border-t border-border shrink-0">
          {isRecording ? (
            <div className="p-3.5 rounded-2xl bg-brand-soft/65 border border-brand/25 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <AnimMicIcon active animated size={18} className="text-brand shrink-0" />
                  <span className="text-sm font-semibold text-ink truncate">
                    {liveTranscript ? `"${liveTranscript}"` : "اتكلم دلوقتي..."}
                  </span>
                </div>
                <span className="text-sm font-bold tabular-nums text-brand shrink-0">
                  {formatRecDuration(durationMs)}
                </span>
              </div>

              <div className="h-8 flex items-center justify-center gap-1.5">
                {(bars.length > 0 ? bars : Array.from({ length: 18 }, () => 0.2)).map(
                  (lvl, i) => (
                    <span
                      key={i}
                      style={{ height: `${Math.round(Math.max(18, lvl * 100))}%` }}
                      className={`w-1.5 rounded-full transition-[height] duration-75 ${
                        lvl > 0.6 || i % 5 === 2 ? "bg-accent" : "bg-brand"
                      }`}
                    />
                  )
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={cancelVoiceRecording}
                  className="px-4 py-2.5 rounded-xl text-sm font-semibold bg-expense-soft hover:bg-expense/15 text-expense ateqo-transition cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="button"
                  onClick={stopVoiceRecording}
                  className="flex-1 py-2.5 px-4 rounded-xl text-sm font-bold bg-brand hover:bg-brand-hover text-[#FAF9F5] flex items-center justify-center gap-2 ateqo-transition cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>إرسال الصوت</span>
                </button>
              </div>
            </div>
          ) : (
            <form
              onSubmit={handleSubmit}
              className="flex items-center gap-2 p-1.5 rounded-2xl bg-surface-muted/70 border border-border focus-within:bg-surface focus-within:border-brand/60 ateqo-transition"
            >
              <input
                type="text"
                value={input}
                disabled={sending}
                onChange={(e) => setInput(e.target.value)}
                placeholder="اسأل عتيقو أو اطلب إضافة أو حذف..."
                className="flex-1 min-w-0 bg-transparent px-3 py-2 text-[15px] text-ink placeholder:text-ink-subtle focus:outline-none"
              />

              {input.trim() ? (
                <button
                  type="submit"
                  disabled={sending}
                  aria-label="إرسال"
                  className="w-10 h-10 rounded-xl bg-brand hover:bg-brand-hover text-[#FAF9F5] flex items-center justify-center shrink-0 ateqo-transition active:scale-95 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-4 h-4 -scale-x-100" />
                </button>
              ) : (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    disabled={sending}
                    onClick={() => setDrawerMode("live")}
                    aria-label="محادثة صوتية مباشرة مع عتيقو"
                    title="رد صوتي مباشر (Gemini 3.8 Live)"
                    className="w-10 h-10 rounded-xl bg-brand-soft hover:bg-brand text-brand hover:text-[#FAF9F5] flex items-center justify-center shrink-0 ateqo-transition active:scale-95 cursor-pointer disabled:opacity-50"
                  >
                    <Headphones className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={sending}
                    onClick={startVoiceRecording}
                    aria-label="إملاء صوتي"
                    title="سجّل رسالة صوتية"
                    className="group w-10 h-10 rounded-xl bg-brand hover:bg-brand-hover text-[#FAF9F5] flex items-center justify-center shrink-0 ateqo-transition active:scale-95 cursor-pointer disabled:opacity-50"
                  >
                    <AnimMicIcon size={19} />
                  </button>
                </div>
              )}
            </form>
          )}
        </div>
          </>
        )}
      </div>
  );

  if (embedded) {
    return panelContent;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1A1916]/45 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      {panelContent}
    </div>
  );
}

export default AteqoChatDrawer;
