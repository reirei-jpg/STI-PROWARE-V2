<?php

use App\Enums\UserRole;
use App\Models\AccountLock;
use App\Models\Setting;
use App\Models\User;
use App\Services\Auth\ManagedAccounts;
use App\Services\Auth\SignInLock;
use Illuminate\Support\Facades\Hash;
use Inertia\Testing\AssertableInertia as Assert;

beforeEach(function () {
    $this->specialist = User::factory()->specialist()->create(['name' => 'Carlo Mendoza']);
    $this->schoolAdmin = User::factory()->schoolAdmin()->create(['name' => 'Liza Garcia']);
    $this->cashier = User::factory()->create(['name' => 'Cashier 1', 'role' => UserRole::Cashier]);
    $this->student = User::factory()->student()->create(['name' => 'Juan Dela Cruz', 'email' => 'delacruz.123456@sti.edu.ph', 'student_id' => '02000123456']);
});

test('the Specialist sees only students and STI staff, filtered and searched', function () {
    $staffBuyer = User::factory()->create(['name' => 'Joel Manalo', 'role' => UserRole::Employee, 'employee_id' => 'EMP-0200']);
    $staffBuyer->forceFill(['locked_until' => now()->addMinutes(10)])->save();

    $this->actingAs($this->specialist)->get(route('maintenance.index', ['tab' => 'accounts']))->assertInertia(fn (Assert $page) => $page
        ->component('maintenance/index')
        ->where('tab', 'accounts')
        ->where('accounts.counts', ['all' => 2, 'student' => 1, 'employee' => 1, 'locked' => 1])
        ->has('accounts.rows.data', 2));

    $this->get(route('maintenance.index', ['tab' => 'accounts', 'show' => 'locked']))->assertInertia(fn (Assert $page) => $page
        ->has('accounts.rows.data', 1)
        ->where('accounts.rows.data.0.name', 'Joel Manalo')
        ->where('accounts.rows.data.0.status', 'locked'));

    foreach (['02000123456', 'DELACRUZ', 'juan'] as $search) {
        $this->get(route('maintenance.index', ['tab' => 'accounts', 'search' => $search]))->assertInertia(fn (Assert $page) => $page
            ->has('accounts.rows.data', 1)
            ->where('accounts.rows.data.0.name', 'Juan Dela Cruz')
            ->where('accounts.rows.data.0.id_number', '02000123456'));
    }
});

test('the School Admin sees only the Specialist and the cashiers', function () {
    $this->cashier->forceFill(['deactivated_at' => now()])->save();

    $this->actingAs($this->schoolAdmin)->get(route('user-accounts.index'))->assertInertia(fn (Assert $page) => $page
        ->component('user-accounts/index')
        ->where('accounts.counts', ['all' => 2, 'specialist' => 1, 'cashier' => 1, 'locked' => 0, 'deactivated' => 1])
        ->where('accounts.rows.data.0.name', 'Carlo Mendoza')
        ->where('accounts.rows.data.0.status', 'active')
        ->where('accounts.rows.data.1.status', 'deactivated'));
});

test('a wrong filter opens the list without it and says what to choose', function () {
    $this->actingAs($this->specialist)->get(route('maintenance.index', ['show' => 'cashier']))
        ->assertRedirect(route('maintenance.index'))
        ->assertInertiaFlash('toast.message', 'Choose All, Students, STI Staff or Locked. The list is shown without its filters.');
    $this->actingAs($this->schoolAdmin)->get(route('user-accounts.index', ['show' => 'student']))
        ->assertRedirect(route('user-accounts.index'))
        ->assertInertiaFlash('toast.message', 'Choose All, Specialist, Cashier, Locked or Deactivated. The list is shown without its filters.');
});

test('a reset gives a temporary password once, ends the lock and signs the account out everywhere', function () {
    $this->student->createToken('Pixel 8');
    $this->student->forceFill(['locked_until' => now()->addMinutes(10)])->save();
    AccountLock::query()->create(['user_id' => $this->student->id, 'locked_until' => now()->addMinutes(10)]);

    $response = $this->actingAs($this->specialist)->postJson(route('user-accounts.reset-password', $this->student))
        ->assertOk()
        ->assertJsonPath('name', 'Juan Dela Cruz');

    $password = $response->json('temporary_password');
    $student = $this->student->refresh();
    expect($password)->toMatch('/^[a-z]{4}-[2-9]{4}-[a-z]{4}$/')
        ->and(Hash::check($password, $student->password))->toBeTrue()
        ->and($student->hasTemporaryPassword())->toBeTrue()
        ->and($student->temporary_password_by)->toBe($this->specialist->id)
        ->and(SignInLock::isLocked($student))->toBeFalse()
        ->and($student->tokens()->count())->toBe(0)
        ->and(AccountLock::sole()->unlocked_by)->toBe($this->specialist->id);
});

