import { css, customElement, html, state } from "@umbraco-cms/backoffice/external/lit";
import { UmbModalBaseElement } from "@umbraco-cms/backoffice/modal";
import { UmbTextStyles } from "@umbraco-cms/backoffice/style";
import { FlagSettingsEditorContext } from "../workspace/flag-settings-editor.context.js";
import type { FlagEditorMode } from "../workspace/flag-editor-state.js";
import "../workspace/flag-settings-form.element.js";
import { settingsRequest } from "./bulk-plan.js";
import type { BulkSettingsModalData, BulkSettingsModalValue } from "./bulk-settings-modal.token.js";
import { flagNames } from "./flag-names.template.js";

/** The dialog that gives several flags the same settings, chosen in the form a single flag's editor uses. */
@customElement("umbricians-feature-flags-bulk-settings-modal")
export class BulkSettingsModalElement extends UmbModalBaseElement<BulkSettingsModalData, BulkSettingsModalValue> {
  #settings = new FlagSettingsEditorContext(this);

  @state() private _blocked = true;
  @state() private _mode: FlagEditorMode = "conditions";

  constructor() {
    super();
    this.#settings.loadNew();
    this.#settings.loadChoices();
    this.observe(this.#settings.saveBlocker, (blocker) => (this._blocked = blocker !== null), "umbriciansSaveBlocker");
    this.observe(this.#settings.mode, (mode) => (this._mode = mode), "umbriciansMode");
  }

  #submit() {
    const state = this.#settings.getState();
    if (!state || this._blocked) return;
    this.value = { request: settingsRequest(state, this.#settings.getNote()) };
    this._submitModal();
  }

  override render() {
    const names = this.data?.names ?? [];
    return html`<umb-body-layout headline=${this.localize.term("umbriciansFeatureFlags_bulkSettingsHeadline", names.length)}>
      <div class="content">
        <uui-box>
          <p>
            ${this.localize.term(
              this._mode === "off" ? "umbriciansFeatureFlags_bulkSettingsOff" : "umbriciansFeatureFlags_bulkSettingsReplace",
              this.data?.environment ?? "",
            )}
          </p>
          ${flagNames(this.localize, names)}
        </uui-box>
        <umbricians-feature-flags-settings-form></umbricians-feature-flags-settings-form>
      </div>
      <uui-button slot="actions" label=${this.localize.term("general_cancel")} @click=${() => this._rejectModal()}></uui-button>
      <uui-button
        slot="actions"
        look="primary"
        color="positive"
        label=${this.localize.term("umbriciansFeatureFlags_bulkSettingsConfirm", names.length)}
        ?disabled=${this._blocked}
        @click=${this.#submit}></uui-button>
    </umb-body-layout>`;
  }

  static override styles = [
    UmbTextStyles,
    css`
      .content {
        display: flex;
        flex-direction: column;
        gap: var(--uui-size-layout-1);
      }
      p {
        margin-top: 0;
      }
      ul {
        margin: 0;
        padding-left: var(--uui-size-space-5);
        overflow-wrap: anywhere;
      }
    `,
  ];
}

export { BulkSettingsModalElement as element };

declare global {
  interface HTMLElementTagNameMap {
    "umbricians-feature-flags-bulk-settings-modal": BulkSettingsModalElement;
  }
}
