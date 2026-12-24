import { createContext, useContext, type ReactNode } from "react";
import { InlineCode } from "@/components/inline-code";
import { UnstyledButton } from "@/components/ui/unstyled";
import { parseCodeFileLink, type FileLink } from "@/lib/file-link";
import { canOpenInTab, openFileInTab } from "@/lib/file-preview";

/** Menandai isi tautan, supaya backtick di dalamnya tidak menjadi tombol bersarang. */
const InLinkContext = createContext(false);

export function InLink({ children }: { children: ReactNode }) {
  return <InLinkContext.Provider value>{children}</InLinkContext.Provider>;
}

/** Jalur berkas di jawaban: tombol (bukan `href`) yang membuka tab sementara; izin diputus proses utama. */
export function FileLinkButton({ file, children }: { file: FileLink; children: ReactNode }) {
  return (
    <UnstyledButton
      type="button"
      title={file.path}
      className="inline cursor-pointer break-all rounded-sm text-left text-accent-link underline"
      onClick={() => openFileInTab(file.path, { line: file.line, preview: true })}
    >
      <InLink>{children}</InLink>
    </UnstyledButton>
  );
}

export function FileCode({ children }: { children: ReactNode }) {
  const inLink = useContext(InLinkContext);
  const file = !inLink && typeof children === "string" ? parseCodeFileLink(children) : null;
  const code = <InlineCode>{children}</InlineCode>;
  return file && canOpenInTab(file.path) ? <FileLinkButton file={file}>{code}</FileLinkButton> : code;
}
