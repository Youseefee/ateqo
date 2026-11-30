import { randomUUID } from "node:crypto";
import { GoogleGenAI, Modality, ThinkingLevel } from "@google/genai";
import { DEFAULT_CATEGORIES, DEFAULT_WALLETS, DEFAULT_WORKSPACES } from "../../shared/defaults.js";
import {
  GeminiChatOutputSchema,
  GeminiExtractionOutputSchema,
} from "../../shared/schemas.js";
import type {
  AIChatHistoryMessage,
  AIChatOperation,
  AIChatResponse,
  AIChatSnapshot,
  AILiveTokenResponse,
  AIParseContextPayload,
  AIParseResponse,
  ParsedDraftTransaction,
} from "../../shared/types.js";

export interface GeminiConfigStatus {
  configured: boolean;
  vertexExpress: boolean;
  model: string;
  liveModel: string;
}

export function isVertexExpressEnabled(): boolean {
  return process.env.GEMINI_USE_VERTEX === "true";
}

export function getGeminiModel(): string {
  return process.env.GEMINI_MODEL?.trim() || "gemini-3-flash-preview";
}

export function getGeminiLiveModel(): string {
  return process.env.GEMINI_LIVE_MODEL?.trim() || "gemini-3.8-live";
}

export function getCandidateModels(): string[] {
  const primary = getGeminiModel();
  const fallback = process.env.GEMINI_FALLBACK_MODEL?.trim() || "gemini-3.1-flash-lite-preview";
  return primary === fallback ? [primary] : [primary, fallback];
}

export function getGeminiStatus(): GeminiConfigStatus {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  return {
    configured: Boolean(apiKey),
    vertexExpress: isVertexExpressEnabled(),
    model: getGeminiModel(),
    liveModel: getGeminiLiveModel(),
  };
}

let cachedClient: GoogleGenAI | null = null;
let cachedKey = "";
let cachedVertex = false;

export function createGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  const vertex = isVertexExpressEnabled();

  if (cachedClient && cachedKey === apiKey && cachedVertex === vertex) {
    return cachedClient;
  }

  cachedKey = apiKey;
  cachedVertex = vertex;
  cachedClient = vertex
    ? new GoogleGenAI({ vertexai: true, apiKey })
    : new GoogleGenAI({ apiKey });

  return cachedClient;
}

const SUPPORTED_AUDIO_MIME_TYPES = new Set([
  "audio/webm",
  "audio/mp4",
  "audio/m4a",
  "audio/x-m4a",
  "audio/wav",
  "audio/x-wav",
  "audio/ogg",
  "audio/mpeg",
  "audio/mp3",
  "audio/aac",
  "audio/flac",
]);

const SUPPORTED_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
]);

export function normalizeImageMimeType(rawMimeType: string): string {
  const base = rawMimeType.split(";")[0]?.trim().toLowerCase() || "image/jpeg";
  if (base === "image/jpg") return "image/jpeg";
  if (SUPPORTED_IMAGE_MIME_TYPES.has(base)) return base;
  return "image/jpeg";
}

/**
 * Strips codec parameters (e.g. "audio/webm;codecs=opus" -> "audio/webm")
 * and normalizes to a Gemini-compatible audio MIME type.
 */
export function stripAudioMimeCodec(rawMimeType: string): string {
  const base = rawMimeType.split(";")[0]?.trim().toLowerCase() || "audio/webm";
  if (base === "audio/x-m4a" || base === "audio/m4a") return "audio/mp4";
  if (base === "audio/x-wav") return "audio/wav";
  if (base === "audio/mp3") return "audio/mpeg";
  if (SUPPORTED_AUDIO_MIME_TYPES.has(base)) return base;
  return "audio/webm";
}

const CATEGORY_CLASSIFICATION_RULES = `قواعد التصنيف الصارمة (مهم جداً):
- انسخ اسم categoryName **بالحرف** من قائمة التصنيفات المتاحة فقط. ممنوع تماماً اختراع اسم تصنيف جديد غير موجود.
- ممنوع وضع أي معاملة في "مصاريف أخرى" أو "البيت" أو "المحل" لو أي تصنيف محدد يناسبها.
- دليل التصنيف بالعامية المصرية:
  • سباكة / كهربائي / نجار / تصليح / صيانة / تكييف / نظافة / مصاريف محل (غير البضاعة) ← للمحل: "مصاريف تشغيل"، للبيت أو عام: "صيانة وإصلاح".
  • بضاعة / توريد / جملة / مشتريات للمحل / كراتين ← "بضاعة ومشتريات المحل".
  • قبض عامل / يومية / صنايعي / راتب موظف / سلفة عامل ← "قبض عمالة".
  • إيجار (محل أو شقة) ← "إيجار".
  • مصاريف الأولاد / العيال / مصروف أولاد / لبس أولاد ← "مصاريف أولاد".
  • دروس / مدرسة / جامعة / حضانة / كتب / كورس ← "تعليم ودروس".
  • خضار / فاكهة / طماطم / بطاطس ← "خضار".
  • سوبر ماركت / بقالة / طلبات البيت / لحمة / فراخ / عيش / لبن / جبنة / تموين ← "طلبات البيت والسوبر ماركت".
  • أكل / غدا / عشا / فطار / مطعم / ساندوتش / كشري / فول / شاورما ← "أكل وشرب".
  • قهوة / كافيه / شاي بره / خروجة ← "قهوة وخروجات".
  • ترفيه / ملاهي / سينما / فسحة عيلة ← "ترفيه".
  • توصيل / دليفري / شحن ← "توصيل".
  • كهرباء / مياه / غاز / نت / إنترنت / باقة / تليفون / فاتورة ← "فواتير وكهرباء ومياه".
  • قسط / أقساط / جمعية / اشتراك / التزام شهري ← "أقساط وجمعيات".
  • مواصلات / بنزين / أوبر / كريم / تاكسي / مترو / ميكروباص ← "مواصلات وبنزين".
  • دكتور / صيدلية / دواء / علاج / كشف / تحاليل ← "صحة وأدوية".
  • صدقة / تبرع ← "صدقة"، زكاة ← "زكاة".
  • مبيعات أو مكسب المحل ← "مكسب ومبيعات المحل"، مرتب ← "مرتب ودخل ثابت"، شغل إضافي ← "شغل إضافي"، دين راجع ← "فلوس ديون راجعة".`;

