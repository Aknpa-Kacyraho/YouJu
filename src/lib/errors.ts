export type AppErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "VALIDATION_FAILED"
  | "REGISTERED_ONLY"
  | "REGISTRATION_CLOSED"
  | "INVITE_INVALID"
  | "INVITE_EXHAUSTED"
  | "INVITE_REVOKED"
  | "INVITE_EXPIRED"
  | "ROOM_FULL"
  | "ROOM_CLOSED"
  | "CHAT_REJECTED"
  | "CONFLICT"
  | "RATE_LIMITED"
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
