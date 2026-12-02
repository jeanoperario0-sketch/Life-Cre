<?php

namespace App\Domain\Notifications\Listeners;

use App\Domain\Identity\Events\TimeZoneChanged;
use App\Domain\Identity\Models\User;
use App\Domain\Notifications\Reminders\ReminderRules;
use App\Domain\Shared\Ownership\OwnerContext;

/** EC-01: reminders use the new zone from the change onward. Runs in the request, so it is immediate. */
final class RezoneReminders
{
    public function __construct(private readonly ReminderRules $rules, private readonly OwnerContext $owner) {}

    public function handle(TimeZoneChanged $event): void
    {
        $user = User::query()->find($event->accountId);
        if ($user !== null) {
            $this->owner->runAs($user->id, fn () => $this->rules->rezone($user));
        }
    }
}
