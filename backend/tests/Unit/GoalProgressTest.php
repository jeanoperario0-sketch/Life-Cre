<?php

use App\Domain\Goals\GoalProgress;

/** FR-GOAL-002, US-060. */
it('computes milestone progress as a whole percent', function () {
    expect(GoalProgress::milestones(1, 4))->toBe(25)            // AC1
        ->and(GoalProgress::milestones(2, 3))->toBe(66)        // rounded down
        ->and(GoalProgress::milestones(3, 3))->toBe(100)
        ->and(GoalProgress::milestones(0, 0))->toBeNull();
});

it('computes numeric progress capped at 100 and never shows 100 early', function () {
    expect(GoalProgress::numeric('12', '10'))->toBe(100)        // AC2
        ->and(GoalProgress::numeric('3.5', '10'))->toBe(35)
        ->and(GoalProgress::numeric('199', '200'))->toBe(99)
        ->and(GoalProgress::numeric('0', '42.195'))->toBe(0)
        ->and(GoalProgress::numeric('0.3', '1'))->toBe(30);
});
