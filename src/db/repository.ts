import {
  DEFAULT_CATEGORIES,
  DEFAULT_SETTINGS,
  DEFAULT_WALLETS,
  DEFAULT_WORKSPACES,
} from "@shared/defaults";
import { AteqoBackupSchema } from "@shared/schemas";
import type {
  AppSettings,
  AteqoBackupPayload,
  Budget,
  Category,
  Counterparty,
  DebtDirection,
  DebtRecord,
  DebtSettlement,
  EntrySource,
  ParsedDraftTransaction,
  RecurringCadence,
  RecurringItem,
  Transaction,
  TransactionType,
  Wallet,
  WalletType,
  Workspace,
} from "@shared/types";
import { toLocalDateISO } from "./calculations";
import { db, type AteqoDB } from "./dexie";

function generateId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function normalizeArabic(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي");
}

function advanceDueDate(currentISO: string, cadence: RecurringCadence, dueDay: number): string {
  const [y, m, d] = currentISO.split("-").map(Number);
  const base = new Date(y || new Date().getFullYear(), (m || 1) - 1, d || 1);

  if (cadence === "weekly") {
    base.setDate(base.getDate() + 7);
    return toLocalDateISO(base);
  }
  if (cadence === "yearly") {
    base.setFullYear(base.getFullYear() + 1);
    return toLocalDateISO(base);
  }
  // monthly
  const targetMonth = base.getMonth() + 1;
  const targetYear = base.getFullYear() + Math.floor(targetMonth / 12);
  const normalizedMonth = targetMonth % 12;
  const maxDayInMonth = new Date(targetYear, normalizedMonth + 1, 0).getDate();
  const clampedDay = Math.min(Math.max(1, dueDay || d || 1), maxDayInMonth);
  return toLocalDateISO(new Date(targetYear, normalizedMonth, clampedDay));
}

export interface AddTransactionInput {
  type: TransactionType;
  amount: number;
  workspaceId: string;
  walletId: string;
  toWalletId?: string;
  categoryId?: string;
  categoryName?: string;
  categoryPath?: string;
  workerName?: string;
  payrollKind?: Transaction["payrollKind"];
  incomeSource?: Transaction["incomeSource"];
  counterpartyId?: string;
  counterpartyName?: string;
  debtId?: string;
  affectsWallet?: boolean;
  note: string;
  transcript?: string;
  source: EntrySource;
  occurredAt?: string;
}

export interface AddTransferInput {
  amount: number;
  fromWalletId: string;
  toWalletId: string;
  workspaceId: string;
  note?: string;
  occurredAt?: string;
  source?: EntrySource;
}

export interface CreateDebtInput {
  workspaceId: string;
  counterpartyName: string;
  counterpartyPhone?: string;
  direction: DebtDirection;
  amount: number;
  description: string;
  walletId: string;
  affectsWallet?: boolean;
  dueDate?: string;
  occurredAt?: string;
  source?: EntrySource;
  transcript?: string;
}

export interface SettleDebtInput {
  debtId: string;
  amount: number;
  walletId: string;
  note?: string;
  settledAt?: string;
}

export interface DraftCommitDefaults {
  fallbackWorkspaceId: string;
  fallbackWalletId: string;
  source: EntrySource;
  transcript?: string;
}

export interface DraftCommitResult {
  transactions: Transaction[];
  createdIds: string[];
  createdDebtIds: string[];
}

export interface IAteqoRepository {
  // Workspaces
  createWorkspace(input: {
    name: string;
    icon?: string;
    color?: string;
    isCapitalProject?: boolean;
    capitalAmount?: number;
  }): Promise<Workspace>;
  updateWorkspace(
    id: string,
    patch: Partial<Pick<Workspace, "name" | "icon" | "color" | "isCapitalProject" | "capitalAmount">>
  ): Promise<void>;
  archiveWorkspace(id: string, archived?: boolean): Promise<void>;

  // Wallets
  createWallet(input: {
    name: string;
    type?: WalletType;
    openingBalance?: number;
    icon?: string;
    color?: string;
  }): Promise<Wallet>;
  updateWallet(
    id: string,
    patch: Partial<Pick<Wallet, "name" | "openingBalance" | "icon" | "color" | "type">>
  ): Promise<void>;
  archiveWallet(id: string, archived?: boolean): Promise<void>;

  // Categories
  createCategory(input: Omit<Category, "id" | "isDefault">): Promise<Category>;

  // Transactions
  addTransaction(input: AddTransactionInput): Promise<Transaction>;
  addDraftTransactions(
    drafts: ParsedDraftTransaction[],
    defaults: DraftCommitDefaults
  ): Promise<DraftCommitResult>;
  addTransfer(input: AddTransferInput): Promise<Transaction>;
  updateTransaction(id: string, patch: Partial<Transaction>): Promise<void>;
  deleteTransaction(id: string): Promise<void>;
  deleteTransactionsBatch(ids: string[]): Promise<void>;

