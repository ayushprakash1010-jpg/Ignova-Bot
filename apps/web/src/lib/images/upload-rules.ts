/** Image types the studio accepts. No SVG: it can carry scripts, and LinkedIn doesn't take it. */
export const UPLOAD_EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

/** Vercel refuses requests over 4.5 MB before our code sees them. */
const MAX_UPLOAD_MB = 4;

/** Why a file can't be used, or undefined when it can. */
export function uploadProblem(file: File): string | undefined {
  if (!UPLOAD_EXTENSIONS[file.type]) {
    return "Use a JPG, PNG, WebP or GIF image.";
  }
  if (file.size > MAX_UPLOAD_MB * 1024 * 1024) {
    return `The image must be smaller than ${MAX_UPLOAD_MB} MB.`;
  }
  return undefined;
}
