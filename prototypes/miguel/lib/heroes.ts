import heroes from "@/fixtures/heroes.json";
import type { Tag, Window } from "./types";

export type Hero = {
  id: string;
  kitId: string;
  jump: string;
  targetTag: Tag;
  originArea: string; // kit area she wants to leave
  kitGuideKeywords: string[]; // rank kit guides by closeness to her jump
  availabilityNote: string;
  windows: Window[];
};

export const HEROES = heroes.heroes as Hero[];

export function getHero(id: string): Hero {
  const h = HEROES.find((x) => x.id === id);
  if (!h) throw new Error(`Unknown hero ${id}`);
  return h;
}
