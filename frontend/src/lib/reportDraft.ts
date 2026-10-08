import type { IssueType } from "./api";

export const REPORT_DRAFT_NEXT = "/report?resumeDraft=1";

const DB_NAME = "ugis-m3-report-drafts";
const STORE_NAME = "drafts";
const DRAFT_ID = "pending-report";
const FALLBACK_KEY = "ugis-m3.pendingReportDraft";

export type ReportDraft = {
  issueType: IssueType;
  description: string;
  addressText: string;
  coords: { latitude: number; longitude: number; accuracy?: number } | null;
  photo: File | null;
  savedAt: number;
};

type StoredFallbackDraft = Omit<ReportDraft, "photo">;

function openDraftDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);

    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE_NAME);
    };
    request.onerror = () => reject(request.error ?? new Error("Could not open draft store"));
    request.onsuccess = () => resolve(request.result);
  });
}

function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDraftDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, mode);
        const request = run(transaction.objectStore(STORE_NAME));

        request.onerror = () => reject(request.error ?? new Error("Draft store failed"));
        request.onsuccess = () => resolve(request.result);
        transaction.oncomplete = () => db.close();
        transaction.onerror = () => {
          db.close();
          reject(transaction.error ?? new Error("Draft transaction failed"));
        };
      }),
  );
}

function saveFallback(draft: ReportDraft) {
  const fallback: StoredFallbackDraft = {
    issueType: draft.issueType,
    description: draft.description,
    addressText: draft.addressText,
    coords: draft.coords,
    savedAt: draft.savedAt,
  };
  try {
    sessionStorage.setItem(FALLBACK_KEY, JSON.stringify(fallback));
  } catch {
    // IndexedDB remains the primary store for the full draft.
  }
}

function loadFallback(): ReportDraft | null {
  let raw: string | null = null;
  try {
    raw = sessionStorage.getItem(FALLBACK_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const draft = JSON.parse(raw) as StoredFallbackDraft;
    return { ...draft, photo: null };
  } catch {
    return null;
  }
}

export async function saveReportDraft(draft: Omit<ReportDraft, "savedAt">) {
  const fullDraft: ReportDraft = { ...draft, savedAt: Date.now() };
  saveFallback(fullDraft);

  if (!("indexedDB" in window)) return;
  try {
    await withStore("readwrite", (store) => store.put(fullDraft, DRAFT_ID));
  } catch {
    // The fallback above keeps the user from losing typed fields.
  }
}

export async function loadReportDraft(): Promise<ReportDraft | null> {
  if ("indexedDB" in window) {
    try {
      const draft = await withStore<ReportDraft | undefined>(
        "readonly",
        (store) => store.get(DRAFT_ID),
      );
      if (draft) return draft;
    } catch {
      // Fall through to the text-only fallback.
    }
  }

  return loadFallback();
}

export async function clearReportDraft() {
  try {
    sessionStorage.removeItem(FALLBACK_KEY);
  } catch {
    // Ignore storage cleanup failures.
  }
  if (!("indexedDB" in window)) return;
  try {
    await withStore("readwrite", (store) => store.delete(DRAFT_ID));
  } catch {
    // A stale draft is annoying, not fatal; the next save overwrites it.
  }
}
