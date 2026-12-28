import { css, customElement, html, nothing, state } from "@umbraco-cms/backoffice/external/lit";
import { UmbLitElement } from "@umbraco-cms/backoffice/lit-element";
import { UmbTextStyles } from "@umbraco-cms/backoffice/style";
import type { FeatureFlag } from "../../../api/feature-flags.resource.js";
import { mayDo } from "../../display.js";
import { changedText, stateLabel } from "../../describe.js";
import { FEATURE_FLAG_WORKSPACE_CONTEXT } from "../flag-workspace.context-token.js";
import { isCustom } from "../flag-editor-state.js";
import "../flag-settings-form.element.js";

/**
 * The flag editor's Settings tab: the form for the flag's settings, and what is known about the flag beside it. Flags the
 * backoffice can't edit are shown read-only with the reason.
 */
@customElement("umbricians-feature-flags-settings-view")
export class FeatureFlagSettingsViewElement extends UmbLitElement {
  @state() private _flag?: FeatureFlag;
  @state() private _canManage = false;

  constructor() {
    super();
    this.consumeContext(FEATURE_FLAG_WORKSPACE_CONTEXT, (context) => {
      if (!context) return;
      this.observe(context.flag, (flag) => (this._flag = flag), "umbriciansFlag");
      this.observe(context.canManage, (canManage) => (this._canManage = canManage), "umbriciansCanManage");
    });
  }

  override render() {
    const flag = this._flag;
    if (!flag) return nothing;
    const save = mayDo(flag, "save", this._canManage);
    return html`<div class="layout">
      <div class="main">
        ${!save.allowed
          ? html`<uui-box class="notice" headline=${this.localize.term("umbriciansFeatureFlags_readOnlyFlag")}>
              ${save.reason ?? this.localize.term("umbriciansFeatureFlags_needManage")}
            </uui-box>`
          : nothing}
        ${isCustom(flag)
          ? nothing
          : html`<umbricians-feature-flags-settings-form ?readonly=${!save.allowed}></umbricians-feature-flags-settings-form>`}
      </div>
      <div class="side">${this.#renderInfo(flag)}</div>
    </div>`;
  }

  #renderInfo(flag: FeatureFlag) {
    const item = flag;
    const declaredIn = this.localize.term(
      item.declaredIn === "code"
        ? "umbriciansFeatureFlags_declaredInCode"
        : item.declaredIn === "configuration"
          ? "umbriciansFeatureFlags_declaredInConfiguration"
          : "umbriciansFeatureFlags_declaredInFlagSource",
    );
    return html`<uui-box headline=${this.localize.term("umbriciansFeatureFlags_info")}>
      ${item.description ? html`<p>${item.description}</p>` : nothing}
      <dl>
        <dt>${this.localize.term("umbriciansFeatureFlags_default")}</dt>
        <dd>${stateLabel(this.localize, flag.defaultState)}</dd>
        <dt>${this.localize.term("umbriciansFeatureFlags_declaredIn")}</dt>
        <dd>${declaredIn}</dd>
        ${item.section ? html`<dt>${this.localize.term("umbriciansFeatureFlags_section")}</dt><dd>${item.section}</dd>` : nothing}
        <dt>${this.localize.term("umbriciansFeatureFlags_columnChanged")}</dt>
        <dd>${changedText(this.localize, item)}</dd>
      </dl>
      ${item.tags.length ? html`<div class="tags">${item.tags.map((tag) => html`<uui-tag look="placeholder">${tag}</uui-tag>`)}</div>` : nothing}
      ${item.differsFromDefault ? html`<p class="warning">${this.localize.term("umbriciansFeatureFlags_differsHelp")}</p>` : nothing}
      ${item.declaredTwice ? html`<p class="warning">${this.localize.term("umbriciansFeatureFlags_declaredTwiceHelp")}</p>` : nothing}
    </uui-box>`;
  }

  static override styles = [
    UmbTextStyles,
    css`
      .layout {
        display: flex;
        flex-wrap: wrap;
        gap: var(--uui-size-layout-1);
        padding: var(--uui-size-layout-1);
        align-items: flex-start;
      }
      .main {
        flex: 999 1 520px;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: var(--uui-size-layout-1);
      }
      .side {
        flex: 1 1 280px;
        max-width: 400px;
      }
      small,
      .hint {
        color: var(--uui-color-text-alt);
      }
      dl {
        display: grid;
        grid-template-columns: auto 1fr;
        gap: var(--uui-size-space-2) var(--uui-size-space-4);
        margin: 0;
      }
      dt {
        color: var(--uui-color-text-alt);
      }
      dd {
        margin: 0;
      }
      .tags {
        display: flex;
        flex-wrap: wrap;
        gap: var(--uui-size-space-1);
        margin-top: var(--uui-size-space-4);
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

export { FeatureFlagSettingsViewElement as element };

declare global {
  interface HTMLElementTagNameMap {
    "umbricians-feature-flags-settings-view": FeatureFlagSettingsViewElement;
  }
}
