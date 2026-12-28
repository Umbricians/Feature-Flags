using Microsoft.Extensions.DependencyInjection;
using Umbricians.FeatureFlags.Flags;
using Umbricians.FeatureFlags.Overrides;

namespace Umbricians.FeatureFlags.Tests.Flags;

/// <summary>Which flags the stale report lists, and in what order.</summary>
public class StaleFlagsTests
{
    private static readonly DateTimeOffset Now = new(2026, 12, 1, 12, 0, 0, TimeSpan.Zero);
    private const string Flags = """
        { "feature_management": { "feature_flags": [
            { "id": "New.Off", "enabled": false },
            { "id": "OnByDefault", "enabled": true },
            { "id": "AlsoOnByDefault", "enabled": true },
            { "id": "OnByDefault.ChangedLately", "enabled": true },
            { "id": "Old.On", "enabled": false },
            { "id": "Older.Off", "enabled": true },
            { "id": "Edge", "enabled": false },
            { "id": "Recent", "enabled": false },
            { "id": "WithConditions", "enabled": true, "conditions": { "client_filters": [ { "name": "Microsoft.TimeWindow", "parameters": { "Start": "Mon, 01 Jan 2024 00:00:00 GMT" } } ] } } ] } }
        """;

    private sealed class FixedTime : TimeProvider
    {
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private static async Task<FlagList> ListAsync()
    {
        var site = new TestSite(Flags, before: services => services.AddSingleton<TimeProvider>(new FixedTime()));
        await SaveAsync("Old.On", true, 200);
        await SaveAsync("Older.Off", false, 400);
        await SaveAsync("Edge", true, 90);
        await SaveAsync("Recent", true, 89);
        await SaveAsync("OnByDefault.ChangedLately", true, 1);
        await SaveAsync("Removed.FromCode", true, 500);
        return site.Provider.GetRequiredService<FlagList>();

        Task SaveAsync(string name, bool on, int daysAgo) => site.Store.SaveAsync(
            new FeatureFlagOverride(name, FlagDefinitions.ToJson(name, FlagSettings.ForAudience(on, null)), null, Now.UtcDateTime.AddDays(-daysAgo)), default);
    }

    [Test]
    public async Task Lists_the_longest_unchanged_first_then_those_on_for_everyone_by_default()
    {
        FlagListResult stale = await (await ListAsync()).StaleAsync(90, 0, 25, default);

        Assert.That(stale.Items.Select(flag => flag.Name), Is.EqualTo(new[] { "Older.Off", "Old.On", "Edge", "AlsoOnByDefault", "OnByDefault" }));
        Assert.That(stale.Total, Is.EqualTo(5));
    }

    [Test]
    public async Task A_longer_time_and_a_page_narrow_the_list()
    {
        FlagList list = await ListAsync();

        FlagListResult year = await list.StaleAsync(365, 0, 25, default);
        FlagListResult page = await list.StaleAsync(90, 1, 2, default);

        Assert.That(year.Items.Select(flag => flag.Name), Is.EqualTo(new[] { "Older.Off", "AlsoOnByDefault", "OnByDefault" }));
        Assert.That(page.Items.Select(flag => flag.Name), Is.EqualTo(new[] { "Old.On", "Edge" }));
        Assert.That(page.Total, Is.EqualTo(5));
    }

    [TestCase(0, 0, 25)]
    [TestCase(3651, 0, 25)]
    [TestCase(90, -1, 25)]
    [TestCase(90, 0, 101)]
    public async Task Refuses_days_and_pages_out_of_range(int days, int skip, int take)
    {
        Assert.That((await (await ListAsync()).StaleAsync(days, skip, take, default)).Problem, Is.Not.Null);
    }
}
