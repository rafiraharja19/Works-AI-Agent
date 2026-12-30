import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { apiFetch } from "@/lib/api";
import { APPEARANCE_EVENT, prefersReducedMotion } from "@/lib/appearance";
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
  legacy: item.legacy as string[],
  small: assetUrl(item.small)!,
  large: assetUrl(item.large)!,
  still: assetUrl(item.still)!,
}));

export type AvatarTemplate = (typeof AVATAR_TEMPLATES)[number];

/** Id lama (sebelum 35.6h) tetap dikenali tanpa migrasi. */
export const findTemplate = (ref: string | null | undefined): AvatarTemplate | undefined =>
  ref ? AVATAR_TEMPLATES.find((item) => item.id === ref || item.legacy.includes(ref)) : undefined;

function subscribeMotion(notify: () => void) {
  const media = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  media?.addEventListener?.("change", notify);
  window.addEventListener(APPEARANCE_EVENT, notify);
  document.addEventListener("visibilitychange", notify);
  return () => {
    media?.removeEventListener?.("change", notify);
    window.removeEventListener(APPEARANCE_EVENT, notify);
    document.removeEventListener("visibilitychange", notify);
  };
}

/** Gambar templat: animasi, atau gambar diam saat Reduce motion, jendela tersembunyi, dimuat, atau gagal. */
export function TemplateImage({
  template,
  large = false,
  play = true,
  className,
  onError,
}: {
  template: AvatarTemplate;
  large?: boolean;
  play?: boolean;
  className: string;
  onError?: () => void;
}) {
  const paused = useSyncExternalStore(subscribeMotion, () => prefersReducedMotion() || document.hidden);
  const src = large ? template.large : template.small;
  const [loaded, setLoaded] = useState<string>();
  const [failed, setFailed] = useState<string>();
  const animate = play && !paused && failed !== src;
  // Setelah berhenti, tunggu `onLoad` lagi supaya gambar diam tidak hilang sebelum animasi siap.
  if (!animate && loaded) setLoaded(undefined);
  const ready = animate && loaded === src;
  return (
    <>
      {animate ? (
        <img src={src} alt="" draggable={false} className={cn(className, !ready && "hidden")} onLoad={() => setLoaded(src)} onError={() => setFailed(src)} />
      ) : null}
      {ready ? null : <img src={template.still} alt="" draggable={false} className={className} onError={onError} />}
    </>
  );
}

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
  /** Pakai animasi templat ukuran besar (tampil di atas 40 px). */
  large?: boolean;
  /** Panel samping: `false` = gambar diam, animasi tidak dipasang. Tanpa prop ini, selalu bergerak. */
  play?: boolean;
};

function AvatarFrame({ avatar, fallback, colorFrom, colorTo, size, shape, plain = "bg-surface-2 text-foreground", large, play }: BotAvatarProps) {
  const [broken, setBroken] = useState<"none" | "main" | "all">("none");
  const stored = avatar?.avatar_kind === "image" || avatar?.avatar_kind === "animation";
  const animated = avatar?.avatar_kind === "animation";
  const reduced = useSyncExternalStore(subscribeMotion, prefersReducedMotion);
  const hidden = useSyncExternalStore(subscribeMotion, () => document.hidden);
  const still = animated && (broken === "main" || reduced || (play !== undefined && (!play || hidden)));
  const name = stored ? ((still ? avatar.avatar_poster_ref : avatar.avatar_ref) ?? null) : null;
  const mainUrl = useStoredUrl(broken === "all" ? null : name);
  // Gambar diam tetap tampil selagi animasi diambil, supaya tidak berkedip ke inisial.
  const posterUrl = useStoredUrl(animated && broken !== "all" ? (avatar.avatar_poster_ref ?? null) : null);
  const loading = mainUrl === undefined && Boolean(posterUrl);
  const storedUrl = loading ? posterUrl : mainUrl;
  const template = avatar?.avatar_kind === "preset" ? findTemplate(avatar.avatar_ref) : undefined;
  const url = broken === "all" ? null : (template?.still ?? storedUrl);
  const fail = () => setBroken(animated && !still ? "main" : "all");

  useEffect(() => {
    if (mainUrl === null && name && broken !== "all") fail();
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
      {template ? (
        <TemplateImage template={template} large={large} play={play} className={mediaClass} onError={fail} />
      ) : stored && !still && !loading && avatar.avatar_mime?.startsWith("video/") ? (
        <video src={url} poster={posterUrl ?? undefined} className={mediaClass} autoPlay muted loop playsInline onError={fail} />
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
