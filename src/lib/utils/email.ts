/**
 * Email service utility for sending emails
 * Supports SMTP configuration from system settings
 */

import nodemailer from "nodemailer";
import SystemSettingsModel from "@/lib/db/models/SystemSettings";

interface EmailOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

let emailTransporter: nodemailer.Transporter | null = null;

/**
 * Initialize email transporter from system settings
 */
async function initializeEmailTransporter(): Promise<nodemailer.Transporter | null> {
  try {
    const emailEnabled = await SystemSettingsModel.findOne({ key: "emailEnabled" });
    if (!emailEnabled || !emailEnabled.value) {
      console.log("[Email] Email service is disabled in settings");
      return null;
    }

    const emailHost = await SystemSettingsModel.findOne({ key: "emailHost" });
    const emailPort = await SystemSettingsModel.findOne({ key: "emailPort" });
    const emailUser = await SystemSettingsModel.findOne({ key: "emailUser" });
    const emailPassword = await SystemSettingsModel.findOne({ key: "emailPassword" });

    if (!emailHost?.value || !emailUser?.value || !emailPassword?.value) {
      console.warn("[Email] Email configuration incomplete");
      return null;
    }

    const transporter = nodemailer.createTransport({
      host: emailHost.value as string,
      port: (emailPort?.value as number) || 587,
      secure: false, // true for 465, false for other ports
      auth: {
        user: emailUser.value as string,
        pass: emailPassword.value as string,
      },
    });

    // Verify connection
    await transporter.verify();
    console.log("[Email] Email transporter initialized successfully");
    return transporter;
  } catch (error) {
    console.error("[Email] Failed to initialize email transporter:", error);
    return null;
  }
}

/**
 * Get or create email transporter
 */
async function getEmailTransporter(): Promise<nodemailer.Transporter | null> {
  if (!emailTransporter) {
    emailTransporter = await initializeEmailTransporter();
  }
  return emailTransporter;
}

/**
 * Send email
 */
export async function sendEmail(options: EmailOptions): Promise<boolean> {
  try {
    const transporter = await getEmailTransporter();
    if (!transporter) {
      console.warn("[Email] Email service not available - email not sent");
      return false;
    }

    const systemName = await SystemSettingsModel.findOne({ key: "systemName" });
    const appName = (systemName?.value as string) || "Umar Academy Portal";
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

    await transporter.sendMail({
      from: `"${appName}" <${process.env.EMAIL_FROM || "noreply@umaracademy.com"}>`,
      to: options.to,
      subject: options.subject,
      text: options.text || options.html.replace(/<[^>]*>/g, ""),
      html: options.html,
    });

    console.log(`[Email] Email sent successfully to ${options.to}`);
    return true;
  } catch (error) {
    console.error("[Email] Failed to send email:", error);
    return false;
  }
}

/**
 * Send password reset email
 */
export async function sendPasswordResetEmail(
  email: string,
  resetToken: string,
  fullName: string,
): Promise<boolean> {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const resetLink = `${appUrl}/reset-password/${resetToken}`;

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Password Reset</title>
      </head>
      <body style="font-family: Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
        <div style="background-color: #f8f9fa; padding: 30px; border-radius: 8px;">
          <h1 style="color: #2E4D32; margin-top: 0;">Password Reset Request</h1>
          <p>Hello ${fullName},</p>
          <p>You have requested to reset your password for your Umar Academy Portal account.</p>
          <p>Click the button below to reset your password:</p>
          <div style="text-align: center; margin: 30px 0;">
            <a href="${resetLink}" style="background-color: #2E4D32; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block;">Reset Password</a>
          </div>
          <p>Or copy and paste this link into your browser:</p>
          <p style="word-break: break-all; color: #666; font-size: 12px;">${resetLink}</p>
          <p style="margin-top: 30px; font-size: 12px; color: #666;">
            <strong>Important:</strong> This link will expire in 1 hour. If you didn't request this password reset, please ignore this email.
          </p>
          <hr style="border: none; border-top: 1px solid #ddd; margin: 30px 0;">
          <p style="font-size: 12px; color: #999; text-align: center;">
            This is an automated message from Umar Academy Portal. Please do not reply to this email.
          </p>
        </div>
      </body>
    </html>
  `;

  return sendEmail({
    to: email,
    subject: "Password Reset Request - Umar Academy Portal",
    html,
  });
}
