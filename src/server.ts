import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

/**
 * HTML عمره ما يتخزّن في المتصفح: كل deploy بيغيّر أسماء ملفات الـJS، فلو
 * المتصفح رجّع HTML قديم، الصفحة بتطلب ملفات مش موجودة وترمي خطأ.
 * استثناء: الصفحات العامة (مفيش فيها أي بيانات شخصية) بتتخزّن على حافة
 * الشبكة ٦٠ ثانية عشان الضغط مايوصلش للسيرفر وقاعدة البيانات كل مرة.
 */
const PUBLIC_HTML: RegExp[] = [
  /^\/$/,
  /^\/library$/,
  /^\/library\/[^/]+\/[^/]+$/,
  /^\/baccalaureate$/,
  /^\/thanawya$/,
  /^\/teachers$/,
  /^\/teacher\/[^/]+$/,
  /^\/b\/[^/]+$/,
];
const PUBLIC_CACHE_SECONDS = 60;

function isPublicHtml(pathname: string): boolean {
  return PUBLIC_HTML.some((re) => re.test(pathname));
}

function withHtmlNoStore(response: Response, pathname: string): Response {
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("text/html")) return response;
  const headers = new Headers(response.headers);
  if (isPublicHtml(pathname) && response.status === 200) {
    headers.set(
      "cache-control",
      `public, max-age=0, s-maxage=${PUBLIC_CACHE_SECONDS}, stale-while-revalidate=300`,
    );
  } else {
    headers.set("cache-control", "no-store, max-age=0, must-revalidate");
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

/** ملفات الـservice worker: ممنوع تتكاش، ولازم تسمح بصلاحية على الجذر. */
function withServiceWorkerHeaders(response: Response, pathname: string): Response {
  if (pathname !== "/sw.js" && pathname !== "/sw-v14.js") return response;
  const headers = new Headers(response.headers);
  headers.set("cache-control", "no-cache, no-store, must-revalidate, max-age=0");
  headers.set("service-worker-allowed", "/");
  headers.set("pragma", "no-cache");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    const pathname = new URL(request.url).pathname;
    // كاش الحافة للصفحات العامة: بيوفّر رندر SSR واستعلامات الداتابيز المتكررة
    const cacheable = request.method === "GET" && isPublicHtml(pathname);
    const edgeCache = (globalThis as any).caches?.default as
      | { match: (r: Request) => Promise<Response | undefined>; put: (r: Request, res: Response) => Promise<void> }
      | undefined;

    if (cacheable && edgeCache) {
      try {
        const hit = await edgeCache.match(request);
        if (hit) return withServiceWorkerHeaders(hit, pathname);
      } catch {
        /* الكاش مش متاح — بنكمل عادي */
      }
    }

    try {
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      const normalized = await normalizeCatastrophicSsrResponse(response);
      const finalResponse = withServiceWorkerHeaders(withHtmlNoStore(normalized, pathname), pathname);
      if (cacheable && edgeCache && finalResponse.status === 200) {
        const toCache = finalResponse.clone();
        const put = edgeCache.put(request, toCache).catch(() => undefined);
        const waitUntil = (ctx as any)?.waitUntil;
        if (typeof waitUntil === "function") waitUntil.call(ctx, put);
      }
      return finalResponse;
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: {
          "content-type": "text/html; charset=utf-8",
          "cache-control": "no-store, max-age=0, must-revalidate",
        },
      });
    }
  },
};
