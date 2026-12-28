import { html, nothing } from "@umbraco-cms/backoffice/external/lit";
import type { UmbLocalizationController } from "@umbraco-cms/backoffice/localization-api";
import { firstNames } from "./bulk-plan.js";

/** The flags a change is about, as a list, cut short when there are many. */
export function flagNames(localize: UmbLocalizationController, names: ReadonlyArray<string>) {
  const { shown, more } = firstNames(names);
  return html`<ul>
    ${shown.map((name) => html`<li>${name}</li>`)}
    ${more ? html`<li>${localize.term("umbriciansFeatureFlags_bulkMore", more)}</li>` : nothing}
  </ul>`;
}
