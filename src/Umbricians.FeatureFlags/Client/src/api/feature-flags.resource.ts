import { umbHttpClient } from "@umbraco-cms/backoffice/http-client";
import { flagsQueryString } from "./query-string.js";
import { FeatureFlagsRequestError, readProblem } from "./request-error.js";
import type {
  FeatureFlag,
  FeatureFlagSummary,
  FlagChange,
  FlagQuery,
  PagedResult,
  ProviderGroup,
  RegisteredCondition,
  SiteRoot,
  SaveSettings,
} from "./types.js";

export type * from "./types.js";
export { flagsQueryString };

const BASE_URL = "/umbraco/umbriciansfeatureflags/api/v1/";

/**
 * Calls the Feature Flags API through the backoffice's own HTTP client, so requests carry the user's session and an
 * expired access token is refreshed and the request retried, exactly as for core calls.
 */
async function request<T>(method: "GET" | "PUT" | "DELETE", path: string, body?: unknown): Promise<T> {
  const { data, error, response } = await umbHttpClient.request({
    method,
    url: BASE_URL + path,
    // Tells the client to apply the backoffice authentication to this call.
    security: [{ type: "http", scheme: "bearer" }],
    // Return the error body rather than throwing it as it is, so every failure becomes a FeatureFlagsRequestError.
    throwOnError: false,
    ...(body === undefined ? {} : { body }),
  });

  if (error !== undefined || !response?.ok) {
    const { detail, problems } = readProblem(error);
    throw new FeatureFlagsRequestError(response?.status, detail, problems);
  }
  return data as T;
}

/** Flag names go in the query string, never the path: they may hold dots, slashes and spaces. */
const nameQuery = (name: string) => `name=${encodeURIComponent(name)}`;

export const fetchFlags = (query: FlagQuery) =>
  request<PagedResult<FeatureFlag>>("GET", `flags?${flagsQueryString(query)}`);

/** The most flags the server gives in one page. */
const MAX_PAGE_SIZE = 100;

/** Every flag that matches, however many pages that takes. */
export async function fetchAllFlags(query: Omit<FlagQuery, "skip" | "take">): Promise<Array<FeatureFlag>> {
  const flags: Array<FeatureFlag> = [];
  for (;;) {
    const page = await fetchFlags({ ...query, skip: flags.length, take: MAX_PAGE_SIZE });
    flags.push(...page.items);
    if (page.items.length === 0 || flags.length >= page.total) return flags;
  }
}

/** A page of the flags that may have done their job: unchanged for this many days, or on for everyone by default. */
export const fetchStaleFlags = ({ days, skip, take }: { days: number; skip: number; take: number }) =>
  request<PagedResult<FeatureFlag>>("GET", `flags/stale?days=${days}&skip=${skip}&take=${take}`);

export const fetchSummary = () => request<FeatureFlagSummary>("GET", "flags/summary");

export const fetchFlag = (name: string) => request<FeatureFlag>("GET", `flag?${nameQuery(name)}`);

/** A page of the changes made to one flag, or to every flag when none is named, newest first. */
export const fetchHistory = ({ name, skip, take }: { name?: string; skip: number; take: number }) =>
  request<PagedResult<FlagChange>>("GET", `history?${name === undefined ? "" : `${nameQuery(name)}&`}skip=${skip}&take=${take}`);

export const fetchProviderGroups = () => request<Array<ProviderGroup>>("GET", "provider-groups");

/** The conditions registered on the site, which the editor offers in "Add condition". */
export const fetchConditions = () => request<Array<RegisteredCondition>>("GET", "conditions");

/** The site's roots, each with its domains, for the Root condition's picker. */
export const fetchRoots = () => request<Array<SiteRoot>>("GET", "roots");

/** Saves an editor's settings: on or off, and the conditions that say who or when for. Returns the flag as it is now. */
export const saveFlag = (name: string, settings: SaveSettings) =>
  request<FeatureFlag>("PUT", `flag?${nameQuery(name)}`, settings);

/** Switches a flag on or off, keeping who it is for. */
export const setFlagEnabled = (name: string, enabled: boolean) =>
  request<FeatureFlag>("PUT", `flag/enabled?${nameQuery(name)}`, { enabled });

/** Resets a flag to its default, or removes the setting of a flag nobody declares any more. */
export const resetFlag = (name: string) => request<FeatureFlag | undefined>("DELETE", `flag?${nameQuery(name)}`);
