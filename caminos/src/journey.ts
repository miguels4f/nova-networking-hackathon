import crypto from "node:crypto";
import type { Post, SeekerFile } from "./interview";
export class JourneyError extends Error {}
export const communityKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");

export function joinCommunity(f: SeekerFile, name: string, displayName: string, now = new Date()): SeekerFile {
  const n = name.trim().replace(/\s+/g, " ");
  if (!n || n.length > 60) throw new JourneyError("community name (1-60 characters) is required");
  const who = displayName.trim().split(/\s+/)[0]?.slice(0, 30) || "Member";
  return { ...f, community: { name: n, joinedAt: now.toISOString() }, displayName: who };
}

export function addPost(f: SeekerFile, kind: Post["kind"], text: string, now = new Date()): SeekerFile {
  if (!f.community) throw new JourneyError("join a community first");
  if (kind !== "tip" && kind !== "progress") throw new JourneyError("a post is a tip or progress");
  const t = text.trim();
  if (!t || t.length > 600) throw new JourneyError("a post has 1-600 characters");
  const post: Post = { id: crypto.randomUUID(), at: now.toISOString(), kind, text: t };
  return { ...f, posts: [...(f.posts ?? []), post].slice(-50) };
}

/** Posts of everyone in one community, newest first. Members see first names only. */
export function communityFeed(files: SeekerFile[], name: string, me: string) {
  const key = communityKey(name);
  const members = files.filter((f) => f.community && communityKey(f.community.name) === key);
  const posts = members
    .flatMap((f) => (f.posts ?? []).map((p) => ({ ...p, author: f.displayName || "Member", mine: f.id === me })))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 40);
  return { name, members: members.length, posts };
}
