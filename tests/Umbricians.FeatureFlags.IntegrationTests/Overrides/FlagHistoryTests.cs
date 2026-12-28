using Microsoft.Extensions.DependencyInjection;
using Umbraco.Cms.Core.Models;
using Umbraco.Cms.Core.Scoping;
using Umbraco.Cms.Core.Services;
using Umbricians.FeatureFlags.Flags;
using Umbricians.FeatureFlags.Overrides;
using Umbricians.FeatureFlags.Targeting;

namespace Umbricians.FeatureFlags.IntegrationTests.Overrides;

/// <summary>That real changes on a running site reach the history in SQL Server.</summary>
public class FlagHistoryTests : IntegrationTest
{
    private FeatureFlagService Service => Site.Services.GetRequiredService<FeatureFlagService>();

    private FlagHistory History => Site.Services.GetRequiredService<FlagHistory>();

    [Test]
    public async Task Each_change_to_a_flag_is_in_its_history_newest_first_and_in_the_history_of_every_flag()
    {
        var editor = Guid.NewGuid();
        await Service.SaveAsync("Tests.Off", FlagSettings.ForAudience(true, null), FeatureFlagChangeCause.Editor, editor, default, "Launch day");
        await Service.SwitchAsync("Tests.On", false);
        await Service.ResetAsync("Tests.Off");

        (IReadOnlyList<FlagChange> one, int oneTotal) = await History.PageAsync("tests.off", 0, 10);
        (IReadOnlyList<FlagChange> page, int total) = await History.PageAsync(null, 1, 1);

        Assert.That(oneTotal, Is.EqualTo(2));
        Assert.That((one[0].JsonBefore, one[0].JsonAfter, one[0].Cause), Is.EqualTo((one[1].JsonAfter, (string?)null, FeatureFlagChangeCause.Code)));
        Assert.That((one[1].JsonBefore, one[1].UserKey, one[1].Cause, one[1].Note), Is.EqualTo(((string?)null, (Guid?)editor, FeatureFlagChangeCause.Editor, "Launch day")));
        Assert.That(total, Is.EqualTo(3));
        Assert.That(page.Single().FlagName, Is.EqualTo("Tests.On"));
    }

    [Test]
    public async Task A_change_inside_a_scope_is_recorded_only_when_the_scope_completes()
    {
        ICoreScopeProvider scopes = Site.Services.GetRequiredService<ICoreScopeProvider>();
        using (scopes.CreateCoreScope())
        {
            await Service.SwitchAsync("Tests.Off", true).WaitAsync(TimeSpan.FromSeconds(30));
        }

        Assert.That((await History.PageAsync(null, 0, 10)).Total, Is.Zero);

        using (ICoreScope scope = scopes.CreateCoreScope())
        {
            await Service.SwitchAsync("Tests.Off", true).WaitAsync(TimeSpan.FromSeconds(30));
            scope.Complete();
        }

        Assert.That((await History.PageAsync(null, 0, 10)).Total, Is.EqualTo(1));
    }

    [Test]
    public async Task Taking_a_deleted_member_group_out_of_an_audience_is_recorded()
    {
        await using AsyncServiceScope scope = Site.CreateScope();
        IMemberGroupService groups = scope.ServiceProvider.GetRequiredService<IMemberGroupService>();
        IMemberGroup group = (await groups.CreateAsync(new MemberGroup { Name = "History" })).Result!;
        await Service.SaveAsync("Tests.Off", FlagSettings.ForAudience(true, new FlagAudience([], [TargetingIds.For(group.Key)])));

        await groups.DeleteAsync(group.Key);

        FlagChange latest = (await History.PageAsync("Tests.Off", 0, 10)).Items[0];
        Assert.That((latest.Cause, latest.UserKey), Is.EqualTo((FeatureFlagChangeCause.MemberCleanup, (Guid?)null)));
    }
}