  // Counterparties & Debts
  findOrCreateCounterparty(name: string, workspaceId?: string, phone?: string): Promise<Counterparty>;
  updateCounterparty(id: string, patch: Partial<Pick<Counterparty, "name" | "phone" | "notes">>): Promise<void>;
  createDebt(input: CreateDebtInput): Promise<{ debt: DebtRecord; transaction: Transaction }>;
  settleDebt(input: SettleDebtInput): Promise<{
    debt: DebtRecord;
    settlement: DebtSettlement;
    transaction: Transaction;
  }>;
  deleteDebt(debtId: string): Promise<void>;

  // Budgets
  upsertBudget(input: {
    id?: string;
    month: string;
    workspaceId: string;
    categoryId?: string;
    limitAmount: number;
    warningThreshold?: number;
  }): Promise<Budget>;
  deleteBudget(id: string): Promise<void>;

  // Recurring
  createRecurringItem(
    input: Omit<RecurringItem, "id" | "createdAt" | "updatedAt">
  ): Promise<RecurringItem>;
  updateRecurringItem(id: string, patch: Partial<RecurringItem>): Promise<void>;
  deleteRecurringItem(id: string): Promise<void>;
  payRecurringItem(
    recurringId: string,
    walletId?: string
  ): Promise<{ recurring: RecurringItem; transaction: Transaction }>;

  // Settings
  setActiveWorkspace(workspaceId: string): Promise<void>;
  updateSettings(patch: Partial<Omit<AppSettings, "id">>): Promise<void>;

  // Backup & Reset
  exportBackup(): Promise<AteqoBackupPayload>;
  importBackup(raw: string | unknown): Promise<void>;
  resetAllData(): Promise<void>;
}

export class DexieAteqoRepository implements IAteqoRepository {
  constructor(private readonly database: AteqoDB = db) {}

  async createWorkspace(input: {
    name: string;
    icon?: string;
    color?: string;
    isCapitalProject?: boolean;
    capitalAmount?: number;
  }): Promise<Workspace> {
    const now = new Date().toISOString();
    const ws: Workspace = {
      id: generateId("ws"),
      name: input.name.trim(),
      slug: `custom-${Date.now().toString(36)}`,
      icon: input.icon ?? "Briefcase",
      color: input.color ?? "#5C4FB3",
      isDefault: false,
      ...(input.isCapitalProject !== undefined ? { isCapitalProject: input.isCapitalProject } : {}),
      ...(typeof input.capitalAmount === "number"
        ? { capitalAmount: roundMoney(Math.max(0, input.capitalAmount)) }
        : {}),
      archived: false,
      createdAt: now,
    };
    await this.database.workspaces.put(ws);
    return ws;
  }

  async updateWorkspace(
    id: string,
    patch: Partial<Pick<Workspace, "name" | "icon" | "color" | "isCapitalProject" | "capitalAmount">>
  ): Promise<void> {
    const sanitized = { ...patch };
    if (typeof sanitized.capitalAmount === "number") {
      sanitized.capitalAmount = roundMoney(Math.max(0, sanitized.capitalAmount));
    }
    await this.database.workspaces.update(id, sanitized);
  }

  async archiveWorkspace(id: string, archived = true): Promise<void> {
    await this.database.workspaces.update(id, { archived });
  }

  async createWallet(input: {
    name: string;
    type?: WalletType;
    openingBalance?: number;
    icon?: string;
    color?: string;
  }): Promise<Wallet> {
    const now = new Date().toISOString();
    const wallet: Wallet = {
      id: generateId("wal"),
      name: input.name.trim(),
      type: input.type ?? "custom",
      openingBalance: roundMoney(Number(input.openingBalance) || 0),
      currency: "EGP",
      icon: input.icon ?? "Wallet",
      color: input.color ?? "#34D399",
      isDefault: false,
      archived: false,
      createdAt: now,
    };
    await this.database.wallets.put(wallet);
    return wallet;
  }

  async updateWallet(
    id: string,
    patch: Partial<Pick<Wallet, "name" | "openingBalance" | "icon" | "color" | "type">>
  ): Promise<void> {
    const sanitized = { ...patch };
    if (typeof sanitized.openingBalance === "number") {
      sanitized.openingBalance = roundMoney(sanitized.openingBalance);
    }
    await this.database.wallets.update(id, sanitized);
  }

  async archiveWallet(id: string, archived = true): Promise<void> {
    await this.database.wallets.update(id, { archived });
  }

  async createCategory(input: Omit<Category, "id" | "isDefault">): Promise<Category> {
    const category: Category = {
      ...input,
      id: generateId("cat"),
      isDefault: false,
    };
    await this.database.categories.put(category);
    return category;
  }

