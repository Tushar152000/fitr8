import Link from "next/link";
import {
  SUPPORT_QUESTION_STATUSES,
  type AdminSupportQuestionsDto,
  type SupportQuestionStatus,
} from "@fitr8/contracts";
import { Empty, PageHead, smallButton } from "@/components/admin/ui";
import { SupportQuestions } from "@/components/admin/support-questions";
import { cn } from "@/lib/cn";
import { adminServerApi, requireStaff } from "@/lib/admin/server";

export const metadata = { title: "Support questions" };

const TABS: { status: SupportQuestionStatus; label: string }[] = [
  { status: "OPEN", label: "To answer" },
  { status: "ANSWERED", label: "Answered" },
  { status: "IGNORED", label: "Ignored" },
];
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/**
 * Questions the website help bot couldn't answer, most asked first. The team turns them into FAQ
 * answers (docs/CHATBOT.md) and marks them answered, or ignores the ones not worth an answer.
 */
export default async function AdminSupportQuestions({ searchParams }: PageProps<"/admin/support">) {
  const me = await requireStaff();
  if (!me.sections.support.read) {
    return (
      <>
        <PageHead title="Support questions" />
        <Empty>Only admins and editors can see the help bot&rsquo;s unanswered questions.</Empty>
      </>
    );
  }
  const sp = await searchParams;
  const asked = one(sp.status) as SupportQuestionStatus;
  const status = SUPPORT_QUESTION_STATUSES.includes(asked) ? asked : "OPEN";
  const page = Math.min(1000, Math.max(1, Number(one(sp.page)) || 1));
  const data = await adminServerApi<AdminSupportQuestionsDto>(
    `/support/questions?status=${status}&page=${page}`,
  );
  const href = (s: SupportQuestionStatus, p = 1) =>
    `/admin/support?status=${s}${p > 1 ? `&page=${p}` : ""}`;

  return (
    <>
      <PageHead
        title="Support questions"
        lead="What visitors asked the website help bot that it couldn’t answer, most asked first. Add an answer to the FAQ, then mark it answered."
      />
      <nav className="mb-5 flex flex-wrap gap-2" aria-label="Status">
        {TABS.map((t) => (
          <Link
            key={t.status}
            href={href(t.status)}
            aria-current={t.status === status ? "page" : undefined}
            className={cn(smallButton, t.status === status && "border-brand bg-brand/8 text-brand")}
          >
            {t.label}
            {t.status === "OPEN" && (
              <span className="rounded-full bg-chip px-2 text-[12px] font-bold text-ink-2">
                {data.open}
              </span>
            )}
          </Link>
        ))}
      </nav>

      <SupportQuestions
        // A fresh list (and its local state) whenever the tab or page changes.
        key={`${status}-${page}`}
        status={status}
        initial={data.items}
        canManage={me.sections.support.manage}
      />

      {data.pages > 1 && (
        <div className="mt-4 flex items-center justify-end gap-2 text-[14px]">
          {page > 1 && (
            <Link className={smallButton} href={href(status, page - 1)}>
              Previous
            </Link>
          )}
          <span className="text-ink-3">
            Page {data.page} of {data.pages} · {data.total} questions
          </span>
          {page < data.pages && (
            <Link className={smallButton} href={href(status, page + 1)}>
              Next
            </Link>
          )}
        </div>
      )}
    </>
  );
}
