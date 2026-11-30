import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { app } from "../index";
import {
  extractEgyptianAmount,
  normalizeArabicDigits,
  parseEgyptianArabicFallback,
  resolveRelativeDate,
} from "../lib/fallbackParser";
import { chatFallback } from "../lib/fallbackChat";
import { normalizeImageMimeType, stripAudioMimeCodec } from "../lib/gemini";
import type {
  AIChatResponse,
  AIChatSnapshot,
  AIParseContextPayload,
  AIParseResponse,
} from "../../shared/types";

const FIXED_NOW = "2026-05-15T12:00:00.000Z";

const SAMPLE_CONTEXT: AIParseContextPayload = {
  activeWorkspaceId: "all",
  workspaces: [
    { id: "ws-personal", name: "شخصي", slug: "personal" },
    { id: "ws-family", name: "العيلة", slug: "family" },
    { id: "ws-shop", name: "المحل", slug: "shop" },
  ],
  wallets: [
    { id: "wal-cash", name: "كاش", type: "cash" },
    { id: "wal-drawer", name: "الدرج", type: "drawer" },
    { id: "wal-vodafone", name: "فودافون كاش", type: "vodafone_cash" },
    { id: "wal-instapay", name: "انستاباي", type: "instapay" },
    { id: "wal-bank", name: "بنك", type: "bank" },
  ],
  categories: [],
  clientNowISO: FIXED_NOW,
  timezone: "Africa/Cairo",
};

describe("fallbackParser — Egyptian Arabic numbers & dates", () => {
  it("normalizes Arabic-Indic numerals", () => {
    expect(normalizeArabicDigits("١٥٠ جنيه و ٨٠.٥")).toBe("150 جنيه و 80.5");
  });

  it("extracts Egyptian colloquial amounts and slang", () => {
    expect(extractEgyptianAmount("دفعت تلاتمية جنيه كهربا")).toBe(300);
    expect(extractEgyptianAmount("جبت ميتين جنيه خضار")).toBe(200);
    expect(extractEgyptianAmount("قبضت ألف ونص النهارده")).toBe(1500);
    expect(extractEgyptianAmount("دفعت نص باكو للمورد")).toBe(500);
    expect(extractEgyptianAmount("باقي ربع جنيه")).toBe(0.25);
    expect(extractEgyptianAmount("العربية بـ أرنب")).toBe(1_000_000);
    expect(extractEgyptianAmount("دفعت مية وخمسين")).toBe(150);
    expect(extractEgyptianAmount("صرفت ٥٠ جنيه")).toBe(50);
  });

  it("resolves relative dates against clientNowISO", () => {
    expect(resolveRelativeDate("دفعت 50 النهارده", FIXED_NOW).slice(0, 10)).toBe("2026-05-15");
    expect(resolveRelativeDate("دفعت 50 امبارح", FIXED_NOW).slice(0, 10)).toBe("2026-05-14");
    expect(resolveRelativeDate("جبت طلبات أول امبارح", FIXED_NOW).slice(0, 10)).toBe("2026-05-13");
  });
});

