import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { users, members } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import { provisionUserForMember } from "@/lib/members";
import { getRemoteIp, verifyTurnstile } from "@/lib/turnstile";

/**
 * POST /api/auth/register
 * Create a portal account for an active member who does not have one.
 * Body: { email, captchaToken }
 */
export async function POST(request: NextRequest) {
  try {
    const { email: rawEmail, captchaToken } = await request.json();
    const email = typeof rawEmail === "string" ? rawEmail.trim() : "";

    if (!email) {
      return NextResponse.json(
        { error: "Email is required" },
        { status: 400 }
      );
    }

    if (!captchaToken) {
      return NextResponse.json({ error: "CAPTCHA verification required" }, { status: 400 });
    }

    const captcha = await verifyTurnstile(captchaToken, { remoteip: getRemoteIp(request) });
    if (!captcha.success) {
      return NextResponse.json({ error: "CAPTCHA verification failed. Please try again." }, { status: 400 });
    }

    // Must match an existing active member record
    const matchingMember = await db.query.members.findFirst({
      where: eq(members.email, email),
    });

    if (!matchingMember || !matchingMember.isActive) {
      return NextResponse.json(
        { error: "No active member record found for this email address. Please contact an administrator." },
        { status: 403 }
      );
    }

    // Check if an account already exists for this email
    const existingUser = await db.query.users.findFirst({
      where: eq(users.email, email),
    });

    if (existingUser) {
      return NextResponse.json(
        { error: "An account with this email already exists" },
        { status: 400 }
      );
    }

    // No password is taken here: knowing a member's address proves nothing.
    // The account is created without one and the link to set it goes to the
    // address on file, so only the person who reads that mailbox can use it.
    await provisionUserForMember({
      email,
      firstName: matchingMember.firstName,
      lastName: matchingMember.lastName,
      memberId: matchingMember.id,
    });

    return NextResponse.json({
      success: true,
      message: "Check your email for a link to set your password",
    });
  } catch (error) {
    console.error("Error in register:", error);
    return NextResponse.json(
      { error: "An error occurred during registration" },
      { status: 500 }
    );
  }
}
