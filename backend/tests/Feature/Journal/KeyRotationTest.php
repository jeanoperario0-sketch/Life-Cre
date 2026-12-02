<?php

use App\Domain\Shared\Crypto\DataCipher;
use App\Domain\Shared\Crypto\Encrypted;
use App\Domain\Shared\Crypto\ReencryptData;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;

/* ADR-0008 §2: keys rotate; lifeos:reencrypt moves old ciphertext to the current key. */

it('re-encrypts journal text under the new key without changing versions', function () {
    $old = random_bytes(32);
    $new = random_bytes(32);
    app()->instance(DataCipher::class, new DataCipher(['k1' => $old]));
    member();
    $e = test()->postJson('/api/v1/journal-entries', ['entry_type' => 'free', 'title' => 'T', 'body' => 'Rotate me'])->json('data');
    test()->postJson('/api/v1/notes', ['body' => 'Note text'])->assertCreated();
    test()->postJson('/api/v1/reflection-templates', ['name' => 'Week', 'questions' => ['Q']])->assertCreated();
    expect(DB::table('journal_entries')->value('body'))->toStartWith('v1.k1.');

    // New key first, old key kept so existing rows still decrypt.
    app()->instance(DataCipher::class, new DataCipher(['k2' => $new, 'k1' => $old]));
    test()->artisan('lifeos:reencrypt')->expectsOutput('journal_entries: 1')->expectsOutput('notes: 1')->assertSuccessful();

    foreach (ReencryptData::COLUMNS as $table => $columns) {
        foreach (DB::table($table)->get($columns) as $row) {
            foreach ($columns as $column) {
                if ($row->{$column} !== null) {
                    expect($row->{$column})->toStartWith('v1.k2.');
                }
            }
        }
    }
    expect(DB::table('journal_entries')->where('id', $e['id'])->value('version'))->toBe($e['version']);

    // Only the new key is needed afterwards; a second run changes nothing.
    app()->instance(DataCipher::class, new DataCipher(['k2' => $new]));
    expect(test()->getJson("/api/v1/journal-entries/{$e['id']}")->json('data.body'))->toBe('Rotate me');
    test()->artisan('lifeos:reencrypt')->expectsOutput('journal_entries: 0')->assertSuccessful();
});

it('lists every encrypted column for rotation', function () {
    $found = [];
    foreach (glob(app_path('Domain/*/Models/*.php')) as $file) {
        $class = sprintf('App\Domain\%s\Models\%s', basename(dirname($file, 2)), basename($file, '.php'));
        if (! is_subclass_of($class, Model::class) || (new ReflectionClass($class))->isAbstract()) {
            continue;
        }
        $model = new $class;
        foreach ($model->getCasts() as $column => $cast) {
            if ($cast === Encrypted::class) {
                $found[$model->getTable()][] = $column;
            }
        }
    }
    ksort($found);
    $listed = ReencryptData::COLUMNS;
    ksort($listed);
    expect($found)->toEqual($listed);
});
