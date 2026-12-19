/**
 * حفظ الكتب على جهاز الطالب عشان تفتح من غير نت.
 * الملفات نفسها بتتخزن في Cache Storage، والميتاداتا في IndexedDB.
 * الكاش اسمه "mansitk-books" والـservice worker مش بيمسحه أبدًا.
 */
export type SavedBook = {
  bookId: string;
  title: string;
  size: number;
  savedAt: number;
  contentType: string;
};

const DB_NAME = "mansitk-offline";
const DB_VERSION = 1;
const STORE = "books";
const CACHE = "mansitk-books";
const KEY_BASE = "https://offline.mansitk.local/books/";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "bookId" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function tx<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const req = fn(t.objectStore(STORE));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      }),
  );
}

const keyFor = (bookId: string) => `${KEY_BASE}${bookId}`;

export async function listSavedBooks(): Promise<SavedBook[]> {
  try {
    const rows = await tx<SavedBook[]>("readonly", (s) => s.getAll() as IDBRequest<SavedBook[]>);
    // بنتأكد إن الملف نفسه لسه موجود في الكاش. لو اتمسح (من المتصفح أو من
    // إعدادات التخزين) بنشيل الميتاداتا، فالعلامة تختفي لوحدها.
    const alive: SavedBook[] = [];
    let cache: Cache | null = null;
    try {
      cache = await caches.open(CACHE);
    } catch {
      cache = null;
    }
    for (const row of rows) {
      if (!cache) {
        alive.push(row);
        continue;
      }
      const hit = await cache.match(keyFor(row.bookId));
      if (hit) alive.push(row);
      else await tx("readwrite", (s) => s.delete(row.bookId));
    }
    return alive.sort((a, b) => b.savedAt - a.savedAt);
  } catch {
    return [];
  }
}

export async function isBookSaved(bookId: string): Promise<boolean> {
  try {
    const row = await tx<SavedBook | undefined>("readonly", (s) => s.get(bookId) as IDBRequest<SavedBook>);
    return Boolean(row);
  } catch {
    return false;
  }
}

/** ينزّل الملف مرة واحدة ويحفظه على الجهاز. بيرجّع الحجم بالبايت. */
export async function saveBook(
  bookId: string,
  title: string,
  url: string,
  onProgress?: (loaded: number, total: number) => void,
): Promise<SavedBook> {
  if (!("caches" in self)) throw new Error("الجهاز ده مش بيدعم التخزين المحلي");
  const res = await fetch(url, { mode: "cors" });
  if (!res.ok) throw new Error("تعذّر تنزيل الملف");
  const total = Number(res.headers.get("content-length") ?? 0);

  let blob: Blob;
  if (res.body && onProgress) {
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let loaded = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loaded += value.byteLength;
        onProgress(loaded, total || loaded);
      }
    }
    blob = new Blob(chunks as BlobPart[], { type: "application/pdf" });
  } else {
    blob = await res.blob();
  }

  const cache = await caches.open(CACHE);
  await cache.put(
    keyFor(bookId),
    new Response(blob, {
      headers: {
        "content-type": "application/pdf",
        "content-length": String(blob.size),
      },
    }),
  );

  const row: SavedBook = {
    bookId,
    title,
    size: blob.size,
    savedAt: Date.now(),
    contentType: "application/pdf",
  };
  await tx("readwrite", (s) => s.put(row));
  void warmOfflinePage();
  return row;
}

export async function deleteSavedBook(bookId: string): Promise<void> {
  const cache = await caches.open(CACHE);
  await cache.delete(keyFor(bookId));
  await tx("readwrite", (s) => s.delete(bookId));
}

/** رابط بلوب محلي للملف المحفوظ — يفتح من غير نت. */
export async function getSavedObjectUrl(bookId: string): Promise<string | null> {
  try {
    const cache = await caches.open(CACHE);
    const res = await cache.match(keyFor(bookId));
    if (!res) return null;
    const blob = await res.blob();
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

/** بيطلب من الـservice worker يخزّن صفحة «اللي حمّلته» عشان تفتح أوفلاين. */
async function warmOfflinePage(): Promise<void> {
  try {
    const reg = await navigator.serviceWorker?.ready;
    reg?.active?.postMessage({ type: "CACHE_URLS", urls: ["/offline", "/library"] });
  } catch {
    /* ignore */
  }
}

export function formatBytes(bytes: number): string {
  if (!bytes) return "0 ميجا";
  const mb = bytes / (1024 * 1024);
  if (mb < 0.1) return `${Math.max(1, Math.round(bytes / 1024))} كيلو`;
  if (mb < 1024) return `${mb.toFixed(1)} ميجا`;
  return `${(mb / 1024).toFixed(2)} جيجا`;
}

/** بيطلب من المتصفح إنه ميسمحش بمسح الملفات المحفوظة تحت ضغط التخزين. */
export async function requestPersistentStorage(): Promise<void> {
  try {
    if (navigator.storage && navigator.storage.persist) {
      const already = await navigator.storage.persisted();
      if (!already) await navigator.storage.persist();
    }
  } catch {
    /* مش مشكلة لو المتصفح مش بيدعمها */
  }
}

/** بيرجّع الملف المحفوظ كـblob (أو null لو مش محفوظ). */
export async function getSavedBlob(bookId: string): Promise<Blob | null> {
  try {
    const cache = await caches.open(CACHE);
    const res = await cache.match(keyFor(bookId));
    if (!res) return null;
    return await res.blob();
  } catch {
    return null;
  }
}

/**
 * حفظ تلقائي عند القراءة: الطالب بيفتح الكتاب يقرأه، فالملف يتخزّن على جهازه
 * من غير ما يدوس «حفظ» — عشان لو فتحه تاني وهو من غير نت يلاقيه.
 * بنتجاهل الملفات الكبيرة جدًا أو لو المساحة على الجهاز قربت تخلص.
 */
export async function cacheBookSilently(
  bookId: string,
  title: string,
  url: string,
  maxBytes = 60 * 1024 * 1024,
): Promise<boolean> {
  try {
    if (!("caches" in self)) return false;
    if (await isBookSaved(bookId)) return true;

    // مساحة الجهاز: لو المتاح أقل من 250 ميجا، منحفظش تلقائيًا
    try {
      if (navigator.storage && navigator.storage.estimate) {
        const est = await navigator.storage.estimate();
        const free = (est.quota ?? 0) - (est.usage ?? 0);
        if (est.quota && free < 250 * 1024 * 1024) return false;
      }
    } catch {
      /* نكمّل */
    }

    const res = await fetch(url, { mode: "cors" });
    if (!res.ok) return false;
    const total = Number(res.headers.get("content-length") ?? 0);
    if (total && total > maxBytes) return false;
    const blob = await res.blob();
    if (blob.size === 0 || blob.size > maxBytes) return false;

    const cache = await caches.open(CACHE);
    await cache.put(
      keyFor(bookId),
      new Response(blob, {
        headers: {
          "content-type": "application/pdf",
          "content-length": String(blob.size),
        },
      }),
    );
    await tx("readwrite", (s) =>
      s.put({ bookId, title, size: blob.size, savedAt: Date.now(), contentType: "application/pdf" } as SavedBook),
    );
    await requestPersistentStorage();
    void warmOfflinePage();
    return true;
  } catch {
    return false;
  }
}
