<?php

namespace App\Domain\PhysicalCare\Models;

use App\Domain\Shared\Models\OwnedModel;

/** Member-defined activity type (FR-PHY-003 "custom"). */
final class ActivityType extends OwnedModel
{
    protected $table = 'activity_types';

    public const UPDATED_AT = null;

    protected bool $versioned = false;

    protected $fillable = ['name'];
}
