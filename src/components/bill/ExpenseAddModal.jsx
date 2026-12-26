import { useCallback, useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import ModalShell from "../ModalShell";
import { buildExpense, callRpc, errorText, hasTyped, newDraft, nextDraft } from "./ExpenseDraft";
import ExpenseForm from "./ExpenseForm";
import { ReceiptRetry } from "./ReceiptPhoto";
import { ModalHeader } from "./ui";

// What was typed but not saved yet, per bill and person, until the page is closed.
const unsaved = new Map();

export default function ExpenseAddModal({ bill, members, viewerId, guestToken, refresh, onClose }) {
  const draftKey = `${bill.id} ${viewerId}`;
  const [draft, setDraft] = useState(() => unsaved.get(draftKey) || newDraft(viewerId));
  const [saving, setSaving] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(null); // { expenseId, image, another }
  const nameRef = useRef(null);

  const focusName = useCallback(() => requestAnimationFrame(() => nameRef.current?.focus()), []);

  useEffect(() => {
    // Not autoFocus: the pop-up must first remember which button to give the focus back to.
    const frame = focusName();
    return () => cancelAnimationFrame(frame);
  }, [focusName]);

  useEffect(() => {
    if (hasTyped(draft)) unsaved.set(draftKey, draft);
    else unsaved.delete(draftKey);
  }, [draft, draftKey]);

  const change = (patch) =>
    setDraft((d) => ({ ...d, ...(typeof patch === "function" ? patch(d) : patch) }));

  const finish = (another) => {
    if (!another) return onClose();
    setPhotoFailed(null);
    setDraft(nextDraft(draft));
    focusName();
  };

  const save = async (another) => {
    const { error, expense } = buildExpense(draft, members);
    if (error) return toast.error(error);

    setSaving(true);
    let expenseId;
    try {
      expenseId = await callRpc("save_expense", { p_bill: bill.id, p_expense: { ...expense, id: draft.id }, p_token: guestToken });
    } catch (err) {
      toast.error(errorText(err, "Couldn't add the expense. Check your internet and try again."));
      setSaving(false);
      return;
    }

    // From here on the expense exists, so its draft must never be sent again.
    unsaved.delete(draftKey);
    toast.success("Expense added");
    try {
      if (draft.receipt) {
        await callRpc("set_receipt", { p_expense: expenseId, p_image: draft.receipt, p_token: guestToken });
      }
      finish(another);
    } catch (err) {
      console.error("[expenses] receipt", err);
      setPhotoFailed({ expenseId, image: draft.receipt, another });
    }
    setSaving(false);
    refresh();
  };

  // While saving, closing would leave it unclear whether the expense was added.
  const close = () => {
    if (!saving) onClose();
  };

  return (
    <ModalShell label="Add Expense" onClose={close}>
      <ModalHeader title="Add Expense" onClose={close} />
      {photoFailed ? (
        <ReceiptRetry
          expenseId={photoFailed.expenseId}
          image={photoFailed.image}
          guestToken={guestToken}
          onDone={() => {
            finish(photoFailed.another);
            refresh();
          }}
        />
      ) : (
        <ExpenseForm
          draft={draft}
          onChange={change}
          members={members}
          saving={saving}
          onSubmit={() => save(false)}
          submitLabel="Add Expense"
          nameRef={nameRef}
          onAnother={() => save(true)}
        />
      )}
    </ModalShell>
  );
}
