export type AppErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION_FAILED"
  | "REGISTERED_ONLY"
  | "REGISTRATION_CLOSED"
  | "TOTP_SETUP_REQUIRED"
  | "INVITE_INVALID"
  | "INVITE_EXHAUSTED"
  | "INVITE_REVOKED"
  | "INVITE_EXPIRED"
  | "ROOM_FULL"
  | "ROOM_CLOSED"
  | "ROOM_IN_GAME"
  | "ROOM_FINISHED"
  | "GAME_FINISHED"
  | "GAME_ARCHIVED"
  | "INVALID_ACTION"
  | "DAY_NOT_STARTED"
  | "DAY_NOT_CURRENT"
  | "DAY_NOT_LOCKED"
  | "SUBMISSION_CLOSED"
  | "DAY_PAUSED"
  | "SUBMISSION_LOCKED"
  | "DAY_NOT_OPEN"
  | "CURRENT_DAY_MISSING"
  | "DAY_STATE_CONFLICT"
  | "SUBMISSION_CONFLICT"
  | "IDEMPOTENCY_CONFLICT"
  | "GAME_VERSION_UNSUPPORTED"
  | "PREVIEW_FAILED"
  | "STALE_PREVIEW"
  | "SETTLE_IN_PROGRESS"
  | "SETTLE_ATTEMPT_CONFLICT"
  | "SETTLE_FAILED"
  | "GAME_REVISION_CONFLICT"
  | "ROLLBACK_NOT_ALLOWED"
  | "CHAT_REJECTED"
  | "CONFLICT"
  | "PAYLOAD_TOO_LARGE"
  | "RATE_LIMITED"
  | "INVALID_AUTHORIZATION_REQUEST"
  | "INVALID_REDIRECT_URI"
  | "INVALID_GRANT"
  | "INTERNAL";

export class AppError extends Error {
  constructor(
    readonly code: AppErrorCode,
    readonly status: number,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}
