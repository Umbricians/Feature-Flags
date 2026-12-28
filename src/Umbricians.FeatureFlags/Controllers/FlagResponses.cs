using Umbraco.Cms.Core.Models.Membership;
using Umbraco.Cms.Core.Services;
using Umbricians.FeatureFlags.Flags;
using Umbricians.FeatureFlags.Groups;
using Umbricians.FeatureFlags.Overrides;

namespace Umbricians.FeatureFlags.Controllers;

/// <summary>Turns catalog flags into the API's response models.</summary>
internal sealed class FlagResponses
{
    private readonly IUserService _users;
    private readonly AudienceGroups _groups;
    private readonly ConditionRegistry _conditions;
    private readonly FlagCatalog _catalog;

    public FlagResponses(IUserService users, AudienceGroups groups, ConditionRegistry conditions, FlagCatalog catalog)
    {
        _users = users;
        _groups = groups;
        _conditions = conditions;
        _catalog = catalog;
    }

    public async Task<IReadOnlyList<FlagResponseModel>> ListAsync(IReadOnlyList<FeatureFlag> flags, CancellationToken cancellationToken) =>
        Map(flags, await ReadGroupsAsync(flags, cancellationToken), await UserNamesAsync(flags.Select(flag => flag.Override?.UpdatedBy)));

    public async Task<FlagResponseModel> FlagAsync(FeatureFlag flag, CancellationToken cancellationToken) =>
        (await ListAsync([flag], cancellationToken))[0];

    public async Task<IReadOnlyList<FlagChangeResponseModel>> ChangesAsync(IReadOnlyList<FlagChange> changes, CancellationToken cancellationToken)
    {
        IReadOnlyDictionary<Guid, string?> userNames = await UserNamesAsync(changes.Select(change => change.UserKey));
        HashSet<string> declared = (await _catalog.GetAllAsync(cancellationToken))
            .Where(flag => flag.IsDeclared).Select(flag => flag.Name).ToHashSet(StringComparer.OrdinalIgnoreCase);
        return changes.Select(change => new FlagChangeResponseModel
        {
            Id = change.Id,
            FlagName = change.FlagName,
            IsDeclared = declared.Contains(change.FlagName),
            Cause = ApiNames.Cause(change.Cause),
            ChangedBy = change.UserKey,
            ChangedByName = change.UserKey is { } key ? userNames.GetValueOrDefault(key) : null,
            ChangedUtc = change.ChangedUtc,
            Note = change.Note,
            Before = Version(change.JsonBefore),
            After = Version(change.JsonAfter),
        }).ToArray();
    }

    private FlagVersionModel? Version(string? json)
    {
        if (json is null)
        {
            return null;
        }

        FlagSettings? settings = FlagDefinitions.ReadOverride(json, out _);
        return new FlagVersionModel
        {
            State = ApiNames.State(settings is null ? FeatureFlagState.Custom : _conditions.StateOf(settings)),
            Summary = settings is null ? null : _conditions.Summarize(settings),
            Settings = Settings(settings),
            CanPutBack = settings is not null && _conditions.StateOf(settings) != FeatureFlagState.Custom,
            Definition = json,
        };
    }

    /// <summary>Reads the site's groups once for the whole response, and only when a flag has an audience to describe.</summary>
    private async Task<GroupDirectory?> ReadGroupsAsync(IReadOnlyList<FeatureFlag> flags, CancellationToken cancellationToken) =>
        flags.Any(flag => ReadableAudience(flag) is not null) ? await _groups.ReadAsync(cancellationToken) : null;

    private async Task<IReadOnlyDictionary<Guid, string?>> UserNamesAsync(IEnumerable<Guid?> keys)
    {
        Guid[] userKeys = keys.OfType<Guid>().Distinct().ToArray();
        return userKeys.Length == 0
            ? new Dictionary<Guid, string?>()
            : (await _users.GetAsync(userKeys)).ToDictionary(user => user.Key, user => user.Name);
    }

    private static FlagResponseModel[] Map(IReadOnlyList<FeatureFlag> flags, GroupDirectory? groups, IReadOnlyDictionary<Guid, string?> userNames) =>
        flags.Select(flag => Map(flag, groups, userNames)).ToArray();

