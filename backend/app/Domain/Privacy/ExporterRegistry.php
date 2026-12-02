<?php

namespace App\Domain\Privacy;

use App\Domain\Shared\Contracts\UserDataEraser;
use App\Domain\Shared\Contracts\UserDataExporter;

/**
 * Collects every domain's exporter and eraser (ADR-0013). Domains register in PrivacyServiceProvider;
 * Privacy never imports feature domains directly (ADR-0002).
 */
final class ExporterRegistry
{
    /** @return list<UserDataExporter> */
    public function exporters(): array
    {
        return array_values(iterator_to_array(app()->tagged('lifeos.exporters')));
    }

    /** @return list<UserDataEraser> */
    public function erasers(): array
    {
        return array_values(iterator_to_array(app()->tagged('lifeos.erasers')));
    }
}
