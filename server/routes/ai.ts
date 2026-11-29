import { Hono } from "hono";
import {
  AIParseContextSchema,
  ChatRequestSchema,
  TextParseRequestSchema,
} from "../../shared/schemas.js";
import type { AIParseContextPayload, AIParseResponse } from "../../shared/types.js";
import { chatFallback } from "../lib/fallbackChat.js";
import { parseEgyptianArabicFallback } from "../lib/fallbackParser.js";
import {
  chatWithAteqoAI,
  createGeminiLiveEphemeralToken,
  extractTransactionsFromAudio,
  extractTransactionsFromReceipt,
  extractTransactionsFromText,
  getGeminiStatus,
} from "../lib/gemini.js";

export const MAX_AUDIO_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_RECEIPT_BYTES = 12 * 1024 * 1024; // 12 MB

export const aiRoutes = new Hono();

function sanitizeErrorMessage(err: unknown): string {
  if (err instanceof Error) {
    // Never risk leaking API keys if any upstream SDK embeds query params
    return err.message.replace(/key=[^&\s]+/gi, "key=[REDACTED]").slice(0, 200);
  }
  return "Unknown error";
}

aiRoutes.post("/text", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = TextParseRequestSchema.safeParse(body);

  if (!parsed.success) {
    return c.json(
      {
        ok: false,
        error: "من فضلك اكتب تفاصيل المعاملة الأول.",
        details: parsed.error.flatten(),
      },
      400
    );
  }

  const { text, context } = parsed.data;
  const aiStatus = getGeminiStatus();

  if (!aiStatus.configured) {
    return c.json(parseEgyptianArabicFallback(text, context, aiStatus.model));
  }

  try {
    const result = await extractTransactionsFromText(text, context);
    return c.json(result);
  } catch (err) {
    console.warn(`[ateqo-api] Gemini /text fallback triggered: ${sanitizeErrorMessage(err)}`);
    const fallback = parseEgyptianArabicFallback(text, context, aiStatus.model);
    return c.json(fallback);
  }
});

aiRoutes.post("/voice", async (c) => {
  let formData: FormData;
  try {
    formData = await c.req.formData();
  } catch {
    return c.json(
      { ok: false, error: "صيغة الطلب غير صالحة، لازم يكون multipart/form-data." },
      400
    );
  }

  const audioEntry = formData.get("audio");
  if (!audioEntry || typeof audioEntry === "string") {
    return c.json(
      { ok: false, error: "مفيش ملف صوت مرفق في الطلب." },
      400
    );
  }

  if (audioEntry.size === 0) {
    return c.json(
      { ok: false, error: "التسجيل الصوتي فاضي، جرب تسجل تاني." },
      400
    );
  }

  if (audioEntry.size > MAX_AUDIO_BYTES) {
    return c.json(
      { ok: false, error: "حجم التسجيل الصوتي كبير جداً (الحد الأقصى 15 ميجابايت)." },
      413
    );
  }

  let context: AIParseContextPayload | undefined;
  const rawContext = formData.get("context");
  if (typeof rawContext === "string" && rawContext.trim()) {
    try {
      const parsedJson = JSON.parse(rawContext);
      const parsedCtx = AIParseContextSchema.safeParse(parsedJson);
      if (parsedCtx.success) {
        context = parsedCtx.data;
      }
    } catch {
      return c.json(
        { ok: false, error: "بيانات السياق (context) مش JSON سليم." },
        400
      );
    }
  }

  const optionalTranscript = formData.get("transcript");
  const fallbackTranscript =
    typeof optionalTranscript === "string" ? optionalTranscript.trim() : "";

  const aiStatus = getGeminiStatus();

  if (!aiStatus.configured) {
    if (fallbackTranscript) {
      return c.json(
        parseEgyptianArabicFallback(fallbackTranscript, context, aiStatus.model)
      );
    }
    const response: AIParseResponse = {
      ok: true,
      mode: "fallback",
      model: aiStatus.model,
      transcript: "",
      assistantReply:
        "التحليل الصوتي بالذكاء الاصطناعي مش متفعّل حالياً، تقدر تكتب المعاملة وهتتحلل فوراً.",
      drafts: [],
    };
    return c.json(response);
  }

  try {
    const arrayBuffer = await audioEntry.arrayBuffer();
    const audioBuffer = Buffer.from(arrayBuffer);
    const mimeType = audioEntry.type || "audio/webm";
    const result = await extractTransactionsFromAudio(audioBuffer, mimeType, context);
    return c.json(result);
  } catch (err) {
    console.warn(`[ateqo-api] Gemini /voice fallback triggered: ${sanitizeErrorMessage(err)}`);

    if (fallbackTranscript) {
      return c.json(
        parseEgyptianArabicFallback(fallbackTranscript, context, aiStatus.model)
      );
    }

    const response: AIParseResponse = {
      ok: true,
      mode: "fallback",
      model: aiStatus.model,
      transcript: "",
      assistantReply:
        "حصلت مشكلة مؤقتة في تحليل الصوت، جرب تاني بعد لحظة أو اكتب المعاملة نصياً.",
      drafts: [],
    };
    return c.json(response);
  }
});

