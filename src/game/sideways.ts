/**
 * On phones and tablets the page only holds a frame, turned sideways while the device is held
 * upright, and the game runs inside that frame (see the first script in index.html). So the game
 * itself always lives on a wide screen: nothing here has to know which way the phone is held.
 */
const FRAMED = /[?&]wide(?![\w-])/.test(window.location.search);

/** The page that fills the screen. Null when the browser keeps the frame away from it. */
export function page(): Window | null {
  if (!FRAMED) return window;
  try {
    return window.parent.document ? window.parent : null;
  } catch {
    return null;
  }
}

/** True on the outer page, where the game must not start. */
export const isHolder = (): boolean => Boolean(document.getElementById("wide-frame"));
