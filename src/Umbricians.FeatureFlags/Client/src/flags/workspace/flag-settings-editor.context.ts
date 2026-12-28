import { UmbContextBase } from "@umbraco-cms/backoffice/class-api";
import type { UmbControllerHost } from "@umbraco-cms/backoffice/controller-api";
import { UmbArrayState, UmbObjectState, UmbStringState } from "@umbraco-cms/backoffice/observable-api";
import { umbExtensionsRegistry } from "@umbraco-cms/backoffice/extension-registry";
import {
  fetchConditions,
  fetchProviderGroups,
  type ConditionMatch,
  type FeatureFlag,
  type FlagCondition,
  type ProviderGroup,
  type RegisteredCondition,
  type SaveSettings,
} from "../../api/feature-flags.resource.js";
import { addableConditions } from "../../conditions/condition-names.js";
import { FLAG_SETTINGS_EDITOR_CONTEXT } from "./flag-settings-editor.context-token.js";
import {
  addCondition,
  canSave,
  loadEditor,
  newEditor,
  removeCondition,
  saveBlocker,
  savePayload,
  setConditionParameters,
  setMatch,
  setMode,
  type FlagEditorMode,
  type FlagEditorState,
  type SaveBlocker,
} from "./flag-editor-state.js";

/**
 * The unsaved settings the settings form edits, what the form offers, and what blocks saving them. It never saves: the
 * flag's workspace and the dialog that changes several flags each do that their own way.
 */
export class FlagSettingsEditorContext extends UmbContextBase {
  #editor = new UmbObjectState<FlagEditorState | undefined>(undefined);
  /** The flag being edited as the server has it; null when the settings are for several flags. */
  readonly flag = this.#editor.asObservablePart((state): FeatureFlag | null => state?.flag ?? null);
  readonly mode = this.#editor.asObservablePart((state) => state?.mode ?? "off");
  readonly conditions = this.#editor.asObservablePart((state) => state?.conditions ?? ([] as ReadonlyArray<FlagCondition>));
  readonly match = this.#editor.asObservablePart((state): ConditionMatch => state?.match ?? "any");
  /** Whether adding the Root condition just switched the match to All. */
  readonly matchSwitchedForRoot = this.#editor.asObservablePart((state) => state?.matchSwitchedForRoot ?? false);
  readonly dirty = this.#editor.asObservablePart((state) => state?.dirty ?? false);

  #providerGroups = new UmbArrayState<ProviderGroup>([], (group) => group.id);
  readonly providerGroups = this.#providerGroups.asObservable();

  #registered = new UmbArrayState<RegisteredCondition>([], (condition) => condition.name);
  /** The conditions registered in C#, which flags can use. */
  readonly registered = this.#registered.asObservable();

  #editorNames = new UmbArrayState<string>([], (name) => name);
  /** The `meta.name` of every condition editor the backoffice has. */
  readonly editorNames = this.#editorNames.asObservable();

  #addable = new UmbArrayState<RegisteredCondition>([], (condition) => condition.name);
  /** The conditions the Add menu offers: registered, with an editor, and not yet on the flag. */
  readonly addable = this.#addable.asObservable();

  #blocker = new UmbObjectState<{ reason: SaveBlocker | null }>({ reason: null });
  /** Why the settings can't be saved, beyond what the catalog says; null when nothing blocks it. */
  readonly saveBlocker = this.#blocker.asObservablePart((blocker) => blocker.reason);

  #note = new UmbStringState("");
  /** Why the change is being made, for the history. A note alone is nothing to save. */
  readonly note = this.#note.asObservable();

  constructor(host: UmbControllerHost) {
    super(host, FLAG_SETTINGS_EDITOR_CONTEXT);
    this.observe(
      umbExtensionsRegistry.byType("umbriciansFeatureFlagsCondition"),
      (manifests) => {
        this.#editorNames.setValue(manifests.map((manifest) => manifest.meta.name));
        this.#refresh();
      },
      "umbriciansConditionEditors",
    );
  }

  /** Reads what the form offers from the server: the registered conditions and the providers' groups. */
  async loadChoices() {
    const [providerGroups, registered] = await Promise.all([
      fetchProviderGroups().catch(() => [] as Array<ProviderGroup>),
      fetchConditions().catch(() => [] as Array<RegisteredCondition>),
    ]);
    this.#providerGroups.setValue(providerGroups);
    this.#registered.setValue(registered);
    this.#refresh();
  }

  /** Starts from a flag's settings as the server has them. */
  load(flag: FeatureFlag) {
    this.#editor.setValue(loadEditor(flag));
    this.#note.setValue("");
    this.#refresh();
  }

  /** Starts settings for several flags, from none of theirs. */
  loadNew() {
    this.#editor.setValue(newEditor());
    this.#note.setValue("");
    this.#refresh();
  }

  getState() {
    return this.#editor.getValue();
  }

  /** What saving the flag sends, or undefined when it can't be saved or nothing changed. */
  payloadToSave(canManage: boolean): SaveSettings | undefined {
    const state = this.#editor.getValue();
    return state && canSave(state, canManage, this.#editorNames.getValue()) ? { ...savePayload(state), note: this.getNote() } : undefined;
  }

  /** The note, or undefined when there is none. */
  getNote(): string | undefined {
    return this.#note.getValue().trim() || undefined;
  }

  setNote(note: string) {
    this.#note.setValue(note);
  }

  setMode(mode: FlagEditorMode) {
    this.#apply((state) => setMode(state, mode));
  }

  /** Adds a condition by the name it is registered under. */
  addCondition(name: string) {
    this.#apply((state) => addCondition(state, name));
  }

  removeCondition(index: number) {
    this.#apply((state) => removeCondition(state, index));
  }

  setConditionParameters(index: number, parameters: Record<string, unknown>) {
    this.#apply((state) => setConditionParameters(state, index, parameters));
  }

  setMatch(match: ConditionMatch) {
    this.#apply((state) => setMatch(state, match));
  }

  #apply(change: (state: FlagEditorState) => FlagEditorState) {
    const state = this.#editor.getValue();
    if (state) this.#editor.setValue(change(state));
    this.#refresh();
  }

  /** Works out what the form offers and what blocks saving, from the settings and the editors that exist. */
  #refresh() {
    const state = this.#editor.getValue();
    this.#addable.setValue(state ? addableConditions(this.#registered.getValue(), this.#editorNames.getValue(), state.conditions) : []);
    this.#blocker.setValue({ reason: state ? saveBlocker(state, this.#editorNames.getValue()) : null });
  }
}
