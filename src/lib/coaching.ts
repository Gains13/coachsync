import { supabase } from "./supabaseClient";
import { trainerPost } from "./trainerApi";

export type CoachingType = "online" | "in_person";

export const COACHING_LABELS: Record<CoachingType, string> = {
  online: "Online",
  in_person: "In person",
};

export function asCoachingType(value: unknown): CoachingType {
  return value === "in_person" ? "in_person" : "online";
}

// Falls back to "online" (today's behaviour) if the migration hasn't run.
export async function loadCoachingType(userId: string): Promise<CoachingType> {
  const { data, error } = await supabase
    .from("profiles")
    .select("coaching_type")
    .eq("id", userId)
    .maybeSingle();

  if (error || !data) return "online";
  return asCoachingType((data as { coaching_type?: string }).coaching_type);
}

// For in-person clients, a programmed workout is "released" once it has a
// submission: the trainer completed it with them in the session.
export async function loadSubmittedWorkoutIds(userId: string) {
  const { data, error } = await supabase
    .from("workout_submissions")
    .select("workout_id")
    .eq("client_user_id", userId)
    .not("workout_id", "is", null);

  if (error) {
    console.error(error);
    return new Set<string>();
  }

  return new Set(
    ((data || []) as { workout_id: string | null }[])
      .map((row) => row.workout_id)
      .filter(Boolean) as string[]
  );
}

// "none" = a client managed by the trainer without using the app.
export type AppAccess = "active" | "none";

export function asAppAccess(value: unknown): AppAccess {
  return value === "none" ? "none" : "active";
}

export async function loadAppAccess(userId: string): Promise<AppAccess> {
  const { data, error } = await supabase
    .from("profiles")
    .select("app_access")
    .eq("id", userId)
    .maybeSingle();

  if (error || !data) return "active";
  return asAppAccess((data as { app_access?: string }).app_access);
}

export async function addClientWithoutApp(input: {
  fullName: string;
  email?: string;
  coachingType: CoachingType;
}) {
  return trainerPost<{ userId: string; clientId: string }>("/api/invite-client", {
    fullName: input.fullName,
    email: input.email || "",
    coachingType: input.coachingType,
    appAccess: "none",
  });
}

export async function grantAppAccess(clientUserId: string, email: string) {
  return trainerPost<{ email: string; temporaryPassword: string }>("/api/client-app-access", {
    clientUserId,
    email,
    action: "grant",
  });
}

export async function resendLoginDetails(clientUserId: string) {
  return trainerPost<{ email: string; temporaryPassword: string }>("/api/client-app-access", {
    clientUserId,
    action: "resend",
  });
}

export async function revokeAppAccess(clientUserId: string) {
  return trainerPost<{ appAccess: AppAccess }>("/api/client-app-access", {
    clientUserId,
    action: "revoke",
  });
}

export function loginMessage(email: string, temporaryPassword: string) {
  return `Hey! I created your CoachSync account.

Login link: ${window.location.origin}
Email: ${email}
Temporary password: ${temporaryPassword}

Once you log in, you'll be able to view your plan, workouts, goals, and progress.`;
}

export async function saveCoachingType(clientUserId: string, coachingType: CoachingType) {
  const { error } = await trainerPost<{ coachingType: CoachingType }>("/api/set-coaching-type", {
    clientUserId,
    coachingType,
  });
  return error;
}
