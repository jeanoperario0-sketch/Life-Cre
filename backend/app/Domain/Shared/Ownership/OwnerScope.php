<?php

namespace App\Domain\Shared\Ownership;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Scope;

/** Global scope: owner_id = current owner. Throws when no owner is set (ADR-0004). */
final class OwnerScope implements Scope
{
    public function apply(Builder $builder, Model $model): void
    {
        $context = app(OwnerContext::class);
        if ($context->inMaintenance()) {
            return;
        }
        $builder->where($model->qualifyColumn('owner_id'), $context->requireId());
    }
}
