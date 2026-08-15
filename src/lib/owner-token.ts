const OWNER_TOKEN_KEY = 'pet-clicker-owner-token';

export function storedOwnerToken(): string | null {
  try {
    return localStorage.getItem(OWNER_TOKEN_KEY);
  } catch {
    return null;
  }
}

/** Returns whether the token actually persisted, so a caller can tell a
 *  visitor their key won't survive closing the tab. */
export function saveOwnerToken(token: string): boolean {
  try {
    localStorage.setItem(OWNER_TOKEN_KEY, token);
    return true;
  } catch {
    return false;
  }
}

export function forgetOwnerToken(): void {
  try {
    localStorage.removeItem(OWNER_TOKEN_KEY);
  } catch {
    // The in-memory owner state can still be cleared.
  }
}
