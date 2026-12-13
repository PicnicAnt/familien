import "server-only";
import Anthropic from "@anthropic-ai/sdk";

let client: Anthropic | undefined;

/** Shared Claude client. Reads ANTHROPIC_API_KEY from the environment. */
export function getClaude(): Anthropic {
  client ??= new Anthropic();
  return client;
}
