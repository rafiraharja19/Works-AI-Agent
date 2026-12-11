import { useState, type ReactNode } from "react";
import { ChatBlock } from "@/components/chat-block";
import { ChatImageLightbox } from "@/components/chat-image-lightbox";
import { SaveMenu } from "@/components/files/save-menu";
import { useAiImageUrl } from "@/lib/ai-images";
import { Button } from "@/components/ui/button";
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

export function ChatArtifactImage({
  artifact,
  onExpand,
}: {
  artifact: Record<string, unknown>;
  /** Diisi di kolom chat: komponen membingkai diri dengan ChatBlock. Tanpa ini (panel pratinjau) tidak ada bingkai. */
  onExpand?: () => void;
}) {
  const [lightboxOpen, setLightboxOpen] = useState(false);
  // URL bertanda tangan dibuat ulang dari storage_path (artifact baru); artifact lama memakai url apa adanya.
  const src = useAiImageUrl(artifact);

  const title = typeof artifact.title === "string" && artifact.title ? artifact.title : "Image";
  const frame = (body: ReactNode, actions?: ReactNode) =>
    onExpand ? (
      <ChatBlock
        type="image"
        title={title}
        typeLabel="Image"
        actions={actions}
        onExpand={onExpand}
        // Aksi kepala tetap tampil selagi menu Drive terbuka (fokus pindah ke portal).
        className="has-[[aria-expanded=true]]:[&>header>div]:opacity-100!"
      >
        {body}
      </ChatBlock>
    ) : (
      body
    );

  if (!isImageArtifact(artifact) || !src) {
    return frame(<p className="text-footnote text-muted-foreground">{"This artifact's data is incomplete or malformed."}</p>);
  }

  const alt = typeof artifact.alt === "string" && artifact.alt ? artifact.alt : title;
  const filename = imageFilename(artifact, src, title);
  const getBlob = async () => {
    // Decode data: URL langsung agar tidak terhalang CSP connect-src di Electron.
    if (src.startsWith("data:")) return dataUrlToBlob(src);
    const response = await fetch(src);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return response.blob();
  };

  const actions = (
    <SaveMenu getBlob={getBlob} name={filename}>
      {() => (
        <Button variant="secondary" size={24}>
          Download
        </Button>
      )}
    </SaveMenu>
  );

  const picture = (
    <>
      <UnstyledButton type="button" onClick={() => setLightboxOpen(true)} className="block w-fit max-w-full rounded-control">
        <img
          src={src}
          alt={alt}
          loading="lazy"
          data-image-block
          className="block max-h-80 max-w-full rounded-control border-hairline object-contain"
        />
      </UnstyledButton>
      {lightboxOpen && (
        <ChatImageLightbox
          images={[{ image_url: src, title }]}
          index={0}
          onIndexChange={() => undefined}
          onClose={() => setLightboxOpen(false)}
        />
      )}
    </>
  );

  if (onExpand) return frame(picture, actions);
  return (
    <div className="space-y-2">
      <div className="flex justify-end">{actions}</div>
      {picture}
    </div>
  );
}
