import { NextResponse } from "next/server";
import { connectToDatabase } from "@/lib/db/connection";
import { verifyToken } from "@/lib/utils/jwt";
import { hasPermission } from "@/lib/utils/permissions";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";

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

type ExportFormat = "csv" | "excel" | "pdf";

export async function POST(request: Request) {
  try {
    const token = getAuthToken(request);
    if (!token) {
      return NextResponse.json({ success: false, message: "Unauthorized." }, { status: 401 });
    }

    const decoded = await verifyToken(token);
    if (!hasPermission(decoded.role, "reports.export") && 
        !decoded.permissions?.includes("reports.export")) {
      return NextResponse.json({ success: false, message: "Forbidden." }, { status: 403 });
    }

    await connectToDatabase();

    const body = await request.json();
    const { reportType, format, data } = body;

    if (!reportType || !format || !data) {
      return NextResponse.json(
        { success: false, message: "Missing required fields: reportType, format, data." },
        { status: 400 },
      );
    }

    if (!["csv", "excel", "pdf"].includes(format)) {
      return NextResponse.json(
        { success: false, message: "Invalid format. Supported formats: csv, excel, pdf." },
        { status: 400 },
      );
    }

    let exportData: string | Buffer;

    switch (format) {
      case "csv":
        exportData = generateCSV(data, reportType);
        return new NextResponse(exportData, {
          headers: {
            "Content-Type": "text/csv",
            "Content-Disposition": `attachment; filename="${reportType}_${Date.now()}.csv"`,
          },
        });
      case "excel":
        // Excel export would require xlsx library
        // For now, return CSV format
        exportData = generateCSV(data, reportType);
        return new NextResponse(exportData, {
          headers: {
            "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            "Content-Disposition": `attachment; filename="${reportType}_${Date.now()}.xlsx"`,
          },
        });
      case "pdf": {
        const pdfBuffer = await generatePDF(data, reportType);
        return new NextResponse(new Uint8Array(pdfBuffer), {
          headers: {
            "Content-Type": "application/pdf",
            "Content-Disposition": `attachment; filename="${reportType}_${Date.now()}.pdf"`,
          },
        });
      }
      default:
        return NextResponse.json(
          { success: false, message: "Unsupported export format." },
          { status: 400 },
        );
    }
  } catch (error) {
    console.error("[Reports Export] Error:", error);
    return NextResponse.json(
      { success: false, message: (error as Error).message || "Failed to export report." },
      { status: 500 },
    );
  }
}

function generateCSV(data: any, reportType: ReportType): string {
  const lines: string[] = [];
  
  // Add summary section
  if (data.summary) {
    lines.push("Summary");
    Object.entries(data.summary).forEach(([key, value]) => {
      lines.push(`${key},${value}`);
    });
    lines.push(""); // Empty line
  }

  // Add data rows based on report type
  if (data.records && Array.isArray(data.records)) {
    lines.push("Records");
    if (data.records.length > 0) {
      // Get headers from first record
      const headers = Object.keys(data.records[0]);
      lines.push(headers.join(","));
      
      // Add data rows
      data.records.forEach((record: any) => {
        const values = headers.map((header) => {
          const value = record[header];
          if (value === null || value === undefined) return "";
          if (typeof value === "object") {
            return JSON.stringify(value);
          }
          return String(value).replace(/,/g, ";"); // Replace commas in values
        });
        lines.push(values.join(","));
      });
    }
  } else if (data.students && Array.isArray(data.students)) {
    lines.push("Students");
    const headers = Object.keys(data.students[0] || {});
    lines.push(headers.join(","));
    data.students.forEach((student: any) => {
      const values = headers.map((h) => {
        const val = student[h];
        return val === null || val === undefined ? "" : String(val).replace(/,/g, ";");
      });
      lines.push(values.join(","));
    });
  } else if (data.teachers && Array.isArray(data.teachers)) {
    lines.push("Teachers");
    const headers = Object.keys(data.teachers[0] || {});
    lines.push(headers.join(","));
    data.teachers.forEach((teacher: any) => {
      const values = headers.map((h) => {
        const val = teacher[h];
        return val === null || val === undefined ? "" : String(val).replace(/,/g, ";");
      });
      lines.push(values.join(","));
    });
  } else if (data.assignments && Array.isArray(data.assignments)) {
    lines.push("Assignments");
    const headers = Object.keys(data.assignments[0] || {});
    lines.push(headers.join(","));
    data.assignments.forEach((assignment: any) => {
      const values = headers.map((h) => {
        const val = assignment[h];
        return val === null || val === undefined ? "" : String(val).replace(/,/g, ";");
      });
      lines.push(values.join(","));
    });
  } else if (data.evaluations && Array.isArray(data.evaluations)) {
    lines.push("Evaluations");
    const headers = Object.keys(data.evaluations[0] || {});
    lines.push(headers.join(","));
    data.evaluations.forEach((evaluation: any) => {
      const values = headers.map((h) => {
        const val = evaluation[h];
        return val === null || val === undefined ? "" : String(val).replace(/,/g, ";");
      });
      lines.push(values.join(","));
    });
  }

  // Add metadata
  if (data.generatedAt) {
    lines.push("");
    lines.push(`Generated At,${new Date(data.generatedAt).toISOString()}`);
  }

  return lines.join("\n");
}

