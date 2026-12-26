/** Hands a text to the share sheet or the clipboard. The DOM side of share.ts. */

export type Shared = 'shared' | 'copied' | 'canceled' | 'failed';

/** For plain http, and for controller presses, which may not count as a user gesture. */
function copyBySelection(text: string): boolean {
  const focused = document.activeElement as HTMLElement | null;
  const field = document.createElement('textarea');
  field.value = text;
  field.readOnly = true;
  field.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;user-select:text;-webkit-user-select:text';
  document.body.append(field);
  field.select();
  let done = false;
  try {
    done = document.execCommand('copy');
  } catch {
    // Not allowed here.
  }
  field.remove();
  focused?.focus({ preventScroll: true });
  return done;
}

/** Phones and tablets with a share sheet; elsewhere sharing is copying. */
export const hasShareSheet = () => typeof navigator.share === 'function' && matchMedia('(pointer: coarse)').matches;

export async function copy(text: string): Promise<Shared> {
  try {
    await navigator.clipboard.writeText(text);
    return 'copied';
  } catch {
    // No clipboard, or refused.
  }
  return copyBySelection(text) ? 'copied' : 'failed';
}

/** Call straight from the press: the share sheet needs the gesture. */
export async function share(text: string): Promise<Shared> {
  if (hasShareSheet()) {
    try {
      // The link is in the text; a separate url would be pasted twice.
      await navigator.share({ text });
      return 'shared';
    } catch (error) {
      if ((error as Error | null)?.name === 'AbortError') return 'canceled';
    }
  }
  return copy(text);
}
