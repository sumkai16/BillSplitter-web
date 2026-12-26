const MAX_LENGTH = 400_000; // same limit as public.small_image in the database

/** Shrinks a picked photo to a small data URL that can be saved in the database. */
export async function shrinkImage(file, maxSide = 1400) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("That file isn't a picture we can read. Try a JPG or PNG.");
  }
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  for (let side = maxSide; side >= 500; side *= 0.75) {
    const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.8, 0.6]) {
      const url = canvas.toDataURL("image/jpeg", quality);
      if (url.length <= MAX_LENGTH) return url;
    }
  }
  throw new Error("That picture is too large. Try a smaller one.");
}
