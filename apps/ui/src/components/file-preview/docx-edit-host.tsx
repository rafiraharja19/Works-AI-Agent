// Editor Word (34.19d), dimuat hanya saat mode edit dibuka. Syarat §9.7 uji-pustaka-office-34-19a.md:
// `fonts={[]}` (tanpa unduhan font), kegagalan buka diperiksa terpisah, halaman tetap terang.
import "@docx-editor.dev/core/styles/editor.css";
import { DocxEditor, type DocxEditorRef } from "@docx-editor.dev/react";
import { createRef } from "react";
import { createRoot } from "react-dom/client";

export function mountEditor(host: HTMLElement, name: string, bytes: Uint8Array, events: { onChange(): void; onReady(): void; onFail(): void; onSave(): void }) {
  const ref = createRef<DocxEditorRef>();
  const root = createRoot(host);
  root.render(
    <DocxEditor
      ref={ref}
      document={bytes}
      title={name}
      fonts={[]}
      mode="edit"
      author="You"
      // shortcut: bilah editor selalu terang; ikuti tema bila pemilik memintanya (perlu penimpaan CSS §9.6).
      colorMode="light"
      // Menu bawaan punya File > Open (mengganti isi lalu Save menimpa berkas ini) dan tautan lapor masalah ke luar.
      menu={false}
      onOpen={() => undefined}
      onSave={events.onSave}
      onReady={(editor) => {
        if (editor.snapshot().openFailure) events.onFail();
        else events.onReady();
      }}
      onChange={(change) => {
        if (!change.source) events.onChange();
      }}
    />,
  );
  return {
    save: () => ref.current?.save() ?? Promise.resolve(null),
    // Ditunda: unmount akar lain tidak boleh berjalan di tengah render React.
    destroy: () => queueMicrotask(() => root.unmount()),
  };
}