  async addTransaction(input: AddTransactionInput): Promise<Transaction> {
    const now = new Date().toISOString();
    const tx: Transaction = {
      id: generateId("tx"),
      type: input.type,
      amount: roundMoney(Math.abs(Number(input.amount) || 0)),
      currency: "EGP",
      workspaceId: input.workspaceId,
      walletId: input.walletId,
      toWalletId: input.toWalletId,
      categoryId: input.categoryId,
      categoryName: input.categoryName,
      ...(input.categoryPath ? { categoryPath: input.categoryPath } : {}),
      ...(input.workerName ? { workerName: input.workerName } : {}),
      ...(input.payrollKind ? { payrollKind: input.payrollKind } : {}),
      ...(input.incomeSource ? { incomeSource: input.incomeSource } : {}),
      counterpartyId: input.counterpartyId,
      counterpartyName: input.counterpartyName,
      debtId: input.debtId,
      affectsWallet: input.affectsWallet,
      note: input.note.trim(),
      transcript: input.transcript,
      source: input.source,
      occurredAt: input.occurredAt ?? now,
      createdAt: now,
      updatedAt: now,
    };
    await this.database.transactions.put(tx);
    return tx;
  }

  private resolveWorkspaceId(
    hint: string | undefined,
    workspaces: Workspace[],
    fallbackId: string
  ): string {
    if (!hint) return fallbackId;
    const norm = normalizeArabic(hint);
    const match = workspaces.find(
      (w) =>
        w.id === hint ||
        normalizeArabic(w.slug) === norm ||
        normalizeArabic(w.name) === norm ||
        normalizeArabic(w.name).includes(norm)
    );
    return match?.id ?? fallbackId;
  }

  private resolveWalletId(hint: string | undefined, wallets: Wallet[], fallbackId: string): string {
    if (!hint) return fallbackId;
    const norm = normalizeArabic(hint);
    const match = wallets.find(
      (w) =>
        w.id === hint ||
        normalizeArabic(w.type) === norm ||
        normalizeArabic(w.name) === norm ||
        normalizeArabic(w.name).includes(norm)
    );
    return match?.id ?? fallbackId;
  }

  private inferCategoryIdFromText(
    text: string,
    desiredKind: "income" | "expense",
    workspaceHint?: string
  ): string | undefined {
    const raw = text.trim();
    if (!raw) return undefined;

    if (desiredKind === "income") {
      if (/(?:مبيعات|بعت|المحل|الدرج|مكسب)/.test(raw)) return "cat-sales";
      if (/(?:دين|ديون|راجع|سددلي)/.test(raw)) return "cat-inc-debt-return";
      if (/(?:مرتب|راتب|قبض|معاش)/.test(raw)) return "cat-salary";
      if (/(?:فريلانس|شغل\s*إضافي|عمول[ةه]|بونص)/.test(raw)) return "cat-freelance";
      if (/(?:مشروع)/.test(raw)) return "cat-inc-project";
      return undefined;
    }

    const isShop =
      workspaceHint === "shop" ||
      workspaceHint === "ws-shop" ||
      /(?:المحل|للمحل|محل|الدرج)/.test(raw);

    if (/(?:زكاه|زكاة)/.test(raw)) return "cat-tree-zakah";
    if (/(?:صدق[ةه]|تبرع|لله)/.test(raw)) return "cat-tree-sadaqah";
    if (/(?:كهربا|كهرباء|مي[ةه]|مياه|غاز|نت|انترنت|إنترنت|فاتور[ةه]|فواتير|تليفون|باق[ةه]|شحن)/.test(raw)) {
      return "cat-bills";
    }
    if (/(?:إيجار|ايجار)/.test(raw)) return "cat-rent";
    if (/(?:قسط|أقساط|اقساط|اشتراك|جمعي[ةه]|التزام)/.test(raw)) return "cat-installments";
    if (/(?:بضاع[ةه]|توريد|مشتريات\s*المحل|جمل[ةه]|كرتون[ةه])/.test(raw)) return "cat-goods";
    if (/(?:يومي[ةه]|رواتب|عمال[ةه]|صنايعي|عامل|موظف|قبض\s*عمال)/.test(raw)) {
      return "cat-tree-shop-payroll";
    }
    if (/(?:سباك[ةه]|صيان[ةه]|تصليح|إصلاح|اصلاح|كهربائي|نجار|تكييف|نظاف[ةه]|توضيب|لمب[ةه]|دهان|مصاريف\s*تشغيل|مصاريف\s*(?:ال)?محل)/.test(raw)) {
      return isShop ? "cat-tree-shop-ops" : "cat-maintenance";
    }
    if (/(?:درس|دروس|مدرس[ةه]|جامع[ةه]|حضان[ةه]|كتب|كورس|تعليم)/.test(raw)) {
      return "cat-education";
    }
    if (/(?:الأولاد|الاولاد|أولاد|اولاد|العيال|عيال|ابني|بنتي|مصروف\s*العيال)/.test(raw)) {
      return "cat-kids";
    }
    if (/(?:خضار|فاكه[ةه]|طماطم|بطاطس|بصل|خيار)/.test(raw)) return "cat-tree-home-veg";
    if (/(?:سوبر\s*ماركت|بقال[ةه]|طلبات\s*البيت|لحم[ةه]|فراخ|عيش|لبن|جبن[ةه]|تموين)/.test(raw)) {
      return "cat-groceries";
    }
    if (/(?:توصيل|دليفري|شحن\s*طلبات)/.test(raw)) return "cat-tree-home-delivery";
    if (/(?:ترفيه|ملاهي|سينما|فسح[ةه])/.test(raw)) return "cat-tree-home-fun";
    if (/(?:مواصلات|بنزين|أوبر|اوبر|كريم|تاكسي|ميكروباص|مترو|تذكر[ةه]|عربي[ةه])/.test(raw)) {
      return "cat-transport";
    }
    if (/(?:دكتور|صيدلي[ةه]|دوا|أدوي[ةه]|ادوي[ةه]|كشف|تحاليل|علاج)/.test(raw)) return "cat-health";
    if (/(?:قهو[ةه]|كافيه|خروج[ةه]|نسكافيه)/.test(raw)) return "cat-coffee";
    if (/(?:أكل|اكل|غدا|عشا|فطار|ساندوتش|مطعم|كشري|فول|طعمي[ةه]|شاورما|شاي|بيبسي)/.test(raw)) {
      return "cat-food";
    }
    if (isShop) return "cat-tree-shop-ops";
    return undefined;
  }

