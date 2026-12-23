import { NextRequest, NextResponse, after } from "next/server";
import { createPasswordResetToken } from "@/lib/auth/password-reset";
import { sendEmail } from "@/lib/email";
import { getFromEmail, getAppUrl, buildPasswordResetEmailHtml } from "@/lib/email-compose";

async function sendResetLink(email: string): Promise<void> {
  try {
    // null when there is no such account, or a link was sent moments ago
    const token = await createPasswordResetToken(email);
    if (!token) return;

    await sendEmail({
      from: getFromEmail("Westerville Lions"),
      to: email,
      subject: "Reset your password",
      html: buildPasswordResetEmailHtml(`${getAppUrl()}/reset-password?token=${token}`),
    });
  } catch (error) {
    console.error("Error sending the password reset link:", error);
  }
}

/**
 * POST /api/auth/forgot-password
 * Request a password reset email
 */
export async function POST(request: NextRequest) {
  try {
    const { email } = await request.json();

    if (typeof email !== "string" || !email.trim()) {
      return NextResponse.json(
        { error: "Email is required" },
        { status: 400 }
      );
    }

    // After the response, so its timing does not reveal whether the account exists.
    after(() => sendResetLink(email.trim()));

    // Always return success to prevent email enumeration
    return NextResponse.json({
      success: true,
      message: "If that email exists, a password reset link has been sent.",
    });
  } catch (error) {
    console.error("Error in forgot-password:", error);
    return NextResponse.json(
      { error: "An error occurred" },
      { status: 500 }
    );
  }
}