describe("fallbackParser — multi-transaction extraction", () => {
  it("splits and classifies a 3-transaction Egyptian Arabic sentence", () => {
    const text =
      "دفعت ١٥٠ جنيه كهربا للمحل من الدرج وجبت بـ ٨٠ خضار للبيت كاش والحاج سعيد خد بضاعة بـ ٥٠٠ آجل";
    const result = parseEgyptianArabicFallback(text, SAMPLE_CONTEXT);

    expect(result.ok).toBe(true);
    expect(result.mode).toBe("fallback");
    expect(result.drafts).toHaveLength(3);

    // 1. Shop electricity bill from drawer
    expect(result.drafts[0]).toMatchObject({
      type: "expense",
      amount: 150,
      currency: "EGP",
      workspaceHint: "shop",
      walletHint: "drawer",
      categoryName: "فواتير وكهرباء ومياه",
      needsClarification: false,
    });

    // 2. Family vegetables in cash
    expect(result.drafts[1]).toMatchObject({
      type: "expense",
      amount: 80,
      workspaceHint: "family",
      walletHint: "cash",
      categoryName: "خضار",
    });

    // 3. Receivable credit goods for الحاج سعيد
    expect(result.drafts[2]).toMatchObject({
      type: "debt_receivable",
      amount: 500,
      workspaceHint: "shop",
      counterpartyName: "الحاج سعيد",
      affectsWallet: false,
    });
  });

  it("classifies shop plumbing, kids expenses, and installments accurately", () => {
    const shopFix = parseEgyptianArabicFallback("دفعت 600 جنيه سباكة المحل", SAMPLE_CONTEXT);
    expect(shopFix.drafts[0]).toMatchObject({
      workspaceHint: "shop",
      categoryName: "مصاريف تشغيل",
      amount: 600,
    });

    const kids = parseEgyptianArabicFallback("دفعت 1000 مصاريف الأولاد", SAMPLE_CONTEXT);
    expect(kids.drafts[0]).toMatchObject({
      workspaceHint: "family",
      categoryName: "مصاريف أولاد",
      amount: 1000,
    });

    const installment = parseEgyptianArabicFallback("دفعت 2000 التزام شهري قسط", SAMPLE_CONTEXT);
    expect(installment.drafts[0]).toMatchObject({
      categoryName: "أقساط وجمعيات",
      amount: 2000,
    });
  });

  it("detects wallet transfers", () => {
    const result = parseEgyptianArabicFallback(
      "حولت 1000 جنيه من فودافون كاش لـ انستاباي",
      SAMPLE_CONTEXT
    );

    expect(result.drafts).toHaveLength(1);
    expect(result.drafts[0]).toMatchObject({
      type: "transfer",
      amount: 1000,
      walletHint: "vodafone_cash",
      toWalletHint: "instapay",
    });
  });

  it("detects payable credit goods and cash loans", () => {
    const payable = parseEgyptianArabicFallback(
      "خدت بضاعة آجل من المورد علي بـ 2000 جنيه",
      SAMPLE_CONTEXT
    );
    expect(payable.drafts[0]).toMatchObject({
      type: "debt_payable",
      amount: 2000,
      workspaceHint: "shop",
      counterpartyName: "المورد علي",
      affectsWallet: false,
    });

    const cashLoan = parseEgyptianArabicFallback(
      "سلفت أحمد 300 جنيه كاش امبارح",
      SAMPLE_CONTEXT
    );
    expect(cashLoan.drafts[0]).toMatchObject({
      type: "debt_receivable",
      amount: 300,
      counterpartyName: "أحمد",
      affectsWallet: true,
    });
    expect(cashLoan.drafts[0].occurredAt.slice(0, 10)).toBe("2026-05-14");
  });

  it("flags missing amounts for clarification", () => {
    const result = parseEgyptianArabicFallback("جبت قهوة كاش", SAMPLE_CONTEXT);
    expect(result.drafts).toHaveLength(1);
    expect(result.drafts[0].amount).toBe(0);
    expect(result.drafts[0].needsClarification).toBe(true);
    expect(result.drafts[0].clarificationQuestion).toBeTruthy();
  });
});

describe("gemini audio mime normalization", () => {
  it("strips codec suffixes cleanly", () => {
    expect(stripAudioMimeCodec("audio/webm;codecs=opus")).toBe("audio/webm");
    expect(stripAudioMimeCodec("audio/mp4;codecs=mp4a.40.2")).toBe("audio/mp4");
    expect(stripAudioMimeCodec("audio/x-m4a")).toBe("audio/mp4");
    expect(stripAudioMimeCodec("audio/ogg; codecs=opus")).toBe("audio/ogg");
  });
});

