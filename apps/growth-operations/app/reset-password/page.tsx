import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { ResetPasswordScreen } from '@aqar/auth/reset-password-screen';

export async function generateMetadata(): Promise<Metadata> {
  const store = await cookies();
  const locale = store.get('locale')?.value === 'en' ? 'en' : 'ar';
  return locale === 'en'
    ? {
        title: 'Reset password · AqarCode Growth & Operations',
        description: 'Sign in to your AqarCode Growth & Operations workspace.',
        robots: { index: false, follow: false },
      }
    : {
        title: 'إعادة تعيين كلمة السر · AqarCode Growth & Operations',
        description: 'إعادة تعيين كلمة السر لمساحة عمل AqarCode Growth & Operations.',
        robots: { index: false, follow: false },
      };
}

/**
 * The public password-reset route, beside the sign-in route and outside the `(app)` group.
 *
 * It renders the shared screen inside the auth layout, so it carries the one main landmark and the
 * five measured regions and none of the workspace chrome. The way back points at this application's
 * own sign-in path, which is `/sign-in` in Growth & Operations and `/login` everywhere else.
 */
export default function ResetPasswordPage() {
  return <ResetPasswordScreen signInHref="/sign-in" />;
}
