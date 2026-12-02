<?php

namespace App\Domain\Finance\Models;

use App\Domain\Shared\Models\OwnedModel;

/** FR-FIN-002 expense categories and FR-FIN-003 income sources. */
final class FinanceCategory extends OwnedModel
{
    protected $table = 'finance_categories';

    public const KINDS = ['expense', 'income'];

    protected $fillable = ['kind', 'name', 'is_default', 'position'];

    protected function casts(): array
    {
        return ['is_default' => 'boolean', 'position' => 'integer', 'version' => 'integer'];
    }
}
