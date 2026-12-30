import sharp from "sharp";
import { apiError } from "../api-errors.ts";

export async function normalizeAvatar(bytes: unknown) {
  if (!Buffer.isBuffer(bytes) || !bytes.length) {
    throw apiError(400, "INVALID_AVATAR", "Choose a photo to upload.", {
      messageKey: "avatar.empty",
    });
  }
  try {
    const image = sharp(bytes, { limitInputPixels: 24_000_000 });
    const { format } = await image.metadata();
    if (format && ["jpeg", "png", "webp", "heif", "gif"].includes(format)) {
      return await image
        .rotate()
        .resize(256, 256, { fit: "cover" })
        .webp({ quality: 82 })
        .toBuffer();
    }
  } catch {
    // All rejected images receive the same validation message.
  }
  throw apiError(
    400,
    "INVALID_AVATAR",
    "Choose a supported photo under 24 megapixels.",
    { messageKey: "avatar.unsupported", params: { maxMegapixels: 24 } },
  );
}
