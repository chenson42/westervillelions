import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { members } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { getBoardMemberships } from "@/lib/board-positions";
import { parseImageDataUri } from "@/lib/image-data-uri";

/**
 * GET /api/public/members/[id]/photo
 * Serve a member's profile picture as a proper image response.
 * No authentication required — used by the About page leadership grid, so it
 * answers only for current Board of Directors members. Everyone else's picture
 * is member data and is a 404 here.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const onBoard = (await getBoardMemberships()).some((m) => m.memberId === id);
    const member = !onBoard ? undefined : await db.query.members.findFirst({
      where: eq(members.id, id),
      columns: { profilePicture: true },
    });

    // A short cache on 404s (not the full 24h) — a member who currently has
    // no photo may add one later, and we don't want that stale for a day.
    const notFoundHeaders = { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=60" };

    if (!member || !member.profilePicture) {
      return new NextResponse(null, { status: 404, headers: notFoundHeaders });
    }

    const image = parseImageDataUri(member.profilePicture);
    if (!image) {
      return new NextResponse(null, { status: 404, headers: notFoundHeaders });
    }

    return new Response(new Uint8Array(image.buffer), {
      headers: {
        "Content-Type": image.contentType,
        "Cache-Control": "public, s-maxage=86400, stale-while-revalidate=604800",
        "Content-Length": String(image.buffer.length),
      },
    });
  } catch (error) {
    console.error("Error serving member photo:", error);
    return new NextResponse(null, { status: 500 });
  }
}
