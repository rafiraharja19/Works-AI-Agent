/** Tautan dan gambar relatif di Preview Markdown tab berkas (34.18d). Gambar hanya lewat `file:read`. */
import { useEffect, useState, type ReactNode } from "react";
import { FileLinkButton, InLink } from "@/components/chat-file-link";
import type { MarkdownDoc } from "@/components/chat-markdown";
import { resolveDocLink } from "@/lib/file-link";
import { canOpenInTab } from "@/lib/file-preview";

// eslint-disable-next-line react-refresh/only-export-components
function DocImage({ path, alt, conversationId }: { path: string | null; alt: string; conversationId: string | null }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    const files = window.works?.desktop?.files;
    if (!path || !files) return;
    let url: string | null = null;
    let closed = false;
    void files
      .read(path, conversationId)
      .then((answer) => {
        if (closed || !answer.ok) return;
        // Junction atau symlink di dalam folder dokumen tidak boleh membawa gambar dari luarnya.
        const folder = path.slice(0, path.lastIndexOf("\\") + 1).toLowerCase();
        if (!answer.path.toLowerCase().startsWith(folder)) return;
        const image = answer.media && !["pdf", "docx", "xlsx", "pptx"].includes(answer.media) && answer.bytes;
        const svg = /\.svg$/i.test(path) && answer.content;
        if (!image && !svg) return;
        // SVG lewat elemen gambar: skripnya tidak dijalankan dan ia tidak bisa memuat apa pun dari jaringan.
        url = URL.createObjectURL(image ? new Blob([image], { type: `image/${answer.media}` }) : new Blob([svg as string], { type: "image/svg+xml" }));
        setSrc(url);
      })
      .catch(() => undefined);
    return () => {
      closed = true;
      if (url) URL.revokeObjectURL(url);
      setSrc(null);
    };
  }, [path, conversationId]);
  if (!src) return <span className="text-footnote text-muted-foreground">{`[Image not shown${alt ? `: ${alt}` : ""}]`}</span>;
  return <img src={src} alt={alt} className="my-2 h-auto max-w-full rounded-lg" />;
}

export function markdownDoc(docPath: string, conversationId: string | null): MarkdownDoc {
  const folder = docPath.replace(/[\\/][^\\/]*$/, "").toLowerCase() + "\\";
  return {
    link(href: string, children: ReactNode) {
      const file = resolveDocLink(docPath, href);
      if (file && canOpenInTab(file.path)) return <FileLinkButton file={file}>{children}</FileLinkButton>;
      return (
        <span>
          <InLink>{children}</InLink>
        </span>
      );
    },
    image(src: string, alt: string) {
      const path = resolveDocLink(docPath, src)?.path ?? null;
      return <DocImage path={path && path.toLowerCase().startsWith(folder) ? path : null} alt={alt} conversationId={conversationId} />;
    },
  };
}
