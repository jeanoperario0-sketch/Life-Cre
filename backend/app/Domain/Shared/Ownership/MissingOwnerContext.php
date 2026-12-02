<?php

namespace App\Domain\Shared\Ownership;

use LogicException;

/** Thrown when owned data is queried without an owner context (fail closed, ADR-0004). */
final class MissingOwnerContext extends LogicException
{
    public function __construct()
    {
        parent::__construct('Owned records were queried without an owner context.');
    }
}
