import { put } from "@vercel/blob";

/** Saves an image in Vercel Blob and returns its public https address. */
export async function storeImage(
  name: string,
  data: File | Buffer,
  contentType: string,
): Promise<string> {
  const { url } = await put(`articles/${Date.now()}-${name}`, data, {
    access: "public",
    contentType,
  });
  return url;
}
