<?php

namespace App\Support\Logging;

use Monolog\LogRecord;
use Monolog\Processor\ProcessorInterface;

/**
 * Removes sensitive keys from log context before writing (NFR-PRV-003, ADR-0011).
 * Applied to every channel via `tap`.
 */
final class RedactSensitiveContext implements ProcessorInterface
{
    private const DENY = [
        'password', 'password_confirmation', 'current_password', 'token', 'secret', 'code', 'recovery_code',
        'email', 'body', 'title', 'note', 'notes', 'items', 'amount', 'amount_minor', 'description',
        'mood', 'quality', 'authorization', 'cookie', 'x-xsrf-token', 'payload',
    ];

    public function __invoke(LogRecord $record): LogRecord
    {
        return $record->with(context: self::scrub($record->context), extra: self::scrub($record->extra));
    }

    /** @param array<mixed> $data @return array<mixed> */
    public static function scrub(array $data): array
    {
        foreach ($data as $key => $value) {
            if (is_string($key) && in_array(strtolower($key), self::DENY, true)) {
                $data[$key] = '[redacted]';
            } elseif (is_array($value)) {
                $data[$key] = self::scrub($value);
            }
        }

        return $data;
    }
}
