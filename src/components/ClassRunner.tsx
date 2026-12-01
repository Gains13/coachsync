import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play, Volume2, VolumeX, X } from "lucide-react";
import ExerciseImage from "./ExerciseImage";
import { FORMAT_LABELS, blockSummary, type ClassBlock, type ClassExercise } from "../lib/classes";

type Step = {
  block: ClassBlock;
  blockIndex: number;
  kind: "work" | "rest" | "clock" | "list";
  seconds: number; // 0 = untimed, coach taps Next
  exercise?: ClassExercise;
  next?: ClassExercise;
  round?: number;
  label: string;
};

// Turns the class blocks into a timeline the runner can step through.
function buildSteps(blocks: ClassBlock[]): Step[] {
  const steps: Step[] = [];
  blocks.forEach((block, blockIndex) => {
    const list = block.exercises;
    if ((block.format === "circuit" || block.format === "intervals") && list.length && block.work > 0) {
      for (let round = 1; round <= block.rounds; round += 1) {
        list.forEach((exercise, index) => {
          const isLastInRound = index === list.length - 1;
          const next = isLastInRound ? (round < block.rounds ? list[0] : undefined) : list[index + 1];
          steps.push({ block, blockIndex, kind: "work", seconds: block.work, exercise, next, round, label: "Work" });
          const restSeconds = isLastInRound && round < block.rounds && block.roundRest ? block.roundRest : block.rest;
          if (restSeconds > 0 && (round < block.rounds || !isLastInRound)) {
            steps.push({
              block,
              blockIndex,
              kind: "rest",
              seconds: restSeconds,
              next,
              round,
              label: isLastInRound && block.roundRest ? "Round rest" : "Rest",
            });
          }
        });
      }
    } else if (block.format === "emom" && list.length && block.minutes > 0) {
      for (let minute = 0; minute < block.minutes; minute += 1) {
        steps.push({
          block,
          blockIndex,
          kind: "clock",
          seconds: 60,
          exercise: list[minute % list.length],
          next: list[(minute + 1) % list.length],
          round: minute + 1,
          label: `Minute ${minute + 1} of ${block.minutes}`,
        });
      }
    } else if (block.format === "amrap" && block.minutes > 0) {
      steps.push({ block, blockIndex, kind: "clock", seconds: block.minutes * 60, label: `AMRAP ${block.minutes} min` });
    } else {
      steps.push({ block, blockIndex, kind: "list", seconds: 0, label: blockSummary(block) || FORMAT_LABELS[block.format] });
    }
  });
  return steps;
}

