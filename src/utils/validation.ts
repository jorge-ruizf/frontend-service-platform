/**
 * validation.ts — shared client-side validation helpers.
 *
 * Two-layer strategy used by every form:
 *   1. HTML attributes (required / type / minlength / pattern) for instant
 *      browser feedback.
 *   2. JS re-validation on submit for cross-field rules; errors render in
 *      the page's `#form-error` box plus a red border on the field.
 */

const FIELD_ERROR_CLASS = "border-red-500/60";

export function showFormError(box: HTMLElement | null, message: string): void {
  if (!box) return;
  box.textContent = message;
  box.classList.remove("hidden");
}

export function clearFormError(box: HTMLElement | null): void {
  if (!box) return;
  box.textContent = "";
  box.classList.add("hidden");
}

export function showFormSuccess(box: HTMLElement | null, message: string): void {
  if (!box) return;
  box.textContent = message;
  box.classList.remove("hidden");
}

export function clearFormSuccess(box: HTMLElement | null): void {
  if (!box) return;
  box.textContent = "";
  box.classList.add("hidden");
}

/** Toggles the invalid border on a field. Call without args to clear. */
export function markField(id: string, invalid = false): void {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.toggle(FIELD_ERROR_CLASS, invalid);
}

/** Clears the invalid state of every listed field id. */
export function clearFields(ids: string[]): void {
  ids.forEach((id) => markField(id, false));
}

/** Highlights the offending fields and moves focus to the first one. */
export function focusFirstError(ids: string[]): void {
  if (ids.length === 0) return;
  const first = document.getElementById(ids[0]);
  if (first instanceof HTMLElement) first.focus();
}

export function isEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim());
}

/** Colombian mobile/landline: 10 digits. */
export function isCOPhone(value: string): boolean {
  return /^[0-9]{10}$/.test(value.trim());
}

export function isDigits(value: string): boolean {
  return /^[0-9]+$/.test(value.trim());
}

/** Accepts absolute http(s) URLs (or relative paths for local assets). */
export function isHttpUrl(value: string): boolean {
  const v = value.trim();
  if (v.startsWith("/")) return true;
  try {
    const url = new URL(v);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/** Both times present and inicio < fin. */
export function validRange(inicio: string, fin: string): boolean {
  if (!inicio || !fin) return false;
  const [ih, im] = inicio.split(":").map(Number);
  const [fh, fm] = fin.split(":").map(Number);
  if ([ih, im, fh, fm].some((n) => Number.isNaN(n))) return false;
  return ih * 60 + im < fh * 60 + fm;
}

export function isBlank(value: string): boolean {
  return value.trim().length === 0;
}

export function minChars(value: string, min: number): boolean {
  return value.trim().length >= min;
}
