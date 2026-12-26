using Microsoft.Extensions.Logging;
using Umbraco.Cms.Core.Events;

namespace Umbricians.FeatureFlags.Overrides;

/// <summary>
/// Writes each change that was made to the history, whoever or whatever made it. The change is already stored by then,
/// so a history that can't be written is logged rather than reported as a change that failed.
/// </summary>
internal sealed class FlagHistoryRecorder(FlagHistory history, ILogger<FlagHistoryRecorder> logger) :
    INotificationAsyncHandler<FeatureFlagOverrideSavedNotification>,
    INotificationAsyncHandler<FeatureFlagOverrideResetNotification>
{
    public Task HandleAsync(FeatureFlagOverrideSavedNotification notification, CancellationToken cancellationToken) =>
        // Saving what is already there changes nothing, so it isn't history.
        notification.JsonBefore == notification.JsonAfter
            ? Task.CompletedTask
            : RecordAsync(new FlagChange(
                notification.FlagName,
                notification.JsonBefore,
                notification.JsonAfter,
                notification.Cause,
                notification.UserKey,
                notification.When.UtcDateTime,
                notification.Note));

    public Task HandleAsync(FeatureFlagOverrideResetNotification notification, CancellationToken cancellationToken) =>
        RecordAsync(new FlagChange(
            notification.FlagName,
            notification.JsonBefore,
            null,
            notification.Cause,
            notification.UserKey,
            notification.When.UtcDateTime,
            null));

    private async Task RecordAsync(FlagChange change)
    {
        try
        {
            await history.AddAsync(change);
        }
        catch (Exception exception)
        {
            logger.LogError(exception, "Feature Flags changed {FlagName} but couldn't write the change to its history.", change.FlagName);
        }
    }
}
