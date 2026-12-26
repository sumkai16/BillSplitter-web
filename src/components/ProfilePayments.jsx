import { useEffect, useRef, useState } from "react";
import { ImagePlus, Trash2 } from "lucide-react";
import toast from "react-hot-toast";
import { shrinkImage } from "../lib/image";
import { supabase } from "../lib/supabase";

const QR_SIZE = 900; // small enough to save, large enough to scan
const PHONE = /^[0-9 +()-]{0,20}$/; // same rule as the database

/** GCash and Maya numbers and a QR code. Saved apart from the rest of the profile. */
export default function ProfilePayments({ profile, onSaved }) {
  const sectionRef = useRef(null);
  const [gcash, setGcash] = useState(profile.gcash ?? "");
  const [maya, setMaya] = useState(profile.maya ?? "");
  const [qr, setQr] = useState(profile.pay_qr);
  const [readingQr, setReadingQr] = useState(false);
  const [saving, setSaving] = useState(false);

  const isDirty =
    gcash.trim() !== (profile.gcash ?? "") || maya.trim() !== (profile.maya ?? "") || qr !== profile.pay_qr;

  // The page loads after the link is opened, too late for the browser's own jump.
  useEffect(() => {
    if (window.location.hash === "#payment-details") sectionRef.current.scrollIntoView();
  }, []);

  const pickQr = async (event) => {
    const file = event.target.files[0];
    event.target.value = ""; // so that picking the same file again still counts
    if (!file) return;
    setReadingQr(true);
    try {
      setQr(await shrinkImage(file, QR_SIZE));
    } catch (error) {
      toast.error(error.message);
    } finally {
      setReadingQr(false);
    }
  };

  const save = async (event) => {
    event.preventDefault();
    if (!PHONE.test(gcash.trim()) || !PHONE.test(maya.trim())) {
      return toast.error("Numbers can only have digits, spaces, +, - and ( )");
    }
    setSaving(true);
    const { data, error } = await supabase
      .from("profiles")
      .update({ gcash: gcash.trim() || null, maya: maya.trim() || null, pay_qr: qr })
      .eq("id", profile.id)
      .select()
      .single();
    if (error) {
      console.error("[ProfilePayments]", error);
      toast.error("Failed to save. Please try again.");
    } else {
      setGcash(data.gcash ?? "");
      setMaya(data.maya ?? "");
      onSaved(data);
      toast.success("Payment details saved");
    }
    setSaving(false);
  };

  return (
    <form
      ref={sectionRef}
      onSubmit={save}
      aria-labelledby="payment-details"
      className="scroll-mt-24 rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-8"
    >
      <div className="mb-6">
        <h2 id="payment-details" className="text-lg font-semibold text-white">Payment details</h2>
        <p className="mt-1 text-sm text-slate-300">Shown only to people who owe you, on bills you host, join or add an expense to.</p>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <NumberField label="GCash number" value={gcash} onChange={setGcash} />
        <NumberField label="Maya number" value={maya} onChange={setMaya} />
      </div>

      <div className="mt-5">
        <p className="text-sm font-semibold text-slate-300">QR code picture</p>
        <div className="mt-2 flex flex-wrap items-center gap-4">
          {qr && <img src={qr} alt="Your payment QR code" className="h-40 w-40 rounded-2xl bg-white object-contain p-2" />}
          <div className="flex flex-wrap gap-2">
            <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border border-slate-600 px-4 text-sm font-semibold text-white transition focus-within:ring-2 focus-within:ring-emerald-400 hover:border-slate-400 hover:bg-slate-800">
              <ImagePlus className="h-4 w-4" />
              {readingQr ? "Reading..." : qr ? "Replace QR code" : "Add QR code"}
              <input type="file" accept="image/*" onChange={pickQr} disabled={readingQr || saving} className="sr-only" />
            </label>
            {qr && (
              <button
                type="button"
                onClick={() => setQr(null)}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl px-4 text-sm font-semibold text-rose-300 transition hover:bg-rose-500/10"
              >
                <Trash2 className="h-4 w-4" />
                Remove QR code
              </button>
            )}
          </div>
        </div>
      </div>

      <button
        type="submit"
        disabled={!isDirty || saving || readingQr}
        className="mt-6 min-h-12 w-full rounded-xl bg-emerald-500 px-8 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-40 sm:w-auto"
      >
        {saving ? "Saving..." : "Update payment details"}
      </button>
    </form>
  );
}

function NumberField({ label, value, onChange }) {
  return (
    <label className="block text-sm font-semibold text-slate-300">
      {label}
      <input
        type="tel"
        maxLength={20}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="0917 123 4567"
        className="mt-2 min-h-12 w-full rounded-xl border border-slate-700 bg-slate-800 px-4 text-base font-normal text-white placeholder-slate-500 focus:border-emerald-500/50 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
      />
    </label>
  );
}
