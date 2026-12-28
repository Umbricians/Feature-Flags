import { css, customElement, html } from "@umbraco-cms/backoffice/external/lit";
import { UmbLitElement } from "@umbraco-cms/backoffice/lit-element";
import { UmbTextStyles } from "@umbraco-cms/backoffice/style";
import "../history/history-list.element.js";

/** The History tab beside the flag list: every change made to a flag on this site. */
@customElement("umbricians-feature-flags-history-root-view")
export class FeatureFlagsHistoryRootViewElement extends UmbLitElement {
  override render() {
    return html`<p>${this.localize.term("umbriciansFeatureFlags_historyIntro")}</p>
      <umbricians-feature-flags-history-list></umbricians-feature-flags-history-list>`;
  }

  static override styles = [
    UmbTextStyles,
    css`
      :host {
        display: block;
        padding: var(--uui-size-layout-1);
      }
      p {
        margin-top: 0;
        color: var(--uui-color-text-alt);
      }
    `,
  ];
}

export { FeatureFlagsHistoryRootViewElement as element };

declare global {
  interface HTMLElementTagNameMap {
    "umbricians-feature-flags-history-root-view": FeatureFlagsHistoryRootViewElement;
  }
}
