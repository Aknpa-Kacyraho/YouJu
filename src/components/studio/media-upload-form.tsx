"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

const inputClass =
  "mt-2 min-h-11 w-full rounded-xl border border-line bg-canvas px-3 text-ink focus:border-brand";

export function MediaUploadForm() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!file) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch("/studio/api/media", {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });
      const payload = (await response.json().catch(() => null)) as
        | { error?: { message?: string } }
        | null;
      if (!response.ok) {
        setError(payload?.error?.message ?? "上传失败，请重试");
        return;
      }
      setFile(null);
      const input = document.getElementById(
        "media-upload-input",
      ) as HTMLInputElement | null;
      if (input) input.value = "";
      router.refresh();
    } catch {
      setError("网络异常，请稍后重试");
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      onSubmit={submit}
      className="rounded-2xl border border-line bg-surface p-4 sm:p-5"
    >
      <label className="block text-sm text-ink-muted">
        上传图片（JPEG / PNG / WebP，≤5 MiB）
        <input
          id="media-upload-input"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          className={inputClass}
        />
      </label>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={!file || pending}
        className="mt-3 min-h-11 rounded-full bg-brand px-5 text-sm font-medium text-canvas disabled:opacity-50"
      >
        {pending ? "上传中…" : "上传到媒体库"}
      </button>
    </form>
  );
}
