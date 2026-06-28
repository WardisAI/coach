import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import type { CoachProvider, CoachResponse } from "../lib/coach/types";
import type { CoachPanelProps } from "./ui-types";
import { SetSummaryCard } from "./SetSummaryCard";
import { CitationChip } from "./CitationChip";
import { IconArrowRight } from "./icons";

function providerLabel(p: CoachProvider): string {
  switch (p) {
    case "you.com":
      return "Cited by You.com";
    case "you.com+claude":
      return "You.com + Claude";
    case "offline":
      return "Offline coach";
  }
}

function EmptyState() {
  return (
    <div className="coach__empty">
      <span className="mono-label coach__empty-tag">Awaiting set</span>
      <p className="coach__empty-copy">
        Finish a set. I'll pull the <em>research</em> and tune your next one.
      </p>
      <p className="coach__empty-sub">
        Every cue ships with a source you can open. Counting works offline; the
        cited coaching needs a connection.
      </p>
    </div>
  );
}

function LoadingState() {
  return (
    <div className="coach__loading">
      <span className="mono-label">Coaching</span>
      <span className="coach__loading-title">
        Consulting the&nbsp;<em>literature</em>
        <span className="loading-dots" aria-hidden="true">
          <span />
          <span />
          <span />
        </span>
      </span>
      <p className="coach__loading-sub">
        Querying You.com for peer-reviewed cues on your last set.
      </p>
    </div>
  );
}

function ErrorState({ message }: { message?: string }) {
  return (
    <div className="coach__error">
      <span className="mono-label">Coach offline</span>
      <h3 className="coach__error-title">Couldn't reach the research</h3>
      <p className="coach__error-msg">
        {message || "The coaching request didn't go through."}
      </p>
      <p className="coach__error-note">
        Your reps still counted and the set is saved. Counting runs fully
        on-device — try the coach again once you're back online.
      </p>
    </div>
  );
}

function ReadyState({
  response,
  lastSummary,
  onUseNextSet,
}: {
  response: CoachResponse;
  lastSummary?: CoachPanelProps["lastSummary"];
  onUseNextSet?: CoachPanelProps["onUseNextSet"];
}) {
  const reduce = useReducedMotion();
  const { nextSet } = response;

  return (
    <>
      <span className="coach__provider">{providerLabel(response.provider)}</span>

      <h2 className="coach__headline">{response.headline}</h2>

      {lastSummary ? <SetSummaryCard summary={lastSummary} /> : null}

      <div className="coach__tips">
        <AnimatePresence initial>
          {response.tips.map((tip, i) => (
            <motion.div
              key={i}
              className="tip"
              initial={
                reduce
                  ? { opacity: 0 }
                  : { opacity: 0, y: 16, filter: "blur(6px)" }
              }
              animate={
                reduce
                  ? { opacity: 1 }
                  : { opacity: 1, y: 0, filter: "blur(0px)" }
              }
              transition={{
                duration: reduce ? 0 : 0.5,
                delay: reduce ? 0 : i * 0.09,
                ease: [0.16, 1, 0.3, 1],
              }}
            >
              <p className="tip__text">{tip.text}</p>
              {tip.rationale ? (
                <p className="tip__rationale">{tip.rationale}</p>
              ) : null}
              {tip.citations.length > 0 ? (
                <div className="tip__cites">
                  {tip.citations.map((c, ci) => (
                    <CitationChip key={ci + c.url} citation={c} />
                  ))}
                </div>
              ) : null}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      <div className="rx card">
        <span className="mono-label">Next set</span>
        <div className="rx__target">
          <span className="rx__num">{nextSet.targetReps}</span>
          <span className="rx__unit">reps</span>
        </div>
        <div className="rx__rows">
          {nextSet.tempo ? (
            <div className="rx__row">
              <span className="rx__row-label">Tempo</span>
              <span className="rx__row-value">{nextSet.tempo}</span>
            </div>
          ) : null}
          <div className="rx__row">
            <span className="rx__row-label">Focus</span>
            <span className="rx__row-value">{nextSet.focus}</span>
          </div>
          {nextSet.rationale ? (
            <div className="rx__row">
              <span className="rx__row-label">Why</span>
              <span className="rx__row-value">{nextSet.rationale}</span>
            </div>
          ) : null}
        </div>
        <button
          type="button"
          className="btn btn-coral btn-block"
          onClick={() => onUseNextSet?.(nextSet.targetReps)}
        >
          Use this set
          <IconArrowRight size={16} />
        </button>
      </div>
    </>
  );
}

export function CoachPanel({
  state,
  lastSummary,
  response,
  errorMessage,
  onUseNextSet,
}: CoachPanelProps) {
  return (
    <section className="coach card" aria-live="polite" aria-label="Coach">
      {state === "ready" && response ? (
        <ReadyState
          response={response}
          lastSummary={lastSummary}
          onUseNextSet={onUseNextSet}
        />
      ) : state === "loading" ? (
        <LoadingState />
      ) : state === "error" ? (
        <ErrorState message={errorMessage} />
      ) : (
        <EmptyState />
      )}
    </section>
  );
}
