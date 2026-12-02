<?php

namespace App\Domain\Shared\Ownership;

use Illuminate\Database\Eloquent\Model;

/**
 * Applies the owner scope and sets owner_id from the context on create.
 * owner_id is never mass-assignable (guarded on every model that uses this trait).
 *
 * @mixin Model
 */
trait OwnedByAccount
{
    public static function bootOwnedByAccount(): void
    {
        static::addGlobalScope(new OwnerScope);

        static::creating(function (Model $model): void {
            if (! $model->getAttribute('owner_id')) {
                $model->setAttribute('owner_id', app(OwnerContext::class)->requireId());
            }
        });
    }

    public function initializeOwnedByAccount(): void
    {
        $this->guarded = array_values(array_unique([...$this->guarded, 'owner_id', 'id', 'version']));
    }
}
