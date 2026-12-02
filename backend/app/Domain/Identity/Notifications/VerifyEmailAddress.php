<?php

namespace App\Domain\Identity\Notifications;

use App\Domain\Identity\Models\User;
use Illuminate\Bus\Queueable;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\URL;

/** Signed, expiring verification link (FR-CORE-001, P-01). No stored token. */
final class VerifyEmailAddress extends Notification
{
    use Queueable;

    /** @return list<string> */
    public function via(User $notifiable): array
    {
        return ['mail'];
    }

    public function url(User $notifiable): string
    {
        return URL::temporarySignedRoute(
            'auth.verification.verify',
            Carbon::now()->addMinutes((int) config('lifeos.verification_link_minutes')),
            ['id' => $notifiable->id, 'hash' => sha1($notifiable->email)],
        );
    }

    public function toMail(User $notifiable): MailMessage
    {
        return (new MailMessage)
            ->subject('Confirm your email for Life OS')
            ->line('Confirm this address to finish setting up your account.')
            ->action('Confirm email', $this->url($notifiable))
            ->line('The link expires in 24 hours. If you did not create an account, ignore this email.');
    }
}
