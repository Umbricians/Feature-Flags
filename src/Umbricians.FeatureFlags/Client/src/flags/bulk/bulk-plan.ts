// What a change to several flags does to each of them. No backoffice imports, so Node can test it.
import type { FeatureFlag, SaveSettings } from "../../api/types.js";
import type { FlagEditorState } from "../workspace/flag-editor-state.js";
import { savePayload } from "../workspace/flag-editor-state.js";
import { conditionsOnSwitchOn, type FlagActionName } from "../display.js";

/** Switch on or off keeping each flag's conditions, give them all the same settings, or reset them to their defaults. */
export type BulkChange = "on" | "off" | "settings" | "reset";

export interface BulkPlan {
  /** The flags the change would change. */
  change: Array<FeatureFlag>;
  /** Flags already as the change would leave them, which are left alone so they don't gain a setting for nothing. */
  unchanged: Array<FeatureFlag>;
  /** Flags the catalog doesn't let the change be made to, and why. */
  refused: Array<{ name: string; reason: string }>;
}

/** What the server is asked to do to each flag. */
export type BulkRequest = { kind: "switch"; enabled: boolean } | { kind: "save"; settings: SaveSettings } | { kind: "reset" };

const actions: Record<BulkChange, FlagActionName> = { on: "switch", off: "switch", settings: "save", reset: "reset" };

/** Sorts the chosen flags into those to change, those already so, and those that can't be. A flag that has gone is left out. */
export function planBulk(change: BulkChange, names: ReadonlyArray<string>, flags: ReadonlyArray<FeatureFlag>): BulkPlan {
  const chosen = new Set(names);
  const plan: BulkPlan = { change: [], unchanged: [], refused: [] };
  for (const flag of flags) {
    if (!chosen.has(flag.name)) continue;
    const action = flag.actions[actions[change]];
    // A flag with nothing saved is already at its default, which the catalog words as a refusal.
    if (change === "reset" && flag.override === null) plan.unchanged.push(flag);
    else if (!action.allowed) plan.refused.push({ name: flag.name, reason: action.reason ?? "" });
    else if ((change === "on" && flag.enabled) || (change === "off" && !flag.enabled)) plan.unchanged.push(flag);
    else plan.change.push(flag);
  }
  return plan;
}

/** How many of the flags come on for everyone, and how many only when conditions they kept hold. */
export function switchOnCounts(flags: ReadonlyArray<FeatureFlag>): { everyone: number; conditions: number } {
  const conditions = flags.filter((flag) => conditionsOnSwitchOn(flag) !== null).length;
  return { everyone: flags.length - conditions, conditions };
}

/**
 * What the settings chosen for several flags ask of each. Off is a switch, not a save: the settings start from no
 * conditions, so saving them would throw away the conditions each flag keeps while it is off.
 */
export function settingsRequest(state: FlagEditorState, note?: string): BulkRequest {
  return state.mode === "off" ? { kind: "switch", enabled: false } : { kind: "save", settings: { ...savePayload(state), ...(note ? { note } : {}) } };
}

/** Whether a flag can be chosen for a change to several: it is declared, and something can be done to it. */
export function isSelectable(flag: Pick<FeatureFlag, "isDeclared" | "actions">): boolean {
  return flag.isDeclared && (flag.actions.switch.allowed || flag.actions.save.allowed || flag.actions.reset.allowed);
}

/** Whether none, some or all of a section's flags are chosen. */
export function sectionSelection(names: ReadonlyArray<string>, selected: ReadonlyArray<string | null>): "none" | "some" | "all" {
  const chosen = new Set(selected);
  const count = names.filter((name) => chosen.has(name)).length;
  return count === 0 ? "none" : count === names.length ? "all" : "some";
}

/** The first few names, and how many more there are, so a dialog about many flags stays short. */
export function firstNames(names: ReadonlyArray<string>, most = 10): { shown: Array<string>; more: number } {
  // One more name takes no more room than saying "and 1 more".
  return names.length <= most + 1 ? { shown: [...names], more: 0 } : { shown: names.slice(0, most), more: names.length - most };
}
