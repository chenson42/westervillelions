import { db } from "@/lib/db";
import { membershipApplications } from "@/lib/db/schema";
import { auth } from "@/lib/auth";
import { hasFeature } from "@/lib/permissions-server";
import { FEATURES } from "@/lib/permissions";
import { and, desc, eq, sql, type SQL } from "drizzle-orm";
import Link from "next/link";
import { redirect } from "next/navigation";
import ApplicationActionButtons from "@/components/admin/application-action-buttons";
import {
  APPLICATION_STATUS_LABELS,
  APPLICATION_STATUS_TABS,
  applicationDisplayStatus,
  isApplicationTab,
  type ApplicationDisplayStatus,
} from "@/lib/membership-applications";

const PAGE_SIZE = 20;

const MEMBER_TYPE_LABELS: Record<string, string> = {
  new: "New Member",
  former: "Former Member",
  transfer: "Transfer Member",
  family: "Family Member",
  student: "Student",
  leo: "Leo",
  young_adult: "Young Adult",
};

const STATUS_BADGE: Record<ApplicationDisplayStatus, string> = {
  pending: "bg-yellow-100 text-yellow-800",
  prospective: "bg-blue-100 text-lions-blue",
  approved: "bg-green-100 text-green-800",
  rejected: "bg-red-100 text-red-800",
};

// The member record an approval created, matched by email (the newest, if a
// legacy duplicate exists). Its current status decides Prospective vs Approved.
const matchedMember = (column: "id" | "membership_status") =>
  sql.raw(
    `(select m.${column} from members m where lower(m.email) = lower(trim(membership_applications.email)) order by m.created_at desc limit 1)`
  );

