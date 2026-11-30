import { AppError } from "@/lib/errors";

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();
const uploadBuckets = new Map<string, Bucket>();
const WINDOW_MS = 60_000;
const MAX_WRITES = 30;
const MAX_UPLOADS = 10;

/**
 * Process-local write limiter for the single-admin Studio. It is not a
 * distributed limiter; the personal site is intentionally single-instance.
 */
export function assertStudioWriteRate(actorId: string): void {
  const now = Date.now();
  const current = buckets.get(actorId);

  if (!current || current.resetAt <= now) {
    buckets.set(actorId, { count: 1, resetAt: now + WINDOW_MS });
    return;
  }

  if (current.count >= MAX_WRITES) {
    throw new AppError(
      "RATE_LIMITED",
      429,
      "操作太频繁，请稍后再试",
    );
  }

  current.count += 1;
}

export function assertStudioUploadRate(actorId: string): void {
  const now = Date.now();
  const current = uploadBuckets.get(actorId);

  if (!current || current.resetAt <= now) {
    uploadBuckets.set(actorId, { count: 1, resetAt: now + WINDOW_MS });
    return;
  }

  if (current.count >= MAX_UPLOADS) {
    throw new AppError(
      "RATE_LIMITED",
      429,
      "上传太频繁，请稍后再试",
    );
  }

  current.count += 1;
}
