<?php

namespace App\Domain\Identity\Notifications;

use App\Domain\Identity\Models\User;
use Illuminate\Bus\Queueable;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/** Single-use reset link to the web app (FR-CORE-005, P-02). The broker stores only a hash. */
final class ResetPasswordLink extends Notification
{
    use Queueable;

    public function __construct(#[\SensitiveParameter] private readonly string $token) {}

    /** @return list<string> */
    public function via(User $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(User $notifiable): MailMessage
    {
        $url = rtrim((string) config('lifeos.frontend_url'), '/').'/reset-password?'.http_build_query([
            'token' => $this->token,
            'email' => $notifiable->email,
        ]);

        return (new MailMessage)
            ->subject('Reset your Life OS password')
            ->line('Use this link to choose a new password. It works once and expires in 60 minutes.')
            ->action('Choose a new password', $url)
            ->line('If you did not ask for this, ignore this email. Your password stays the same.');
    }
}
