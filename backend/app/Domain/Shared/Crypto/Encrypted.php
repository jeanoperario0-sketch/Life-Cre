<?php

namespace App\Domain\Shared\Crypto;

use Illuminate\Contracts\Database\Eloquent\CastsAttributes;
use Illuminate\Database\Eloquent\Model;

/**
 * Eloquent cast for ADR-0008 columns. The context is `{table}.{column}`, bound into the ciphertext.
 *
 * @implements CastsAttributes<string|null, string|null>
 */
final class Encrypted implements CastsAttributes
{
    public function get(Model $model, string $key, mixed $value, array $attributes): ?string
    {
        return $value === null ? null : app(DataCipher::class)->decrypt((string) $value, $model->getTable().'.'.$key);
    }

    public function set(Model $model, string $key, mixed $value, array $attributes): ?string
    {
        return $value === null ? null : app(DataCipher::class)->encrypt((string) $value, $model->getTable().'.'.$key);
    }
}
