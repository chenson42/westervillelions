import { NextRequest, NextResponse, after } from "next/server";
import { db } from "@/lib/db";
import { membershipApplications, members } from "@/lib/db/schema";
import { auth } from "@/lib/auth";
import { hasFeature } from "@/lib/permissions-server";
import { FEATURES } from "@/lib/permissions";
import { eq, sql } from "drizzle-orm";
import { provisionUserForMember } from "@/lib/members";
import { syncClubMembersList } from "@/lib/google-groups";
import { isApplicationAction } from "@/lib/membership-applications";

type Decision =
  | { kind: "not_found" }
  | { kind: "already_decided"; status: string }
  | { kind: "email_conflict" }
  | {
      kind: "decided";
      memberId: string | null;
      application: typeof membershipApplications.$inferSelect;
    };

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;

  const canManage = await hasFeature(userId, FEATURES.MEMBERSHIP_MANAGE);
  if (!canManage) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await params;
  const { action, adminNotes } = await request.json();

  if (!isApplicationAction(action)) {
    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  }

  // One transaction: lock the application, refuse anything already decided,
  // then write the decision and the member row together, so an application can
  // never read "approved" without its member, and a double click or a second
  // admin can never decide it twice.
  // docs/work-log/2026-12-10-membership-application-approval.md
  const decision: Decision = await db.transaction(async (tx) => {
    const [application] = await tx
      .select()
      .from(membershipApplications)
      .where(eq(membershipApplications.id, id))
      .for("update");

    if (!application) return { kind: "not_found" };
    if (application.status !== "pending") {
      return { kind: "already_decided", status: application.status };
    }

    if (action !== "reject") {
      const emailConflict = await tx
        .select({ id: members.id })
        .from(members)
        .where(sql`lower(${members.email}) = ${application.email.trim().toLowerCase()}`)
        .limit(1);
      if (emailConflict.length > 0) return { kind: "email_conflict" };
    }

    await tx
      .update(membershipApplications)
      .set({
        status: action === "reject" ? "rejected" : "approved",
        adminNotes: adminNotes || null,
        reviewedBy: userId,
        reviewedAt: new Date(),
      })
      .where(eq(membershipApplications.id, id));

    if (action === "reject") return { kind: "decided", memberId: null, application };

    const prospective = action === "approve_prospective";
    const [newMember] = await tx
      .insert(members)
      .values({
        firstName: application.firstName,
        lastName: application.lastName,
        email: application.email,
        phone: application.phone,
        address: application.address,
        city: application.city,
        state: application.state,
        zip: application.zip,
        dateOfBirth: application.dateOfBirth,
        gender: application.gender,
        spouseName: application.spouseName,
        // A prospect rides club@ but is not a dues-liable, directory-listed,
        // or portal-eligible member until inducted.
        joinDate: prospective ? null : new Date(),
        isActive: !prospective,
        membershipStatus: prospective ? "prospective" : "active",
      })
      .returning({ id: members.id });

    return { kind: "decided", memberId: newMember.id, application };
  });

  switch (decision.kind) {
    case "not_found":
      return NextResponse.json({ error: "Application not found" }, { status: 404 });
    case "already_decided":
      return NextResponse.json(
        {
          code: "already_decided",
          error: `This application was already ${decision.status}. Refresh the page to see its current state.`,
        },
        { status: 409 }
      );
    case "email_conflict":
      return NextResponse.json(
        { error: "A member with this email already exists" },
        { status: 409 }
      );
    case "decided":
      break;
  }

  const { memberId, application } = decision;

  if (action === "approve" && memberId) {
    // After commit: provision the portal login and send the welcome email.
    // Prospects get no portal login.
    await provisionUserForMember({
      email: application.email,
      firstName: application.firstName,
      lastName: application.lastName,
      memberId,
    });
  }

  if (memberId) {
    // after(), not a bare promise: a fire-and-forget promise can be cut off
    // once the response is sent, which is why no club@ sync was logged from
    // 2026-08-13 to 2026-12-10.
    after(() =>
      syncClubMembersList({ triggeredByUserId: userId, triggerSource: "member_added" })
        .then(() => undefined)
        .catch((e) => console.error("[sync] club list:", e))
    );
  }

  return NextResponse.json({ success: true, memberId });
}