test('each role resets only the accounts it manages', function (string $staff, string $owner) {
    $this->actingAs($this->{$staff})->postJson(route('user-accounts.reset-password', $this->{$owner}))->assertForbidden();

    expect($this->{$owner}->refresh()->hasTemporaryPassword())->toBeFalse();
})->with([
    'Specialist, cashier' => ['specialist', 'cashier'],
    'Specialist, School Admin' => ['specialist', 'schoolAdmin'],
    'Specialist, own account' => ['specialist', 'specialist'],
    'School Admin, student' => ['schoolAdmin', 'student'],
    'School Admin, own account' => ['schoolAdmin', 'schoolAdmin'],
    'cashier, student' => ['cashier', 'student'],
    'student, Specialist' => ['student', 'specialist'],
]);

test('someone with a temporary password can only set a new one, then uses PROWARE as usual', function () {
    $temporary = ManagedAccounts::resetPassword($this->specialist, $this->student);

    $this->post(route('login.store'), ['email' => $this->student->email, 'password' => $temporary])->assertSessionHasNoErrors();
    $this->assertAuthenticatedAs($this->student);

    $this->get(route('home'))->assertRedirect(route('temporary-password.edit'));
    $this->get(route('my-orders.index'))->assertRedirect(route('temporary-password.edit'));
    $this->getJson(route('my-orders.index'))->assertForbidden();
    $this->get(route('temporary-password.edit'))->assertInertia(fn (Assert $page) => $page->component('auth/set-password'));

    $save = fn (string $password, ?string $again = null) => $this->put(route('temporary-password.update'), ['password' => $password, 'password_confirmation' => $again ?? $password]);
    $save('')->assertSessionHasErrors(['password' => 'Enter a password.']);
    $save('short1!')->assertSessionHasErrors(['password' => 'Your password must be at least 8 characters.']);
    $save('Student@2026!', 'Student@2027!')->assertSessionHasErrors(['password' => 'The password confirmation does not match.']);
    $save($temporary)->assertSessionHasErrors(['password' => 'Choose a password different from the temporary password.']);
    expect($this->student->refresh()->hasTemporaryPassword())->toBeTrue();

    $save('Student@2026!')
        ->assertRedirect(route('dashboard'))
        ->assertInertiaFlash('toast.message', 'Your new password has been saved.');
    expect($this->student->refresh()->hasTemporaryPassword())->toBeFalse()
        ->and(Hash::check('Student@2026!', $this->student->password))->toBeTrue();

    $this->get(route('home'))->assertOk();
    // Used once only: My Account changes it from now on, with the current password.
    $save('Another@2026!')->assertRedirect(route('dashboard'));
    expect(Hash::check('Student@2026!', $this->student->refresh()->password))->toBeTrue();
});

test('the phone app sends someone with a temporary password to the website', function () {
    $temporary = ManagedAccounts::resetPassword($this->specialist, $this->student);

    $this->postJson(route('api.v1.auth.login'), ['email' => $this->student->email, 'password' => $temporary, 'device_name' => 'Pixel 8'])
        ->assertJsonValidationErrors(['email' => 'This is a temporary password. Sign in on the PROWARE website to set a new password, then sign in here.']);
    expect($this->student->tokens()->count())->toBe(0);
});

test('the School Admin adds a cashier who signs in with the temporary password', function () {
    $response = $this->actingAs($this->schoolAdmin)
        ->postJson(route('user-accounts.store'), ['role' => 'cashier', 'name' => '  Cashier   2 ', 'email' => 'Cashier2@proware.sti.edu.ph'])
        ->assertOk();

    $account = User::query()->where('email', 'cashier2@proware.sti.edu.ph')->sole();
    expect($account->name)->toBe('Cashier 2')
        ->and($account->isCashier())->toBeTrue()
        ->and($account->hasVerifiedEmail())->toBeTrue();

    auth()->logout();
    $this->post(route('login.store'), ['email' => $account->email, 'password' => $response->json('temporary_password')])->assertSessionHasNoErrors();
    $this->get(route('cashier.index'))->assertRedirect(route('temporary-password.edit'));
});

test('adding an account explains what is wrong', function (array $input, string $field, string $message) {
    $this->actingAs($this->schoolAdmin)
        ->postJson(route('user-accounts.store'), [...['role' => 'cashier', 'name' => 'Cashier 2', 'email' => 'cashier2@proware.sti.edu.ph'], ...$input])
        ->assertJsonValidationErrors([$field => $message]);

    expect(User::query()->count())->toBe(4);
})->with([
    'no role' => [['role' => ''], 'role', 'Choose PROWARE Specialist or Cashier.'],
    'a role not theirs to add' => [['role' => 'school_admin'], 'role', 'Choose PROWARE Specialist or Cashier.'],
    'no name' => [['name' => ' '], 'name', 'Enter the full name.'],
    'a wrong name' => [['name' => '<b>Cashier</b>'], 'name', 'The name may only contain letters, numbers, spaces, periods, hyphens and apostrophes.'],
    'no email' => [['email' => ''], 'email', 'Enter the STI email.'],
    'a wrong email' => [['email' => 'cashier2'], 'email', 'Enter a valid email address.'],
    'not an STI email' => [['email' => 'cashier2@gmail.com'], 'email', 'Use an STI email, ending in sti.edu.ph.'],
    'a used email' => [['email' => 'DELACRUZ.123456@sti.edu.ph'], 'email', 'An account already uses this email.'],
]);

