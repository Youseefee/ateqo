import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  AlertTriangle,
  Camera,
  ImagePlus,
  Maximize2,
  RotateCcw,
  ScanLine,
  Send,
  Square,
  UserRound,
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
import {
  AnimChatSparkIcon,
  AnimCheckIcon,
  AnimMicIcon,
  AnimTrashIcon,
  AteqoEmblemIcon,
} from "@/components/ui/AnimatedIcons";
import { toLocalDateISO, toMonthKey } from "@/db/calculations";
import { ateqoRepo } from "@/db/repository";
import { enqueueVoiceBlob } from "@/db/voiceQueue";
import { useAteqoData } from "@/hooks/useAteqoData";
import {
  AIClientError,
  chatWithAI,
  parseReceiptWithAI,
  parseVoiceWithAI,
} from "@/services/aiClient";
import {
  AudioRecorder,
  AudioRecorderError,
  type RecordingResult,
} from "@/services/audioRecorder";
import { buildAIChatSnapshot } from "@/utils/chatSnapshot";
import { formatCurrency, formatRelativeDate, formatTime } from "@/utils/format";
import { compressReceiptImage } from "@/utils/imageCompress";

export interface AteqoChatDrawerProps {
  open: boolean;
  embedded?: boolean;
  inline?: boolean;
  autoStartVoiceId?: number;
  initialTextTrigger?: { id: number; text: string } | null;
  onExpand?: () => void;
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
  "ملخص النهارده",
  "صرفت كام الشهر ده؟",
  "مين عليه فلوس ليا؟",
  "إيه الجمعيات القريبة؟",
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
  embedded = false,
  inline = false,
  autoStartVoiceId = 0,
  initialTextTrigger = null,
  onExpand,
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

  const [bubbles, setBubbles] = useState<ChatBubble[]>(() => loadStoredBubbles());
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [receiptPickerOpen, setReceiptPickerOpen] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [bars, setBars] = useState<number[]>([]);
  const [durationMs, setDurationMs] = useState(0);

  const recorderRef = useRef<AudioRecorder | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const lastVoiceIdRef = useRef<number>(0);
  const lastTextIdRef = useRef<number>(0);

  useEffect(() => {
    saveStoredBubbles(bubbles);
  }, [bubbles]);

  useEffect(() => {
    if (open && (!inline || bubbles.length > 0)) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [open, inline, bubbles.length, sending]);

  useEffect(() => {
    return () => {
      recorderRef.current?.cancel();
    };
  }, []);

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
        const needsConfirm =
          res.requiresConfirmation || hasDestructive || res.operations.length > 0;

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

  const buildParseContext = useCallback((): AIParseContextPayload => {
    return {
      activeWorkspaceId,
      activeWorkspaceName:
        workspaces.find((w) => w.id === activeWorkspaceId)?.name ?? "الكل",
      workspaces: workspaces.map((w) => ({ id: w.id, name: w.name, slug: w.slug })),
      wallets: wallets.map((w) => ({ id: w.id, name: w.name, type: w.type })),
      categories: categories.map((c) => ({ id: c.id, name: c.name, kind: c.kind })),
      clientNowISO: new Date().toISOString(),
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    };
  }, [activeWorkspaceId, workspaces, wallets, categories]);

  const handleVoiceResult = useCallback(
    async (result: RecordingResult) => {
      const live = result.liveTranscript?.trim();
      if (live) {
        await sendMessage(live);
        return;
      }

      setSending(true);
      try {
        const parsed = await parseVoiceWithAI(result.blob, buildParseContext());
        setSending(false);
        if (parsed.transcript?.trim()) {
          await sendMessage(parsed.transcript.trim());
        } else {
          onNotify("مسمعتش كلام واضح، جرب تتكلم تاني.");
        }
      } catch (err) {
        setSending(false);
        const isNet =
          !navigator.onLine ||
          (err instanceof AIClientError &&
            (err.code === "NETWORK" || err.code === "TIMEOUT"));
        if (isNet) {
          await enqueueVoiceBlob({
            audioBlob: result.blob,
            mimeType: result.mimeType,
            durationMs: result.durationMs,
            workspaceId: activeWorkspaceId,
          });
          onNotify("مفيش نت، اتحفظ التسجيل وهيتبعت أول ما النت يرجع.");
        } else {
          onNotify(
            err instanceof Error ? err.message : "تعذر فهم الصوت، جرب تاني."
          );
        }
      }
    },
    [activeWorkspaceId, buildParseContext, sendMessage, onNotify]
  );

  const handleReceiptPick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || sending || isRecording) return;
    setReceiptPickerOpen(false);

