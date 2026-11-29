import type { QueuedVoiceItem, VoiceQueueStatus } from "@shared/types";
import { db } from "./dexie";

const MAX_QUEUED_VOICE_ITEMS = 10;

function generateId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export async function enqueueVoiceBlob(input: {
  audioBlob: Blob;
  mimeType: string;
  durationMs: number;
  workspaceId: string;
}): Promise<QueuedVoiceItem> {
  const existing = await db.voiceQueue.orderBy("createdAt").toArray();
  if (existing.length >= MAX_QUEUED_VOICE_ITEMS) {
    const overflowCount = existing.length - MAX_QUEUED_VOICE_ITEMS + 1;
    const oldestIds = existing.slice(0, overflowCount).map((item) => item.id);
    await db.voiceQueue.bulkDelete(oldestIds);
  }

  const item: QueuedVoiceItem = {
    id: generateId("vq"),
    audioBlob: input.audioBlob,
    mimeType: input.mimeType,
    durationMs: input.durationMs,
    workspaceId: input.workspaceId,
    createdAt: new Date().toISOString(),
    status: "queued",
  };

  await db.voiceQueue.put(item);
  return item;
}

export async function listPendingVoice(): Promise<QueuedVoiceItem[]> {
  return db.voiceQueue.orderBy("createdAt").toArray();
}

export async function markVoiceStatus(
  id: string,
  status: VoiceQueueStatus,
  error?: string
): Promise<void> {
  await db.voiceQueue.update(id, { status, error });
}

export async function removeVoiceItem(id: string): Promise<void> {
  await db.voiceQueue.delete(id);
}

export async function clearVoiceQueue(): Promise<void> {
  await db.voiceQueue.clear();
}
