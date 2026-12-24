// بصمات المستخدم الشخصية — على الجهاز بس (IndexedDB)، مش بترفع للسيرفر.
// كل سجل = حرف + عيّنة واحدة (٢١ نقطة × [x,y,z]) زي ما اتاخدت من الكاميرا وقت المعايرة.
export type PersonalProto = { id?: number; letter: string; sample: number[][]; ts: number };

const DB_NAME = "mansitk-sign-personal";
const STORE = "prototypes";

function hasIdb(): boolean {
  try {
    return typeof indexedDB !== "undefined" && indexedDB !== null;
  } catch {
    return false;
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const st = db.createObjectStore(STORE, { keyPath: "id", autoIncrement: true });
        st.createIndex("letter", "letter");
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadPersonal(): Promise<PersonalProto[]> {
  if (!hasIdb()) return [];
  try {
    const db = await openDb();
    return await new Promise<PersonalProto[]>((resolve, reject) => {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).getAll();
      req.onsuccess = () => resolve((req.result as PersonalProto[]) ?? []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function addPersonal(letter: string, samples: number[][][]): Promise<number> {
  if (!hasIdb() || !samples.length) return 0;
  try {
    const db = await openDb();
    const ts = Date.now();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      const st = tx.objectStore(STORE);
      for (const sample of samples) st.add({ letter, sample, ts });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    return samples.length;
  } catch {
    return 0;
  }
}

export async function clearPersonal(): Promise<void> {
  if (!hasIdb()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    /* تجاهل */
  }
}

export function countByLetter(list: PersonalProto[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of list) out[p.letter] = (out[p.letter] ?? 0) + 1;
  return out;
}
