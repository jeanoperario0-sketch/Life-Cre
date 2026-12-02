<?php

namespace App\Providers;

use App\Domain\EmotionalCare\Models\EmotionTag;
use App\Domain\EmotionalCare\Models\MoodCheckin;
use App\Domain\Files\FileObjectEraser;
use App\Domain\Finance\FinanceExporter;
use App\Domain\Finance\Models\Budget;
use App\Domain\Finance\Models\Expense;
use App\Domain\Finance\Models\FinanceCategory;
use App\Domain\Finance\Models\Income;
use App\Domain\Finance\Models\SavingsContribution;
use App\Domain\Finance\Models\SavingsGoal;
use App\Domain\Goals\Models\Goal;
use App\Domain\Goals\Models\GoalLink;
use App\Domain\Goals\Models\GoalMilestone;
use App\Domain\Habits\HabitReminderSource;
use App\Domain\Habits\Models\Habit;
use App\Domain\Identity\Events\TimeZoneChanged;
use App\Domain\Journal\JournalExporter;
use App\Domain\Journal\Models\JournalDraft;
use App\Domain\Journal\Models\JournalEntry;
use App\Domain\Journal\Models\JournalTag;
use App\Domain\Journal\Models\Note;
use App\Domain\Journal\Models\ReflectionTemplate;
use App\Domain\MentalCare\Models\FocusSession;
use App\Domain\Notifications\Listeners\RezoneReminders;
use App\Domain\Notifications\Models\AppNotification;
use App\Domain\Notifications\Reminders\ReminderSources;
use App\Domain\PersonalDevelopment\Models\Course;
use App\Domain\PersonalDevelopment\Models\LearningSession;
use App\Domain\PersonalDevelopment\Models\LibraryItem;
use App\Domain\PersonalDevelopment\Models\Skill;
use App\Domain\PhysicalCare\CareRoutineReminderSource;
use App\Domain\PhysicalCare\Models\Activity;
use App\Domain\PhysicalCare\Models\ActivityType;
use App\Domain\PhysicalCare\Models\CareRoutine;
use App\Domain\PhysicalCare\Models\CareRoutineStep;
use App\Domain\PhysicalCare\Models\Meal;
use App\Domain\PhysicalCare\Models\SleepLog;
use App\Domain\PhysicalCare\Models\WaterEntry;
use App\Domain\Planner\Models\Event as CalendarEvent;
use App\Domain\Planner\Models\RoutineBlock;
use App\Domain\Planner\Models\Task;
use App\Domain\Planner\RoutineBlockReminderSource;
use App\Domain\Planner\TaskReminderSource;
use App\Domain\Privacy\ExportFileEraser;
use App\Domain\Privacy\Models\DataExport;
use App\Domain\Privacy\TableExporter;
use App\Domain\Shared\Crypto\DataCipher;
use App\Policies\OwnedRecordPolicy;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\ServiceProvider;

/**
 * Wires domain contracts without cross-domain imports (ADR-0002):
 * each domain's exporter and eraser (ADR-0013) and the ownership policy (ADR-0004).
 */
final class DomainServiceProvider extends ServiceProvider
{
    /**
     * Tables intentionally not exported (DATA-DICTIONARY §5): credentials (C4), replay cache,
     * operational records. A test fails if an owned table is in neither list.
     */
    public const NOT_EXPORTED = ['sessions', 'personal_access_tokens', 'idempotency_keys'];