aiRoutes.post("/receipt", async (c) => {
  let formData: FormData;
  try {
    formData = await c.req.formData();
  } catch {
    return c.json(
      { ok: false, error: "صيغة الطلب غير صالحة، لازم يكون multipart/form-data." },
      400
    );
  }

  const imageEntry = formData.get("image");
  if (!imageEntry || typeof imageEntry === "string") {
    return c.json(
      { ok: false, error: "مفيش صورة فاتورة مرفقة في الطلب." },
      400
    );
  }

  if (imageEntry.size === 0) {
    return c.json(
      { ok: false, error: "صورة الفاتورة فاضية، جرب تصوّرها تاني." },
      400
    );
  }

  if (imageEntry.size > MAX_RECEIPT_BYTES) {
    return c.json(
      { ok: false, error: "حجم صورة الفاتورة كبير جداً (الحد الأقصى 12 ميجابايت)." },
      413
    );
  }

  const mimeType = imageEntry.type || "image/jpeg";
  if (mimeType && !mimeType.startsWith("image/")) {
    return c.json(
      { ok: false, error: "الملف المرفق لازم يكون صورة فاتورة صالحة (JPG / PNG / WebP)." },
      400
    );
  }

  let context: AIParseContextPayload | undefined;
  const rawContext = formData.get("context");
  if (typeof rawContext === "string" && rawContext.trim()) {
    try {
      const parsedJson = JSON.parse(rawContext);
      const parsedCtx = AIParseContextSchema.safeParse(parsedJson);
      if (parsedCtx.success) {
        context = parsedCtx.data;
      }
    } catch {
      return c.json(
        { ok: false, error: "بيانات السياق (context) مش JSON سليم." },
        400
      );
    }
  }

  const aiStatus = getGeminiStatus();
  if (!aiStatus.configured) {
    const response: AIParseResponse = {
      ok: true,
      mode: "fallback",
      model: aiStatus.model,
      transcript: "",
      assistantReply:
        "قراءة الفواتير بالذكاء الاصطناعي مش متفعّلة حالياً لأن مفتاح Gemini API غير مضبوط.",
      drafts: [],
    };
    return c.json(response);
  }

  try {
    const arrayBuffer = await imageEntry.arrayBuffer();
    const imageBuffer = Buffer.from(arrayBuffer);
    const result = await extractTransactionsFromReceipt(imageBuffer, mimeType, context);
    return c.json(result);
  } catch (err) {
    console.warn(`[ateqo-api] Gemini /receipt fallback triggered: ${sanitizeErrorMessage(err)}`);
    const response: AIParseResponse = {
      ok: true,
      mode: "fallback",
      model: aiStatus.model,
      transcript: "",
      assistantReply:
        "حصلت مشكلة مؤقتة في قراءة الفاتورة، تأكد إن الصورة واضحة وجرب تاني.",
      drafts: [],
    };
    return c.json(response);
  }
});

aiRoutes.post("/chat", async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = ChatRequestSchema.safeParse(body);

  if (!parsed.success) {
    return c.json(
      {
        ok: false,
        error: "من فضلك اكتب سؤالك أو طلبك الأول.",
        details: parsed.error.flatten(),
      },
      400
    );
  }

  const { message, history, snapshot } = parsed.data;
  const aiStatus = getGeminiStatus();

  if (!aiStatus.configured) {
    return c.json(chatFallback(message, snapshot, aiStatus.model));
  }

  try {
    const result = await chatWithAteqoAI(message, history, snapshot);
    return c.json(result);
  } catch (err) {
    console.warn(`[ateqo-api] Gemini /chat fallback triggered: ${sanitizeErrorMessage(err)}`);
    return c.json(chatFallback(message, snapshot, aiStatus.model));
  }
});

aiRoutes.post("/live-token", async (c) => {
  const aiStatus = getGeminiStatus();

  if (!aiStatus.configured) {
    return c.json(
      {
        ok: false,
        error: "المحادثة الصوتية المباشرة غير مفعّلة حالياً لأن مفتاح Gemini API غير موجود.",
      },
      503
    );
  }

  if (aiStatus.vertexExpress) {
    return c.json(
      {
        ok: false,
        error: "المحادثة الصوتية المباشرة بتحتاج مفتاح Gemini Developer API (مش Vertex Express).",
      },
      400
    );
  }

  try {
    const tokenPayload = await createGeminiLiveEphemeralToken();
    return c.json(tokenPayload);
  } catch (err) {
    console.warn(`[ateqo-api] Gemini /live-token error: ${sanitizeErrorMessage(err)}`);
    return c.json(
      {
        ok: false,
        error: "تعذر بدء جلسة Gemini 3.8 Live دلوقتي، جرب تاني بعد لحظة.",
      },
      502
    );
  }
});
