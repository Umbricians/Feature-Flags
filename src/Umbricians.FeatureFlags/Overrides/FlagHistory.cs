using NPoco;
using Umbraco.Cms.Infrastructure.Persistence;
using Umbraco.Cms.Infrastructure.Persistence.DatabaseAnnotations;
using Umbraco.Cms.Infrastructure.Scoping;
using Umbraco.Extensions;

namespace Umbricians.FeatureFlags.Overrides;

/// <summary>
/// Every change made to an override on this site, in the table the package migration adds. Kept in the Umbraco database
/// even when a site keeps its overrides somewhere else.
/// </summary>
internal sealed class FlagHistory
{
    private readonly IScopeProvider _scopes;

    public FlagHistory(IScopeProvider scopes) => _scopes = scopes;

    public async Task AddAsync(FlagChange change)
    {
        using IScope scope = _scopes.CreateScope();
        await scope.Database.InsertAsync(new FlagChangeDto
        {
            FlagName = change.FlagName,
            FlagKey = KeyOf(change.FlagName),
            DefinitionBefore = change.JsonBefore,
            DefinitionAfter = change.JsonAfter,
            Cause = change.Cause.ToString(),
            ChangedBy = change.UserKey,
            ChangedUtc = change.ChangedUtc,
            Note = change.Note,
        });
        scope.Complete();
    }

    /// <summary>A page of changes, newest first, and how many there are: one flag's, whatever the case of its name, or every flag's.</summary>
    public async Task<(IReadOnlyList<FlagChange> Items, int Total)> PageAsync(string? flagName, int skip, int take)
    {
        using IScope scope = _scopes.CreateScope(autoComplete: true);
        Sql<ISqlContext> Query(Sql<ISqlContext> select)
        {
            Sql<ISqlContext> sql = select.From<FlagChangeDto>();
            if (flagName is null)
            {
                return sql;
            }

            string key = KeyOf(flagName);
            return sql.Where<FlagChangeDto>(row => row.FlagKey == key);
        }

        int total = await scope.Database.ExecuteScalarAsync<int>(Query(scope.SqlContext.Sql().SelectCount()));
        // The id counts up, so it orders changes made in the same moment as well.
        List<FlagChangeDto> rows = await scope.Database.SkipTakeAsync<FlagChangeDto>(
            skip, take, Query(scope.SqlContext.Sql().Select<FlagChangeDto>()).OrderByDescending<FlagChangeDto>(row => row.Id));
        return (rows.Select(ToChange).ToArray(), total);
    }

    private static FlagChange ToChange(FlagChangeDto row) => new(
        row.FlagName,
        row.DefinitionBefore,
        row.DefinitionAfter,
        Enum.TryParse(row.Cause, out FeatureFlagChangeCause cause) ? cause : FeatureFlagChangeCause.Code,
        row.ChangedBy,
        DateTime.SpecifyKind(row.ChangedUtc, DateTimeKind.Utc),
        row.Note,
        row.Id);

    /// <summary>
    /// The name to look a flag up by. Flag names ignore case, and databases differ on how they compare it, so the table
    /// keeps the name in one case beside the name as it was.
    /// </summary>
    private static string KeyOf(string flagName) => flagName.ToUpperInvariant();
}

/// <summary>One change to a flag's override.</summary>
/// <param name="FlagName">The flag's name, as its flag source spelled it then.</param>
/// <param name="JsonBefore">The override before, in Microsoft's <c>feature_management</c> JSON; null when the flag used its default.</param>
/// <param name="JsonAfter">The override after; null when the change was a reset.</param>
/// <param name="Cause">What made the change.</param>
/// <param name="UserKey">The key of the backoffice user who made it, when there was one.</param>
/// <param name="ChangedUtc">When it was made.</param>
/// <param name="Note">Why, in the words of whoever made it.</param>
/// <param name="Id">Its number in the history; 0 until it is stored.</param>
internal sealed record FlagChange(
    string FlagName,
    string? JsonBefore,
    string? JsonAfter,
    FeatureFlagChangeCause Cause,
    Guid? UserKey,
    DateTime ChangedUtc,
    string? Note,
    int Id = 0)
{
    /// <summary>The longest note that is stored.</summary>
    public const int MaxNoteLength = 500;
}

/// <summary>A row of the history table.</summary>
[TableName(TableName)]
[PrimaryKey("id", AutoIncrement = true)]
[ExplicitColumns]
internal sealed class FlagChangeDto
{
    public const string TableName = "umbriciansFeatureFlagsHistory";

    [Column("id")]
    [PrimaryKeyColumn(AutoIncrement = true)]
    public int Id { get; set; }

    [Column("flagName")]
    [Length(255)]
    public string FlagName { get; set; } = string.Empty;

    [Column("flagKey")]
    [Length(255)]
    [Index(IndexTypes.NonClustered, Name = "IX_umbriciansFeatureFlagsHistory_flagKey")]
    public string FlagKey { get; set; } = string.Empty;

    [Column("definitionBefore")]
    [SpecialDbType(SpecialDbTypes.NVARCHARMAX)]
    [NullSetting(NullSetting = NullSettings.Null)]
    public string? DefinitionBefore { get; set; }

    [Column("definitionAfter")]
    [SpecialDbType(SpecialDbTypes.NVARCHARMAX)]
    [NullSetting(NullSetting = NullSettings.Null)]
    public string? DefinitionAfter { get; set; }

    [Column("cause")]
    [Length(50)]
    public string Cause { get; set; } = string.Empty;

    [Column("changedBy")]
    [NullSetting(NullSetting = NullSettings.Null)]
    public Guid? ChangedBy { get; set; }

    [Column("changedUtc")]
    public DateTime ChangedUtc { get; set; }

    [Column("note")]
    [Length(FlagChange.MaxNoteLength)]
    [NullSetting(NullSetting = NullSettings.Null)]
    public string? Note { get; set; }
}
