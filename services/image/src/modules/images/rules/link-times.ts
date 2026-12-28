export const UPLOAD_LINK_SECONDS = 10 * 60;
export const MODEL_COPY_LINK_SECONDS = 10 * 60;

/**
 * For the copies that people see: at least one hour. All links made within the same 10 minutes end
 * at the same moment, so they are equal, and the browser does not load a photo again for each poll.
 */
export function viewLinkSeconds(now = Date.now() / 1000): number {
  return Math.ceil((now + 3600) / 600) * 600 - now;
}
