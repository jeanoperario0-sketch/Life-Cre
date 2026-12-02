<?php

namespace App\Domain\Identity\Notifications;

use Illuminate\Bus\Queueable;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/** Confirmation link for an email change (FR-CORE-009). The link itself carries the new address, signed. */
final class ConfirmNewEmail extends Notification
{
    use Queueable;

    public function __construct(private readonly string $url) {}

    /** @return list<string> */
    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function url(): string
    {
        return $this->url;
    }

    public function toMail(object $notifiable): MailMessage
    {
        return (new MailMessage)
            ->subject('Confirm your new Life OS email')
            ->line('Confirm this address to use it for your Life OS account.')
            ->action('Confirm new email', $this->url)
            ->line('The link expires in 24 hours. If you did not ask for this, ignore this email.');
    }
}
