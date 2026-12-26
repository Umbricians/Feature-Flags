import { UmbContextToken } from "@umbraco-cms/backoffice/context-api";
import type { FlagSettingsEditorContext } from "./flag-settings-editor.context.js";

/** The settings being edited, for the settings form and the conditions' editors: one flag's, or several flags' at once. */
export const FLAG_SETTINGS_EDITOR_CONTEXT = new UmbContextToken<FlagSettingsEditorContext>("UmbriciansFeatureFlagsSettingsEditorContext");
