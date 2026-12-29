const KEY = "vie-account";

/** Every open tab has the same login, so a login or logout in one of them counts for all. */
export function tellOtherTabs(): void {
  try {
    // The browser tells the other tabs only about a new value.
    localStorage.setItem(KEY, crypto.randomUUID());
  } catch {
    // Some browsers block the storage. The other tabs then notice it with their next request.
  }
}

export const isAboutAccount = ({ key }: StorageEvent): boolean => key === KEY;
