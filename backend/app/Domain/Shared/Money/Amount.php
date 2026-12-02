<?php

namespace App\Domain\Shared\Money;

use App\Domain\Shared\Errors\ApiException;

/**
 * Exact conversion between a decimal string ("12.50") and integer minor units (1250). No floating point.
 *
 * Rounding (ADR-0021 §2): amounts are never rounded. Input with more decimal places than the currency has
 * is refused, with an example of a valid amount. Percentages shown beside amounts are whole numbers rounded down.
 */
final class Amount
{
    public const MAX_MINOR = 999_999_999_999_999;   // ERD CHECK on every amount column

    /** Parses member input. Accepts digits with an optional "." decimal point; the client normalises locale separators. */
    public static function parse(mixed $input, string $currency, string $field = 'amount'): int
    {
        $exponent = Currency::exponent($currency) ?? throw ApiException::field('validation_failed', $field, 'Your account currency cannot hold amounts. Change it in Settings.');
        $example = self::example($exponent);
        $text = is_string($input) ? trim($input) : (is_int($input) ? (string) $input : '');
        if (preg_match('/^(\d{1,15})(?:\.(\d+))?$/', $text, $m) !== 1) {
            throw ApiException::field('invalid_amount', $field, "Enter an amount greater than 0, like {$example}.");
        }
        $fraction = $m[2] ?? '';
        if (strlen($fraction) > $exponent) {
            $message = $exponent === 0
                ? "{$currency} has no decimal places. Enter a whole amount, like {$example}."
                : "{$currency} has {$exponent} decimal places. Enter an amount like {$example}.";
            throw ApiException::field('invalid_amount', $field, $message);
        }
        $digits = ltrim($m[1].str_pad($fraction, $exponent, '0'), '0');
        if ($digits === '') {
            throw ApiException::field('invalid_amount', $field, "Enter an amount greater than 0, like {$example}.");
        }
        if (strlen($digits) > 15 || (int) $digits > self::MAX_MINOR) {
            throw ApiException::field('invalid_amount', $field, 'This amount is too large.');
        }

        return (int) $digits;
    }

    /** Minor units to an exact decimal string: 1250 USD → "12.50", 1250 JPY → "1250", -5 USD → "-0.05". */
    public static function decimal(int $minor, string $currency): string
    {
        $exponent = Currency::exponent($currency) ?? 2;
        $sign = $minor < 0 ? '-' : '';
        $digits = (string) abs($minor);
        if ($exponent === 0) {
            return $sign.$digits;
        }
        $digits = str_pad($digits, $exponent + 1, '0', STR_PAD_LEFT);

        return $sign.substr($digits, 0, -$exponent).'.'.substr($digits, -$exponent);
    }

    /** Whole percent rounded down; null when the base is zero. Exact integer arithmetic. */
    public static function percent(int $part, int $whole): ?int
    {
        if ($whole <= 0) {
            return null;
        }

        // bcmath keeps large totals exact (no integer overflow, no float).
        return (int) bcdiv(bcmul((string) max($part, 0), '100'), (string) $whole, 0);
    }

    /** Converts a PostgreSQL sum (numeric, as a string) to int, refusing values that cannot be held exactly. */
    public static function fromSum(mixed $sum): int
    {
        $text = (string) ($sum ?? '0');
        if (preg_match('/^-?\d+$/', $text) !== 1 || strlen(ltrim($text, '-')) > 18) {
            throw new \RuntimeException('A money total is out of the exact integer range.');
        }

        return (int) $text;
    }

    private static function example(int $exponent): string
    {
        return $exponent === 0 ? '1250' : '12.'.str_pad('5', $exponent, '0');
    }
}
