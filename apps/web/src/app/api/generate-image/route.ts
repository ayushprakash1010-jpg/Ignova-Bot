import { NextResponse } from "next/server";
import { withLogin } from "@/lib/auth/with-login";
import { readPhoto } from "@/lib/images/brand-kit";
import { readTopic, topicPhotos } from "@/lib/images/cover";
import { storeImage } from "@/lib/images/store-image";

export const runtime = "nodejs";

/**
 * Stores one of the checked factory photos of a topic, without any text on it.
 * `currentUrl` is the image in use, so that each call gives another photo.
 */
export const POST = withLogin(async (req) => {
  const { topicKey, currentUrl } = await req.json();
  const others = topicPhotos(readTopic(topicKey)).filter(
    (photo) => !String(currentUrl ?? "").includes(photo),
  );
  const photo = others[Math.floor(Math.random() * others.length)];

  return NextResponse.json({
    url: await storeImage(`${photo}.jpg`, await readPhoto(photo), "image/jpeg"),
  });
});