async function generatePDF(data: any, reportType: ReportType): Promise<Buffer> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([595, 842]); // A4 size
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  let yPosition = 800;
  const margin = 50;
  const lineHeight = 20;
  const pageHeight = 842;
  const pageWidth = 595;

  // Helper function to add text with word wrap
  const addText = (text: string, x: number, y: number, size: number, isBold: boolean = false) => {
    const fontToUse = isBold ? boldFont : font;
    const maxWidth = pageWidth - margin * 2;
    const words = text.split(" ");
    let currentLine = "";
    let currentY = y;

    words.forEach((word) => {
      const testLine = currentLine + (currentLine ? " " : "") + word;
      const width = fontToUse.widthOfTextAtSize(testLine, size);
      
      if (width > maxWidth && currentLine) {
        page.drawText(currentLine, {
          x,
          y: currentY,
          size,
          font: fontToUse,
        });
        currentLine = word;
        currentY -= lineHeight;
        
        if (currentY < margin) {
          // New page needed
          const newPage = pdfDoc.addPage([pageWidth, pageHeight]);
          currentY = pageHeight - margin;
        }
      } else {
        currentLine = testLine;
      }
    });

    if (currentLine) {
      page.drawText(currentLine, {
        x,
        y: currentY,
        size,
        font: fontToUse,
      });
    }

    return currentY - lineHeight;
  };

  // Title
  yPosition = addText(
    `${reportType.replace(/_/g, " ").toUpperCase()} REPORT`,
    margin,
    yPosition,
    18,
    true,
  );
  yPosition -= lineHeight;

  // Summary section
  if (data.summary) {
    yPosition = addText("SUMMARY", margin, yPosition, 14, true);
    yPosition -= lineHeight;
    
    Object.entries(data.summary).forEach(([key, value]) => {
      const text = `${key.replace(/([A-Z])/g, " $1").trim()}: ${value}`;
      yPosition = addText(text, margin + 20, yPosition, 10);
      yPosition -= lineHeight;
      
      if (yPosition < margin + 50) {
        const newPage = pdfDoc.addPage([pageWidth, pageHeight]);
        yPosition = pageHeight - margin;
      }
    });
    yPosition -= lineHeight;
  }

  // Data section
  const dataArray = data.records || data.students || data.teachers || data.assignments || data.evaluations || [];
  
  if (dataArray.length > 0) {
    yPosition = addText("DATA", margin, yPosition, 14, true);
    yPosition -= lineHeight;

    // Add headers
    const headers = Object.keys(dataArray[0] || {});
    const headerText = headers.join(" | ");
    yPosition = addText(headerText, margin + 20, yPosition, 10, true);
    yPosition -= lineHeight;

    // Add data rows (limit to prevent huge PDFs)
    const maxRows = 50;
    dataArray.slice(0, maxRows).forEach((item: any, index: number) => {
      const rowText = headers
        .map((h) => {
          const val = item[h];
          return val === null || val === undefined ? "" : String(val);
        })
        .join(" | ");
      
      yPosition = addText(rowText, margin + 20, yPosition, 9);
      yPosition -= lineHeight;

      if (yPosition < margin + 50) {
        const newPage = pdfDoc.addPage([pageWidth, pageHeight]);
        yPosition = pageHeight - margin;
      }
    });

    if (dataArray.length > maxRows) {
      yPosition = addText(
        `... and ${dataArray.length - maxRows} more records`,
        margin + 20,
        yPosition,
        9,
      );
    }
  }

  // Footer
  if (data.generatedAt) {
    const footerY = margin;
    addText(
      `Generated: ${new Date(data.generatedAt).toLocaleString()}`,
      margin,
      footerY,
      8,
    );
  }

  const pdfBytes = await pdfDoc.save();
  return Buffer.from(pdfBytes);
}
