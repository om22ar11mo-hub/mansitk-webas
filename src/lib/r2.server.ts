import { AwsClient } from "aws4fetch";
import { assertSafeObjectKey } from "./r2-keys";

// Cloudflare R2 (S3-compatible) helper for the platform files: books, course
// videos and course materials. Server-only file: never import it from client
// code. On Cloudflare Workers env binds at request time, so read process.env
// inside the function, not at module scope.

type R2Config = {
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  endpoint: string;
};

function getR2Config(): R2Config {
  const accountId = process.env.R2_ACCOUNT_ID;
  const accessKeyId = process.env.R2_ACCESS_KEY_ID;
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY;
  const bucket = process.env.R2_BUCKET || "books";
  const endpoint = (
    process.env.R2_ENDPOINT || (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : "")
  ).replace(/\/+$/, "");

  const missing = [
    ...(!endpoint ? ["R2_ENDPOINT (or R2_ACCOUNT_ID)"] : []),
    ...(!accessKeyId ? ["R2_ACCESS_KEY_ID"] : []),
    ...(!secretAccessKey ? ["R2_SECRET_ACCESS_KEY"] : []),
  ];
  if (missing.length) {
    throw new Error(`Missing R2 environment variable(s): ${missing.join(", ")}`);
  }

  return {
    accessKeyId: accessKeyId as string,
    secretAccessKey: secretAccessKey as string,
    bucket,
    endpoint,
  };
}

// Object keys keep "/" as a path separator and encode every other reserved
// character (spaces, Arabic file names). Mirrors the keys already stored in
// books.file_url, materials.file_url and videos.url.
export function encodeObjectKey(key: string) {
  return key
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

const clients = new Map<string, AwsClient>();

function getAwsClient(config: R2Config) {
  const cacheKey = `${config.endpoint}|${config.accessKeyId}`;
  let client = clients.get(cacheKey);
  if (!client) {
    client = new AwsClient({
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
      service: "s3",
      region: "auto",
    });
    clients.set(cacheKey, client);
  }
  return client;
}

type PresignOptions = {
  method?: "GET" | "PUT";
  expiresInSeconds?: number;
  /** Forces a download with this file name instead of inline display. */
  downloadName?: string;
  /** يحدد Content-Type اللي R2 بيرجّعه (مهم للـAPK). */
  contentType?: string;
};

function contentDisposition(fileName: string) {
  const ascii = fileName.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}

// Returns a time-limited URL for one object in the platform bucket. Nothing in
// the bucket is public: reads and writes both go through these signed URLs.
export async function presignR2Url(key: string, options: PresignOptions = {}) {
  assertSafeObjectKey(key);
  const config = getR2Config();
  const method = options.method ?? "GET";
  const expiresInSeconds = options.expiresInSeconds ?? 3600;

  const objectUrl = new URL(
    `${config.endpoint}/${config.bucket}/${encodeObjectKey(key)}`,
  );

  // These have to be in the query before signing: aws4fetch keeps values that
  // are already there (and otherwise defaults the expiry to 24h), and the
  // signature covers the canonical query string.
  objectUrl.searchParams.set("X-Amz-Expires", String(expiresInSeconds));
  if (options.downloadName) {
    objectUrl.searchParams.set(
      "response-content-disposition",
      contentDisposition(options.downloadName),
    );
  }
  if (options.contentType) {
    objectUrl.searchParams.set("response-content-type", options.contentType);
  }

  const signed = await getAwsClient(config).sign(objectUrl.toString(), {
    method,
    aws: { signQuery: true },
  });

  return signed.url;
}

// Deletes one object. Used by the AI chat when a student removes a file they
// attached, so the bucket does not keep growing with abandoned uploads.
/**
 * بيجيب الأوبجكت من R2 بنفس الطلب (بيمرّر Range وIf-None-Match).
 * بيرجّع رد R2 زي ما هو عشان اللي بيستدعي يقرر الهيدرز.
 */
export async function r2FetchObject(key: string, request: Request) {
  assertSafeObjectKey(key);
  const config = getR2Config();
  const objectUrl = new URL(`${config.endpoint}/${config.bucket}/${encodeObjectKey(key)}`);
  const headers = new Headers();
  const range = request.headers.get("range");
  if (range) headers.set("range", range);
  const inm = request.headers.get("if-none-match");
  if (inm) headers.set("if-none-match", inm);
  const signed = await getAwsClient(config).sign(objectUrl.toString(), { method: "GET", headers });
  return fetch(signed);
}

export async function deleteR2Object(key: string) {
  assertSafeObjectKey(key);
  const config = getR2Config();
  const objectUrl = `${config.endpoint}/${config.bucket}/${encodeObjectKey(key)}`;
  const res = await getAwsClient(config).fetch(objectUrl, { method: "DELETE" });
  if (!res.ok && res.status !== 404) {
    throw new Error(`تعذّر حذف الملف (${res.status})`);
  }
  return { deleted: true };
}
