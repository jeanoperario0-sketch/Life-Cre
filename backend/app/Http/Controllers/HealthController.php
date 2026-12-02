<?php

namespace App\Http\Controllers;

use App\Support\Health\Heartbeat;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Redis;
use Illuminate\Support\Str;
use Throwable;

/**
 * Readiness for the load balancer and uptime monitor (ADR-0011 §5, D-34). `/up` stays the liveness check.
 * Returns only check names and ok/fail: no versions, hosts, error text or member data.
 */
final class HealthController extends Controller
{
    public function __invoke(): JsonResponse
    {
        $checks = [
            'database' => $this->attempt(fn () => DB::select('select 1') !== []),
            'cache' => $this->attempt(function () {
                $key = 'health:probe:'.Str::random(8);
                $value = Str::random(8);
                Cache::put($key, $value, 10);
                $ok = Cache::get($key) === $value;
                Cache::forget($key);

                return $ok;
            }),
        ];
        if (config('lifeos.health.check_redis')) {
            $checks['redis'] = $this->attempt(fn () => (bool) Redis::connection()->ping());
        }
        if (config('lifeos.health.require_workers')) {
            $checks['scheduler'] = $this->fresh('scheduler', (int) config('lifeos.health.scheduler_max_age'));
            foreach ((array) config('lifeos.health.queues') as $queue) {
                $checks['queue:'.$queue] = $this->fresh('queue:'.$queue, (int) config('lifeos.health.queue_max_age'));
            }
        }

        $ok = ! in_array('fail', $checks, true);

        return new JsonResponse(['status' => $ok ? 'ok' : 'fail', 'checks' => $checks], $ok ? 200 : 503, [
            'Cache-Control' => 'no-store',
        ]);
    }

    private function attempt(callable $check): string
    {
        try {
            return $check() ? 'ok' : 'fail';
        } catch (Throwable) {
            return 'fail';
        }
    }

    private function fresh(string $name, int $maxAge): string
    {
        return $this->attempt(function () use ($name, $maxAge) {
            $age = Heartbeat::age($name);

            return $age !== null && $age <= $maxAge;
        });
    }
}
