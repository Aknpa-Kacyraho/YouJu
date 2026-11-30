"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FOCUS_RING } from "@/components/focus-ring";

export function StudioLogoutButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function logout() {
    setPending(true);
    try {
      await fetch("/studio/api/auth/sign-out", {
        method: "POST",
        credentials: "same-origin",
      });
    } finally {
      router.push("/studio/login");
      router.refresh();
    }
  }

  return (
    <button
      type="button"
      onClick={logout}
      disabled={pending}
      className={`min-h-11 rounded-full border border-line px-4 text-sm text-ink-muted transition-colors hover:text-ink ${FOCUS_RING} disabled:opacity-60`}
    >
      {pending ? "退出中…" : "退出 Studio"}
    </button>
  );
}
