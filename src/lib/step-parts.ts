/**
 * A recipe step cut into plain text, oven temperatures ("200 grader") and times ("30 minutter"),
 * so cooking mode can show the temperature nicely and offer a timer for each time. Pure, so it
 * can be tested.
 */
export type StepPart =
  | { kind: "text"; text: string }
  | { kind: "temperature"; text: string; from: number; to: number | null }
  | { kind: "time"; text: string; seconds: number };

const NUMBER = String.raw`\d+(?:[.,]\d+)?½?|½`;
// "min." keeps its dot only mid-sentence ("10 min. og"), so a full stop stays outside the time.
const DOT = String.raw`(?:\.(?=\s*[a-zæøå]))?`;
const UNIT = String.raw`timer|time|minutter|minut|min${DOT}|sekunder|sekund|sek${DOT}`;

/** "1 time og 15 minutter", "25-30 min.", "1½ time", "et kvarter", "halvanden time". */
const TIME = new RegExp(
  String.raw`(?<![\w½])(?:` +
    String.raw`(?<n1>${NUMBER})(?:\s*[-–]\s*(?<n2>${NUMBER}))?\s*(?<unit>${UNIT})(?:\s*(?:og\s*)?(?<extra>\d+)\s*(?:minutter|min${DOT}))?` +
    String.raw`|(?<word>halvanden time|en halv time|et kvarter|en time|én time|et minut|ét minut)` +
    String.raw`)(?![\wæøå])`,
  "gi",
);

/** "200 grader", "180-200 °C", "200°", "225 grader C". Two or three digits, so "2 grader" stays text. */
const TEMPERATURE = new RegExp(
  String.raw`(?<![\d])(?<t1>\d{2,3})(?:\s*[-–]\s*(?<t2>\d{2,3}))?\s*(?:°\s*C?|º\s*C?|grader(?:\s*C\b)?)`,
  "gi",
);

const WORD_SECONDS: Record<string, number> = {
  "halvanden time": 90 * 60,
  "en halv time": 30 * 60,
  "et kvarter": 15 * 60,
  "en time": 60 * 60,
  "én time": 60 * 60,
  "et minut": 60,
  "ét minut": 60,
};

function number(text: string): number {
  if (text === "½") return 0.5;
  const half = text.endsWith("½") ? 0.5 : 0;
  const whole = text.replace("½", "").replace(",", ".");
  return (whole ? Number(whole) : 0) + half;
}

function unitSeconds(unit: string): number {
  const value = unit.toLowerCase();
  if (value.startsWith("t")) return 3600;
  if (value.startsWith("s")) return 1;
  return 60;
}

type Found = { start: number; end: number; part: StepPart };

/** The step cut into its parts, in order; the texts together are the step again. */
export function stepParts(step: string): StepPart[] {
  const found: Found[] = [];
  for (const match of step.matchAll(TEMPERATURE)) {
    const groups = match.groups!;
    found.push({
      start: match.index,
      end: match.index + match[0].length,
      part: { kind: "temperature", text: match[0], from: Number(groups.t1), to: groups.t2 ? Number(groups.t2) : null },
    });
  }
  for (const match of step.matchAll(TIME)) {
    const groups = match.groups!;
    let seconds: number;
    if (groups.word) seconds = WORD_SECONDS[groups.word.toLowerCase()] ?? 0;
    else {
      // A range ("25-30 min") times its shorter end: check then, and add more if needed.
      seconds = number(groups.n1) * unitSeconds(groups.unit);
      if (groups.extra) seconds += Number(groups.extra) * 60;
    }
    seconds = Math.round(seconds);
    if (seconds <= 0 || seconds > 24 * 3600) continue;
    const start = match.index;
    const end = match.index + match[0].length;
    // Not inside a temperature ("200 grader" is no time).
    if (found.some((other) => start < other.end && end > other.start)) continue;
    found.push({ start, end, part: { kind: "time", text: match[0], seconds } });
  }
  found.sort((a, b) => a.start - b.start);

  const parts: StepPart[] = [];
  let at = 0;
  for (const item of found) {
    if (item.start > at) parts.push({ kind: "text", text: step.slice(at, item.start) });
    parts.push(item.part);
    at = item.end;
  }
  if (at < step.length) parts.push({ kind: "text", text: step.slice(at) });
  return parts;
}

/** "30 min", "1 t 15 min", "45 sek": a timer's length, short. */
export function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  const parts = [hours ? `${hours} t` : "", minutes ? `${minutes} min` : "", rest ? `${rest} sek` : ""];
  return parts.filter(Boolean).join(" ") || "0 sek";
}

/** "29:41" or "1:05:00": time left on a running timer. */
export function formatClock(seconds: number): string {
  const value = Math.max(0, Math.ceil(seconds));
  const hours = Math.floor(value / 3600);
  const minutes = Math.floor((value % 3600) / 60);
  const rest = String(value % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${rest}` : `${minutes}:${rest}`;
}
