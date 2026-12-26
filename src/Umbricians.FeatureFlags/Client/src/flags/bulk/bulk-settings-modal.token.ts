import { UmbModalToken } from "@umbraco-cms/backoffice/modal";
import { FEATURE_FLAGS_BULK_SETTINGS_MODAL_ALIAS } from "../../constants.js";
import type { BulkRequest } from "./bulk-plan.js";

export interface BulkSettingsModalData {
  /** The flags the settings are for. */
  names: Array<string>;
  environment: string;
}

export interface BulkSettingsModalValue {
  request: BulkRequest;
}

/** Chooses settings to give several flags at once. */
export const FEATURE_FLAGS_BULK_SETTINGS_MODAL = new UmbModalToken<BulkSettingsModalData, BulkSettingsModalValue>(
  FEATURE_FLAGS_BULK_SETTINGS_MODAL_ALIAS,
  { modal: { type: "sidebar", size: "medium" } },
);
