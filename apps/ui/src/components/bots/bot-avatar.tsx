import { useEffect, useState, type ReactNode } from "react";
import { apiFetch } from "@/lib/api";
import manifest from "@/assets/bot-avatars/manifest.json";
import type { BotAvatarKind } from "@/lib/bot-teams-api";

const assetUrls = import.meta.glob<string>("../../assets/bot-avatars/*.webp", {
  eager: true,
  query: "?url",
  import: "default",
});
const assetUrl = (file: string) => assetUrls[`../../assets/bot-avatars/${file}`];

export const AVATAR_TEMPLATES = manifest.map((item) => ({
  id: item.id,
  label: item.label.en,
  tags: item.tags as string[],
  url: assetUrl(item.file128)!,
}));

// `<img>`/`<video>` tidak bisa mengirim token, jadi berkas diambil sebagai blob.
// shortcut: URL objek disimpan selama jendela hidup (nama berkas tak berubah isi); tambah pembuangan bila jumlah Bot ratusan.
const storedUrls = new Map<string, Promise<string>>();

function loadStored(name: string): Promise<string> {
  let pending = storedUrls.get(name);
  if (!pending) {
    pending = apiFetch(`/api/bot-avatars/${encodeURIComponent(name)}`).then(async (response) =>
      URL.createObjectURL(await response.blob()),
    );
    pending.catch(() => storedUrls.delete(name));
    storedUrls.set(name, pending);
  }
  return pending;
}

/** `undefined` = masih dimuat, `null` = gagal. */
function useStoredUrl(name: string | null): string | null | undefined {
  const [state, setState] = useState<{ name: string; url: string | null }>();
  useEffect(() => {
    if (!name) return;
    let live = true;
    loadStored(name).then(
      (url) => live && setState({ name, url }),
      () => live && setState({ name, url: null }),
    );
    return () => {
      live = false;
    };
  }, [name]);
  if (!name) return null;
  return state?.name === name ? state.url : undefined;
}

const prefersReducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

export type AvatarFields = {
  avatar_kind: BotAvatarKind;
  avatar_ref: string | null;
  avatar_poster_ref: string | null;
  avatar_mime: string | null;
};

const mediaClass = "size-full rounded-full object-cover";

function StoredMedia({ avatar, fallback }: { avatar: AvatarFields; fallback: ReactNode }) {
  const [broken, setBroken] = useState<"none" | "main" | "all">("none");
  const animated = avatar.avatar_kind === "animation";
  const still = animated && (broken === "main" || prefersReducedMotion());
  const name = still ? avatar.avatar_poster_ref : avatar.avatar_ref;
  const url = useStoredUrl(broken === "all" ? null : name);
  const fail = () => setBroken(animated && !still ? "main" : "all");

  useEffect(() => {
    if (url === null && name && broken !== "all") fail();
  });

  if (!url) return <>{fallback}</>;
  if (!still && avatar.avatar_mime?.startsWith("video/")) {
    return <video src={url} className={mediaClass} autoPlay muted loop playsInline onError={fail} />;
  }
  return <img src={url} alt="" draggable={false} className={mediaClass} onError={fail} />;
}

/** Isi lingkaran avatar Bot: foto bila ada, `fallback` (inisial) bila tidak ada atau gagal dimuat. */
export function BotAvatarContent({ avatar, fallback }: { avatar: AvatarFields | null | undefined; fallback: ReactNode }) {
  if (avatar?.avatar_kind === "preset") {
    const template = AVATAR_TEMPLATES.find((item) => item.id === avatar.avatar_ref);
    return template ? <img src={template.url} alt="" draggable={false} className={mediaClass} /> : <>{fallback}</>;
  }
  if (avatar && (avatar.avatar_kind === "image" || avatar.avatar_kind === "animation") && avatar.avatar_ref) {
    return <StoredMedia key={avatar.avatar_ref} avatar={avatar} fallback={fallback} />;
  }
  return <>{fallback}</>;
}
