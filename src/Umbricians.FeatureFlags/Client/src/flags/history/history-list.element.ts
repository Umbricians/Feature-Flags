import { css, customElement, html, nothing, property, repeat, state, type PropertyValues } from "@umbraco-cms/backoffice/external/lit";
import { UmbLitElement } from "@umbraco-cms/backoffice/lit-element";
import { UmbTextStyles } from "@umbraco-cms/backoffice/style";
import type { UUIPaginationEvent } from "@umbraco-cms/backoffice/external/uui";
import { fetchHistory, type FeatureFlag, type FlagChange, type FlagVersion } from "../../api/feature-flags.resource.js";
import { describeFailure } from "../../api/request-error.js";
import { stateLabel } from "../describe.js";
import { stateColor } from "../display.js";
import { editFlagPath } from "../paths.js";
import { HISTORY_PAGE_SIZE, canPutBack, changeAuthor } from "./history.js";

/** Asks for a flag to be put back to how it was before a change. */
export class PutBackEvent extends Event {
  constructor(readonly change: FlagChange) {
    super("put-back");
  }
}

/** Changes, newest first, a page at a time: one flag's when it is given the flag, otherwise every flag's. */
@customElement("umbricians-feature-flags-history-list")
export class FeatureFlagsHistoryListElement extends UmbLitElement {
  /** The flag as the server has it. The list is read again whenever it is given another, as after a save. */
  @property({ attribute: false })
  flag?: FeatureFlag;

  @property({ type: Boolean })
  canManage = false;

  @state() private _changes?: Array<FlagChange>;
  @state() private _total = 0;
  @state() private _page = 1;
  @state() private _error?: string;

  #read = 0;

  protected override willUpdate(changed: PropertyValues) {
    if (!this.hasUpdated || changed.has("flag")) this.#load(1);
  }

  async #load(page: number) {
    const read = ++this.#read;
    try {
      const result = await fetchHistory({ name: this.flag?.name, skip: (page - 1) * HISTORY_PAGE_SIZE, take: HISTORY_PAGE_SIZE });
      // A later read has been asked for since, so this one no longer matters.
      if (read !== this.#read) return;
      this._changes = result.items;
      this._total = result.total;
      this._page = page;
      this._error = undefined;
    } catch (error) {
      if (read === this.#read) this._error = describeFailure(error);
    }
  }

  override render() {
    if (this._error !== undefined) {
      return html`<uui-box headline=${this.localize.term("umbriciansFeatureFlags_historyFailed")}>${this._error}</uui-box>`;
    }
    if (!this._changes) return html`<uui-loader></uui-loader>`;
    if (this._changes.length === 0) return html`<uui-box><p class="hint">${this.localize.term("umbriciansFeatureFlags_historyEmpty")}</p></uui-box>`;
    const pages = Math.ceil(this._total / HISTORY_PAGE_SIZE);
    return html`<uui-box>
        <uui-table>
          <uui-table-head>
            <uui-table-head-cell>${this.localize.term("umbriciansFeatureFlags_historyWhen")}</uui-table-head-cell>
            ${this.flag ? nothing : html`<uui-table-head-cell>${this.localize.term("umbriciansFeatureFlags_columnFlag")}</uui-table-head-cell>`}
            <uui-table-head-cell>${this.localize.term("umbriciansFeatureFlags_historyBefore")}</uui-table-head-cell>
            <uui-table-head-cell>${this.localize.term("umbriciansFeatureFlags_historyAfter")}</uui-table-head-cell>
            <uui-table-head-cell>${this.localize.term("umbriciansFeatureFlags_historyWho")}</uui-table-head-cell>
            <uui-table-head-cell>${this.localize.term("umbriciansFeatureFlags_note")}</uui-table-head-cell>
            ${this.#offersPutBack ? html`<uui-table-head-cell></uui-table-head-cell>` : nothing}
          </uui-table-head>
          ${repeat(
            this._changes,
            (change) => change.id,
            (change) => this.#renderChange(change),
          )}
        </uui-table>
      </uui-box>
      ${pages > 1
        ? html`<uui-pagination
            .current=${this._page}
            .total=${pages}
            @change=${(event: UUIPaginationEvent) => this.#load(event.target.current)}></uui-pagination>`
        : nothing}`;
  }

  get #offersPutBack() {
    return this.flag !== undefined && this.canManage;
  }

  #renderChange(change: FlagChange) {
    return html`<uui-table-row>
      <uui-table-cell>${this.localize.date(change.changedUtc, { dateStyle: "medium", timeStyle: "short" })}</uui-table-cell>
      ${this.flag
        ? nothing
        : html`<uui-table-cell class="name">
            ${change.isDeclared ? html`<a href=${editFlagPath(change.flagName)}>${change.flagName}</a>` : change.flagName}
          </uui-table-cell>`}
      <uui-table-cell>${this.#renderVersion(change.before)}</uui-table-cell>
      <uui-table-cell>${this.#renderVersion(change.after)}</uui-table-cell>
      <uui-table-cell>${this.#author(change)}</uui-table-cell>
      <uui-table-cell class="note">${change.note}</uui-table-cell>
      ${this.#offersPutBack
        ? html`<uui-table-cell>
            ${canPutBack(change, this.flag!, this.canManage)
              ? html`<uui-button
                  compact
                  look="secondary"
                  label=${this.localize.term("umbriciansFeatureFlags_putBack")}
                  @click=${() => this.dispatchEvent(new PutBackEvent(change))}></uui-button>`
              : nothing}
          </uui-table-cell>`
        : nothing}
    </uui-table-row>`;
  }

  #renderVersion(version: FlagVersion | null | undefined) {
    if (!version) return html`<uui-tag look="placeholder">${this.localize.term("umbriciansFeatureFlags_default")}</uui-tag>`;
    const summary = version.summary && version.state === "off" ? this.localize.term("umbriciansFeatureFlags_keeps", version.summary) : version.summary;
    return html`<uui-tag color=${stateColor(version.state)} look=${version.state === "off" ? "secondary" : "primary"}>
        ${stateLabel(this.localize, version.state)}
      </uui-tag>
      ${summary ? html`<small>${summary}</small>` : nothing}`;
  }

  #author(change: FlagChange) {
    const author = changeAuthor(change);
    switch (author.kind) {
      case "user":
        return author.name;
      case "deletedUser":
        return this.localize.term("umbriciansFeatureFlags_historyDeletedUser");
      case "memberCleanup":
        return this.localize.term("umbriciansFeatureFlags_historyMemberCleanup");
      case "code":
        return author.name
          ? this.localize.term("umbriciansFeatureFlags_historyCodeFor", author.name)
          : this.localize.term("umbriciansFeatureFlags_historyCode");
    }
  }

  static override styles = [
    UmbTextStyles,
    css`
      :host {
        display: block;
      }
      uui-box {
        --uui-box-default-padding: 0;
      }
      .hint {
        margin: 0;
        padding: var(--uui-size-space-5);
        color: var(--uui-color-text-alt);
      }
      small {
        display: block;
        margin-top: var(--uui-size-space-1);
        color: var(--uui-color-text-alt);
      }
      .name,
      .note {
        overflow-wrap: anywhere;
      }
      .note {
        white-space: pre-line;
      }
      uui-pagination {
        display: flex;
        justify-content: center;
        margin-top: var(--uui-size-layout-1);
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "umbricians-feature-flags-history-list": FeatureFlagsHistoryListElement;
  }
}
