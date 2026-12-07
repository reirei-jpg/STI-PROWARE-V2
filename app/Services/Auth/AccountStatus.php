<?php

namespace App\Services\Auth;

/**
 * What someone who typed the right password is told when their account
 * cannot be used yet, or any more.
 */
final class AccountStatus
{
    public const DEACTIVATED = 'This account has been deactivated. Contact the School Admin.';

    /** The phone app has no page for it, so the website sets the new password. */
    public const TEMPORARY_PASSWORD_ON_PHONE = 'This is a temporary password. Sign in on the PROWARE website to set a new password, then sign in here.';
}
