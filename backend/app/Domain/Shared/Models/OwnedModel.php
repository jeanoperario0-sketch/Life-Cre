<?php

namespace App\Domain\Shared\Models;

use App\Domain\Shared\Concurrency\VersionConflict;
use App\Domain\Shared\Ownership\OwnedByAccount;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;

/**
 * Base for member-owned records: UUIDv7 key (ADR-0005), owner scope (ADR-0004),
 * optimistic version (ADR-0005).
 */
abstract class OwnedModel extends Model
{
    use HasUuids;
    use OwnedByAccount;

    /** @var list<string> */
    protected $guarded = ['id', 'owner_id', 'version'];

    /** Tables without a version column set this to false. */
    protected bool $versioned = true;

    public function newUniqueId(): string
    {
        return (string) Str::uuid7();
    }

    /** New versioned rows start at 1 in memory too, so create responses carry the real version. */
    protected static function booted(): void
    {
        static::creating(function (OwnedModel $model): void {
            if ($model->isVersioned() && $model->getAttribute('version') === null) {
                $model->setAttribute('version', 1);
            }
        });
    }

    /**
     * Applies $attributes only if the stored version still equals $expectedVersion (NFR-REL-003).
     *
     * @param  array<string, mixed>  $attributes
     *
     * @throws VersionConflict
     */
    public function updateVersioned(array $attributes, int $expectedVersion): static
    {
        $this->fill($attributes);
        $dirty = $this->getDirty();
        $dirty['version'] = $expectedVersion + 1;
        $dirty[$this->getUpdatedAtColumn()] = $this->freshTimestampString();

        $affected = static::query()
            ->whereKey($this->getKey())
            ->where('version', $expectedVersion)
            ->toBase()
            ->update($dirty);

        if ($affected === 0) {
            $current = static::query()->find($this->getKey());
            throw new VersionConflict($current);
        }

        return $this->refresh();
    }

    public function isVersioned(): bool
    {
        return $this->versioned;
    }
}
