import { NextResponse } from "next/server";
import { withLogin } from "@/lib/auth/with-login";
import { storeImage } from "@/lib/images/store-image";
import { UPLOAD_EXTENSIONS, uploadProblem } from "@/lib/images/upload-rules";

export const runtime = "nodejs";

export const POST = withLogin(async (req) => {
  const file = (await req.formData()).get("file");
  const problem =
    file instanceof File ? uploadProblem(file) : "No file provided.";
  if (!(file instanceof File) || problem) {
    return NextResponse.json({ error: problem }, { status: 400 });
  }

  const name = file.name
    .replace(/\.[^/.]+$/, "")
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_]+/g, "-")
    .slice(0, 50);

  return NextResponse.json({
    url: await storeImage(
      `${name || "image"}.${UPLOAD_EXTENSIONS[file.type]}`,
      file,
      file.type,
    ),
  });
});
