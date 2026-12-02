<?php

namespace App\Domain\Identity\Actions;

use App\Domain\Shared\Money\Currency;
use IntlCalendar;
use NumberFormatter;

/**
 * Starting profile values derived from the browser locale and time zone at registration.
 * They are conveniences, not decisions about the member; every one is editable (FR-CORE-009).
 */
final class AccountDefaults
{
    /** @return array{time_zone: string, locale: string, currency: string, week_start: int, units: string} */
    public static function from(?string $locale, ?string $timeZone): array
    {
        $locale = self::normalizeLocale($locale);
        $region = str_contains($locale, '-') ? substr($locale, -2) : null;

        return [
            'time_zone' => $timeZone && self::isTimeZone($timeZone) ? $timeZone : 'UTC',
            'locale' => $locale,
            'currency' => self::currencyFor($locale),
            'week_start' => self::weekStartFor($locale),
            'units' => in_array($region, ['US', 'LR', 'MM'], true) ? 'imperial' : 'metric',
        ];
    }

    public static function isTimeZone(string $timeZone): bool
    {
        return in_array($timeZone, \DateTimeZone::listIdentifiers(), true);
    }

    public static function isCurrency(string $code): bool
    {
        if (preg_match('/^[A-Z]{3}$/', $code) !== 1) {
            return false;
        }
        // ISO 4217 codes without a minor unit (metals, funds, test codes) cannot hold amounts (ADR-0021 §1).
        if (! Currency::usable($code)) {
            return false;
        }
        $bundle = \ResourceBundle::create('en', 'ICUDATA-curr');

        return $bundle !== null && $bundle['Currencies'] !== null && $bundle['Currencies'][$code] !== null;
    }

    public static function normalizeLocale(?string $locale): string
    {
        if ($locale && preg_match('/^([a-z]{2,3})(?:[-_]([A-Za-z]{2}))?/', $locale, $m) === 1) {
            return isset($m[2]) ? $m[1].'-'.strtoupper($m[2]) : $m[1];
        }

        return 'en';
    }

    private static function currencyFor(string $locale): string
    {
        $formatter = new NumberFormatter(str_replace('-', '_', $locale), NumberFormatter::CURRENCY);
        $code = $formatter->getTextAttribute(NumberFormatter::CURRENCY_CODE);

        // Locales without a region have no currency; USD is a placeholder the member can change.
        return is_string($code) && self::isCurrency($code) && $code !== 'XXX' ? $code : 'USD';
    }

    private static function weekStartFor(string $locale): int
    {
        $calendar = IntlCalendar::createInstance(null, str_replace('-', '_', $locale));
        $icu = $calendar ? $calendar->getFirstDayOfWeek() : IntlCalendar::DOW_MONDAY;

        // ICU: Sunday = 1 … Saturday = 7. ISO: Monday = 1 … Sunday = 7.
        return $icu === IntlCalendar::DOW_SUNDAY ? 7 : $icu - 1;
    }
}
