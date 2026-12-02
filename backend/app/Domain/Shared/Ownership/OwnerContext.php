<?php

namespace App\Domain\Shared\Ownership;

/**
 * The account whose records the current unit of work may touch (ADR-0004).
 * Set by middleware for HTTP requests and explicitly by queued jobs.
 * Without it, owned queries throw (fail closed) unless a named maintenance scope is active.
 */
final class OwnerContext
{
    private ?string $ownerId = null;

    private int $maintenanceDepth = 0;

    public function set(string $ownerId): void
    {
        $this->ownerId = $ownerId;
    }

    public function clear(): void
    {
        $this->ownerId = null;
    }

    public function id(): ?string
    {
        return $this->ownerId;
    }

    public function requireId(): string
    {
        return $this->ownerId ?? throw new MissingOwnerContext;
    }

    public function inMaintenance(): bool
    {
        return $this->maintenanceDepth > 0;
    }

    /**
     * Runs $work as a specific owner, restoring the previous context afterwards.
     *
     * @template T
     *
     * @param  callable(): T  $work
     * @return T
     */
    public function runAs(string $ownerId, callable $work): mixed
    {
        $previous = $this->ownerId;
        $this->ownerId = $ownerId;
        try {
            return $work();
        } finally {
            $this->ownerId = $previous;
        }
    }

    /** @internal Use SystemScope::forMaintenance(), which also writes an audit event. */
    public function enterMaintenance(): void
    {
        $this->maintenanceDepth++;
    }

    /** @internal */
    public function leaveMaintenance(): void
    {
        $this->maintenanceDepth = max(0, $this->maintenanceDepth - 1);
    }
}
