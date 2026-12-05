import { requireTrainer, supabaseAdmin } from "./_lib/trainer.js";
import {
  NO_LOGIN_BAN,
  createTemporaryPassword,
  isPlaceholderEmail,
} from "./_lib/clients.js";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// grant:  give a managed (no-app) client a real login, returns a temporary password
// resend: new temporary password for a client who already has app access
//         (e.g. the first one was never saved); also clears any lock-out
// revoke: block a client's login and mark them as managed without the app
export default async function handler(req, res) {
  try {
    const trainer = await requireTrainer(req, res);
    if (!trainer) return;

    const { clientUserId, action } = req.body || {};
    const email = String(req.body?.email || "").trim().toLowerCase();

    if (!clientUserId || !["grant", "resend", "revoke"].includes(action)) {
      return res
        .status(400)
        .json({ error: "clientUserId and action (grant, resend or revoke) are required." });
    }

    const { data: profile, error: profileError } = await supabaseAdmin
      .from("profiles")
      .select("*")
      .eq("id", clientUserId)
      .maybeSingle();

    if (profileError) return res.status(400).json({ error: profileError.message });
    if (!profile || profile.role !== "client") {
      return res.status(404).json({ error: "Client not found." });
    }

    const { data: authData, error: authError } =
      await supabaseAdmin.auth.admin.getUserById(clientUserId);
    if (authError || !authData?.user) {
      return res.status(400).json({ error: authError?.message || "Client login record not found." });
    }
    const metadata = authData.user.user_metadata || {};

    if (action === "resend") {
      const loginEmail = authData.user.email || "";

      if (profile.app_access === "none" || isPlaceholderEmail(loginEmail)) {
        return res.status(400).json({
          error: "This client doesn't have app access yet. Use Send app login instead.",
        });
      }

      const temporaryPassword = createTemporaryPassword();
      const { error } = await supabaseAdmin.auth.admin.updateUserById(clientUserId, {
        password: temporaryPassword,
        ban_duration: "none",
        user_metadata: { ...metadata, must_change_password: true },
      });
      if (error) return res.status(400).json({ error: error.message });

      // A fresh login shouldn't be blocked by old failed attempts.
      const { error: securityError } = await supabaseAdmin.from("login_security").upsert(
        {
          email: loginEmail,
          failed_attempts: 0,
          locked_until: null,
          status: "active",
          last_failed_at: null,
          suspended_at: null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "email" }
      );
      if (securityError) console.error("Could not clear login lock-out:", securityError.message);

      return res.status(200).json({ success: true, email: loginEmail, temporaryPassword });
    }

    if (action === "revoke") {
      const { error } = await supabaseAdmin.auth.admin.updateUserById(clientUserId, {
        ban_duration: NO_LOGIN_BAN,
        user_metadata: { ...metadata, managed_without_app: true },
      });
      if (error) return res.status(400).json({ error: error.message });

      const { error: updateError } = await supabaseAdmin
        .from("profiles")
        .update({ app_access: "none" })
        .eq("id", clientUserId);
      if (updateError) return res.status(400).json({ error: updateError.message });

      return res.status(200).json({ success: true, appAccess: "none" });
    }

    // grant
    const currentEmail = authData.user.email || "";
    const loginEmail = email || (isPlaceholderEmail(currentEmail) ? "" : currentEmail);

    if (!EMAIL.test(loginEmail) || isPlaceholderEmail(loginEmail)) {
      return res.status(400).json({ error: "Enter the client's real email address." });
    }

    const temporaryPassword = createTemporaryPassword();
    const { error } = await supabaseAdmin.auth.admin.updateUserById(clientUserId, {
      email: loginEmail,
      email_confirm: true,
      password: temporaryPassword,
      ban_duration: "none",
      user_metadata: { ...metadata, must_change_password: true, managed_without_app: false },
    });

    if (error) {
      const taken = /already|registered|exists/i.test(error.message);
      return res.status(400).json({
        error: taken ? "That email is already used by another account." : error.message,
      });
    }

    const { error: updateError } = await supabaseAdmin
      .from("profiles")
      .update({ app_access: "active" })
      .eq("id", clientUserId);
    if (updateError) return res.status(400).json({ error: updateError.message });

    return res.status(200).json({
      success: true,
      appAccess: "active",
      email: loginEmail,
      temporaryPassword,
    });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: "Could not change app access." });
  }
}
