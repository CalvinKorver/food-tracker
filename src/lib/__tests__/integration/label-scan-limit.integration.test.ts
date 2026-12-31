import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/v1/ocr/nutrition-label/route";
import {
  DAILY_SCANS_PER_USER,
  DAILY_SCANS_TOTAL,
  reserveLabelScan,
} from "@/lib/label-scan-limit";
import {
  apiRequest,
  createTestAccessToken,
  createTestUser,
  prisma,
  resetTestDb,
} from "../helpers/db";

vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return {
    ...actual,
    auth: {
      ...actual.auth,
      api: {
        ...actual.auth.api,
        getSession: vi.fn().mockResolvedValue(null),
      },
    },
  };
});

const openAi = vi.fn();

function answer(content: string) {
  return () => Response.json({ choices: [{ message: { content } }] });
}

async function scan(token: string) {
  const response = await POST(
    apiRequest("/api/v1/ocr/nutrition-label", {
      method: "POST",
      token,
      body: JSON.stringify({ imageBase64: "abc", mimeType: "image/jpeg" }),
    }),
  );
  return { status: response.status, body: await response.json() };
}

describe("label scan limit", () => {
  beforeEach(async () => {
    await resetTestDb();
    vi.stubEnv("OPENAI_API_KEY", "sk-test");
    vi.stubGlobal("fetch", openAi);
    vi.spyOn(console, "error").mockImplementation(() => {});
    openAi.mockReset().mockImplementation(async () =>
      answer('{"name":"Yogurt","calories":100}')(),
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("allows the 10th scan and refuses the 11th without calling OpenAI", async () => {
    const user = await createTestUser();
    const token = await createTestAccessToken(user.id);
    for (let i = 0; i < DAILY_SCANS_PER_USER; i++) {
      expect((await scan(token)).status).toBe(200);
    }

    const refused = await scan(token);
    expect(refused.status).toBe(429);
    expect(refused.body.error).toContain("You've used your 10 label scans");
    expect(openAi).toHaveBeenCalledTimes(DAILY_SCANS_PER_USER);
  });

  it("never exceeds the limit when scans arrive together", async () => {
    const user = await createTestUser();
    const results = await Promise.all(
      Array.from({ length: 25 }, () => reserveLabelScan(user)),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(DAILY_SCANS_PER_USER);
  });

  it("does not limit or count superusers", async () => {
    const user = await createTestUser({ isSuperuser: true });
    const token = await createTestAccessToken(user.id);
    for (let i = 0; i <= DAILY_SCANS_PER_USER; i++) {
      expect((await scan(token)).status).toBe(200);
    }
    expect(await prisma.labelScanCount.count()).toBe(0);
  });

  it("starts again at midnight in the user's time zone", async () => {
    const user = await createTestUser({ timezone: "America/Los_Angeles" });
    const beforeMidnight = new Date("2027-01-02T07:59:00Z");
    const afterMidnight = new Date("2027-01-02T08:00:00Z");
    for (let i = 0; i < DAILY_SCANS_PER_USER; i++) {
      await reserveLabelScan(user, beforeMidnight);
    }
    expect((await reserveLabelScan(user, beforeMidnight)).ok).toBe(false);
    expect((await reserveLabelScan(user, afterMidnight)).ok).toBe(true);
  });

  it("stops everyone but superusers at the shared ceiling", async () => {
    await prisma.labelScanCount.create({
      data: {
        key: "all",
        day: new Date("2027-01-02T00:00:00Z"),
        count: DAILY_SCANS_TOTAL,
      },
    });
    const now = new Date("2027-01-02T12:00:00Z");
    const user = await createTestUser();
    const refused = await reserveLabelScan(user, now);
    expect(refused).toMatchObject({ ok: false });
    // A refused scan does not use up the person's own allowance.
    expect(
      await prisma.labelScanCount.count({ where: { key: `user:${user.id}` } }),
    ).toBe(0);

    const superuser = await createTestUser({ isSuperuser: true });
    expect((await reserveLabelScan(superuser, now)).ok).toBe(true);
  });

  it("gives the scan back when OpenAI fails, but not for an unreadable label", async () => {
    const user = await createTestUser();
    const token = await createTestAccessToken(user.id);
    const used = async () =>
      (
        await prisma.labelScanCount.findFirst({
          where: { key: `user:${user.id}` },
        })
      )?.count;

    openAi.mockImplementationOnce(async () =>
      Response.json({ error: { message: "secret detail" } }, { status: 500 }),
    );
    const failed = await scan(token);
    expect(failed.status).toBe(502);
    expect(failed.body.error).not.toContain("secret detail");
    expect(await used()).toBe(0);

    openAi.mockImplementationOnce(async () => answer('{"name":null}')());
    expect((await scan(token)).status).toBe(400);
    openAi.mockImplementationOnce(async () => answer("")());
    expect((await scan(token)).status).toBe(400);
    expect(await used()).toBe(2);
  });
});
