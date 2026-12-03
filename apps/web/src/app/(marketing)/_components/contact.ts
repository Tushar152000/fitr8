import { CONTACT_MESSAGE_MAX } from "@/lib/contracts-lite";

/**
 * Public contact details (footer, contact section, Privacy, Terms) and the contact form checks.
 * Email only: no postal address or company legal name is published (user decision 2026-11-30).
 */
export const CONTACT_EMAIL = "askfitr8@gmail.com";

export type ContactFields = { name: string; email: string; message: string };
export type ContactErrors = Partial<Record<keyof ContactFields, string>>;

const TOO_LONG = "That’s a bit long; please shorten it.";
/** Zod's email pattern, as `ContactMessageSchema` uses it. */
const EMAIL =
  /^(?:[A-Za-z0-9_'+\-]+\.)*[A-Za-z0-9_'+\-]*[A-Za-z0-9_+-]@(?:[A-Za-z0-9][A-Za-z0-9\-]*\.)+[A-Za-z]{2,}$/;

/**
 * The contact form's checks: the same rules and wording as `ContactMessageSchema` (the API
 * enforces that schema), written as plain checks so the page doesn't ship Zod to the browser
 * (2026-12-04). `contact.test.ts` compares the two. The first problem per field; an empty object
 * means it can be sent.
 */
export function validateContact(f: ContactFields): ContactErrors {
  const errors: ContactErrors = {};
  const name = f.name.trim();
  if (!name) errors.name = "Tell us your name.";
  else if (name.length > 100) errors.name = TOO_LONG;
  else if (/[\r\n]/.test(name)) errors.name = "Use one line for your name.";

  const email = f.email.trim();
  if (!EMAIL.test(email)) errors.email = "Enter an email we can reply to.";
  else if (email.length > 254) errors.email = TOO_LONG;

  const message = f.message.trim();
  if (message.length < 10) errors.message = "Write a little more so we can help.";
  else if (message.length > CONTACT_MESSAGE_MAX) errors.message = TOO_LONG;
  return errors;
}
