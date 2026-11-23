export const ROLE = {
  PLAYER: "PLAYER",
  ADMIN: "ADMIN",
} as const;

export type Role = (typeof ROLE)[keyof typeof ROLE];

export const USER_STATUS = {
  ACTIVE: "ACTIVE",
  SUSPENDED: "SUSPENDED",
  DELETED: "DELETED",
} as const;

export type UserStatus = (typeof USER_STATUS)[keyof typeof USER_STATUS];

export function normalizeRole(value: unknown): Role {
  return value === ROLE.ADMIN ? ROLE.ADMIN : ROLE.PLAYER;
}

export function normalizeStatus(value: unknown): UserStatus {
  if (
    value === USER_STATUS.ACTIVE ||
    value === USER_STATUS.SUSPENDED ||
    value === USER_STATUS.DELETED
  ) {
    return value;
  }

  // 未知状态按不可用处理，避免 fail-open。
  return USER_STATUS.SUSPENDED;
}