  private resolveCategory(
    nameHint: string | undefined,
    type: TransactionType,
    categories: Category[],
    note?: string,
    workspaceHint?: string
  ): { id?: string; name: string } {
    const desiredKind = type === "income" ? "income" : "expense";
    const kindCandidates = categories.filter(
      (c) => c.kind === desiredKind || c.kind === "both"
    );
    const pool = kindCandidates.length > 0 ? kindCandidates : categories;
    const leafPool = pool.filter(
      (c) => c.id !== "cat-tree-home" && c.id !== "cat-tree-shop"
    );
    const fallback = pool.find(
      (c) => c.id === (desiredKind === "income" ? "cat-other-inc" : "cat-other-exp")
    );

    const GENERIC_HINTS = new Set([
      normalizeArabic("مصاريف أخرى"),
      normalizeArabic("مصاريف اخرى"),
      normalizeArabic("إيرادات أخرى"),
      normalizeArabic("ايرادات اخرى"),
      normalizeArabic("أخرى"),
      normalizeArabic("اخرى"),
      normalizeArabic("البيت"),
      normalizeArabic("المحل"),
    ]);

    const norm = nameHint ? normalizeArabic(nameHint) : "";
    const isGenericHint = !norm || GENERIC_HINTS.has(norm);

    // 1. If the model gave a specific (non-generic) category name, match exact leaf/category first
    if (nameHint && !isGenericHint) {
      const exact =
        leafPool.find((c) => normalizeArabic(c.name) === norm || c.id === nameHint) ??
        pool.find((c) => normalizeArabic(c.name) === norm || c.id === nameHint);
      if (exact) return { id: exact.id, name: exact.name };

      // Partial match on specific leaf categories only (avoid accidental matches on 4-char roots "البيت"/"المحل")
      const partial = leafPool.find(
        (c) => normalizeArabic(c.name).includes(norm) || norm.includes(normalizeArabic(c.name))
      );
      if (partial) return { id: partial.id, name: partial.name };
    }

    // 2. Smart Arabic keyword inference over hint + note (rescues lazy "مصاريف أخرى" & synonyms like "أقساط واشتراكات")
    const inferredId = this.inferCategoryIdFromText(
      `${nameHint ?? ""} ${note ?? ""}`,
      desiredKind,
      workspaceHint
    );
    if (inferredId) {
      const inferredCat = pool.find((c) => c.id === inferredId);
      if (inferredCat) return { id: inferredCat.id, name: inferredCat.name };
    }

    // 3. Fallback to canonical "مصاريف أخرى" / "إيرادات أخرى" instead of spawning phantom duplicate categories
    return { id: fallback?.id, name: fallback?.name ?? (desiredKind === "income" ? "إيرادات أخرى" : "مصاريف أخرى") };
  }

