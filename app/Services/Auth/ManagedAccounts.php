<?php

namespace App\Services\Auth;

use App\Enums\UserRole;
use App\Models\User;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;

/**
 * Whose accounts a staff member manages (7 Dec 2026): the PROWARE Specialist
 * the students and STI staff, the School Admin the Specialist and the
 * cashiers. The Specialist never manages a cashier, so the person who
 * releases the items can never sign in as the one who records the payments.
 *
 * @phpstan-type AccountRow array{id: int, name: string, email: string, id_number: string|null, role_label: string, is_buyer: bool, is_last_specialist: bool, status: string, locked_until: string|null, locks_today: int}
 */
final class ManagedAccounts
{
    public const PER_PAGE = 10;

    /** Letters and digits that are not mistaken for one another when read aloud or typed. */
    private const LETTERS = 'abcdefghjkmnpqrstuvwxyz';

    private const DIGITS = '23456789';

    /**
     * @return list<UserRole>
     */
    public static function rolesFor(User $staff): array
    {
        return match ($staff->role) {
            UserRole::Specialist => [UserRole::Student, UserRole::Employee],
            UserRole::SchoolAdmin => [UserRole::Specialist, UserRole::Cashier],
            default => [],
        };
    }

    /**
     * Nobody manages their own account here.
     */
    public static function canManage(User $staff, User $owner): bool
    {
        return $staff->id !== $owner->id && in_array($owner->role, self::rolesFor($staff), true);
    }

    /**
     * The only active PROWARE Specialist: never deactivated, so someone
     * always runs PROWARE.
     */
    public static function isLastSpecialist(User $owner): bool
    {
        return $owner->isSpecialist()
            && ! $owner->isDeactivated()
            && ! User::query()->where('role', UserRole::Specialist)->whereNull('deactivated_at')->whereKeyNot($owner->id)->exists();
    }

    /**
     * The User Accounts filters of $staff. Only staff accounts are
     * deactivated, so the Specialist's list has no Deactivated.
     *
     * @return list<string>
     */
    public static function choicesFor(User $staff): array
    {
        return [
            'all',
            ...array_map(fn (UserRole $role): string => $role->value, self::rolesFor($staff)),
            'locked',
            ...($staff->isSchoolAdmin() ? ['deactivated'] : []),
        ];
    }

    /**
     * The accounts by name, searched by name, email or ID number, with how
     * many each filter has.
     *
     * @return array{rows: LengthAwarePaginator<int, AccountRow>, counts: array<string, int>}
     */
    public static function list(User $staff, string $show, ?string $search): array
    {
        $counts = [];

        foreach (self::choicesFor($staff) as $choice) {
            $counts[$choice] = self::query($staff, $choice)->count();
        }

        $rows = self::query($staff, $show)
            ->when($search, fn (Builder $query, string $text) => $query->where(fn (Builder $matching) => $matching
                ->whereLike('name', "%{$text}%")
                ->orWhereLike('email', "%{$text}%")
                ->orWhereLike('student_id', "%{$text}%")
                ->orWhereLike('employee_id', "%{$text}%")))
            ->orderBy('name')
            ->orderBy('id')
            ->paginate(self::PER_PAGE)
            ->withQueryString()
            ->through(fn (User $owner): array => self::row($owner));

        return ['rows' => $rows, 'counts' => $counts];
    }

    /**
     * Gives the account a temporary password, returned once and never kept
     * as text. Its lock ends, it is signed out everywhere, and the owner
     * must set their own password at the next sign-in.
     */
    public static function resetPassword(User $staff, User $owner): string
    {
        $password = self::temporaryPassword();

        if (SignInLock::isLocked($owner)) {
            SignInLock::unlock($staff, $owner);
        }

        SignInLock::clear($owner);
        $owner->forceFill([
            'password' => $password,
            'temporary_password_at' => now(),
            'temporary_password_by' => $staff->id,
        ])->save();
        SignOutOtherDevices::handle($owner);

        return $password;
    }

    /**
     * e.g. "kmtr-4827-hnwq": meets PROWARE's password rules and is easy to
     * read out and type.
     */
    public static function temporaryPassword(): string
    {
        return self::pick(self::LETTERS).'-'.self::pick(self::DIGITS).'-'.self::pick(self::LETTERS);
    }

    private static function pick(string $characters): string
    {
        $picked = '';

        for ($index = 0; $index < 4; $index++) {
            $picked .= $characters[random_int(0, strlen($characters) - 1)];
        }

        return $picked;
    }

    /**
     * @return Builder<User>
     */
    private static function query(User $staff, string $show): Builder
    {
        return User::query()
            ->whereIn('role', self::rolesFor($staff))
            ->whereKeyNot($staff->id)
            ->when(UserRole::tryFrom($show), fn (Builder $query, UserRole $role) => $query->where('role', $role))
            ->when($show === 'locked', fn (Builder $query) => $query->where('locked_until', '>', now())->whereNull('deactivated_at'))
            ->when($show === 'deactivated', fn (Builder $query) => $query->whereNotNull('deactivated_at'));
    }

    /**
     * @return AccountRow
     */
    private static function row(User $owner): array
    {
        $status = match (true) {
            $owner->isDeactivated() => 'deactivated',
            SignInLock::isLocked($owner) => 'locked',
            default => 'active',
        };

        return [
            'id' => $owner->id,
            'name' => $owner->name,
            'email' => $owner->email,
            'id_number' => $owner->isBuyer() ? $owner->idNumber() : null,
            'role_label' => $owner->role->label(),
            'is_buyer' => $owner->isBuyer(),
            'is_last_specialist' => self::isLastSpecialist($owner),
            'status' => $status,
            'locked_until' => $status === 'locked' ? $owner->locked_until->toIso8601String() : null,
            'locks_today' => $status === 'locked' ? SignInLock::locksToday($owner) : 0,
        ];
    }
}
