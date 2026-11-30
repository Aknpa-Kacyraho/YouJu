"use client";

import { useState } from "react";

interface MediaOption {
  id: string;
  width: number;
  height: number;
  size: number;
}

const inputClass =
  "mt-2 min-h-11 w-full rounded-xl border border-line bg-canvas px-3 text-ink focus:border-brand";
const textareaClass =
  "mt-2 w-full rounded-xl border border-line bg-canvas px-3 py-2 text-ink focus:border-brand";

function isMediaPath(value: string): boolean {
  return /^\/media\/[0-9a-f-]{36}$/i.test(value.trim());
}

export function MediaPicker({
  name,
  label,
  defaultValue = "",
  multiple = false,
}: {
  name: string;
  label: string;
  defaultValue?: string;
  multiple?: boolean;
}) {
  const [value, setValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<MediaOption[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function openPicker() {
    setOpen(true);
    setError("");
    setLoading(true);
    const current = value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    setSelected(
      new Set(
        current
          .filter((line) => isMediaPath(line))
          .map((line) => line.split("/").pop() ?? ""),
      ),
    );
    try {
      const response = await fetch("/studio/api/media");
      const payload = (await response.json().catch(() => null)) as
        | {
            data?: { items?: MediaOption[] };
            error?: { message?: string };
          }
        | null;
      if (!response.ok) {
        setError(payload?.error?.message ?? "媒体库读取失败");
        return;
      }
      setItems(payload?.data?.items ?? []);
    } catch {
      setError("网络异常，请稍后重试");
    } finally {
      setLoading(false);
    }
  }

  function choose(id: string) {
    const url = `/media/${id}`;
    if (!multiple) {
      setValue(url);
      setOpen(false);
      return;
    }
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function confirmMultiple() {
    const existing = value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !isMediaPath(line));
    const chosen = items
      .filter((item) => selected.has(item.id))
      .map((item) => `/media/${item.id}`);
    setValue([...existing, ...chosen].join("\n"));
    setOpen(false);
  }

  const previews = value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  return (
    <div>
      <label className="block text-sm text-ink-muted">
        {label}
        {multiple ? (
          <textarea
            name={name}
            rows={3}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder="/media/...（每行一个 URL）"
            className={textareaClass}
          />
        ) : (
          <input
            name={name}
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder="/media/... 或 https://..."
            className={inputClass}
          />
        )}
      </label>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={openPicker}
          className="min-h-11 rounded-full border border-line px-4 text-sm text-ink-muted hover:text-ink"
        >
          从媒体库选择
        </button>
        <a
          href="/studio/media"
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-11 items-center text-sm text-brand hover:underline"
        >
          打开媒体库 ↗
        </a>
      </div>

      {previews.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {previews.slice(0, 8).map((src) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={src}
              src={src}
              alt=""
              width={96}
              height={96}
              className="h-20 w-20 rounded-lg border border-line object-cover"
            />
          ))}
        </div>
      ) : null}

      {open ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="选择媒体"
            className="max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-line bg-canvas p-4 shadow-2xl sm:p-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-semibold text-ink">选择媒体</h2>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="min-h-11 rounded-full border border-line px-4 text-sm text-ink-muted"
              >
                关闭
              </button>
            </div>

            {loading ? (
              <p className="mt-6 text-sm text-ink-muted">读取中…</p>
            ) : error ? (
              <p role="alert" className="mt-6 text-sm text-danger">
                {error}
              </p>
            ) : items.length === 0 ? (
              <p className="mt-6 text-sm text-ink-muted">
                媒体库为空，请先
                <a
                  href="/studio/media"
                  target="_blank"
                  rel="noreferrer"
                  className="ml-1 text-brand hover:underline"
                >
                  上传图片
                </a>
                。
              </p>
            ) : (
              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
                {items.map((item) => {
                  const active = selected.has(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => choose(item.id)}
                      aria-pressed={active}
                      className={`rounded-xl border p-2 text-left ${
                        active
                          ? "border-brand bg-brand/10"
                          : "border-line bg-surface hover:border-brand/50"
                      }`}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`/media/${item.id}`}
                        alt=""
                        width={item.width}
                        height={item.height}
                        loading="lazy"
                        className="aspect-square w-full rounded-lg object-cover"
                      />
                      <span className="mt-2 block text-xs text-ink-muted">
                        {item.width}×{item.height} ·{" "}
                        {(item.size / 1024).toFixed(0)} KB
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {multiple ? (
              <button
                type="button"
                onClick={confirmMultiple}
                className="mt-5 min-h-11 rounded-full bg-brand px-5 text-sm font-medium text-canvas"
              >
                使用所选（{selected.size}）
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
