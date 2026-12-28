import { css, customElement, html, nothing, state } from "@umbraco-cms/backoffice/external/lit";
import { UmbLitElement } from "@umbraco-cms/backoffice/lit-element";
import { UmbTextStyles } from "@umbraco-cms/backoffice/style";
import type { FeatureFlag } from "../../../api/feature-flags.resource.js";
import type { PutBackEvent } from "../../history/history-list.element.js";
import "../../history/history-list.element.js";
import { FEATURE_FLAG_WORKSPACE_CONTEXT } from "../flag-workspace.context-token.js";

/** The flag editor's History tab: every change made to the flag on this site, each of which can be put back. */
@customElement("umbricians-feature-flags-history-view")
export class FeatureFlagHistoryViewElement extends UmbLitElement {
  #context?: typeof FEATURE_FLAG_WORKSPACE_CONTEXT.TYPE;

  @state() private _flag?: FeatureFlag;
  @state() private _canManage = false;

  constructor() {
    super();
    this.consumeContext(FEATURE_FLAG_WORKSPACE_CONTEXT, (context) => {
      this.#context = context;
      if (!context) return;
      this.observe(context.flag, (flag) => (this._flag = flag), "umbriciansFlag");
      this.observe(context.canManage, (canManage) => (this._canManage = canManage), "umbriciansCanManage");
    });
  }

  override render() {
    if (!this._flag) return nothing;
    return html`<umbricians-feature-flags-history-list
      .flag=${this._flag}
      .canManage=${this._canManage}
      @put-back=${(event: PutBackEvent) => this.#context?.putBack(event.change)}></umbricians-feature-flags-history-list>`;
  }

  static override styles = [
    UmbTextStyles,
    css`
      :host {
        display: block;
        padding: var(--uui-size-layout-1);
      }
    `,
  ];
}

export { FeatureFlagHistoryViewElement as element };

declare global {
  interface HTMLElementTagNameMap {
    "umbricians-feature-flags-history-view": FeatureFlagHistoryViewElement;
  }
}
