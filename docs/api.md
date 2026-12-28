# Calling the API from scripts

Feature Flags has a Management API under `/umbraco/umbriciansfeatureflags/api/v1/`. The backoffice uses it, and so
can your scripts and CI pipelines. Its API document is `umbricians-feature-flags`. On Umbraco 17 it is in the
backoffice's Swagger UI, at `/umbraco/swagger/umbricians-feature-flags/swagger.json`. From Umbraco 18, Umbraco serves
API documents at `/umbraco/openapi/umbricians-feature-flags.json`, with its UI under `/umbraco/openapi`.

This is not the API a headless front end calls. That is a separate, read-only endpoint with its own API document,
`umbricians-feature-flags-delivery`, found the same way, which needs no backoffice user: see [Headless front ends](headless.md).

## Who can call it

- **The backoffice**, signed in as an editor.
- **An Umbraco API user** with client credentials, in a user group that has the Feature Flags permissions: **View
  feature flags** to read, and **Change feature flags** as well to save, switch or reset. An API user is a user without
  a password, so the permission check is the same as for an editor, and a change is credited to the API user.

There are no API keys or sign-in of the package's own.

To make an API user, go to Users, choose Create API user, add it to a user group with the permissions above, then
create its client credentials. Umbraco's [API users](https://docs.umbraco.com/umbraco-cms/fundamentals/data/users/api-users)
page walks through it. The client id starts with `umbraco-back-office-`.

## Getting a token

```bash
SITE=https://example.com
TOKEN=$(curl -s "$SITE/umbraco/management/api/v1/security/back-office/token" \
  -d grant_type=client_credentials \
  -d client_id=umbraco-back-office-deploy \
  -d client_secret="$FLAGS_SECRET" | jq -r .access_token)
```

Tokens expire, so ask for one at the start of each script. Call it over HTTPS.

## Examples

Flag names go in the query string, never the path, because they may hold dots, slashes and spaces. Use
`--data-urlencode` or encode them yourself.

List flags (a page of at most 100):

```bash
curl -s -H "Authorization: Bearer $TOKEN" "$SITE/umbraco/umbriciansfeatureflags/api/v1/flags?take=50&state=audience&orderBy=name"
```

Get one flag:

```bash
curl -s -H "Authorization: Bearer $TOKEN" "$SITE/umbraco/umbriciansfeatureflags/api/v1/flag?name=Checkout.ExpressPay"
```

Save a flag's settings: on for an audience, which is Microsoft's `Microsoft.Targeting` condition. `match` is `any` (the
default) or `all`, and only matters with two or more conditions. A flag with no conditions is on for everyone.

```bash
curl -s -X PUT -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  "$SITE/umbraco/umbriciansfeatureflags/api/v1/flag?name=Checkout.ExpressPay" \
  -d '{
    "enabled": true,
    "match": "any",
    "conditions": [
      { "name": "Microsoft.Targeting",
        "parameters": { "Audience": { "Users": [], "Groups": [ { "Name": "Beta testers", "RolloutPercentage": 100 } ], "DefaultRolloutPercentage": 0 } } }
    ]
  }'
```

Switch a flag on or off, keeping its conditions:

```bash
curl -s -X PUT -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  "$SITE/umbraco/umbriciansfeatureflags/api/v1/flag/enabled?name=Checkout.ExpressPay" -d '{ "enabled": false }'
```

Reset a flag to its default, or remove the setting of a flag nobody declares any more:

```bash
curl -s -X DELETE -H "Authorization: Bearer $TOKEN" "$SITE/umbraco/umbriciansfeatureflags/api/v1/flag?name=Checkout.ExpressPay"
```

## Endpoints

