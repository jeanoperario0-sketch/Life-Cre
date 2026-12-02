<?php

namespace App\Support\Logging;

use Illuminate\Log\Logger;

/** Logging channel tap: installs the redaction processor (config/logging.php → 'tap'). */
final class TapRedaction
{
    public function __invoke(Logger $logger): void
    {
        $logger->getLogger()->pushProcessor(new RedactSensitiveContext);
    }
}
