<?php

namespace App\Domain\Shared\Crypto;

use RuntimeException;

/**
 * Application-level encryption for journal text (ADR-0008, OQ-11 decided 2026-12-02).
 *
 * AES-256-GCM with a dedicated key ring, never APP_KEY. Stored form: `v1.{kid}.{base64url(iv|tag|ciphertext)}`.
 * The context (for example `journal_entries.body`) is bound as associated data, so ciphertext cannot be
 * moved to another column. The first key in the ring encrypts; every key in the ring can decrypt, which
 * lets keys rotate (re-encrypt with `lifeos:reencrypt`).
 *
 * Plaintext and keys are never logged. Errors name the context only.
 */
final class DataCipher
{
    private const PREFIX = 'v1';

    /** @var array<string, string> kid => 32-byte key */
    private array $keys;

    private string $currentKid;

    /** @param array<string, string> $keys kid => raw 32-byte key, current key first */
    public function __construct(array $keys)
    {
        if ($keys === []) {
            throw new RuntimeException('No data encryption key is configured (LIFEOS_DATA_KEYS).');
        }
        foreach ($keys as $kid => $key) {
            if (! preg_match('/^[a-z0-9-]{1,16}$/', (string) $kid) || strlen($key) !== 32) {
                throw new RuntimeException('LIFEOS_DATA_KEYS holds an invalid key id or a key that is not 32 bytes.');
            }
        }
        $this->keys = $keys;
        $this->currentKid = (string) array_key_first($keys);
    }

    /**
     * Reads `kid:base64key,kid:base64key` (current first). Outside production an empty value falls back to
     * a key derived from APP_KEY with HKDF, so local and CI runs need no extra secret; production refuses.
     */
    public static function fromConfig(#[\SensitiveParameter] ?string $ring, #[\SensitiveParameter] ?string $appKey, string $environment): self
    {
        $keys = [];
        foreach (array_filter(array_map('trim', explode(',', (string) $ring))) as $pair) {
            [$kid, $encoded] = array_pad(explode(':', $pair, 2), 2, '');
            $keys[$kid] = (string) base64_decode(str_starts_with($encoded, 'base64:') ? substr($encoded, 7) : $encoded, true);
        }
        if ($keys === [] && ! in_array($environment, ['production', 'staging'], true) && $appKey) {
            $raw = str_starts_with($appKey, 'base64:') ? (string) base64_decode(substr($appKey, 7), true) : $appKey;
            $keys['dev'] = hash_hkdf('sha256', $raw, 32, 'lifeos-data-key-v1');
        }

        return new self($keys);
    }

    public function currentKeyId(): string
    {
        return $this->currentKid;
    }

    public function encrypt(#[\SensitiveParameter] string $plaintext, string $context): string
    {
        $iv = random_bytes(12);
        $tag = '';
        $ciphertext = openssl_encrypt($plaintext, 'aes-256-gcm', $this->keys[$this->currentKid], OPENSSL_RAW_DATA, $iv, $tag, $context, 16);
        if ($ciphertext === false) {
            throw new RuntimeException("Encryption failed for {$context}.");
        }

        return self::PREFIX.'.'.$this->currentKid.'.'.rtrim(strtr(base64_encode($iv.$tag.$ciphertext), '+/', '-_'), '=');
    }

    public function decrypt(string $stored, string $context): string
    {
        $parts = explode('.', $stored, 3);
        if (count($parts) !== 3 || $parts[0] !== self::PREFIX || ! isset($this->keys[$parts[1]])) {
            throw new RuntimeException("Stored value for {$context} is not readable with the configured keys.");
        }
        $raw = base64_decode(strtr($parts[2], '-_', '+/'), true);
        if ($raw === false || strlen($raw) < 28) {
            throw new RuntimeException("Stored value for {$context} is damaged.");
        }
        $plaintext = openssl_decrypt(substr($raw, 28), 'aes-256-gcm', $this->keys[$parts[1]], OPENSSL_RAW_DATA, substr($raw, 0, 12), substr($raw, 12, 16), $context);
        if ($plaintext === false) {
            throw new RuntimeException("Stored value for {$context} failed its integrity check.");
        }

        return $plaintext;
    }

    public static function isCiphertext(?string $value): bool
    {
        return $value !== null && preg_match('/^v1\.[a-z0-9-]{1,16}\.[A-Za-z0-9_-]+$/', $value) === 1;
    }

    /** True when the value was written with an older key and should be re-encrypted. */
    public function needsRotation(string $stored): bool
    {
        return (explode('.', $stored, 3)[1] ?? null) !== $this->currentKid;
    }
}
