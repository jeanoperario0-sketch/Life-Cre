<?php

use App\Http\Controllers\Api\V1\Account\MeController;
use App\Http\Controllers\Api\V1\Account\NotificationPreferenceController;
use App\Http\Controllers\Api\V1\Account\SessionController;
use App\Http\Controllers\Api\V1\Account\TwoFactorController;
use App\Http\Controllers\Api\V1\Auth\EmailVerificationController;
use App\Http\Controllers\Api\V1\Auth\PasswordResetController;
use App\Http\Controllers\Api\V1\Auth\RegisterController;
use App\Http\Controllers\Api\V1\Auth\SessionAuthController;
use App\Http\Controllers\Api\V1\Auth\TokenController;
use App\Http\Controllers\Api\V1\DashboardController;
use App\Http\Controllers\Api\V1\Finance\BudgetController;
use App\Http\Controllers\Api\V1\Finance\FinanceCategoryController;
use App\Http\Controllers\Api\V1\Finance\FinanceDataController;
use App\Http\Controllers\Api\V1\Finance\FinanceSummaryController;
use App\Http\Controllers\Api\V1\Finance\MoneyRecordController;
use App\Http\Controllers\Api\V1\Finance\SavingsController;
use App\Http\Controllers\Api\V1\Goals\GoalController;
use App\Http\Controllers\Api\V1\Growth\GrowthController;
use App\Http\Controllers\Api\V1\Habits\HabitController;
use App\Http\Controllers\Api\V1\Journal\JournalController;
use App\Http\Controllers\Api\V1\Journal\JournalExtrasController;
use App\Http\Controllers\Api\V1\Journal\NoteController;
use App\Http\Controllers\Api\V1\LegalController;
use App\Http\Controllers\Api\V1\NotificationController;
use App\Http\Controllers\Api\V1\Planner\PlannerController;
use App\Http\Controllers\Api\V1\Planner\TaskController;
use App\Http\Controllers\Api\V1\Privacy\AccountDeletionController;
use App\Http\Controllers\Api\V1\Privacy\ExportController;
use App\Http\Controllers\Api\V1\Reports\ReportController;
use App\Http\Controllers\Api\V1\SelfCare\ActivityController;
use App\Http\Controllers\Api\V1\SelfCare\CareRoutineController;
use App\Http\Controllers\Api\V1\SelfCare\FocusSessionController;
use App\Http\Controllers\Api\V1\SelfCare\GratitudeController;
use App\Http\Controllers\Api\V1\SelfCare\MealController;
use App\Http\Controllers\Api\V1\SelfCare\MoodController;
use App\Http\Controllers\Api\V1\SelfCare\SleepLogController;
use App\Http\Controllers\Api\V1\SelfCare\WaterController;
use Illuminate\Support\Facades\Route;

/*
 * /api/v1 (ADR-0007). Every route below "auth:sanctum" runs with the owner context set (ADR-0004);
 * ids in paths must be UUIDs, anything else is a 404.
 * Contract: docs/api/openapi.yaml.
 */
