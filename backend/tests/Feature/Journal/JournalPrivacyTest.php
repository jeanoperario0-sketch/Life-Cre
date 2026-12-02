<?php

use App\Domain\Shared\Crypto\DataCipher;
use Database\Factories\UserFactory;
use Illuminate\Http\UploadedFile;
use Illuminate\Log\Events\MessageLogged;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;

/*
 * Phase 09 privacy behavior (docs/architecture/09-journal-and-growth.md §2):
 * encryption at rest, nothing sensitive in logs or replay storage, owner-only attachments,
 * decrypted export, and deletion of rows and stored files.
 */

beforeEach(function () {
    Storage::fake('files');
    Storage::fake('exports');
    Notification::fake();
});

const SECRET = 'my-very-private-sentence-7Q2';

/** A small real image with a fake GPS EXIF block is not needed: re-encoding must drop any metadata. */
function pngUpload(int $w = 4, int $h = 3): UploadedFile
{
    $img = imagecreatetruecolor($w, $h);
    ob_start();
    imagepng($img);
    $bytes = (string) ob_get_clean();
    $path = tempnam(sys_get_temp_dir(), 'png');
    file_put_contents($path, $bytes);

    return new UploadedFile($path, 'photo.png', 'image/png', null, true);
}

it('stores titles, bodies, drafts, notes and templates only as ciphertext bound to their column', function () {
    member();
    $e = test()->postJson('/api/v1/journal-entries', ['entry_type' => 'free', 'title' => SECRET, 'body' => SECRET])->json('data');
    test()->postJson('/api/v1/gratitude-entries', ['items' => [SECRET]])->assertCreated();
    test()->putJson('/api/v1/journal-drafts/new', ['entry_type' => 'free', 'entry_date' => '2026-12-01', 'body' => SECRET])->assertOk();
    test()->postJson('/api/v1/notes', ['title' => SECRET, 'body' => SECRET])->assertCreated();
    test()->postJson('/api/v1/reflection-templates', ['name' => SECRET, 'questions' => [SECRET]])->assertCreated();

    $columns = ['journal_entries' => ['title', 'body'], 'journal_drafts' => ['body'], 'notes' => ['title', 'body'], 'reflection_templates' => ['name', 'questions']];
    foreach ($columns as $table => $cols) {
        foreach (DB::table($table)->get($cols) as $row) {
            foreach ($cols as $col) {
                if ($row->{$col} !== null) {
                    expect(DataCipher::isCiphertext($row->{$col}))->toBeTrue("{$table}.{$col} is not encrypted")
                        ->and($row->{$col})->not->toContain(SECRET);
                }
            }
        }
    }

    // Ciphertext moved to another column fails its integrity check instead of decrypting.
    $body = DB::table('journal_entries')->where('id', $e['id'])->value('body');
    expect(fn () => app(DataCipher::class)->decrypt($body, 'journal_entries.title'))->toThrow(RuntimeException::class);
    expect(test()->getJson("/api/v1/journal-entries/{$e['id']}")->json('data.body'))->toBe(SECRET);
});

it('keeps journal text out of logs, error responses and the idempotency replay store', function () {
    member();
    $logged = [];
    Event::listen(MessageLogged::class, function (MessageLogged $m) use (&$logged) {
        $logged[] = $m->message.' '.json_encode($m->context);
    });

    test()->postJson('/api/v1/journal-entries', ['entry_type' => 'free', 'body' => SECRET], ['Idempotency-Key' => 'journal-key-0001'])->assertCreated();
    $replay = test()->postJson('/api/v1/journal-entries', ['entry_type' => 'free', 'body' => SECRET], ['Idempotency-Key' => 'journal-key-0001'])->assertCreated();
    expect($replay->json('data.body'))->toBe(SECRET);
    $stored = DB::table('idempotency_keys')->where('key', 'journal-key-0001')->value('response_body');
    expect($stored)->not->toContain(SECRET)->and(DataCipher::isCiphertext(json_decode($stored, true)))->toBeTrue();

    // Failures: validation, too long, conflict and search answers never echo the text.
    $tooLong = SECRET.str_repeat('x', (int) config('lifeos.journal_body_max'));
    expect(test()->postJson('/api/v1/journal-entries', ['entry_type' => 'free', 'body' => $tooLong])->getContent())->not->toContain(SECRET);
    expect(test()->postJson('/api/v1/journal-entries/search', ['q' => SECRET.str_repeat('y', 100)])->getContent())->not->toContain(SECRET);
    expect(test()->postJson('/api/v1/journal-entries', ['entry_type' => 'nope', 'body' => SECRET])->getContent())->not->toContain(SECRET);
    test()->postJson('/api/v1/journal-entries/search', ['q' => SECRET])->assertOk();

    expect(implode("\n", $logged))->not->toContain(SECRET);
});