describe("Hono API routes validation & graceful fallback", () => {
  const originalKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    delete process.env.GEMINI_API_KEY;
  });

  afterEach(() => {
    if (originalKey !== undefined) {
      process.env.GEMINI_API_KEY = originalKey;
    } else {
      delete process.env.GEMINI_API_KEY;
    }
  });

  it("GET /api/health returns service status", async () => {
    const res = await app.request("/api/health");
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      service: string;
      ai: { configured: boolean; model: string; liveModel: string };
    };
    expect(json.ok).toBe(true);
    expect(json.service).toBe("ateqo-api");
    expect(json.ai.configured).toBe(false);
    expect(typeof json.ai.model).toBe("string");
    expect(json.ai.liveModel).toBe("gemini-3.8-live");
  });

  it("POST /api/ai/live-token returns 503 when GEMINI_API_KEY is missing", async () => {
    const res = await app.request("/api/ai/live-token", { method: "POST" });
    expect(res.status).toBe(503);
    const json = (await res.json()) as { ok: boolean; error: string };
    expect(json.ok).toBe(false);
    expect(json.error).toBeTruthy();
  });

  it("POST /api/ai/live-token returns 400 when Vertex Express mode is enabled", async () => {
    const prevVertex = process.env.GEMINI_USE_VERTEX;
    process.env.GEMINI_API_KEY = "dummy-key-for-test";
    process.env.GEMINI_USE_VERTEX = "true";
    try {
      const res = await app.request("/api/ai/live-token", { method: "POST" });
      expect(res.status).toBe(400);
      const json = (await res.json()) as { ok: boolean; error: string };
      expect(json.ok).toBe(false);
      expect(json.error).toContain("Gemini Developer API");
    } finally {
      if (prevVertex !== undefined) process.env.GEMINI_USE_VERTEX = prevVertex;
      else delete process.env.GEMINI_USE_VERTEX;
    }
  });

  it("POST /api/ai/text rejects empty text with 400", async () => {
    const res = await app.request("/api/ai/text", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: "   " }),
    });
    expect(res.status).toBe(400);
    const json = (await res.json()) as { ok: boolean; error: string };
    expect(json.ok).toBe(false);
    expect(json.error).toBeTruthy();
  });

  it("POST /api/ai/text falls back gracefully when GEMINI_API_KEY is missing", async () => {
    const res = await app.request("/api/ai/text", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text: "دفعت 120 جنيه بنزين كاش",
        context: SAMPLE_CONTEXT,
      }),
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as AIParseResponse;
    expect(json.ok).toBe(true);
    expect(json.mode).toBe("fallback");
    expect(json.drafts).toHaveLength(1);
    expect(json.drafts[0].amount).toBe(120);
  });

  it("POST /api/ai/voice validates missing or empty audio", async () => {
    const emptyForm = new FormData();
    const missingRes = await app.request("/api/ai/voice", {
      method: "POST",
      body: emptyForm,
    });
    expect(missingRes.status).toBe(400);

    const zeroForm = new FormData();
    zeroForm.append("audio", new Blob([], { type: "audio/webm" }), "empty.webm");
    const zeroRes = await app.request("/api/ai/voice", {
      method: "POST",
      body: zeroForm,
    });
    expect(zeroRes.status).toBe(400);
  });

  it("POST /api/ai/voice rejects invalid context JSON with 400", async () => {
    const form = new FormData();
    form.append("audio", new Blob(["fake-audio"], { type: "audio/webm" }), "rec.webm");
    form.append("context", "{not-valid-json");
    const res = await app.request("/api/ai/voice", {
      method: "POST",
      body: form,
    });
    expect(res.status).toBe(400);
  });

  it("POST /api/ai/voice degrades cleanly when GEMINI_API_KEY is missing", async () => {
    const form = new FormData();
    form.append("audio", new Blob(["fake-audio-bytes"], { type: "audio/webm;codecs=opus" }), "rec.webm");
    form.append("context", JSON.stringify(SAMPLE_CONTEXT));
    const res = await app.request("/api/ai/voice", {
      method: "POST",
      body: form,
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as AIParseResponse;
    expect(json.ok).toBe(true);
    expect(json.mode).toBe("fallback");
    expect(Array.isArray(json.drafts)).toBe(true);
  });

  it("POST /api/ai/chat rejects empty message with 400", async () => {
    const res = await app.request("/api/ai/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: "   ",
        history: [],
        snapshot: SAMPLE_CHAT_SNAPSHOT,
      }),
    });
    expect(res.status).toBe(400);
  });

  it("POST /api/ai/chat falls back gracefully when GEMINI_API_KEY is missing", async () => {
    const res = await app.request("/api/ai/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: "ملخص النهارده",
        history: [],
        snapshot: SAMPLE_CHAT_SNAPSHOT,
      }),
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as AIChatResponse;
    expect(json.ok).toBe(true);
    expect(json.mode).toBe("fallback");
    expect(json.summaryCard).toBeDefined();
    expect(json.summaryCard?.expense).toBe(150);
    expect(json.summaryCard?.income).toBe(800);
  });
});

