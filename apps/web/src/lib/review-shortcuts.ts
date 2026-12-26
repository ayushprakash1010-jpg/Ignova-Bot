export type ReviewAction = "approve" | "reject" | "skip" | "edit";

const KEYS: Record<string, ReviewAction> = {
  a: "approve",
  r: "reject",
  s: "skip",
  e: "edit",
};

/** Places where a letter is typed, or picks something in a list. */
const TYPING =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="combobox"], [role="listbox"], [role="menu"]';
const DIALOG = '[role="dialog"], [role="alertdialog"], dialog[open]';

type KeyPress = Pick<
  KeyboardEvent,
  | "key"
  | "ctrlKey"
  | "metaKey"
  | "altKey"
  | "repeat"
  | "isComposing"
  | "defaultPrevented"
  | "target"
>;

/**
 * What a key press asks for on the Today page. Null while someone is typing or
 * a dialog is open, for browser shortcuts such as Ctrl+R, and for a held key.
 */
export function reviewActionFor(
  press: KeyPress,
  page: Pick<Document, "querySelector">,
): ReviewAction | null {
  if (press.ctrlKey || press.metaKey || press.altKey) return null;
  if (press.repeat || press.isComposing || press.defaultPrevented) return null;
  const target = press.target as Element | null;
  if (target?.closest?.(`${TYPING}, ${DIALOG}`)) return null;
  if (page.querySelector(DIALOG)) return null;
  return KEYS[press.key.toLowerCase()] ?? null;
}
