/** Minimal typing for the Neutralino client library loaded from /js/neutralino.js. */
type DialogFilter = { name: string; extensions: string[] };

interface NeutralinoApi {
  init(): Promise<void>;
  os: {
    getPath(name: "data" | "config" | "cache" | "documents" | "downloads" | "temp"): Promise<string>;
    showMessageBox(
      title: string,
      content: string,
      choice?: "OK" | "OK_CANCEL" | "YES_NO" | "YES_NO_CANCEL",
    ): Promise<string>;
    showOpenDialog(
      title?: string,
      options?: { filters?: DialogFilter[]; multiSelections?: boolean; defaultPath?: string },
    ): Promise<string[]>;
    showSaveDialog(
      title?: string,
      options?: { filters?: DialogFilter[]; defaultPath?: string; forceOverwrite?: boolean },
    ): Promise<string>;
    open(url: string): Promise<void>;
    execCommand(
      command: string,
      options?: { background?: boolean; cwd?: string },
    ): Promise<{ pid?: number; exitCode?: number; stdOut?: string; stdErr?: string }>;
  };
  filesystem: {
    readFile(path: string): Promise<string>;
    readBinaryFile(path: string): Promise<ArrayBuffer>;
    writeFile(path: string, data: string): Promise<void>;
    writeBinaryFile(path: string, data: ArrayBuffer): Promise<void>;
    createDirectory(path: string): Promise<void>;
    move(source: string, destination: string): Promise<void>;
    remove(path: string): Promise<void>;
    getStats(path: string): Promise<{ size: number; isFile: boolean; isDirectory: boolean }>;
  };
  window: {
    setTitle(title: string): Promise<void>;
    setDraggableRegion(
      element: HTMLElement | string,
      options?: {
        exclude?: (HTMLElement | string)[];
        exclusions?: (HTMLElement | string)[];
      },
    ): Promise<void>;
    getSize(): Promise<{ width: number; height: number }>;
    setSize(options: { width?: number; height?: number }): Promise<void>;
    move(x: number, y: number): Promise<void>;
    getPosition(): Promise<{ x: number; y: number }>;
    minimize(): Promise<void>;
    maximize(): Promise<void>;
    unmaximize(): Promise<void>;
    isMaximized(): Promise<boolean>;
  };
  events: {
    on(event: string, handler: (event: CustomEvent) => void): Promise<void>;
  };
  app: {
    exit(code?: number): Promise<void>;
    getConfig(): Promise<{ version: string; [key: string]: any }>;
  };
  computer: {
    getOSInfo(): Promise<{
      name: string;
      description: string;
      version: string;
      vendor: string;
    }>;
  };
}

declare global {
  const __APP_VERSION__: string;
  interface Window {
    Neutralino?: NeutralinoApi;
    NL_ARGS?: string[];
    EXCALIDRAW_ASSET_PATH?: string;
  }
}

export {};
