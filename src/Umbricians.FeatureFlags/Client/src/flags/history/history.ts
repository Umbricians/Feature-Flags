// What the history shows and offers. No backoffice imports, so Node can test it.
import type { FeatureFlag, FlagChange } from "../../api/types.js";

/** Changes per page. */
export const HISTORY_PAGE_SIZE = 25;

/** Who or what to credit a change to: a user by name, one who has been deleted, code (for a user or not), or member clean-up. */
export type ChangeAuthor =
  | { kind: "user"; name: string }
  | { kind: "deletedUser" }
  | { kind: "code"; name: string | null }
  | { kind: "memberCleanup" };

export function changeAuthor(change: Pick<FlagChange, "cause" | "changedByName">): ChangeAuthor {
  const name = change.changedByName ?? null;
  switch (change.cause) {
    case "memberCleanup":
      return { kind: "memberCleanup" };
    case "code":
      return { kind: "code", name };
    default:
      return name ? { kind: "user", name } : { kind: "deletedUser" };
  }
}

/**
 * Whether the flag can be put back to how it was before a change: to its default when it had no setting then, otherwise
 * to settings the backoffice can save. The server still checks them, since a condition may have gone since.
 */
export function canPutBack(change: Pick<FlagChange, "before">, flag: Pick<FeatureFlag, "isDeclared" | "actions">, canManage: boolean): boolean {
  if (!canManage || !flag.isDeclared) return false;
  return change.before ? change.before.settings !== null && flag.actions.save.allowed : flag.actions.reset.allowed;
}
