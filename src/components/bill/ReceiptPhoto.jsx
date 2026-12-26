import { useRef, useState } from "react";
import { AnimatePresence } from "framer-motion";
import { Camera, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import ModalShell from "../ModalShell";
import { callRpc, errorText } from "./ExpenseDraft";
import { ModalHeader } from "./ui";

/** A small picture of the receipt. Tapping it opens it large. */
export function ReceiptThumb({ image }) {
  const [large, setLarge] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setLarge(true)}
        aria-label="See the receipt large"
        className="block shrink-0 overflow-hidden rounded-xl border border-slate-700 transition hover:border-emerald-500/50"
      >
        <img src={image} alt="Receipt" className="h-20 w-20 object-cover" />
      </button>
      <AnimatePresence>
        {large && (
          <ModalShell label="Receipt" onClose={() => setLarge(false)} className="p-4 sm:max-w-2xl!">
            <ModalHeader title="Receipt" onClose={() => setLarge(false)} />
            <img src={image} alt="Receipt, large" className="mx-auto max-w-full rounded-lg" />
          </ModalShell>
        )}
      </AnimatePresence>
    </>
  );
}

/** Picks, shows and removes the receipt in the form. */
export function ReceiptPicker({ image, attached, reading, onPick, onRemove }) {
  const inputRef = useRef(null);
  let text = "Add receipt photo";
  if (reading) text = "Reading photo...";
  else if (attached) text = "Change photo";

  return (
    <div className="flex items-center gap-2">
      {image && <ReceiptThumb image={image} />}
      <button
        type="button"
        disabled={reading}
        onClick={() => inputRef.current.click()}
        className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-slate-700 px-2 text-sm font-medium text-slate-300 transition hover:border-slate-500 disabled:opacity-60"
      >
        <Camera className="h-4 w-4 shrink-0" />
        {text}
      </button>
      {attached && (
        <button
          type="button"
          onClick={onRemove}
          aria-label="Remove photo"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-700 text-slate-400 transition hover:border-rose-500/50 hover:text-rose-300"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      )}
      {/* Without "capture", phones offer both the camera and the gallery. */}
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        aria-label="Receipt photo"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files[0];
          e.target.value = ""; // so that picking the same photo again works
          if (file) onPick(file);
        }}
      />
    </div>
  );
}

/** Shown when the expense was saved but its photo was not, so that only the photo is sent again. */
export function ReceiptRetry({ expenseId, image, guestToken, onDone }) {
  const [saving, setSaving] = useState(false);

  const retry = async () => {
    setSaving(true);
    try {
      await callRpc("set_receipt", { p_expense: expenseId, p_image: image, p_token: guestToken });
      toast.success(image ? "Photo saved" : "Photo removed");
      onDone();
    } catch (error) {
      toast.error(errorText(error, "It still didn't work. Check your internet and try again."));
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4" role="alert">
      <div className="rounded-xl border border-amber-500/30 bg-amber-950/30 p-4 text-sm text-slate-200">
        <p className="font-semibold text-white">
          {image ? "The expense is saved, but the photo is not." : "The expense is saved, but the photo is still there."}
        </p>
        <p className="mt-1 text-slate-300">
          {image
            ? "Try the photo again, or skip it and add it later with Edit."
            : "Try removing the photo again, or do it later with Edit."}
        </p>
      </div>
      <div className="flex gap-3">
        <button
          type="button"
          onClick={onDone}
          disabled={saving}
          className="min-h-11 flex-1 rounded-xl border border-slate-700 text-sm font-semibold text-slate-300 transition hover:bg-slate-800 disabled:opacity-50"
        >
          {image ? "Skip photo" : "Do it later"}
        </button>
        <button
          type="button"
          onClick={retry}
          disabled={saving}
          className="min-h-11 flex-1 rounded-xl bg-emerald-500 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
        >
          {saving ? "Trying..." : "Try again"}
        </button>
      </div>
    </div>
  );
}
