import Database from "better-sqlite3";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const BASE_URL = process.env.SPIKE_BASE_URL ?? "http://localhost:3000";
const ORIGIN = BASE_URL;
const STATE_PATH = ".tmp/spike-state.json";
const DB_PATH = "data/youju.db";

const phase = process.argv[2] ?? "initial";
const results = [];
const state = {
  email: `spike-${Date.now()}@example.test`,
  password: "CorrectHorseBattery9!",
  guestEmail: `spike-guest-${Date.now()}@example.test`,
  linkedEmail: `spike-linked-${Date.now()}@example.test`,
  cookies: {},
  userIds: [],
};

function record(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
}

function assert(name, condition, detail = "") {
  record(name, Boolean(condition), detail);
}

function applySetCookies(jar, setCookies) {
  for (const raw of setCookies) {
    const [pair, ...attributes] = raw.split(";").map((part) => part.trim());
    const separator = pair.indexOf("=");
    if (separator < 0) continue;
    const name = pair.slice(0, separator);
    const value = pair.slice(separator + 1);
    const maxAge = attributes.find((attribute) =>
      attribute.toLowerCase().startsWith("max-age="),
    );
    const expired = maxAge ? Number(maxAge.split("=")[1]) <= 0 : false;
    if (!value || expired) {
      jar.delete(name);
    } else {
      jar.set(name, value);
    }
  }
}

function cookieHeader(jar) {
  return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
}

function sessionCookieName(jar) {
  return [...jar.keys()].find((name) => name.includes("session_token"));
}

async function request(path, options = {}) {
  const {
    method = "GET",
    body,
    jar,
    origin = ORIGIN,
    contentType = body === undefined ? undefined : "application/json",
  } = options;

  const headers = { Origin: origin };
  if (contentType) headers["Content-Type"] = contentType;
  if (jar && jar.size > 0) headers.Cookie = cookieHeader(jar);

  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "manual",
  });

  const rawSetCookies =
    typeof response.headers.getSetCookie === "function"
      ? response.headers.getSetCookie()
      : [response.headers.get("set-cookie")].filter(Boolean);
  if (jar) applySetCookies(jar, rawSetCookies);

  const text = await response.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }

  return {
    status: response.status,
    setCookies: rawSetCookies,
    text,
    json,
  };
}

function openDb() {
  const db = new Database(DB_PATH, { readonly: true, timeout: 5000 });
  db.pragma("foreign_keys = ON");
  return db;
}

function readCredential(userId) {
  const db = openDb();
  try {
    return db
      .prepare(
        'select password from "account" where userId = ? and providerId = ?',
      )
      .get(userId, "credential");
  } finally {
    db.close();
  }
}

function readLatestSession(userId) {
  const db = openDb();
  try {
    return db
      .prepare(
        'select token, "expiresAt" from "session" where userId = ? order by "createdAt" desc limit 1',
      )
      .get(userId);
  } finally {
    db.close();
  }
}

function readSessionByToken(token) {
  const db = openDb();
  try {
    return db
      .prepare('select * from "session" where token = ?')
      .get(token);
  } finally {
    db.close();
  }
}

function readUserById(userId) {
  const db = openDb();
  try {
    return db.prepare('select * from "user" where id = ?').get(userId);
  } finally {
    db.close();
  }
}

function readLinkAudit(anonymousUserId) {
  const db = openDb();
  try {
    return db
      .prepare('select * from "SystemCheck" where label = ?')
      .get(`betterauth-link-${anonymousUserId}`);
  } finally {
    db.close();
  }
}

async function getSession(jar) {
  return request("/api/auth/get-session", { jar });
}