| Endpoint | |
| --- | --- |
| `GET flags?skip&take&filter&state&show&marks&section&tag&orderBy` | A page of flags (at most 100), searched, filtered and sorted across every flag, as `{ total, items }`. `state` is `off`, `everyone`, `audience`, `conditions` or `custom`. `show` is `declared` (the default) or `undeclared`; `marks` narrows to flags with every one of `changed`, `differs` and `twice`. `section` is a section's name, or empty for flags in no section; leave it out for every section. `orderBy` is `name` (the default), `section` or `updated`. |
| `GET flags/stale?days&skip&take` | A page of flags (at most 100) that [may have done their job](backoffice.md#finding-stale-flags), as `{ total, items }`: declared flags whose setting here hasn't changed for `days` days (90 by default, 1 to 3650), longest first, then those on for everyone by default with no setting here. |
| `GET flags/summary` | The sections and tags in use, counts, whether overrides are read-only, and the environment's name. |
| `GET flag?name=` | One flag. |
| `GET history?name&skip&take` | A page of changes (at most 100), newest first, as `{ total, items }`: one flag's when `name` is given, otherwise every flag's. Each is `{ id, flagName, isDeclared, cause, changedBy, changedByName, changedUtc, note, before, after }`. `cause` is `editor`, `code` or `memberCleanup`. `before` and `after` are `{ state, summary, settings, canPutBack, definition }`, or null where the flag used its default. `canPutBack` says whether a save would accept those settings; the backoffice offers Put back only when it is true. |
| `GET provider-groups` | The groups the site's group providers offer. |
| `GET conditions` | The conditions registered on the site, as `[ { name, displayName } ]`; `name` is the filter's name as the C# condition gives it. The backoffice offers these in "Add condition". |
| `GET roots?keys=` | The sites (top-level content nodes) the [Root condition](conditions.md#root-only-on-these-sites-umbriciansroot) can name, as `[ { key, name, domains, deleted } ]`. Without `keys`, every root. With `keys` (comma-separated), just those, and a key with no root any more has `deleted` true and no name. `domains` are those assigned to the root itself. |
| `PUT flag?name=` | Save a flag's settings. Body: `{ "enabled": true, "conditions": [ { "name": "...", "parameters": { } } ], "match": "any", "note": "Launch day" }`. `note` is optional, at most 500 characters, and is kept in the history when the save changes the flag. Returns the flag as it is now. |
| `PUT flag/enabled?name=` | Switch a flag on or off, keeping its conditions. Body: `{ "enabled": true }`. Returns the flag. |
| `DELETE flag?name=` | Reset a flag to its default, or remove the setting of a flag nobody declares any more. Returns the flag; for a removed flag there is nothing left to return, so the body is empty. |

A flag has every field of `FeatureFlag` in C#, in camelCase: `name`, `isDeclared`, `declaredIn`, `declaredTwice`,
`section`, `description`, `tags`, `isPublic`, `state`, `defaultState`, `settings` and `defaultSettings`
(`{ enabled, conditions, match }`, null when the flag uses more than settings can say), `override`
(`{ definition, updatedBy, updatedUtc }`), `differsFromDefault`, `actions` (`switch`, `save`, `reset` and `remove`, each
`{ allowed, reason }`) and `summary`. The backoffice's own fields come after those: `enabled`, `audience` and
`audienceDetail` (who the flag's audience condition is on for and what each group is, whenever the flag has one the
backoffice can read, even beside other conditions), and `override.updatedByName`.

## Status codes

| Code | When |
| --- | --- |
| 200 | Done. |
| 400 | The request is wrong: a page or filter value the API doesn't know, a `match` other than `any` or `all`, or a body that isn't the shape above. |
| 401 | No token, or an expired one. |
| 403 | The user's groups lack the View or Change permission. |
| 404 | Nobody declares the flag (a save, switch or reset); `GET flag` also 404s for a name with no setting. |
| 409 | The rules refused the change, such as a read-only site, or a flag the backoffice can't edit. `detail` says why. When conditions are invalid or unregistered, `problems` lists each problem. When a handler of the Feature Flags notifications cancelled the change, `messages` holds what it said. |

Errors are [problem details](https://www.rfc-editor.org/rfc/rfc9457) (`title`, `detail`, `status`), with `problems`
or `messages` as extra fields on a 409.

## What is promised for v1

Every endpoint, every field of the responses and bodies above, every query parameter, and every status code stays as it
is for every package version that serves `v1`. New fields, endpoints and values may be added, so ignore fields you don't know.

Not promised: the wording of `title`, `detail`, `reason`, `problems`, `messages` and `summary`, which are for people, and
the order of items, except what `orderBy` gives you.

## Versioning

The `v1` in the path is the API's own version, not the package's: 17.x, 18.x and 19.x all serve `v1`. A breaking
change would come only in the package for a new Umbraco major, as `/api/v2/`, and that package would drop `v1`.

## Good to know

- **Last save wins.** There is no `ETag` or `If-Match`: a save replaces what is there, whoever saved it last.
- **No bulk endpoint.** To change many flags, call `PUT flag` once for each, as the backoffice does when an editor
  changes several at once.
- A save replaces all of a flag's conditions, so send the ones you want to keep as well as the ones you change. Read
  the flag first with `GET flag`.
- Changes made through the API publish the same [notifications](notifications.md) as any other, with the cause `Editor`.
