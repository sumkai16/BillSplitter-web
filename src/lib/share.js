import toast from "react-hot-toast";

export async function copyText(text, message = "Copied") {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(message);
  } catch {
    toast.error("Couldn't copy. Select the text and copy it by hand.");
  }
}

/** Phones get their own share sheet; computers copy `copy`, by default the text and link. */
export async function shareOrCopy({ title, text, url, copy = [text, url].filter(Boolean).join("\n") }, message) {
  if (navigator.share && window.matchMedia("(pointer: coarse)").matches) {
    try {
      await navigator.share({ title, text, url });
      return;
    } catch (err) {
      if (err.name === "AbortError") return;
    }
  }
  await copyText(copy, message);
}
