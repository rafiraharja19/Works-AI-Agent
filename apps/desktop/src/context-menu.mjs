/** Menu klik kanan (14.4-b): saran ejaan di atas, lalu Cut/Copy/Paste/Select All sesuai konteks. Mengembalikan [] bila tidak ada yang relevan. */

export const SPELLCHECK_LANGUAGES = Object.freeze(["en-US", "id"]);
const MAX_SUGGESTIONS = 5;

/**
 * @param {{ isEditable: boolean, selectionText?: string, misspelledWord?: string, dictionarySuggestions?: string[], editFlags?: Record<string, boolean> }} params
 * @param {{ replaceMisspelling: (word: string) => void, addToDictionary: (word: string) => void }} actions
 */
export function contextMenuTemplate(params, { replaceMisspelling, addToDictionary }) {
  const hasSelection = Boolean(params.selectionText?.trim());
  if (!params.isEditable && !hasSelection) return [];
  const flags = params.editFlags ?? {};
  const spelling = [];
  if (params.isEditable && params.misspelledWord) {
    const suggestions = (params.dictionarySuggestions ?? []).slice(0, MAX_SUGGESTIONS);
    if (suggestions.length) spelling.push(...suggestions.map((word) => ({ label: word, click: () => replaceMisspelling(word) })));
    else spelling.push({ label: "No Suggestions", enabled: false });
    spelling.push({ label: "Add to Dictionary", click: () => addToDictionary(params.misspelledWord) }, { type: "separator" });
  }
  if (!params.isEditable) return [{ role: "copy" }, { type: "separator" }, { role: "selectAll" }];
  return [
    ...spelling,
    { role: "cut", enabled: flags.canCut !== false && hasSelection },
    { role: "copy", enabled: flags.canCopy !== false && hasSelection },
    { role: "paste", enabled: flags.canPaste !== false },
    { type: "separator" },
    { role: "selectAll", enabled: flags.canSelectAll !== false },
  ];
}
