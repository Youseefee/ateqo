import { Capacitor } from "@capacitor/core";
import type {
  AIChatHistoryMessage,
  AIChatResponse,
  AIChatSnapshot,
  AILiveTokenResponse,
  AIParseContextPayload,
  AIParseResponse,
} from "@shared/types";

export interface ApiHealthResponse {
  ok: boolean;
  service: string;
  timestamp: string;
  ai: {
    configured: boolean;
    vertexExpress: boolean;
    model: string;
    liveModel?: string;
  };
}

export type AIClientErrorCode =
  | "NETWORK"
  | "TIMEOUT"
  | "ABORTED"
  | "HTTP"
  | "INVALID_RESPONSE";

export class AIClientError extends Error {
  readonly code: AIClientErrorCode;
  readonly status?: number;

  constructor(message: string, code: AIClientErrorCode, status?: number) {
    super(message);
    this.name = "AIClientError";
    this.code = code;
    this.status = status;
  }
}

export interface AIRequestOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
}

const DEFAULT_NATIVE_API_BASE_URL = "https://ateqo.vercel.app";

export function getApiBaseUrl(): string {
  const envUrl = import.meta.env.VITE_API_BASE_URL as string | undefined;
  if (envUrl && envUrl.trim()) {
    return envUrl.trim().replace(/\/+$/, "");
  }
  if (Capacitor.isNativePlatform()) {
    return DEFAULT_NATIVE_API_BASE_URL;
  }
  return "";
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  externalSignal?: AbortSignal
): Promise<Response> {
  const controller = new AbortController();
  let timedOut = false;

  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      window.clearTimeout(timer);
      throw new AIClientError("تم إلغاء الطلب.", "ABORTED");
    }
    externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }

  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
    });
  } catch (err) {
    if (timedOut) {
      throw new AIClientError(
        "السيرفر أخد وقت طويل في الرد، جرب تاني.",
        "TIMEOUT"
      );
    }
    if (externalSignal?.aborted || (err instanceof DOMException && err.name === "AbortError")) {
      throw new AIClientError("تم إلغاء الطلب.", "ABORTED");
    }
    throw new AIClientError(
      "تعذر الاتصال بالسيرفر، تأكد من الاتصال بالإنترنت.",
      "NETWORK"
    );
  } finally {
    window.clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener("abort", onExternalAbort);
    }
  }
}

async function parseJsonOrThrow<T>(response: Response): Promise<T> {
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    if (!response.ok) {
      throw new AIClientError(
        `حصل خطأ من السيرفر (${response.status}).`,
        "HTTP",
        response.status
      );
    }
    throw new AIClientError("رد السيرفر غير مفهوم.", "INVALID_RESPONSE", response.status);
  }

  if (!response.ok) {
    const serverErr =
      typeof payload === "object" &&
      payload !== null &&
      "error" in payload &&
      typeof (payload as { error?: unknown }).error === "string"
        ? (payload as { error: string }).error
        : `حصل خطأ من السيرفر (${response.status}).`;

    throw new AIClientError(serverErr, "HTTP", response.status);
  }

  return payload as T;
}

/** Check backend API and Gemini configuration health. */
export async function checkApiHealth(
  options?: AIRequestOptions
): Promise<ApiHealthResponse> {
  const url = `${getApiBaseUrl()}/api/health`;
  const res = await fetchWithTimeout(
    url,
    { method: "GET" },
    options?.timeoutMs ?? 6_000,
    options?.signal
  );
  return parseJsonOrThrow<ApiHealthResponse>(res);
}

/** Parse Egyptian Arabic text into structured transaction drafts. */
export async function parseTextWithAI(
  text: string,
  context?: AIParseContextPayload,
  options?: AIRequestOptions
): Promise<AIParseResponse> {
  const url = `${getApiBaseUrl()}/api/ai/text`;
  const res = await fetchWithTimeout(
    url,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text,
        ...(context ? { context } : {}),
      }),
    },
    options?.timeoutMs ?? 30_000,
    options?.signal
  );

  const data = await parseJsonOrThrow<AIParseResponse>(res);
  if (!data || data.ok !== true || !Array.isArray(data.drafts)) {
    throw new AIClientError("صيغة التحليل الراجعة غير صالحة.", "INVALID_RESPONSE");
  }
  return data;
}

