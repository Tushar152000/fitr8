import Link from "next/link";
import type { AdminUsersOverviewDto } from "@fitr8/contracts";
import { Empty, formatWhen, PageHead } from "@/components/admin/ui";
import { adminServerApi, requireStaff } from "@/lib/admin/server";

export const metadata = { title: "Users" };

const nf = new Intl.NumberFormat("en-IN");

/**
 * The admin's Users section (2026-11-28): active users (24 h / 7 days / 30 days, web vs app),
 * signups (and the last 14 days), totals, and the 25 most recently active people, each linking to
 * their basics (`/admin/users/[id]`). Admins only.
 */
export default async function AdminUsers() {
  const me = await requireStaff();
  if (!me.sections.users.read) {
    return (
      <>
        <PageHead title="Users" />
        <Empty>Only admins can see users.</Empty>
      </>
    );
  }
  const o = await adminServerApi<AdminUsersOverviewDto>("/users");
  const peak = Math.max(1, ...o.signups.series.map((d) => d.count));

  return (
    <>
      <PageHead
        title="Users"
        lead={`${nf.format(o.totals.users)} accounts · ${nf.format(o.totals.onboarded)} onboarded · ${nf.format(o.totals.premium)} Premium`}
      />

      <h2 className="mb-3 text-[15px] font-bold text-ink-2">Active users</h2>
      <div className="mb-8 grid gap-4 sm:grid-cols-3">
        <Stat label="Today (last 24 h)" value={o.active.day} />
        <Stat
          label="This week (7 days)"
          value={o.active.week}
          sub={`${nf.format(o.active.appWeek)} app · ${nf.format(o.active.webWeek)} web`}
        />
        <Stat label="This month (30 days)" value={o.active.month} />
      </div>

      <h2 className="mb-3 text-[15px] font-bold text-ink-2">Signups</h2>
      <div className="mb-8 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-1">
          <Stat label="Last 24 h" value={o.signups.day} />
          <Stat label="Last 7 days" value={o.signups.week} />
          <Stat label="Last 30 days" value={o.signups.month} />
        </div>
        <div className="rounded-card border border-line bg-surface p-5">
          <p className="mb-4 text-[13px] font-semibold text-ink-3">
            New accounts per day · last 14 days (UTC)
          </p>
          <div
            className="flex h-40 items-end gap-1.5"
            role="img"
            aria-label="New accounts per day for the last 14 days"
          >
            {o.signups.series.map((d) => (
              <div
                key={d.date}
                className="flex h-full flex-1 flex-col items-center justify-end gap-1.5"
              >
                <span className="text-[11px] font-semibold text-ink-2 tabular-nums">
                  {d.count || ""}
                </span>
                <span
                  className="w-full rounded-t-md bg-brand"
                  style={{
                    height: `${Math.max(d.count ? 6 : 2, (d.count / peak) * 100)}%`,
                    opacity: d.count ? 1 : 0.25,
                  }}
                />
                <span className="text-[10px] text-ink-3 tabular-nums">{d.date.slice(8)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <h2 className="mb-3 text-[15px] font-bold text-ink-2">Recently active</h2>
      {o.recent.length === 0 ? (
        <Empty>No one has signed in yet.</Empty>
      ) : (
        <div className="overflow-x-auto rounded-card border border-line bg-surface">
          <table className="w-full text-left text-[14px]">
            <thead className="text-[12px] text-ink-3">
              <tr className="border-b border-line">
                <th className="px-4 py-3 font-semibold">Person</th>
                <th className="px-4 py-3 font-semibold">Last seen</th>
                <th className="px-4 py-3 font-semibold">On</th>
                <th className="px-4 py-3 font-semibold">Plan</th>
                <th className="px-4 py-3 font-semibold">Joined</th>
              </tr>
            </thead>
            <tbody>
              {o.recent.map((r) => (
                <tr key={r.id} className="border-b border-line last:border-0">
                  <td className="px-4 py-3">
                    <Link
                      href={`/admin/users/${r.id}`}
                      className="font-semibold text-ink hover:text-brand"
                    >
                      {r.name ?? "No name"}
                    </Link>
                    {r.email && (
                      <a
                        href={`mailto:${r.email}`}
                        className="text-[12px] text-ink-3 hover:text-brand"
                      >
                        {r.email}
                      </a>
                    )}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-ink-2">
                    {formatWhen(r.lastSeenAt)}
                  </td>
                  <td className="px-4 py-3 text-ink-2">{r.client === "MOBILE" ? "App" : "Web"}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex h-6 items-center rounded-full px-2.5 text-[12px] font-bold ${r.plan === "PRO" ? "bg-brand text-white" : "bg-chip text-ink-2"}`}
                    >
                      {r.plan === "PRO" ? "Premium" : "Free"}
                    </span>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-ink-3">
                    {formatWhen(r.joinedAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mt-4 text-[12px] text-ink-3">
        Active = signed in and used FITR8 in that window. Last seen is refreshed at most once a day
        per device.
      </p>
    </>
  );
}

function Stat({ label, value, sub }: { label: string; value: number; sub?: string }) {
  return (
    <div className="rounded-card border border-line bg-surface p-5">
      <p className="text-[13px] font-semibold text-ink-3">{label}</p>
      <p className="mt-1 text-[32px] leading-none font-bold text-ink tabular-nums">
        {nf.format(value)}
      </p>
      {sub && <p className="mt-2 text-[12px] text-ink-3 tabular-nums">{sub}</p>}
    </div>
  );
}
