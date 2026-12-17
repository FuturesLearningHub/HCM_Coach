// Types for parse.js, so the server (TypeScript) can use the same reader as the extension.
export const ACADEMY: string;
export const HIDDEN_TOPICS: string[];
export type Step = { t: string; d: string; img?: string; alt?: string };
export type Course = {
  slug: string; title: string; headline?: string; crumb: string; owner: string; updated: string;
  notes: { label: string; text: string }[];
  video: { kind: "embed" | "file"; src: string; title: string } | null;
  about: string[]; use: string; steps: Step[]; screenshots: boolean;
  checks: { label: string; lines: string[] }[]; watch: string[]; tables?: { caption: string; head: string[]; rows: string[][] }[]; docs: { label: string; href: string }[]; url: string;
};
export type Topic = { id: string; short: string; title: string; blurb: string; modules: { title: string; courses: { slug: string; title: string; use: string; time: string }[] }[] };
export type Pack = { version: 1; source: string; fetched: string; topics: Topic[]; courses: Record<string, Course> };
export function decode(s: string): string;
export function text(html?: string): string;
export function parseLanding(html: string): Topic[];
export function parseCourse(html: string, url: string): Course | null;
export function buildPack(get: (url: string) => Promise<string | null>, base?: string, concurrency?: number): Promise<Pack>;
