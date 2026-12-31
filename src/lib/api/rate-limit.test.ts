import { describe, expect, it } from "vitest";
import { rateLimited } from "@/lib/api/rate-limit";

const from = (ip: string) =>
  new Request("http://localhost/", { headers: { "x-real-ip": ip } });

describe("rateLimited", () => {
  it("blocks past the limit per address and action, then resets", () => {
    const now = 1_000_000;
    expect(rateLimited(from("1.1.1.1"), "a", 2, now)).toBe(false);
    expect(rateLimited(from("1.1.1.1"), "a", 2, now)).toBe(false);
    expect(rateLimited(from("1.1.1.1"), "a", 2, now)).toBe(true);
    expect(rateLimited(from("2.2.2.2"), "a", 2, now)).toBe(false);
    expect(rateLimited(from("1.1.1.1"), "b", 2, now)).toBe(false);
    expect(rateLimited(from("1.1.1.1"), "a", 2, now + 60_000)).toBe(false);
  });
});
