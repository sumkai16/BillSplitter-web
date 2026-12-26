import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import InputField from "./InputField";

/** A password input with a button to show what was typed. */
export default function PasswordField(props) {
  const [shown, setShown] = useState(false);
  const Icon = shown ? EyeOff : Eye;
  return (
    <InputField {...props} type={shown ? "text" : "password"} autoCapitalize="none" spellCheck={false} className="pr-12">
      <button
        type="button"
        onClick={() => setShown(!shown)}
        aria-label={shown ? "Hide password" : "Show password"}
        className="absolute right-0 top-0 flex h-full w-12 items-center justify-center rounded-xl text-slate-400 transition hover:text-white"
      >
        <Icon aria-hidden="true" className="h-5 w-5" />
      </button>
    </InputField>
  );
}
