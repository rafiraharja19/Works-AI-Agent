import { Skeleton } from "@/components/ui/skeleton";

const ROW_WIDTHS = ["w-[70%]", "w-[85%]", "w-[55%]", "w-[78%]", "w-[62%]"];

/** Skeleton riwayat sidebar (L6.2, mockup `sk-riwayat`): lima baris selebar daftar riwayat. */
export function RecentsSkeleton() {
  return (
    <div role="status" aria-label="Loading conversations" data-recents-skeleton="" className="space-y-3 px-2.5 py-3">
      {ROW_WIDTHS.map((width) => (
        <Skeleton key={width} className={width} />
      ))}
    </div>
  );
}

/** Skeleton membuka percakapan (L6.2, mockup `sk-chat`): gelembung pengguna di kanan, lalu dua blok teks jawaban. */
export function OpeningChatSkeleton() {
  return (
    <div role="status" aria-label="Loading conversation" data-chat-skeleton="" className="min-h-0 flex-1 overflow-hidden px-4 pt-4 sm:px-6">
      <div className="mx-auto flex max-w-(--chat-column-width) flex-col gap-6">
        <div className="w-[45%] self-end">
          <Skeleton className="h-[34px] rounded-full" />
        </div>
        <div className="space-y-2.5">
          <Skeleton className="w-[92%]" />
          <Skeleton className="w-full" />
          <Skeleton className="w-[84%]" />
          <Skeleton className="w-[60%]" />
        </div>
        <div className="space-y-2.5">
          <Skeleton className="w-[96%]" />
          <Skeleton className="w-[88%]" />
          <Skeleton className="w-[45%]" />
        </div>
      </div>
    </div>
  );
}