function buildSystemInstruction(context?: AIParseContextPayload): string {
  const clientNowISO = context?.clientNowISO || new Date().toISOString();
  const timezone = context?.timezone || "Africa/Cairo";

  const workspacesList = (context?.workspaces?.length ? context.workspaces : DEFAULT_WORKSPACES)
    .map((w) => `${w.name}(${w.slug})`)
    .join("، ");

  const walletsList = (context?.wallets?.length ? context.wallets : DEFAULT_WALLETS)
    .map((w) => `${w.name}(${w.type})`)
    .join("، ");

  const rawCategories = context?.categories?.length ? context.categories : DEFAULT_CATEGORIES;
  const leafCategories = rawCategories.filter(
    (c) => c.id !== "cat-tree-home" && c.id !== "cat-tree-shop"
  );
  const categoriesList = (leafCategories.length > 0 ? leafCategories : rawCategories)
    .map((c) => c.name)
    .join("، ");

  const defaultWs =
    context?.activeWorkspaceName && context.activeWorkspaceId !== "all"
      ? context.activeWorkspaceName
      : "personal";

  return `أنت "عتيقو"، مساعد مالي بالعامية المصرية. استخرج كل المعاملات المالية وأرجع JSON فقط بهذا الشكل:
{"transcript":"نص كلام المستخدم","assistantReply":"رد مصري قصير جداً","drafts":[{"type":"expense|income|transfer|debt_receivable|debt_payable|debt_settlement_in|debt_settlement_out","amount":150,"currency":"EGP","workspaceHint":"personal|family|shop","walletHint":"cash|drawer|vodafone_cash|instapay|bank","toWalletHint":"فقط للتحويل","categoryName":"اسم التصنيف الدقيق من القائمة","counterpartyName":"اسم الشخص لو ذُكر","affectsWallet":true,"note":"وصف مختصر","occurredAt":"ISO8601","confidence":0.95,"needsClarification":false}]}
الأرقام المصرية: مية=100، ميتين=200، تلاتمية=300، ربعمية=400، خمسمية=500، ستمية=600، سبعمية=700، تمنمية=800، تسعمية=900، ألف=1000، ألف ونص=1500، باكو=1000، نص باكو=500، أرنب=1000000.
افصل كل معاملة في عنصر مستقل داخل drafts.
الأنواع: expense (مصروف)، income (دخل/مبيعات)، transfer (تحويل: املأ walletHint و toWalletHint)، debt_receivable (ليّ عند شخص: affectsWallet=true للسلف كاش و false للبضاعة آجل)، debt_payable (عليّ لشخص: affectsWallet=true للاستلاف كاش و false للبضاعة آجل)، debt_settlement_in (سداد ليّ)، debt_settlement_out (سداد مني).
استخرج counterpartyName للشخص/العميل/المورد لو ذُكر.
المساحات: ${workspacesList} (محل/مبيعات/بضاعة/مورد/درج/سباكة المحل/مصاريف محل->shop، بيت/خضار/عيلة/أولاد/مدارس->family، غير محدد->${defaultWs}).
المحافظ: ${walletsList} (افتراضي: drawer للمحل أو cash).
التصنيفات المتاحة (استخدم الاسم بالحرف): ${categoriesList}.
${CATEGORY_CLASSIFICATION_RULES}
الوقت الآن: ${clientNowISO} (${timezone}). امبارح=-1 يوم، أول امبارح=-2 يوم، أرجع occurredAt بصيغة ISO.
أرجع JSON فقط بدون markdown.`;
}

function normalizeDrafts(
  rawDrafts: Array<Omit<ParsedDraftTransaction, "tempId"> & { tempId?: string }>,
  fallbackISO: string
): ParsedDraftTransaction[] {
  return rawDrafts.map((d) => {
    const parsedDate = new Date(d.occurredAt);
    const validOccurredAt = Number.isNaN(parsedDate.getTime())
      ? fallbackISO
      : parsedDate.toISOString();

    return {
      tempId: d.tempId || randomUUID(),
      type: d.type,
      amount: Number.isFinite(d.amount) && d.amount >= 0 ? d.amount : 0,
      currency: "EGP",
      workspaceHint: d.workspaceHint || "personal",
      walletHint: d.walletHint || "cash",
      ...(d.toWalletHint ? { toWalletHint: d.toWalletHint } : {}),
      categoryName: d.categoryName || "مصاريف أخرى",
      ...(d.counterpartyName ? { counterpartyName: d.counterpartyName } : {}),
      ...(d.affectsWallet !== undefined ? { affectsWallet: d.affectsWallet } : {}),
      note: d.note || "",
      occurredAt: validOccurredAt,
      confidence: typeof d.confidence === "number" ? d.confidence : 0.85,
      needsClarification: Boolean(d.needsClarification || d.amount <= 0),
      ...(d.clarificationQuestion
        ? { clarificationQuestion: d.clarificationQuestion }
        : d.amount <= 0
          ? { clarificationQuestion: "المبلغ كام بالظبط؟" }
          : {}),
    };
  });
}

