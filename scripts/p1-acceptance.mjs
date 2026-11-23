import Database from "better-sqlite3";

const BASE_URL = process.env.P1_BASE_URL ?? "http://localhost:3000";
const DB_PATH = process.env.P1_DB_PATH ?? "data/acceptance.db";
const ADMIN_EMAIL = process.env.P1_ADMIN_EMAIL ?? "p1-admin@example.test";
const ADMIN_PASSWORD = process.env.P1_ADMIN_PASSWORD;
const PASSWORD = "CorrectHorseBattery9!";
const results = [];

function assert(name, condition, detail = "") {
  results.push({ name, ok: Boolean(condition), detail });
  console.log(`${condition ? "PASS" : "FAIL"}  ${name}${detail ? ` — ${detail}` : ""}`);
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
    if (!value || (maxAge && Number(maxAge.split("=")[1]) <= 0)) {
      jar.delete(name);
    } else {
      jar.set(name, value);
    }
  }
}

function cookieHeader(jar) {
  return [...jar.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
}

async function request(path, options = {}) {
  const { method = "GET", body, jar } = options;
  const headers = { Origin: BASE_URL };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (jar && jar.size > 0) headers.Cookie = cookieHeader(jar);

  const response = await fetch(`${BASE_URL}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "manual",
  });

  const setCookies =
    typeof response.headers.getSetCookie === "function"
      ? response.headers.getSetCookie()
      : [];
  if (jar) applySetCookies(jar, setCookies);

  const text = await response.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }

  return { status: response.status, setCookies, text, json };
}

function db() {
  return new Database(DB_PATH, { readonly: true, timeout: 5000 });
}

function userByEmail(email) {
  const database = db();
  try {
    return database.prepare('select * from "user" where email = ?').get(email);
  } finally {
    database.close();
  }
}

function inviteByCode(code) {
  const database = db();
  try {
    return database.prepare('select * from "InviteCode" where code = ?').get(code);
  } finally {
    database.close();
  }
}

function count(table, where = "", value) {
  const database = db();
  try {
    const statement = database.prepare(
      `select count(*) as n from "${table}"${where ? ` where ${where}` : ""}`,
    );
    return (where ? statement.get(value) : statement.get()).n;
  } finally {
    database.close();
  }
}

async function createInvite(adminJar, maxUses = 1) {
  const response = await request("/api/admin/invites", {
    method: "POST",
    body: { maxUses, note: "p1 acceptance" },
    jar: adminJar,
  });
  assert("admin creates invite", response.status === 200, `status=${response.status}`);
  return response.json?.data?.invite;
}

async function main() {
  if (!ADMIN_PASSWORD) {
    throw new Error("P1_ADMIN_PASSWORD is required");
  }

  const health = await fetch(`${BASE_URL}/api/health`);
  assert("health endpoint", health.status === 200, `status=${health.status}`);

  const adminJar = new Map();
  const adminLogin = await request("/api/auth/sign-in/email", {
    method: "POST",
    body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
    jar: adminJar,
  });
  assert("admin login", adminLogin.status === 200, `status=${adminLogin.status}`);

  const invite1 = await createInvite(adminJar, 1);
  assert("invite code returned", Boolean(invite1?.code), invite1?.code ?? "missing");

  const userAEmail = `p1-user-a-${Date.now()}@example.test`;
  const userAJar = new Map();
  const registerA = await request("/api/auth/register", {
    method: "POST",
    body: {
      email: userAEmail,
      password: PASSWORD,
      name: "P1 User A",
      inviteCode: invite1.code,
    },
    jar: userAJar,
  });
  assert("invite registration succeeds", registerA.status === 200, `status=${registerA.status}`);

  const setCookie = registerA.setCookies.find((cookie) =>
    cookie.includes("session_token="),
  );
  assert(
    "session cookie Max-Age is 7 days",
    Boolean(setCookie && /Max-Age=604800/i.test(setCookie)),
    setCookie ? setCookie.slice(0, 120) : "missing",
  );

  const userA = userByEmail(userAEmail);
  assert("registered user role/status", userA?.role === "PLAYER" && userA?.status === "ACTIVE");
  assert("invite used count", inviteByCode(invite1.code)?.usedCount === 1);

  const userBEmail = `p1-user-b-${Date.now()}@example.test`;
  const reuseInvite = await request("/api/auth/register", {
    method: "POST",
    body: {
      email: userBEmail,
      password: PASSWORD,
      name: "P1 User B",
      inviteCode: invite1.code,
    },
    jar: new Map(),
  });
  assert(
    "exhausted invite rejected",
    reuseInvite.status === 409 && !userByEmail(userBEmail),
    `status=${reuseInvite.status}`,
  );

  const invite2 = await createInvite(adminJar, 1);
  const duplicateEmail = await request("/api/auth/register", {
    method: "POST",
    body: {
      email: userAEmail,
      password: PASSWORD,
      name: "Duplicate",
      inviteCode: invite2.code,
    },
    jar: new Map(),
  });
  assert(
    "failed registration releases invite",
    duplicateEmail.status !== 200 && inviteByCode(invite2.code)?.usedCount === 0,
    `status=${duplicateEmail.status} used=${inviteByCode(invite2.code)?.usedCount}`,
  );

  const adminListAsUser = await request("/api/admin/invites", { jar: userAJar });
  assert(
    "ordinary user cannot access admin invites",
    adminListAsUser.status === 403,
    `status=${adminListAsUser.status}`,
  );

  const guestJar = new Map();
  const guest = await request("/api/auth/guest", {
    method: "POST",
    body: { name: "游客验收" },
    jar: guestJar,
  });
  assert("guest creation", guest.status === 200, `status=${guest.status}`);
  const guestSession = await request("/api/auth/get-session", { jar: guestJar });
  const guestUser = guestSession.json?.user;
  assert(
    "guest session",
    guestUser?.isAnonymous === true && guestUser?.name === "游客验收",
    `isAnonymous=${String(guestUser?.isAnonymous)} name=${String(guestUser?.name)}`,
  );

  const invite3 = await createInvite(adminJar, 1);
  const linkedEmail = `p1-linked-${Date.now()}@example.test`;
  const link = await request("/api/auth/register", {
    method: "POST",
    body: {
      email: linkedEmail,
      password: PASSWORD,
      name: "Linked User",
      inviteCode: invite3.code,
    },
    jar: guestJar,
  });
  assert("guest link registration", link.status === 200, `status=${link.status}`);
  assert("guest link record", count("GuestLink", "newUserId = ?", userByEmail(linkedEmail)?.id) === 1);
  assert(
    "anonymous user removed after link",
    guestUser?.id ? count("user", "id = ?", guestUser.id) === 0 : false,
  );

  const invite4 = await createInvite(adminJar, 1);
  const revoke = await request(`/api/admin/invites/${invite4.id}/revoke`, {
    method: "POST",
    jar: adminJar,
  });
  assert("admin revokes invite", revoke.status === 200, `status=${revoke.status}`);
  const revokedAttempt = await request("/api/auth/register", {
    method: "POST",
    body: {
      email: `p1-revoked-${Date.now()}@example.test`,
      password: PASSWORD,
      name: "Revoked",
      inviteCode: invite4.code,
    },
    jar: new Map(),
  });
  assert(
    "revoked invite rejected",
    revokedAttempt.status === 422,
    `status=${revokedAttempt.status}`,
  );

  const sessions = new Database(DB_PATH, { readonly: true });
  const sessionRow = sessions
    .prepare('select "createdAt", "expiresAt" from "session" where "userId" = ? order by "createdAt" desc limit 1')
    .get(userA.id);
  sessions.close();
  const days = sessionRow
    ? (new Date(sessionRow.expiresAt).getTime() - new Date(sessionRow.createdAt).getTime()) / 86_400_000
    : 0;
  assert("database session lifetime is 7 days", days > 6.9 && days < 7.1, `days=${days.toFixed(2)}`);

  const logoutAll = await request("/api/auth/logout-all", {
    method: "POST",
    jar: userAJar,
  });
  assert("logout-all", logoutAll.status === 200, `status=${logoutAll.status}`);
  const afterLogout = await request("/api/auth/get-session", { jar: userAJar });
  assert("session invalid after logout-all", !afterLogout.json?.user);

  assert(
    "admin audit exists",
    count("AdminAuditLog") > 0,
  );

  const failed = results.filter((result) => !result.ok);
  console.log(`\n[acceptance] ${results.length - failed.length}/${results.length} checks passed`);
  if (failed.length > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error("\n[acceptance] fatal error");
  console.error(error);
  process.exitCode = 1;
});
