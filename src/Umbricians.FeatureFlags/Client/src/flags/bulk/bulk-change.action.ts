import { html } from "@umbraco-cms/backoffice/external/lit";
import { UMB_COLLECTION_CONTEXT } from "@umbraco-cms/backoffice/collection";
import { UmbEntityBulkActionBase, UmbEntityBulkActionProgressController } from "@umbraco-cms/backoffice/entity-bulk-action";
import { UmbLocalizationController } from "@umbraco-cms/backoffice/localization-api";
import { umbConfirmModal, umbOpenModal } from "@umbraco-cms/backoffice/modal";
import { UMB_NOTIFICATION_CONTEXT } from "@umbraco-cms/backoffice/notification";
import type { MetaEntityBulkActionDefaultKind } from "@umbraco-cms/backoffice/extension-registry";
import { fetchAllFlags, resetFlag, saveFlag, setFlagEnabled } from "../../api/feature-flags.resource.js";
import { describeFailure } from "../../api/request-error.js";
import { FEATURE_FLAGS_SUMMARY_CONTEXT } from "../summary.context.js";
import { planBulk, switchOnCounts, type BulkChange, type BulkPlan, type BulkRequest } from "./bulk-plan.js";
import { FEATURE_FLAGS_BULK_SETTINGS_MODAL } from "./bulk-settings-modal.token.js";
import { flagNames } from "./flag-names.template.js";

export interface MetaBulkChange extends MetaEntityBulkActionDefaultKind {
  change: BulkChange;
}

/** Thrown to keep the selection: Umbraco clears it after an action unless the action throws, and logs only an Error. */
const KEEP_SELECTION = "Feature Flags: nothing was changed";

/**
 * Changes every selected flag, one at a time through the same calls as changing one, so the same rules and
 * notifications apply to each. A flag that can't be changed is skipped, and named afterwards with the reason.
 */
export class BulkChangeAction extends UmbEntityBulkActionBase<MetaBulkChange> {
  #localize = new UmbLocalizationController(this);
  #busy = false;

  override async execute() {
    // The bar's button stays enabled while its action runs.
    if (this.#busy) throw KEEP_SELECTION;
    this.#busy = true;
    try {
      await this.#run(this.args.meta.change);
    } finally {
      this.#busy = false;
    }
  }

  async #run(change: BulkChange) {
    const summary = await this.getContext(FEATURE_FLAGS_SUMMARY_CONTEXT);
    const environment = summary?.getEnvironment() ?? "";
    let plan: BulkPlan;
    try {
      // The selection holds names, some from other pages, so read the flags as they are now.
      plan = planBulk(change, this.selection, await fetchAllFlags({}));
    } catch (error) {
      await this.#notify("danger", describeFailure(error));
      throw KEEP_SELECTION;
    }

    if (plan.change.length === 0) {
      await this.#notify(plan.refused.length ? "warning" : "default", this.#localize.term("umbriciansFeatureFlags_bulkNothing"), plan.refused);
      throw KEEP_SELECTION;
    }

    const request = await this.#ask(change, plan, environment);
    const failed = [...plan.refused];
    const { succeeded, cancelled } = await new UmbEntityBulkActionProgressController(this).runWithProgress({
      headline: this.#localize.term("umbriciansFeatureFlags_bulkProgress"),
      uniques: plan.change.map((flag) => flag.name),
      process: async (name) => {
        try {
          await send(name, request);
          return {};
        } catch (error) {
          failed.push({ name, reason: describeFailure(error) });
          return { error };
        }
      },
    });

    (await this.getContext(UMB_COLLECTION_CONTEXT))?.loadCollection();
    summary?.load();
    await this.#notify(
      failed.length || cancelled ? "warning" : "positive",
      this.#localize.term(
        cancelled ? "umbriciansFeatureFlags_bulkStopped" : "umbriciansFeatureFlags_bulkDone",
        succeeded,
        environment,
        plan.change.length,
      ),
      failed,
    );
  }

  /** Asks before changing anything, except for switching off: as with one flag, stopping broken features is one click. */
  async #ask(change: BulkChange, plan: BulkPlan, environment: string): Promise<BulkRequest> {
    const names = plan.change.map((flag) => flag.name);
    switch (change) {
      case "off":
        return { kind: "switch", enabled: false };
      case "on": {
        const { everyone, conditions } = switchOnCounts(plan.change);
        await umbConfirmModal(this, {
          headline: this.#localize.term("umbriciansFeatureFlags_bulkOnHeadline", names.length),
          content: html`<p>${this.#localize.term("umbriciansFeatureFlags_bulkOnMessage", everyone, conditions, environment)}</p>
            ${flagNames(this.#localize, names)}`,
          color: "positive",
          confirmLabel: this.#localize.term("umbriciansFeatureFlags_turnOn"),
        });
        return { kind: "switch", enabled: true };
      }
      case "reset":
        await umbConfirmModal(this, {
          headline: this.#localize.term("umbriciansFeatureFlags_bulkResetHeadline", names.length),
          content: html`<p>${this.#localize.term("umbriciansFeatureFlags_bulkResetMessage", environment)}</p>
            ${flagNames(this.#localize, names)}`,
          color: "warning",
          confirmLabel: this.#localize.term("umbriciansFeatureFlags_reset"),
        });
        return { kind: "reset" };
      case "settings":
        return (await umbOpenModal(this, FEATURE_FLAGS_BULK_SETTINGS_MODAL, { data: { names, environment } })).request;
    }
  }

  /** Says what happened. A flag that wasn't changed is listed with the reason, and the message then stays until closed. */
  async #notify(color: "default" | "positive" | "warning" | "danger", message: string, failed: BulkPlan["refused"] = []) {
    const notifications = await this.getContext(UMB_NOTIFICATION_CONTEXT);
    if (failed.length === 0) {
      notifications?.peek(color, { data: { message } });
      return;
    }
    notifications?.stay(color, {
      data: {
        headline: this.#localize.term("umbriciansFeatureFlags_bulkFailed", failed.length),
        message,
        structuredList: Object.fromEntries(failed.map(({ name, reason }) => [name, [reason]])),
      },
    });
  }
}

function send(name: string, request: BulkRequest): Promise<unknown> {
  switch (request.kind) {
    case "switch":
      return setFlagEnabled(name, request.enabled);
    case "save":
      return saveFlag(name, request.settings);
    case "reset":
      return resetFlag(name);
  }
}

export { BulkChangeAction as api };
