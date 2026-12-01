import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { AdminUserDetailDto } from "@fitr8/contracts";
import { Empty, formatWhen, PageHead } from "@/components/admin/ui";
import { adminServerApi, requireStaff } from "@/lib/admin/server";
import { ApiError } from "@/lib/server/api";
import { RestoreAccount } from "./restore-account";

export const metadata = { title: "User" };

const GOAL = {
  FAT_LOSS: "Lose fat",
  MUSCLE_GAIN: "Build muscle",
  RECOMPOSITION: "Recomposition",
} as const;
const STORE: Record<string, string> = {
  APP_STORE: "App Store",
  PLAY_STORE: "Google Play",
  TEST: "Test purchase",
};
const nf = new Intl.NumberFormat("en-IN");
const date = (ymd: string) =>
  new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${ymd}T00:00:00Z`));

/**
 * One person's basics for admins (2026-11-28): account, plan, goal kind and dates, how much they
 * use FITR8, signed-in devices. No health values or meal contents by design.
 */
export default async function AdminUser({ params }: PageProps<"/admin/users/[id]">) {
  const [{ id }, me] = await Promise.all([params, requireStaff()]);
  if (!me.sections.users.read) {
    return (
      <>
        <PageHead title="User" />
        <Empty>Only admins can see users.</Empty>
      </>
    );
  }
  const u = await adminServerApi<AdminUserDetailDto>(`/users/${encodeURIComponent(id)}`).catch(
    (err) => {
      if (err instanceof ApiError && err.status === 404) return null;
      throw err;
    },
  );
  if (!u) notFound();

  const name = [u.name, u.lastName].filter(Boolean).join(" ") || "No name";
  const plan =
    u.plan.plan === "PRO"
      ? u.plan.lifetime
        ? "Premium · lifetime"
        : `Premium · ${u.plan.willRenew ? "renews" : "ends"} ${u.plan.proUntil ? formatWhen(u.plan.proUntil) : ""}`
      : u.plan.proUntil
        ? `Free · Premium ended ${formatWhen(u.plan.proUntil)}`
        : "Free";

  return (
    <>
      <Link
        href="/admin/users"
        className="mb-4 inline-flex items-center gap-1.5 text-[13px] font-semibold text-ink-3 hover:text-brand"
      >
        <ArrowLeft className="size-4" aria-hidden />
        Users
      </Link>
      <PageHead
        title={name}
        lead={`Joined ${formatWhen(u.joinedAt)} · ${u.plan.plan === "PRO" ? "Premium" : "Free"}`}
      />

      {u.deleteAfter && me.sections.users.read && (
        <RestoreAccount userId={u.id} deleteAfter={u.deleteAfter} />
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Account">
          <Row
            label="Email"
            value={
              u.email ? (
                <a href={`mailto:${u.email}`} className="hover:text-brand">
                  {u.email}
                </a>
              ) : (
                "—"
              )
            }
          />
          <Row label="Phone" value={u.phone ?? "—"} />
          <Row label="Joined" value={formatWhen(u.joinedAt)} />
          <Row label="Onboarded" value={u.onboardedAt ? formatWhen(u.onboardedAt) : "Not yet"} />
          <Row label="Timezone" value={u.timezone ?? "—"} />
          <Row label="User id" value={<code className="text-[12px]">{u.id}</code>} />
        </Section>

        <Section title="Plan & goal">
          <Row label="Plan" value={plan} />
          {u.plan.store && <Row label="Bought in" value={STORE[u.plan.store] ?? u.plan.store} />}
          <Row label="Goal" value={u.goal ? GOAL[u.goal.type] : "No active goal"} />
          {u.goal && (
            <Row
              label="Goal dates"
              value={`${date(u.goal.startDate)} → ${date(u.goal.targetDate)}`}
            />
          )}
        </Section>

        <Section title="Usage">
          <Row
            label="Meals logged"
            value={`${nf.format(u.usage.mealsLogged)} · ${nf.format(u.usage.mealsLast7Days)} in the last 7 days`}
          />
          <Row
            label="Last meal"
            value={u.usage.lastMealAt ? formatWhen(u.usage.lastMealAt) : "None yet"}
          />
          <Row label="Water logs" value={nf.format(u.usage.waterLogs)} />
          <Row label="Workouts logged" value={nf.format(u.usage.workoutsLogged)} />
          <Row label="Coach messages" value={nf.format(u.usage.coachMessages)} />
        </Section>

        <Section title="Signed-in devices">
          {u.sessions.length === 0 ? (
            <p className="text-[14px] text-ink-3">Not signed in anywhere.</p>
          ) : (
            u.sessions.map((s, i) => (
              <Row
                key={i}
                label={s.client === "MOBILE" ? "App" : "Web"}
                value={
                  <span>
                    Last seen {formatWhen(s.lastSeenAt)}
                    <span className="block text-[12px] text-ink-3">
                      Signed in {formatWhen(s.createdAt)}
                      {s.userAgent ? ` · ${s.userAgent.slice(0, 60)}` : ""}
                    </span>
                  </span>
                }
              />
            ))
          )}
        </Section>
      </div>
      <p className="mt-4 text-[12px] text-ink-3">
        Basics only: health numbers (weight, measurements, health-app data) and meal contents are
        not shown here.
      </p>
    </>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-card border border-line bg-surface p-5">
      <h2 className="mb-3 text-[15px] font-bold text-ink">{title}</h2>
      <dl className="flex flex-col divide-y divide-line">{children}</dl>
    </section>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5 text-[14px]">
      <dt className="text-ink-3">{label}</dt>
      <dd className="text-right font-medium text-ink">{value}</dd>
    </div>
  );
}