  async addDraftTransactions(
    drafts: ParsedDraftTransaction[],
    defaults: DraftCommitDefaults
  ): Promise<DraftCommitResult> {
    const [workspaces, wallets, categories] = await Promise.all([
      this.database.workspaces.toArray(),
      this.database.wallets.toArray(),
      this.database.categories.toArray(),
    ]);

    const fallbackWorkspaceId =
      defaults.fallbackWorkspaceId === "all"
        ? workspaces[0]?.id ?? DEFAULT_WORKSPACES[0].id
        : defaults.fallbackWorkspaceId;
    const fallbackWalletId = defaults.fallbackWalletId || wallets[0]?.id || DEFAULT_WALLETS[0].id;

    const transactions: Transaction[] = [];
    const createdIds: string[] = [];
    const createdDebtIds: string[] = [];

    for (const draft of drafts) {
      const amount = roundMoney(Math.abs(Number(draft.amount) || 0));
      if (amount <= 0) continue;

      const workspaceId = this.resolveWorkspaceId(draft.workspaceHint, workspaces, fallbackWorkspaceId);
      const walletId = this.resolveWalletId(draft.walletHint, wallets, fallbackWalletId);

      if (draft.type === "debt_receivable" || draft.type === "debt_payable") {
        const direction: DebtDirection =
          draft.type === "debt_receivable" ? "receivable" : "payable";
        const { debt, transaction } = await this.createDebt({
          workspaceId,
          counterpartyName: draft.counterpartyName?.trim() || "عميل / شخص غير محدد",
          direction,
          amount,
          description: draft.note || draft.categoryName || "معاملة آجل",
          walletId,
          affectsWallet: draft.affectsWallet ?? false,
          occurredAt: draft.occurredAt,
          source: defaults.source,
          transcript: defaults.transcript,
        });
        transactions.push(transaction);
        createdIds.push(transaction.id);
        createdDebtIds.push(debt.id);
        continue;
      }

      if (draft.type === "transfer") {
        const toWalletId = this.resolveWalletId(
          draft.toWalletHint,
          wallets,
          wallets.find((w) => w.id !== walletId)?.id ?? walletId
        );
        const tx = await this.addTransfer({
          amount,
          fromWalletId: walletId,
          toWalletId,
          workspaceId,
          note: draft.note || "تحويل بين المحافظ",
          occurredAt: draft.occurredAt,
          source: defaults.source,
        });
        transactions.push(tx);
        createdIds.push(tx.id);
        continue;
      }

      const resolvedCat = this.resolveCategory(
        draft.categoryName,
        draft.type,
        categories,
        draft.note,
        draft.workspaceHint
      );
      const tx = await this.addTransaction({
        type: draft.type,
        amount,
        workspaceId,
        walletId,
        categoryId: resolvedCat.id,
        categoryName: resolvedCat.name,
        counterpartyName: draft.counterpartyName?.trim() || undefined,
        note: draft.note || resolvedCat.name,
        transcript: defaults.transcript,
        source: defaults.source,
        occurredAt: draft.occurredAt,
      });
      transactions.push(tx);
      createdIds.push(tx.id);
    }

    return { transactions, createdIds, createdDebtIds };
  }

  async addTransfer(input: AddTransferInput): Promise<Transaction> {
    if (input.fromWalletId === input.toWalletId) {
      throw new Error("لا يمكن التحويل لنفس المحفظة");
    }
    return this.addTransaction({
      type: "transfer",
      amount: input.amount,
      workspaceId: input.workspaceId,
      walletId: input.fromWalletId,
      toWalletId: input.toWalletId,
      note: input.note?.trim() || "تحويل بين المحافظ",
      source: input.source ?? "manual",
      occurredAt: input.occurredAt,
    });
  }

  async updateTransaction(id: string, patch: Partial<Transaction>): Promise<void> {
    const nextPatch: Partial<Transaction> = {
      ...patch,
      updatedAt: new Date().toISOString(),
    };
    if (typeof nextPatch.amount === "number") {
      nextPatch.amount = roundMoney(Math.abs(nextPatch.amount));
    }
    await this.database.transactions.update(id, nextPatch);
  }

  async deleteTransaction(id: string): Promise<void> {
    await this.deleteTransactionsBatch([id]);
  }

  async deleteTransactionsBatch(ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    await this.database.transaction(
      "rw",
      this.database.transactions,
      this.database.debts,
      this.database.debtSettlements,
      async () => {
        const txs = (await this.database.transactions.bulkGet(ids)).filter(
          (t): t is Transaction => Boolean(t)
        );
        await this.database.transactions.bulkDelete(ids);

        // Clean up newly created debts if their originating debt transaction is undone
        for (const tx of txs) {
          if (
            (tx.type === "debt_receivable" || tx.type === "debt_payable") &&
            tx.debtId
          ) {
            const settlementsCount = await this.database.debtSettlements
              .where("debtId")
              .equals(tx.debtId)
              .count();
            if (settlementsCount === 0) {
              await this.database.debts.delete(tx.debtId);
            }
          }
        }
      }
    );
  }

  async findOrCreateCounterparty(
    name: string,
    workspaceId?: string,
    phone?: string
  ): Promise<Counterparty> {
    const cleanName = name.trim();
    const norm = normalizeArabic(cleanName);
    const all = await this.database.counterparties.toArray();
    const existing = all.find((c) => normalizeArabic(c.name) === norm);
    if (existing) {
      if (phone && !existing.phone) {
        await this.database.counterparties.update(existing.id, {
          phone,
          updatedAt: new Date().toISOString(),
        });
        return { ...existing, phone };
      }
      return existing;
    }

    const now = new Date().toISOString();
    const cp: Counterparty = {
      id: generateId("cp"),
      name: cleanName,
      phone: phone?.trim() || undefined,
      workspaceId,
      createdAt: now,
      updatedAt: now,
    };
    await this.database.counterparties.put(cp);
    return cp;
  }

