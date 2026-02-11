import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db/connection";
import UserModel from "@/lib/db/models/User";
import { validatePassword } from "@/lib/utils/password";
import crypto from "crypto";
import { z } from "zod";

const resetPasswordSchema = z.object({
  password: z.string().min(8, "Password must be at least 8 characters"),
});

export async function POST(
  request: Request,
  context: { params: { token: string } }
) {
  try {
    const { token } = context.params;
    const body = await request.json();
    const validation = resetPasswordSchema.safeParse(body);

    if (!validation.success) {
      return NextResponse.json(
        { success: false, message: "Invalid password", errors: validation.error.issues },
        { status: 400 },
      );
    }

    const { password } = validation.data;

    if (!token) {
      return NextResponse.json(
        { success: false, message: "Reset token is required" },
        { status: 400 },
      );
    }

    // Validate password strength
    const passwordValidation = validatePassword(password);
    if (!passwordValidation.valid) {
      return NextResponse.json(
        { success: false, message: "Password does not meet requirements", errors: passwordValidation.errors },
        { status: 400 },
      );
    }

    await connectToDatabase();

    // Hash the token to compare with stored hash
    const hashedToken = crypto.createHash("sha256").update(token).digest("hex");

    // Find user with matching token and non-expired token
    const user = await UserModel.findOne({
      passwordResetToken: hashedToken,
      passwordResetTokenExpires: { $gt: new Date() },
    }).select("+passwordResetToken +passwordResetTokenExpires");

    if (!user) {
      return NextResponse.json(
        { success: false, message: "Invalid or expired reset token" },
        { status: 400 },
      );
    }

    // Update password
    user.password = password;
    user.passwordChangedAt = new Date();
    
    // Clear reset token
    await user.clearPasswordResetToken();

    // Reset failed login attempts if account was locked
    if (user.failedLoginAttempts > 0) {
      await user.resetFailedAttempts();
    }

    await user.save();

    return NextResponse.json({
      success: true,
      message: "Password has been reset successfully",
    });
  } catch (error) {
    console.error("[Reset Password] Error:", error);
    return NextResponse.json(
      { success: false, message: "An error occurred. Please try again later." },
      { status: 500 },
    );
  }
}
