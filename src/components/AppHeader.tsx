import type { CoachProvider } from "../lib/coach/types";
import type { AppHeaderProps } from "./ui-types";

function providerLabel(p: CoachProvider): string {
  switch (p) {
    case "you.com":
      return "Cited by You.com";
    case "you.com+claude":
      return "You.com + Claude";
    case "offline":
      return "Offline mode";
  }
}

export function AppHeader({ provider }: AppHeaderProps) {
  return (
    <header className="app-header">
      <div className="app-header__left">
        <h1 className="wordmark">
          Coach<span className="wordmark__dot">.</span>
        </h1>
        <p className="header-tagline">
          Rep counter <b>/</b> Form fixer <b>/</b> Cited by You.com
        </p>
      </div>

      {provider ? (
        <div
          className={
            "provider-badge" +
            (provider === "offline" ? " provider-badge--offline" : "")
          }
          title={`Coaching source: ${providerLabel(provider)}`}
        >
          <span className="provider-badge__dot" />
          {providerLabel(provider)}
        </div>
      ) : null}
    </header>
  );
}
