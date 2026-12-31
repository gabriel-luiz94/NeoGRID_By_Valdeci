/* Contrato da superficie `window.desktop` (preenchida por desktop-tauri.js).
   Usado apenas para tipagem/autocomplete no editor; o runtime continua JS puro. */

export interface DesktopApi {
  isDesktop: boolean;
  platform: string;
  saveFile(options: {
    title?: string;
    defaultName?: string;
    filters?: Array<{ name: string; extensions: string[] }>;
    content?: string;
  }): Promise<{ saved: boolean; path?: string; error?: string }>;
  fetchText(payload: {
    url: string;
    headers?: Record<string, string>;
    body?: string | null;
    timeoutMs?: number;
  }): Promise<{ ok: boolean; status: number; text?: string; error?: string }>;
  revealFile(path: string): Promise<boolean>;
  appInfo(): Promise<Record<string, unknown>>;
  setOverlayTheme(theme: unknown): Promise<boolean>;
  openExternal(url: string): Promise<boolean>;
  projectStatus(): Promise<unknown>;
  projectWriteAutosave(buffer: ArrayBuffer | Uint8Array, meta?: unknown): Promise<unknown>;
  projectReadAutosave(): Promise<unknown>;
  projectClearAutosave(): Promise<unknown>;
  projectSaveAs(buffer: ArrayBuffer | Uint8Array, suggestedName?: string): Promise<unknown>;
  projectOpenFile(): Promise<unknown>;
  dbOpenDialog(): Promise<unknown>;
  dbOpen(path: string): Promise<unknown>;
  dbInfo(): Promise<unknown>;
  dbClose(): Promise<unknown>;
  dbQuery(channel: string, payload?: Record<string, unknown>): Promise<{ ok: boolean; result?: unknown; error?: string }>;
  dbPickFolder(): Promise<unknown>;
  dbPickOutput(suggestedName?: string): Promise<unknown>;
  dbBuildStart(payload: Record<string, unknown>): Promise<unknown>;
  dbBuildCancel(): Promise<unknown>;
  dbBuildBusy(): Promise<unknown>;
  onDbBuildProgress(listener: (message: unknown) => void): () => void;
  dbPickZip(): Promise<unknown>;
  dbArea(payload: Record<string, unknown>): Promise<{ ok: boolean; result?: unknown; error?: string }>;
  dbSql(query: string, max?: number): Promise<{ ok: boolean; result?: unknown; error?: string }>;
  wsGet(key: string): Promise<unknown>;
  wsPut(key: string, value: string): Promise<unknown>;
  wsDeletePrefix(prefix: string): Promise<unknown>;
  wsStats(prefix: string): Promise<unknown>;
  packPick(mode: string, suggestedName?: string): Promise<unknown>;
  packWrite(path: string, mode: string, files: unknown[]): Promise<unknown>;
  ruasPackStatus(): Promise<unknown>;
  ruasPackTile(key: string): Promise<unknown>;
  ruasPackImport(): Promise<unknown>;
  ruasPackExport(): Promise<unknown>;
  ruasPackDownload(): Promise<unknown>;
  ruasPackCancel(): Promise<unknown>;
  onRuasPackProgress(listener: (event: unknown) => void): () => void;
  eprojectOpenFile(kind: "dxf" | "xlsx"): Promise<unknown>;
  eprojectReadPath?: (path: string) => Promise<any>;
  eprojectExportDwg?: (dxf: string) => Promise<any>;
  eprojectSaveText(path: string, content: string): Promise<unknown>;
  eprojectBlocksLoad?(): Promise<any>;
  eprojectBlocksSave?(json: string): Promise<any>;
  eprojectAutosaveWrite?(json: string): Promise<any>;
  eprojectAutosaveRead?(): Promise<any>;
  eprojectAutosaveClear?(): Promise<any>;
  eprojectHttpPost(
    url: string,
    headers: Record<string, string> | null,
    body: string,
    timeoutMs?: number,
  ): Promise<{ ok: boolean; status: number; text?: string; headers?: Record<string, string>; error?: string }>;
  eprojectMcpStdio?(
    command: string,
    args: string[] | null,
    env: Record<string, string> | null,
    messages: string,
    timeoutMs?: number,
  ): Promise<{ ok: boolean; lines?: string[]; stderr?: string; timedOut?: boolean; error?: string }>;
  getPathForFile(file: File): string;
}

declare global {
  interface Window {
    desktop?: DesktopApi;
  }
}
