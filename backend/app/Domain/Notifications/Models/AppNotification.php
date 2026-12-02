<?php

namespace App\Domain\Notifications\Models;

use App\Domain\Shared\Models\OwnedModel;

/**
 * In-app inbox item (FR-NOT-001). Holds a message key and link ids only, never member content (FR-NOT-006).
 *
 * @property string $category
 * @property string $message_key
 * @property array<string, mixed> $data
 */
final class AppNotification extends OwnedModel
{
    protected $table = 'notifications';

    public const UPDATED_AT = null;

    protected bool $versioned = false;

    protected function casts(): array
    {
        return ['data' => 'array', 'read_at' => 'immutable_datetime', 'created_at' => 'immutable_datetime'];
    }

    /** @param array<string, string> $data */
    public static function send(string $ownerId, string $category, string $messageKey, array $data = []): self
    {
        $n = new self;
        $n->forceFill(['owner_id' => $ownerId, 'category' => $category, 'message_key' => $messageKey, 'data' => $data])->save();

        return $n;
    }
}
