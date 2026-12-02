<?php

namespace App\Support\Health;

use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;

/** Dispatched every minute onto each worker pool's queue; proves a worker is taking jobs from it. */
final class QueueHeartbeat implements ShouldQueue
{
    use Dispatchable, Queueable;

    public int $tries = 1;

    public function __construct(public readonly string $queueName)
    {
        $this->onQueue($queueName);
    }

    public function handle(): void
    {
        Heartbeat::record('queue:'.$this->queueName);
    }
}