  async updateCounterparty(
    id: string,
    patch: Partial<Pick<Counterparty, "name" | "phone" | "notes">>
  ): Promise<void> {
    await this.database.counterparties.update(id, {
      ...patch,
      updatedAt: new Date().toISOString(),
    });
  }

  async createDebt(
    input: CreateDebtInput
  ): Promise<{ debt: DebtRecord; transaction: Transaction }> {
    const amount = roundMoney(Math.abs(Number(input.amount) || 0));
    if (amount <= 0) {
      throw new Error("المبلغ يجب أن يكون أكبر من صفر");
    }

    const counterparty = await this.findOrCreateCounterparty(
      input.counterpartyName,
      input.workspaceId,
      input.counterpartyPhone
    );

    const now = new Date().toISOString();
    const occurredAt = input.occurredAt ?? now;
    const debtId = generateId("debt");

    const debt: DebtRecord = {
      id: debtId,
      workspaceId: input.workspaceId,
      counterpartyId: counterparty.id,
      counterpartyName: counterparty.name,
      direction: input.direction,
      totalAmount: amount,
      paidAmount: 0,
      remainingAmount: amount,
      currency: "EGP",
      description: input.description.trim(),
      status: "open",
      dueDate: input.dueDate,
      createdAt: occurredAt,
      updatedAt: now,
    };

    const transaction: Transaction = {
      id: generateId("tx"),
      type: input.direction === "receivable" ? "debt_receivable" : "debt_payable",
      amount,
      currency: "EGP",
      workspaceId: input.workspaceId,
      walletId: input.walletId,
      counterpartyId: counterparty.id,
      counterpartyName: counterparty.name,
      debtId,
      affectsWallet: input.affectsWallet ?? false,
      note: input.description.trim(),
      transcript: input.transcript,
      source: input.source ?? "manual",
      occurredAt,
      createdAt: now,
      updatedAt: now,
    };

    await this.database.transaction(
      "rw",
      this.database.debts,
      this.database.transactions,
      async () => {
        await this.database.debts.put(debt);
        await this.database.transactions.put(transaction);
      }
    );

    return { debt, transaction };
  }

  async settleDebt(input: SettleDebtInput): Promise<{
    debt: DebtRecord;
    settlement: DebtSettlement;
    transaction: Transaction;
  }> {
    const payAmount = roundMoney(Math.abs(Number(input.amount) || 0));
    if (payAmount <= 0) {
      throw new Error("مبلغ السداد يجب أن يكون أكبر من صفر");
    }

    return this.database.transaction(
      "rw",
      this.database.debts,
      this.database.debtSettlements,
      this.database.transactions,
      async () => {
        const debt = await this.database.debts.get(input.debtId);
        if (!debt) {
          throw new Error("سجل الدين غير موجود");
        }

        const effectivePayment = Math.min(payAmount, roundMoney(debt.remainingAmount));
        if (effectivePayment <= 0) {
          throw new Error("هذا الدين مسدد بالكامل بالفعل");
        }

        const now = new Date().toISOString();
        const settledAt = input.settledAt ?? now;
        const txId = generateId("tx");
        const settlementId = generateId("settle");

        const nextPaid = roundMoney(debt.paidAmount + effectivePayment);
        const nextRemaining = Math.max(0, roundMoney(debt.totalAmount - nextPaid));
        const nextStatus =
          nextRemaining <= 0 ? "settled" : nextPaid > 0 ? "partial" : "open";

        const updatedDebt: DebtRecord = {
          ...debt,
          paidAmount: nextPaid,
          remainingAmount: nextRemaining,
          status: nextStatus,
          updatedAt: now,
        };

        const txType: TransactionType =
          debt.direction === "receivable" ? "debt_settlement_in" : "debt_settlement_out";

        const defaultNote =
          debt.direction === "receivable"
            ? `تحصيل من ${debt.counterpartyName}`
            : `سداد لـ ${debt.counterpartyName}`;

        const transaction: Transaction = {
          id: txId,
          type: txType,
          amount: effectivePayment,
          currency: "EGP",
          workspaceId: debt.workspaceId,
          walletId: input.walletId,
          counterpartyId: debt.counterpartyId,
          counterpartyName: debt.counterpartyName,
          debtId: debt.id,
          note: input.note?.trim() || defaultNote,
          source: "settlement",
          occurredAt: settledAt,
          createdAt: now,
          updatedAt: now,
        };

        const settlement: DebtSettlement = {
          id: settlementId,
          debtId: debt.id,
          workspaceId: debt.workspaceId,
          counterpartyId: debt.counterpartyId,
          walletId: input.walletId,
          amount: effectivePayment,
          note: input.note?.trim() || defaultNote,
          settledAt,
          transactionId: txId,
        };

        await this.database.debts.put(updatedDebt);
        await this.database.debtSettlements.put(settlement);
        await this.database.transactions.put(transaction);

        return { debt: updatedDebt, settlement, transaction };
      }
    );
  }

