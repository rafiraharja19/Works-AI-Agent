import { useEffect, useState, type ReactNode } from "react";
import { apiFetch } from "@/lib/api";
import manifest from "@/assets/bot-avatars/manifest.json";
import { avatarStyle, type BotAvatarKind } from "@/lib/bot-teams-api";
import { cn } from "@/lib/utils";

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
  avatar_meta?: Record<string, unknown> | null;
};

type BotAvatarProps = {
  avatar: AvatarFields | null | undefined;
  /** Inisial; tampil bersama bingkai saat tidak ada gambar, sedang dimuat, atau gagal. */
  fallback: ReactNode;
  colorFrom?: string;
  colorTo?: string;
  /** Kelas ukuran, berlaku untuk semua keadaan. */
  size: string;
  /** Kelas bentuk dan teks bingkai inisial. */
  shape: string;
  /** Kelas bingkai bila warna gradasi tidak ada. */
  plain?: string;
};

function AvatarFrame({ avatar, fallback, colorFrom, colorTo, size, shape, plain = "bg-surface-2 text-foreground" }: BotAvatarProps) {
  const [broken, setBroken] = useState<"none" | "main" | "all">("none");
  const stored = avatar?.avatar_kind === "image" || avatar?.avatar_kind === "animation";
  const animated = avatar?.avatar_kind === "animation";
  const still = animated && (broken === "main" || prefersReducedMotion());
  const name = stored ? ((still ? avatar.avatar_poster_ref : avatar.avatar_ref) ?? null) : null;
  const storedUrl = useStoredUrl(broken === "all" ? null : name);
  const template = avatar?.avatar_kind === "preset" ? AVATAR_TEMPLATES.find((item) => item.id === avatar.avatar_ref) : undefined;
  const url = broken === "all" ? null : (template?.url ?? storedUrl);
  const fail = () => setBroken(animated && !still ? "main" : "all");

  useEffect(() => {
    if (storedUrl === null && name && broken !== "all") fail();
  });

  const box = cn("flex shrink-0 items-center justify-center select-none", size);
  if (!url) {
    const style = avatarStyle(colorFrom, colorTo);
    return (
      <span
        aria-hidden="true"
        data-bot-avatar="frame"
        style={style.hasGradient ? { background: style.background } : undefined}
        className={cn(box, "overflow-hidden font-semibold", shape, !style.hasGradient ? plain : style.isLight ? "text-foreground" : "text-white")}
      >
        {fallback}
      </span>
    );
  }
  // Templat dan unggahan transparan tampil sesuai bentuknya; foto lain dipotong bulat.
  const art = Boolean(template) || (avatar!.avatar_kind === "image" && avatar!.avatar_meta?.cutout === true);
  const mediaClass = art ? "size-full object-contain" : "size-full rounded-full object-cover";
  return (
    <span aria-hidden="true" data-bot-avatar={art ? "art" : "photo"} className={box}>
      {stored && !still && avatar.avatar_mime?.startsWith("video/") ? (
        <video src={url} className={mediaClass} autoPlay muted loop playsInline onError={fail} />
      ) : (
        <img src={url} alt="" draggable={false} className={mediaClass} onError={fail} />
      )}
    </span>
  );
}

/** Avatar Bot/Team beserta bingkainya (35.6g): bingkai dan gradasi hanya untuk inisial. */
export function BotAvatar(props: BotAvatarProps) {
  return <AvatarFrame key={`${props.avatar?.avatar_kind}:${props.avatar?.avatar_ref}`} {...props} />;
}
