const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

export function newRequestId(): string {
  return crypto.randomUUID();
}

export function normalizeRequestId(
  value: string | null | undefined,
): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  return REQUEST_ID_PATTERN.test(trimmed) ? trimmed : null;
}

export function requestIdFromHeaders(headers: Headers): string | null {
  return normalizeRequestId(headers.get("x-request-id"));
}
