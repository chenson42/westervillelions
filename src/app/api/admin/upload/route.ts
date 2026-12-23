import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { FEATURES } from "@/lib/permissions";
import { writeFile, mkdir } from "fs/promises";
import { join } from "path";
import { randomUUID } from "crypto";
import { detectRasterImageType, RASTER_IMAGE_EXTENSION } from "@/lib/image-data-uri";

const MAX_SIZE = 5 * 1024 * 1024; // 5MB

export async function POST(request: NextRequest) {
  const session = await auth();
  if (!session?.user?.features?.includes(FEATURES.CAMPAIGNS_MANAGE)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const formData = await request.formData();
  const file = formData.get("file");

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "No file provided" }, { status: 400 });
  }

  if (file.size > MAX_SIZE) {
    return NextResponse.json({ error: "File must be under 5MB" }, { status: 400 });
  }

  // Type and extension come from the bytes: the file is served from our origin,
  // and the declared type and name are whatever the caller sent.
  const bytes = Buffer.from(await file.arrayBuffer());
  const type = detectRasterImageType(bytes);
  if (!type) {
    return NextResponse.json(
      { error: "Only JPEG, PNG, WebP, and GIF images are allowed" },
      { status: 400 }
    );
  }

  const filename = `${randomUUID()}.${RASTER_IMAGE_EXTENSION[type]}`;
  const uploadDir = join(process.cwd(), "public", "uploads", "campaigns");

  await mkdir(uploadDir, { recursive: true });
  await writeFile(join(uploadDir, filename), bytes);

  return NextResponse.json({ url: `/uploads/campaigns/${filename}` });
}
