import { customElement, html, nothing, property, state } from "@umbraco-cms/backoffice/external/lit";
import { UmbLitElement } from "@umbraco-cms/backoffice/lit-element";
import { UMB_COLLECTION_CONTEXT } from "@umbraco-cms/backoffice/collection";
import type { UUIBooleanInputEvent } from "@umbraco-cms/backoffice/external/uui";
import type { FeatureFlagCollectionItem } from "../display.js";
import { isSelectable } from "./bulk-plan.js";

/** The checkbox that adds a flag to the selection; nothing for a flag, or an editor, that no change can be made by. */
@customElement("umbricians-feature-flags-select")
export class FlagSelectElement extends UmbLitElement {
  @property({ attribute: false })
  item?: FeatureFlagCollectionItem;

  @state() private _selectable = false;
  @state() private _selection: Array<string | null> = [];

  #collection?: typeof UMB_COLLECTION_CONTEXT.TYPE;

  constructor() {
    super();
    this.consumeContext(UMB_COLLECTION_CONTEXT, (context) => {
      this.#collection = context;
      this.observe(context?.selection.selectable, (selectable) => (this._selectable = selectable ?? false), "umbriciansSelectable");
      this.observe(context?.selection.selection, (selection) => (this._selection = selection ?? []), "umbriciansSelection");
    });
  }

  #toggle(event: UUIBooleanInputEvent) {
    if (!this.item) return;
    if (event.target.checked) this.#collection?.selection.select(this.item.unique);
    else this.#collection?.selection.deselect(this.item.unique);
  }

  override render() {
    const item = this.item;
    if (!item || !this._selectable || !isSelectable(item)) return nothing;
    return html`<uui-checkbox
      aria-label=${this.localize.term("umbriciansFeatureFlags_selectFlag", item.name)}
      .checked=${this._selection.includes(item.unique)}
      @change=${this.#toggle}></uui-checkbox>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "umbricians-feature-flags-select": FlagSelectElement;
  }
}
