import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import ModalShell from "../ModalShell";
import { ModalHeader } from "./ui";
import { formatMoney } from "../../lib/format";
import { personKey, personName } from "../../lib/people";
import { supabase } from "../../lib/supabase";

export default function PayQrModal({ billId, guestToken, person, amount, onClose }) {
  const [image, setImage] = useState(null);
  const [failed, setFailed] = useState(false);
  const personId = personKey(person);
  const name = personName(person);

  useEffect(() => {
    let closed = false;
    supabase
      .rpc("get_pay_qr", { p_bill: billId, p_person: personId, p_token: guestToken })
      .then(({ data, error }) => {
        if (closed) return;
        if (error) console.error("[PayQrModal]", error);
        if (data) setImage(data);
        else setFailed(true);
      });
    return () => {
      closed = true;
    };
  }, [billId, personId, guestToken]);

  return (
    <ModalShell label={`QR code of ${name}`} onClose={onClose}>
      <ModalHeader title="Scan to pay" onClose={onClose} />
      <div className="text-center">
        <p className="text-2xl font-bold">{formatMoney(amount)}</p>
        <p className="mt-1 text-sm text-slate-300 [overflow-wrap:anywhere]">to {name}</p>
        <div className="mt-4 flex min-h-64 items-center justify-center rounded-2xl bg-white p-3">
          {image ? (
            <img src={image} alt={`Payment QR code of ${name}`} className="max-h-[55dvh] max-w-full" />
          ) : (
            <p role="status" className="text-sm text-slate-700">
              {failed ? "Couldn't load the QR code. Close this and try again." : "Loading..."}
            </p>
          )}
        </div>
        {image && (
          <>
            <a
              href={image}
              download="payment-qr.jpg"
              className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-600 px-4 text-sm font-semibold transition hover:bg-slate-800"
            >
              <Download className="h-4 w-4" />
              Save picture
            </a>
            <p className="mt-2 text-xs text-slate-400">
              On this phone? Save the picture, then upload it in your payment app.
            </p>
          </>
        )}
      </div>
    </ModalShell>
  );
}
