import path from "node:path";

// Everything with personal or generated data lives in the repo's git-ignored data/ folder.
const repoRoot = path.resolve(process.cwd(), "../..");

export const KIT_DIR =
  process.env.KIT_DIR ?? path.join(repoRoot, "data/kit_hackathon_networking/json");
// A function so tests can point STORE_DIR at a temporary folder.
export const STORE_DIR = () => process.env.STORE_DIR ?? path.join(repoRoot, "data/proto-miguel");
