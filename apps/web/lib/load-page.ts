/** Opens a page as a new one, so nothing of this page stays in memory. */
export function loadPage(path: string): void {
  window.location.assign(path);
}
