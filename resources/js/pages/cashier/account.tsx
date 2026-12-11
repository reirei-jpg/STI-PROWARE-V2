import { Form, Head, usePage } from '@inertiajs/react';
import { KeyRound, LoaderCircle, Lock, Save } from 'lucide-react';
import { useRef } from 'react';
import type { ReactNode } from 'react';
import ProfileController from '@/actions/App/Http/Controllers/Settings/ProfileController';
import SecurityController from '@/actions/App/Http/Controllers/Settings/SecurityController';
import InputError from '@/components/input-error';
import { BOX, NAVY, PageTop, SOLID_BUTTON } from '@/components/new-look';
import PasswordInput from '@/components/password-input';
import { useInitials } from '@/hooks/use-initials';
import { UnsavedChangesGuard } from '@/hooks/use-unsaved-changes';
import { cn } from '@/lib/utils';
import type { Auth } from '@/types';

const FIELD =
    'h-11 w-full rounded-[9px] border border-slate-300 bg-white px-3.5 text-base font-semibold text-slate-950 shadow-none transition outline-none placeholder:text-[15px] placeholder:font-normal placeholder:text-slate-400 hover:border-slate-400 focus:border-[#16397f] focus:ring-4 focus:ring-blue-100 focus-visible:border-[#16397f] focus-visible:ring-4 focus-visible:ring-blue-100 aria-invalid:border-red-400 aria-invalid:ring-4 aria-invalid:ring-red-100 md:text-base';

const BIG_BUTTON = cn(
    SOLID_BUTTON,
    'h-11 w-full text-[15px] disabled:pointer-events-none disabled:opacity-60',
);

/**
 * The cashier's Account Settings (11 Dec 2026, from the approved picture):
 * one page with their name and their password.
 */
export default function AccountSettings({
    passwordRules,
}: {
    passwordRules: string;
}) {
    return (
        <div className="space-y-3.5">
            <Head title="Account Settings" />
            <PageTop title="Account Settings" />

            <div className="grid gap-3.5 lg:grid-cols-2">
                <NameBox />
                <PasswordBox passwordRules={passwordRules} />
            </div>
        </div>
    );
}

AccountSettings.layout = { newLook: true, pageName: 'Account Settings' };

/** Who is signed in, and their name to change; the email is shown only. */
function NameBox() {
    const { auth } = usePage<{ auth: Auth }>().props;
    const getInitials = useInitials();

    return (
        <section className={cn(BOX, 'flex flex-col overflow-hidden')}>
            <div className={cn(NAVY, 'flex items-center gap-4 px-5.5 py-3.5')}>
                <span className="flex size-13.5 shrink-0 items-center justify-center rounded-full bg-[#FFD400] text-xl font-bold text-[#0b1f4d]">
                    {getInitials(auth.user.name)}
                </span>
                <div className="min-w-0">
                    <p
                        data-test="account-name"
                        className="truncate text-xl font-bold"
                    >
                        {auth.user.name}
                    </p>
                    <p className="text-sm text-white/80">Cashier</p>
                </div>
            </div>

            <Form
                {...ProfileController.update.form()}
                noValidate
                options={{ preserveScroll: true }}
                setDefaultsOnSuccess
                className="flex flex-1 flex-col px-5.5 pt-4 pb-4.5"
            >
                {({ processing, errors, isDirty }) => (
                    <>
                        <UnsavedChangesGuard dirty={isDirty && !processing} />
                        <Field
                            label="Name"
                            error={errors.name}
                            hint='Shown as "Recorded by" on the payments you record.'
                        >
                            <input
                                name="name"
                                defaultValue={auth.user.name}
                                maxLength={255}
                                autoComplete="name"
                                placeholder="Full name"
                                aria-invalid={Boolean(errors.name)}
                                className={FIELD}
                            />
                        </Field>

                        <div className="mt-3.5 grid gap-1">
                            <span className="text-sm font-medium">Email</span>
                            <p className="flex h-11 items-center gap-2.25 rounded-[9px] border border-slate-200 bg-slate-50 px-3.5 text-base font-semibold text-slate-600">
                                <Lock
                                    size={16}
                                    className="shrink-0 text-slate-400"
                                />
                                <span className="truncate">
                                    {auth.user.email}
                                </span>
                            </p>
                            <span className="text-[13px] text-slate-500">
                                Contact the system administrator to change your
                                email.
                            </span>
                        </div>

                        <div className="mt-auto pt-3.5">
                            <button
                                type="submit"
                                disabled={processing}
                                className={BIG_BUTTON}
                                data-test="update-profile-button"
                            >
                                {processing ? (
                                    <LoaderCircle
                                        size={17}
                                        className="animate-spin"
                                    />
                                ) : (
                                    <Save size={17} />
                                )}
                                Save name
                            </button>
                        </div>
                    </>
                )}
            </Form>
        </section>
    );
}

