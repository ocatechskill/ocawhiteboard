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

/** Open a web link in the system browser. */
export async function openExternal(url: string): Promise<void> {
  if (!/^https?:\/\//i.test(url)) {
    return;
  }
  if (!isDesktop()) {
    window.open(url, "_blank", "noopener");
    return;
  }
  try {
    // Desktop: the OS browser is the primary opener. Only fall back to
    // window.open when the native call fails, otherwise links open twice.
    await nl().os.open(url);
  } catch {
    window.open(url, "_blank", "noopener");
  }
}

/** Get the app version from Neutralino runtime config. */
export async function getAppVersion(): Promise<string> {
  try {
    const config = await nl().app.getConfig();
    return config.version ?? __APP_VERSION__;
  } catch {
    return __APP_VERSION__;
  }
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
