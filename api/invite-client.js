import { createClient } from "@supabase/supabase-js";
import {
  NO_LOGIN_BAN,
  createTemporaryPassword,
  createUnusablePassword,
  placeholderEmail,
  slugClientId,
  uniqueClientId,
} from "./_lib/clients.js";

export default async function handler(request, response) {
  if (request.method !== "POST") {
    return response.status(405).json({
      error: "Method not allowed. Use POST.",
    });
  }

  try {
    const supabaseUrl = process.env.SUPABASE_URL;
    const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!supabaseUrl || !serviceRoleKey) {
      return response.status(500).json({
        error:
          "Missing server environment variables. Check SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.",
      });
    }

    const authHeader = request.headers.authorization;

    if (!authHeader) {
      return response.status(401).json({
        error: "Missing Authorization header.",
      });
    }

    const token = authHeader.replace("Bearer ", "");

    const serverSupabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    const {
      data: { user },
      error: userError,
    } = await serverSupabase.auth.getUser(token);

    if (userError || !user) {
      return response.status(401).json({
        error: "Could not verify trainer session.",
      });
    }

    const { data: trainerProfile, error: trainerProfileError } =
      await serverSupabase
        .from("profiles")
        .select("id, role")
        .eq("id", user.id)
        .maybeSingle();

    if (trainerProfileError || !trainerProfile) {
      return response.status(403).json({
        error: "Trainer profile not found.",
      });
    }

    if (trainerProfile.role !== "trainer") {
      return response.status(403).json({
        error: "Only trainers can create clients.",
      });
    }

    // "none" = a client the trainer manages without the app: no login, no
    // email sent, and email/client ID are optional.
    const appAccess = request.body?.appAccess === "none" ? "none" : "active";
    const coachingType =
      request.body?.coachingType === "in_person" ? "in_person" : "online";
    const withApp = appAccess === "active";

    const fullName = String(request.body?.fullName || "").trim().slice(0, 120);
    const typedEmail = String(request.body?.email || "").trim().toLowerCase();
    let clientId = String(request.body?.clientId || "").trim().toLowerCase();

    if (!fullName) {
      return response.status(400).json({
        error: "Client full name is required.",
      });
    }

    if (withApp && !typedEmail) {
      return response.status(400).json({
        error: "Client email is required to give them app access.",
      });
    }

    if (!clientId) {
      if (withApp) {
        return response.status(400).json({
          error: "Client ID is required.",
        });
      }
      clientId = await uniqueClientId(serverSupabase, slugClientId(fullName));
    }

    const email = typedEmail || placeholderEmail();
    const temporaryPassword = withApp
      ? createTemporaryPassword()
      : createUnusablePassword();

    const { data: createdUserData, error: createUserError } =
      await serverSupabase.auth.admin.createUser({
        email,
        password: temporaryPassword,
        email_confirm: true,
        ...(withApp ? {} : { ban_duration: NO_LOGIN_BAN }),
        user_metadata: {
          full_name: fullName,
          role: "client",
          client_id: clientId,
          must_change_password: true,
          ...(withApp ? {} : { managed_without_app: true }),
        },
      });

    if (createUserError) {
      return response.status(400).json({
        error: createUserError.message,
      });
    }

    const createdUserId = createdUserData.user?.id;

    if (!createdUserId) {
      return response.status(500).json({
        error: "Client account was created, but Supabase did not return a user ID.",
      });
    }

    let { error: profileError } = await serverSupabase.from("profiles").upsert({
      id: createdUserId,
      full_name: fullName,
      client_id: clientId,
      role: "client",
      app_access: appAccess,
      coaching_type: coachingType,
    });

    // A no-app client must be recorded as such, so don't silently drop it.
    if (profileError && /app_access|coaching_type/.test(profileError.message)) {
      if (!withApp) {
        await serverSupabase.auth.admin.deleteUser(createdUserId);
        return response.status(400).json({
          error:
            "Run the latest Supabase migration (managed clients) before adding clients without the app.",
        });
      }

      ({ error: profileError } = await serverSupabase.from("profiles").upsert({
        id: createdUserId,
        full_name: fullName,
        client_id: clientId,
        role: "client",
      }));
    }

    if (profileError) {
      return response.status(500).json({
        error:
          "Client account was created, but profile creation failed: " +
          profileError.message,
      });
    }

    return response.status(200).json({
      success: true,
      userId: createdUserId,
      clientId,
      appAccess,
      // Never reveal the unusable password of a no-app client.
      temporaryPassword: withApp ? temporaryPassword : null,
      message: withApp
        ? `Client account created for ${email}.`
        : `${fullName} added. They don't have app access.`,
    });
  } catch (error) {
    return response.status(500).json({
      error:
        error instanceof Error
          ? error.message
          : "Something went wrong creating the client account.",
    });
  }
}