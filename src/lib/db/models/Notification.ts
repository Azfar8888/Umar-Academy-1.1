import mongoose, { Model, Schema, Types } from "mongoose";

export type NotificationType =
  | "assignment.created"
  | "assignment.submitted"
  | "assignment.graded"
  | "ticket.created"
  | "ticket.submitted"
  | "ticket.approved"
  | "ticket.rejected"
  | "evaluation.created"
  | "evaluation.approved"
  | "message.received"
  | "attendance.recorded"
  | "registration"; // Extension beyond documentation

export interface NotificationDocument extends mongoose.Document {
  userId: Types.ObjectId;
  type: NotificationType;
  title: string;
  message: string;
  link?: string; // Added to match documentation
  relatedEntity?: {
    type: string;
    id: Types.ObjectId;
  };
  isRead: boolean;
  readAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const notificationSchema = new Schema<NotificationDocument>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    type: {
      type: String,
      enum: [
        "assignment.created",
        "assignment.submitted",
        "assignment.graded",
        "ticket.created",
        "ticket.submitted",
        "ticket.approved",
        "ticket.rejected",
        "evaluation.created",
        "evaluation.approved",
        "message.received",
        "attendance.recorded",
        "registration",
      ],
      required: true,
    },
    title: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true },
    link: { type: String, trim: true },
    relatedEntity: {
      type: {
        type: String,
        trim: true,
      },
      id: { type: Schema.Types.ObjectId },
    },
    isRead: { type: Boolean, default: false },
    readAt: { type: Date },
  },
  { timestamps: true },
);

notificationSchema.index({ userId: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ type: 1, createdAt: -1 });

const NotificationModel =
  (mongoose.models.Notification as Model<NotificationDocument>) ||
  mongoose.model<NotificationDocument>("Notification", notificationSchema);

export default NotificationModel;
