<?php

namespace App\Domain\Shared\Money;

use App\Domain\Shared\Errors\ApiException;
use App\Domain\Shared\Time\LocalDate;
use Carbon\CarbonImmutable;

/**
 * A spending period is one calendar month of the member's local dates (EC-19, US-104 AC3).
 * Records carry a local date, so a month is a closed date range with no time-zone arithmetic.
 */
final class Month
{
    private function __construct(public readonly string $key, public readonly string $first, public readonly string $last) {}

    public static function current(string $timeZone): self
    {
        return self::of(substr(LocalDate::today($timeZone), 0, 7));
    }

    /** "2026-12" → 2026-12-01 .. 2026-12-31. February in a leap year ends on the 29th. */
    public static function of(string $key, string $field = 'month'): self
    {
        if (preg_match('/^(\d{4})-(0[1-9]|1[0-2])$/', $key) !== 1) {
            throw ApiException::field('validation_failed', $field, 'Choose a month like 2026-12.');
        }
        $first = CarbonImmutable::createFromFormat('!Y-m-d', "{$key}-01", 'UTC');

        return new self($key, $first->toDateString(), $first->endOfMonth()->toDateString());
    }

    public static function containing(string $localDate): self
    {
        return self::of(substr($localDate, 0, 7));
    }

    public function previous(): self
    {
        return self::of(CarbonImmutable::createFromFormat('!Y-m-d', $this->first, 'UTC')->subMonth()->format('Y-m'));
    }
}
