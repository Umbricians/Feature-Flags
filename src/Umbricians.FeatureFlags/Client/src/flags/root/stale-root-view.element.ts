import { css, customElement, html, nothing, repeat, state } from "@umbraco-cms/backoffice/external/lit";
import { UmbLitElement } from "@umbraco-cms/backoffice/lit-element";
import { UmbTextStyles } from "@umbraco-cms/backoffice/style";
import type { UUIPaginationEvent, UUISelectEvent } from "@umbraco-cms/backoffice/external/uui";
import { FEATURE_FLAGS_PAGE_SIZE } from "../../constants.js";
import { fetchStaleFlags, type FeatureFlag } from "../../api/feature-flags.resource.js";
import { describeFailure } from "../../api/request-error.js";
import { stateLabel } from "../describe.js";
import { stateColor } from "../display.js";
import { editFlagPath } from "../paths.js";

const PERIODS = [30, 90, 180, 365];

/** The Stale tab beside the flag list: flags that may have done their job, longest unchanged first. */
@customElement("umbricians-feature-flags-stale-root-view")
export class FeatureFlagsStaleRootViewElement extends UmbLitElement {
  @state() private _days = 90;
  @state() private _flags?: Array<FeatureFlag>;
  @state() private _total = 0;
  @state() private _page = 1;
  @state() private _error?: string;

  #read = 0;

  override connectedCallback() {
    super.connectedCallback();
    this.#load(1);
  }

  async #load(page: number) {
    const read = ++this.#read;
    try {
      const result = await fetchStaleFlags({
        days: this._days,
        skip: (page - 1) * FEATURE_FLAGS_PAGE_SIZE,
        take: FEATURE_FLAGS_PAGE_SIZE,
      });
      // A later read has been asked for since, so this one no longer matters.
      if (read !== this.#read) return;
      this._flags = result.items;
      this._total = result.total;
      this._page = page;
      this._error = undefined;
    } catch (error) {
      if (read === this.#read) this._error = describeFailure(error);
    }
  }

  #onPeriod(event: UUISelectEvent) {
    this._days = Number(event.target.value);
    this.#load(1);
  }

  override render() {
    return html`<p>${this.localize.term("umbriciansFeatureFlags_staleIntro")}</p>
      <div class="period">
        <span>${this.localize.term("umbriciansFeatureFlags_staleUnchangedFor")}</span>
        <uui-select
          label=${this.localize.term("umbriciansFeatureFlags_staleUnchangedFor")}
          .options=${PERIODS.map((days) => ({
            name: this.localize.term("umbriciansFeatureFlags_staleDays", days),
            value: String(days),
            selected: days === this._days,
          }))}
          @change=${this.#onPeriod}></uui-select>
      </div>
      ${this.#renderFlags()}`;
  }

  #renderFlags() {
    if (this._error !== undefined) {
      return html`<uui-box headline=${this.localize.term("umbriciansFeatureFlags_staleFailed")}>${this._error}</uui-box>`;
    }
    if (!this._flags) return html`<uui-loader></uui-loader>`;
    if (this._flags.length === 0) return html`<uui-box>${this.localize.term("umbriciansFeatureFlags_staleEmpty")}</uui-box>`;
    const pages = Math.ceil(this._total / FEATURE_FLAGS_PAGE_SIZE);
    return html`<uui-box class="table">
        <uui-table>
          <uui-table-head>
            <uui-table-head-cell>${this.localize.term("umbriciansFeatureFlags_columnFlag")}</uui-table-head-cell>
            <uui-table-head-cell>${this.localize.term("umbriciansFeatureFlags_columnState")}</uui-table-head-cell>
            <uui-table-head-cell>${this.localize.term("umbriciansFeatureFlags_staleSince")}</uui-table-head-cell>
            <uui-table-head-cell>${this.localize.term("umbriciansFeatureFlags_staleSuggestion")}</uui-table-head-cell>
          </uui-table-head>
          ${repeat(
            this._flags,
            (flag) => flag.name,
            (flag) => this.#renderFlag(flag),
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

  #renderFlag(flag: FeatureFlag) {
    return html`<uui-table-row>
      <uui-table-cell class="name"><a href=${editFlagPath(flag.name)}>${flag.name}</a></uui-table-cell>
      <uui-table-cell>
        <uui-tag color=${stateColor(flag.state)} look=${flag.state === "off" ? "secondary" : "primary"}>${stateLabel(this.localize, flag.state)}</uui-tag>
      </uui-table-cell>
      <uui-table-cell>
        ${flag.override
          ? this.localize.date(flag.override.updatedUtc, { dateStyle: "medium" })
          : this.localize.term("umbriciansFeatureFlags_staleNeverChanged")}
      </uui-table-cell>
      <uui-table-cell>${this.#suggestion(flag)}</uui-table-cell>
    </uui-table-row>`;
  }

  #suggestion(flag: FeatureFlag) {
    switch (flag.state) {
      case "everyone":
        return this.localize.term("umbriciansFeatureFlags_staleRemoveFlag");
      case "off":
        return this.localize.term("umbriciansFeatureFlags_staleRemoveFeature");
      default:
        return this.localize.term("umbriciansFeatureFlags_staleReview");
    }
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
      .period {
        display: flex;
        align-items: center;
        gap: var(--uui-size-space-3);
        margin-bottom: var(--uui-size-space-5);
      }
      .table {
        --uui-box-default-padding: 0;
      }
      .name {
        overflow-wrap: anywhere;
      }
      uui-pagination {
        display: flex;
        justify-content: center;
        margin-top: var(--uui-size-layout-1);
      }
    `,
  ];
}

export { FeatureFlagsStaleRootViewElement as element };

declare global {
  interface HTMLElementTagNameMap {
    "umbricians-feature-flags-stale-root-view": FeatureFlagsStaleRootViewElement;
  }
}
