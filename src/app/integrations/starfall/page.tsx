import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { StarfallAuthorizeForm } from "@/components/integrations/StarfallAuthorizeForm";
import { getCurrentSession } from "@/platform/auth/guards";
import {
  isAllowedRedirectUri,
  isOpaqueState,
  isPkceChallenge,
  STARFALL_CLIENT_ID,
} from "@/platform/integrations/starfall";

export const dynamic = "force-dynamic";

function first(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? "" : value ?? "";
}

export default async function StarfallAuthorizePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const clientId = first(params.client_id);
  const redirectUri = first(params.redirect_uri);
  const responseType = first(params.response_type);
  const codeChallenge = first(params.code_challenge);
  const codeChallengeMethod = first(params.code_challenge_method);
  const state = first(params.state);

  const valid =
    clientId === STARFALL_CLIENT_ID &&
    responseType === "code" &&
    codeChallengeMethod === "S256" &&
    isPkceChallenge(codeChallenge) &&
    isOpaqueState(state) &&
    isAllowedRedirectUri(redirectUri);

  if (!valid) {
    return (
      <main className="mx-auto grid min-h-screen w-full max-w-lg place-items-center px-5 py-10">
        <div className="rounded-3xl border border-ink/10 bg-white p-8 text-center shadow-sm">
          <p className="text-xs tracking-[0.25em] text-brand">YOUJU · 授权</p>
          <h1 className="mt-3 font-display text-2xl font-semibold text-ink">
            授权请求无效
          </h1>
          <p className="mt-3 text-sm leading-6 text-ink-muted">
            缺少必要参数，或回调地址不在白名单内。请回到星渡公会重新发起登录。
          </p>
        </div>
      </main>
    );
  }

  const current = await getCurrentSession(await headers());
  const nextPath = `/integrations/starfall?${new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: responseType,
    code_challenge: codeChallenge,
    code_challenge_method: codeChallengeMethod,
    state,
  }).toString()}`;

  if (!current) {
    redirect(`/enter?next=${encodeURIComponent(nextPath)}`);
  }

  return (
    <main className="mx-auto grid min-h-screen w-full max-w-lg place-items-center px-5 py-10">
      <div className="w-full rounded-3xl border border-ink/10 bg-white p-7 shadow-sm">
        <p className="text-xs tracking-[0.25em] text-brand">YOUJU · 授权</p>
        <h1 className="mt-3 font-display text-2xl font-semibold text-ink">
          星渡公会请求访问你的游局身份
        </h1>
        <p className="mt-3 text-sm leading-6 text-ink-muted">
          授权后，星渡会创建自己的登录状态，用来识别你的游戏身份。游局不会把密码、Cookie 或
          Session 交给星渡。
        </p>

        <div className="mt-5 rounded-2xl border border-ink/10 bg-ink/[0.03] p-4 text-sm">
          <div className="flex items-center justify-between gap-4">
            <span className="text-ink-muted">游局账号</span>
            <span className="font-medium text-ink">{current.user.name}</span>
          </div>
          <div className="mt-2 flex items-center justify-between gap-4">
            <span className="text-ink-muted">身份类型</span>
            <span className="text-ink">
              {current.user.isAnonymous ? "游客" : "注册账号"}
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between gap-4">
            <span className="text-ink-muted">星渡将获得</span>
            <span className="text-ink">稳定用户 ID + 公开昵称</span>
          </div>
        </div>

        <StarfallAuthorizeForm
          state={state}
          codeChallenge={codeChallenge}
          redirectUri={redirectUri}
        />
      </div>
    </main>
  );
}