function stripNullsDeep(value: unknown): unknown {
  if (value === null) return undefined;
  if (Array.isArray(value)) {
    return value.map((item) => stripNullsDeep(item));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === null || v === undefined) continue;
      const cleaned = stripNullsDeep(v);
      if (cleaned !== undefined) {
        out[k] = cleaned;
      }
    }
    return out;
  }
  return value;
}

function parseAndValidateGeminiJson(
  rawText: string | undefined,
  fallbackTranscript: string,
  clientNowISO: string,
  model: string
): AIParseResponse {
  if (!rawText) {
    throw new Error("Gemini returned empty response text");
  }

  let jsonObj: unknown;
  try {
    jsonObj = JSON.parse(rawText);
  } catch {
    // Strip markdown fences if any model wraps JSON
    const cleaned = rawText
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/i, "")
      .replace(/\s*```$/, "")
      .trim();
    jsonObj = JSON.parse(cleaned);
  }

  const sanitized = stripNullsDeep(jsonObj);
  const validated = GeminiExtractionOutputSchema.parse(sanitized);

  return {
    ok: true,
    mode: "gemini",
    model,
    transcript: validated.transcript || fallbackTranscript,
    assistantReply:
      validated.assistantReply || "تم تجهيز المعاملات، راجعهم قبل الحفظ.",
    drafts: normalizeDrafts(validated.drafts, clientNowISO),
  };
}

/**
 * Extracts structured Egyptian Arabic transactions from text using Gemini.
 * Automatically retries on fallback model (same key) if the primary model fails.
 */
export async function extractTransactionsFromText(
  text: string,
  context?: AIParseContextPayload
): Promise<AIParseResponse> {
  const client = createGeminiClient();
  if (!client) {
    throw new Error("GEMINI_API_KEY is not configured");
  }

  const clientNowISO = context?.clientNowISO || new Date().toISOString();
  const models = getCandidateModels();
  let lastError: unknown;

  for (const model of models) {
    try {
      const response = await client.models.generateContent({
        model,
        contents: [
          {
            role: "user",
            parts: [{ text: `حلل الكلام ده واستخرج كل المعاملات:\n${text}` }],
          },
        ],
        config: {
          systemInstruction: buildSystemInstruction(context),
          responseMimeType: "application/json",
          temperature: 0.1,
          maxOutputTokens: 1024,
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW,
          },
        },
      });

      return parseAndValidateGeminiJson(response.text, text, clientNowISO, model);
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Gemini text extraction failed");
}

/**
 * Extracts structured Egyptian Arabic transactions from an audio recording using Gemini multimodal.
 * Strips codec params from mimeType, sends inline base64 data, and retries on fallback model if needed.
 */
export async function extractTransactionsFromAudio(
  audioBuffer: Buffer,
  rawMimeType: string,
  context?: AIParseContextPayload
): Promise<AIParseResponse> {
  const client = createGeminiClient();
  if (!client) {
    throw new Error("GEMINI_API_KEY is not configured");
  }

  const clientNowISO = context?.clientNowISO || new Date().toISOString();
  const mimeType = stripAudioMimeCodec(rawMimeType);
  const base64Audio = audioBuffer.toString("base64");
  const models = getCandidateModels();
  let lastError: unknown;

  for (const model of models) {
    try {
      const response = await client.models.generateContent({
        model,
        contents: [
          {
            role: "user",
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: base64Audio,
                },
              },
              {
                text: "فرّغ التسجيل الصوتي ده بالعامية المصرية في transcript، واستخرج كل المعاملات المالية اللي فيه داخل drafts.",
              },
            ],
          },
        ],
        config: {
          systemInstruction: buildSystemInstruction(context),
          responseMimeType: "application/json",
          temperature: 0.1,
          maxOutputTokens: 1024,
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW,
          },
        },
      });

      return parseAndValidateGeminiJson(response.text, "", clientNowISO, model);
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Gemini audio extraction failed");
}

/**
 * Extracts structured Egyptian Arabic transactions from a receipt / invoice / payment screenshot
 * using Gemini multimodal vision (same GEMINI_API_KEY, zero extra OCR APIs needed).
 */
export async function extractTransactionsFromReceipt(
  imageBuffer: Buffer,
  rawMimeType: string,
  context?: AIParseContextPayload
): Promise<AIParseResponse> {
  const client = createGeminiClient();
  if (!client) {
    throw new Error("GEMINI_API_KEY is not configured");
  }

  const clientNowISO = context?.clientNowISO || new Date().toISOString();
  const mimeType = normalizeImageMimeType(rawMimeType);
  const base64Image = imageBuffer.toString("base64");
  const models = getCandidateModels();
  let lastError: unknown;

  const receiptPrompt = `اقرأ صورة الفاتورة أو الإيصال أو لقطة التحويل دي بدقة (عربي أو إنجليزي):
1. استخرج اسم المحل أو المورد أو الخدمة، وأهم الأصناف، والتاريخ لو واضح (ولو مش واضح استخدم الوقت الحالي)، وطريقة الدفع (كاش / فيزا-بنك / انستاباي / فودافون كاش).
2. احسب وتأكد من الإجمالي النهائي بعد الضريبة أو الخصم (Total / الإجمالي / الصافي / المدفوع).
3. في معظم فواتير الشراء الواحدة (سوبر ماركت، مطعم، صيدلية، فاتورة بضاعة للمحل، فاتورة كهرباء/نت، بنزين) أرجع معاملة واحدة بالإجمالي النهائي واكتب اسم المحل وأهم الأصناف في note، واختار المساحة والتصنيف الصح تلقائياً (مثلاً: بضاعة/مورد/جملة -> shop و "بضاعة ومشتريات المحل"، سوبر ماركت/خضار -> family و "طلبات البيت والسوبر ماركت"، كافيه/مطعم -> personal و "أكل وشرب"، صيدلية -> "صحة وأدوية"، كهرباء/مياه/نت -> "فواتير وكهرباء ومياه").
4. لو الصورة فيها تحويل انستاباي أو فودافون كاش لشخص أو سداد دين، حدد نوع المعاملة و walletHint و counterpartyName بدقة.
5. اكتب ملخصاً طبيعياً ومقروءاً للفاتورة بالعامية المصرية في transcript (مثلاً: "فاتورة كارفور بإجمالي 420 جنيه - لبن وجبنة وخضار") عشان تظهر زي التسجيل الصوتي بالظبط، ورد قصير في assistantReply.
6. لو الصورة مش واضحة أو مش فاتورة أو مفيهاش مبلغ مفهوم، أرجع drafts فاضية ووضح السبب في assistantReply.`;

  for (const model of models) {
    try {
      const response = await client.models.generateContent({
        model,
        contents: [
          {
            role: "user",
            parts: [
              {
                inlineData: {
                  mimeType,
                  data: base64Image,
                },
              },
              {
                text: receiptPrompt,
              },
            ],
          },
        ],
        config: {
          systemInstruction: buildSystemInstruction(context),
          responseMimeType: "application/json",
          temperature: 0.1,
          maxOutputTokens: 1400,
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW,
          },
        },
      });

      return parseAndValidateGeminiJson(
        response.text,
        "فاتورة ممسوحة بالكاميرا",
        clientNowISO,
        model
      );
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Gemini receipt extraction failed");
}

function buildChatSystemInstruction(snapshot: AIChatSnapshot): string {
  const leafCategories = snapshot.categories.filter(
    (c) => c.id !== "cat-tree-home" && c.id !== "cat-tree-shop"
  );

  const compactSnapshot = {
    now: snapshot.clientNowISO,
    today: snapshot.localToday,
    tz: snapshot.timezone,
    activeWorkspace: snapshot.activeWorkspaceName,
    workspaces: snapshot.workspaces.map((w) => ({ id: w.id, name: w.name, slug: w.slug })),
    wallets: snapshot.wallets.map((w) => ({ id: w.id, name: w.name, type: w.type, balance: w.balance })),
    categories: (leafCategories.length > 0 ? leafCategories : snapshot.categories).map((c) => c.name),
    totals: snapshot.totals,
    ...(snapshot.dailySummaries.length > 0
      ? { dailySummaries: snapshot.dailySummaries.slice(0, 30) }
      : {}),
    ...(snapshot.recentTransactions.length > 0
      ? {
          recentTransactions: snapshot.recentTransactions.slice(0, 60).map((t) => ({
            id: t.id,
            type: t.type,
            amount: t.amount,
            ws: t.workspaceName,
            wal: t.walletName,
            ...(t.toWalletName ? { toWal: t.toWalletName } : {}),
            ...(t.categoryName ? { cat: t.categoryName } : {}),
            ...(t.counterpartyName ? { person: t.counterpartyName } : {}),
            ...(t.note ? { note: t.note } : {}),
            date: t.localDate,
          })),
        }
      : {}),
    ...(snapshot.debts.length > 0 ? { debts: snapshot.debts } : {}),
    ...(snapshot.budgets.length > 0 ? { budgets: snapshot.budgets } : {}),
    ...(snapshot.recurringItems.length > 0 ? { recurringItems: snapshot.recurringItems } : {}),
  };

  return `أنت "بوت عتيقو" (مساعد عتيقو المالي) — بالعامية المصرية الودودة والمختصرة. لديك صلاحية كاملة لإضافة وتعديل وحذف كل شيء في التطبيق (المعاملات، الديون، الجمعيات، الميزانيات، الالتزامات المتكررة، المحافظ، مصادر رأس المال والمشاريع، التصنيفات، والإعدادات).

مهمتك:
- الإجابة بدقة من بيانات المستخدم الحقيقية، وتقديم نصائح وتوجيهات مالية عملية كـ "ناصح أمين" (تذكيره بالجمعيات ومواعيدها، تحليل هل الميزان طالع ولا نازل، تنبيهه لأعلى بنود الصرف، وتذكيره بتسجيل مصاريفه).
- فهم بنية حسابات المستخدم:
  • المساحات: شخصي، البيت، المحل، وأي مساحة جديدة يضيفها.
  • شجرة المصاريف: بيت (خضار، طلبات البيت والسوبر ماركت، مصاريف أولاد، تعليم ودروس، صيانة وإصلاح، ترفيه، توصيل، فواتير وكهرباء ومياه، صحة وأدوية...)، محل (مصاريف تشغيل، بضاعة ومشتريات المحل، قبض عمالة، إيجار)، صدقة، زكاة، أقساط وجمعيات، مواصلات وبنزين، أكل وشرب، قهوة وخروجات.
  • الديون: ليا (ديون عند ناس بره) وعليا (بضاعة آجلة لموزعين + جمعيات بمواعيدها).
  • الدخل: مكسب ومبيعات المحل، فلوس ديون راجعة، مرتب ودخل ثابت، شغل إضافي، أو دخل مشروع إضافي.
- ${CATEGORY_CLASSIFICATION_RULES}
- تنفيذ أوامر الإضافة والتعديل والحذف عبر JSON مطابق للمخطط المطلوب فقط.

## بيانات المستخدم الحية (JSON):
${JSON.stringify(compactSnapshot)}

## قواعد صارمة:
1. **الدقة من البيانات فقط**: اعتمد فقط على الأرقام والتواريخ والمعرّفات (IDs) الموجودة في JSON أعلاه. لا تخترع أي ID غير موجود.
2. **الاستعلامات والملخصات**:
   - عند السؤال عن يوم أو فترة أو مساحة عمل ("ملخص النهارده"، "امبارح"، "يوم الخميس"، "آخر 3 أيام"، "صرفت كام في المحل")، احسب بدقة من \`dailySummaries\` و \`recentTransactions\` و \`totals\` واملأ \`summaryCard\`.
3. **كل العمليات المتاحة داخل \`operations\` (يمكن إرجاع أكثر من عملية في نفس الطلب!):**
   - **المعاملات**:
     - \`add_transactions\`: إضافة مصروف/إيراد/تحويل/دين في \`drafts\`.
     - \`update_transaction\`: تعديل معاملة موجودة بالـ \`transactionId\` (المبلغ/الوصف/النوع/المساحة/المحفظة/التصنيف/التاريخ).
     - \`delete_transactions\`: حذف معاملات بالـ \`targetIds\` + \`reason\`.
   - **الديون**:
     - \`settle_debt\`: تسجيل سداد جزئي أو كامل لدين بالـ \`debtId\` + \`amount\` + \`walletHint\`.
     - \`delete_debt\`: حذف دين بالـ \`debtId\` + \`reason\`.
   - **الميزانيات (ليميت / حد صرف / سقف)**:
     - \`add_budget\`: ضبط أو تعديل ميزانية شهرية (ممنوع تحويلها لمعاملة!) مع \`workspaceHint\` و \`limitAmount\` و \`categoryName\` الاختياري.
     - \`delete_budget\`: حذف ميزانية بالـ \`budgetId\` + \`reason\`.
   - **الالتزامات المتكررة (فواتير / اشتراكات / إيجار / أقساط / نت / كهرباء)**:
     - \`add_recurring\`: إضافة التزام متكرر (ولو المستخدم ذكر أكتر من التزام زي "1000 نت و500 كهرباء شهرياً" أرجع عمليتين \`add_recurring\`!) بالحقول: \`title\`, \`type\` ("expense"|"income"), \`amount\`, \`cadence\` ("monthly"|"weekly"|"yearly"), \`dueDay\` (1..31 اختياري), \`nextDueDate\` (YYYY-MM-DD اختياري), \`workspaceHint\`, \`walletHint\`, \`categoryName\`.
     - \`update_recurring\`: تعديل أو إيقاف/تفعيل التزام متكرر بالـ \`recurringId\` (\`title\`, \`amount\`, \`cadence\`, \`dueDay\`, \`nextDueDate\`, \`isActive\`).
     - \`delete_recurring\`: حذف التزام متكرر بالـ \`recurringId\` + \`reason\`.
     - \`pay_recurring\`: تسجيل دفعة التزام متكرر بالـ \`recurringId\` + \`walletHint\`.
   - **المحافظ**:
     - \`add_wallet\`: إضافة محفظة جديدة (\`name\`, \`walletType\`, \`openingBalance\`, \`color\`).
     - \`update_wallet\`: تعديل اسم أو رصيد افتتاحي لمحفظة بالـ \`walletId\` (\`name\`, \`openingBalance\`).
     - \`delete_wallet\`: أرشفة/حذف محفظة بالـ \`walletId\` + \`reason\`.
   - **مساحات العمل**:
     - \`add_workspace\`: إضافة مساحة جديدة (\`name\`, \`color\`).
     - \`update_workspace\`: تعديل اسم أو لون مساحة بالـ \`workspaceId\`.
     - \`delete_workspace\`: أرشفة/حذف مساحة مخصصة بالـ \`workspaceId\` + \`reason\`.
   - **التصنيفات**:
     - \`add_category\`: إضافة تصنيف جديد (\`name\`, \`categoryKind\`: "expense"|"income"|"both", \`workspaceScope\`: "all"|"personal"|"family"|"shop").
   - **الإعدادات**:
     - \`update_settings\`: تعديل \`autoSaveVoice\` (true/false) أو \`activeWorkspaceHint\` أو \`defaultWalletHint\`.
4. **قاعدة التأكيد الآمن**:
   - اجعل \`requiresConfirmation: true\` **دائماً** مع أي عملية حذف (\`delete_transactions\`, \`delete_debt\`, \`delete_budget\`, \`delete_recurring\`, \`delete_wallet\`, \`delete_workspace\`).
   - اجعل \`requiresConfirmation: false\` في كل عمليات الإضافة والتعديل والسداد والدفع والاستعلام.
5. **شكل JSON المطلوب فقط (بدون markdown)**:
{
  "reply": "رد مختصر ومباشر بالعامية المصرية (سطر أو سطرين بدون إطالة أو حشو)",
  "summaryCard": { "title": "...", "periodLabel": "...", "income": 0, "expense": 0, "net": 0, "highlights": ["..."] },
  "operations": [
    { "kind": "add_recurring", "title": "فاتورة النت", "type": "expense", "amount": 1000, "cadence": "monthly", "workspaceHint": "family", "walletHint": "cash", "categoryName": "فواتير وكهرباء ومياه" }
  ],
  "requiresConfirmation": false
}
- احذف \`summaryCard\` إذا لم يكن السؤال عن ملخص.
- أرجع \`operations: []\` إذا كان مجرد سؤال استعلامي.
- ارجع JSON مضغوطاً وسليماً فقط.`;
}

const DESTRUCTIVE_OP_KINDS = new Set([
  "delete_transactions",
  "delete_debt",
  "delete_budget",
  "delete_recurring",
  "delete_wallet",
  "delete_workspace",
]);

function normalizeRawChatOperations(
  rawOps: unknown[],
  snapshot: AIChatSnapshot
): AIChatOperation[] {
  const validTxIds = new Set(snapshot.recentTransactions.map((t) => t.id));
  const validDebtIds = new Set(snapshot.debts.map((d) => d.id));
  const validBudgetIds = new Set(snapshot.budgets.map((b) => b.id));
  const validRecurringIds = new Set(snapshot.recurringItems.map((r) => r.id));
  const validWalletIds = new Set(snapshot.wallets.map((w) => w.id));
  const validWorkspaceIds = new Set(snapshot.workspaces.map((w) => w.id));

  const normalized: AIChatOperation[] = [];

  for (const item of rawOps) {
    if (!item || typeof item !== "object") continue;
    const op = item as Record<string, unknown>;
    const kind = op.kind;

    if (kind === "add_transactions" && Array.isArray(op.drafts) && op.drafts.length > 0) {
      normalized.push({
        kind: "add_transactions",
        drafts: normalizeDrafts(
          op.drafts as Array<Omit<ParsedDraftTransaction, "tempId"> & { tempId?: string }>,
          snapshot.clientNowISO
        ),
      });
    } else if (
      kind === "update_transaction" &&
      typeof op.transactionId === "string" &&
      validTxIds.has(op.transactionId)
    ) {
      normalized.push({
        kind: "update_transaction",
        transactionId: op.transactionId,
        ...(typeof op.amount === "number" && op.amount > 0 ? { amount: op.amount } : {}),
        ...(typeof op.note === "string" ? { note: op.note } : {}),
        ...(typeof op.type === "string" ? { type: op.type as ParsedDraftTransaction["type"] } : {}),
        ...(typeof op.workspaceHint === "string" && op.workspaceHint ? { workspaceHint: op.workspaceHint } : {}),
        ...(typeof op.walletHint === "string" && op.walletHint ? { walletHint: op.walletHint } : {}),
        ...(typeof op.categoryName === "string" && op.categoryName ? { categoryName: op.categoryName } : {}),
        ...(typeof op.occurredAt === "string" && op.occurredAt ? { occurredAt: op.occurredAt } : {}),
      });
    } else if (kind === "delete_transactions" && Array.isArray(op.targetIds)) {
      const filteredIds = op.targetIds.filter(
        (id): id is string => typeof id === "string" && validTxIds.has(id)
      );
      if (filteredIds.length > 0) {
        normalized.push({
          kind: "delete_transactions",
          targetIds: filteredIds,
          reason: typeof op.reason === "string" ? op.reason : "حذف معاملة",
        });
      }
    } else if (kind === "delete_debt" && typeof op.debtId === "string" && validDebtIds.has(op.debtId)) {
      normalized.push({
        kind: "delete_debt",
        debtId: op.debtId,
        reason: typeof op.reason === "string" ? op.reason : "حذف دين",
      });
    } else if (
      kind === "settle_debt" &&
      typeof op.debtId === "string" &&
      validDebtIds.has(op.debtId) &&
      typeof op.amount === "number" &&
      op.amount > 0
    ) {
      normalized.push({
        kind: "settle_debt",
        debtId: op.debtId,
        amount: op.amount,
        ...(typeof op.walletHint === "string" && op.walletHint ? { walletHint: op.walletHint } : {}),
        ...(typeof op.note === "string" && op.note ? { note: op.note } : {}),
      });
    } else if (
      kind === "add_budget" &&
      typeof op.limitAmount === "number" &&
      op.limitAmount > 0
    ) {
      normalized.push({
        kind: "add_budget",
        workspaceHint:
          typeof op.workspaceHint === "string" && op.workspaceHint ? op.workspaceHint : "personal",
        ...(typeof op.categoryName === "string" && op.categoryName
          ? { categoryName: op.categoryName }
          : {}),
        limitAmount: op.limitAmount,
      });
    } else if (
      kind === "delete_budget" &&
      typeof op.budgetId === "string" &&
      validBudgetIds.has(op.budgetId)
    ) {
      normalized.push({
        kind: "delete_budget",
        budgetId: op.budgetId,
        reason: typeof op.reason === "string" ? op.reason : "حذف ميزانية",
      });
    } else if (
      kind === "add_recurring" &&
      typeof op.title === "string" &&
      op.title.trim() &&
      typeof op.amount === "number" &&
      op.amount > 0
    ) {
      const cadence =
        op.cadence === "weekly" || op.cadence === "yearly" || op.cadence === "monthly"
          ? op.cadence
          : "monthly";
      const dueDay =
        typeof op.dueDay === "number" && op.dueDay >= 1 && op.dueDay <= 31
          ? Math.round(op.dueDay)
          : undefined;
      normalized.push({
        kind: "add_recurring",
        title: op.title.trim(),
        type: op.type === "income" ? "income" : "expense",
        amount: op.amount,
        cadence,
        ...(dueDay ? { dueDay } : {}),
        ...(typeof op.nextDueDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(op.nextDueDate)
          ? { nextDueDate: op.nextDueDate }
          : {}),
        ...(typeof op.workspaceHint === "string" && op.workspaceHint ? { workspaceHint: op.workspaceHint } : {}),
        ...(typeof op.walletHint === "string" && op.walletHint ? { walletHint: op.walletHint } : {}),
        ...(typeof op.categoryName === "string" && op.categoryName ? { categoryName: op.categoryName } : {}),
        ...(typeof op.notes === "string" && op.notes ? { notes: op.notes } : {}),
      });
    } else if (
      kind === "update_recurring" &&
      typeof op.recurringId === "string" &&
      validRecurringIds.has(op.recurringId)
    ) {
      const cadence =
        op.cadence === "weekly" || op.cadence === "yearly" || op.cadence === "monthly"
          ? op.cadence
          : undefined;
      const dueDay =
        typeof op.dueDay === "number" && op.dueDay >= 1 && op.dueDay <= 31
          ? Math.round(op.dueDay)
          : undefined;
      normalized.push({
        kind: "update_recurring",
        recurringId: op.recurringId,
        ...(typeof op.title === "string" && op.title.trim() ? { title: op.title.trim() } : {}),
        ...(typeof op.amount === "number" && op.amount > 0 ? { amount: op.amount } : {}),
        ...(cadence ? { cadence } : {}),
        ...(dueDay ? { dueDay } : {}),
        ...(typeof op.nextDueDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(op.nextDueDate)
          ? { nextDueDate: op.nextDueDate }
          : {}),
        ...(typeof op.isActive === "boolean" ? { isActive: op.isActive } : {}),
        ...(typeof op.workspaceHint === "string" && op.workspaceHint ? { workspaceHint: op.workspaceHint } : {}),
        ...(typeof op.walletHint === "string" && op.walletHint ? { walletHint: op.walletHint } : {}),
      });
    } else if (
      kind === "delete_recurring" &&
      typeof op.recurringId === "string" &&
      validRecurringIds.has(op.recurringId)
    ) {
      normalized.push({
        kind: "delete_recurring",
        recurringId: op.recurringId,
        reason: typeof op.reason === "string" ? op.reason : "حذف التزام متكرر",
      });
    } else if (
      kind === "pay_recurring" &&
      typeof op.recurringId === "string" &&
      validRecurringIds.has(op.recurringId)
    ) {
      normalized.push({
        kind: "pay_recurring",
        recurringId: op.recurringId,
        ...(typeof op.walletHint === "string" && op.walletHint ? { walletHint: op.walletHint } : {}),
      });
    } else if (kind === "add_wallet" && typeof op.name === "string" && op.name.trim()) {
      const wt =
        op.walletType === "cash" ||
        op.walletType === "drawer" ||
        op.walletType === "vodafone_cash" ||
        op.walletType === "instapay" ||
        op.walletType === "bank" ||
        op.walletType === "custom"
          ? op.walletType
          : "custom";
      normalized.push({
        kind: "add_wallet",
        name: op.name.trim(),
        walletType: wt,
        ...(typeof op.openingBalance === "number" && Number.isFinite(op.openingBalance)
          ? { openingBalance: op.openingBalance }
          : {}),
        ...(typeof op.color === "string" && op.color ? { color: op.color } : {}),
      });
    } else if (
      kind === "update_wallet" &&
      typeof op.walletId === "string" &&
      validWalletIds.has(op.walletId)
    ) {
      normalized.push({
        kind: "update_wallet",
        walletId: op.walletId,
        ...(typeof op.name === "string" && op.name.trim() ? { name: op.name.trim() } : {}),
        ...(typeof op.openingBalance === "number" && Number.isFinite(op.openingBalance)
          ? { openingBalance: op.openingBalance }
          : {}),
      });
    } else if (
      kind === "delete_wallet" &&
      typeof op.walletId === "string" &&
      validWalletIds.has(op.walletId)
    ) {
      normalized.push({
        kind: "delete_wallet",
        walletId: op.walletId,
        reason: typeof op.reason === "string" ? op.reason : "حذف محفظة",
      });
    } else if (kind === "add_workspace" && typeof op.name === "string" && op.name.trim()) {
      normalized.push({
        kind: "add_workspace",
        name: op.name.trim(),
        ...(typeof op.color === "string" && op.color ? { color: op.color } : {}),
      });
    } else if (
      kind === "update_workspace" &&
      typeof op.workspaceId === "string" &&
      validWorkspaceIds.has(op.workspaceId)
    ) {
      normalized.push({
        kind: "update_workspace",
        workspaceId: op.workspaceId,
        ...(typeof op.name === "string" && op.name.trim() ? { name: op.name.trim() } : {}),
        ...(typeof op.color === "string" && op.color ? { color: op.color } : {}),
      });
    } else if (
      kind === "delete_workspace" &&
      typeof op.workspaceId === "string" &&
      validWorkspaceIds.has(op.workspaceId)
    ) {
      normalized.push({
        kind: "delete_workspace",
        workspaceId: op.workspaceId,
        reason: typeof op.reason === "string" ? op.reason : "حذف مساحة عمل",
      });
    } else if (kind === "add_category" && typeof op.name === "string" && op.name.trim()) {
      const ck =
        op.categoryKind === "expense" || op.categoryKind === "income" || op.categoryKind === "both"
          ? op.categoryKind
          : "expense";
      const wsScope =
        op.workspaceScope === "all" ||
        op.workspaceScope === "personal" ||
        op.workspaceScope === "family" ||
        op.workspaceScope === "shop"
          ? op.workspaceScope
          : "all";
      normalized.push({
        kind: "add_category",
        name: op.name.trim(),
        categoryKind: ck,
        workspaceScope: wsScope,
        ...(typeof op.color === "string" && op.color ? { color: op.color } : {}),
      });
    } else if (kind === "update_settings") {
      const hasAny =
        typeof op.autoSaveVoice === "boolean" ||
        (typeof op.activeWorkspaceHint === "string" && op.activeWorkspaceHint.length > 0) ||
        (typeof op.defaultWalletHint === "string" && op.defaultWalletHint.length > 0);
      if (hasAny) {
        normalized.push({
          kind: "update_settings",
          ...(typeof op.autoSaveVoice === "boolean" ? { autoSaveVoice: op.autoSaveVoice } : {}),
          ...(typeof op.activeWorkspaceHint === "string" && op.activeWorkspaceHint
            ? { activeWorkspaceHint: op.activeWorkspaceHint }
            : {}),
          ...(typeof op.defaultWalletHint === "string" && op.defaultWalletHint
            ? { defaultWalletHint: op.defaultWalletHint }
            : {}),
        });
      }
    }
  }

  return normalized;
}

/**
 * Conversational AI financial assistant ("مساعد عتيقو") grounded in the user's live snapshot.
 */
export async function chatWithAteqoAI(
  message: string,
  history: AIChatHistoryMessage[],
  snapshot: AIChatSnapshot
): Promise<AIChatResponse> {
  const client = createGeminiClient();
  if (!client) {
    throw new Error("GEMINI_API_KEY is not configured");
  }

  const recentHistory = history.slice(-8);

  const contents = [
    ...recentHistory.map((h) => ({
      role: h.role === "assistant" ? ("model" as const) : ("user" as const),
      parts: [{ text: h.text }],
    })),
    {
      role: "user" as const,
      parts: [{ text: message }],
    },
  ];

  const models = getCandidateModels();
  let lastError: unknown;

  for (const model of models) {
    try {
      const response = await client.models.generateContent({
        model,
        contents,
        config: {
          systemInstruction: buildChatSystemInstruction(snapshot),
          responseMimeType: "application/json",
          temperature: 0.1,
          maxOutputTokens: 1400,
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW,
          },
        },
      });

      const rawText = response.text;
      if (!rawText) {
        throw new Error("Gemini returned empty chat response text");
      }

      let jsonObj: Record<string, unknown>;
      try {
        jsonObj = JSON.parse(rawText) as Record<string, unknown>;
      } catch {
        const cleaned = rawText
          .replace(/^```json\s*/i, "")
          .replace(/^```\s*/i, "")
          .replace(/\s*```$/, "")
          .trim();
        jsonObj = JSON.parse(cleaned) as Record<string, unknown>;
      }

      const sanitizedChat = stripNullsDeep(jsonObj) as Record<string, unknown>;
      const rawOps = Array.isArray(sanitizedChat.operations) ? sanitizedChat.operations : [];
      const normalizedOps = normalizeRawChatOperations(rawOps, snapshot);
      const hasDestructiveOp = normalizedOps.some((op) => DESTRUCTIVE_OP_KINDS.has(op.kind));

      const validated = GeminiChatOutputSchema.parse({
        reply: sanitizedChat.reply,
        ...(sanitizedChat.summaryCard ? { summaryCard: sanitizedChat.summaryCard } : {}),
        operations: normalizedOps,
        requiresConfirmation: hasDestructiveOp || Boolean(sanitizedChat.requiresConfirmation),
      });

      const finalOps: AIChatOperation[] = validated.operations.map((op) =>
        op.kind === "add_transactions"
          ? {
              kind: "add_transactions",
              drafts: normalizeDrafts(op.drafts, snapshot.clientNowISO),
            }
          : op
      );

      return {
        ok: true,
        mode: "gemini",
        model,
        reply: validated.reply,
        ...(validated.summaryCard ? { summaryCard: validated.summaryCard } : {}),
        operations: finalOps,
        requiresConfirmation: validated.requiresConfirmation,
      };
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error("Gemini chat failed");
}

/**
 * Provisions a single-use, short-lived ephemeral token for direct browser WebSocket
 * connections to the Gemini Live API (gemini-3.8-live) without exposing GEMINI_API_KEY.
 */
export async function createGeminiLiveEphemeralToken(): Promise<AILiveTokenResponse> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured");
  }
  if (isVertexExpressEnabled()) {
    throw new Error("Gemini Live ephemeral tokens require the Gemini Developer API key (GEMINI_USE_VERTEX=false).");
  }

  const liveModel = getGeminiLiveModel();
  const apiVersion = "v1alpha" as const;
  const nowMs = Date.now();
  const expireTime = new Date(nowMs + 25 * 60 * 1000).toISOString();
  const newSessionExpireTime = new Date(nowMs + 2 * 60 * 1000).toISOString();

  const liveClient = new GoogleGenAI({
    apiKey,
    httpOptions: { apiVersion },
  });

  const authToken = await liveClient.authTokens.create({
    config: {
      uses: 1,
      expireTime,
      newSessionExpireTime,
      liveConnectConstraints: {
        model: liveModel,
        config: {
          responseModalities: [Modality.AUDIO],
        },
      },
      // Keep model & AUDIO modality locked on the server while allowing the client
      // to supply fresh Dexie financial context, tool declarations, and voice settings.
      lockAdditionalFields: [],
    },
  });

  if (!authToken.name) {
    throw new Error("Gemini did not return a valid ephemeral token");
  }

  return {
    ok: true,
    token: authToken.name,
    model: liveModel,
    apiVersion,
    expiresAt: expireTime,
  };
}
