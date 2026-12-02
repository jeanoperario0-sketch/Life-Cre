<?php

namespace App\Domain\Identity\Notifications;

use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\AnonymousNotifiable;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/**
 * Transactional security emails (FR-NOT-004). Generic text only: never member content (FR-NOT-006).
 *
 * Queued on `mail` after the database commit, so a rolled-back change sends nothing and a slow mail provider never
 * blocks the request. Retried up to 5 times with backoff on transport failure (Phase 11). The payload is a template
 * name and an address: no secrets. Link emails (verification, reset, new-email confirmation) stay synchronous
 * because they carry one-time tokens, which must not sit in queue storage or failed_jobs (PB-12).
 */
final class AccountNotice extends Notification implements ShouldQueue
{
    use Queueable;

    public int $tries = 5;

    /** @return list<int> */
    public function backoff(): array
    {
        return [30, 120, 300, 900];
    }

    private const TEMPLATES = [
        'password_changed' => ['Your Life OS password was changed', 'Your password was just changed. If this was not you, reset your password now.'],
        'mfa_enabled' => ['Two-step sign-in is on', 'Two-step sign-in was turned on for your account.'],
        'mfa_disabled' => ['Two-step sign-in is off', 'Two-step sign-in was turned off for your account. If this was not you, reset your password now.'],
        'email_change_requested' => ['Your Life OS email is being changed', 'Someone asked to change the email on your account. If this was not you, reset your password now.'],
        'email_changed' => ['Your Life OS email was changed', 'The email address on your account was changed.'],
        'export_ready' => ['Your Life OS export is ready', 'Your data export is ready. Sign in to download it. The link expires in 24 hours.'],
        'deletion_requested' => ['Your Life OS account will be deleted', 'We received a request to delete your account. You were signed out everywhere. Sign in during the cancellation window to keep your account.'],
        'deletion_completed' => ['Your Life OS account was deleted', 'Your account and its data were deleted.'],
        'email_in_use' => ['Someone tried to use your email', 'Someone tried to change another Life OS account to this email address. No change was made to your account.'],
    ];

    public function __construct(private readonly string $template)
    {
        if (! isset(self::TEMPLATES[$template])) {
            throw new \InvalidArgumentException("Unknown notice {$template}");
        }
        $this->onQueue('mail');
        $this->afterCommit();
    }

    /** @return list<string> */
    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function template(): string
    {
        return $this->template;
    }

    public function toMail(object $notifiable): MailMessage
    {
        [$subject, $line] = self::TEMPLATES[$this->template];

        return (new MailMessage)->subject($subject)->line($line);
    }

    public static function toAddress(string $email, string $template): void
    {
        (new AnonymousNotifiable)->route('mail', $email)->notify(new self($template));
    }
}
