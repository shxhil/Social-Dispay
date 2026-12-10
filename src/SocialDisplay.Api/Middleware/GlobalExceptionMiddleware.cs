using Microsoft.AspNetCore.Mvc;
using SocialDisplay.Domain.Exceptions;

namespace SocialDisplay.Api.Middleware;

public sealed class GlobalExceptionMiddleware(
    RequestDelegate next,
    ILogger<GlobalExceptionMiddleware> logger,
    IHostEnvironment environment)
{
    public async Task InvokeAsync(HttpContext context)
    {
        try
        {
            await next(context);
        }
        catch (Exception ex)
        {
            await HandleExceptionAsync(context, ex);
        }
    }

    private async Task HandleExceptionAsync(HttpContext context, Exception exception)
    {
        if (exception is AppException appEx)
        {
            logger.LogWarning("Handled application error {ErrorCode} ({StatusCode}): {Message}",
                appEx.ErrorCode, appEx.StatusCode, appEx.Message);

            var problem = new ProblemDetails
            {
                Status = appEx.StatusCode,
                Title = appEx.ErrorCode,
                Detail = appEx.Message,
                Instance = context.Request.Path
            };

            if (appEx is ValidationAppException valEx && valEx.Errors.Count > 0)
            {
                problem.Extensions["errors"] = valEx.Errors;
            }

            context.Response.StatusCode = appEx.StatusCode;
            await context.Response.WriteAsJsonAsync(problem);
            return;
        }

        logger.LogError(exception, "Unhandled server exception at {Path}", context.Request.Path);

        var serverProblem = new ProblemDetails
        {
            Status = StatusCodes.Status500InternalServerError,
            Title = "internal_server_error",
            Detail = environment.IsDevelopment()
                ? exception.Message
                : "An unexpected error occurred while processing your request.",
            Instance = context.Request.Path
        };

        context.Response.StatusCode = StatusCodes.Status500InternalServerError;
        await context.Response.WriteAsJsonAsync(serverProblem);
    }
}
