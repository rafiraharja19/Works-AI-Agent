import { useState } from "react";
import { Download } from "lucide-react";
import { ChatImageLightbox } from "@/components/chat-image-lightbox";
import { SaveMenu } from "@/components/files/save-menu";
import { useAiImageUrl } from "@/lib/ai-images";
import { UnstyledButton } from "@/components/ui/unstyled";

type ImageArtifactData = { title?: string; url: string; alt?: string; storage_path?: string };

function isImageArtifact(artifact: Record<string, unknown>): artifact is ImageArtifactData {
  return typeof artifact.url === "string" && artifact.url.length > 0;
}

function imageFilename(artifact: ImageArtifactData, src: string, title: string): string {
  const fromPath = artifact.storage_path?.split("/").pop()?.trim();
  if (fromPath) return fromPath;
  if (/\.(png|jpe?g|webp|gif|svg)$/i.test(title)) return title;
  const mimeExt = /^data:image\/([a-z0-9+.-]+);/i.exec(src)?.[1]?.toLowerCase();
  const ext = mimeExt === "jpeg" ? "jpg" : mimeExt === "svg+xml" ? "svg" : mimeExt || "png";
  const base = title.replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64) || "image";
  return `${base}.${ext}`;
}

function dataUrlToBlob(url: string): Blob {
  const comma = url.indexOf(",");
  const header = url.slice(5, comma);
  const body = url.slice(comma + 1);
  const mime = header.split(";")[0] || "image/png";
  if (header.includes(";base64")) {
    const raw = atob(body);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }
  return new Blob([decodeURIComponent(body)], { type: mime });
}

export function ChatArtifactImage({ artifact }: { artifact: Record<string, unknown> }) {
  const [lightboxOpen, setLightboxOpen] = useState(false);
  // URL bertanda tangan dibuat ulang dari storage_path (artifact baru); artifact lama memakai url apa adanya.
  const src = useAiImageUrl(artifact);

  if (!isImageArtifact(artifact) || !src) {
    return <p className="text-footnote text-muted-foreground">{"This artifact's data is incomplete or malformed."}</p>;
  }

  const title =
    typeof artifact.title === "string" && artifact.title
      ? artifact.title
      : "Image";
  const alt = typeof artifact.alt === "string" && artifact.alt ? artifact.alt : title;
  const filename = imageFilename(artifact, src, title);
  const getBlob = async () => {
    // Decode data: URL langsung agar tidak terhalang CSP connect-src di Electron.
    if (src.startsWith("data:")) return dataUrlToBlob(src);
    const response = await fetch(src);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.blob();
  };

  return (
    <div className="space-y-2">
      <UnstyledButton
        type="button"
        onClick={() => setLightboxOpen(true)}
        className="block w-fit max-w-full rounded-xl "
      >
        <img
          src={src}
          alt={alt}
          loading="lazy"
          data-image-block
          className="max-h-80 max-w-full rounded-xl border-hairline object-contain"
        />
      </UnstyledButton>
      <SaveMenu getBlob={getBlob} name={filename}>
        {() => (
          <UnstyledButton
            type="button"
            className="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border px-2 py-1 text-footnote text-muted-foreground transition-colors hover:border-accent hover:text-foreground"
          >
            <Download className="icon-sm" aria-hidden="true" />
            Download
          </UnstyledButton>
        )}
      </SaveMenu>
      {lightboxOpen && (
        <ChatImageLightbox
          images={[{ image_url: src, title }]}
          index={0}
          onIndexChange={() => undefined}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </div>
  );
}
