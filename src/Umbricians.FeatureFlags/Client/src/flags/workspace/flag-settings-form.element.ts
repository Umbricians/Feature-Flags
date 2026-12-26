import { css, customElement, html, nothing, property, repeat, state } from "@umbraco-cms/backoffice/external/lit";
import { UmbLitElement } from "@umbraco-cms/backoffice/lit-element";
import { UmbTextStyles } from "@umbraco-cms/backoffice/style";
import type { UUIPopoverContainerElement, UUIRadioGroupEvent, UUITextareaEvent } from "@umbraco-cms/backoffice/external/uui";
import type { ConditionMatch, FeatureFlag, FlagCondition, RegisteredCondition } from "../../api/feature-flags.resource.js";
import { MAX_NOTE_LENGTH } from "../../api/types.js";
import { displayNameOf, hasEditor, namesMatch } from "../../conditions/condition-names.js";
import { stateLabel } from "../describe.js";
import { FLAG_SETTINGS_EDITOR_CONTEXT } from "./flag-settings-editor.context-token.js";
import type { FlagEditorMode, SaveBlocker } from "./flag-editor-state.js";

const helpTerms: Record<FlagEditorMode, string> = {
  off: "umbriciansFeatureFlags_offHelp",
  everyone: "umbriciansFeatureFlags_everyoneHelp",
  conditions: "umbriciansFeatureFlags_conditionsHelp",
};

/**
 * The form for a flag's settings: whether it is on, and under what conditions. Each condition is edited by the element
 * of the manifest whose `meta.name` matches it. It reads and changes the settings editor it is in, so one flag's
 * Settings tab and the dialog that changes several flags share it.
 */
@customElement("umbricians-feature-flags-settings-form")
export class FeatureFlagSettingsFormElement extends UmbLitElement {
  @property({ type: Boolean })
  readonly = false;

  #context?: typeof FLAG_SETTINGS_EDITOR_CONTEXT.TYPE;
  // One filter function for each condition name: the extension slot starts over whenever it is given a new one.
  #events: Array<Record<string, (event: Event) => void>> = [];
  #filters = new Map<string, (manifest: { meta: { name: string } }) => boolean>();

  @state() private _flag: FeatureFlag | null = null;
  @state() private _mode: FlagEditorMode = "off";
  @state() private _conditions: ReadonlyArray<FlagCondition> = [];
  @state() private _match: ConditionMatch = "any";
  @state() private _switchedForRoot = false;
  @state() private _registered: Array<RegisteredCondition> = [];
  @state() private _addable: Array<RegisteredCondition> = [];
  @state() private _editorNames: Array<string> = [];
  @state() private _blocker: SaveBlocker | null = null;
  @state() private _dirty = false;
  @state() private _note = "";

  constructor() {
    super();
    this.consumeContext(FLAG_SETTINGS_EDITOR_CONTEXT, (context) => {
      this.#context = context;
      if (!context) return;
      this.observe(context.flag, (flag) => (this._flag = flag), "umbriciansFlag");
      this.observe(context.mode, (mode) => (this._mode = mode), "umbriciansMode");
      this.observe(context.conditions, (conditions) => (this._conditions = conditions), "umbriciansConditions");
      this.observe(context.match, (match) => (this._match = match), "umbriciansMatch");
      this.observe(context.matchSwitchedForRoot, (switched) => (this._switchedForRoot = switched), "umbriciansMatchSwitched");
      this.observe(context.registered, (registered) => (this._registered = registered), "umbriciansRegistered");
      this.observe(context.addable, (addable) => (this._addable = addable), "umbriciansAddable");
      this.observe(context.editorNames, (names) => (this._editorNames = names), "umbriciansEditorNames");
      this.observe(context.saveBlocker, (blocker) => (this._blocker = blocker), "umbriciansSaveBlocker");
      this.observe(context.dirty, (dirty) => (this._dirty = dirty), "umbriciansDirty");
      this.observe(context.note, (note) => (this._note = note), "umbriciansNote");
    });
  }

