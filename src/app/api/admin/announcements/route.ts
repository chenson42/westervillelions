import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { homepageAnnouncements } from "@/lib/db/schema";
import { asc } from "drizzle-orm";
import { hasFeature } from "@/lib/permissions-server";
import { FEATURES } from "@/lib/permissions";
import { isSafeLink } from "@/lib/link-input";

/**
 * GET /api/admin/announcements
 * List all homepage announcements ordered by sort_order ASC, created_at ASC
 */
export async function GET() {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const canManage = await hasFeature(session.user.id, FEATURES.ANNOUNCEMENTS_MANAGE);
    if (!canManage) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const announcements = await db
      .select()
      .from(homepageAnnouncements)
      .orderBy(
        asc(homepageAnnouncements.sortOrder),
        asc(homepageAnnouncements.createdAt)
      );

    return NextResponse.json(announcements);
  } catch (error) {
    console.error("Error fetching announcements:", error);
    return NextResponse.json(
      { error: "Failed to fetch announcements" },
      { status: 500 }
    );
  }
}

/**
 * POST /api/admin/announcements
 * Create a new homepage announcement
 */
export async function POST(request: NextRequest) {
  try {
    const session = await auth();

    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const canManage = await hasFeature(session.user.id, FEATURES.ANNOUNCEMENTS_MANAGE);
    if (!canManage) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const data = await request.json();

    if (!data.title) {
      return NextResponse.json(
        { error: "Title is required" },
        { status: 400 }
      );
    }

    // Announcements show only as homepage hero buttons, so a link is required.
    if (typeof data.linkUrl !== "string" || !data.linkUrl.trim()) {
      return NextResponse.json(
        { error: "Link URL is required" },
        { status: 400 }
      );
    }
    if (!isSafeLink(data.linkUrl)) {
      return NextResponse.json(
        { error: "Link URL must start with / (a page on this site) or https://" },
        { status: 400 }
      );
    }

    const [newAnnouncement] = await db
      .insert(homepageAnnouncements)
      .values({
        title: data.title,
        body: data.body || null,
        linkUrl: data.linkUrl.trim(),
        linkLabel: data.linkLabel || null,
        isActive: data.isActive ?? true,
        startsAt: data.startsAt ? new Date(data.startsAt) : null,
        endsAt: data.endsAt ? new Date(data.endsAt) : null,
        sortOrder: data.sortOrder ?? 0,
      })
      .returning();

    return NextResponse.json(newAnnouncement, { status: 201 });
  } catch (error) {
    console.error("Error creating announcement:", error);
    return NextResponse.json(
      { error: "Failed to create announcement" },
      { status: 500 }
    );
  }
}
