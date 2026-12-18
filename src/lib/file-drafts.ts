/**
 * مسودة الملفات: لو الأدمن اختار ملف في فورم وعمل refresh، الملف نفسه بيفضل
 * محفوظ على الجهاز ونرجّعه للفورم.
 */
const DB_NAME = "mansitk-file-drafts";
const STORE = "files";
const DB_VERSION = 1;
const TTL = 24 * 60 * 60 * 1000;

type StoredFile = {
  key: string;
  name: string;
  type: string;
  size: number;
  savedAt: number;
  blob: Blob;
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "key" });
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

export async function saveFileDraft(key: string, file: File): Promise<void> {
  try {
    const row: StoredFile = {
      key,
      name: file.name,
      type: file.type,
      size: file.size,
      savedAt: Date.now(),
      blob: file,
    };
    await tx("readwrite", (s) => s.put(row) as unknown as IDBRequest<IDBValidKey>);
  } catch {
    /* مش مشكلة — الفورم هيشتغل عادي */
  }
}

export async function readFileDraft(key: string): Promise<File | null> {
  try {
    const row = await tx<StoredFile | undefined>("readonly", (s) => s.get(key) as IDBRequest<StoredFile>);
    if (!row) return null;
    if (Date.now() - row.savedAt > TTL) {
      await clearFileDraft(key);
      return null;
    }
    return new File([row.blob], row.name, { type: row.type });
  } catch {
    return null;
  }
}

export async function clearFileDraft(key: string): Promise<void> {
  try {
    await tx("readwrite", (s) => s.delete(key) as unknown as IDBRequest<undefined>);
  } catch {
    /* ignore */
  }
}
