/** The visitor's name, remembered in this browser for the next wish or task. */
const NAME_KEY = "familien-reserver-name";

export function savedName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveName(name: string): void {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {}
}