function formatEastern(value: Date | string) {
  return new Date(value).toLocaleString("en-US", {
    timeZone: "America/New_York",
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function Field({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <div>
      <span className="font-medium text-gray-700">{label}: </span>
      {value}
    </div>
  );
}

export default async function AdminMembershipPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; status?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/signin");

  const canManage = await hasFeature(session.user.id, FEATURES.MEMBERSHIP_MANAGE);
  if (!canManage) redirect("/admin");

  const { page: pageParam = "1", status: statusParam = "pending" } = await searchParams;
  const status = isApplicationTab(statusParam) ? statusParam : "pending";
  const page = Math.max(1, parseInt(pageParam) || 1);

  const memberStatusSql = matchedMember("membership_status");
  const conditions: Record<typeof status, SQL | undefined> = {
    all: undefined,
    pending: eq(membershipApplications.status, "pending"),
    rejected: eq(membershipApplications.status, "rejected"),
    prospective: and(
      eq(membershipApplications.status, "approved"),
      sql`${memberStatusSql} = 'prospective'`
    ),
    approved: and(
      eq(membershipApplications.status, "approved"),
      sql`${memberStatusSql} is distinct from 'prospective'`
    ),
  };
  const condition = conditions[status];

  const [applications, [{ count }], [{ pendingCount }]] = await Promise.all([
    db
      .select({
        app: membershipApplications,
        memberId: sql<string | null>`${matchedMember("id")}`,
        memberStatus: sql<string | null>`${memberStatusSql}`,
        reviewerName: sql<string | null>`(select u.name from users u where u.id = ${membershipApplications.reviewedBy})`,
      })
      .from(membershipApplications)
      .where(condition)
      .orderBy(desc(membershipApplications.createdAt))
      .limit(PAGE_SIZE)
      .offset((page - 1) * PAGE_SIZE),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(membershipApplications)
      .where(condition),
    db
      .select({ pendingCount: sql<number>`count(*)::int` })
      .from(membershipApplications)
      .where(eq(membershipApplications.status, "pending")),
  ]);

  const totalPages = Math.ceil(count / PAGE_SIZE);

  function pageUrl(p: number) {
    const params = new URLSearchParams();
    if (status !== "pending") params.set("status", status);
    if (p > 1) params.set("page", String(p));
    return `/admin/membership${params.size > 0 ? `?${params}` : ""}`;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Membership Applications</h1>
          <p className="mt-2 text-gray-600">Review and approve new member applications</p>
        </div>
        {pendingCount > 0 && (
          <span className="inline-flex items-center rounded-full bg-lions-blue px-3 py-1 text-sm font-semibold text-white">
            {pendingCount} pending
          </span>
        )}
      </div>

      {/* Status tabs */}
      <div className="flex gap-2 flex-wrap">
        {APPLICATION_STATUS_TABS.map((tab) => (
          <a
            key={tab.value}
            href={`/admin/membership${tab.value !== "pending" ? `?status=${tab.value}` : ""}`}
            className={`px-4 py-2 rounded-full text-sm font-medium transition ${
              status === tab.value
                ? "bg-lions-blue text-white"
                : "bg-gray-100 text-gray-700 hover:bg-gray-200"
            }`}
          >
            {tab.label}
            {tab.value === "pending" && pendingCount > 0 ? ` (${pendingCount})` : ""}
          </a>
        ))}
      </div>
      {status === "prospective" && (
        <p className="text-sm text-gray-600">
          Approved as prospective: on the club email list, with no portal login or dues yet. Make
          them active on the Members page once they are inducted, and they move to Approved.
        </p>
      )}

      {/* Applications list */}
      {applications.length === 0 ? (
        <div className="bg-gray-50 rounded-2xl p-10 text-center text-gray-500">
          No {status !== "all" ? APPLICATION_STATUS_LABELS[status].toLowerCase() : ""} applications
        </div>
      ) : (
        <div className="space-y-4">
          {applications.map(({ app, memberId, memberStatus, reviewerName }) => {
            const displayStatus = applicationDisplayStatus(app.status, memberStatus);
            const fullName = `${app.firstName} ${app.middleInitial ? `${app.middleInitial}. ` : ""}${app.lastName}${app.suffix ? ` ${app.suffix}` : ""}`;
            const street = app.address;
            const cityLine = [[app.city, app.state].filter(Boolean).join(", "), app.zip]
              .filter(Boolean)
              .join(" ");
            const fullAddress = [street, cityLine, app.country && app.country !== "USA" ? app.country : null]
              .filter(Boolean)
              .join(", ");
            return (
              <div
                key={app.id}
                className={`rounded-2xl border bg-white p-6 shadow-sm ${
                  displayStatus === "pending" ? "border-lions-blue" : "border-gray-200"
                }`}
              >
                <div className="flex flex-col md:flex-row md:items-start gap-6">
                  {/* Applicant info */}
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-3 mb-3">
                      <h3 className="text-lg font-semibold text-gray-900">{fullName}</h3>
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE[displayStatus]}`}
                      >
                        {APPLICATION_STATUS_LABELS[displayStatus]}
                      </span>
                      <span className="inline-flex items-center rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-600">
                        {MEMBER_TYPE_LABELS[app.memberType] ?? app.memberType}
                      </span>
                    </div>

                    <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-500">Contact</h4>
                    <div className="mt-1 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1 text-sm text-gray-600">
                      <div>
                        <span className="font-medium text-gray-700">Email: </span>
                        <a href={`mailto:${app.email}`} className="hover:text-lions-blue">
                          {app.email}
                        </a>
                      </div>
                      <Field label="Phone" value={app.phone} />
                      <Field label="Address" value={fullAddress} />
                    </div>

                    {(app.occupation || app.dateOfBirth || app.gender || app.spouseName || app.sponsorName) && (
                      <>
                        <h4 className="mt-4 text-xs font-semibold uppercase tracking-wide text-gray-500">About</h4>
                        <div className="mt-1 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1 text-sm text-gray-600">
                          <Field label="Occupation" value={app.occupation} />
                          <Field label="Date of birth" value={app.dateOfBirth} />
                          <Field label="Gender" value={app.gender} />
                          <Field label="Spouse" value={app.spouseName} />
                          <Field label="Sponsor" value={app.sponsorName} />
                        </div>
                      </>
                    )}

                    {(app.previousClubName || app.previousClubNumber || app.previousMemberNumber) && (
                      <>
                        <h4 className="mt-4 text-xs font-semibold uppercase tracking-wide text-gray-500">
                          Previous Lions membership
                        </h4>
                        <div className="mt-1 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1 text-sm text-gray-600">
                          <Field label="Club" value={app.previousClubName} />
                          <Field label="Club number" value={app.previousClubNumber} />
                          <Field label="Member number" value={app.previousMemberNumber} />
                        </div>
                      </>
                    )}

                    {app.adminNotes && (
                      <div className="mt-3 p-3 bg-gray-50 rounded text-sm text-gray-700">
                        <span className="font-medium">Notes: </span>
                        {app.adminNotes}
                      </div>
                    )}

                    <div className="mt-4 space-y-1 text-xs text-gray-500">
                      <p>Submitted {formatEastern(app.createdAt)}</p>
                      {app.reviewedAt && (
                        <p>
                          {app.status === "rejected"
                            ? "Rejected"
                            : app.status === "approved" && memberStatus === "prospective"
                              ? "Approved as prospective"
                              : "Approved"}{" "}
                          by {reviewerName ?? "a former user"} on {formatEastern(app.reviewedAt)}
                        </p>
                      )}
                      {app.status === "approved" &&
                        (memberId ? (
                          <p>
                            <Link
                              href={`/admin/members/${memberId}`}
                              className="font-semibold text-lions-blue hover:text-lions-blue-dark focus:outline-none focus:ring-2 focus:ring-lions-blue rounded"
                            >
                              Open member record &rarr;
                            </Link>
                          </p>
                        ) : (
                          <p>No member record matches this email any more.</p>
                        ))}
                    </div>
                  </div>

                  {/* Actions */}
                  {app.status === "pending" && (
                    <div className="w-full md:w-48 flex-shrink-0">
                      <ApplicationActionButtons id={app.id} name={fullName} />
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-sm text-gray-700">
          <p>
            Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, count)} of {count}
          </p>
          <div className="flex gap-2">
            {page > 1 && (
              <a
                href={pageUrl(page - 1)}
                className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-gray-50"
              >
                Previous
              </a>
            )}
            {page < totalPages && (
              <a
                href={pageUrl(page + 1)}
                className="rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-gray-50"
              >
                Next
              </a>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
