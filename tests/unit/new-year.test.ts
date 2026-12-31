import { expect, it } from "vitest";
import { showNewYear } from "@/lib/new-year";

it.each([
  ["2027-01-01T00:30:00+03:00", true], ["2027-01-31T23:59:59+03:00", true], ["2027-02-01T00:00:00+03:00", false],
])("New Year greeting at %s → %s", (at, shown) => expect(showNewYear(Date.parse(at))).toBe(shown));