  async deleteDebt(debtId: string): Promise<void> {
    await this.database.transaction(
      "rw",
      this.database.debts,
      this.database.debtSettlements,
      this.database.transactions,
      async () => {
        const settlements = await this.database.debtSettlements
          .where("debtId")
          .equals(debtId)
          .toArray();
        const linkedTxIds = settlements
          .map((s) => s.transactionId)
          .filter((id): id is string => Boolean(id));
        const debtTxs = await this.database.transactions
          .where("debtId")
          .equals(debtId)
          .primaryKeys();

        await this.database.debts.delete(debtId);
        await this.database.debtSettlements.where("debtId").equals(debtId).delete();
        await this.database.transactions.bulkDelete([
          ...new Set([...linkedTxIds, ...debtTxs]),
        ]);
      }
    );
  }

  async upsertBudget(input: {
    id?: string;
    month: string;
    workspaceId: string;
    categoryId?: string;
    limitAmount: number;
    warningThreshold?: number;
  }): Promise<Budget> {
    const now = new Date().toISOString();
    const existing = input.id
      ? await this.database.budgets.get(input.id)
      : (
          await this.database.budgets
            .where("[month+workspaceId]")
            .equals([input.month, input.workspaceId])
            .toArray()
        ).find((b) => (b.categoryId ?? "") === (input.categoryId ?? ""));

    const budget: Budget = {
      id: existing?.id ?? input.id ?? generateId("bdg"),
      month: input.month,
      workspaceId: input.workspaceId,
      categoryId: input.categoryId || undefined,
      limitAmount: roundMoney(Math.max(0, Number(input.limitAmount) || 0)),
      warningThreshold: input.warningThreshold ?? existing?.warningThreshold ?? 0.8,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    await this.database.budgets.put(budget);
    return budget;
  }

  async deleteBudget(id: string): Promise<void> {
    await this.database.budgets.delete(id);
  }

  async createRecurringItem(
    input: Omit<RecurringItem, "id" | "createdAt" | "updatedAt">
  ): Promise<RecurringItem> {
    const now = new Date().toISOString();
    const item: RecurringItem = {
      ...input,
      id: generateId("rec"),
      amount: roundMoney(Math.abs(Number(input.amount) || 0)),
      createdAt: now,
      updatedAt: now,
    };
    await this.database.recurringItems.put(item);
    return item;
  }

  async updateRecurringItem(id: string, patch: Partial<RecurringItem>): Promise<void> {
    const nextPatch = { ...patch, updatedAt: new Date().toISOString() };
    if (typeof nextPatch.amount === "number") {
      nextPatch.amount = roundMoney(Math.abs(nextPatch.amount));
    }
    await this.database.recurringItems.update(id, nextPatch);
  }

  async deleteRecurringItem(id: string): Promise<void> {
    await this.database.recurringItems.delete(id);
  }

  async payRecurringItem(
    recurringId: string,
    walletId?: string
  ): Promise<{ recurring: RecurringItem; transaction: Transaction }> {
    return this.database.transaction(
      "rw",
      this.database.recurringItems,
      this.database.transactions,
      this.database.categories,
      async () => {
        const item = await this.database.recurringItems.get(recurringId);
        if (!item) {
          throw new Error("الالتزام المتكرر غير موجود");
        }

        const cat = await this.database.categories.get(item.categoryId);
        const now = new Date().toISOString();

        const transaction: Transaction = {
          id: generateId("tx"),
          type: item.type,
          amount: roundMoney(item.amount),
          currency: "EGP",
          workspaceId: item.workspaceId,
          walletId: walletId ?? item.walletId,
          categoryId: item.categoryId,
          categoryName: cat?.name ?? item.title,
          note: item.title,
          source: "recurring",
          occurredAt: now,
          createdAt: now,
          updatedAt: now,
        };

        const nextDueDate = advanceDueDate(item.nextDueDate, item.cadence, item.dueDay);
        const nextPaid =
          typeof item.paidInstallments === "number"
            ? item.paidInstallments + 1
            : item.kind === "gameya"
              ? 1
              : undefined;
        const completedGameya =
          typeof item.totalInstallments === "number" &&
          item.totalInstallments > 0 &&
          typeof nextPaid === "number" &&
          nextPaid >= item.totalInstallments;
        const updated: RecurringItem = {
          ...item,
          nextDueDate,
          lastPaidAt: now,
          ...(nextPaid !== undefined ? { paidInstallments: nextPaid } : {}),
          ...(completedGameya ? { isActive: false } : {}),
          updatedAt: now,
        };

        await this.database.transactions.put(transaction);
        await this.database.recurringItems.put(updated);

        return { recurring: updated, transaction };
      }
    );
  }

  async setActiveWorkspace(workspaceId: string): Promise<void> {
    await this.updateSettings({ activeWorkspaceId: workspaceId });
  }

  async updateSettings(patch: Partial<Omit<AppSettings, "id">>): Promise<void> {
    const current = (await this.database.settings.get("singleton")) ?? DEFAULT_SETTINGS;
    await this.database.settings.put({
      ...current,
      ...patch,
      id: "singleton",
      updatedAt: new Date().toISOString(),
    });
  }

  async exportBackup(): Promise<AteqoBackupPayload> {
    const [
      workspaces,
      wallets,
      categories,
      transactions,
      counterparties,
      debts,
      debtSettlements,
      budgets,
      recurringItems,
      settings,
    ] = await Promise.all([
      this.database.workspaces.toArray(),
      this.database.wallets.toArray(),
      this.database.categories.toArray(),
      this.database.transactions.toArray(),
      this.database.counterparties.toArray(),
      this.database.debts.toArray(),
      this.database.debtSettlements.toArray(),
      this.database.budgets.toArray(),
      this.database.recurringItems.toArray(),
      this.database.settings.toArray(),
    ]);

    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      app: "ateqo",
      data: {
        workspaces,
        wallets,
        categories,
        transactions,
        counterparties,
        debts,
        debtSettlements,
        budgets,
        recurringItems,
        settings,
      },
    };
  }

