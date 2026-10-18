import type { ChatMessage } from "./types";

export type TreeNode = ChatMessage & { conversationId: string; parentId: string | null };
export type ConversationTree = {
  conversationId: string;
  nodes: TreeNode[];
  activeLeafId: string | null;
};

/** Urutan identik dengan RPC 292, termasuk tie-break UUID. */
export function orderedNodes(nodes: TreeNode[]): TreeNode[] {
  return [...nodes].sort((a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id));
}

export function validateTree(tree: ConversationTree): Map<string, TreeNode> {
  const map = new Map<string, TreeNode>();
  for (const node of tree.nodes) {
    if (node.conversationId !== tree.conversationId || map.has(node.id))
      throw new Error("Invalid tree scope");
    map.set(node.id, node);
  }
  const complete = new Set<string>();
  for (const node of tree.nodes) {
    const seen = new Set<string>();
    let cursor: TreeNode | undefined = node;
    while (cursor) {
      if (complete.has(cursor.id)) break;
      if (seen.has(cursor.id)) throw new Error("Tree cycle");
      seen.add(cursor.id);
      if (cursor.parentId === null) break;
      cursor = map.get(cursor.parentId);
      if (!cursor) throw new Error("Missing parent");
    }
    for (const id of seen) complete.add(id);
  }
  if (tree.activeLeafId !== null && !map.has(tree.activeLeafId))
    throw new Error("Missing active leaf");
  if (tree.activeLeafId === null && tree.nodes.length) throw new Error("Missing active path");
  return map;
}

export function treePath(tree: ConversationTree, leafId = tree.activeLeafId): TreeNode[] {
  const map = validateTree(tree);
  const path: TreeNode[] = [];
  let cursor = leafId === null ? undefined : map.get(leafId);
  if (leafId !== null && !cursor) throw new Error("Missing path target");
  while (cursor) {
    path.push(cursor);
    cursor = cursor.parentId === null ? undefined : map.get(cursor.parentId);
  }
  return path.reverse();
}

export function treeSiblings(tree: ConversationTree, messageId: string): TreeNode[] {
  const node = tree.nodes.find((candidate) => candidate.id === messageId);
  if (!node) return [];
  return orderedNodes(tree.nodes.filter((candidate) => candidate.parentId === node.parentId));
}

/** Leaf terbaru dalam subtree sesuai set_active_branch, bukan row terakhir seluruh percakapan. */
export function branchLeaf(tree: ConversationTree, messageId: string): string {
  validateTree(tree);
  if (!tree.nodes.some((node) => node.id === messageId)) throw new Error("Missing branch");
  const descendants = new Set([messageId]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const node of tree.nodes)
      if (node.parentId && descendants.has(node.parentId) && !descendants.has(node.id)) {
        descendants.add(node.id);
        changed = true;
      }
  }
  const parents = new Set(
    tree.nodes.filter((node) => descendants.has(node.id)).map((node) => node.parentId),
  );
  return orderedNodes(
    tree.nodes.filter((node) => descendants.has(node.id) && !parents.has(node.id)),
  ).at(-1)!.id;
}
