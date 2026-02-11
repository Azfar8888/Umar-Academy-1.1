import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db/connection";
import UserModel from "@/lib/db/models/User";
import { sendPasswordResetEmail } from "@/lib/utils/email";
import { z } from "zod";

const forgotPasswordSchema = z.object({
  email: z.string().email("Invalid email address"),
});

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const validation = forgotPasswordSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json(
        { success: false, message: "Invalid email address", errors: validation.error.issues },
        { status: 400 },
      );
    }

    const { email } = validation.data;

    await connectToDatabase();

    // Find user by email (case-insensitive)
    const user = await UserModel.findOne({ email: email.toLowerCase() });

    // Always return success to prevent email enumeration
    // But only send email if user exists
    if (user && user.isActive) {
      // Generate reset token
      const resetToken = user.generatePasswordResetToken();
      await user.save({ validateBeforeSave: false });

      // Send password reset email
      const emailSent = await sendPasswordResetEmail(user.email, resetToken, user.fullName);

      if (!emailSent) {
        // If email fails, clear the token
        await user.clearPasswordResetToken();
        console.error(`[Forgot Password] Failed to send email to ${user.email}`);
        // Still return success to prevent email enumeration
      }
    }

    // Always return success message (security best practice)
    return NextResponse.json({
      success: true,
      message: "If an account with that email exists, a password reset link has been sent.",
    });
  } catch (error) {
    console.error("[Forgot Password] Error:", error);
    return NextResponse.json(
      { success: false, message: "An error occurred. Please try again later." },
      { status: 500 },
    );
  }
}