function fmt(seconds: number) {
  const value = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, "0")}`;
}

export default function ClassRunner({
  title,
  blocks,
  onClose,
}: {
  title: string;
  blocks: ClassBlock[];
  onClose: () => void;
}) {
  const steps = useMemo(() => buildSteps(blocks), [blocks]);
  const [index, setIndex] = useState(0);
  const [running, setRunning] = useState(false);
  const [remaining, setRemaining] = useState(steps[0]?.seconds || 0);
  const [elapsed, setElapsed] = useState(0); // for untimed steps
  const [sound, setSound] = useState(true);
  const audio = useRef<AudioContext | null>(null);
  const lastBeep = useRef(-1);
  // Timestamps live in refs so pausing/resuming never drifts.
  const remainingRef = useRef(steps[0]?.seconds || 0);
  const elapsedRef = useRef(0);

  function setLeft(value: number) {
    remainingRef.current = value;
    setRemaining(value);
  }

  function setUp(value: number) {
    elapsedRef.current = value;
    setElapsed(value);
  }

  const step = steps[index];

  function beep(frequency: number, duration = 0.15) {
    if (!sound) return;
    try {
      audio.current = audio.current || new AudioContext();
      const context = audio.current;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.25, context.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + duration);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + duration);
    } catch {
      // Audio unavailable: the screen still works.
    }
  }

  function goTo(nextIndex: number, keepRunning = running) {
    const clamped = Math.min(Math.max(nextIndex, 0), steps.length - 1);
    setIndex(clamped);
    setLeft(steps[clamped]?.seconds || 0);
    setUp(0);
    lastBeep.current = -1;
    setRunning(keepRunning);
  }

  // Tick: count down timed steps, count up untimed ones, auto-advance.
  useEffect(() => {
    if (!running || !step) return;
    const startedAt = performance.now();
    const endsAt = startedAt + remainingRef.current * 1000;
    const elapsedBase = elapsedRef.current;

    const timer = window.setInterval(() => {
      const now = performance.now();

      if (step.seconds === 0) {
        setUp(elapsedBase + (now - startedAt) / 1000);
        return;
      }

      const left = (endsAt - now) / 1000;
      const whole = Math.ceil(left);
      if (whole <= 3 && whole >= 1 && whole !== lastBeep.current) {
        lastBeep.current = whole;
        beep(660);
      }

      if (left <= 0) {
        window.clearInterval(timer);
        beep(step.kind === "work" ? 440 : 990, 0.35);
        if (index < steps.length - 1) goTo(index + 1, true);
        else {
          setLeft(0);
          setRunning(false);
        }
        return;
      }

      setLeft(left);
    }, 200);

    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, index]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key === " ") {
        event.preventDefault();
        setRunning((value) => !value);
      }
      if (event.key === "ArrowRight") goTo(index + 1);
      if (event.key === "ArrowLeft") goTo(index - 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, running]);

  if (!step) return null;

  const isRest = step.kind === "rest";
  const blockSteps = steps.filter((item) => item.blockIndex === step.blockIndex);
  const progress = step.seconds ? 1 - remaining / step.seconds : 0;
  const background = isRest ? "bg-emerald-900" : "bg-[#0b1020]";

  return (
    <div className={`fixed inset-0 z-[70] flex flex-col text-white ${background}`} role="dialog" aria-modal="true" aria-label="Run class">
      <header className="flex items-center gap-3 px-4 py-3 sm:px-6">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm text-white/60">{title}</p>
          <p className="truncate font-display text-lg font-bold">
            {step.block.name || FORMAT_LABELS[step.block.format]}
            {step.round && step.block.format !== "emom" ? ` · Round ${step.round} of ${step.block.rounds}` : ""}
          </p>
        </div>
        <button type="button" onClick={() => setSound((value) => !value)} aria-label={sound ? "Mute" : "Unmute"} className="rounded-xl bg-white/10 p-2.5 hover:bg-white/20">
          {sound ? <Volume2 className="h-5 w-5" /> : <VolumeX className="h-5 w-5" />}
        </button>
        <button type="button" onClick={onClose} aria-label="Close" className="rounded-xl bg-white/10 p-2.5 hover:bg-white/20">
          <X className="h-5 w-5" />
        </button>
      </header>

      <div className="h-1.5 bg-white/10">
        <div className="h-full bg-white/70 transition-[width] duration-200" style={{ width: `${progress * 100}%` }} />
      </div>

      <main className="flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-4 py-4 text-center">
        <div className="my-auto flex w-full flex-col items-center gap-3">
        <p className={`text-sm font-bold uppercase tracking-[0.2em] ${isRest ? "text-emerald-200" : "text-white/60"}`}>{step.label}</p>

        {step.seconds > 0 ? (
          <p className="font-display text-[min(24vw,17vh)] font-extrabold leading-none tabular-nums">{fmt(remaining)}</p>
        ) : (
          <p className="font-display text-5xl font-bold tabular-nums text-white/70">{fmt(elapsed)}</p>
        )}

        {step.exercise && (
          <div className="flex flex-col items-center gap-3">
            <div className="w-[min(16rem,26vh)]">
              <ExerciseImage name={step.exercise.name} imageUrl={step.exercise.imageUrl} size="lg" zoomable={false} className="border-white/10" />
            </div>
            <h2 className="font-display text-[min(10vw,7vh)] font-extrabold leading-tight">{step.exercise.name}</h2>
            {step.exercise.prescription && <p className="text-xl text-white/80">{step.exercise.prescription}</p>}
            {(step.exercise.easier || step.exercise.harder) && (
              <p className="text-base text-white/70">
                {step.exercise.easier && <>Easier: {step.exercise.easier}</>}
                {step.exercise.easier && step.exercise.harder && " · "}
                {step.exercise.harder && <>Harder: {step.exercise.harder}</>}
              </p>
            )}
          </div>
        )}

        {isRest && step.next && (
          <div className="flex flex-col items-center gap-2">
            <p className="text-sm font-bold uppercase tracking-wide text-emerald-200">Next up</p>
            <ExerciseImage name={step.next.name} imageUrl={step.next.imageUrl} size="md" zoomable={false} />
            <p className="font-display text-4xl font-bold">{step.next.name}</p>
          </div>
        )}

        {(step.kind === "list" || (step.kind === "clock" && !step.exercise)) && (
          <ol className="w-full max-w-2xl space-y-2 text-left">
            {step.block.exercises.map((exercise, position) => (
              <li key={exercise.key} className="flex items-center gap-3 rounded-2xl bg-white/10 p-3">
                <span className="w-6 text-center text-lg font-bold text-white/60">{position + 1}</span>
                <ExerciseImage name={exercise.name} imageUrl={exercise.imageUrl} size="sm" zoomable={false} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-xl font-bold sm:text-2xl">{exercise.name}</span>
                  {(exercise.easier || exercise.harder) && (
                    <span className="block truncate text-sm text-white/60">
                      {[exercise.easier && `Easier: ${exercise.easier}`, exercise.harder && `Harder: ${exercise.harder}`].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-lg font-semibold text-white/80">{exercise.prescription}</span>
              </li>
            ))}
          </ol>
        )}

        {!isRest && step.next && step.kind !== "list" && (
          <p className="text-base text-white/60">Next: {step.next.name}</p>
        )}
        {step.block.notes && <p className="max-w-2xl text-base text-white/70">{step.block.notes}</p>}
        </div>
      </main>

      <footer className="flex items-center justify-center gap-3 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2">
        <button type="button" onClick={() => goTo(index - 1)} disabled={index === 0} aria-label="Previous" className="rounded-2xl bg-white/10 p-4 hover:bg-white/20 disabled:opacity-30">
          <ChevronLeft className="h-7 w-7" />
        </button>
        <button
          type="button"
          onClick={() => {
            if (!audio.current) beep(1, 0.01); // unlock audio on first tap (iOS)
            setRunning((value) => !value);
          }}
          className="inline-flex h-16 min-w-40 items-center justify-center gap-2 rounded-2xl bg-[#ffffff] px-6 text-lg font-bold text-[#0b1020] hover:opacity-90"
        >
          {running ? <Pause className="h-6 w-6" /> : <Play className="h-6 w-6 fill-current" />}
          {running ? "Pause" : index === 0 && remaining === steps[0].seconds && elapsed === 0 ? "Start" : "Resume"}
        </button>
        <button type="button" onClick={() => goTo(index + 1)} disabled={index === steps.length - 1} aria-label="Next" className="rounded-2xl bg-white/10 p-4 hover:bg-white/20 disabled:opacity-30">
          <ChevronRight className="h-7 w-7" />
        </button>
      </footer>
      <p className="pb-3 text-center text-xs text-white/40">
        Step {index + 1} of {steps.length} · {blockSteps.indexOf(step) + 1}/{blockSteps.length} in this block
      </p>
    </div>
  );
}
