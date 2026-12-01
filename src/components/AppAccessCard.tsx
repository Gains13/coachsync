import { useState } from "react";
import { Copy, Smartphone, SmartphoneNfc } from "lucide-react";
import {
  grantAppAccess,
  loginMessage,
  revokeAppAccess,
  type AppAccess,
} from "../lib/coaching";
import { btnGhost, btnPrimary } from "./ui/styles";

// On a client's page: give a no-app client a login, or take app access away.
export default function AppAccessCard({
  clientUserId,
  clientName,
  appAccess,
  onChange,
}: {
  clientUserId: string;
  clientName: string;
  appAccess: AppAccess;
  onChange: (access: AppAccess) => void;
}) {
  const [email, setEmail] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const [login, setLogin] = useState<{ email: string; password: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const firstName = clientName.split(" ")[0] || "them";

  async function grant() {
    setIsSaving(true);
    setError("");
    const { data, error: grantError } = await grantAppAccess(clientUserId, email.trim());
    setIsSaving(false);
    if (grantError || !data?.temporaryPassword) {
      setError(grantError || "Could not give app access.");
      return;
    }
    setLogin({ email: data.email, password: data.temporaryPassword });
    onChange("active");
  }

  async function revoke() {
    if (
      !window.confirm(
        `Remove app access for ${clientName}?\n\nThey won't be able to log in. Their plans, sessions and history stay, and you keep managing them here.`
      )
    )
      return;
    setIsSaving(true);
    setError("");
    const { error: revokeError } = await revokeAppAccess(clientUserId);
    setIsSaving(false);
    if (revokeError) {
      setError(revokeError);
      return;
    }
    setLogin(null);
    onChange("none");
  }

  async function copy() {
    if (!login) return;
    try {
      await navigator.clipboard.writeText(loginMessage(login.email, login.password));
      setCopied(true);
    } catch {
      setError("Couldn't copy. Select the details and copy them manually.");
    }
  }

  if (login) {
    return (
      <div className="mb-4 rounded-[18px] border border-emerald-200 bg-emerald-50 p-4">
        <p className="font-bold text-emerald-900">{clientName} can now use the app</p>
        <p className="mt-1 text-sm text-emerald-900">
          Send them these details. The temporary password is only shown once; they'll set their own when they log in.
        </p>
        <dl className="mt-3 grid gap-1 rounded-xl bg-white p-3 text-sm">
          <div className="flex gap-2"><dt className="text-muted">Email:</dt><dd className="font-semibold text-ink">{login.email}</dd></div>
          <div className="flex gap-2"><dt className="text-muted">Temporary password:</dt><dd className="font-mono font-semibold text-ink">{login.password}</dd></div>
        </dl>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={copy} className={btnPrimary}>
            <Copy className="h-4 w-4" /> {copied ? "Copied" : "Copy login message"}
          </button>
          <button type="button" onClick={() => setLogin(null)} className={btnGhost}>
            Done
          </button>
        </div>
        {error && <p className="mt-2 text-sm font-semibold text-red-700">{error}</p>}
      </div>
    );
  }

  if (appAccess === "active") {
    return (
      <div className="mb-4 flex flex-wrap items-center justify-end gap-2 text-sm">
        <button
          type="button"
          onClick={revoke}
          disabled={isSaving}
          className="inline-flex items-center gap-1 font-semibold text-muted hover:text-red-700"
        >
          <SmartphoneNfc className="h-4 w-4" /> Remove app access
        </button>
        {error && <p className="w-full text-right text-sm font-semibold text-red-700">{error}</p>}
      </div>
    );
  }

  return (
    <div className="mb-4 rounded-[18px] border border-line bg-white p-4">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-canvas text-muted">
          <Smartphone className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-bold text-ink">Not on the app</p>
          <p className="text-sm text-muted">
            You manage {firstName} here: program, run sessions and track progress. They have no login and get no emails.
          </p>
        </div>
      </div>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <input
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder={`${firstName}'s email`}
          className="h-11 min-w-0 flex-1 rounded-xl border border-line px-3 text-sm outline-none focus:border-accent/40"
        />
        <button type="button" onClick={grant} disabled={isSaving || !email.trim()} className={btnPrimary}>
          {isSaving ? "Setting up..." : "Give app access"}
        </button>
      </div>
      {error && <p className="mt-2 text-sm font-semibold text-red-700">{error}</p>}
    </div>
  );
}