    /// <summary>The audience of the flag's targeting condition when it is one the backoffice can read, whatever other conditions the flag has.</summary>
    private static FlagAudience? ReadableAudience(FeatureFlag flag) => flag.Settings?.Conditions
        .Where(condition => FlagSettings.IsTargeting(condition.Name))
        .Select(condition => FlagAudience.TryRead(condition.Parameters, out _))
        .FirstOrDefault(audience => audience is not null);

    private static AudienceDetailModel Detail(FlagAudience audience, GroupDirectory groups) => new()
    {
        Members = audience.Members,
        Groups = audience.Groups.Select(id => GroupModel(id, groups, audience.PercentageOf(id))).ToArray(),
        DefaultPercentage = audience.DefaultPercentage,
        ExcludedMembers = audience.ExcludedMembers,
        ExcludedGroups = audience.ExcludedGroups.Select(id => GroupModel(id, groups, 100)).ToArray(),
    };

    private static AudienceGroupModel GroupModel(string id, GroupDirectory groups, int percentage)
    {
        AudienceGroup group = groups.Classify(id);
        return new AudienceGroupModel { Id = group.Id, Kind = ApiNames.GroupKind(group.Kind), Name = group.Name, MemberGroupKey = group.MemberGroupKey, Percentage = percentage };
    }

    /// <summary>How many of each an audience has: member groups include those named in appsettings; unknown ids count with provider groups.</summary>
    private static AudienceCountsModel Counts(FlagAudience audience, GroupDirectory groups)
    {
        AudienceGroupKind[] kinds = audience.Groups.Select(id => groups.Classify(id).Kind).ToArray();
        int memberGroups = kinds.Count(kind => kind is AudienceGroupKind.MemberGroup or AudienceGroupKind.NamedMemberGroup);
        return new AudienceCountsModel
        {
            Members = audience.Members.Count,
            MemberGroups = memberGroups,
            Groups = kinds.Length - memberGroups,
            DefaultPercentage = audience.DefaultPercentage,
            ExcludedMembers = audience.ExcludedMembers.Count,
            ExcludedGroups = audience.ExcludedGroups.Count,
        };
    }

    private static FlagActionsModel Actions(FeatureFlagActions actions) => new()
    {
        Switch = Action(actions.Switch),
        Save = Action(actions.Save),
        Reset = Action(actions.Reset),
        Remove = Action(actions.Remove),
    };

    private static FlagActionModel Action(FeatureFlagAction action) => new() { Allowed = action.Allowed, Reason = action.Reason };

    private static FlagSettingsModel? Settings(FlagSettings? settings) => settings is null ? null : new FlagSettingsModel
    {
        Enabled = settings.Enabled,
        Conditions = settings.Conditions.Select(condition => new FlagConditionModel { Name = condition.Name, Parameters = condition.Parameters }).ToArray(),
        Match = ApiNames.Match(settings.Match),
    };

    private static FlagResponseModel Map(FeatureFlag flag, GroupDirectory? groups, IReadOnlyDictionary<Guid, string?> userNames)
    {
        FlagAudience? audience = flag.Settings?.Audience;
        FlagAudience? readable = ReadableAudience(flag);
        return new FlagResponseModel
        {
            Name = flag.Name,
            IsDeclared = flag.IsDeclared,
            DeclaredIn = ApiNames.DeclaredIn(flag.DeclaredIn),
            DeclaredTwice = flag.DeclaredTwice,
            Section = flag.Section,
            Description = flag.Description,
            Tags = flag.Tags,
            IsPublic = flag.IsPublic,
            State = ApiNames.State(flag.State),
            DefaultState = ApiNames.State(flag.DefaultState),
            Settings = Settings(flag.Settings),
            DefaultSettings = Settings(flag.DefaultSettings),
            Override = flag.Override is not { } saved ? null : new FlagOverrideModel
            {
                Definition = saved.Definition,
                UpdatedBy = saved.UpdatedBy,
                UpdatedByName = saved.UpdatedBy is { } key ? userNames.GetValueOrDefault(key) : null,
                UpdatedUtc = saved.UpdatedUtc,
            },
            DiffersFromDefault = flag.DiffersFromDefault,
            Actions = Actions(flag.Actions),
            Summary = flag.Summary,
            Enabled = flag.Settings?.Enabled ?? flag.State != FeatureFlagState.Off,
            Audience = audience is null ? null : Counts(audience, groups!),
            AudienceDetail = readable is null ? null : Detail(readable, groups!),
        };
    }
}
