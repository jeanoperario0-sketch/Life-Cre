<?php

namespace App\Domain\Privacy;

/**
 * CSV writer for account exports. Text that a spreadsheet would run as a formula (starting with
 * =, +, -, @, tab or carriage return) is prefixed with an apostrophe (CSV injection, OWASP).
 * Numbers such as "-12.50" are left as they are.
 */
final class Csv
{
    /**
     * @param  list<array<string, mixed>>  $rows
     * @param  (callable(mixed): mixed)|null  $cell  converts a value before escaping
     */
    public static function write(array $rows, ?callable $cell = null): string
    {
        if ($rows === []) {
            return '';
        }
        $out = fopen('php://temp', 'r+');
        fputcsv($out, array_keys($rows[0]), escape: '');
        foreach ($rows as $row) {
            fputcsv($out, array_map(fn ($v) => self::safe($cell ? $cell($v) : $v), $row), escape: '');
        }
        rewind($out);

        return (string) stream_get_contents($out);
    }

    public static function safe(mixed $value): mixed
    {
        return is_string($value) && preg_match('/^[=+\-@\t\r]/', $value) === 1 && ! is_numeric($value) ? "'".$value : $value;
    }
}
