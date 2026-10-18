import { FileSourceError } from "../types";

const GIS_SRC = "https://accounts.google.com/gsi/client";
const GAPI_SRC = "https://apis.google.com/js/api.js";

const scripts = new Map<string, Promise<void>>();

function loadScript(src: string): Promise<void> {
  const cached = scripts.get(src);
  if (cached) return cached;
  const promise = new Promise<void>((resolve, reject) => {
    const element = document.createElement("script");
    element.src = src;
    element.async = true;
    element.onload = () => resolve();
    element.onerror = () => {
      element.remove();
      reject(new FileSourceError("network"));
    };
    document.head.appendChild(element);
  });
  // Gagal => buang dari cache supaya percobaan berikutnya memuat ulang.
  promise.catch(() => scripts.delete(src));
  scripts.set(src, promise);
  return promise;
}

let pickerReady: Promise<void> | null = null;

/** Google Identity Services (token client). Dimuat malas, satu kali. */
export function loadGis(): Promise<void> {
  return loadScript(GIS_SRC);
}

/** Google API loader + modul `picker`. Dimuat malas, satu kali. */
export function loadPicker(): Promise<void> {
  if (pickerReady) return pickerReady;
  const promise = loadScript(GAPI_SRC).then(
    () =>
      new Promise<void>((resolve, reject) => {
        window.gapi.load("picker", {
          callback: () => resolve(),
          onerror: () => reject(new FileSourceError("network")),
        });
      }),
  );
  promise.catch(() => {
    pickerReady = null;
  });
  pickerReady = promise;
  return promise;
}

/** Hanya GIS (untuk token); Picker tidak diperlukan oleh "Simpan ke Drive". */
export function preloadGis(): void {
  void loadGis().catch(() => undefined);
}

/** Panggil saat menu dibuka agar skrip sudah siap ketika gestur klik pemilihan terjadi. */
export function preloadGoogle(): void {
  void loadGis().catch(() => undefined);
  void loadPicker().catch(() => undefined);
}

// Tipe minimal untuk global yang dipasang skrip Google (tanpa @types tambahan).
declare global {
  interface Window {
    gapi: {
      load(
        name: string,
        options: { callback: () => void; onerror?: () => void },
      ): void;
    };
    google?: {
      picker?: GooglePickerNamespace;
      accounts: {
        oauth2: {
          initTokenClient(config: {
            client_id: string;
            scope: string;
            callback: (response: GoogleTokenResponse) => void;
            error_callback?: (error: { type: string }) => void;
          }): { requestAccessToken(options?: { prompt?: string }): void };
          revoke(token: string, done?: () => void): void;
        };
      };
    };
  }
}

export interface GoogleTokenResponse {
  access_token?: string;
  expires_in?: number | string;
  error?: string;
}

interface PickerBuilder {
  setAppId(appId: string): PickerBuilder;
  setOAuthToken(token: string): PickerBuilder;
  setDeveloperKey(key: string): PickerBuilder;
  addView(view: unknown): PickerBuilder;
  enableFeature(feature: string): PickerBuilder;
  setCallback(callback: (data: Record<string, unknown>) => void): PickerBuilder;
  build(): { setVisible(visible: boolean): void };
}

export interface GooglePickerNamespace {
  ViewId: { DOCS: string; FOLDERS: string };
  Feature: { MULTISELECT_ENABLED: string };
  Action: { PICKED: string; CANCEL: string };
  Response: { ACTION: string; DOCUMENTS: string };
  Document: { ID: string; NAME: string; MIME_TYPE: string; SIZE_BYTES: string };
  DocsView: new (viewId: string) => {
    setMimeTypes(mimeTypes: string): unknown;
    setIncludeFolders(include: boolean): unknown;
    setSelectFolderEnabled(enabled: boolean): unknown;
  };
  PickerBuilder: new () => PickerBuilder;
}
