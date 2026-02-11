/**
 * Test all notification flows – creates one notification of each type and verifies.
 * Run with: npx tsx scripts/test-notification-flows.ts
 *
 * Optional: NOTIFICATION_TEST_USER_ID=<userId> to target a specific user.
 * Otherwise uses the first user in the database.
 */

import { config } from "dotenv";
import { resolve } from "path";
import { fileURLToPath } from "url";
import { dirname } from "path";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
config({ path: resolve(__dirname, "../.env.local") });

import { connectToDatabase } from "../src/lib/db/connection";
import NotificationModel, { NotificationType } from "../src/lib/db/models/Notification";
import UserModel from "../src/lib/db/models/User";
import { Types } from "mongoose";

const ALL_NOTIFICATION_TYPES: Array<{
  type: NotificationType;
  title: string;
  message: string;
  link: string;
  relatedEntity: { type: string; id: string };
}> = [
  {
    type: "assignment.created",
    title: "Test: New Assignment Created",
    message: "A new assignment was created for you.",
    link: "/assignments/test-id",
    relatedEntity: { type: "Assignment", id: new Types.ObjectId().toString() },
  },
  {
    type: "assignment.submitted",
    title: "Test: Assignment Submitted",
    message: "A student submitted an assignment.",
    link: "/assignments/test-id",
    relatedEntity: { type: "Submission", id: new Types.ObjectId().toString() },
  },
  {
    type: "assignment.graded",
    title: "Test: Assignment Graded",
    message: "Your submission has been graded.",
    link: "/assignments/test-id",
    relatedEntity: { type: "Submission", id: new Types.ObjectId().toString() },
  },
  {
    type: "ticket.created",
    title: "Test: New Ticket Created",
    message: "A new recitation ticket was created.",
    link: "/tickets/test-id",
    relatedEntity: { type: "Ticket", id: new Types.ObjectId().toString() },
  },
  {
    type: "ticket.submitted",
    title: "Test: Ticket Submitted for Review",
    message: "A ticket is ready for review.",
    link: "/tickets/test-id",
    relatedEntity: { type: "Ticket", id: new Types.ObjectId().toString() },
  },
  {
    type: "ticket.approved",
    title: "Test: Ticket Approved",
    message: "Your recitation ticket was approved.",
    link: "/tickets/test-id",
    relatedEntity: { type: "Ticket", id: new Types.ObjectId().toString() },
  },
  {
    type: "ticket.rejected",
    title: "Test: Ticket Rejected",
    message: "The ticket was rejected with feedback.",
    link: "/tickets/test-id",
    relatedEntity: { type: "Ticket", id: new Types.ObjectId().toString() },
  },
  {
    type: "evaluation.created",
    title: "Test: Evaluation Submitted",
    message: "A new evaluation was submitted.",
    link: "/evaluations/test-id",
    relatedEntity: { type: "Evaluation", id: new Types.ObjectId().toString() },
  },
  {
    type: "evaluation.approved",
    title: "Test: Evaluation Approved",
    message: "Your evaluation was approved.",
    link: "/evaluations/test-id",
    relatedEntity: { type: "Evaluation", id: new Types.ObjectId().toString() },
  },
  {
    type: "message.received",
    title: "Test: New Message",
    message: "You have a new message.",
    link: "/messages/test-id",
    relatedEntity: { type: "Conversation", id: new Types.ObjectId().toString() },
  },
  {
    type: "attendance.recorded",
    title: "Test: Attendance Recorded",
    message: "Your attendance was marked.",
    link: "/attendance",
    relatedEntity: { type: "Attendance", id: new Types.ObjectId().toString() },
  },
  {
    type: "registration",
    title: "Test: Welcome",
    message: "Your account was created.",
    link: "/dashboard",
    relatedEntity: { type: "User", id: new Types.ObjectId().toString() },
  },
];

async function main() {
  console.log("Notification flows test – starting\n");

  await connectToDatabase();
  console.log("Connected to database.\n");

  const userId =
    process.env.NOTIFICATION_TEST_USER_ID ||
    (await UserModel.findOne({ isActive: true }).select("_id").lean())?._id?.toString();

  if (!userId) {
    console.error("No user found. Create a user or set NOTIFICATION_TEST_USER_ID.");
    process.exit(1);
  }

  console.log(`Target user ID: ${userId}\n`);
  console.log("Creating one notification per type...\n");

  const createdIds: string[] = [];
  let passed = 0;
  let failed = 0;

  for (const payload of ALL_NOTIFICATION_TYPES) {
    try {
      const doc = await NotificationModel.create({
        userId: new Types.ObjectId(userId),
        type: payload.type,
        title: payload.title,
        message: payload.message,
        link: payload.link,
        relatedEntity: {
          type: payload.relatedEntity.type,
          id: new Types.ObjectId(payload.relatedEntity.id),
        },
      });
      createdIds.push(doc._id.toString());
      const saved = await NotificationModel.findById(doc._id).lean();
      const ok =
        saved &&
        saved.type === payload.type &&
        saved.title === payload.title &&
        !!saved.link &&
        !!saved.relatedEntity?.type;
      if (ok) {
        console.log(`  ✅ ${payload.type}`);
        passed++;
      } else {
        console.log(`  ❌ ${payload.type} (validation failed)`);
        failed++;
      }
    } catch (err) {
      console.log(`  ❌ ${payload.type} – ${(err as Error).message}`);
      failed++;
    }
  }

  console.log("\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━");
  console.log(`Result: ${passed} passed, ${failed} failed (${ALL_NOTIFICATION_TYPES.length} total)`);
  console.log("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n");

  const cleanup = process.env.CLEANUP_TEST_NOTIFICATIONS === "1";
  if (cleanup && createdIds.length > 0) {
    const result = await NotificationModel.deleteMany({ _id: { $in: createdIds } });
    console.log(`Cleaned up ${result.deletedCount} test notifications.\n`);
  } else if (createdIds.length > 0) {
    console.log("To remove test notifications, run with CLEANUP_TEST_NOTIFICATIONS=1\n");
  }

  process.exit(failed > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
