import { readFileSync } from "node:fs";

/** A recorded response, trimmed to a few entries, from `test/fixtures/`. */
export const recorded = (name: string) => readFileSync(new URL(`../fixtures/${name}`, import.meta.url));
