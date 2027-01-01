// إشعارات التطبيق عبر Firebase Cloud Messaging (HTTP v1).
// المفتاح (service account JSON) بيتقرا من secret على الـWorker اسمه FCM_SERVICE_ACCOUNT
// ومش موجود في الكود ولا في الريبو. التوكنات في جدول push_tokens.
const SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
const DEFAULT_TOKEN_URI = "https://oauth2.googleapis.com/token";
const CONCURRENCY = 20;

type ServiceAccount = {
  client_email: string;
  private_key: string;
  project_id: string;
  token_uri?: string;
};

type CachedToken = { token: string; expiresAt: number };
let cachedToken: CachedToken | null = null;
let cachedAccount: { account: ServiceAccount; projectId: string } | null = null;

function readServiceAccount(): ServiceAccount | null {
  const raw = process.env["FCM_SERVICE_ACCOUNT"];
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as ServiceAccount;
    if (!parsed.client_email || !parsed.private_key || !parsed.project_id) return null;
    return parsed;
  } catch {
    return null;
  }
}

function base64Url(input: ArrayBuffer | string): string {
  const bytes =
    typeof input === "string" ? new TextEncoder().encode(input) : new Uint8Array(input);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const body = pem
    .replace(/-----BEGIN PRIVATE KEY-----/, "")
    .replace(/-----END PRIVATE KEY-----/, "")
    .replace(/\\n/g, "")
    .replace(/\s+/g, "");
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

/** بيعمل JWT ويجيبه من Google، وبيكاش التوكن ساعة (بيتجدد قبل الانتهاء بدقيقة). */
async function getAccessToken(account: ServiceAccount): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  if (cachedToken && cachedToken.expiresAt - 60 > now) return cachedToken.token;

  const tokenUri = account.token_uri || DEFAULT_TOKEN_URI;
  const header = base64Url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = base64Url(
    JSON.stringify({
      iss: account.client_email,
      scope: SCOPE,
      aud: tokenUri,
      iat: now,
      exp: now + 3600,
    }),
  );
  const signingInput = `${header}.${claims}`;

  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemToArrayBuffer(account.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "RSASSA-PKCS1-v1_5",
    key,
    new TextEncoder().encode(signingInput),
  );
  const assertion = `${signingInput}.${base64Url(signature)}`;

  const res = await fetch(tokenUri, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion,
    }),
  });
  const json = (await res.json().catch(() => ({}))) as {
    access_token?: string;
    expires_in?: number;
    error?: string;
    error_description?: string;
  };
  if (!res.ok || !json.access_token) {
    throw new Error(
      `FCM token error: ${json.error ?? res.status} ${json.error_description ?? ""}`.slice(0, 200),
    );
  }
  cachedToken = {
    token: json.access_token,
    expiresAt: now + (json.expires_in ?? 3600),
  };
  return cachedToken.token;
}

function stringData(data?: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(data ?? {})) {
    if (v === null || v === undefined) continue;
    out[k] = typeof v === "string" ? v : JSON.stringify(v);
  }
  return out;
}

type SendOutcome = { ok: boolean; dead: boolean; code?: string };

async function sendOne(
  projectId: string,
  accessToken: string,
  token: string,
  title: string,
  body: string,
  data: Record<string, string>,
): Promise<SendOutcome> {
  try {
    const res = await fetch(`https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        message: {
          token,
          notification: { title, body },
          data,
          android: { priority: "high", notification: { sound: "default" } },
        },
      }),
    });
    if (res.ok) return { ok: true, dead: false };
    const err = (await res.json().catch(() => ({}))) as {
      error?: { status?: string; message?: string; details?: { errorCode?: string }[] };
    };
    const code =
      err?.error?.details?.find((d) => d?.errorCode)?.errorCode ?? err?.error?.status ?? "";
    const dead =
      res.status === 404 ||
      code === "UNREGISTERED" ||
      code === "INVALID_ARGUMENT" ||
      code === "SENDER_ID_MISMATCH";
    return { ok: false, dead, code: String(code || res.status) };
  } catch {
    return { ok: false, dead: false, code: "NETWORK" };
  }
}

/** بيبعت إشعارات لمجموعة مستخدمين (أو لكل الأجهزة لو userIds فاضية). */
export async function sendPush(
  userIds: string[] | null,
  title: string,
  body: string,
  data?: Record<string, unknown>,
) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  let query = supabaseAdmin.from("push_tokens").select("token, user_id");
  if (userIds && userIds.length > 0) query = query.in("user_id", userIds);
  const { data: rows, error } = await query.limit(20000);
  if (error) {
    console.error("push: token lookup failed", error.message);
    return { sent: 0, failed: 0, removed: 0 };
  }

  const tokens = [...new Set((rows ?? []).map((r: any) => String(r.token)).filter(Boolean))];
  if (tokens.length === 0) return { sent: 0, failed: 0, removed: 0 };

  const account = readServiceAccount();
  if (!account) {
    console.error("push: FCM_SERVICE_ACCOUNT is missing or invalid");
    return { sent: 0, failed: tokens.length, removed: 0, error: "FCM_SERVICE_ACCOUNT missing" };
  }
  cachedAccount = { account, projectId: account.project_id };

  let accessToken: string;
  try {
    accessToken = await getAccessToken(account);
  } catch (e) {
    console.error("push: auth failed", String(e).slice(0, 200));
    return { sent: 0, failed: tokens.length, removed: 0, error: "fcm auth failed" };
  }

  const payload = stringData(data);
  const shortTitle = title.slice(0, 120);
  const shortBody = body.slice(0, 400);

  let sent = 0;
  let failed = 0;
  const dead: string[] = [];

  for (let i = 0; i < tokens.length; i += CONCURRENCY) {
    const chunk = tokens.slice(i, i + CONCURRENCY);
    const results = await Promise.all(
      chunk.map((token) => sendOne(account.project_id, accessToken, token, shortTitle, shortBody, payload)),
    );
    results.forEach((r, idx) => {
      if (r.ok) sent += 1;
      else {
        failed += 1;
        if (r.dead) dead.push(chunk[idx]);
      }
    });
  }

  if (dead.length > 0) {
    await supabaseAdmin.from("push_tokens").delete().in("token", dead);
  }
  return { sent, failed, removed: dead.length };
}
