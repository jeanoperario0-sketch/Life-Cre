<?php

use App\Domain\Shared\Errors\ApiException;
use App\Domain\Shared\Money\Amount;
use App\Domain\Shared\Money\Currency;
use App\Domain\Shared\Money\Month;

/* ADR-0021: exact minor units, no rounding of amounts, ISO 4217 exponents, calendar months. */

function parseError(mixed $input, string $currency): string
{
    try {
        Amount::parse($input, $currency);
    } catch (ApiException $e) {
        return $e->errorCode.': '.$e->getMessage();
    }

    return 'accepted';
}

it('knows the ISO 4217 decimal places and refuses codes without a minor unit', function () {
    expect(Currency::exponent('USD'))->toBe(2)
        ->and(Currency::exponent('PHP'))->toBe(2)
        ->and(Currency::exponent('JPY'))->toBe(0)
        ->and(Currency::exponent('KRW'))->toBe(0)
        ->and(Currency::exponent('KWD'))->toBe(3)
        ->and(Currency::exponent('CLF'))->toBe(4)
        ->and(Currency::exponent('XAU'))->toBeNull()
        ->and(Currency::exponent('XXX'))->toBeNull()
        ->and(Currency::exponent('usd'))->toBeNull();
});

it('parses decimal strings into exact minor units (US-100 AC1)', function () {
    expect(Amount::parse('12.50', 'USD'))->toBe(1250)
        ->and(Amount::parse('12.5', 'USD'))->toBe(1250)
        ->and(Amount::parse('12', 'USD'))->toBe(1200)
        ->and(Amount::parse('0.01', 'USD'))->toBe(1)
        ->and(Amount::parse('1250', 'JPY'))->toBe(1250)
        ->and(Amount::parse('1.234', 'KWD'))->toBe(1234)
        ->and(Amount::parse('0.0001', 'CLF'))->toBe(1)
        ->and(Amount::parse(' 7.10 ', 'EUR'))->toBe(710)
        ->and(Amount::parse(42, 'USD'))->toBe(4200)
        // 0.1 + 0.2 is not 0.30000000000000004 here: there is no float anywhere.
        ->and(Amount::parse('0.1', 'USD') + Amount::parse('0.2', 'USD'))->toBe(Amount::parse('0.3', 'USD'));
});

it('refuses, never rounds, amounts with too many decimal places (US-100 AC2, AC3)', function () {
    expect(parseError('12.505', 'USD'))->toBe('invalid_amount: USD has 2 decimal places. Enter an amount like 12.50.')
        ->and(parseError('12.5', 'JPY'))->toBe('invalid_amount: JPY has no decimal places. Enter a whole amount, like 1250.')
        ->and(parseError('1.2345', 'KWD'))->toBe('invalid_amount: KWD has 3 decimal places. Enter an amount like 12.500.')
        ->and(parseError('12.500', 'USD'))->toStartWith('invalid_amount');   // trailing zeros past the exponent are still refused
});

it('refuses zero, negative, malformed and float input (EC-08)', function (mixed $input) {
    expect(parseError($input, 'USD'))->toBe('invalid_amount: Enter an amount greater than 0, like 12.50.');
})->with([['0'], ['0.00'], ['-5'], ['-0.01'], ['1,000.00'], ['1e3'], ['.5'], ['5.'], ['abc'], [''], [null], [12.5], [true], ['１２']]);

it('accepts the largest amount the database holds and refuses one minor unit more', function () {
    expect(Amount::parse('9999999999999.99', 'USD'))->toBe(999_999_999_999_999)
        ->and(Amount::parse('999999999999999', 'JPY'))->toBe(Amount::MAX_MINOR)
        ->and(parseError('10000000000000.00', 'USD'))->toBe('invalid_amount: This amount is too large.')
        ->and(parseError('1000000000000000', 'JPY'))->toStartWith('invalid_amount');
});

it('formats minor units back to exact decimal strings', function () {
    expect(Amount::decimal(1250, 'USD'))->toBe('12.50')
        ->and(Amount::decimal(5, 'USD'))->toBe('0.05')
        ->and(Amount::decimal(-5, 'USD'))->toBe('-0.05')
        ->and(Amount::decimal(0, 'USD'))->toBe('0.00')
        ->and(Amount::decimal(1250, 'JPY'))->toBe('1250')
        ->and(Amount::decimal(1234, 'KWD'))->toBe('1.234')
        ->and(Amount::decimal(Amount::MAX_MINOR, 'USD'))->toBe('9999999999999.99');
});

it('rounds percentages down and stays exact on large totals', function () {
    expect(Amount::percent(240, 300))->toBe(80)
        ->and(Amount::percent(2, 3))->toBe(66)
        ->and(Amount::percent(320, 300))->toBe(106)
        ->and(Amount::percent(5, 0))->toBeNull()
        ->and(Amount::percent(Amount::MAX_MINOR, Amount::MAX_MINOR))->toBe(100)
        ->and(Amount::percent(Amount::MAX_MINOR - 1, Amount::MAX_MINOR))->toBe(99);
});

it('treats a spending period as a calendar month, leap years included (EC-19)', function () {
    $feb = Month::of('2028-02');
    expect([$feb->first, $feb->last])->toBe(['2028-02-01', '2028-02-29'])
        ->and(Month::of('2027-02')->last)->toBe('2027-02-28')
        ->and(Month::of('2026-12')->last)->toBe('2026-12-31')
        ->and(Month::of('2026-01')->previous()->key)->toBe('2025-12')
        ->and(Month::containing('2028-02-29')->key)->toBe('2028-02');
    expect(fn () => Month::of('2026-13'))->toThrow(ApiException::class)
        ->and(fn () => Month::of('2026-1'))->toThrow(ApiException::class);
});
