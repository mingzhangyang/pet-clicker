const VISITOR_ID_KEY = 'pet-clicker-visitor-id';
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function browserVisitorId(): string {
  try {
    const stored = localStorage.getItem(VISITOR_ID_KEY);
    if (stored && UUID_PATTERN.test(stored)) {
      return stored;
    }
  } catch {
    // A per-page ID still provides a useful soft limit without browser storage.
  }

  const visitorId = crypto.randomUUID();
  try {
    localStorage.setItem(VISITOR_ID_KEY, visitorId);
  } catch {
    // The in-memory value remains stable for this page.
  }
  return visitorId;
}
