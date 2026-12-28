import { customElement, html, nothing, state } from "@umbraco-cms/backoffice/external/lit";
import { UmbLitElement } from "@umbraco-cms/backoffice/lit-element";
import { UmbContextConsumerController } from "@umbraco-cms/backoffice/context-api";
import { UMB_WORKSPACE_EDITOR_CONTEXT } from "@umbraco-cms/backoffice/workspace";
import type { FeatureFlag } from "../../api/feature-flags.resource.js";
import { mayDo } from "../display.js";
import { flagListPath } from "../paths.js";
import { observeFlagEntityActions } from "../entity-actions.js";
import { FEATURE_FLAG_WORKSPACE_CONTEXT } from "./flag-workspace.context-token.js";

/**
 * The flag editor's frame: the flag's name, its tabs (Settings, Definition, registered as workspace views) and the
 * Save and Reset buttons, which act on the workspace's shared state whichever tab is open.
 */
@customElement("umbricians-feature-flags-editor")
export class FeatureFlagEditorElement extends UmbLitElement {
  #context?: typeof FEATURE_FLAG_WORKSPACE_CONTEXT.TYPE;
  #editorContext?: typeof UMB_WORKSPACE_EDITOR_CONTEXT.TYPE;

  @state() private _flag?: FeatureFlag;
  @state() private _loading = true;
  @state() private _notFound = false;
  @state() private _dirty = false;
  @state() private _saving = false;
  @state() private _canManage = false;
  @state() private _blocked = false;
  @state() private _hasEntityActions = false;

  constructor() {
    super();
    observeFlagEntityActions(this, (any) => (this._hasEntityActions = any));
    this.consumeContext(FEATURE_FLAG_WORKSPACE_CONTEXT, (context) => {
      this.#context = context;
      if (!context) return;
      if (this.#editorContext) context.setEditorContext(this.#editorContext);
      this.observe(context.flag, (flag) => (this._flag = flag), "umbriciansFlag");
      this.observe(context.loading, (loading) => (this._loading = loading), "umbriciansLoading");
      this.observe(context.notFound, (notFound) => (this._notFound = notFound), "umbriciansNotFound");
      this.observe(context.settings.dirty, (dirty) => (this._dirty = dirty), "umbriciansDirty");
      this.observe(context.saving, (saving) => (this._saving = saving), "umbriciansSaving");
      this.observe(context.settings.saveBlocker, (blocker) => (this._blocked = blocker !== null), "umbriciansSaveBlocker");
      this.observe(context.canManage, (canManage) => (this._canManage = canManage), "umbriciansCanManage");
    });
  }

  protected override firstUpdated() {
    // The workspace editor provides its context on its own element, below this one, so it can only be asked for from there.
    const editor = this.shadowRoot?.querySelector("umb-workspace-editor");
    if (!editor) return;
    new UmbContextConsumerController(editor, UMB_WORKSPACE_EDITOR_CONTEXT, (editorContext) => {
      this.#editorContext = editorContext;
      this.#context?.setEditorContext(editorContext);
    });
  }

  override render() {
    const flag = this._flag;
    const item = flag;
    const undo = item?.isDeclared === false ? "remove" : "reset";
    const canUndo = !!item && mayDo(item, undo, this._canManage).allowed;
    const canSave = !!item && mayDo(item, "save", this._canManage).allowed;
    return html`<umb-workspace-editor
      headline=${flag?.name ?? ""}
      .backPath=${flagListPath()}
      ?loading=${this._loading && !flag}
      ?notFound=${this._notFound}>
      <!-- The entity actions developers registered for the flag entity type; no menu when there are none. -->
      ${this._hasEntityActions ? html`<umb-workspace-entity-action-menu slot="action-menu"></umb-workspace-entity-action-menu>` : nothing}
      ${this._dirty
        ? html`<uui-tag slot="actions" color="warning" look="secondary">${this.localize.term("umbriciansFeatureFlags_unsaved")}</uui-tag>`
        : nothing}
      <uui-button
        slot="actions"
        look="secondary"
        label=${this.localize.term(undo === "remove" ? "umbriciansFeatureFlags_remove" : "umbriciansFeatureFlags_reset")}
        ?disabled=${!canUndo || this._saving}
        @click=${() => this.#context?.reset()}></uui-button>
      <uui-button
        slot="actions"
        look="primary"
        color="positive"
        label=${this.localize.term("umbriciansFeatureFlags_save")}
        .state=${this._saving ? "waiting" : undefined}
        ?disabled=${!canSave || !this._dirty || this._blocked || this._saving}
        @click=${() => this.#context?.save()}></uui-button>
    </umb-workspace-editor>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "umbricians-feature-flags-editor": FeatureFlagEditorElement;
  }
}
