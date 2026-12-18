/**
 * طابور الرفع: لو الأدمن رفع ملف والنت قاطع، الملف بيتخزن على الجهاز،
 * وأول ما الاتصال يرجع بيترفع لوحده ويظهر «اترفع ✅».
 *
 * الملفات نفسها في IndexedDB، والحالة (مستني النت / جاري / اترفع / فشل) معاها.
 */
export type QueuedUpload = {
  id: string;
  kind: string;
  bucket: string;
  path: string;
  fileName: string;
  size: number;
  status: "pending" | "uploading" | "done" | "error";
  error?: string;
  createdAt: number;
  payload: Record<string, unknown>;
  blob: Blob;
};

const DB_NAME = "mansitk-uploads";
const STORE = "queue";
const DB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "id" });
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

export async function enqueueUpload(input: {
  kind: string;
  bucket: string;
  path: string;
  file: File | Blob;
  fileName: string;
  payload?: Record<string, unknown>;
}): Promise<QueuedUpload> {
  const item: QueuedUpload = {
    id: crypto.randomUUID(),
    kind: input.kind,
    bucket: input.bucket,
    path: input.path,
    fileName: input.fileName,
    size: input.file.size,
    status: "pending",
    createdAt: Date.now(),
    payload: input.payload ?? {},
    blob: input.file,
  };
  await tx("readwrite", (s) => s.put(item) as unknown as IDBRequest<IDBValidKey>);
  return item;
}

export async function listUploads(): Promise<QueuedUpload[]> {
  try {
    const rows = await tx<QueuedUpload[]>("readwrite", (s) => s.getAll() as IDBRequest<QueuedUpload[]>);
    return rows.sort((a, b) => a.createdAt - b.createdAt);
  } catch {
    return [];
  }
}

export async function updateUpload(id: string, patch: Partial<QueuedUpload>): Promise<void> {
  const row = await tx<QueuedUpload | undefined>("readwrite", (s) => s.get(id) as IDBRequest<QueuedUpload>);
  if (!row) return;
  await tx("readwrite", (s) => s.put({ ...row, ...patch }) as unknown as IDBRequest<IDBValidKey>);
}

export async function removeUpload(id: string): Promise<void> {
  await tx("readwrite", (s) => s.delete(id) as unknown as IDBRequest<undefined>);
}

/**
 * بيحاول يرفع كل اللي مستني النت. الدالة اللي بترفع بتتنادى لكل عنصر،
 * ولو رمت خطأ العنصر بيتعلّم «فشل» وبنكمل الباقي.
 */
export async function flushUploads(
  handler: (item: QueuedUpload) => Promise<void>,
): Promise<{ uploaded: number; failed: number }> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return { uploaded: 0, failed: 0 };
  const rows = (await listUploads()).filter((r) => r.status === "pending" || r.status === "error");
  let uploaded = 0;
  let failed = 0;
  for (const row of rows) {
    await updateUpload(row.id, { status: "uploading", error: undefined });
    try {
      await handler({ ...row, status: "uploading" });
      await updateUpload(row.id, { status: "done", error: undefined });
      uploaded += 1;
    } catch (err) {
      failed += 1;
      await updateUpload(row.id, {
        status: "error",
        error: err instanceof Error ? err.message : "تعذّر الرفع",
      });
    }
  }
  return { uploaded, failed };
}

/** بيسأل المتصفح يفتح لنا Background Sync لو بيدعمها. */
export async function requestBackgroundSync(): Promise<void> {
  try {
    const reg = await navigator.serviceWorker?.ready;
    const sync = (reg as unknown as { sync?: { register: (tag: string) => Promise<void> } })?.sync;
    await sync?.register("mansitk-uploads");
  } catch {
    // مش مدعومة — الطابور هيتبعت أول ما الصفحة تفتح والنت موجود
  }
}
