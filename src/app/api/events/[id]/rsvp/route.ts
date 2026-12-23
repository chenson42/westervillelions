import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { eventRsvps, events } from "@/lib/db/schema";
import { and, eq } from "drizzle-orm";

/** Same limit as the RSVP forms. */
const MAX_GUESTS = 20;
const MAX_TEXT_LENGTH = 255;

function isShortText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.length <= MAX_TEXT_LENGTH;
}

/**
 * POST /api/events/[id]/rsvp
 * Create or update an RSVP for an event.
 * Authentication is optional — logged-in users key on userId, anonymous users key on rsvpEmail.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    const { id: eventId } = await params;
    const body = await request.json();
    const { status, guestCount = 0, name, email, extraAnswer } = body;

    if (!["attending", "maybe", "declined"].includes(status)) {
      return NextResponse.json({ error: "Invalid status" }, { status: 400 });
    }

    if (!Number.isInteger(guestCount) || guestCount < 0 || guestCount > MAX_GUESTS) {
      return NextResponse.json(
        { error: `Guests must be a whole number from 0 to ${MAX_GUESTS}` },
        { status: 400 }
      );
    }

    // Verify event exists
    const event = await db.query.events.findFirst({
      where: eq(events.id, eventId),
    });
    if (!event) {
      return NextResponse.json({ error: "Event not found" }, { status: 404 });
    }

    // Validate extra question answer if event has one and the user is attending/maybe
    let cleanedExtraAnswer: string | null = null;
    if (event.extraQuestion && status !== "declined") {
      const trimmed = typeof extraAnswer === "string" ? extraAnswer.trim() : "";
      if (event.extraQuestionRequired && trimmed.length === 0) {
        return NextResponse.json(
          { error: `${event.extraQuestion} is required` },
          { status: 400 }
        );
      }
      if (event.extraQuestionType === "select" && trimmed.length > 0) {
        const options = (event.extraQuestionOptions ?? []) as string[];
        if (!options.includes(trimmed)) {
          return NextResponse.json({ error: "Invalid answer for question" }, { status: 400 });
        }
      }
      cleanedExtraAnswer = trimmed.length > 0 ? trimmed : null;
    }

    if (session?.user?.id) {
      // Authenticated user: upsert by (eventId, userId)
      const existing = await db.query.eventRsvps.findFirst({
        where: and(
          eq(eventRsvps.eventId, eventId),
          eq(eventRsvps.userId, session.user.id)
        ),
      });

      if (existing) {
        const [updated] = await db
          .update(eventRsvps)
          .set({ status, guestCount, extraAnswer: cleanedExtraAnswer, updatedAt: new Date() })
          .where(eq(eventRsvps.id, existing.id))
          .returning();
        return NextResponse.json(updated);
      } else {
        const [created] = await db
          .insert(eventRsvps)
          .values({ eventId, userId: session.user.id, status, guestCount, extraAnswer: cleanedExtraAnswer })
          .returning();
        return NextResponse.json(created, { status: 201 });
      }
    } else {
      // Anonymous user: require name + email. The reply never repeats the stored
      // row: anyone can type anyone's address here.
      if (!isShortText(email)) {
        return NextResponse.json({ error: "Email is required for anonymous RSVPs" }, { status: 400 });
      }
      if (!isShortText(name)) {
        return NextResponse.json({ error: "Name is required for anonymous RSVPs" }, { status: 400 });
      }

      // Upsert by (eventId, rsvpEmail)
      const existing = await db.query.eventRsvps.findFirst({
        where: and(
          eq(eventRsvps.eventId, eventId),
          eq(eventRsvps.rsvpEmail, email)
        ),
      });

      if (existing) {
        await db
          .update(eventRsvps)
          .set({ status, guestCount, rsvpName: name, extraAnswer: cleanedExtraAnswer, updatedAt: new Date() })
          .where(eq(eventRsvps.id, existing.id));
        return NextResponse.json({ status });
      } else {
        await db
          .insert(eventRsvps)
          .values({ eventId, rsvpName: name, rsvpEmail: email, status, guestCount, extraAnswer: cleanedExtraAnswer });
        return NextResponse.json({ status }, { status: 201 });
      }
    }
  } catch (error) {
    console.error("Error saving RSVP:", error);
    return NextResponse.json({ error: "Failed to save RSVP" }, { status: 500 });
  }
}

/**
 * DELETE /api/events/[id]/rsvp
 * Remove the signed-in user's own RSVP. Sign-in required.
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await auth();
    const { id: eventId } = await params;

    // An email address in the body proves nothing, so a guest cannot remove an
    // RSVP; they submit the form again as "declined".
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    await db
      .delete(eventRsvps)
      .where(
        and(
          eq(eventRsvps.eventId, eventId),
          eq(eventRsvps.userId, session.user.id)
        )
      );

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting RSVP:", error);
    return NextResponse.json({ error: "Failed to remove RSVP" }, { status: 500 });
  }
}
