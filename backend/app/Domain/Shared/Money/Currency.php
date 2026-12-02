<?php

namespace App\Domain\Shared\Money;

/**
 * ISO 4217 minor units (ERD §1.3, ADR-0021 §1). The exponent says how many decimal places the currency has:
 * 2 for USD (cents), 0 for JPY, 3 for KWD. Currencies not listed below use 2.
 *
 * Codes without a minor unit in ISO 4217 (precious metals, funds, test codes) cannot be an account currency.
 * Source: ISO 4217 list one (current currencies), checked 2026-12-03.
 */
final class Currency
{
    /** @var array<string, int> */
    private const EXPONENTS = [
        // 0 decimal places
        'BIF' => 0, 'CLP' => 0, 'DJF' => 0, 'GNF' => 0, 'ISK' => 0, 'JPY' => 0, 'KMF' => 0, 'KRW' => 0,
        'PYG' => 0, 'RWF' => 0, 'UGX' => 0, 'UYI' => 0, 'VND' => 0, 'VUV' => 0, 'XAF' => 0, 'XOF' => 0, 'XPF' => 0,
        // 3 decimal places
        'BHD' => 3, 'IQD' => 3, 'JOD' => 3, 'KWD' => 3, 'LYD' => 3, 'OMR' => 3, 'TND' => 3,
        // 4 decimal places
        'CLF' => 4, 'UYW' => 4,
    ];

    /** ISO 4217 "N.A." minor unit: not usable for amounts. */
    private const NO_MINOR_UNIT = ['XAG', 'XAU', 'XBA', 'XBB', 'XBC', 'XBD', 'XDR', 'XPD', 'XPT', 'XSU', 'XTS', 'XUA', 'XXX'];

    /** Decimal places for the code, or null when it cannot hold amounts. */
    public static function exponent(string $code): ?int
    {
        if (preg_match('/^[A-Z]{3}$/', $code) !== 1 || in_array($code, self::NO_MINOR_UNIT, true)) {
            return null;
        }

        return self::EXPONENTS[$code] ?? 2;
    }

    public static function usable(string $code): bool
    {
        return self::exponent($code) !== null;
    }
}