/** Parse an audio recording blob into transcript + structured transaction drafts. */
export async function parseVoiceWithAI(
  audioBlob: Blob,
  context?: AIParseContextPayload,
  options?: AIRequestOptions & { transcript?: string }
): Promise<AIParseResponse> {
  const url = `${getApiBaseUrl()}/api/ai/voice`;
  const formData = new FormData();

  const ext = audioBlob.type.includes("mp4")
    ? "m4a"
    : audioBlob.type.includes("ogg")
      ? "ogg"
      : audioBlob.type.includes("wav")
        ? "wav"
        : "webm";

  formData.append("audio", audioBlob, `recording.${ext}`);

  if (context) {
    formData.append("context", JSON.stringify(context));
  }
  if (options?.transcript) {
    formData.append("transcript", options.transcript);
  }

  const res = await fetchWithTimeout(
    url,
    {
      method: "POST",
      body: formData,
    },
    options?.timeoutMs ?? 45_000,
    options?.signal
  );

  const data = await parseJsonOrThrow<AIParseResponse>(res);
  if (!data || data.ok !== true || !Array.isArray(data.drafts)) {
    throw new AIClientError("صيغة التحليل الصوتي غير صالحة.", "INVALID_RESPONSE");
  }
  return data;
}

/** Parse a receipt/invoice/payment screenshot image into transcript + structured transaction drafts. */
export async function parseReceiptWithAI(
  imageBlob: Blob,
  context?: AIParseContextPayload,
  options?: AIRequestOptions
): Promise<AIParseResponse> {
  const url = `${getApiBaseUrl()}/api/ai/receipt`;
  const formData = new FormData();

  const ext = imageBlob.type.includes("png")
    ? "png"
    : imageBlob.type.includes("webp")
      ? "webp"
      : "jpg";

  formData.append("image", imageBlob, `receipt.${ext}`);

  if (context) {
    formData.append("context", JSON.stringify(context));
  }

  const res = await fetchWithTimeout(
    url,
    {
      method: "POST",
      body: formData,
    },
    options?.timeoutMs ?? 45_000,
    options?.signal
  );

  const data = await parseJsonOrThrow<AIParseResponse>(res);
  if (!data || data.ok !== true || !Array.isArray(data.drafts)) {
    throw new AIClientError("صيغة قراءة الفاتورة غير صالحة.", "INVALID_RESPONSE");
  }
  return data;
}

/** Conversational AI assistant ("مساعد عتيقو") grounded in the user's live financial snapshot. */
export async function chatWithAI(
  message: string,
  history: AIChatHistoryMessage[],
  snapshot: AIChatSnapshot,
  options?: AIRequestOptions
): Promise<AIChatResponse> {
  const url = `${getApiBaseUrl()}/api/ai/chat`;
  const res = await fetchWithTimeout(
    url,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message,
        history: history.slice(-16),
        snapshot,
      }),
    },
    options?.timeoutMs ?? 30_000,
    options?.signal
  );

  const data = await parseJsonOrThrow<AIChatResponse>(res);
  if (!data || data.ok !== true || typeof data.reply !== "string" || !Array.isArray(data.operations)) {
    throw new AIClientError("صيغة رد المساعد غير صالحة.", "INVALID_RESPONSE");
  }
  return data;
}

/** Request a short-lived ephemeral token to connect directly to Gemini 3.8 Live over WebSocket. */
export async function fetchLiveVoiceToken(
  options?: AIRequestOptions
): Promise<AILiveTokenResponse> {
  const url = `${getApiBaseUrl()}/api/ai/live-token`;
  const res = await fetchWithTimeout(
    url,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
    },
    options?.timeoutMs ?? 15_000,
    options?.signal
  );

  const data = await parseJsonOrThrow<AILiveTokenResponse>(res);
  if (!data || data.ok !== true || typeof data.token !== "string" || !data.token) {
    throw new AIClientError("تعذر استلام تصريح المحادثة الصوتية المباشرة.", "INVALID_RESPONSE");
  }
  return data;
}
