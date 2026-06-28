import type { Citation } from "../lib/coach/types";
import { IconExternal } from "./icons";

function hostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** A single source, opening in a new tab. Source name or domain as the label. */
export function CitationChip({ citation }: { citation: Citation }) {
  const label = citation.source?.trim() || hostname(citation.url);
  const title = citation.snippet
    ? `${citation.title} — ${citation.snippet}`
    : citation.title;

  return (
    <a
      className="citation-chip"
      href={citation.url}
      target="_blank"
      rel="noopener noreferrer"
      title={title}
    >
      <IconExternal size={11} />
      <span>{label}</span>
    </a>
  );
}
