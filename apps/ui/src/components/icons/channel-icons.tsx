import type { SVGProps } from "react";
import { cn } from "@/lib/utils";

/**
 * Ikon kanal buatan sendiri (N14b-25): gambar sederhana, bukan logo resmi. Ukuran token `icon-sm`, warna mengikuti
 * teks sekitar (`currentColor`), disembunyikan dari pembaca layar; makna kanal dibawa label teks di sebelahnya.
 */
function Glyph({ className, children, ...rest }: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
      className={cn("icon-sm shrink-0", className)}
      {...rest}
    >
      {children}
    </svg>
  );
}

/** Gelembung bicara bundar berekor di kiri bawah dengan gagang telepon kecil. */
export function WhatsAppIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Glyph {...props}>
      <path d="M4 20l1.4-4.2A8.5 8.5 0 1 1 8.2 18.6z" />
      <path d="M9.2 8.8c0 3.2 2.8 6 6 6l1.1-1.5-2.2-1.1-.9.8a4 4 0 0 1-1.7-1.7l.8-.9-1.1-2.2z" />
    </Glyph>
  );
}

/** Pesawat kertas bersayap lipat (bentuk beda dari ikon Send generik). */
export function TelegramIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <Glyph {...props}>
      <path d="M21 4L3 11l6 2.5L11 20l3-4.5L19 19z" />
      <path d="M9 13.5L21 4" />
    </Glyph>
  );
}
