import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db/connection";
import {
  generateStudentPerformanceReport,
  generateTeacherActivityReport,
  generateAttendanceReport,
  generateAssignmentReport,
  generateEvaluationReport,
  generateSystemUsageReport,
} from "@/lib/utils/reportGenerator";
import { verifyToken } from "@/lib/utils/jwt";
import { hasPermission } from "@/lib/utils/permissions";

export const dynamic = "force-dynamic";

const getAuthToken = (request: Request) => {
  const authHeader = request.headers.get("authorization");
  if (authHeader?.startsWith("Bearer ")) {
    return authHeader.slice(7);
  }
  return null;
};

type ReportType =
  | "student_performance"
  | "teacher_activity"
  | "attendance"
  | "assignment"
  | "evaluation"
  | "system_usage";

export async function POST(
  request: Request,
  context: { params: { reportType: string } }
) {
  try {
    const token = getAuthToken(request);
    if (!token) {
      return NextResponse.json({ success: false, message: "Unauthorized." }, { status: 401 });
    }

    const decoded = await verifyToken(token);
    
    // Check permissions based on report type
    const reportType = context.params.reportType as ReportType;
    const requiredPermission = getRequiredPermission(reportType);
    
    if (requiredPermission && !hasPermission(decoded.role, requiredPermission) && 
        !decoded.permissions?.includes(requiredPermission)) {
      return NextResponse.json({ success: false, message: "Forbidden." }, { status: 403 });
    }

    await connectToDatabase();

    const body = await request.json();
    const { dateFrom, dateTo, userIds, studentIds, teacherIds } = body;

    const filters: any = {};
    if (dateFrom) filters.dateFrom = new Date(dateFrom);
    if (dateTo) {
      const endDate = new Date(dateTo);
      endDate.setHours(23, 59, 59, 999);
      filters.dateTo = endDate;
    }
    if (userIds && userIds.length > 0) filters.userIds = userIds;
    if (studentIds && studentIds.length > 0) filters.studentIds = studentIds;
    if (teacherIds && teacherIds.length > 0) filters.teacherIds = teacherIds;

    let report;

    switch (reportType) {
      case "student_performance":
        report = await generateStudentPerformanceReport(filters);
        break;
      case "teacher_activity":
        report = await generateTeacherActivityReport(filters);
        break;
      case "attendance":
        report = await generateAttendanceReport(filters);
        break;
      case "assignment":
        report = await generateAssignmentReport(filters);
        break;
      case "evaluation":
        report = await generateEvaluationReport(filters);
        break;
      case "system_usage":
        report = await generateSystemUsageReport(filters);
        break;
      default:
        return NextResponse.json(
          { success: false, message: "Invalid report type." },
          { status: 400 },
        );
    }

    return NextResponse.json({
      success: true,
      report,
    });
  } catch (error) {
    console.error(`[Reports API] Error generating ${context.params.reportType} report:`, error);
    return NextResponse.json(
      { success: false, message: (error as Error).message || "Failed to generate report." },
      { status: 500 },
    );
  }
}

function getRequiredPermission(reportType: ReportType): string | null {
  const permissionMap: Record<ReportType, string> = {
    student_performance: "reports.view",
    teacher_activity: "reports.view",
    attendance: "attendance.view_reports",
    assignment: "reports.view",
    evaluation: "reports.view",
    system_usage: "reports.view",
  };
  return permissionMap[reportType] || null;
}
