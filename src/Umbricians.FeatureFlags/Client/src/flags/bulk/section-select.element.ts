import { customElement, html, nothing, property, state } from "@umbraco-cms/backoffice/external/lit";
import { UmbLitElement } from "@umbraco-cms/backoffice/lit-element";
import { UMB_COLLECTION_CONTEXT } from "@umbraco-cms/backoffice/collection";
import { UMB_NOTIFICATION_CONTEXT } from "@umbraco-cms/backoffice/notification";
import type { UUIBooleanInputEvent } from "@umbraco-cms/backoffice/external/uui";
import { fetchAllFlags } from "../../api/feature-flags.resource.js";
import { describeFailure } from "../../api/request-error.js";
import type { FeatureFlagsCollectionFilter } from "../collection/flags-collection.repository.js";
import type { FeatureFlagCollectionItem } from "../display.js";
import { isSelectable, sectionSelection } from "./bulk-plan.js";

/**
 * The checkbox on a section's heading, which selects every flag in the section that matches the list's filters. A
 * section can go on to another page, so when it may, the rest of its flags are read from the server.
 */
@customElement("umbricians-feature-flags-section-select")
export class SectionSelectElement extends UmbLitElement {
  /** The section's name, or null for flags in no section. */
  @property({ attribute: false }) section: string | null = null;
  /** The section's flags on this page. */
  @property({ attribute: false }) items: Array<FeatureFlagCollectionItem> = [];
  /** Whether it is the page's first section, which may have started on the page before. */
  @property({ attribute: false }) first = false;
  /** Whether it is the page's last section, which may go on to the next page. */
  @property({ attribute: false }) last = false;

  @state() private _selectable = false;
  @state() private _selection: Array<string | null> = [];
  @state() private _filter: FeatureFlagsCollectionFilter = {};
  @state() private _total = 0;
  @state() private _pageItems = 0;
  @state() private _busy = false;
  /** Every flag in the section, once read, and what they were read for. */
  @state() private _read?: { key: string; names: Array<string> };

  #collection?: typeof UMB_COLLECTION_CONTEXT.TYPE;
  #reading?: { key: string; names: Promise<Array<string>> };

  constructor() {
    super();
    this.consumeContext(UMB_COLLECTION_CONTEXT, (context) => {
      this.#collection = context;
      this.observe(context?.selection.selectable, (selectable) => (this._selectable = selectable ?? false), "umbriciansSelectable");
      this.observe(context?.selection.selection, (selection) => (this._selection = selection ?? []), "umbriciansSelection");
      this.observe(context?.filter, (filter) => (this._filter = (filter ?? {}) as FeatureFlagsCollectionFilter), "umbriciansFilter");
      this.observe(context?.totalItems, (total) => (this._total = total ?? 0), "umbriciansTotal");
      this.observe(context?.items, (items) => (this._pageItems = items?.length ?? 0), "umbriciansItems");
    });
  }

  get #here() {
    return this.items.filter(isSelectable).map((item) => item.unique);
  }

  get #query() {
    const { filter, state, show, marks, tag } = this._filter;
    return { filter, state, show, marks, tag, section: this.section ?? "" };
  }

  /** Whether some of the section's flags may be on another page. */
  get #continues() {
    const skip = this._filter.skip ?? 0;
    return (this.first && skip > 0) || (this.last && skip + this._pageItems < this._total);
  }

  /** The names of the section's flags, or undefined when it goes on to another page and they haven't been read. */
  get #names() {
    if (!this.#continues) return this.#here;
    return this._read?.key === JSON.stringify(this.#query) ? this._read.names : undefined;
  }

  override updated() {
    // Everything here is selected, but the box may only be ticked when the rest of the section is too.
    if (this._selectable && !this.#names && sectionSelection(this.#here, this._selection) === "all") {
      this.#readNames().catch(() => {});
    }
  }

  /** Reads the section's flags once for each query; a second caller waits for the read already under way. */
  #readNames(): Promise<Array<string>> {
    const query = this.#query;
    const key = JSON.stringify(query);
    if (this.#reading?.key !== key) {
      const names = fetchAllFlags(query).then((flags) => flags.filter(isSelectable).map((flag) => flag.name));
      const reading = { key, names };
      this.#reading = reading;
      names
        .then((read) => (this._read = { key, names: read }))
        .catch(() => {})
        .finally(() => {
          if (this.#reading === reading) this.#reading = undefined;
        });
    }
    return this.#reading!.names;
  }

  async #toggle(event: UUIBooleanInputEvent) {
    const select = event.target.checked;
    this._busy = true;
    try {
      const names = this.#continues ? await this.#readNames() : this.#here;
      const others = this._selection.filter((name) => name !== null && !names.includes(name)) as Array<string>;
      this.#collection?.selection.setSelection(select ? [...others, ...names] : others);
    } catch (error) {
      const notifications = await this.getContext(UMB_NOTIFICATION_CONTEXT);
      notifications?.peek("danger", {
        data: { headline: this.localize.term("umbriciansFeatureFlags_selectFailed"), message: describeFailure(error) },
      });
    } finally {
      this._busy = false;
    }
  }

  override render() {
    if (!this._selectable || this.#here.length === 0) return nothing;
    const names = this.#names;
    const chosen = sectionSelection(names ?? this.#here, this._selection);
    // Until the rest of the section is known, all of what is here is only some of it.
    const state = !names && chosen === "all" ? "some" : chosen;
    return html`<uui-checkbox
      aria-label=${this.localize.term("umbriciansFeatureFlags_selectSection", this.section ?? this.localize.term("umbriciansFeatureFlags_noSection"))}
      .checked=${state === "all"}
      .indeterminate=${state === "some"}
      ?disabled=${this._busy}
      @change=${this.#toggle}></uui-checkbox>`;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    "umbricians-feature-flags-section-select": SectionSelectElement;
  }
}
