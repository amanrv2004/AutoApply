import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatBytes(bytes = 0) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatShortDate(dateInput?: string | Date | null) {
  if (!dateInput) return '—';
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

export function formatDateTime(dateInput?: string | Date | null) {
  if (!dateInput) return '—';
  const d = new Date(dateInput);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function countWords(text = '') {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export function isValidEmailClient(email = '') {
  return /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(email.trim());
}

export function extractApiError(err: unknown, fallback = 'Something went wrong.'): {
  message: string;
  code?: string;
  details?: any;
} {
  const anyErr = err as any;
  const apiErr = anyErr?.response?.data?.error;
  if (apiErr?.message) {
    return { message: apiErr.message, code: apiErr.code, details: apiErr.details };
  }
  if (anyErr?.response?.data?.message) {
    return { message: anyErr.response.data.message };
  }
  if (anyErr?.message) {
    return { message: anyErr.message };
  }
  return { message: fallback };
}