    public function register(): void
    {
        $exporters = [
            'account' => new TableExporter('account', [
                'users' => 'id',
                'consents' => 'owner_id',
                'user_module_settings' => 'owner_id',
                'notification_preferences' => 'owner_id',
                'notification_settings' => 'owner_id',
            ], ['password', 'two_factor_secret', 'two_factor_recovery_codes']),
            'notifications' => new TableExporter('notifications', [
                'notifications' => 'owner_id',
                'reminder_rules' => 'owner_id',
                'reminder_deliveries' => 'owner_id',
            ]),
            'security' => new TableExporter('security', ['security_events' => 'account_id']),
            'privacy' => new TableExporter('privacy', ['data_exports' => 'owner_id', 'account_deletions' => 'owner_id'], ['storage_key']),
            'physical-care' => new TableExporter('physical-care', [
                'water_goals' => 'owner_id',
                'water_entries' => 'owner_id',
                'sleep_logs' => 'owner_id',
                'activity_types' => 'owner_id',
                'activities' => 'owner_id',
                'meals' => 'owner_id',
                'care_routines' => 'owner_id',
                'care_routine_steps' => 'owner_id',
                'care_routine_checks' => 'owner_id',
            ]),
            'mental-care' => new TableExporter('mental-care', ['focus_sessions' => 'owner_id']),
            'emotional-care' => new TableExporter('emotional-care', [
                'mood_checkins' => 'owner_id',
                'emotion_tags' => 'owner_id',
                'mood_checkin_tags' => 'owner_id',
            ]),
            'personal-development' => new TableExporter('personal-development', [
                'skills' => 'owner_id',
                'courses' => 'owner_id',
                'library_items' => 'owner_id',
                'learning_sessions' => 'owner_id',
            ]),
            'habits' => new TableExporter('habits', [
                'habits' => 'owner_id',
                'habit_schedules' => 'owner_id',
                'habit_completions' => 'owner_id',
                'habit_skips' => 'owner_id',
            ]),
            'planner' => new TableExporter('planner', [
                'tasks' => 'owner_id',
                'routine_blocks' => 'owner_id',
                'events' => 'owner_id',
                'event_exceptions' => 'owner_id',
            ]),
            'goals' => new TableExporter('goals', [
                'goals' => 'owner_id',
                'goal_milestones' => 'owner_id',
                'goal_links' => 'owner_id',
            ]),
        ];
        foreach ($exporters as $name => $exporter) {
            $this->app->instance("lifeos.exporter.{$name}", $exporter);
        }
        $this->app->singleton(JournalExporter::class);
        $this->app->singleton(FinanceExporter::class);
        $this->app->tag([...array_map(fn ($n) => "lifeos.exporter.{$n}", array_keys($exporters)), JournalExporter::class, FinanceExporter::class], 'lifeos.exporters');

        // ADR-0008: one key ring per process. Production refuses journal work without LIFEOS_DATA_KEYS.
        $this->app->singleton(DataCipher::class, fn ($app) => DataCipher::fromConfig(config('lifeos.data_keys'), config('app.key'), $app->environment()));

        $this->app->singleton(ExportFileEraser::class);

        $this->app->tag([CareRoutineReminderSource::class, HabitReminderSource::class, TaskReminderSource::class, RoutineBlockReminderSource::class], 'lifeos.reminder_sources');
        $this->app->singleton(ReminderSources::class, fn ($app) => new ReminderSources($app->tagged('lifeos.reminder_sources')));
        $this->app->singleton(FileObjectEraser::class);
        $this->app->tag([ExportFileEraser::class, FileObjectEraser::class], 'lifeos.erasers');
    }

    public function boot(): void
    {
        Event::listen(TimeZoneChanged::class, RezoneReminders::class);

        foreach ([WaterEntry::class, SleepLog::class, Activity::class, ActivityType::class, Meal::class, CareRoutine::class, CareRoutineStep::class, FocusSession::class, Habit::class, Task::class, RoutineBlock::class, CalendarEvent::class, Goal::class, GoalMilestone::class, GoalLink::class, MoodCheckin::class, EmotionTag::class, JournalEntry::class, JournalDraft::class, JournalTag::class, Note::class, ReflectionTemplate::class, Skill::class, Course::class, LibraryItem::class, LearningSession::class, FinanceCategory::class, Expense::class, Income::class, Budget::class, SavingsGoal::class, SavingsContribution::class, AppNotification::class, DataExport::class] as $model) {
            Gate::policy($model, OwnedRecordPolicy::class);
        }
    }
}
