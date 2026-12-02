<?php

namespace App\Domain\Shared\Errors;

use RuntimeException;

/**
 * Domain error with a stable machine code (ADR-0007, 03-cross-cutting-design §3.3).
 * Messages are written for display.
 */
final class ApiException extends RuntimeException
{
    /**
     * @param  array<string, list<string>>|null  $fields
     */
    public function __construct(
        public readonly string $errorCode,
        string $message,
        public readonly int $status = 422,
        public readonly ?array $fields = null,
    ) {
        parent::__construct($message);
    }

    public static function field(string $code, string $field, string $message, int $status = 422): self
    {
        return new self($code, $message, $status, [$field => [$message]]);
    }
}