/** The current password first, then a new one (different from it) twice. */
function PasswordBox({ passwordRules }: { passwordRules: string }) {
    const passwordInput = useRef<HTMLInputElement>(null);
    const currentPasswordInput = useRef<HTMLInputElement>(null);

    return (
        <section className={cn(BOX, 'flex flex-col px-5.5 pt-3.75 pb-4.5')}>
            <h2 className="text-lg font-semibold">Change password</h2>
            <p className="text-sm text-slate-500">
                Use a password only you know.
            </p>

            <Form
                {...SecurityController.update.form()}
                options={{ preserveScroll: true }}
                resetOnError={[
                    'password',
                    'password_confirmation',
                    'current_password',
                ]}
                resetOnSuccess
                onError={(errors) => {
                    if (errors.password) {
                        passwordInput.current?.focus();
                    }

                    if (errors.current_password) {
                        currentPasswordInput.current?.focus();
                    }
                }}
                className="mt-2.75 flex flex-1 flex-col gap-2.75"
            >
                {({ errors, processing, isDirty }) => (
                    <>
                        <UnsavedChangesGuard dirty={isDirty && !processing} />
                        <Field
                            label="Current password"
                            error={errors.current_password}
                        >
                            <PasswordInput
                                ref={currentPasswordInput}
                                name="current_password"
                                autoComplete="current-password"
                                placeholder="Current password"
                                aria-invalid={Boolean(errors.current_password)}
                                className={FIELD}
                            />
                        </Field>

                        <Field
                            label="New password"
                            error={errors.password}
                            hint="At least 8 characters, with a letter, a number and a symbol (e.g. ! @ # $)."
                        >
                            <PasswordInput
                                ref={passwordInput}
                                name="password"
                                autoComplete="new-password"
                                placeholder="New password"
                                passwordrules={passwordRules}
                                aria-invalid={Boolean(errors.password)}
                                className={FIELD}
                            />
                        </Field>

                        <Field
                            label="Type the new password again"
                            error={errors.password_confirmation}
                        >
                            <PasswordInput
                                name="password_confirmation"
                                autoComplete="new-password"
                                placeholder="New password again"
                                passwordrules={passwordRules}
                                aria-invalid={Boolean(
                                    errors.password_confirmation,
                                )}
                                className={FIELD}
                            />
                        </Field>

                        <div className="mt-auto pt-0.75">
                            <button
                                type="submit"
                                disabled={processing}
                                className={BIG_BUTTON}
                                data-test="update-password-button"
                            >
                                {processing ? (
                                    <LoaderCircle
                                        size={17}
                                        className="animate-spin"
                                    />
                                ) : (
                                    <KeyRound size={17} />
                                )}
                                Change password
                            </button>
                        </div>
                    </>
                )}
            </Form>
        </section>
    );
}

/** One field with its name above it, and its hint or what is wrong under it. */
function Field({
    label,
    error,
    hint,
    children,
}: {
    label: string;
    error?: string;
    hint?: string;
    children: ReactNode;
}) {
    return (
        <label className="grid gap-1">
            <span className="text-sm font-medium">{label}</span>
            {children}
            {error ? (
                <InputError message={error} className="text-[13px]" />
            ) : (
                hint && (
                    <span className="text-[13px] text-slate-500">{hint}</span>
                )
            )}
        </label>
    );
}
