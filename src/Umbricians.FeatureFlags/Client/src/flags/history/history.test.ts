import { test } from "node:test";
import assert from "node:assert/strict";
import type { FeatureFlag, FlagVersion } from "../../api/types.ts";
import { canPutBack, changeAuthor } from "./history.ts";

const allowed = { allowed: true, reason: null };
const refused = { allowed: false, reason: "No." };
const flag = (actions: Partial<FeatureFlag["actions"]> = {}, isDeclared = true) => ({
  isDeclared,
  actions: { switch: allowed, save: allowed, reset: allowed, remove: refused, ...actions },
});
const version: FlagVersion = { state: "everyone", summary: null, settings: { enabled: true, conditions: [], match: "any" }, canPutBack: true, definition: "{}" };

test("a change is credited to the user, to code or to member clean-up", () => {
  assert.deepEqual(changeAuthor({ cause: "editor", changedByName: "Ada" }), { kind: "user", name: "Ada" });
  assert.deepEqual(changeAuthor({ cause: "editor", changedByName: null }), { kind: "deletedUser" });
  assert.deepEqual(changeAuthor({ cause: "code", changedByName: null }), { kind: "code", name: null });
  assert.deepEqual(changeAuthor({ cause: "code", changedByName: "Ada" }), { kind: "code", name: "Ada" });
  assert.deepEqual(changeAuthor({ cause: "memberCleanup", changedByName: null }), { kind: "memberCleanup" });
});

test("a flag can be put back to settings it can be saved with", () => {
  assert.equal(canPutBack({ before: version }, flag(), true), true);
  assert.equal(canPutBack({ before: version }, flag({ save: refused }), true), false);
  assert.equal(canPutBack({ before: { ...version, state: "custom", settings: null, canPutBack: false } }, flag(), true), false);
});

test("a flag can't be put back to settings the server says a save would refuse", () => {
  assert.equal(canPutBack({ before: { ...version, state: "off", canPutBack: false } }, flag(), true), false);
});

test("a flag can be put back to its default while it has a setting to remove", () => {
  assert.equal(canPutBack({ before: null }, flag(), true), true);
  assert.equal(canPutBack({ before: null }, flag({ reset: refused }), true), false);
});

test("nothing can be put back without the permission, or on a flag nobody declares", () => {
  assert.equal(canPutBack({ before: version }, flag(), false), false);
  assert.equal(canPutBack({ before: version }, flag({}, false), true), false);
});
