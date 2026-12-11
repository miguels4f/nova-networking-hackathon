import Anthropic from "@anthropic-ai/sdk";

// One shared client. Credentials come from ANTHROPIC_API_KEY in .env.local
// (or an `ant auth login` profile on your own machine). Never hardcode a key.
export const anthropic = new Anthropic();

// Default model for the hackathon. Change it here only.
export const MODEL = "claude-opus-5-5";
