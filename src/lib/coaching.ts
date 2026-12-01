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

export async function saveCoachingType(clientUserId: string, coachingType: CoachingType) {
  const { error } = await trainerPost<{ coachingType: CoachingType }>("/api/set-coaching-type", {
    clientUserId,
    coachingType,
  });
  return error;
}
