// بصمات المستخدم الشخصية — على الجهاز بس (IndexedDB)، مش بترفع للسيرفر.
// كل سجل = حرف + عيّنة واحدة (٢١ نقطة × [x,y,z]) زي ما اتاخدت من الكاميرا وقت المعايرة.
export type PersonalProto = { id?: number; letter: string; sample: number[][]; ts: number };

const DB_NAME = "mansitk-sign-personal";
const STORE = "prototypes";
const WORDS = "words"; // بصمات كلمات أضافها المستخدم (٥ تسجيلات لكل كلمة)

function hasIdb(): boolean {
  try {
    return typeof indexedDB !== "undefined" && indexedDB !== null;
  } catch {
    return false;
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 2);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const st = db.createObjectStore(STORE, { keyPath: "id", autoIncrement: true });
        st.createIndex("letter", "letter");
      }
      if (!db.objectStoreNames.contains(WORDS)) {
        const ws = db.createObjectStore(WORDS, { keyPath: "id", autoIncrement: true });
        ws.createIndex("word", "word");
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

// ===== كلمات المستخدم =====
export type LocalWord = {
  id?: number;
  word: string;
  sequence: number[][]; // ٢٤ فريم × ٤٢
  frames: number;
  ts: number;
  uploaded?: boolean;
};

export async function addLocalWord(word: string, sequence: number[][], frames: number): Promise<number> {
  if (!hasIdb() || !sequence.length) return 0;
  try {
    const db = await openDb();
    return await new Promise<number>((resolve, reject) => {
      const tx = db.transaction(WORDS, "readwrite");
      const req = tx.objectStore(WORDS).add({ word, sequence, frames, ts: Date.now(), uploaded: false });
      req.onsuccess = () => resolve(Number(req.result));
      req.onerror = () => reject(req.error);
    });
  } catch {
    return 0;
  }
}

export async function loadLocalWords(): Promise<LocalWord[]> {
  if (!hasIdb()) return [];
  try {
    const db = await openDb();
    return await new Promise<LocalWord[]>((resolve, reject) => {
      const tx = db.transaction(WORDS, "readonly");
      const req = tx.objectStore(WORDS).getAll();
      req.onsuccess = () => resolve((req.result as LocalWord[]) ?? []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function markLocalWordUploaded(id: number): Promise<void> {
  if (!hasIdb()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(WORDS, "readwrite");
      const st = tx.objectStore(WORDS);
      const get = st.get(id);
      get.onsuccess = () => {
        const row = get.result as LocalWord | undefined;
        if (row) st.put({ ...row, uploaded: true });
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    /* تجاهل */
  }
}

export async function clearLocalWords(): Promise<void> {
  if (!hasIdb()) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(WORDS, "readwrite");
      tx.objectStore(WORDS).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    /* تجاهل */
  }
}
