"use client";

import { useActionState } from "react";
import {
  deleteMusicAction,
  type MusicDeleteState,
} from "@/app/studio/actions";

export function DeleteMusicForm({
  id,
  title,
}: {
  id: string;
  title: string;
}) {
  const [state, formAction, pending] = useActionState<
    MusicDeleteState,
    FormData
  >(deleteMusicAction, null);

  return (
    <form
      action={formAction}
      className="mt-10 border-t border-line pt-6"
    >
      <input type="hidden" name="id" value={id} />
      <label className="flex items-center gap-2 text-sm text-ink-muted">
        <input type="checkbox" name="confirm" value="yes" required />
        确认删除「{title}」，此操作不可恢复
      </label>

      {state?.status === "error" ? (
        <p
          role="alert"
          aria-atomic="true"
          className="mt-3 rounded-xl border border-danger/30 bg-danger/5 px-3 py-2 text-sm text-danger"
        >
          {state.message}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={pending}
        className="mt-3 min-h-11 rounded-full border border-danger/40 px-5 text-sm text-danger disabled:opacity-60"
      >
        {pending ? "删除中…" : "删除音乐"}
      </button>
    </form>
  );
}