Route::prefix('v1')->group(function () {
    // Public
    Route::get('legal/current', [LegalController::class, 'current']);

    Route::prefix('auth')->group(function () {
        Route::post('login', [SessionAuthController::class, 'login'])->middleware('throttle:login');
        Route::post('two-factor-challenge', [SessionAuthController::class, 'twoFactorChallenge'])->middleware('throttle:two-factor');
        Route::post('register', RegisterController::class)->middleware('throttle:register');
        Route::post('forgot-password', [PasswordResetController::class, 'forgot'])->middleware('throttle:password-reset');
        Route::post('reset-password', [PasswordResetController::class, 'reset'])->middleware('throttle:password-reset');
        Route::post('tokens', [TokenController::class, 'store'])->middleware('throttle:login');
        Route::get('email/verify/{id}/{hash}', [EmailVerificationController::class, 'verify'])
            ->whereUuid('id')->name('auth.verification.verify');
    });
    Route::get('account/email/confirm/{id}', [MeController::class, 'confirmEmailChange'])
        ->whereUuid('id')->name('account.email.confirm');

    // Signed in, any account state
    Route::middleware(['auth:sanctum', 'owner'])->group(function () {
        Route::post('auth/logout', [SessionAuthController::class, 'logout']);
        Route::get('me', [MeController::class, 'show']);
        Route::post('auth/email/verification-notification', [EmailVerificationController::class, 'send'])->middleware('throttle:verification');
        Route::delete('account/deletion', [AccountDeletionController::class, 'cancel']);
    });

    // Signed in, verified, active
    Route::middleware(['auth:sanctum', 'owner', 'account.usable', 'idempotent'])->group(function () {
        Route::patch('me', [MeController::class, 'update']);
        Route::put('me/modules', [MeController::class, 'updateModules']);
        Route::put('me/password', [MeController::class, 'updatePassword']);
        Route::post('me/email', [MeController::class, 'requestEmailChange']);
        Route::post('me/two-factor', [TwoFactorController::class, 'enable']);
        Route::post('me/two-factor/confirm', [TwoFactorController::class, 'confirm']);
        Route::delete('me/two-factor', [TwoFactorController::class, 'disable']);
        Route::get('me/sessions', [SessionController::class, 'index']);
        Route::delete('me/sessions', [SessionController::class, 'destroyOthers']);
        Route::delete('me/sessions/{id}', [SessionController::class, 'destroy'])->where('id', '[A-Za-z0-9-]{1,80}');
        Route::get('me/notification-preferences', [NotificationPreferenceController::class, 'show']);
        Route::put('me/notification-preferences', [NotificationPreferenceController::class, 'update']);
        Route::get('me/quiet-hours', [NotificationPreferenceController::class, 'showQuietHours']);
        Route::put('me/quiet-hours', [NotificationPreferenceController::class, 'updateQuietHours']);

        Route::get('notifications', [NotificationController::class, 'index']);
        Route::get('notifications/unread-count', [NotificationController::class, 'unreadCount']);
        Route::post('notifications/read-all', [NotificationController::class, 'readAll']);
        Route::post('notifications/{id}/read', [NotificationController::class, 'read'])->whereUuid('id');

        Route::get('dashboard/today', [DashboardController::class, 'today']);

        Route::get('exports', [ExportController::class, 'index']);
        Route::post('exports', [ExportController::class, 'store']);
        Route::get('exports/{id}', [ExportController::class, 'show'])->whereUuid('id');
        Route::get('exports/{id}/download', [ExportController::class, 'download'])->whereUuid('id');
        Route::post('account/deletion', [AccountDeletionController::class, 'store']);

        // Phase 07 R1 — self-care
        Route::get('water-entries', [WaterController::class, 'index']);
        Route::post('water-entries', [WaterController::class, 'store']);
        Route::patch('water-entries/{id}', [WaterController::class, 'update'])->whereUuid('id');
        Route::delete('water-entries/{id}', [WaterController::class, 'destroy'])->whereUuid('id');
        Route::get('water/day', [WaterController::class, 'day']);
        Route::put('water/goal', [WaterController::class, 'updateGoal']);

        Route::get('sleep-logs', [SleepLogController::class, 'index']);
        Route::post('sleep-logs', [SleepLogController::class, 'store']);
        Route::patch('sleep-logs/{id}', [SleepLogController::class, 'update'])->whereUuid('id');
        Route::delete('sleep-logs/{id}', [SleepLogController::class, 'destroy'])->whereUuid('id');

        Route::get('mood-checkins', [MoodController::class, 'index']);
        Route::post('mood-checkins', [MoodController::class, 'store']);
        Route::patch('mood-checkins/{id}', [MoodController::class, 'update'])->whereUuid('id');
        Route::delete('mood-checkins/{id}', [MoodController::class, 'destroy'])->whereUuid('id');
        Route::get('emotion-tags', [MoodController::class, 'tags']);
        Route::post('emotion-tags', [MoodController::class, 'storeTag']);
        Route::delete('emotion-tags/{id}', [MoodController::class, 'destroyTag'])->whereUuid('id');

        // Phase 11: reports (FR-RPT-001; calendar months per EC-19). Computed on request, never stored.
        Route::get('reports/weekly', [ReportController::class, 'weekly'])->middleware('throttle:60,1');
        Route::get('reports/monthly', [ReportController::class, 'monthly'])->middleware('throttle:60,1');

        // Phase 10: finance (FR-FIN-001..007, ADR-0021). Amounts are decimal strings in, exact minor units out.
        Route::get('finance/summary', FinanceSummaryController::class);
        Route::post('finance/erase', [FinanceDataController::class, 'erase'])->middleware('throttle:5,1');
        Route::get('finance-categories', [FinanceCategoryController::class, 'index']);
        Route::post('finance-categories', [FinanceCategoryController::class, 'store']);
        Route::patch('finance-categories/{id}', [FinanceCategoryController::class, 'update'])->whereUuid('id');
        Route::delete('finance-categories/{id}', [FinanceCategoryController::class, 'destroy'])->whereUuid('id');
        foreach (['expenses', 'incomes'] as $kind) {
            Route::get($kind, [MoneyRecordController::class, 'index'])->defaults('kind', $kind);
            Route::post($kind, [MoneyRecordController::class, 'store'])->defaults('kind', $kind);
            Route::get("{$kind}/{id}", [MoneyRecordController::class, 'show'])->defaults('kind', $kind)->whereUuid('id');
            Route::patch("{$kind}/{id}", [MoneyRecordController::class, 'update'])->defaults('kind', $kind)->whereUuid('id');
            Route::delete("{$kind}/{id}", [MoneyRecordController::class, 'destroy'])->defaults('kind', $kind)->whereUuid('id');
        }
        Route::get('budgets', [BudgetController::class, 'index']);
        Route::put('budgets', [BudgetController::class, 'upsert']);
        Route::delete('budgets/{id}', [BudgetController::class, 'destroy'])->whereUuid('id');
        Route::get('savings-goals', [SavingsController::class, 'index']);
        Route::post('savings-goals', [SavingsController::class, 'store']);
        Route::get('savings-goals/{id}', [SavingsController::class, 'show'])->whereUuid('id');
        Route::patch('savings-goals/{id}', [SavingsController::class, 'update'])->whereUuid('id');
        Route::delete('savings-goals/{id}', [SavingsController::class, 'destroy'])->whereUuid('id');
        Route::post('savings-goals/{id}/archive', [SavingsController::class, 'archive'])->whereUuid('id');
        Route::post('savings-goals/{id}/restore', [SavingsController::class, 'restore'])->whereUuid('id');
        Route::post('savings-goals/{id}/contributions', [SavingsController::class, 'contribute'])->whereUuid('id');
        Route::delete('savings-contributions/{id}', [SavingsController::class, 'destroyContribution'])->whereUuid('id');

        // Phase 09: journal (FR-JRN-001..008), notes, templates (ADR-0020), growth (FR-DEV-001..003).
        Route::get('journal-entries', [JournalController::class, 'index']);
        Route::post('journal-entries', [JournalController::class, 'store']);
        Route::post('journal-entries/search', [JournalController::class, 'search'])->middleware('throttle:journal-search');
        Route::get('journal-entries/{id}', [JournalController::class, 'show'])->whereUuid('id');
        Route::patch('journal-entries/{id}', [JournalController::class, 'update'])->whereUuid('id');
        Route::delete('journal-entries/{id}', [JournalController::class, 'destroy'])->whereUuid('id');
        Route::get('journal-drafts/{entry}', [JournalExtrasController::class, 'draft']);
        Route::put('journal-drafts/{entry}', [JournalExtrasController::class, 'saveDraft']);
        Route::delete('journal-drafts/{entry}', [JournalExtrasController::class, 'discardDraft']);
        Route::post('journal-entries/{id}/attachments', [JournalExtrasController::class, 'attach'])->whereUuid('id')->middleware('throttle:uploads');
        Route::delete('journal-entries/{id}/attachments/{fileId}', [JournalExtrasController::class, 'detach'])->whereUuid(['id', 'fileId']);
        Route::get('journal-attachments/{fileId}', [JournalExtrasController::class, 'download'])->whereUuid('fileId');
        Route::get('journal-tags', [JournalExtrasController::class, 'tags']);
        Route::delete('journal-tags/{id}', [JournalExtrasController::class, 'destroyTag'])->whereUuid('id');
        Route::get('reflection-templates', [JournalExtrasController::class, 'templates']);
        Route::post('reflection-templates', [JournalExtrasController::class, 'storeTemplate']);
        Route::patch('reflection-templates/{id}', [JournalExtrasController::class, 'updateTemplate'])->whereUuid('id');
        Route::delete('reflection-templates/{id}', [JournalExtrasController::class, 'destroyTemplate'])->whereUuid('id');
        Route::get('notes', [NoteController::class, 'index']);
        Route::post('notes', [NoteController::class, 'store']);
        Route::post('notes/search', [NoteController::class, 'search'])->middleware('throttle:journal-search');
        Route::get('notes/{id}', [NoteController::class, 'show'])->whereUuid('id');
        Route::patch('notes/{id}', [NoteController::class, 'update'])->whereUuid('id');
        Route::delete('notes/{id}', [NoteController::class, 'destroy'])->whereUuid('id');
        Route::get('learning-sessions', [GrowthController::class, 'sessions']);
        Route::post('learning-sessions', [GrowthController::class, 'storeSession'])->defaults('kind', 'learning-sessions');
        Route::delete('learning-sessions/{id}', [GrowthController::class, 'destroySession'])->whereUuid('id');
        Route::post('skills/{id}/archive', [GrowthController::class, 'archiveSkill'])->whereUuid('id');
        Route::post('skills/{id}/restore', [GrowthController::class, 'restoreSkill'])->whereUuid('id');
        Route::get('{kind}', [GrowthController::class, 'index'])->whereIn('kind', ['skills', 'courses', 'library-items']);
        Route::post('{kind}', [GrowthController::class, 'store'])->whereIn('kind', ['skills', 'courses', 'library-items']);
        Route::patch('{kind}/{id}', [GrowthController::class, 'update'])->whereIn('kind', ['skills', 'courses', 'library-items'])->whereUuid('id');
        Route::delete('{kind}/{id}', [GrowthController::class, 'destroy'])->whereIn('kind', ['skills', 'courses', 'library-items'])->whereUuid('id');

        Route::get('gratitude-entries', [GratitudeController::class, 'index']);
        Route::post('gratitude-entries', [GratitudeController::class, 'store']);
        Route::patch('gratitude-entries/{id}', [GratitudeController::class, 'update'])->whereUuid('id');
        Route::delete('gratitude-entries/{id}', [GratitudeController::class, 'destroy'])->whereUuid('id');

        // Phase 07 — activity / exercise (FR-PHY-003)
        Route::get('activities', [ActivityController::class, 'index']);
        Route::post('activities', [ActivityController::class, 'store']);
        Route::patch('activities/{id}', [ActivityController::class, 'update'])->whereUuid('id');
        Route::delete('activities/{id}', [ActivityController::class, 'destroy'])->whereUuid('id');
        Route::get('activity-types', [ActivityController::class, 'types']);
        Route::post('activity-types', [ActivityController::class, 'storeType']);
        Route::delete('activity-types/{id}', [ActivityController::class, 'destroyType'])->whereUuid('id');

        // Phase 07 — nutrition notes (FR-PHY-005)
        Route::get('meals', [MealController::class, 'index']);
        Route::post('meals', [MealController::class, 'store']);
        Route::patch('meals/{id}', [MealController::class, 'update'])->whereUuid('id');
        Route::delete('meals/{id}', [MealController::class, 'destroy'])->whereUuid('id');

        // Phase 07 — care routines (FR-PHY-004)
        Route::get('care-routines', [CareRoutineController::class, 'index']);
        Route::post('care-routines', [CareRoutineController::class, 'store']);
        Route::patch('care-routines/{id}', [CareRoutineController::class, 'update'])->whereUuid('id');
        Route::delete('care-routines/{id}', [CareRoutineController::class, 'destroy'])->whereUuid('id');
        Route::post('care-routines/{id}/archive', [CareRoutineController::class, 'archive'])->whereUuid('id');
        Route::put('care-routines/{id}/reminders', [CareRoutineController::class, 'reminders'])->whereUuid('id');
        Route::put('care-routines/{id}/step-order', [CareRoutineController::class, 'reorder'])->whereUuid('id');
        Route::post('care-routines/{id}/steps', [CareRoutineController::class, 'addStep'])->whereUuid('id');
        Route::patch('care-routine-steps/{id}', [CareRoutineController::class, 'updateStep'])->whereUuid('id');
        Route::delete('care-routine-steps/{id}', [CareRoutineController::class, 'archiveStep'])->whereUuid('id');
        Route::put('care-routine-steps/{id}/checks/{date}', [CareRoutineController::class, 'check'])->whereUuid('id')->where('date', '\d{4}-\d{2}-\d{2}');
        Route::delete('care-routine-steps/{id}/checks/{date}', [CareRoutineController::class, 'uncheck'])->whereUuid('id')->where('date', '\d{4}-\d{2}-\d{2}');

        // Phase 08 — habits (FR-HAB-001..006, ADR-0018)
        Route::get('habits', [HabitController::class, 'index']);
        Route::post('habits', [HabitController::class, 'store']);
        Route::put('habits/order', [HabitController::class, 'reorder']);
        Route::get('habits/{id}', [HabitController::class, 'show'])->whereUuid('id');
        Route::patch('habits/{id}', [HabitController::class, 'update'])->whereUuid('id');
        Route::delete('habits/{id}', [HabitController::class, 'destroy'])->whereUuid('id');
        Route::put('habits/{id}/schedule', [HabitController::class, 'schedule'])->whereUuid('id');
        Route::post('habits/{id}/archive', [HabitController::class, 'archive'])->whereUuid('id');
        Route::post('habits/{id}/restore', [HabitController::class, 'restore'])->whereUuid('id');
        Route::put('habits/{id}/reminders', [HabitController::class, 'reminders'])->whereUuid('id');
        Route::get('habits/{id}/history', [HabitController::class, 'history'])->whereUuid('id');
        Route::put('habits/{id}/completions/{date}', [HabitController::class, 'complete'])->whereUuid('id')->where('date', '\d{4}-\d{2}-\d{2}');
        Route::delete('habits/{id}/completions/{date}', [HabitController::class, 'uncomplete'])->whereUuid('id')->where('date', '\d{4}-\d{2}-\d{2}');
        Route::put('habits/{id}/skips/{date}', [HabitController::class, 'skip'])->whereUuid('id')->where('date', '\d{4}-\d{2}-\d{2}');
        Route::delete('habits/{id}/skips/{date}', [HabitController::class, 'unskip'])->whereUuid('id')->where('date', '\d{4}-\d{2}-\d{2}');

        // Phase 08 — tasks (FR-PLAN-001, 005)
        Route::get('tasks', [TaskController::class, 'index']);
        Route::post('tasks', [TaskController::class, 'store']);
        Route::get('tasks/{id}', [TaskController::class, 'show'])->whereUuid('id');
        Route::patch('tasks/{id}', [TaskController::class, 'update'])->whereUuid('id');
        Route::delete('tasks/{id}', [TaskController::class, 'destroy'])->whereUuid('id');
        Route::post('tasks/{id}/complete', [TaskController::class, 'complete'])->whereUuid('id');
        Route::post('tasks/{id}/reopen', [TaskController::class, 'reopen'])->whereUuid('id');

        // Phase 08 — planner and calendar (FR-PLAN-002..004)
        Route::get('planner/day', [PlannerController::class, 'day']);
        Route::get('calendar', [PlannerController::class, 'calendar']);
        Route::get('routine-blocks', [PlannerController::class, 'blocks']);
        Route::post('routine-blocks', [PlannerController::class, 'storeBlock']);
        Route::patch('routine-blocks/{id}', [PlannerController::class, 'updateBlock'])->whereUuid('id');
        Route::delete('routine-blocks/{id}', [PlannerController::class, 'destroyBlock'])->whereUuid('id');
        Route::post('routine-blocks/{id}/archive', [PlannerController::class, 'archiveBlock'])->whereUuid('id');
        Route::post('routine-blocks/{id}/restore', [PlannerController::class, 'restoreBlock'])->whereUuid('id');
        Route::put('routine-blocks/{id}/reminder', [PlannerController::class, 'blockReminder'])->whereUuid('id');
        Route::post('events', [PlannerController::class, 'storeEvent']);
        Route::get('events/{id}', [PlannerController::class, 'showEvent'])->whereUuid('id');
        Route::patch('events/{id}', [PlannerController::class, 'updateEvent'])->whereUuid('id');
        Route::delete('events/{id}', [PlannerController::class, 'destroyEvent'])->whereUuid('id');

        // Phase 08 — goals (FR-GOAL-001..004)
        Route::get('goals', [GoalController::class, 'index']);
        Route::post('goals', [GoalController::class, 'store']);
        Route::get('goals/{id}', [GoalController::class, 'show'])->whereUuid('id');
        Route::patch('goals/{id}', [GoalController::class, 'update'])->whereUuid('id');
        Route::delete('goals/{id}', [GoalController::class, 'destroy'])->whereUuid('id');
        Route::put('goals/{id}/status', [GoalController::class, 'status'])->whereUuid('id');
        Route::post('goals/{id}/milestones', [GoalController::class, 'addMilestone'])->whereUuid('id');
        Route::put('goals/{id}/milestone-order', [GoalController::class, 'reorderMilestones'])->whereUuid('id');
        Route::post('goals/{id}/links', [GoalController::class, 'link'])->whereUuid('id');
        Route::delete('goal-links/{id}', [GoalController::class, 'unlink'])->whereUuid('id');
        Route::patch('goal-milestones/{id}', [GoalController::class, 'updateMilestone'])->whereUuid('id');
        Route::delete('goal-milestones/{id}', [GoalController::class, 'deleteMilestone'])->whereUuid('id');
        Route::put('goal-milestones/{id}/done', [GoalController::class, 'checkMilestone'])->whereUuid('id');
        Route::delete('goal-milestones/{id}/done', [GoalController::class, 'uncheckMilestone'])->whereUuid('id');

        // Phase 07 — focus sessions (FR-MEN-001)
        Route::get('focus-sessions', [FocusSessionController::class, 'index']);
        Route::get('focus-sessions/current', [FocusSessionController::class, 'current']);
        Route::post('focus-sessions', [FocusSessionController::class, 'start']);
        Route::post('focus-sessions/{id}/pause', [FocusSessionController::class, 'pause'])->whereUuid('id');
        Route::post('focus-sessions/{id}/resume', [FocusSessionController::class, 'resume'])->whereUuid('id');
        Route::post('focus-sessions/{id}/stop', [FocusSessionController::class, 'stop'])->whereUuid('id');
        Route::delete('focus-sessions/{id}', [FocusSessionController::class, 'destroy'])->whereUuid('id');
    });
});
