<?php

use App\Support\Health\Heartbeat;
use App\Support\Health\QueueHeartbeat;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/** Phase 14 (ADR-0024, D-34): liveness at /up, readiness at /health/ready. */
it('reports ready with only check names, and no cookie or session', function () {
    $sessions = DB::table('sessions')->count();

    $response = $this->getJson('/health/ready')->assertOk()
        ->assertExactJson(['status' => 'ok', 'checks' => ['database' => 'ok', 'cache' => 'ok']])
        ->assertHeader('Cache-Control', 'no-store, private');

    expect($response->headers->getCookies())->toBe([])
        ->and(DB::table('sessions')->count())->toBe($sessions);
    $this->get('/up')->assertOk();
});

it('fails readiness when the scheduler or a worker pool stops beating (Phase 14)', function () {
    config(['lifeos.health.require_workers' => true]);

    $this->getJson('/health/ready')->assertStatus(503)
        ->assertJsonPath('status', 'fail')
        ->assertJsonPath('checks.scheduler', 'fail')
        ->assertJsonPath('checks.queue:default', 'fail');

    Heartbeat::record('scheduler');
    (new QueueHeartbeat('default'))->handle();
    (new QueueHeartbeat('exports'))->handle();
    $this->getJson('/health/ready')->assertOk()->assertJsonPath('checks.queue:exports', 'ok');

    $this->travel(6)->minutes();
    $this->getJson('/health/ready')->assertStatus(503)->assertJsonPath('checks.scheduler', 'fail');
});

it('fails readiness without leaking the error when the database is down (Phase 14)', function () {
    $host = config('database.connections.pgsql.host');
    config(['database.connections.pgsql.host' => 'db-that-does-not-exist']);
    DB::purge('pgsql');

    try {
        $body = $this->getJson('/health/ready')->assertStatus(503)->assertJsonPath('checks.database', 'fail')->getContent();
    } finally {
        config(['database.connections.pgsql.host' => $host]);
        DB::purge('pgsql');
    }

    expect($body)->not->toContain('db-that-does-not-exist')->not->toContain('SQLSTATE');
});

it('reads heartbeats stored as numeric strings, as Redis returns them (Phase 14)', function () {
    Cache::put('health:heartbeat:scheduler', (string) now()->subSeconds(30)->getTimestamp(), 60);

    expect(Heartbeat::age('scheduler'))->toBeGreaterThanOrEqual(30)->toBeLessThan(40)
        ->and(Heartbeat::age('never-ran'))->toBeNull();
});

it('schedules the heartbeats on the queues the worker pools listen to (Phase 14)', function () {
    $names = collect(app(Schedule::class)->events())->map->description->filter()->values()->all();

    expect($names)->toContain('heartbeat:scheduler', 'heartbeat:queue:default', 'heartbeat:queue:exports');
});
