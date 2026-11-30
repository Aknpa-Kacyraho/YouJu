export type LogLevel = "debug" | "info" | "warn" | "error" | "silent";

export interface LogFields {
  requestId?: string | null;
  route?: string;
  method?: string;
  status?: number;
  durationMs?: number;
  errorCode?: string;
  errorName?: string;
  errorDigest?: string;
  errorMessage?: string;
  count?: number;
  reason?: string;
  userId?: string;
  targetId?: string;
  gameId?: string;
  roomCode?: string;
  dayNumber?: number;
  actionId?: string;
  gameType?: string;
  reservationId?: string;
  cookieName?: string;
  cookiePresent?: boolean;
  appHost?: string;
  appVersion?: string;
}

export interface SafeError {
  errorCode?: string;
  errorName?: string;
  errorDigest?: string;
  errorMessage?: string;
}

export interface Logger {
  debug(event: string, fields?: LogFields): void;
  info(event: string, fields?: LogFields): void;
  warn(event: string, fields?: LogFields): void;
  error(event: string, fields?: LogFields): void;
}

const LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100,
};

const STRING_FIELDS = new Set<keyof LogFields>([
  "requestId",
  "route",
  "method",
  "errorCode",
  "errorName",
  "errorDigest",
  "errorMessage",
  "reason",
  "userId",
  "targetId",
  "gameId",
  "roomCode",
  "actionId",
  "gameType",
  "reservationId",
  "cookieName",
  "appHost",
  "appVersion",
]);

const BOOLEAN_FIELDS = new Set<keyof LogFields>(["cookiePresent"]);

const NUMBER_FIELDS = new Set<keyof LogFields>([
  "status",
  "durationMs",
  "count",
  "dayNumber",
]);

const INTEGER_FIELDS = new Set<keyof LogFields>(["status", "count", "dayNumber"]);

const FORBIDDEN_KEYS = new Set([
  "password",
  "passwordhash",
  "hash",
  "secret",
  "totpsecret",
  "backupcodes",
  "token",
  "sessiontoken",
  "cookie",
  "set-cookie",
  "authorization",
  "headers",
  "state",
  "gamestate",
  "snapshot",
  "view",
  "secretstate",
  "payload",
  "actionpayload",
  "body",
  "requestbody",
  "message",
  "chat",
  "content",
  "email",
  "useremail",
  "recipientemail",
  "ip",
  "remoteaddress",
  "x-forwarded-for",
  "x-real-ip",
  "remote_ip",
]);

function isForbiddenField(key: string): boolean {
  const lower = key.toLowerCase();
  if (FORBIDDEN_KEYS.has(lower)) return true;
  return (
    lower.includes("password") ||
    lower.includes("secret") ||
    lower.endsWith("token") ||
    lower.endsWith("email") ||
    lower.endsWith("cookie") ||
    lower.includes("authorization")
  );
}

function redactValue(value: string): string {
  return value
    .replace(
      /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,
      "[redacted-email]",
    )
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, "[redacted-ip]")
    .replace(
      /\[?[0-9a-f]{0,4}(?::[0-9a-f]{0,4}){2,7}\]?/gi,
      "[redacted-ip]",
    )
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]")
    .replace(/\bAGE-SECRET-KEY-[A-Z0-9]+/gi, "[redacted-secret]")
    .replace(/\bsession_token=[^;\s]+/gi, "session_token=[redacted]");
}

export function sanitizeText(value: string, maxLength = 500): string {
  const cleaned = value
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return redactValue(cleaned).slice(0, maxLength);
}

export function safeError(error: unknown): SafeError {
  if (error === null || error === undefined) return {};

  if (typeof error === "string") {
    return { errorMessage: error };
  }

  if (typeof error !== "object") return {};

  const record = error as {
    name?: unknown;
    code?: unknown;
    digest?: unknown;
    message?: unknown;
  };

  return {
    ...(typeof record.name === "string"
      ? { errorName: record.name }
      : {}),
    ...(typeof record.code === "string"
      ? { errorCode: record.code }
      : {}),
    ...(typeof record.digest === "string"
      ? { errorDigest: record.digest }
      : {}),
    ...(error instanceof Error
      ? { errorMessage: error.message }
      : typeof record.message === "string"
        ? { errorMessage: record.message }
        : {}),
  };
}

export function parseLogLevel(value: string | undefined): LogLevel {
  const normalized = value?.trim().toLowerCase();
  if (
    normalized === "debug" ||
    normalized === "info" ||
    normalized === "warn" ||
    normalized === "error" ||
    normalized === "silent"
  ) {
    return normalized;
  }
  return "info";
}

export function createLogger(options: { level?: LogLevel } = {}): Logger {
  const threshold = LEVEL_WEIGHT[options.level ?? "info"];

  const emit = (level: Exclude<LogLevel, "silent">, event: string, fields: LogFields = {}) => {
    if (LEVEL_WEIGHT[level] < threshold) return;

    const record: Record<string, string | number | boolean | null> = {
      at: new Date().toISOString(),
      level,
      event: sanitizeText(event, 200) || "unknown_event",
    };

    for (const [key, value] of Object.entries(fields)) {
      if (isForbiddenField(key)) continue;
      if (!STRING_FIELDS.has(key as keyof LogFields) &&
          !NUMBER_FIELDS.has(key as keyof LogFields) &&
          !BOOLEAN_FIELDS.has(key as keyof LogFields)) {
        continue;
      }
      if (value === undefined || value === null) continue;
      if (key === "errorMessage" && options.level !== "debug") continue;

      if (typeof value === "string") {
        if (value.length === 0) continue;
        record[key] = sanitizeText(value, key === "reason" ? 1000 : 500);
        continue;
      }

      if (typeof value === "number" && Number.isFinite(value)) {
        record[key] = INTEGER_FIELDS.has(key as keyof LogFields)
          ? Math.trunc(value)
          : key === "durationMs"
            ? Math.round(value * 10) / 10
            : value;
        continue;
      }

      if (typeof value === "boolean") {
        record[key] = value;
      }
    }

    const line = JSON.stringify(record);
    if (level === "warn" || level === "error") {
      console.error(line);
    } else {
      console.log(line);
    }
  };

  return {
    debug: (event, fields) => emit("debug", event, fields),
    info: (event, fields) => emit("info", event, fields),
    warn: (event, fields) => emit("warn", event, fields),
    error: (event, fields) => emit("error", event, fields),
  };
}

export const logger = createLogger({
  level: parseLogLevel(process.env["LOG_LEVEL"]),
});
