/** Whether the reader can see the app. On Android the page is told it is in
 *  view while downloads run in the background, or it would be stopped
 *  (MainActivity.syncPageAwake); this is not fooled by that. */
export function onScreen(): boolean {
  if (typeof document === "undefined") return true;
  if (document.visibilityState !== "visible") return false;
  try {
    // Missing on a native half older than this page.
    return !window.RiwaqLaunch?.away?.();
  } catch {
    return true;
  }
}