async function initialPhase() {
  console.log(`\n[spike] base=${BASE_URL} email=${state.email}\n`);

  const health = await fetch(`${BASE_URL}/api/health`);
  assert("health endpoint", health.status === 200, `status=${health.status}`);

  const badOrigin = await request("/api/auth/sign-in/email", {
    method: "POST",
    body: { email: state.email, password: "wrong-password-1" },
    origin: "https://evil.example",
  });
  assert(
    "reject foreign Origin",
    badOrigin.status === 403,
    `status=${badOrigin.status} body=${badOrigin.text.slice(0, 120)}`,
  );

  const jar = new Map();
  const signUp = await request("/api/auth/sign-up/email", {
    method: "POST",
    body: {
      email: state.email,
      password: state.password,
      name: "Spike Player",
    },
    jar,
  });
  assert(
    "email/password sign-up",
    signUp.status === 200,
    `status=${signUp.status} body=${signUp.text.slice(0, 160)}`,
  );

  const sessionCookie = sessionCookieName(jar);
  assert("session cookie set", Boolean(sessionCookie), sessionCookie ?? "missing");
  const sessionCookieRaw = signUp.setCookies.find((cookie) =>
    cookie.startsWith(`${sessionCookie}=`),
  );
  assert(
    "cookie HttpOnly",
    Boolean(sessionCookieRaw && /;\s*HttpOnly/i.test(sessionCookieRaw)),
  );
  assert(
    "cookie SameSite=Lax",
    Boolean(sessionCookieRaw && /;\s*SameSite=Lax/i.test(sessionCookieRaw)),
  );
  assert(
    "cookie Path=/",
    Boolean(sessionCookieRaw && /;\s*Path=\//i.test(sessionCookieRaw)),
  );
  assert(
    "cookie Max-Age present",
    Boolean(sessionCookieRaw && /;\s*Max-Age=\d+/i.test(sessionCookieRaw)),
  );
  const secureCookie = Boolean(sessionCookieRaw && /;\s*Secure/i.test(sessionCookieRaw));
  record(
    "cookie Secure (dev/http expectation)",
    true,
    secureCookie ? "Secure present" : "Secure absent on http://localhost (expected; verify on HTTPS in P4)",
  );

  const session = await getSession(jar);
  assert(
    "get-session after sign-up",
    session.status === 200 && session.json?.user?.email === state.email,
    `status=${session.status}`,
  );
  const userId = session.json?.user?.id;
  if (userId) state.userIds.push(userId);

  const dbUser = userId ? readUserById(userId) : undefined;
  assert("user role default", dbUser?.role === "PLAYER", `role=${String(dbUser?.role)}`);
  assert("user status default", dbUser?.status === "ACTIVE", `status=${String(dbUser?.status)}`);

  const credential = userId ? readCredential(userId) : undefined;
  assert(
    "password stored as hash",
    Boolean(
      credential?.password &&
        credential.password !== state.password &&
        !credential.password.includes(state.password),
    ),
    `stored length=${credential?.password?.length ?? 0}`,
  );

  const latestSession = userId ? readLatestSession(userId) : undefined;
  const cookieValue = sessionCookie ? jar.get(sessionCookie) : "";
  const dbToken = latestSession?.token ?? "";
  const plaintextToken =
    Boolean(cookieValue) &&
    (cookieValue === dbToken || cookieValue.split(".")[0] === dbToken);
  record(
    "session token storage",
    true,
    plaintextToken
      ? "DB stores the session token (plaintext); record as residual risk"
      : "DB does not store the raw cookie token",
  );
  assert(
    "session persisted in database",
    Boolean(dbToken && (await readSessionByToken(dbToken))),
  );

  const rejectedRole = await request("/api/auth/update-user", {
    method: "POST",
    body: { role: "ADMIN", status: "SUSPENDED" },
    jar,
  });
  const afterRejectedRole = userId ? readUserById(userId) : undefined;
  assert(
    "client cannot set role/status",
    afterRejectedRole?.role === "PLAYER" && afterRejectedRole?.status === "ACTIVE",
    `update status=${rejectedRole.status}, role=${String(afterRejectedRole?.role)}, status=${String(afterRejectedRole?.status)}`,
  );

  const signOut = await request("/api/auth/sign-out", { method: "POST", body: {}, jar });
  assert("sign-out", signOut.status === 200, `status=${signOut.status}`);
  const afterSignOut = await getSession(jar);
  assert(
    "session invalid after sign-out",
    !afterSignOut.json?.session && !afterSignOut.json?.user,
    afterSignOut.text.slice(0, 120),
  );

  const signIn = await request("/api/auth/sign-in/email", {
    method: "POST",
    body: { email: state.email, password: state.password },
    jar,
  });
  assert("email/password sign-in", signIn.status === 200, `status=${signIn.status}`);
  const afterSignIn = await getSession(jar);
  assert(
    "get-session after sign-in",
    afterSignIn.json?.user?.email === state.email,
    afterSignIn.text.slice(0, 120),
  );

  const wrongPassword = await request("/api/auth/sign-in/email", {
    method: "POST",
    body: { email: state.email, password: "definitely-wrong-1" },
    jar: new Map(),
  });
  assert(
    "wrong password rejected",
    wrongPassword.status === 401,
    `status=${wrongPassword.status}`,
  );

  const guestJar = new Map();
  const guestSignIn = await request("/api/auth/sign-in/anonymous", {
    method: "POST",
    body: {},
    jar: guestJar,
  });
  assert(
    "anonymous sign-in",
    guestSignIn.status === 200,
    `status=${guestSignIn.status} body=${guestSignIn.text.slice(0, 120)}`,
  );
  const guestSession = await getSession(guestJar);
  assert(
    "guest session is anonymous",
    guestSession.json?.user?.isAnonymous === true,
    `isAnonymous=${String(guestSession.json?.user?.isAnonymous)}`,
  );
  const guestUserId = guestSession.json?.user?.id;
  if (guestUserId) state.userIds.push(guestUserId);
  const guestName = "游客甲";
  const updateGuest = await request("/api/auth/update-user", {
    method: "POST",
    body: { name: guestName },
    jar: guestJar,
  });
  const guestAfterName = await getSession(guestJar);
  assert(
    "guest display name",
    updateGuest.status === 200 && guestAfterName.json?.user?.name === guestName,
    `status=${updateGuest.status} name=${String(guestAfterName.json?.user?.name)}`,
  );

  const link = await request("/api/auth/sign-up/email", {
    method: "POST",
    body: {
      email: state.linkedEmail,
      password: state.password,
      name: "Linked Player",
    },
    jar: guestJar,
  });
  assert(
    "guest link to email sign-up",
    link.status === 200,
    `status=${link.status} body=${link.text.slice(0, 160)}`,
  );
  const linkedSession = await getSession(guestJar);
  const linkedUserId = linkedSession.json?.user?.id;
  if (linkedUserId) state.userIds.push(linkedUserId);
  assert(
    "session becomes registered after link",
    linkedSession.json?.user?.email === state.linkedEmail &&
      !linkedSession.json?.user?.isAnonymous,
    `email=${String(linkedSession.json?.user?.email)} isAnonymous=${String(linkedSession.json?.user?.isAnonymous)}`,
  );
  if (guestUserId) {
    const guestAfterLink = readUserById(guestUserId);
    const linkAudit = readLinkAudit(guestUserId);
    assert(
      "onLinkAccount callback ran",
      Boolean(linkAudit),
      linkAudit ? "SystemCheck audit row found" : "audit row missing",
    );
    record(
      "anonymous user cleanup after link",
      true,
      guestAfterLink ? "anonymous user still exists" : "anonymous user deleted",
    );
  }

  const adminSession = sessionCookie ? jar.get(sessionCookie) : "";
  state.cookies.primary = cookieHeader(jar);
  state.cookies.primaryCookieName = sessionCookie;
  state.cookies.primaryCookieValue = adminSession;

  mkdirSync(".tmp", { recursive: true });
  writeFileSync(STATE_PATH, JSON.stringify(state, null, 2), "utf8");
  writeFileSync(
    ".tmp/spike-results.json",
    JSON.stringify({ phase, results, state: { email: state.email } }, null, 2),
    "utf8",
  );

  console.log("\n[spike] initial phase complete");
  console.log(`[spike] state saved to ${STATE_PATH}`);
}

async function afterRestartPhase() {
  const saved = JSON.parse(readFileSync(STATE_PATH, "utf8"));
  const jar = new Map();
  const cookieName = saved.cookies.primaryCookieName;
  const cookieValue = saved.cookies.primaryCookieValue;
  assert("saved cookie exists", Boolean(cookieName && cookieValue));
  jar.set(cookieName, cookieValue);

  const session = await getSession(jar);
  assert(
    "session survives server restart",
    session.status === 200 && session.json?.user?.email === saved.email,
    `status=${session.status} email=${String(session.json?.user?.email)}`,
  );

  const jar2 = new Map();
  const signIn = await request("/api/auth/sign-in/email", {
    method: "POST",
    body: { email: saved.email, password: saved.password },
    jar: jar2,
  });
  assert("sign-in works after restart", signIn.status === 200, `status=${signIn.status}`);

  const rateLimitStatuses = [];
  let limited = false;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const response = await request("/api/auth/sign-in/email", {
      method: "POST",
      body: { email: saved.email, password: `wrong-after-restart-${attempt}` },
      jar: new Map(),
    });
    rateLimitStatuses.push(response.status);
    if (response.status === 429) {
      limited = true;
      break;
    }
  }
  assert(
    "login rate limit triggers 429",
    limited,
    `statuses=${rateLimitStatuses.join(",")}`,
  );

  console.log("\n[spike] after-restart phase complete");
}

async function cleanupPhase() {
  const db = new Database(DB_PATH, { timeout: 5000 });
  db.pragma("foreign_keys = ON");
  try {
    const users = db
      .prepare('select id, email from "user" where email like ?')
      .all("spike-%@example.test");
    const deleteUser = db.prepare('delete from "user" where id = ?');
    const deleteAudit = db.prepare('delete from "SystemCheck" where label like ?');
    const transaction = db.transaction(() => {
      for (const user of users) deleteUser.run(user.id);
      deleteAudit.run("betterauth-link-%");
    });
    transaction();
    console.log(`[spike] cleaned ${users.length} test users and link audit rows`);
  } finally {
    db.close();
  }
}

try {
  if (phase === "initial") await initialPhase();
  else if (phase === "after-restart") await afterRestartPhase();
  else if (phase === "cleanup") await cleanupPhase();
  else throw new Error(`unknown phase: ${phase}`);

  const failed = results.filter((result) => !result.ok);
  console.log(`\n[spike] ${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length > 0) {
    process.exitCode = 1;
  }
} catch (error) {
  console.error("\n[spike] fatal error");
  console.error(error);
  process.exitCode = 1;
}
