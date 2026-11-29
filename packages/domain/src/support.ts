/**
 * The admin's Support questions section (/admin/support): questions the website help bot couldn't
 * answer, to be turned into FAQ answers. They hold visitor-typed text (sanitised, never tied to a
 * person), so admins and editors, who run content, read and sort them; authors don't.
 */
import type { StaffRole } from "./staff.js";

export type SupportAction =
  /** List the unanswered questions. */
  | "read"
  /** Mark a question answered, ignored or open again. */
  | "manage";

export function supportCan(role: StaffRole, action: SupportAction): boolean {
  switch (action) {
    case "read":
    case "manage":
      return role === "ADMIN" || role === "EDITOR";
  }
}
