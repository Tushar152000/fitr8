/**
 * Onboarding and sign-in button styles. A plain module on purpose: server components (plan, get the
 * app, /home) import these, and a string exported from a "use client" file reaches the server as a
 * client reference, not as the string.
 *
 * Each export is complete: use one per element. `cn()` only joins classes (no conflict merging), so
 * combining two of these would leave both colour sets fighting.
 */

/** Shared shape: full-width 54 px pill that lifts on hover and presses in on click. */
const pill =
  "inline-flex h-[54px] w-full shrink-0 items-center justify-center gap-2 rounded-full px-6 font-semibold transition-[transform,filter,background-color] duration-150 hover:-translate-y-px active:scale-[0.98] disabled:translate-y-0 disabled:scale-100 disabled:opacity-70";

/** Primary: the site's lime CTA (dark theme, like the landing and /premium buttons). */
export const onboardingButton = `${pill} bg-fitr8 text-on-brand hover:bg-brand-hover`;
