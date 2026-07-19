export const USER_ID_STORAGE_KEY = 'url-shortener:user-id';
export const USER_ID_CHANGED_EVENT = 'url-shortener:user-id-changed';

export function getStoredUserId(): string | null {
  return localStorage.getItem(USER_ID_STORAGE_KEY);
}

export function generateUserId(): string {
  return `user-${crypto.randomUUID().slice(0, 8)}`;
}

export function setStoredUserId(userId: string): void {
  const trimmed = userId.trim();
  if (!trimmed) {
    throw new Error('User ID cannot be empty');
  }

  localStorage.setItem(USER_ID_STORAGE_KEY, trimmed);
  window.dispatchEvent(new CustomEvent<string>(USER_ID_CHANGED_EVENT, { detail: trimmed }));
}

export function getOrCreateUserId(): string {
  const existing = getStoredUserId();
  if (existing) {
    return existing;
  }

  const generated = generateUserId();
  setStoredUserId(generated);
  return generated;
}
