import { toNextJsHandler } from "better-auth/next-js";
import { studioAuth } from "@/platform/auth/studio-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const handlers = toNextJsHandler(studioAuth);

export const GET = handlers.GET;
export const POST = handlers.POST;
