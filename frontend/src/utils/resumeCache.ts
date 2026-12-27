import type { ResumeItem } from '@/types';

const DB_NAME = 'autoapply_resume_cache';
const DB_VERSION = 1;
const STORE_LIST = 'resume_lists';
const STORE_BLOBS = 'resume_blobs';
const CACHE_USER_KEY = 'autoapply_cache_user_id';

export function setCacheUserId(userId: string | null) {
  if (userId) localStorage.setItem(CACHE_USER_KEY, userId);
  else localStorage.removeItem(CACHE_USER_KEY);
}

export function getCacheUserId(): string {
  return localStorage.getItem(CACHE_USER_KEY) || '';
}

function openCacheDB(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_LIST)) {
          db.createObjectStore(STORE_LIST);
        }
        if (!db.objectStoreNames.contains(STORE_BLOBS)) {
          db.createObjectStore(STORE_BLOBS);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function getCachedResumeList(): Promise<ResumeItem[] | null> {
  const userId = getCacheUserId();
  if (!userId) return null;
  const db = await openCacheDB();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_LIST, 'readonly');
      const req = tx.objectStore(STORE_LIST).get(userId);
      req.onsuccess = () => {
        const val = req.result as { resumes?: ResumeItem[] } | undefined;
        resolve(Array.isArray(val?.resumes) ? val.resumes : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function setCachedResumeList(resumes: ResumeItem[]): Promise<void> {
  const userId = getCacheUserId();
  if (!userId) return;
  const db = await openCacheDB();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_LIST, 'readwrite');
      tx.objectStore(STORE_LIST).put({ resumes, cachedAt: Date.now() }, userId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function getCachedResumeBlob(resumeId: string): Promise<Blob | null> {
  const userId = getCacheUserId();
  if (!userId) return null;
  const db = await openCacheDB();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_BLOBS, 'readonly');
      const req = tx.objectStore(STORE_BLOBS).get(`${userId}:${resumeId}`);
      req.onsuccess = () => {
        const val = req.result as { blob?: Blob } | undefined;
        resolve(val?.blob instanceof Blob ? val.blob : null);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function setCachedResumeBlob(resumeId: string, blob: Blob): Promise<void> {
  const userId = getCacheUserId();
  if (!userId) return;
  const db = await openCacheDB();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_BLOBS, 'readwrite');
      tx.objectStore(STORE_BLOBS).put({ blob, cachedAt: Date.now() }, `${userId}:${resumeId}`);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function deleteCachedResumeBlob(resumeId: string): Promise<void> {
  const userId = getCacheUserId();
  if (!userId) return;
  const db = await openCacheDB();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_BLOBS, 'readwrite');
      tx.objectStore(STORE_BLOBS).delete(`${userId}:${resumeId}`);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function clearResumeCache(): Promise<void> {
  const db = await openCacheDB();
  setCacheUserId(null);
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction([STORE_LIST, STORE_BLOBS], 'readwrite');
      tx.objectStore(STORE_LIST).clear();
      tx.objectStore(STORE_BLOBS).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
