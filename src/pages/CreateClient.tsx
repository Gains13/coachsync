import { useState } from "react";
import { supabase } from "../lib/supabaseClient";
import TrainerLayout from "../components/TrainerLayout";
import PageHeader from "../components/ui/PageHeader";
import { Link } from "react-router-dom";
import AddClientsWithoutApp from "../components/AddClientsWithoutApp";
import { loginMessage, type CoachingType } from "../lib/coaching";

export default function CreateClient() {
  const [mode, setMode] = useState<"one" | "many">("one");
  // A login is only created when the trainer chooses to send one.
  const [sendLogin, setSendLogin] = useState(false);
  const [coachingType, setCoachingType] = useState<CoachingType>("in_person");
  const [createdClient, setCreatedClient] = useState<{ id: string; name: string } | null>(null);
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [clientId, setClientId] = useState("");

  const [startingWeight, setStartingWeight] = useState("");
  const [bodyFat, setBodyFat] = useState("");
  const [muscleMass, setMuscleMass] = useState("");
  const [visceralFat, setVisceralFat] = useState("");
  const [bmi, setBmi] = useState("");
  const [assessmentNotes, setAssessmentNotes] = useState("");

  const [mainGoal, setMainGoal] = useState("");
  const [shortTermGoal, setShortTermGoal] = useState("");
  const [longTermGoal, setLongTermGoal] = useState("");
  const [coachNotes, setCoachNotes] = useState("");

  const [statusMessage, setStatusMessage] = useState("");
  const [temporaryPassword, setTemporaryPassword] = useState("");
  const [createdClientEmail, setCreatedClientEmail] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  async function createClientProfile(event: React.FormEvent) {
    event.preventDefault();

    if (!fullName.trim()) {
      setStatusMessage("Add the client's name.");
      return;
    }

    if (sendLogin && !email.trim()) {
      setStatusMessage('Add their email to send them a login, or untick "Send them an app login now".');
      return;
    }

    setIsSaving(true);
    setTemporaryPassword("");
    setCreatedClientEmail("");
    setCreatedClient(null);
    setStatusMessage(sendLogin ? "Creating client and login..." : "Adding client...");

    const cleanEmail = email.trim().toLowerCase();
    const cleanFullName = fullName.trim();
    const cleanClientId = clientId.trim().toLowerCase();

    let newUserId = "";
    let newTemporaryPassword = "";

    try {
      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError || !session) {
        setStatusMessage("You must be logged in as a trainer to create clients.");
        setIsSaving(false);
        return;
      }

      const response = await fetch("/api/invite-client", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          email: sendLogin ? cleanEmail : "",
          fullName: cleanFullName,
          clientId: cleanClientId,
          coachingType,
          appAccess: sendLogin ? "active" : "none",
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        setStatusMessage(
          "Failed to create client account: " +
            (result.error || "Unknown error.")
        );
        setIsSaving(false);
        return;
      }

      newUserId = result.userId;
      newTemporaryPassword = result.temporaryPassword;

      if (!newUserId) {
        setStatusMessage(
          "Client account was created, but no user ID was returned. Check api/invite-client.js response."
        );
        setIsSaving(false);
        return;
      }

      if (sendLogin && !newTemporaryPassword) {
        setStatusMessage(
          "Client account was created, but no temporary password was returned. Check api/invite-client.js response."
        );
        setIsSaving(false);
        return;
      }
    } catch (error) {
      console.error(error);
      setStatusMessage("Network error creating client account. Check your connection.");
      setIsSaving(false);
      return;
    }

    const { error: assessmentError } = await supabase
      .from("client_assessments")
      .insert({
        client_user_id: newUserId,
        starting_weight: startingWeight.trim(),
        body_fat: bodyFat.trim(),
        muscle_mass: muscleMass.trim(),

        // Keeping existing database columns so nothing breaks:
        // waist = visceral fat
        // hips = BMI
        // chest = unused/blank for now
        waist: visceralFat.trim(),
        hips: bmi.trim(),
        chest: "",

        notes: assessmentNotes.trim(),
      });

    if (assessmentError) {
      console.error(assessmentError);
      setStatusMessage(
        "Client account created, but assessment failed: " +
          assessmentError.message
      );
      setIsSaving(false);
      return;
    }

    const { error: goalsError } = await supabase.from("client_goals").insert({
      client_user_id: newUserId,
      main_goal: mainGoal.trim(),
      short_term_goal: shortTermGoal.trim(),
      long_term_goal: longTermGoal.trim(),
      coach_notes: coachNotes.trim(),
    });

    if (goalsError) {
      console.error(goalsError);
      setStatusMessage(
        "Client account and assessment created, but goals failed: " +
          goalsError.message
      );
      setIsSaving(false);
      return;
    }

    setCreatedClient({ id: newUserId, name: cleanFullName });
    if (sendLogin) {
      setCreatedClientEmail(cleanEmail);
      setTemporaryPassword(newTemporaryPassword);
      setStatusMessage("Client added. Copy the login details below and send them to the client.");
    } else {
      setStatusMessage("");
    }
    setSendLogin(false);

    setEmail("");
    setFullName("");
    setClientId("");

    setStartingWeight("");
    setBodyFat("");
    setMuscleMass("");
    setVisceralFat("");
    setBmi("");
    setAssessmentNotes("");

    setMainGoal("");
    setShortTermGoal("");
    setLongTermGoal("");
    setCoachNotes("");

    setIsSaving(false);
  }

  function copyLoginDetails() {
    navigator.clipboard.writeText(loginMessage(createdClientEmail, temporaryPassword));
    setStatusMessage("Login message copied. You can now send it to the client.");
  }

  return (
    <TrainerLayout>
        <PageHeader
          backTo="/clients"
          backLabel="Clients"
          title="Add client"
          description="Just a name is enough. Send them an app login now or any time later, only if they want to use the app."
        />

        <div className="mb-4 grid grid-cols-2 gap-1 rounded-2xl border border-line bg-white p-1" role="tablist">
          {(
            [
              ["one", "One client"],
              ["many", "Several at once"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={mode === value}
              onClick={() => setMode(value)}
              className={`h-10 rounded-xl text-sm font-bold transition ${
                mode === value ? "bg-accent text-white" : "text-muted hover:bg-canvas"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {mode === "many" ? (
          <AddClientsWithoutApp />
        ) : (


        <form
          onSubmit={createClientProfile}
          className="rounded-[18px] border border-line bg-white p-4 sm:p-6"
        >
          <div className="space-y-6 sm:space-y-8">
            <FormSection
              title="Client Info"
              description="Their name is all you need. Everything else is optional."
            >
              <div className="grid gap-4 md:grid-cols-2">
                <Input
                  label="Full Name"
                  value={fullName}
                  onChange={setFullName}
                  placeholder="Adam Smith"
                />

                <div>
                  <span className="mb-2 block text-sm font-semibold text-ink/80">Coaching</span>
                  <div className="grid grid-cols-2 gap-1 rounded-xl bg-canvas p-1" role="radiogroup" aria-label="Coaching type">
                    {(
                      [
                        ["in_person", "In person"],
                        ["online", "Online"],
                      ] as [CoachingType, string][]
                    ).map(([value, label]) => (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={coachingType === value}
                        onClick={() => setCoachingType(value)}
                        className={`h-10 rounded-lg text-sm font-bold ${
                          coachingType === value ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-2xl border border-line p-4">
                <input
                  type="checkbox"
                  checked={sendLogin}
                  onChange={(event) => setSendLogin(event.target.checked)}
                  className="mt-0.5 h-5 w-5 accent-[var(--color-accent)]"
                />
                <span>
                  <span className="block text-sm font-bold text-ink">Send them an app login now</span>
                  <span className="block text-sm text-muted">
                    Only if they've chosen to use the app. Otherwise leave this off: you can send a login any time from their client page.
                  </span>
                </span>
              </label>

              {sendLogin && (
                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  <Input
                    label="Client Email"
                    value={email}
                    onChange={setEmail}
                    placeholder="client@email.com"
                    type="email"
                  />
                  <Input
                    label="Client ID (optional)"
                    value={clientId}
                    onChange={setClientId}
                    placeholder="Made from their name if blank"
                  />
                </div>
              )}
            </FormSection>

            <FormSection
              title="Assessment"
              description="Record the client's starting measurements and baseline notes."
            >
              <div className="grid gap-4 md:grid-cols-3">
                <Input
                  label="Starting Weight"
                  value={startingWeight}
                  onChange={setStartingWeight}
                  placeholder="180 lbs"
                />

                <Input
                  label="Body Fat"
                  value={bodyFat}
                  onChange={setBodyFat}
                  placeholder="18%"
                />

                <Input
                  label="Muscle Mass"
                  value={muscleMass}
                  onChange={setMuscleMass}
                  placeholder="140 lbs"
                />

                <Input
                  label="Visceral Fat"
                  value={visceralFat}
                  onChange={setVisceralFat}
                  placeholder="10"
                />

                <Input
                  label="BMI"
                  value={bmi}
                  onChange={setBmi}
                  placeholder="27.5"
                />
              </div>

              <TextArea
                label="Assessment Notes"
                value={assessmentNotes}
                onChange={setAssessmentNotes}
                placeholder="Posture notes, movement limitations, baseline notes..."
              />
            </FormSection>

            <FormSection
              title="Client Goals"
              description="Set the client's main goal, short-term focus, and long-term target."
            >
              <div className="grid gap-4 md:grid-cols-3">
                <Input
                  label="Main Goal"
                  value={mainGoal}
                  onChange={setMainGoal}
                  placeholder="Build strength"
                />

                <Input
                  label="Short-Term Goal"
                  value={shortTermGoal}
                  onChange={setShortTermGoal}
                  placeholder="Complete Week 1 consistently"
                />

                <Input
                  label="Long-Term Goal"
                  value={longTermGoal}
                  onChange={setLongTermGoal}
                  placeholder="Train independently by end of summer"
                />
              </div>

              <TextArea
                label="Coach Notes"
                value={coachNotes}
                onChange={setCoachNotes}
                placeholder="Anything you want to remember as the trainer..."
              />
            </FormSection>
          </div>

          {statusMessage && (
            <p className="mt-6 rounded-2xl border border-line bg-canvas p-4 text-sm font-medium leading-6 text-ink/80">
              {statusMessage}
            </p>
          )}

          {createdClient && !temporaryPassword && (
            <div className="mt-6 rounded-[18px] border border-emerald-100 bg-emerald-50 p-5">
              <h2 className="text-lg font-bold text-emerald-900">{createdClient.name} added</h2>
              <p className="mt-1 text-sm leading-6 text-emerald-800">
                No login was created. Program them, run sessions and track progress as normal.
              </p>
              <Link
                to={`/clients/${createdClient.id}`}
                className="mt-3 inline-flex rounded-2xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white hover:bg-emerald-700"
              >
                Open {createdClient.name.split(" ")[0]}'s page
              </Link>
            </div>
          )}

          {temporaryPassword && createdClientEmail && (
            <div className="mt-6 rounded-[18px] border border-emerald-100 bg-emerald-50 p-5">
              <h2 className="text-lg font-bold text-emerald-900">
                Client Login Details
              </h2>

              <p className="mt-2 text-sm leading-6 text-emerald-800">
                Copy these details now. The temporary password is only shown on
                this screen.
              </p>

              <div className="mt-4 space-y-3 rounded-2xl bg-white p-4 text-sm text-ink/80">
                <p>
                  <span className="font-bold">Login link:</span>{" "}
                  {window.location.origin}
                </p>

                <p>
                  <span className="font-bold">Email:</span>{" "}
                  {createdClientEmail}
                </p>

                <p className="break-all">
                  <span className="font-bold">Temporary password:</span>{" "}
                  {temporaryPassword}
                </p>
              </div>

              <button
                type="button"
                onClick={copyLoginDetails}
                className="mt-4 w-full rounded-2xl bg-emerald-600 px-5 py-3 font-semibold text-white transition hover:bg-emerald-700 sm:w-auto"
              >
                Copy Login Message
              </button>
            </div>
          )}

          <button
            type="submit"
            disabled={isSaving}
            className="mt-6 w-full rounded-2xl bg-accent px-5 py-4 font-semibold text-white transition hover:bg-accent-dark disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSaving ? "Saving..." : sendLogin ? "Add client & create login" : "Add client"}
          </button>
        </form>
        )}
    </TrainerLayout>
  );
}


function FormSection({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-[18px] border border-line bg-canvas p-4 sm:p-5">
      <div className="mb-5">
        <h2 className="text-lg font-bold text-ink sm:text-xl">{title}</h2>

        <p className="mt-1 text-sm leading-6 text-muted">{description}</p>
      </div>

      {children}
    </section>
  );
}

function Input({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  type?: string;
}) {
  return (
    <div>
      <label className="mb-2 block text-sm font-semibold text-ink/80">
        {label}
      </label>

      <input
        value={value}
        type={type}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="w-full rounded-xl border border-line bg-white px-4 py-3 text-ink outline-none ring-0 placeholder:text-muted focus:border-accent/40 focus:ring-2 focus:ring-line"
      />
    </div>
  );
}

function TextArea({
  label,
  value,
  onChange,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <div className="mt-4">
      <label className="mb-2 block text-sm font-semibold text-ink/80">
        {label}
      </label>

      <textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        rows={4}
        className="w-full rounded-xl border border-line bg-white px-4 py-3 text-ink outline-none ring-0 placeholder:text-muted focus:border-accent/40 focus:ring-2 focus:ring-line"
      />
    </div>
  );
}