const SAMPLE_CHAT_SNAPSHOT: AIChatSnapshot = {
  clientNowISO: FIXED_NOW,
  localToday: "2026-05-15",
  timezone: "Africa/Cairo",
  activeWorkspaceId: "all",
  activeWorkspaceName: "الكل",
  workspaces: SAMPLE_CONTEXT.workspaces,
  wallets: [
    { id: "wal-cash", name: "كاش", type: "cash", balance: 1200 },
    { id: "wal-drawer", name: "الدرج", type: "drawer", balance: 3500 },
  ],
  categories: [],
  totals: {
    todayIncome: 800,
    todayExpense: 150,
    weekIncome: 2000,
    weekExpense: 600,
    monthIncome: 5000,
    monthExpense: 1800,
    totalWalletsBalance: 4700,
    totalReceivable: 500,
    totalPayable: 300,
  },
  dailySummaries: [
    {
      date: "2026-05-15",
      dayLabel: "الجمعة ١٥ مايو",
      income: 800,
      expense: 150,
      net: 650,
      txCount: 2,
      highlights: ["مبيعات المحل (800 ج.م)", "كهربا المحل (150 ج.م)"],
    },
    {
      date: "2026-05-14",
      dayLabel: "الخميس ١٤ مايو",
      income: 0,
      expense: 220,
      net: -220,
      txCount: 1,
      highlights: ["طلبات البيت (220 ج.م)"],
    },
  ],
  recentTransactions: [
    {
      id: "tx-1",
      type: "expense",
      amount: 150,
      workspaceId: "ws-shop",
      workspaceName: "المحل",
      walletId: "wal-drawer",
      walletName: "الدرج",
      categoryName: "فواتير وكهرباء ومياه",
      note: "كهربا المحل",
      occurredAt: FIXED_NOW,
      localDate: "2026-05-15",
    },
    {
      id: "tx-2",
      type: "income",
      amount: 800,
      workspaceId: "ws-shop",
      workspaceName: "المحل",
      walletId: "wal-drawer",
      walletName: "الدرج",
      categoryName: "مبيعات المحل",
      note: "مبيعات المحل",
      occurredAt: FIXED_NOW,
      localDate: "2026-05-15",
    },
    {
      id: "tx-3",
      type: "expense",
      amount: 220,
      workspaceId: "ws-family",
      workspaceName: "العيلة",
      walletId: "wal-cash",
      walletName: "كاش",
      categoryName: "طلبات البيت والسوبر ماركت",
      note: "طلبات البيت",
      occurredAt: "2026-05-14T10:00:00.000Z",
      localDate: "2026-05-14",
    },
  ],
  debts: [
    {
      id: "debt-1",
      counterpartyName: "الحاج سعيد",
      direction: "receivable",
      totalAmount: 500,
      paidAmount: 0,
      remainingAmount: 500,
      workspaceName: "المحل",
      description: "بضاعة آجل",
      status: "open",
    },
    {
      id: "debt-2",
      counterpartyName: "المورد علي",
      direction: "payable",
      totalAmount: 300,
      paidAmount: 0,
      remainingAmount: 300,
      workspaceName: "المحل",
      description: "توريد",
      status: "open",
    },
  ],
  budgets: [],
  recurringItems: [],
};

