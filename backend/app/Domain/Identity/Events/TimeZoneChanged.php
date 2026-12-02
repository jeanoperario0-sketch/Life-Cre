<?php

namespace App\Domain\Identity\Events;

/** A member changed their profile time zone (EC-01). Carries the account id only. */
final class TimeZoneChanged
{
    public function __construct(public readonly string $accountId) {}
}
