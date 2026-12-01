import { requireTrainer, supabaseAdmin } from "./_lib/trainer.js";

// Switches a client between online and in-person coaching.
// In-person clients only see a programmed workout after it is completed with
// their trainer; online clients see their plan as soon as it is unlocked.
export default async function handler(req, res) {
  try {
    const trainer = await requireTrainer(req, res);
    if (!trainer) return;

    const { clientUserId, coachingType } = req.body || {};

    if (!clientUserId || !["online", "in_person"].includes(coachingType)) {
      return res
        .status(400)
        .json({ error: "clientUserId and coachingType (online or in_person) are required" });
    }

    const { data, error } = await supabaseAdmin
      .from("profiles")
      .update({ coaching_type: coachingType })
      .eq("id", clientUserId)
      .eq("role", "client")
      .select("id, coaching_type")
      .maybeSingle();

    if (error) {
      const missingColumn = /coaching_type/.test(error.message);
      return res.status(400).json({
        error: missingColumn
          ? "Run the latest Supabase migration (programming upgrade) first."
          : error.message,
      });
    }

    if (!data) return res.status(404).json({ error: "Client not found." });

    return res.status(200).json({ success: true, coachingType: data.coaching_type });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: "Could not update coaching type." });
  }
}
