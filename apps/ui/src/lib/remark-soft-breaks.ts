type MarkdownNode = {
  type: string;
  value?: string;
  children?: MarkdownNode[];
};

const SOFT_BREAK_PARENTS = new Set([
  "paragraph",
  "listItem",
  "heading",
  "tableCell",
  "emphasis",
  "strong",
  "link",
]);

const PROTECTED_NODES = new Set(["code", "inlineCode", "math", "inlineMath", "html"]);

function isMarkdownNode(value: unknown): value is MarkdownNode {
  return (
    typeof value === "object" && value !== null && "type" in value && typeof value.type === "string"
  );
}

function splitSoftBreaks(value: string): MarkdownNode[] {
  return value.split("\n").flatMap((part, index) => {
    const nodes: MarkdownNode[] = [];
    if (part) nodes.push({ type: "text", value: part });
    if (index > 0) nodes.unshift({ type: "break" });
    return nodes;
  });
}

function transformNode(node: MarkdownNode): void {
  if (PROTECTED_NODES.has(node.type) || !node.children) return;

  if (SOFT_BREAK_PARENTS.has(node.type)) {
    node.children = node.children.flatMap((child) =>
      child.type === "text" && typeof child.value === "string" && child.value.includes("\n")
        ? splitSoftBreaks(child.value)
        : [child],
    );
  }

  node.children.forEach(transformNode);
}

/** Judul bold dengan newline tunggal perlu dipisahkan agar paragraf tidak menempel. */
export function remarkSoftBreaks() {
  return (tree: unknown): void => {
    if (isMarkdownNode(tree)) transformNode(tree);
  };
}
