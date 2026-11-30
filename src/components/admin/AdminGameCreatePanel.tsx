"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { FOCUS_RING } from "@/components/focus-ring";

interface AdminUser {
  id: string;
  email: string;
  name: string;
  role: string;
  status: string;
  isAnonymous: boolean;
}

interface SchemaProperty {
  type?: string;
  title?: string;
  description?: string;
  default?: unknown;
  minimum?: number;
  maximum?: number;
  enum?: unknown[];
}

interface ConfigSchema {
  type?: string;
  properties?: Record<string, SchemaProperty>;
  required?: string[];
}

interface GameTypeMeta {
  id: string;
  name: string;
  description: string;
  players: { min: number; max: number };
  internal: boolean;
  cycleDefaults: {
    totalDays: number;
    submissionDurationMs: number;
    timezone: string;
  };
  configSchema: ConfigSchema | null;
}

interface ApiEnvelope<T> {
  ok: boolean;
  data?: T;
  error?: {
    message?: string;
    details?: {
      issues?: Array<{ path?: Array<string | number>; message?: string }>;
    };
  };
}

function formatMinutes(ms: number): string {
  return String(Math.max(1, Math.round(ms / 60_000)));
}

export function AdminGameCreatePanel() {
  const router = useRouter();
  const [types, setTypes] = useState<GameTypeMeta[]>([]);
  const [typeId, setTypeId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [users, setUsers] = useState<AdminUser[]>([]);
  const [userQuery, setUserQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [selected, setSelected] = useState<AdminUser[]>([]);

  const [configValues, setConfigValues] = useState<Record<string, unknown>>({});
  const [rawConfig, setRawConfig] = useState("{}");
  const [usesRawConfig, setUsesRawConfig] = useState(false);

  const [totalDays, setTotalDays] = useState("1");
  const [minutes, setMinutes] = useState("60");
  const [timezone, setTimezone] = useState("Asia/Shanghai");
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [pending, setPending] = useState(false);

  const selectedType = types.find((type) => type.id === typeId) ?? null;

  const initType = useCallback((type: GameTypeMeta) => {
    const schema = type.configSchema;
    const properties = schema?.properties ?? {};
    const values: Record<string, unknown> = {};
    let raw = false;

    for (const [key, property] of Object.entries(properties)) {
      if (property.type === "integer" || property.type === "number") {
        values[key] =
          property.default !== undefined ? String(property.default) : "";
      } else if (property.type === "boolean") {
        values[key] = property.default === true;
      } else if (property.type === "string") {
        values[key] =
          property.default !== undefined ? String(property.default) : "";
      } else {
        raw = true;
      }
    }

    setConfigValues(values);
    setUsesRawConfig(raw || !schema);
    setRawConfig(
      raw || !schema
        ? JSON.stringify(
            Object.fromEntries(
              Object.entries(properties)
                .filter(([, property]) => property.default !== undefined)
                .map(([key, property]) => [key, property.default]),
            ),
            null,
            2,
          )
        : "{}",
    );
    setTotalDays(String(type.cycleDefaults.totalDays));
    setMinutes(formatMinutes(type.cycleDefaults.submissionDurationMs));
    setTimezone(type.cycleDefaults.timezone);
  }, []);

  const search = useCallback(
    async (query: string) => {
      const params = new URLSearchParams({ limit: "20" });
      if (query.trim()) params.set("q", query.trim());
      const response = await fetch(`/api/admin/users?${params}`, {
        cache: "no-store",
      });
      if (response.status === 401) {
        router.push("/enter");
        return;
      }
      const payload = (await response.json().catch(() => null)) as
        | ApiEnvelope<{ users: AdminUser[] }>
        | null;
      if (!response.ok || !payload?.data) {
        setError(payload?.error?.message ?? "读取用户失败。");
        return;
      }
      setUsers(
        payload.data.users.filter(
          (user) => !user.isAnonymous && user.status === "ACTIVE",
        ),
      );
    },
    [router],
  );

  useEffect(() => {
    let active = true;
    void (async () => {
      const [typesResponse, usersResponse] = await Promise.all([
        fetch("/api/admin/games/types", { cache: "no-store" }),
        fetch("/api/admin/users?limit=20", { cache: "no-store" }),
      ]);
      if (!active) return;

      if (typesResponse.status === 401 || usersResponse.status === 401) {
        router.push("/enter");
        return;
      }

      const typesPayload = (await typesResponse.json().catch(() => null)) as
        | ApiEnvelope<{ games: GameTypeMeta[] }>
        | null;
      if (!typesResponse.ok || !typesPayload?.data) {
        setError(typesPayload?.error?.message ?? "读取游戏类型失败。");
      } else {
        setTypes(typesPayload.data.games);
        const first = typesPayload.data.games[0];
        if (first) {
          setTypeId(first.id);
          initType(first);
        }
      }

      const usersPayload = (await usersResponse.json().catch(() => null)) as
        | ApiEnvelope<{ users: AdminUser[] }>
        | null;
      if (usersResponse.ok && usersPayload?.data) {
        setUsers(
          usersPayload.data.users.filter(
            (user) => !user.isAnonymous && user.status === "ACTIVE",
          ),
        );
      }
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [initType, router]);

  function touch() {
    setRequestId(crypto.randomUUID());
  }

  function changeType(nextId: string) {
    const type = types.find((item) => item.id === nextId);
    setTypeId(nextId);
    setSelected([]);
    if (type) initType(type);
    setError("");
    touch();
  }

  function addUser(user: AdminUser) {
    if (!selectedType) return;
    if (selected.some((item) => item.id === user.id)) return;
    if (selected.length >= selectedType.players.max) {
      setError(`最多选择 ${selectedType.players.max} 名参与者。`);
      return;
    }
    setSelected((current) => [...current, user]);
    setError("");
    touch();
  }

  function removeUser(id: string) {
    setSelected((current) => current.filter((user) => user.id !== id));
    touch();
  }

  async function create(event: FormEvent) {
    event.preventDefault();
    if (!selectedType || pending) return;
    if (
      selected.length < selectedType.players.min ||
      selected.length > selectedType.players.max
    ) {
      setError(
        `该游戏需要 ${selectedType.players.min}～${selectedType.players.max} 名参与者，当前 ${selected.length} 名。`,
      );
      return;
    }

    let config: unknown = {};
    if (usesRawConfig) {
      try {
        config = JSON.parse(rawConfig);
      } catch {
        setError("游戏配置不是合法 JSON。");
        return;
      }
    } else {
      const properties = selectedType.configSchema?.properties ?? {};
      const built: Record<string, unknown> = {};
      for (const [key, property] of Object.entries(properties)) {
        const value = configValues[key];
        if (property.type === "integer" || property.type === "number") {
          if (value === "" || value === undefined) continue;
          const parsed = Number(value);
          if (!Number.isFinite(parsed)) {
            setError(`配置 ${key} 必须是数字。`);
            return;
          }
          built[key] = parsed;
        } else if (property.type === "boolean") {
          built[key] = value === true;
        } else if (property.type === "string") {
          built[key] = typeof value === "string" ? value : "";
        }
      }
      config = built;
    }

    const days = Number(totalDays);
    const minutesValue = Number(minutes);
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      setError("总天数必须是 1～365 的整数。");
      return;
    }
    if (
      !Number.isFinite(minutesValue) ||
      minutesValue < 1 ||
      minutesValue > 30 * 24 * 60
    ) {
      setError("每日提交时长必须在 1 分钟～30 天之间。");
      return;
    }

    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/admin/games", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestId,
          gameType: selectedType.id,
          participants: selected.map((user, index) => ({
            userId: user.id,
            seat: index,
          })),
          config,
          cycle: {
            totalDays: days,
            submissionDurationMs: Math.round(minutesValue * 60_000),
            timezone: timezone.trim(),
          },
        }),
      });
      if (response.status === 401) {
        router.push("/enter");
        return;
      }
      const payload = (await response.json().catch(() => null)) as
        | ApiEnvelope<{ game: { gameId: string } }>
        | null;
      if (!response.ok || !payload?.data?.game?.gameId) {
        const issues = payload?.error?.details?.issues ?? [];
        setError(
          issues.length > 0
            ? `${payload?.error?.message ?? "创建失败"}：${issues
                .map(
                  (issue) =>
                    `${(issue.path ?? []).join(".") || "配置"} ${issue.message ?? ""}`,
                )
                .join("；")}`
            : (payload?.error?.message ?? "创建失败，请重试。"),
        );
        return;
      }
      router.push(`/admin/games/${payload.data.game.gameId}`);
    } catch {
      setError("网络异常；如果已创建，重试同一表单不会重复创建。");
    } finally {
      setPending(false);
    }
  }

  if (loading) {
    return (
      <p className="rounded-2xl border border-line bg-surface px-5 py-6 text-[15px] text-ink-muted">
        正在载入创建选项…
      </p>
    );
  }

  if (types.length === 0) {
    return (
      <section className="rounded-2xl border border-line bg-surface p-6">
        <h2 className="text-2xl font-medium text-ink">没有可创建的长期游戏</h2>
        <p className="mt-2 text-[15px] leading-6 text-ink-muted">
          当前服务端没有注册长期游戏类型。产品类型接入后再开放创建。
        </p>
      </section>
    );
  }

  return (
    <form onSubmit={create} className="space-y-5">
      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="text-2xl font-medium text-ink">游戏类型</h2>
        <select
          value={typeId}
          onChange={(event) => changeType(event.target.value)}
          className={`mt-3 min-h-11 w-full rounded-xl border border-line bg-surface-raised px-3 text-[15px] text-ink ${FOCUS_RING}`}
        >
          {types.map((type) => (
            <option key={type.id} value={type.id}>
              {type.name}（{type.id}）
            </option>
          ))}
        </select>
        {selectedType ? (
          <div className="mt-3 space-y-1 text-[13px] leading-5 text-ink-muted">
            <p>{selectedType.description}</p>
            <p>
              人数 {selectedType.players.min}～{selectedType.players.max}
              {selectedType.internal ? " · 内部测试类型" : ""}
            </p>
          </div>
        ) : null}
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="text-2xl font-medium text-ink">参与者</h2>
        <p className="mt-1 text-[13px] text-ink-muted">
          已选 {selected.length}
          {selectedType
            ? ` / ${selectedType.players.min}～${selectedType.players.max}`
            : ""}
          。只显示已注册且状态正常的账号。
        </p>

        {selected.length > 0 ? (
          <ul className="mt-3 space-y-2">
            {selected.map((user, index) => (
              <li
                key={user.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-raised px-3 py-2 text-[13px] text-ink-muted"
              >
                <span>
                  座位 {index + 1} · {user.name}（{user.email}）
                </span>
                <button
                  type="button"
                  onClick={() => removeUser(user.id)}
                  className={`min-h-11 rounded-full border border-line px-3 text-[13px] text-ink-muted ${FOCUS_RING}`}
                >
                  移除
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        <div className="mt-3 flex flex-wrap items-end gap-2">
          <label className="block min-w-0 flex-1 text-[13px] text-ink-muted">
            搜索昵称或邮箱
            <input
              type="search"
              value={userQuery}
              onChange={(event) => setUserQuery(event.target.value)}
              className={`mt-1 min-h-11 w-full rounded-xl border border-line bg-surface-raised px-3 text-[15px] text-ink ${FOCUS_RING}`}
            />
          </label>
          <button
            type="button"
            onClick={() => {
              setSearching(true);
              void search(userQuery).finally(() => setSearching(false));
            }}
            disabled={searching}
            className={`min-h-11 rounded-full border border-line px-4 text-[13px] text-ink-muted disabled:opacity-50 ${FOCUS_RING}`}
          >
            {searching ? "搜索中…" : "搜索"}
          </button>
        </div>

        <ul className="mt-3 space-y-2">
          {users.map((user) => {
            const added = selected.some((item) => item.id === user.id);
            return (
              <li
                key={user.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line px-3 py-2 text-[13px] text-ink-muted"
              >
                <span className="min-w-0 break-all">
                  {user.name} · {user.email} ·{" "}
                  {user.role === "ADMIN" ? "管理员" : "玩家"}
                </span>
                <button
                  type="button"
                  onClick={() => addUser(user)}
                  disabled={added}
                  className={`min-h-11 rounded-full border border-brand/40 bg-brand/10 px-3 text-[13px] text-brand disabled:opacity-50 ${FOCUS_RING}`}
                >
                  {added ? "已添加" : "添加"}
                </button>
              </li>
            );
          })}
          {users.length === 0 ? (
            <li className="text-[13px] text-ink-muted">没有匹配的可用账号。</li>
          ) : null}
        </ul>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="text-2xl font-medium text-ink">周期</h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-3">
          <label className="block text-[13px] text-ink-muted">
            总天数
            <input
              type="number"
              min={1}
              max={365}
              value={totalDays}
              onChange={(event) => {
                setTotalDays(event.target.value);
                touch();
              }}
              className={`mt-1 min-h-11 w-full rounded-xl border border-line bg-surface-raised px-3 text-[15px] text-ink ${FOCUS_RING}`}
            />
          </label>
          <label className="block text-[13px] text-ink-muted">
            每日提交时长（分钟）
            <input
              type="number"
              min={1}
              max={30 * 24 * 60}
              value={minutes}
              onChange={(event) => {
                setMinutes(event.target.value);
                touch();
              }}
              className={`mt-1 min-h-11 w-full rounded-xl border border-line bg-surface-raised px-3 text-[15px] text-ink ${FOCUS_RING}`}
            />
          </label>
          <label className="block text-[13px] text-ink-muted">
            时区
            <input
              type="text"
              value={timezone}
              onChange={(event) => {
                setTimezone(event.target.value);
                touch();
              }}
              className={`mt-1 min-h-11 w-full rounded-xl border border-line bg-surface-raised px-3 text-[15px] text-ink ${FOCUS_RING}`}
            />
          </label>
        </div>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="text-2xl font-medium text-ink">游戏配置</h2>
        {usesRawConfig || !selectedType?.configSchema ? (
          <>
            <p className="mt-1 text-[13px] text-ink-muted">
              该类型的配置需要直接填写 JSON；服务端会按游戏定义校验。
            </p>
            <textarea
              value={rawConfig}
              onChange={(event) => {
                setRawConfig(event.target.value);
                touch();
              }}
              rows={6}
              className={`mt-3 w-full rounded-xl border border-line bg-surface-raised px-3 py-2 font-mono text-[13px] text-ink ${FOCUS_RING}`}
            />
          </>
        ) : (
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {Object.entries(selectedType.configSchema.properties ?? {}).map(
              ([key, property]) => {
                const label = property.title ?? key;
                const required =
                  selectedType.configSchema?.required?.includes(key) ?? false;
                if (property.type === "boolean") {
                  return (
                    <label
                      key={key}
                      className="flex min-h-11 items-center gap-2 text-[13px] text-ink-muted"
                    >
                      <input
                        type="checkbox"
                        checked={configValues[key] === true}
                        onChange={(event) => {
                          setConfigValues((current) => ({
                            ...current,
                            [key]: event.target.checked,
                          }));
                          touch();
                        }}
                      />
                      {label}
                    </label>
                  );
                }
                if (property.enum) {
                  return (
                    <label
                      key={key}
                      className="block text-[13px] text-ink-muted"
                    >
                      {label}
                      <select
                        value={String(configValues[key] ?? "")}
                        onChange={(event) => {
                          setConfigValues((current) => ({
                            ...current,
                            [key]: event.target.value,
                          }));
                          touch();
                        }}
                        className={`mt-1 min-h-11 w-full rounded-xl border border-line bg-surface-raised px-3 text-[15px] text-ink ${FOCUS_RING}`}
                      >
                        <option value="">（空）</option>
                        {property.enum.map((option) => (
                          <option key={String(option)} value={String(option)}>
                            {String(option)}
                          </option>
                        ))}
                      </select>
                    </label>
                  );
                }
                return (
                  <label
                    key={key}
                    className="block text-[13px] text-ink-muted"
                  >
                    {label}
                    {required ? " *" : ""}
                    <input
                      type={
                        property.type === "integer" ||
                        property.type === "number"
                          ? "number"
                          : "text"
                      }
                      min={property.minimum}
                      max={property.maximum}
                      step={property.type === "integer" ? 1 : undefined}
                      value={String(configValues[key] ?? "")}
                      onChange={(event) => {
                        setConfigValues((current) => ({
                          ...current,
                          [key]: event.target.value,
                        }));
                        touch();
                      }}
                      className={`mt-1 min-h-11 w-full rounded-xl border border-line bg-surface-raised px-3 text-[15px] text-ink ${FOCUS_RING}`}
                    />
                    {property.description ? (
                      <span className="mt-1 block text-[11px] text-ink-muted">
                        {property.description}
                      </span>
                    ) : null}
                  </label>
                );
              },
            )}
          </div>
        )}
      </section>

      {error ? (
        <p
          role="alert"
          aria-atomic="true"
          className="rounded-xl border border-danger/30 bg-danger/5 px-4 py-3 text-[15px] text-danger"
        >
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={pending || !selectedType}
          className={`min-h-11 rounded-full bg-brand px-6 text-[15px] font-medium text-canvas disabled:opacity-60 ${FOCUS_RING}`}
        >
          {pending ? "创建中…" : "创建长期游戏"}
        </button>
        <button
          type="button"
          onClick={() => router.push("/admin/games")}
          className={`min-h-11 rounded-full border border-line px-5 text-[15px] text-ink-muted ${FOCUS_RING}`}
        >
          取消
        </button>
      </div>
    </form>
  );
}