    if (!navigator.onLine) {
      onNotify("محتاج نت عشان بوت عتيقو يقرأ الفاتورة.");
      return;
    }

    const userBubble: ChatBubble = {
      id: `u-receipt-${Date.now()}`,
      role: "user",
      text: "فاتورة ممسوحة بالكاميرا",
      createdAt: new Date().toISOString(),
    };
    setBubbles((prev) => [...prev, userBubble]);
    setSending(true);

    try {
      const compressed = await compressReceiptImage(file, {
        maxDimension: 1600,
        quality: 0.84,
      });
      const parsed = await parseReceiptWithAI(compressed, buildParseContext());

      if (parsed.drafts.length === 0) {
        setBubbles((prev) => [
          ...prev,
          {
            id: `a-receipt-${Date.now()}`,
            role: "assistant",
            text: parsed.assistantReply || "مقدرتش أطلع مبلغ واضح من الفاتورة.",
            createdAt: new Date().toISOString(),
            mode: parsed.mode,
          },
        ]);
        return;
      }

      const fallbackWs =
        activeWorkspaceId !== "all" ? activeWorkspaceId : workspaces[0]?.id || "ws-personal";
      const fallbackWal = settings.defaultWalletId || wallets[0]?.id || "wal-cash";
      const res = await ateqoRepo.addDraftTransactions(parsed.drafts, {
        fallbackWorkspaceId: fallbackWs,
        fallbackWalletId: fallbackWal,
        source: "receipt",
        transcript: parsed.transcript,
      });

      setBubbles((prev) => [
        ...prev,
        {
          id: `a-receipt-${Date.now()}`,
          role: "assistant",
          text: parsed.assistantReply || `تم تسجيل الفاتورة (${parsed.transcript}).`,
          createdAt: new Date().toISOString(),
          mode: parsed.mode,
          actionStatus: "applied",
          actionSummary: `تمت إضافة ${res.transactions.length} معاملة`,
          undoTxIds: res.createdIds,
        },
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "تعذر قراءة الفاتورة، جرب تاني.";
      setBubbles((prev) => [
        ...prev,
        {
          id: `err-receipt-${Date.now()}`,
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
  };

  const startVoiceRecording = useCallback(async () => {
    if (isRecording || sending) return;
    setReceiptPickerOpen(false);
    setLiveTranscript("");
    setDurationMs(0);

    const recorder = new AudioRecorder({
      barCount: 18,
      autoStopOnSilenceMs: 2400,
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
  }, [isRecording, sending, handleVoiceResult, onNotify]);

  useEffect(() => {
    if (open && autoStartVoiceId > 0 && autoStartVoiceId !== lastVoiceIdRef.current) {
      lastVoiceIdRef.current = autoStartVoiceId;
      void startVoiceRecording();
    }
  }, [open, autoStartVoiceId, startVoiceRecording]);

  useEffect(() => {
    if (
      open &&
      initialTextTrigger &&
      initialTextTrigger.id !== lastTextIdRef.current &&
      initialTextTrigger.text.trim()
    ) {
      lastTextIdRef.current = initialTextTrigger.id;
      void sendMessage(initialTextTrigger.text);
    }
  }, [open, initialTextTrigger, sendMessage]);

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

  const isInlineOrEmbedded = inline || embedded;
  const showMessagesFeed = !inline || bubbles.length > 0 || sending;

  const panelContent = (
    <div
      role={isInlineOrEmbedded ? "region" : "dialog"}
      aria-modal={isInlineOrEmbedded ? undefined : true}
      aria-label="بوت عتيقو"
      onClick={isInlineOrEmbedded ? undefined : (e) => e.stopPropagation()}
      className={
        inline
          ? "w-full rounded-[24px] bg-surface border border-border-strong/70 shadow-[0_10px_30px_rgba(22,66,60,0.09)] flex flex-col overflow-hidden animate-ateqo-card"
          : embedded
            ? "w-full flex-1 min-h-0 bg-canvas flex flex-col overflow-hidden"
            : "w-full sm:max-w-xl h-[calc(92dvh-var(--ateqo-safe-top))] sm:h-[85dvh] ateqo-sheet flex flex-col overflow-hidden"
      }
    >
      {/* Branded Gradient Header (hidden in full-screen Bot tab) */}
      {!embedded && (
        <div className="relative overflow-hidden px-4 py-3.5 bg-gradient-to-l from-[#16423C] via-[#14584B] to-[#1A6E5A] text-[#FAF9F5] shrink-0">
          <svg
            aria-hidden="true"
            viewBox="0 0 360 90"
            fill="none"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.12]"
          >
            <circle cx="36" cy="18" r="54" fill="#FFFFFF" />
            <circle cx="320" cy="82" r="64" fill="#FFFFFF" fillOpacity="0.55" />
          </svg>

          <div className="relative flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/16 text-[#FAF9F5] ring-1 ring-white/20">
                <AteqoEmblemIcon size={21} className="w-[21px] h-[21px]" />
                <span
                  aria-hidden="true"
                  className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-[#34D399] ring-2 ring-[#16423C]"
                />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h2 className="text-[16px] font-extrabold text-white leading-tight truncate">
                    بوت عتيقو
                  </h2>
                  <span className="rounded-full bg-white/16 px-2 py-0.5 text-[10px] font-bold text-[#86EFAC] shrink-0">
                    ذكي
                  </span>
                </div>
                <p className="text-[11px] sm:text-[12px] text-[#FAF9F5]/80 truncate mt-0.5">
                  سجّل مصاريفك واسأل بالصوت والكتابة والفواتير
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {inline && onExpand && (
                <button
                  type="button"
                  onClick={onExpand}
                  title="توسيع المحادثة"
                  aria-label="توسيع المحادثة"
                  className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/15 hover:bg-white/25 text-white ateqo-transition active:scale-95 cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" />
                </button>
              )}
              {bubbles.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearHistory}
                  title="مسح المحادثة"
                  aria-label="مسح المحادثة"
                  className="flex h-8 px-2.5 items-center gap-1 rounded-xl text-[12px] font-bold bg-white/15 hover:bg-expense/80 text-white ateqo-transition active:scale-95 cursor-pointer"
                >
                  <AnimTrashIcon size={14} />
                  <span className="hidden sm:inline">مسح</span>
                </button>
              )}
              {!isInlineOrEmbedded && (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="إغلاق"
                  className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/15 hover:bg-white/25 text-white ateqo-transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Quick Suggestion Chips (hidden in full-screen Bot tab) */}
      {!embedded && (
        <div className="px-3.5 py-2.5 bg-canvas/85 border-b border-border/80 flex items-center gap-1.5 overflow-x-auto no-scrollbar shrink-0">
          {QUICK_SUGGESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={sending}
              onClick={() => sendMessage(q)}
              className="px-3 py-1.5 rounded-full text-[12px] font-semibold whitespace-nowrap bg-surface hover:bg-brand-soft text-ink-muted hover:text-brand border border-border hover:border-brand/35 shadow-[0_1px_3px_rgba(26,25,22,0.04)] ateqo-transition active:scale-95 cursor-pointer shrink-0 disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>
      )}

      {/* Messages Feed */}
      {showMessagesFeed && (
        <div
          className={`overflow-y-auto px-3.5 sm:px-4 py-4 space-y-3.5 bg-canvas ${
            inline
              ? "max-h-[340px]"
              : "flex-1 min-h-0 flex flex-col"
          }`}
        >
          {embedded && bubbles.length > 0 && (
            <div className="flex justify-end shrink-0">
              <button
                type="button"
                onClick={handleClearHistory}
                title="مسح المحادثة"
                aria-label="مسح المحادثة"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-surface hover:bg-expense-soft text-ink-muted hover:text-expense border border-border ateqo-transition active:scale-95 cursor-pointer"
              >
                <AnimTrashIcon size={13} />
                <span>مسح المحادثة</span>
              </button>
            </div>
          )}

          {!inline && bubbles.length === 0 && (
            <div className="flex-1 flex flex-col items-center justify-center py-8 px-4 text-center space-y-4 animate-ateqo-fade-up">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-gradient-to-br from-brand to-[#147A5E] text-[#FAF9F5] flex items-center justify-center shadow-[0_10px_26px_rgba(22,66,60,0.24)]">
                <AteqoEmblemIcon size={32} />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-lg sm:text-xl font-extrabold text-ink">
                  أهلاً بيك في بوت عتيقو
                </h3>
                <p className="text-[13px] sm:text-[14px] text-ink-muted max-w-xs mx-auto leading-relaxed">
                  دوس على المايك وقول مصاريفك، صوّر فاتورة، أو اسأل عن أي حساب.
                </p>
              </div>
              <button
                type="button"
                onClick={startVoiceRecording}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-2xl text-[14px] font-bold bg-gradient-to-l from-[#16423C] to-[#147A5E] hover:opacity-95 text-[#FAF9F5] shadow-[0_6px_18px_rgba(22,66,60,0.24)] ateqo-transition active:scale-[0.98] cursor-pointer"
              >
                <AnimMicIcon size={18} />
                <span>سجّل بصوتك الآن</span>
              </button>
            </div>
          )}

          {bubbles.map((bubble) => {
            if (bubble.role === "user") {
              return (
                <div key={bubble.id} className="flex justify-start animate-ateqo-fade-up">
                  <div className="max-w-[85%] px-3.5 py-2.5 rounded-2xl rounded-tr-sm bg-gradient-to-br from-[#16423C] to-[#147A5E] text-[#FAF9F5] shadow-[0_4px_14px_rgba(22,66,60,0.18)] space-y-1">
                    <p className="text-[14px] sm:text-[15px] font-medium leading-relaxed">
                      {bubble.text}
                    </p>
                    <p className="text-[11px] text-[#FAF9F5]/70 tabular-nums">
                      {formatTime(bubble.createdAt)}
                    </p>
                  </div>
                </div>
              );
            }

            const pendingOps =
              bubble.actionStatus === "pending_confirm" ? bubble.operations ?? [] : [];
            const addTxOps = pendingOps.filter((o) => o.kind === "add_transactions");
            const addRecurringOps = pendingOps.filter((o) => o.kind === "add_recurring");
            const addBudgetOps = pendingOps.filter((o) => o.kind === "add_budget");
            const settleDebtOps = pendingOps.filter((o) => o.kind === "settle_debt");
            const deleteTxOp = pendingOps.find((o) => o.kind === "delete_transactions");
            const deleteDebtOp = pendingOps.find((o) => o.kind === "delete_debt");
            const deleteBudgetOps = pendingOps.filter((o) => o.kind === "delete_budget");
            const deleteRecurringOps = pendingOps.filter((o) => o.kind === "delete_recurring");
            const deleteWalletOps = pendingOps.filter((o) => o.kind === "delete_wallet");
            const deleteWorkspaceOps = pendingOps.filter((o) => o.kind === "delete_workspace");
            const hasAnyDeleteOp = pendingOps.some((o) => DESTRUCTIVE_KINDS.has(o.kind));

            return (
              <div key={bubble.id} className="flex justify-end animate-ateqo-fade-up">
                <div className="max-w-[92%] w-full sm:w-auto sm:min-w-[270px] p-3.5 rounded-2xl rounded-tl-sm bg-surface border border-border/90 shadow-[0_4px_16px_rgba(26,25,22,0.05)] space-y-2.5">
                  {/* Top Metadata */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-brand">
                      {bubble.mode === "gemini" || bubble.mode === "live" ? (
                        <>
                          <span className="flex h-5 w-5 items-center justify-center rounded-md bg-brand-soft text-brand">
                            <AnimChatSparkIcon size={12} />
                          </span>
                          <span>بوت عتيقو</span>
                        </>
                      ) : (
                        <>
                          <WifiOff className="w-3.5 h-3.5 text-accent" />
                          <span className="text-accent">وضع محلي</span>
                        </>
                      )}
                    </span>
                    <span className="text-[11px] text-ink-subtle tabular-nums">
                      {formatTime(bubble.createdAt)}
                    </span>
                  </div>

                  {/* Reply */}
                  <p className="text-[14px] sm:text-[15px] text-ink leading-relaxed whitespace-pre-line">
                    {bubble.text}
                  </p>

                  {/* Optional Summary Section */}
                  {bubble.summaryCard && (
                    <div className="p-3 rounded-2xl bg-canvas border border-border/80 space-y-2.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="text-[13px] font-bold text-ink">
                          {bubble.summaryCard.title}
                        </p>
                        <span className="rounded-full bg-brand-soft px-2 py-0.5 text-[11px] font-bold text-brand shrink-0">
                          {bubble.summaryCard.periodLabel}
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-1.5 text-center">
                        <div className="rounded-xl bg-income-soft/75 px-1.5 py-2">
                          <p className="text-[11px] font-semibold text-income/85">إيرادات</p>
                          <p className="text-[14px] sm:text-base font-extrabold text-income ateqo-num mt-0.5 truncate">
                            {formatCurrency(bubble.summaryCard.income)}
                          </p>
                        </div>
                        <div className="rounded-xl bg-expense-soft/75 px-1.5 py-2">
                          <p className="text-[11px] font-semibold text-expense/85">مصروفات</p>
                          <p className="text-[14px] sm:text-base font-extrabold text-expense ateqo-num mt-0.5 truncate">
                            {formatCurrency(bubble.summaryCard.expense)}
                          </p>
                        </div>
                        <div className="rounded-xl bg-brand-soft/75 px-1.5 py-2">
                          <p className="text-[11px] font-semibold text-brand/85">الصافي</p>
                          <p
                            className={`text-[14px] sm:text-base font-extrabold ateqo-num mt-0.5 truncate ${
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
                        <ul className="space-y-1 pt-2 border-t border-border/70">
                          {bubble.summaryCard.highlights.map((h, i) => (
                            <li
                              key={i}
                              className="text-[12px] text-ink-muted flex items-start gap-2"
                            >
                              <span className="w-1.5 h-1.5 rounded-full bg-brand shrink-0 mt-1.5" />
                              <span>{h}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}

                  {/* Applied + Undo */}
                  {bubble.actionStatus === "applied" && (
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-border/80">
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-income-soft px-2.5 py-1 text-[12px] font-bold text-income">
                        <AnimCheckIcon active size={14} />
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
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[12px] font-bold bg-accent-soft hover:bg-accent/20 text-accent ateqo-transition active:scale-95 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>تراجع</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Pending Confirmation (Review before saving / deleting) */}
                  {bubble.actionStatus === "pending_confirm" && (
                    <div
                      className={`p-3 rounded-xl space-y-2.5 border ${
                        hasAnyDeleteOp
                          ? "bg-expense-soft/75 border-expense/20"
                          : "bg-brand-soft/65 border-brand/20"
                      }`}
                    >
                      <div
                        className={`flex items-center gap-1.5 text-[13px] font-bold ${
                          hasAnyDeleteOp ? "text-expense" : "text-brand"
                        }`}
                      >
                        {hasAnyDeleteOp ? (
                          <AlertTriangle className="w-4 h-4 shrink-0" />
                        ) : (
                          <AnimCheckIcon size={16} className="shrink-0" />
                        )}
                        <span>
                          {hasAnyDeleteOp ? "تأكيد قبل الحذف" : "مراجعة الطلب قبل التسجيل"}
                        </span>
                      </div>

                      {addTxOps.map((op, opIdx) =>
                        op.kind === "add_transactions" ? (
                          <div key={`add-tx-${opIdx}`} className="space-y-1.5">
                            {op.drafts.map((d) => {
                              const typeLabel =
                                d.type === "income"
                                  ? "إيراد"
                                  : d.type === "transfer"
                                    ? "تحويل"
                                    : d.type === "debt_receivable"
                                      ? "آجل ليك"
                                      : d.type === "debt_payable"
                                        ? "دين عليك"
                                        : "مصروف";
                              const isIncome = d.type === "income" || d.type === "debt_settlement_in";
                              return (
                                <div
                                  key={d.tempId}
                                  className="px-3 py-2 rounded-xl bg-surface border border-border/70 flex items-center justify-between gap-2 text-[12px]"
                                >
                                  <div className="min-w-0">
                                    <p className="font-bold text-ink truncate">
                                      {d.note || d.categoryName || typeLabel}
                                    </p>
                                    <p className="text-[11px] text-ink-muted truncate">
                                      {typeLabel} · {d.categoryName} · {d.workspaceHint} · {d.walletHint}
                                    </p>
                                  </div>
                                  <span
                                    className={`font-extrabold tabular-nums shrink-0 ${
                                      isIncome ? "text-income" : "text-expense"
                                    }`}
                                  >
                                    {formatCurrency(d.amount)}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        ) : null
                      )}

                      {addRecurringOps.map((op, i) =>
                        op.kind === "add_recurring" ? (
                          <div
                            key={`add-rec-${i}`}
                            className="px-3 py-2 rounded-xl bg-surface border border-border/70 flex items-center justify-between gap-2 text-[12px]"
                          >
                            <span className="font-bold text-ink truncate">التزام: {op.title}</span>
                            <span className="font-extrabold tabular-nums text-brand shrink-0">
                              {formatCurrency(op.amount)}
                            </span>
                          </div>
                        ) : null
                      )}

                      {addBudgetOps.map((op, i) =>
                        op.kind === "add_budget" ? (
                          <div
                            key={`add-bud-${i}`}
                            className="px-3 py-2 rounded-xl bg-surface border border-border/70 flex items-center justify-between gap-2 text-[12px]"
                          >
                            <span className="font-bold text-ink truncate">
                              ميزانية {op.categoryName || op.workspaceHint}
                            </span>
                            <span className="font-extrabold tabular-nums text-brand shrink-0">
                              {formatCurrency(op.limitAmount)}
                            </span>
                          </div>
                        ) : null
                      )}

                      {settleDebtOps.map((op, i) =>
                        op.kind === "settle_debt" ? (
                          <div
                            key={`settle-${i}`}
                            className="px-3 py-2 rounded-xl bg-surface border border-border/70 flex items-center justify-between gap-2 text-[12px]"
                          >
                            <span className="font-bold text-ink truncate">
                              سداد دين: {debtMap.get(op.debtId)?.counterpartyName ?? "دين"}
                            </span>
                            <span className="font-extrabold tabular-nums text-income shrink-0">
                              {formatCurrency(op.amount)}
                            </span>
                          </div>
                        ) : null
                      )}

                      {deleteTxOp && deleteTxOp.kind === "delete_transactions" && (
                        <div className="space-y-1.5">
                          {deleteTxOp.targetIds.map((id) => {
                            const tx = txMap.get(id);
                            if (!tx) {
                              return (
                                <p key={id} className="text-[12px] text-ink-muted">
                                  معاملة ({id})
                                </p>
                              );
                            }
                            return (
                              <div
                                key={id}
                                className="px-3 py-2 rounded-xl bg-surface flex items-center justify-between gap-2 text-[12px]"
                              >
                                <div className="min-w-0">
                                  <p className="font-semibold text-ink truncate">
                                    {tx.note || tx.categoryName || "معاملة"}
                                  </p>
                                  <p className="text-[11px] text-ink-muted">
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
                        <div className="px-3 py-2 rounded-xl bg-surface flex items-center justify-between gap-2 text-[12px]">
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
                            className="px-3 py-2 rounded-xl bg-surface flex items-center justify-between gap-2 text-[12px]"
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
                            className="px-3 py-2 rounded-xl bg-surface flex items-center justify-between gap-2 text-[12px]"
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
                          className="px-3 py-2 rounded-xl bg-surface flex items-center justify-between gap-2 text-[12px]"
                        >
                          <span className="font-semibold text-ink truncate">
                            محفظة: {walletMap.get(op.walletId)?.name ?? op.walletId}
                          </span>
                          <span className="text-[12px] font-semibold text-expense">
                            أرشفة
                          </span>
                        </div>
                      ))}

                      {deleteWorkspaceOps.map((op) => (
                        <div
                          key={op.workspaceId}
                          className="px-3 py-2 rounded-xl bg-surface flex items-center justify-between gap-2 text-[12px]"
                        >
                          <span className="font-semibold text-ink truncate">
                            مساحة: {workspaceMap.get(op.workspaceId)?.name ?? op.workspaceId}
                          </span>
                          <span className="text-[12px] font-semibold text-expense">
                            أرشفة
                          </span>
                        </div>
                      ))}

                      <div className="flex items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => handleConfirmOperation(bubble)}
                          className={`flex-1 py-2 px-3 rounded-xl text-[13px] font-bold text-white ateqo-transition cursor-pointer ${
                            hasAnyDeleteOp
                              ? "bg-expense hover:bg-[#A62E3A]"
                              : "bg-brand hover:bg-brand-hover"
                          }`}
                        >
                          {hasAnyDeleteOp ? "تأكيد الحذف" : "تأكيد وتسجيل"}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCancelOperation(bubble.id)}
                          className="py-2 px-4 rounded-xl text-[13px] font-semibold bg-surface hover:bg-surface-muted text-ink border border-border ateqo-transition cursor-pointer"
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
                      <p className="text-[12px] font-semibold text-ink-muted pt-2 border-t border-border/80">
                        {bubble.actionSummary}
                      </p>
                    )}
                </div>
              </div>
            );
          })}

          {sending && (
            <div className="flex justify-end animate-ateqo-fade-up">
              <div className="px-3.5 py-2.5 rounded-2xl rounded-tl-sm bg-surface border border-border inline-flex items-center gap-2 text-[13px] font-semibold text-ink-muted shadow-xs">
                <span className="flex items-center gap-1" aria-hidden="true">
                  <span className="h-1.5 w-1.5 rounded-full bg-brand animate-bounce [animation-delay:-0.2s]" />
                  <span className="h-1.5 w-1.5 rounded-full bg-brand animate-bounce [animation-delay:-0.1s]" />
                  <span className="h-1.5 w-1.5 rounded-full bg-brand animate-bounce" />
                </span>
                <span>بوت عتيقو بيفكر...</span>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>
      )}

      {/* Bottom Composer Dock */}
      <div className="p-3 bg-surface border-t border-border/80 shrink-0">
        {isRecording ? (
          <div className="p-3.5 rounded-2xl bg-gradient-to-br from-brand-soft/90 to-surface border border-brand/30 space-y-3 animate-ateqo-fade-up">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="h-2.5 w-2.5 rounded-full bg-expense animate-pulse shrink-0" />
                <span className="text-[13px] font-bold text-ink truncate">
                  {liveTranscript ? `"${liveTranscript}"` : "اتكلم دلوقتي..."}
                </span>
              </div>
              <span className="rounded-full bg-brand/12 px-2.5 py-0.5 text-[12px] font-extrabold tabular-nums text-brand shrink-0">
                {formatRecDuration(durationMs)}
              </span>
            </div>

            <div className="h-9 flex items-center justify-center gap-1.5">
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
                className="px-4 py-2.5 rounded-xl text-[13px] font-bold bg-expense-soft hover:bg-expense/15 text-expense ateqo-transition cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={stopVoiceRecording}
                className="flex-1 py-2.5 px-4 rounded-xl text-[13px] font-bold bg-gradient-to-l from-[#16423C] to-[#147A5E] hover:opacity-95 text-[#FAF9F5] shadow-[0_4px_14px_rgba(22,66,60,0.24)] flex items-center justify-center gap-2 ateqo-transition active:scale-[0.98] cursor-pointer"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>إرسال الصوت</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleReceiptPick}
              className="hidden"
            />
            <input
              ref={galleryInputRef}
              type="file"
              accept="image/*"
              onChange={handleReceiptPick}
              className="hidden"
            />

            {receiptPickerOpen && !sending && (
              <div className="grid grid-cols-2 gap-2 p-2 rounded-2xl bg-surface-muted/80 border border-border animate-ateqo-fade-up">
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-[12px] font-bold bg-brand hover:bg-brand-hover text-[#FAF9F5] cursor-pointer active:scale-[0.98] ateqo-transition"
                >
                  <Camera className="w-4 h-4 shrink-0" />
                  <span>تصوير فاتورة</span>
                </button>
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl text-[12px] font-bold bg-surface hover:bg-brand-soft text-ink hover:text-brand border border-border cursor-pointer active:scale-[0.98] ateqo-transition"
                >
                  <ImagePlus className="w-4 h-4 shrink-0" />
                  <span>من المعرض</span>
                </button>
              </div>
            )}

            <form
              onSubmit={handleSubmit}
              className="flex items-center gap-1.5 p-1.5 rounded-2xl bg-canvas border border-border-strong/70 focus-within:bg-surface focus-within:border-brand/70 shadow-[0_2px_10px_rgba(26,25,22,0.04)] ateqo-transition"
            >
              <button
                type="button"
                disabled={sending}
                onClick={() => setReceiptPickerOpen((v) => !v)}
                aria-label="مسح فاتورة"
                title="مسح فاتورة"
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ateqo-transition active:scale-95 cursor-pointer disabled:opacity-50 ${
                  receiptPickerOpen
                    ? "bg-accent text-white shadow-xs"
                    : "bg-accent-soft text-accent hover:bg-accent hover:text-white"
                }`}
              >
                <ScanLine className="w-[18px] h-[18px]" />
              </button>

              <input
                type="text"
                value={input}
                disabled={sending}
                onChange={(e) => setInput(e.target.value)}
                placeholder="قول أو اكتب لبوت عتيقو..."
                className="flex-1 min-w-0 bg-transparent px-2 py-2 text-[14px] sm:text-[15px] text-ink placeholder:text-ink-subtle focus:outline-none"
              />

              {input.trim() ? (
                <button
                  type="submit"
                  disabled={sending}
                  aria-label="إرسال"
                  className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#16423C] to-[#147A5E] text-[#FAF9F5] flex items-center justify-center shrink-0 shadow-[0_4px_12px_rgba(22,66,60,0.22)] ateqo-transition active:scale-95 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-4 h-4 -scale-x-100" />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={sending}
                  onClick={startVoiceRecording}
                  aria-label="تسجيل صوتي"
                  title="سجّل بصوتك"
                  className="group w-10 h-10 rounded-xl bg-gradient-to-br from-[#16423C] to-[#147A5E] hover:opacity-95 text-[#FAF9F5] flex items-center justify-center shrink-0 shadow-[0_4px_14px_rgba(22,66,60,0.26)] ateqo-transition active:scale-95 cursor-pointer disabled:opacity-50"
                >
                  <AnimMicIcon size={19} />
                </button>
              )}
            </form>
          </div>
        )}
      </div>
    </div>
  );

  if (isInlineOrEmbedded) {
    return panelContent;
  }

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-[#1A1916]/45 backdrop-blur-xs p-0 sm:p-4"
      onClick={onClose}
    >
      {panelContent}
    </div>
  );
}

export default AteqoChatDrawer;
