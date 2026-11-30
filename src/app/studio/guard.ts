import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { ROLE } from "@/platform/auth/constants";
import {
  getStudioSession,
  type StudioSession,
} from "@/platform/auth/studio-guards";

/**
 * Page-level Studio guard. Redirects unauthenticated users to login and
 * admins without TOTP to the security page.
 */
export async function requireStudioPage(): Promise<StudioSession> {
  const current = await getStudioSession(await headers());
  if (!current) redirect("/studio/login");
  if (current.user.role !== ROLE.ADMIN) notFound();
  if (!current.user.twoFactorEnabled) redirect("/studio/security");
  return current;
}