it('serves attachments only to their owner, strips metadata by re-encoding, limits size and type, and deletes files with the entry', function () {
    $a = member();
    $e = test()->postJson('/api/v1/journal-entries', ['entry_type' => 'free', 'body' => 'with a photo'])->json('data');
    $file = test()->post("/api/v1/journal-entries/{$e['id']}/attachments", ['file' => pngUpload()], ['Accept' => 'application/json'])->assertCreated()->json('data');
    expect($file['mime_type'])->toBe('image/png')->and($file['width_px'])->toBe(4);

    $key = DB::table('file_objects')->where('id', $file['id'])->value('storage_key');
    expect($key)->toBe("files/{$a->id}/{$file['id']}")->and(Storage::disk('files')->exists($key))->toBeTrue();
    test()->get($file['url'])->assertOk()->assertHeader('content-type', 'image/png')->assertHeader('cache-control', 'no-store, private');
    expect(test()->getJson("/api/v1/journal-entries/{$e['id']}")->json('data.attachments.0.id'))->toBe($file['id']);

    // A file that only claims to be an image is refused; so is one over P-12.
    $fake = UploadedFile::fake()->createWithContent('x.png', '<?php echo 1;');
    expectError(test()->post("/api/v1/journal-entries/{$e['id']}/attachments", ['file' => $fake], ['Accept' => 'application/json']), 422, 'unsupported_file');
    $big = UploadedFile::fake()->create('big.jpg', (int) config('lifeos.upload_max_kb') + 1, 'image/jpeg');
    expectError(test()->post("/api/v1/journal-entries/{$e['id']}/attachments", ['file' => $big], ['Accept' => 'application/json']), 422, 'file_too_large');

    // Member B cannot fetch, attach to or detach from A's entry.
    member();
    test()->get($file['url'], ['Accept' => 'application/json'])->assertNotFound();
    test()->post("/api/v1/journal-entries/{$e['id']}/attachments", ['file' => pngUpload()], ['Accept' => 'application/json'])->assertNotFound();
    test()->deleteJson("/api/v1/journal-entries/{$e['id']}/attachments/{$file['id']}")->assertNotFound();
    expect(Storage::disk('files')->allFiles("files/{$a->id}"))->toHaveCount(1);

    test()->actingAs($a);
    test()->deleteJson("/api/v1/journal-entries/{$e['id']}")->assertNoContent();
    expect(Storage::disk('files')->allFiles("files/{$a->id}"))->toBe([])
        ->and(DB::table('file_objects')->where('owner_id', $a->id)->count())->toBe(0);
})->skip(! extension_loaded('gd'), 'needs the gd extension (Docker image rebuilt in Phase 09)');

it('streams attachments through the API from object storage, never redirecting to the bucket (ADR-0024, CSP img-src self)', function () {
    config(['filesystems.disks.files.driver' => 's3']);
    Storage::fake('files');
    member();
    $e = test()->postJson('/api/v1/journal-entries', ['entry_type' => 'free', 'body' => 'with a photo'])->json('data');
    $file = test()->post("/api/v1/journal-entries/{$e['id']}/attachments", ['file' => pngUpload()], ['Accept' => 'application/json'])->assertCreated()->json('data');

    $response = test()->get($file['url'])->assertOk()->assertHeader('content-type', 'image/png');
    expect($response->headers->has('location'))->toBeFalse();
    expect(bin2hex(substr($response->streamedContent(), 0, 4)))->toBe('89504e47'); // PNG signature
});

