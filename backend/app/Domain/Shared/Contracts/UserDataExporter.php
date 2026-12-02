<?php

namespace App\Domain\Shared\Contracts;

/**
 * Implemented by every domain that stores member data (ADR-0013).
 * Runs inside the owner context of the account being exported.
 */
interface UserDataExporter
{
    /** Archive folder name, e.g. "physical-care". */
    public function section(): string;

    /** Tables this exporter covers; a test checks every owned table is covered. @return list<string> */
    public function tables(): array;

    /**
     * Files to write: path inside the section => contents.
     * JSON for every record; CSV for tabular data (FR-CORE-013).
     *
     * @return array<string, string>
     */
    public function export(string $ownerId): array;
}