  override render() {
    return html`<uui-box headline=${this.localize.term("umbriciansFeatureFlags_columnState")}>
        <uui-radio-group
          .value=${this._mode}
          ?disabled=${this.readonly}
          @change=${(e: UUIRadioGroupEvent) => this.#context?.setMode(e.target.value as FlagEditorMode)}>
          ${(["off", "everyone", "conditions"] as const).map(
            (mode) => html`<uui-radio value=${mode} label=${stateLabel(this.localize, mode)}></uui-radio>`,
          )}
        </uui-radio-group>
        <p class="hint state-help">${this.localize.term(helpTerms[this._mode])}</p>
      </uui-box>
      ${this._mode === "conditions" ? this.#renderConditions() : nothing}
      ${this.#takesNote ? this.#renderNote() : nothing}`;
  }

  /** One flag takes a note once there is a change to explain; several take one unless they are only switched off, which has none. */
  get #takesNote() {
    return !this.readonly && (this._flag ? this._dirty : this._mode !== "off");
  }

  #renderNote() {
    return html`<uui-box headline=${this.localize.term("umbriciansFeatureFlags_note")}>
      <uui-textarea
        label=${this.localize.term("umbriciansFeatureFlags_note")}
        placeholder=${this.localize.term("umbriciansFeatureFlags_notePlaceholder")}
        maxlength=${MAX_NOTE_LENGTH}
        rows="2"
        .value=${this._note}
        @input=${(e: UUITextareaEvent) => this.#context?.setNote(String(e.target.value))}></uui-textarea>
    </uui-box>`;
  }

  #renderConditions() {
    const conditions = this._conditions;
    const readOnly = this.readonly;
    const withoutEditor = conditions.some((condition) => !hasEditor(this._editorNames, condition.name));
    return html`${this._blocker ? html`<uui-box class="notice warning">${this.#blockerText(this._blocker)}</uui-box>` : nothing}
      ${withoutEditor && this._flag?.summary
        ? html`<p class="hint">${this.localize.term("umbriciansFeatureFlags_currently", this._flag.summary)}</p>`
        : nothing}
      ${repeat(
        conditions,
        // Two conditions may share a name, so a condition is told apart by where it is as well.
        (condition, index) => `${index}:${condition.name}`,
        (condition, index) => this.#renderCondition(condition, index, readOnly),
      )}
      ${conditions.length > 1 ? this.#renderMatch(readOnly) : nothing}
      ${readOnly ? nothing : this.#renderAdd()}`;
  }

  #renderCondition(condition: FlagCondition, index: number, readOnly: boolean) {
    const name = displayNameOf(this._registered, condition);
    return html`<uui-box headline=${name}>
      ${readOnly
        ? nothing
        : html`<uui-button
            slot="header-actions"
            compact
            look="secondary"
            label=${this.localize.term("umbriciansFeatureFlags_removeCondition", name)}
            @click=${() => this.#context?.removeCondition(index)}>
            <uui-icon name="icon-trash"></uui-icon>
          </uui-button>`}
      ${hasEditor(this._editorNames, condition.name)
        ? html`<umb-extension-slot
            type="umbriciansFeatureFlagsCondition"
            .filter=${this.#filterFor(condition.name)}
            .props=${{ value: condition.parameters, readonly: readOnly }}
            single
            .events=${this.#eventsFor(index)}></umb-extension-slot>`
        : html`<p class="warning">${this.localize.term("umbriciansFeatureFlags_noEditor")}</p>`}
    </uui-box>`;
  }

  /**
   * The slot's events for the condition at an index. The slot keeps the object it was given and only removes its
   * listeners when handed another, so each index has one object for good: a new object every render would leave the
   * old handlers listening.
   */
  #eventsFor(index: number) {
    let events = this.#events[index];
    if (!events) {
      events = {
        change: (event: Event) =>
          this.#context?.setConditionParameters(index, (event.target as unknown as { value: Record<string, unknown> }).value),
      };
      this.#events[index] = events;
    }
    return events;
  }

  #filterFor(name: string) {
    let filter = this.#filters.get(name);
    if (!filter) {
      filter = (manifest) => namesMatch(manifest.meta.name, name);
      this.#filters.set(name, filter);
    }
    return filter;
  }

  #renderMatch(readOnly: boolean) {
    return html`<uui-box headline=${this.localize.term("umbriciansFeatureFlags_match")}>
      <uui-radio-group
        .value=${this._match}
        ?disabled=${readOnly}
        @change=${(e: UUIRadioGroupEvent) => this.#context?.setMatch(e.target.value as ConditionMatch)}>
        <uui-radio value="any" label=${this.localize.term("umbriciansFeatureFlags_matchAny")}></uui-radio>
        <uui-radio value="all" label=${this.localize.term("umbriciansFeatureFlags_matchAll")}></uui-radio>
      </uui-radio-group>
      ${this._switchedForRoot ? html`<p class="hint">${this.localize.term("umbriciansFeatureFlags_matchSwitchedForRoot")}</p>` : nothing}
    </uui-box>`;
  }

  #renderAdd() {
    const add = (name: string, e: Event) => {
      (e.target as HTMLElement).closest<UUIPopoverContainerElement>("uui-popover-container")?.hidePopover();
      this.#context?.addCondition(name);
    };
    return html`<div>
      <uui-button
        look="placeholder"
        popovertarget="add-condition"
        label=${this.localize.term("umbriciansFeatureFlags_addCondition")}></uui-button>
      <uui-popover-container id="add-condition" placement="top-start">
        <umb-popover-layout>
          ${this._addable.length === 0
            ? html`<p class="hint menu-empty">${this.localize.term("umbriciansFeatureFlags_noMoreConditions")}</p>`
            : this._addable.map(
                (condition) => html`<uui-menu-item label=${condition.displayName} @click=${(e: Event) => add(condition.name, e)}></uui-menu-item>`,
              )}
        </umb-popover-layout>
      </uui-popover-container>
    </div>`;
  }

  #blockerText(blocker: SaveBlocker) {
    switch (blocker.kind) {
      case "noEditor":
        return this.localize.term("umbriciansFeatureFlags_cannotSaveNoEditor", blocker.names.join(", "));
      case "nobody":
        return this.localize.term("umbriciansFeatureFlags_cannotSaveNobody");
      case "noSites":
        return this.localize.term("umbriciansFeatureFlags_cannotSaveNoSites");
      case "timeWindow":
        return this.localize.term(
          blocker.problem === "neither"
            ? "umbriciansFeatureFlags_cannotSaveWindowNeither"
            : blocker.problem === "startNotBeforeEnd"
              ? "umbriciansFeatureFlags_cannotSaveWindowOrder"
              : "umbriciansFeatureFlags_cannotSaveWindowUnreadable",
        );
      default:
        return this.localize.term("umbriciansFeatureFlags_cannotSaveNoConditions");
    }
  }

  static override styles = [
    UmbTextStyles,
    css`
      :host {
        display: flex;
        flex-direction: column;
        gap: var(--uui-size-layout-1);
      }
      uui-radio-group {
        display: flex;
        flex-direction: column;
        gap: var(--uui-size-space-2);
      }
      uui-textarea {
        width: 100%;
      }
      .hint {
        color: var(--uui-color-text-alt);
      }
      .state-help {
        margin-bottom: 0;
      }
      .menu-empty {
        margin: var(--uui-size-space-4);
      }
      .warning {
        color: var(--uui-color-warning-standalone);
        margin-bottom: 0;
      }
      .notice {
        --uui-box-default-padding: var(--uui-size-space-4);
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "umbricians-feature-flags-settings-form": FeatureFlagSettingsFormElement;
  }
}
