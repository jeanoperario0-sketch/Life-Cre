<?php

namespace App\Http;

use App\Domain\Shared\Concurrency\VersionConflict;
use App\Domain\Shared\Errors\ApiException;
use App\Domain\Shared\Ownership\MissingOwnerContext;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Http\Exceptions\ThrottleRequestsException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Session\TokenMismatchException;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Throwable;

/**
 * One error envelope for every API failure (ADR-0007, NFR-REL-007).
 * Messages are display-safe; internals (SQL, stack traces) never reach the client.
 */
final class ErrorEnvelope
{
    public static function render(Throwable $e, Request $request): JsonResponse
    {
        [$status, $code, $message, $fields, $extra, $headers] = self::classify($e, $request);

        $body = ['error' => array_filter([
            'code' => $code,
            'message' => $message,
            'fields' => $fields,
            'request_id' => $request->attributes->get('request_id'),
        ], fn ($v) => $v !== null) + $extra];

        return new JsonResponse($body, $status, $headers);
    }

    /** @return array{0:int,1:string,2:string,3:?array<string,list<string>>,4:array<string,mixed>,5:array<string,string>} */
    private static function classify(Throwable $e, Request $request): array
    {
        return match (true) {
            $e instanceof ApiException => [$e->status, $e->errorCode, $e->getMessage(), $e->fields, [], []],
            $e instanceof ValidationException => [422, 'validation_failed', 'Some fields need attention.', self::fields($e), [], []],
            $e instanceof AuthenticationException => [401, 'unauthenticated', 'Sign in to continue.', null, [], []],
            $e instanceof AuthorizationException => [403, 'forbidden', "You can't do that.", null, [], []],
            $e instanceof ModelNotFoundException => [404, 'not_found', "We couldn't find that.", null, [], []],
            $e instanceof VersionConflict => [
                409, 'version_conflict', 'This changed on another device. Choose which version to keep.', null,
                ['current' => self::current($e, $request)], [],
            ],
            $e instanceof TokenMismatchException => [419, 'csrf_token_mismatch', 'Your session expired. Try again.', null, [], []],
            $e instanceof ThrottleRequestsException => [
                429, 'rate_limited', 'Too many attempts. Try again in a minute.', null, [],
                array_intersect_key($e->getHeaders(), ['Retry-After' => true]),
            ],
            $e instanceof HttpExceptionInterface => self::http($e),
            $e instanceof MissingOwnerContext => [500, 'server_error', 'Something went wrong on our side. Try again.', null, [], []],
            default => [500, 'server_error', 'Something went wrong on our side. Try again.', null, [], []],
        };
    }

    /** @return array{0:int,1:string,2:string,3:null,4:array<string,mixed>,5:array<string,string>} */
    private static function http(HttpExceptionInterface $e): array
    {
        $status = $e->getStatusCode();
        [$code, $message] = match ($status) {
            401 => ['unauthenticated', 'Sign in to continue.'],
            403 => ['forbidden', "You can't do that."],
            404 => ['not_found', "We couldn't find that."],
            405 => ['method_not_allowed', 'This action is not supported here.'],
            419 => ['csrf_token_mismatch', 'Your session expired. Try again.'],
            429 => ['rate_limited', 'Too many attempts. Try again in a minute.'],
            503 => ['service_unavailable', 'Life OS is briefly unavailable. Try again soon.'],
            default => [$status >= 500 ? 'server_error' : 'bad_request', $status >= 500 ? 'Something went wrong on our side. Try again.' : 'This request could not be processed.'],
        };
        $headers = array_intersect_key($e->getHeaders(), ['Retry-After' => true]);

        return [$status, $code, $message, null, [], $headers];
    }

    /** @return array<string, list<string>> */
    private static function fields(ValidationException $e): array
    {
        return array_map(fn ($messages) => array_values($messages), $e->errors());
    }

    private static function current(VersionConflict $e, Request $request): mixed
    {
        if ($e->current === null) {
            return null;
        }
        $resource = $request->attributes->get('version_conflict_resource');
        if (is_string($resource) && is_subclass_of($resource, JsonResource::class)) {
            return (new $resource($e->current))->resolve($request);
        }

        return null;
    }
}
