<?php

namespace App\Domain\Journal\Models;

use App\Domain\Shared\Crypto\Encrypted;
use App\Domain\Shared\Models\OwnedModel;

/** Member-written reflection questions (ADR-0020). Name and questions are encrypted like journal text. */
final class ReflectionTemplate extends OwnedModel
{
    protected $table = 'reflection_templates';

    protected $fillable = ['name', 'questions'];

    protected function casts(): array
    {
        return ['version' => 'integer', 'name' => Encrypted::class, 'questions' => Encrypted::class];
    }

    /** @return list<string> */
    public function questionList(): array
    {
        $q = json_decode((string) $this->questions, true);

        return is_array($q) ? array_values(array_filter($q, 'is_string')) : [];
    }
}
