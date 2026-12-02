<?php

namespace App\Domain\EmotionalCare\Actions;

use App\Domain\EmotionalCare\Models\EmotionTag;
use App\Domain\EmotionalCare\Models\MoodCheckin;
use App\Domain\Identity\Models\User;
use App\Domain\Shared\Errors\ApiException;
use App\Domain\Shared\Time\LocalDate;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * FR-EMO-001 / US-040, US-041. Stores what the member reports; no scoring or interpretation (FR-EMO-005).
 */
final class SaveMoodCheckin
{
    /**
     * @param  array{mood: int, note?: ?string, occurred_at?: ?string, local_date?: ?string,
     *               tags?: list<array{code?: ?string, emotion_tag_id?: ?string}>}  $input
     */
    public function create(User $user, array $input): MoodCheckin
    {
        return DB::transaction(function () use ($user, $input) {
            $checkin = new MoodCheckin;
            $checkin->fill([...$this->when($user, $input), 'mood' => (int) $input['mood'], 'note' => $input['note'] ?? null])->save();
            $this->syncTags($checkin, $input['tags'] ?? []);

            return $checkin->load('tags.emotionTag');
        });
    }

    /** @param array{mood: int, note?: ?string, tags?: list<array{code?: ?string, emotion_tag_id?: ?string}>} $input */
    public function update(MoodCheckin $checkin, array $input, int $version): MoodCheckin
    {
        return DB::transaction(function () use ($checkin, $input, $version) {
            $checkin->updateVersioned(['mood' => (int) $input['mood'], 'note' => $input['note'] ?? null], $version);
            if (array_key_exists('tags', $input)) {
                $this->syncTags($checkin, $input['tags'] ?? []);
            }

            return $checkin->load('tags.emotionTag');
        });
    }

    /** @return array{occurred_at: CarbonImmutable, local_date: string} */
    private function when(User $user, array $input): array
    {
        if (! empty($input['occurred_at'])) {
            $at = CarbonImmutable::parse($input['occurred_at'])->utc();
            if ($at->isAfter(CarbonImmutable::now()->addMinutes(5))) {
                throw ApiException::field('future_date', 'occurred_at', "You can't log a future time.");
            }

            return ['occurred_at' => $at, 'local_date' => LocalDate::forLog(LocalDate::of($at, $user->time_zone), $user->time_zone, 'occurred_at')];
        }

        return ['occurred_at' => CarbonImmutable::now(), 'local_date' => LocalDate::forLog($input['local_date'] ?? null, $user->time_zone)];
    }

    /** @param list<array{code?: ?string, emotion_tag_id?: ?string}> $tags */
    private function syncTags(MoodCheckin $checkin, array $tags): void
    {
        $checkin->tags()->delete();
        $seen = [];
        foreach ($tags as $i => $tag) {
            $code = $tag['code'] ?? null;
            $customId = $tag['emotion_tag_id'] ?? null;
            if ($customId !== null && ! EmotionTag::query()->whereKey($customId)->exists()) {
                // Another account's tag looks exactly like a missing one (NFR-SEC-005).
                throw ApiException::field('validation_failed', "tags.{$i}.emotion_tag_id", "We couldn't find that tag.");
            }
            $key = $code ?? 'custom:'.$customId;
            if (isset($seen[$key])) {
                continue;
            }
            $seen[$key] = true;
            $checkin->tags()->create(['tag_code' => $code, 'emotion_tag_id' => $customId]);
        }
    }
}
