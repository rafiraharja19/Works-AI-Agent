/**
 * Cari di isi tab berkas (34.18d): membaca teks dari DOM, jadi Source, Preview, Table, dan Changes memakai satu cara,
 * dan sorotannya lewat CSS Highlight API (DOM isi tidak diubah, penampil tidak dirender ulang saat mengetik).
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { FindBar } from "@/components/browser/find-bar";
import { findMatches } from "@/lib/code-block-meta";

const SKIP = "[data-line-number],[data-diff-sign],[data-find-skip],[aria-hidden=true],.sr-only,.katex-mathml";
const BLOCK = "[data-line],p,li,h1,h2,h3,h4,h5,h6,td,th,pre,blockquote,div";

type Segment = { text: string; nodes: { node: Text; start: number }[] };

/** Teks isi per blok: kecocokan tidak menyeberang baris kode, paragraf, atau sel tabel. */
function segmentsOf(root: Element): Segment[] {
  const segments: Segment[] = [];
  let block: Element | null = null;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
    const parent = node.parentElement!;
    const skipped = parent.closest(SKIP);
    // `aria-hidden` di luar isi (mis. selagi menu terbuka) tidak dihitung.
    if (skipped && skipped !== root && root.contains(skipped)) continue;
    const owner = parent.closest(BLOCK);
    if (owner !== block || !segments.length) segments.push({ text: "", nodes: [] });
    block = owner;
    const segment = segments[segments.length - 1];
    segment.nodes.push({ node, start: segment.text.length });
    segment.text += node.data.replace(/\n/g, " ");
  }
  return segments;
}

function rangeOf(segment: Segment, start: number, end: number): Range {
  const range = document.createRange();
  const at = (offset: number) => segment.nodes.findLast((item) => item.start <= offset)!;
  const first = at(start);
  const last = at(end - 1);
  range.setStart(first.node, start - first.start);
  range.setEnd(last.node, end - last.start);
  return range;
}

/** Satu `Highlight` bernama dipakai bersama semua tab yang terlihat; tiap bilah hanya mencabut miliknya. */
function paint(name: string, ranges: readonly Range[]): () => void {
  if (typeof Highlight === "undefined" || !CSS.highlights) return () => undefined;
  let highlight = CSS.highlights.get(name);
  if (!highlight) CSS.highlights.set(name, (highlight = new Highlight()));
  ranges.forEach((range) => highlight.add(range));
  return () => ranges.forEach((range) => highlight.delete(range));
}

export function FindInFile({ root, onClose }: { root: RefObject<HTMLElement | null>; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [found, setFound] = useState<{ ranges: Range[]; truncated: boolean }>({ ranges: [], truncated: false });
  const follow = useRef(false);

  const collect = useCallback(() => {
    const element = root.current;
    if (!element || !query) return setFound({ ranges: [], truncated: false });
    const segments = segmentsOf(element.querySelector("[data-table-preview] table") ?? element);
    // Satu segmen = satu baris; `findMatches` membatasi 1000 hasil, jadi berkas besar tidak membekukan jendela.
    const { matches, truncated } = findMatches(segments.map((segment) => segment.text).join("\n"), query, { caseSensitive: false });
    setFound({ ranges: matches.map((match) => rangeOf(segments[match.line], match.start, match.end)), truncated });
  }, [root, query]);

  // Isi berubah (muat ulang, sorot sintaks, Show more, ganti tampilan): hitung ulang, posisi hasil dipertahankan.
  useLayoutEffect(() => {
    collect();
    const element = root.current;
    if (!element) return;
    const observer = new MutationObserver(collect);
    observer.observe(element, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [collect, root]);

  const index = found.ranges.length ? Math.min(active, found.ranges.length - 1) : 0;
  useEffect(() => paint("file-find", found.ranges), [found]);
  useEffect(() => {
    const range = found.ranges[index];
    if (!range) return;
    // Gulir hanya sesudah mengetik atau berpindah; muat ulang tidak menggeser posisi baca.
    if (follow.current) range.startContainer.parentElement?.scrollIntoView?.({ block: "center", inline: "nearest" });
    follow.current = false;
    return paint("file-find-active", [range]);
  }, [found, index]);

  return (
    <FindBar
      inFile
      text={query}
      result={{ active: index + 1, matches: found.ranges.length, truncated: found.truncated }}
      onText={(text) => {
        follow.current = true;
        setActive(0);
        setQuery(text);
      }}
      onStep={(forward) => {
        const total = found.ranges.length;
        if (!total) return;
        follow.current = true;
        setActive((index + (forward ? 1 : total - 1)) % total);
      }}
      onClose={onClose}
    />
  );
}
