import { getCacheUserId } from './resumeCache';

const DB_NAME = 'autoapply_jd_image_cache';
const DB_VERSION = 1;
const STORE_IMAGES = 'jd_images';

export type JdDraftScope = 'single' | 'form';

interface StoredImageRecord {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  lastModified: number;
  blob: Blob;
  savedAt: number;
}

export function isImageFile(file: File): boolean {
  return (
    file.type.startsWith('image/') ||
    /\.(png|jpe?g|webp)$/i.test(file.name || '')
  );
}

function openJdImageDB(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_IMAGES)) {
          db.createObjectStore(STORE_IMAGES);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function buildKey(suffix: string): string | null {
  const userId = getCacheUserId();
  if (!userId) return null;
  return `${userId}:${suffix}`;
}

function recordsToFiles(records: StoredImageRecord[] | undefined): File[] {
  if (!Array.isArray(records)) return [];
  return records
    .filter((r) => r && r.blob instanceof Blob)
    .map(
      (r) =>
        new File([r.blob], r.name || 'jd-image.png', {
          type: r.mimeType || r.blob.type || 'image/png',
          lastModified: r.lastModified || r.savedAt || Date.now(),
        })
    );
}

async function getRecordsByKey(key: string): Promise<StoredImageRecord[]> {
  const db = await openJdImageDB();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_IMAGES, 'readonly');
      const req = tx.objectStore(STORE_IMAGES).get(key);
      req.onsuccess = () => {
        const val = req.result as { images?: StoredImageRecord[] } | undefined;
        resolve(Array.isArray(val?.images) ? val.images : []);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

async function putRecordsByKey(key: string, images: StoredImageRecord[]): Promise<void> {
  const db = await openJdImageDB();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_IMAGES, 'readwrite');
      if (images.length === 0) {
        tx.objectStore(STORE_IMAGES).delete(key);
      } else {
        tx.objectStore(STORE_IMAGES).put({ images, cachedAt: Date.now() }, key);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function deleteByKey(key: string): Promise<void> {
  const db = await openJdImageDB();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_IMAGES, 'readwrite');
      tx.objectStore(STORE_IMAGES).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

function filesToRecords(files: File[]): StoredImageRecord[] {
  const now = Date.now();
  return files.filter(isImageFile).map((file, idx) => ({
    id: `${now}-${idx}-${file.name}`,
    name: file.name,
    mimeType: file.type || 'image/png',
    size: file.size,
    lastModified: file.lastModified || now,
    blob: file,
    savedAt: now,
  }));
}

export async function saveDraftJdImages(
  scope: JdDraftScope,
  files: File[]
): Promise<void> {
  const key = buildKey(`draft:${scope}`);
  if (!key) return;
  await putRecordsByKey(key, filesToRecords(files));
}

export async function getDraftJdImages(scope: JdDraftScope): Promise<File[]> {
  const key = buildKey(`draft:${scope}`);
  if (!key) return [];
  const records = await getRecordsByKey(key);
  return recordsToFiles(records);
}

export async function clearDraftJdImages(scope: JdDraftScope): Promise<void> {
  const key = buildKey(`draft:${scope}`);
  if (!key) return;
  await deleteByKey(key);
}

export async function moveDraftJdImagesToApplication(
  scope: JdDraftScope,
  applicationId: string,
  fallbackFiles?: File[]
): Promise<void> {
  const draftKey = buildKey(`draft:${scope}`);
  const appKey = buildKey(`app:${applicationId}`);
  if (!appKey) return;

  let records = draftKey ? await getRecordsByKey(draftKey) : [];
  if (records.length === 0 && fallbackFiles && fallbackFiles.length > 0) {
    records = filesToRecords(fallbackFiles);
  }
  if (records.length > 0) {
    await putRecordsByKey(appKey, records);
  }
  if (draftKey) {
    await deleteByKey(draftKey);
  }
}

export async function getCachedJdImagesForApplication(
  applicationId: string
): Promise<File[]> {
  const key = buildKey(`app:${applicationId}`);
  if (!key) return [];
  const records = await getRecordsByKey(key);
  return recordsToFiles(records);
}

export async function deleteCachedJdImagesForApplication(
  applicationId: string
): Promise<void> {
  const key = buildKey(`app:${applicationId}`);
  if (!key) return;
  await deleteByKey(key);
}

export async function clearJdImageCache(): Promise<void> {
  const db = await openJdImageDB();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_IMAGES, 'readwrite');
      tx.objectStore(STORE_IMAGES).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export const APPLIED_STATUSES = new Set([
  'Sent',
  'Applied via Form',
  'Interview Scheduled',
  'Response Received',
  'Rejected',
  'Follow-up Required',
]);