it('exports readable journal text, notes, templates, drafts and images, and deletes every file with the account', function () {
    $a = member();
    $e = test()->postJson('/api/v1/journal-entries', ['entry_type' => 'free', 'title' => 'Title', 'body' => SECRET, 'tags' => ['t1']])->json('data');
    test()->postJson('/api/v1/notes', ['body' => 'note body'])->assertCreated();
    test()->postJson('/api/v1/reflection-templates', ['name' => 'Week', 'questions' => ['Q1']])->assertCreated();
    test()->postJson('/api/v1/skills', ['name' => 'Spanish', 'current_level' => 2, 'target_level' => 4])->assertCreated();
    $hasGd = extension_loaded('gd');
    if ($hasGd) {
        test()->post("/api/v1/journal-entries/{$e['id']}/attachments", ['file' => pngUpload()], ['Accept' => 'application/json'])->assertCreated();
    }

    $export = test()->postJson('/api/v1/exports', ['current_password' => UserFactory::PASSWORD])->assertStatus(202)->json('data');
    $zipPath = tempnam(sys_get_temp_dir(), 'z');
    file_put_contents($zipPath, Storage::disk('exports')->get("exports/{$a->id}/{$export['id']}.zip"));
    $zip = new ZipArchive;
    $zip->open($zipPath);
    $entries = json_decode($zip->getFromName('journal/journal_entries.json'), true);
    expect($entries[0]['body'])->toBe(SECRET)->and($entries[0]['tags'])->toBe(['t1'])
        ->and(json_decode($zip->getFromName('journal/notes.json'), true)[0]['body'])->toBe('note body')
        ->and(json_decode($zip->getFromName('journal/reflection_templates.json'), true)[0]['questions'])->toBe(['Q1'])
        ->and(json_decode($zip->getFromName('personal-development/skills.json'), true)[0]['name'])->toBe('Spanish')
        ->and($zip->getFromName('journal/journal_entries.csv'))->toContain(SECRET);
    if ($hasGd) {
        expect($entries[0]['attachments'])->toHaveCount(1)->and($zip->getFromName('journal/'.$entries[0]['attachments'][0]))->not->toBeFalse();
    }

    test()->postJson('/api/v1/account/deletion', ['current_password' => UserFactory::PASSWORD, 'confirmation' => 'DELETE'])->assertStatus(202);
    test()->travel((int) config('lifeos.deletion_cancel_days') + 1)->days();
    test()->artisan('privacy:process-deletions')->assertSuccessful();
    expect(Storage::disk('files')->allFiles("files/{$a->id}"))->toBe([])
        ->and(DB::table('journal_entries')->where('owner_id', $a->id)->exists())->toBeFalse()
        ->and(DB::table('notes')->where('owner_id', $a->id)->exists())->toBeFalse();
});

it('drops EXIF metadata such as location from uploaded photos (ADR-0012 §5)', function () {
    member();
    $img = imagecreatetruecolor(6, 4);
    ob_start();
    imagejpeg($img);
    $jpeg = (string) ob_get_clean();
    $payload = "Exif\0\0GPS-LATITUDE-51.5007-SECRET";
    $withExif = substr($jpeg, 0, 2)."\xFF\xE1".pack('n', strlen($payload) + 2).$payload.substr($jpeg, 2);
    $path = tempnam(sys_get_temp_dir(), 'jpg');
    file_put_contents($path, $withExif);
    expect((string) file_get_contents($path))->toContain('GPS-LATITUDE');

    $e = test()->postJson('/api/v1/journal-entries', ['entry_type' => 'free', 'body' => 'photo'])->json('data');
    $file = test()->post("/api/v1/journal-entries/{$e['id']}/attachments", ['file' => new UploadedFile($path, 'p.jpg', 'image/jpeg', null, true)], ['Accept' => 'application/json'])
        ->assertCreated()->json('data');
    $stored = Storage::disk('files')->get(DB::table('file_objects')->where('id', $file['id'])->value('storage_key'));
    expect($stored)->not->toContain('GPS-LATITUDE')->and($stored)->not->toContain('Exif')
        ->and(DB::table('file_objects')->where('id', $file['id'])->value('sha256'))->toBe(hash('sha256', $stored));
})->skip(! extension_loaded('gd'), 'needs the gd extension');