  async importBackup(raw: string | unknown): Promise<void> {
    const parsedJson = typeof raw === "string" ? JSON.parse(raw) : raw;
    const validated = AteqoBackupSchema.safeParse(parsedJson);
    if (!validated.success) {
      throw new Error("ملف النسخة الاحتياطية غير صالح أو تالف");
    }

    const { data } = validated.data;
    await this.database.transaction(
      "rw",
      [
        this.database.workspaces,
        this.database.wallets,
        this.database.categories,
        this.database.transactions,
        this.database.counterparties,
        this.database.debts,
        this.database.debtSettlements,
        this.database.budgets,
        this.database.recurringItems,
        this.database.settings,
      ],
      async () => {
        await Promise.all([
          this.database.workspaces.clear(),
          this.database.wallets.clear(),
          this.database.categories.clear(),
          this.database.transactions.clear(),
          this.database.counterparties.clear(),
          this.database.debts.clear(),
          this.database.debtSettlements.clear(),
          this.database.budgets.clear(),
          this.database.recurringItems.clear(),
          this.database.settings.clear(),
        ]);

        await Promise.all([
          this.database.workspaces.bulkPut(
            data.workspaces.length ? (data.workspaces as Workspace[]) : DEFAULT_WORKSPACES
          ),
          this.database.wallets.bulkPut(
            data.wallets.length ? (data.wallets as Wallet[]) : DEFAULT_WALLETS
          ),
          this.database.categories.bulkPut(
            data.categories.length ? (data.categories as Category[]) : DEFAULT_CATEGORIES
          ),
          this.database.transactions.bulkPut(data.transactions as Transaction[]),
          this.database.counterparties.bulkPut(data.counterparties as Counterparty[]),
          this.database.debts.bulkPut(data.debts as DebtRecord[]),
          this.database.debtSettlements.bulkPut(data.debtSettlements as DebtSettlement[]),
          this.database.budgets.bulkPut(data.budgets as Budget[]),
          this.database.recurringItems.bulkPut(data.recurringItems as RecurringItem[]),
          this.database.settings.bulkPut(
            data.settings.length ? (data.settings as AppSettings[]) : [DEFAULT_SETTINGS]
          ),
        ]);
      }
    );
  }

  async resetAllData(): Promise<void> {
    await this.database.transaction(
      "rw",
      [
        this.database.workspaces,
        this.database.wallets,
        this.database.categories,
        this.database.transactions,
        this.database.counterparties,
        this.database.debts,
        this.database.debtSettlements,
        this.database.budgets,
        this.database.recurringItems,
        this.database.voiceQueue,
        this.database.settings,
      ],
      async () => {
        await Promise.all([
          this.database.workspaces.clear(),
          this.database.wallets.clear(),
          this.database.categories.clear(),
          this.database.transactions.clear(),
          this.database.counterparties.clear(),
          this.database.debts.clear(),
          this.database.debtSettlements.clear(),
          this.database.budgets.clear(),
          this.database.recurringItems.clear(),
          this.database.voiceQueue.clear(),
          this.database.settings.clear(),
        ]);

        await Promise.all([
          this.database.workspaces.bulkPut(DEFAULT_WORKSPACES),
          this.database.wallets.bulkPut(DEFAULT_WALLETS),
          this.database.categories.bulkPut(DEFAULT_CATEGORIES),
          this.database.settings.put(DEFAULT_SETTINGS),
        ]);
      }
    );
  }
}

export const ateqoRepo = new DexieAteqoRepository(db);
