<?php

use App\Domain\Shared\Crypto\DataCipher;

/* ADR-0008 cipher: AES-256-GCM, context bound, key ring with rotation, production refuses a missing key. */

function ring(string ...$kids): array
{
    return array_combine($kids, array_map(fn ($k) => hash('sha256', $k, true), $kids));
}

it('round-trips text, never repeats ciphertext, and binds the context', function () {
    $c = new DataCipher(ring('k1'));
    $a = $c->encrypt('dear diary ✓', 'notes.body');
    expect($a)->toStartWith('v1.k1.')->and($a)->not->toBe($c->encrypt('dear diary ✓', 'notes.body'))
        ->and($c->decrypt($a, 'notes.body'))->toBe('dear diary ✓')
        ->and(DataCipher::isCiphertext($a))->toBeTrue()
        ->and(DataCipher::isCiphertext('plain text'))->toBeFalse();
    expect(fn () => $c->decrypt($a, 'notes.title'))->toThrow(RuntimeException::class);
    expect(fn () => $c->decrypt(substr($a, 0, -2).'AA', 'notes.body'))->toThrow(RuntimeException::class);
});

it('decrypts with older keys after rotation and flags values to re-encrypt', function () {
    $old = (new DataCipher(ring('k1')))->encrypt('kept', 'journal_entries.body');
    $rotated = new DataCipher(ring('k2', 'k1'));
    expect($rotated->decrypt($old, 'journal_entries.body'))->toBe('kept')
        ->and($rotated->needsRotation($old))->toBeTrue()
        ->and($rotated->needsRotation($rotated->encrypt('x', 'c')))->toBeFalse();
    expect(fn () => (new DataCipher(ring('k3')))->decrypt($old, 'journal_entries.body'))->toThrow(RuntimeException::class);
});

it('reads the key ring from config, derives a development key, and refuses production without keys', function () {
    $ring = 'k9:base64:'.base64_encode(str_repeat('a', 32));
    expect(DataCipher::fromConfig($ring, null, 'production')->currentKeyId())->toBe('k9')
        ->and(DataCipher::fromConfig(null, 'base64:'.base64_encode(str_repeat('b', 32)), 'local')->currentKeyId())->toBe('dev');
    expect(fn () => DataCipher::fromConfig(null, 'base64:'.base64_encode(str_repeat('b', 32)), 'production'))->toThrow(RuntimeException::class);
    // Phase 14: staging runs the production images and needs its own key ring too.
    expect(fn () => DataCipher::fromConfig(null, 'base64:'.base64_encode(str_repeat('b', 32)), 'staging'))->toThrow(RuntimeException::class);
    expect(fn () => new DataCipher(['k1' => 'short']))->toThrow(RuntimeException::class);
});
