<?php

namespace App\Domain\MentalCare\Actions;

use App\Domain\Identity\Models\User;
use App\Domain\MentalCare\Models\FocusSession;
use App\Domain\Shared\Errors\ApiException;
use App\Domain\Shared\Time\LocalDate;
use Carbon\CarbonImmutable;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;

/**
 * FR-MEN-001 / US-030: start, pause, resume, stop.
 * Every transition is conditional on the stored version, so two devices cannot both act on a stale state.
 */
final class FocusTimer
{
    public function start(User $user, ?string $label, ?int $plannedMinutes): FocusSession
    {
        $now = CarbonImmutable::now();
        $session = new FocusSession;
        $session->fill([
            'label' => $label !== null && trim($label) !== '' ? trim($label) : null,
            'planned_minutes' => $plannedMinutes,
            'started_at' => $now,
            'local_date' => LocalDate::of($now, $user->time_zone),
        ]);
        try {
            DB::transaction(fn () => $session->save());
        } catch (QueryException $e) {
            if ($e->getCode() === '23505') {
                throw new ApiException('focus_running', 'A focus session is already running. Stop it before starting another.', 409);
            }
            throw $e;
        }

        return $session;
    }

    public function pause(FocusSession $session): FocusSession
    {
        $this->expect($session, 'running');

        return $session->updateVersioned(['paused_at' => CarbonImmutable::now()], $session->version);
    }

    public function resume(FocusSession $session): FocusSession
    {
        $this->expect($session, 'paused');
        $now = CarbonImmutable::now();

        return $session->updateVersioned([
            'paused_seconds' => $session->paused_seconds + max(0, $now->getTimestamp() - $session->paused_at->getTimestamp()),
            'paused_at' => null,
        ], $session->version);
    }

    public function stop(FocusSession $session): FocusSession
    {
        if ($session->state() === 'ended') {
            throw new ApiException('focus_not_active', 'This focus session has already ended.', 409);
        }
        $now = CarbonImmutable::now();
        $paused = $session->paused_seconds;
        if ($session->paused_at !== null) {
            $paused += max(0, $now->getTimestamp() - $session->paused_at->getTimestamp());
        }

        return $session->updateVersioned(['paused_seconds' => $paused, 'paused_at' => null, 'ended_at' => $now], $session->version);
    }

    private function expect(FocusSession $session, string $state): void
    {
        if ($session->state() !== $state) {
            throw new ApiException('focus_not_active', $state === 'running'
                ? 'This focus session is not running.'
                : 'This focus session is not paused.', 409);
        }
    }
}
