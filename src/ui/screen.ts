/** A full-screen UI state (menu, lobby...). Only one is visible at a time. */
export interface Screen<T = unknown> {
  kind: string;
  el: HTMLElement;
  /** Update in place (no entrance replay). */
  update(o: T): void;
  /** First appearance: slap the slips in. */
  enter(): void;
  /** Called right before the screen is cleared away. */
  destroy?(): void;
}
