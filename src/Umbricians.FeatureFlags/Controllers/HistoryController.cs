using Asp.Versioning;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Umbraco.Cms.Api.Common.ViewModels.Pagination;
using Umbraco.Cms.Web.Common.Routing;
using Umbricians.FeatureFlags.Flags;
using Umbricians.FeatureFlags.Overrides;
using Umbricians.FeatureFlags.Security;

namespace Umbricians.FeatureFlags.Controllers;

/// <summary>Reads the changes made to flags on this site.</summary>
[ApiVersion("1.0")]
[ApiExplorerSettings(GroupName = "Feature Flags")]
[BackOfficeRoute("umbriciansfeatureflags/api/v{version:apiVersion}")]
[FeatureFlagsPermission(Constants.Permissions.View)]
internal sealed class HistoryController : FeatureFlagsControllerBase
{
    private readonly FlagHistory _history;
    private readonly FlagResponses _responses;

    public HistoryController(FlagHistory history, FlagResponses responses)
    {
        _history = history;
        _responses = responses;
    }

    /// <summary>A page of changes, newest first.</summary>
    /// <param name="name">Only this flag's changes; leave it out for every flag's.</param>
    /// <param name="skip">How many changes to skip.</param>
    /// <param name="take">How many to return, at most 100.</param>
    /// <param name="cancellationToken">Cancelled when the request is.</param>
    [HttpGet("history")]
    [ProducesResponseType<PagedViewModel<FlagChangeResponseModel>>(StatusCodes.Status200OK)]
    [ProducesResponseType<ProblemDetails>(StatusCodes.Status400BadRequest)]
    public async Task<IActionResult> History(string? name = null, int skip = 0, int take = 25, CancellationToken cancellationToken = default)
    {
        if (skip < 0 || take < 1 || take > FlagList.MaxPageSize)
        {
            return BadRequest(new ProblemDetails
            {
                Type = ProblemTypes.Error,
                Title = "Invalid page",
                Detail = $"skip must be 0 or more, and take between 1 and {FlagList.MaxPageSize}.",
            });
        }

        (IReadOnlyList<FlagChange> items, int total) = await _history.PageAsync(string.IsNullOrEmpty(name) ? null : name, skip, take);
        return Ok(new PagedViewModel<FlagChangeResponseModel> { Total = total, Items = await _responses.ChangesAsync(items, cancellationToken) });
    }
}
