import { NextResponse } from "next/server";
import { buildImportTemplate, TEMPLATE_FILENAME } from "@/lib/import-template";

export const dynamic = "force-dynamic";

/** Downloads the import template: the format Import accepts, with a guide for an AI to fill it in. */
export async function GET() {
  return new NextResponse(JSON.stringify(buildImportTemplate(), null, 2), {
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": `attachment; filename="${TEMPLATE_FILENAME}"`,
      "Cache-Control": "no-store",
    },
  });
}