test('a deactivated cashier is signed out and cannot sign in until activated', function () {
    $this->cashier->createToken('Pixel 8');
    $credentials = ['email' => $this->cashier->email, 'password' => 'password'];
    $message = 'This account has been deactivated. Contact the School Admin.';

    $this->actingAs($this->schoolAdmin)->post(route('user-accounts.deactivate', $this->cashier))
        ->assertInertiaFlash('toast.message', "Cashier 1's account has been deactivated.");
    expect($this->cashier->refresh())->deactivated_by->toBe($this->schoolAdmin->id)
        ->and($this->cashier->tokens()->count())->toBe(0);
    $this->postJson(route('user-accounts.reset-password', $this->cashier))
        ->assertJsonValidationErrors(['account' => "Cashier 1's account is deactivated. Activate it before you reset the password."]);

    // A page still open is signed out.
    $this->actingAs($this->cashier)->get(route('cashier.index'))->assertRedirect(route('login'))->assertSessionHasErrors(['email' => $message]);
    $this->assertGuest();

    $this->post(route('login.store'), $credentials)->assertSessionHasErrors(['email' => $message]);
    $this->postJson(route('api.v1.auth.login'), [...$credentials, 'device_name' => 'Pixel 8'])->assertJsonValidationErrors(['email' => $message]);
    $this->assertGuest();

    $this->actingAs($this->schoolAdmin)->post(route('user-accounts.activate', $this->cashier))
        ->assertInertiaFlash('toast.message', "Cashier 1's account has been activated.");
    auth()->logout();
    $this->post(route('login.store'), $credentials)->assertSessionHasNoErrors();
    $this->assertAuthenticatedAs($this->cashier);
});

test('the last active PROWARE Specialist cannot be deactivated', function () {
    $other = User::factory()->specialist()->create(['deactivated_at' => now()]);

    $this->actingAs($this->schoolAdmin)->post(route('user-accounts.deactivate', $this->specialist))
        ->assertInertiaFlash('toast.message', 'Add another PROWARE Specialist account before you deactivate this one.');
    expect($this->specialist->refresh()->isDeactivated())->toBeFalse();
    $this->get(route('user-accounts.index', ['search' => 'Carlo']))->assertInertia(fn (Assert $page) => $page->where('accounts.rows.data.0.is_last_specialist', true));

    $other->forceFill(['deactivated_at' => null])->save();
    $this->post(route('user-accounts.deactivate', $this->specialist));
    expect($this->specialist->refresh()->isDeactivated())->toBeTrue();
});

test('only the School Admin opens User Accounts, adds accounts and deactivates them', function (string $role) {
    $this->actingAs($this->{$role});

    $this->get(route('user-accounts.index'))->assertForbidden();
    $this->postJson(route('user-accounts.store'), ['role' => 'cashier', 'name' => 'Cashier 2', 'email' => 'cashier2@proware.sti.edu.ph'])->assertForbidden();
    $this->post(route('user-accounts.deactivate', $this->cashier))->assertForbidden();
    $this->post(route('user-accounts.activate', $this->cashier))->assertForbidden();
})->with(['specialist', 'cashier', 'student']);

test('the Specialist sets the slow-moving rule', function (string $route, string $field, string $key, string $tooMany, string $error, string $saved) {
    $this->actingAs($this->specialist);

    foreach (['', '0', '2.5', 'many', $tooMany] as $wrong) {
        $this->patch(route($route), [$field => $wrong])->assertSessionHasErrors([$field => $error]);
    }

    $this->patch(route($route), [$field => '9'])->assertInertiaFlash('toast.message', $saved);
    expect(Setting::integer($key, 0))->toBe(9);

    $this->actingAs($this->schoolAdmin)->patch(route($route), [$field => '9'])->assertForbidden();
})->with([
    'threshold' => ['maintenance.slow-moving-pieces', 'slow_moving_pieces', Setting::SLOW_MOVING_PIECES, '101', 'Enter a whole number from 1 to 100.', 'Slow-Moving Threshold has been updated to 9 pieces.'],
    'review period' => ['maintenance.slow-moving-days', 'slow_moving_days', Setting::SLOW_MOVING_DAYS, '366', 'Enter a whole number of days from 1 to 365.', 'Slow-Moving Review Period has been updated to 9 days.'],
]);
