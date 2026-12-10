namespace SocialDisplay.Domain.Exceptions;

public abstract class AppException(string message, int statusCode, string errorCode) : Exception(message)
{
    public int StatusCode { get; } = statusCode;
    public string ErrorCode { get; } = errorCode;
}

public sealed class NotFoundException(string message)
    : AppException(message, 404, "not_found");

public sealed class ForbiddenException(string message = "You do not have permission to perform this action.")
    : AppException(message, 403, "forbidden");

public sealed class UnauthorizedAppException(string message = "Authentication is required.")
    : AppException(message, 401, "unauthorized");

public sealed class ConflictException(string message)
    : AppException(message, 409, "conflict");

public sealed class ValidationAppException(string message, IDictionary<string, string[]>? errors = null)
    : AppException(message, 400, "validation_error")
{
    public IDictionary<string, string[]> Errors { get; } =
        errors ?? new Dictionary<string, string[]>();
}

public sealed class ExternalIntegrationException(string message, int statusCode = 502)
    : AppException(message, statusCode, "external_integration_error");
