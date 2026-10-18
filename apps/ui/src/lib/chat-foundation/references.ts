export type ReferenceMap = ReadonlyMap<string, readonly string[]>;

export function referenceScope(id: string | null, incognito: boolean, session: number): string {
  return incognito ? `incognito:${session}` : id === null ? `new:${session}` : `conversation:${id}`;
}

export function readReferences(scopes: ReferenceMap, key: string): string[] {
  return [...(scopes.get(key) ?? [])];
}

export function writeReferences(scopes: ReferenceMap, key: string, refs: readonly string[]): ReferenceMap {
  return new Map(scopes).set(key, [...refs]);
}

export function moveReferences(scopes: ReferenceMap, from: string, to: string): ReferenceMap {
  if (from === to || from.startsWith("incognito:")) return scopes;
  const next = new Map(scopes);
  next.set(to, readReferences(scopes, from));
  next.delete(from);
  return next;
}
