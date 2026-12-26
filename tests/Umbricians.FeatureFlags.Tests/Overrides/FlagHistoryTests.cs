using Microsoft.Extensions.Logging.Abstractions;
using Umbraco.Cms.Core.Events;
using Umbraco.Cms.Infrastructure.Scoping;
using Umbricians.FeatureFlags.Overrides;

namespace Umbricians.FeatureFlags.Tests.Overrides;

/// <summary>What is written to the history, and read back, against a real SQLite database.</summary>
public class FlagHistoryTests
{
    private static readonly Guid Editor = Guid.NewGuid();
    private static readonly DateTimeOffset When = new(2026, 12, 1, 9, 30, 0, TimeSpan.Zero);

    private TestDatabase _database = null!;
    private FlagHistory _history = null!;
    private FlagHistoryRecorder _recorder = null!;

    [SetUp]
    public async Task SetUp()
    {
        _database = new TestDatabase();
        await _database.CreateHistoryTableAsync();
        _history = new FlagHistory(_database.Scopes);
        _recorder = new FlagHistoryRecorder(_history, NullLogger<FlagHistoryRecorder>.Instance);
    }

    [TearDown]
    public void TearDown() => _database.Dispose();

    [Test]
    public async Task A_save_is_recorded_with_both_settings_who_when_and_why()
    {
        await _recorder.HandleAsync(Saved("Checkout", "{\"a\":1}", "{\"a\":2}", "Launch day"), default);

        FlagChange change = (await _history.PageAsync(null, 0, 10)).Items.Single();
        Assert.That(change, Is.EqualTo(new FlagChange(
            "Checkout", "{\"a\":1}", "{\"a\":2}", FeatureFlagChangeCause.Editor, Editor, When.UtcDateTime, "Launch day", change.Id)));
        Assert.That(change.ChangedUtc.Kind, Is.EqualTo(DateTimeKind.Utc));
    }

    [Test]
    public async Task A_reset_is_recorded_as_going_back_to_the_default()
    {
        await _recorder.HandleAsync(
            new FeatureFlagOverrideResetNotification("Checkout", null, "{}", null, null, true, null, When, FeatureFlagChangeCause.Code, new EventMessages()), default);

        FlagChange change = (await _history.PageAsync(null, 0, 10)).Items.Single();
        Assert.That((change.JsonBefore, change.JsonAfter, change.Cause, change.UserKey), Is.EqualTo(("{}", (string?)null, FeatureFlagChangeCause.Code, (Guid?)null)));
    }

    [Test]
    public async Task Saving_what_is_already_there_is_not_recorded()
    {
        await _recorder.HandleAsync(Saved("Checkout", "{}", "{}"), default);

        Assert.That((await _history.PageAsync(null, 0, 10)).Total, Is.Zero);
    }

    [Test]
    public async Task Changes_come_newest_first_a_page_at_a_time_with_how_many_there_are()
    {
        for (int number = 1; number <= 5; number++)
        {
            await _recorder.HandleAsync(Saved($"Flag{number}", null, "{}"), default);
        }

        (IReadOnlyList<FlagChange> items, int total) = await _history.PageAsync(null, 1, 2);

        Assert.That(items.Select(change => change.FlagName), Is.EqualTo(new[] { "Flag4", "Flag3" }));
        Assert.That(total, Is.EqualTo(5));
    }

    [Test]
    public async Task One_flags_changes_are_found_whatever_the_case_of_its_name()
    {
        await _recorder.HandleAsync(Saved("Größe.New", null, "{}"), default);
        await _recorder.HandleAsync(Saved("GRÖßE.NEW", "{}", "{\"a\":1}"), default);
        await _recorder.HandleAsync(Saved("Größe.New2", null, "{}"), default);

        (IReadOnlyList<FlagChange> items, int total) = await _history.PageAsync("größe.new", 0, 10);

        Assert.That(items.Select(change => change.FlagName), Is.EqualTo(new[] { "GRÖßE.NEW", "Größe.New" }));
        Assert.That(total, Is.EqualTo(2));
    }

    [Test]
    public void A_history_that_cannot_be_written_does_not_fail_the_change()
    {
        var broken = new FlagHistory(Stub.Of<IScopeProvider>((_, _) => throw new InvalidOperationException("No such table.")));
        var recorder = new FlagHistoryRecorder(broken, NullLogger<FlagHistoryRecorder>.Instance);

        Assert.That(async () => await recorder.HandleAsync(Saved("Checkout", null, "{}"), default), Throws.Nothing);
    }

    private static FeatureFlagOverrideSavedNotification Saved(string name, string? before, string after, string? note = null) =>
        new(name, null, before, null, after, true, Editor, When, FeatureFlagChangeCause.Editor, new EventMessages()) { Note = note };
}
