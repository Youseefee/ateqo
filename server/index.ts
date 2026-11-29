import "dotenv/config";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { getGeminiStatus } from "./lib/gemini.js";
import { aiRoutes } from "./routes/ai.js";

const ALLOWED_ORIGINS = new Set([
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:4173",
  "http://127.0.0.1:4173",
  "http://localhost",
  "https://localhost",
  "capacitor://localhost",
  "ionic://localhost",
]);

const app = new Hono();

app.use(
  "/api/*",
  cors({
    origin: (origin) => {
      if (!origin) return "*";
      if (ALLOWED_ORIGINS.has(origin)) return origin;
      if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) {
        return origin;
      }
      if (/^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin)) {
        return origin;
      }
      return origin;
    },
    allowMethods: ["GET", "POST", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization"],
    maxAge: 86400,
  })
);

app.get("/api/health", (c) => {
  const aiStatus = getGeminiStatus();
  return c.json({
    ok: true,
    service: "ateqo-api",
    timestamp: new Date().toISOString(),
    ai: aiStatus,
  });
});

app.route("/api/ai", aiRoutes);

app.notFound((c) => {
  return c.json({ ok: false, error: "المسار المطلوب غير موجود." }, 404);
});

app.onError((err, c) => {
  const safeMsg = err instanceof Error ? err.message.slice(0, 160) : "Unknown error";
  console.error(`[ateqo-api] unhandled error: ${safeMsg}`);
  return c.json({ ok: false, error: "حصل خطأ غير متوقع في السيرفر." }, 500);
});

const port = Number(process.env.API_PORT || process.env.PORT || 3001);

if (!process.env.VITEST && !process.env.VERCEL) {
  serve(
    {
      fetch: app.fetch,
      port,
    },
    (info) => {
      console.log(`[ateqo-api] listening on http://localhost:${info.port}`);
    }
  );
}

export { app };
