import { Form, Head, Link } from '@inertiajs/react';
import { LockKeyhole } from 'lucide-react';
import { useState } from 'react';
import TemporaryPasswordController from '@/actions/App/Http/Controllers/TemporaryPasswordController';
import {
    AuthField,
    authLinkClasses,
    AuthSubmitButton,
    ShowPasswordButton,
} from '@/components/auth-field';
import { logout } from '@/routes';

/** The only page open after signing in with a temporary password. */
export default function SetPassword({
    passwordRules,
}: {
    passwordRules: string;
}) {
    const [showPassword, setShowPassword] = useState(false);

    return (
        <>
            <Head title="Set a new password" />

            <Form
                {...TemporaryPasswordController.update.form()}
                noValidate
                resetOnSuccess
                className="space-y-4"
            >
                {({ processing, errors }) => (
                    <>
                        <AuthField
                            icon={<LockKeyhole size={17} />}
                            error={errors.password}
                            hint="At least 8 characters, with a letter, a number and a symbol."
                            input={
                                <input
                                    type={showPassword ? 'text' : 'password'}
                                    name="password"
                                    required
                                    autoComplete="new-password"
                                    maxLength={255}
                                    autoFocus
                                    placeholder="New password"
                                    aria-label="New password"
                                    passwordrules={passwordRules}
                                />
                            }
                            trailing={
                                <ShowPasswordButton
                                    shown={showPassword}
                                    onToggle={() =>
                                        setShowPassword((shown) => !shown)
                                    }
                                />
                            }
                        />
                        <AuthField
                            icon={<LockKeyhole size={17} />}
                            input={
                                <input
                                    type={showPassword ? 'text' : 'password'}
                                    name="password_confirmation"
                                    required
                                    autoComplete="new-password"
                                    maxLength={255}
                                    placeholder="Type the new password again"
                                    aria-label="Confirm new password"
                                    passwordrules={passwordRules}
                                />
                            }
                        />

                        <AuthSubmitButton
                            processing={processing}
                            label="Save new password"
                            processingLabel="Saving..."
                            dataTest="set-password-button"
                        />
                    </>
                )}
            </Form>

            <p className="mt-5 text-center text-sm">
                <Link href={logout()} as="button" className={authLinkClasses}>
                    Log out
                </Link>
            </p>
        </>
    );
}

SetPassword.layout = {
    title: 'Set a new password',
    description:
        'You signed in with a temporary password. Choose your own to continue.',
};
