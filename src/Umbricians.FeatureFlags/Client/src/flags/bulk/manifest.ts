import { FEATURE_FLAGS_BULK_SETTINGS_MODAL_ALIAS, FEATURE_FLAGS_COLLECTION_ALIAS, FEATURE_FLAG_ENTITY_TYPE, UMB_COLLECTION_CONDITION } from "../../constants.js";
import { FEATURE_FLAGS_PERMISSION_CONDITION_ALIAS, FEATURE_FLAGS_PERMISSION_MANAGE } from "../../permissions/constants.js";
import type { BulkChange } from "./bulk-plan.js";

/** One of the actions the list's selection bar offers. Without the permission there are none, so nothing can be selected. */
const action = (change: BulkChange, name: string, label: string, icon: string, weight: number): UmbExtensionManifest => ({
  type: "entityBulkAction",
  kind: "default",
  alias: `Umbricians.FeatureFlags.EntityBulkAction.${name}`,
  name: `Feature Flags Bulk ${name}`,
  weight,
  api: () => import("./bulk-change.action.js"),
  meta: { label, icon, change },
  forEntityTypes: [FEATURE_FLAG_ENTITY_TYPE],
  conditions: [
    { alias: UMB_COLLECTION_CONDITION, match: FEATURE_FLAGS_COLLECTION_ALIAS },
    { alias: FEATURE_FLAGS_PERMISSION_CONDITION_ALIAS, permission: FEATURE_FLAGS_PERMISSION_MANAGE },
  ],
} as UmbExtensionManifest);

export const manifests: Array<UmbExtensionManifest> = [
  action("on", "TurnOn", "#umbriciansFeatureFlags_turnOn", "icon-check", 400),
  action("off", "TurnOff", "#umbriciansFeatureFlags_turnOff", "icon-power", 300),
  action("settings", "Settings", "#umbriciansFeatureFlags_changeSettings", "icon-settings", 200),
  action("reset", "Reset", "#umbriciansFeatureFlags_reset", "icon-undo", 100),
  {
    type: "modal",
    alias: FEATURE_FLAGS_BULK_SETTINGS_MODAL_ALIAS,
    name: "Feature Flags Bulk Settings Modal",
    element: () => import("./bulk-settings-modal.element.js"),
  },
];
