import { authFetch } from './firebase.ts';

export class ApiError extends Error {
  status: number;
  payload: Record<string, unknown>;
  constructor(message: string, status: number, payload: Record<string, unknown> = {}) {
    super(message);
    this.status = status;
    this.payload = payload;
  }
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await authFetch(path, init);
  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    data = {};
  }
  if (!res.ok) {
    const msg =
      typeof data.error === 'string' && data.error.trim()
        ? data.error
        : `Request failed (${res.status})`;
    throw new ApiError(msg, res.status, data);
  }
  return data as T;
}

export function formatShortDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

export function formatVerificationLabel(status: string): string {
  switch (status) {
    case 'verified':
      return 'Verified business';
    case 'pending':
      return 'Verification pending';
    case 'rejected':
      return 'Verification rejected';
    case 'suspended':
      return 'Suspended';
    default:
      return 'Unverified';
  }
}

export function formatPostType(postType: string): string {
  const map: Record<string, string> = {
    announcement: 'Announcement',
    feature_release: 'Feature release',
    question: 'Customer question',
    improvement: 'Service improvement',
    policy_change: 'Policy & pricing update',
    public_response: 'Official response',
  };
  return map[postType] || 'Update';
}
