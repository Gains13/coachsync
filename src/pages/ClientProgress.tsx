import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Plus } from "lucide-react";
import { supabase } from "../lib/supabaseClient";
import ClientLayout from "../components/ClientLayout";
import PageHeader from "../components/ui/PageHeader";
import ProgressionView from "../components/ProgressionView";
import { btnPrimary } from "../components/ui/styles";
import { loadCoachingType, type CoachingType } from "../lib/coaching";

// The client's "Plan & progression" tab: where they are in the plan, and how
// each lift is trending across programmed, in-person and their own workouts.
export default function ClientProgress() {
  const [userId, setUserId] = useState("");
  const [coachingType, setCoachingType] = useState<CoachingType>("online");
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        setError("You must be logged in to view progress.");
        return;
      }

      const [type, unread] = await Promise.all([
        loadCoachingType(user.id),
        supabase
          .from("messages")
          .select("id", { count: "exact", head: true })
          .eq("client_user_id", user.id)
          .eq("receiver_user_id", user.id)
          .is("read_at", null),
      ]);

      setCoachingType(type);
      setUnreadMessages(unread.count || 0);
      setUserId(user.id);
    })();
  }, []);

  return (
    <ClientLayout unreadMessages={unreadMessages}>
      <PageHeader
        eyebrow="Your training"
        title="Plan & progression"
        description="Where you are in your plan, and how every lift is moving. Tap a lift to see its chart."
        actions={
          <Link to="/client-log-activity" className={btnPrimary}>
            <Plus className="h-4 w-4" /> Log a workout
          </Link>
        }
      />

      {error ? (
        <p className="rounded-2xl border border-red-100 bg-red-50 p-4 text-sm font-semibold text-red-700">{error}</p>
      ) : userId ? (
        <ProgressionView clientUserId={userId} audience="client" coachingType={coachingType} />
      ) : (
        <p className="rounded-[18px] border border-line bg-white p-6 text-sm font-semibold text-muted">Loading...</p>
      )}
    </ClientLayout>
  );
}
