import { test } from "node:test";
import assert from "node:assert/strict";
import type { FeatureFlag, FlagCondition } from "../../api/types.ts";
import { addCondition, newEditor, setMode } from "../workspace/flag-editor-state.ts";
import { firstNames, isSelectable, planBulk, sectionSelection, settingsRequest, switchOnCounts } from "./bulk-plan.ts";

const allowed = { allowed: true, reason: null };
const refused = (reason: string) => ({ allowed: false, reason });
const window: FlagCondition = { name: "Microsoft.TimeWindow", parameters: { Start: "2026-01-01T00:00:00Z" } };

function flag(name: string, over: { enabled?: boolean; conditions?: Array<FlagCondition>; changed?: boolean; isDeclared?: boolean; actions?: Partial<FeatureFlag["actions"]> } = {}): FeatureFlag {
  const enabled = over.enabled ?? false;
  return {
    name,
    isDeclared: over.isDeclared ?? true,
    declaredIn: "configuration",
    declaredTwice: false,
    section: null,
    description: null,
    tags: [],
    isPublic: false,
    state: enabled ? "everyone" : "off",
    defaultState: "off",
    settings: { enabled, conditions: over.conditions ?? [], match: "any" },
    defaultSettings: null,
    override: over.changed ? { definition: "{}", updatedBy: null, updatedByName: null, updatedUtc: "2026-01-01T00:00:00Z" } : null,
    differsFromDefault: false,
    actions: { switch: allowed, save: allowed, reset: over.changed ? allowed : refused("It already uses its default."), remove: refused("Declared."), ...over.actions },
    summary: null,
    enabled,
    audience: null,
    audienceDetail: null,
  };
}

const namesOf = (flags: Array<FeatureFlag>) => flags.map((item) => item.name);

test("only the chosen flags are planned for", () => {
  assert.deepEqual(namesOf(planBulk("on", ["A", "Gone"], [flag("A"), flag("B")]).change), ["A"]);
});

test("switching leaves alone flags that are already so", () => {
  const flags = [flag("On", { enabled: true }), flag("Off")];
  const on = planBulk("on", ["On", "Off"], flags);
  assert.deepEqual([namesOf(on.change), namesOf(on.unchanged)], [["Off"], ["On"]]);
  const off = planBulk("off", ["On", "Off"], flags);
  assert.deepEqual([namesOf(off.change), namesOf(off.unchanged)], [["On"], ["Off"]]);
});

test("a flag that can't be changed is refused with the catalog's reason, whatever its state", () => {
  const custom = flag("Custom", { enabled: true, actions: { switch: refused("It uses a filter."), save: refused("It uses a filter.") } });
  for (const change of ["on", "off", "settings"] as const) {
    assert.deepEqual(planBulk(change, ["Custom"], [custom]), { change: [], unchanged: [], refused: [{ name: "Custom", reason: "It uses a filter." }] });
  }
});

test("resetting changes flags with a setting, and leaves alone those already at their default", () => {
  const plan = planBulk("reset", ["Changed", "Default"], [flag("Changed", { changed: true }), flag("Default")]);
  assert.deepEqual([namesOf(plan.change), namesOf(plan.unchanged), plan.refused], [["Changed"], ["Default"], []]);
});

test("the settings go to every flag that can be saved, on or off", () => {
  assert.deepEqual(namesOf(planBulk("settings", ["A", "B"], [flag("A"), flag("B", { enabled: true })]).change), ["A", "B"]);
});

test("switching on counts flags that come back with conditions apart from those on for everyone", () => {
  assert.deepEqual(switchOnCounts([flag("A"), flag("B", { conditions: [window] }), flag("C")]), { everyone: 2, conditions: 1 });
});

test("choosing off switches each flag off, so it keeps its own conditions", () => {
  assert.deepEqual(settingsRequest(setMode(newEditor(), "off")), { kind: "switch", enabled: false });
  assert.deepEqual(settingsRequest(setMode(addCondition(newEditor(), "Contoso.Culture"), "off")), { kind: "switch", enabled: false });
});

test("other settings are saved to each flag as they are", () => {
  assert.deepEqual(settingsRequest(setMode(newEditor(), "everyone")), { kind: "save", settings: { enabled: true, conditions: [], match: "any" } });
  assert.deepEqual(settingsRequest(addCondition(newEditor(), "Contoso.Culture")), {
    kind: "save",
    settings: { enabled: true, conditions: [{ name: "Contoso.Culture", parameters: {} }], match: "any" },
  });
});

test("a note goes with every flag's save, and switching off has none", () => {
  assert.deepEqual(settingsRequest(setMode(newEditor(), "everyone"), "Launch day"), {
    kind: "save",
    settings: { enabled: true, conditions: [], match: "any", note: "Launch day" },
  });
  assert.deepEqual(settingsRequest(setMode(newEditor(), "off"), "Launch day"), { kind: "switch", enabled: false });
});

test("a flag can be chosen when anything can be done to it; an undeclared one can't", () => {
  assert.equal(isSelectable(flag("A")), true);
  const locked = { switch: refused("No."), save: refused("No.") };
  assert.equal(isSelectable(flag("Custom, changed here", { changed: true, actions: locked })), true);
  assert.equal(isSelectable(flag("Custom", { actions: locked })), false);
  assert.equal(isSelectable(flag("Undeclared", { isDeclared: false })), false);
});

test("a section is chosen when all of its flags are", () => {
  assert.equal(sectionSelection(["A", "B"], ["C"]), "none");
  assert.equal(sectionSelection(["A", "B"], ["A", "C"]), "some");
  assert.equal(sectionSelection(["A", "B"], ["B", "A", "C"]), "all");
  assert.equal(sectionSelection([], ["A"]), "none");
});

test("a long list of names is cut short, but never to say there is one more", () => {
  assert.deepEqual(firstNames(["A", "B", "C"], 2), { shown: ["A", "B", "C"], more: 0 });
  assert.deepEqual(firstNames(["A", "B", "C", "D"], 2), { shown: ["A", "B"], more: 2 });
});
