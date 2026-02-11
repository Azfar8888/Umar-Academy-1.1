import { NextResponse } from "next/server";
import { Types } from "mongoose";

import { connectToDatabase } from "@/lib/db/connection";
import TicketModel from "@/lib/db/models/Ticket";
import TeacherModel from "@/lib/db/models/Teacher";
import UserModel from "@/lib/db/models/User";
import { verifyToken } from "@/lib/utils/jwt";
import { checkAPIPermission } from "@/lib/utils/permissions";
import type { TicketMistake } from "@/lib/db/models/Ticket";

const getAuthToken = (request: Request) => {
  const authHeader = request.headers.get("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    return authHeader.slice(7);
  }
  return null;
};

export async function POST(request: Request, context: { params: { ticketId: string } }) {
  try {
    const token = getAuthToken(request);
    if (!token) {
      return NextResponse.json({ success: false, message: "Unauthorized." }, { status: 401 });
    }

    const decoded = await verifyToken(token);
    if (!checkAPIPermission(decoded.role, "tickets.review", decoded.permissions)) {
      return NextResponse.json({ success: false, message: "Forbidden." }, { status: 403 });
    }

    await connectToDatabase();

    const { ticketId } = context.params;
    if (!Types.ObjectId.isValid(ticketId)) {
      return NextResponse.json({ success: false, message: "Invalid ticket ID." }, { status: 400 });
    }

    const ticket = await TicketModel.findById(ticketId);
    if (!ticket) {
      return NextResponse.json({ success: false, message: "Ticket not found." }, { status: 404 });
    }

    const body = await request.json();
    
    // Support both single mistake and batch of mistakes
    const mistakesToAdd: Omit<TicketMistake, "timestamp">[] = Array.isArray(body) ? body : [body];

    if (mistakesToAdd.length === 0) {
      return NextResponse.json({ success: false, message: "No mistakes provided." }, { status: 400 });
    }

    // Validate all mistakes
    for (const mistakeData of mistakesToAdd) {
      if (!mistakeData.type || !mistakeData.category) {
        return NextResponse.json({ success: false, message: "Type and category are required for all mistakes." }, { status: 400 });
      }
    }

    // Add all mistakes to ticket in a single operation
    const timestamp = new Date();
    const mistakes: TicketMistake[] = mistakesToAdd.map((mistakeData) => ({
      ...mistakeData,
      timestamp,
    }));

    ticket.mistakes.push(...mistakes);
    await ticket.save();

    const updatedTicket = await TicketModel.findById(ticketId)
      .populate("studentId", "userId")
      .populate("teacherId", "userId")
      .lean();

    return NextResponse.json({
      success: true,
      message: mistakes.length === 1 ? "Mistake added successfully." : `${mistakes.length} mistakes added successfully.`,
      ticket: updatedTicket,
      mistakesAdded: mistakes.length,
    });
  } catch (error) {
    console.error("Error adding mistake:", error);
    return NextResponse.json(
      { success: false, message: (error as Error).message || "Failed to add mistake." },
      { status: 500 },
    );
  }
}
