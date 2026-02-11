import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db/connection";
import UserModel from "@/lib/db/models/User";
import crypto from "crypto";

export async function GET(
  request: Request,
  context: { params: { token: string } }
) {
  try {
    const { token } = context.params;

    if (!token) {
      return NextResponse.json(
        { success: false, valid: false, message: "Token is required" },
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
      return NextResponse.json({
        success: true,
        valid: false,
        message: "Invalid or expired reset token",
      });
    }

    return NextResponse.json({
      success: true,
      valid: true,
      message: "Token is valid",
    });
  } catch (error) {
    console.error("[Verify Reset Token] Error:", error);
    return NextResponse.json(
      { success: false, valid: false, message: "An error occurred" },
      { status: 500 },
    );
  }
}
