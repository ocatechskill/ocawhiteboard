export function isDesktop(): boolean {
  return Boolean(window.Neutralino?.filesystem);
}

export function nl(): NonNullable<Window["Neutralino"]> {
  if (!window.Neutralino) {
    throw new Error("Neutralino API is not available");
  }
  return window.Neutralino;
}

export async function initDesktop(): Promise<boolean> {
  if (!window.Neutralino) {
    return false;
  }
  await window.Neutralino.init();
  return true;
}

/**
 * Open a web link in the system browser. Without this an `<a href>` link in the
 * editor UI would navigate the whole app window away from the whiteboard.
 */
export async function openExternal(url: string): Promise<void> {
  if (!/^https?:\/\//i.test(url)) {
    return;
  }
  if (!isDesktop()) {
    window.open(url, "_blank", "noopener");
    return;
  }
  try {
    await nl().os.open(url);
  } catch {
    /* ignored */
  }
  // Fall back to the system browser so the link always opens.
  window.open(url, "_blank", "noopener");
}

export async function setWindowTitle(title: string): Promise<void> {
  if (!isDesktop()) {
    document.title = title;
    return;
  }
  try {
    await nl().window.setTitle(title);
  } catch {
    document.title = title;
  }
}