describe("chatFallback — Egyptian Arabic chatbot assistant", () => {
  it("answers yesterday summary query with summaryCard", () => {
    const res = chatFallback("ملخص مصاريف امبارح", SAMPLE_CHAT_SNAPSHOT);
    expect(res.ok).toBe(true);
    expect(res.summaryCard).toMatchObject({
      expense: 220,
      income: 0,
      net: -220,
    });
    expect(res.requiresConfirmation).toBe(false);
    expect(res.operations).toHaveLength(0);
  });

  it("answers workspace-scoped monthly expense query", () => {
    const res = chatFallback("صرفت كام الشهر ده في المحل؟", SAMPLE_CHAT_SNAPSHOT);
    expect(res.summaryCard).toBeDefined();
    expect(res.summaryCard?.expense).toBe(150);
    expect(res.summaryCard?.income).toBe(800);
  });

  it("answers debt queries with receivable & payable details", () => {
    const res = chatFallback("مين عليه فلوس ليا؟", SAMPLE_CHAT_SNAPSHOT);
    expect(res.reply).toContain("الحاج سعيد");
    expect(res.reply).toContain("500");
    expect(res.operations).toHaveLength(0);
  });

  it("emits delete_transactions with requiresConfirmation: true for delete latest", () => {
    const res = chatFallback("احذف آخر معاملة", SAMPLE_CHAT_SNAPSHOT);
    expect(res.requiresConfirmation).toBe(true);
    expect(res.operations).toEqual([
      {
        kind: "delete_transactions",
        targetIds: ["tx-1"],
        reason: "حذف آخر معاملة",
      },
    ]);
  });

  it("emits add_transactions for adding an expense via chat", () => {
    const res = chatFallback("ضيف ٥٠ جنيه قهوة كاش", SAMPLE_CHAT_SNAPSHOT);
    expect(res.requiresConfirmation).toBe(false);
    expect(res.operations).toHaveLength(1);
    expect(res.operations[0].kind).toBe("add_transactions");
    if (res.operations[0].kind === "add_transactions") {
      expect(res.operations[0].drafts[0]).toMatchObject({
        type: "expense",
        amount: 50,
        walletHint: "cash",
      });
    }
  });

  it("emits add_budget (NOT add_transactions) when user sets a monthly spending limit", () => {
    const res = chatFallback(
      "عايز أحط ليميت للمصروفات بتاعة العيلة 10000 جنيه في الشهر",
      SAMPLE_CHAT_SNAPSHOT
    );
    expect(res.requiresConfirmation).toBe(false);
    expect(res.operations).toEqual([
      {
        kind: "add_budget",
        workspaceHint: "family",
        limitAmount: 10000,
      },
    ]);
  });
});

describe("Receipt scanning endpoint (/api/ai/receipt)", () => {
  const originalKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    delete process.env.GEMINI_API_KEY;
  });

  afterEach(() => {
    if (originalKey !== undefined) {
      process.env.GEMINI_API_KEY = originalKey;
    } else {
      delete process.env.GEMINI_API_KEY;
    }
  });

  it("normalizes receipt image MIME types", () => {
    expect(normalizeImageMimeType("image/jpg")).toBe("image/jpeg");
    expect(normalizeImageMimeType("image/png; charset=binary")).toBe("image/png");
    expect(normalizeImageMimeType("image/webp")).toBe("image/webp");
    expect(normalizeImageMimeType("application/octet-stream")).toBe("image/jpeg");
  });

  it("returns 400 when no receipt image is attached", async () => {
    const form = new FormData();
    const res = await app.request("/api/ai/receipt", {
      method: "POST",
      body: form,
    });
    expect(res.status).toBe(400);
  });

  it("returns 400 when non-image file is uploaded", async () => {
    const form = new FormData();
    form.append("image", new Blob(["hello"], { type: "text/plain" }), "note.txt");
    const res = await app.request("/api/ai/receipt", {
      method: "POST",
      body: form,
    });
    expect(res.status).toBe(400);
  });

  it("returns graceful fallback response when GEMINI_API_KEY is not configured", async () => {
    const form = new FormData();
    form.append("image", new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: "image/jpeg" }), "receipt.jpg");
    form.append("context", JSON.stringify(SAMPLE_CONTEXT));
    const res = await app.request("/api/ai/receipt", {
      method: "POST",
      body: form,
    });
    expect(res.status).toBe(200);
    const json = (await res.json()) as AIParseResponse;
    expect(json.ok).toBe(true);
    expect(json.mode).toBe("fallback");
    expect(json.drafts).toEqual([]);
  });
});
