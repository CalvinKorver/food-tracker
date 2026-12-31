import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST, PUT } from "@/app/api/v1/auth/password-reset/route";
import { signInWithPassword } from "@/lib/api/native-tokens";
import { sendEmail } from "@/lib/email";
import {
  apiRequest,
  createTestUserWithPassword,
  prisma,
  resetTestDb,
} from "../helpers/db";

vi.mock("@/lib/email", () => ({ sendEmail: vi.fn() }));

const post = (email: string) =>
  POST(
    apiRequest("/api/v1/auth/password-reset", {
      method: "POST",
      body: JSON.stringify({ email }),
    }),
  );
const put = (token: string, newPassword: string) =>
  PUT(
    apiRequest("/api/v1/auth/password-reset", {
      method: "PUT",
      body: JSON.stringify({ token, newPassword }),
    }),
  );

describe("password reset", () => {
  beforeEach(async () => {
    await resetTestDb();
    vi.mocked(sendEmail).mockReset();
  });

  it("emails a one-time link that changes the password and signs out devices", async () => {
    const email = "sam@example.com";
    const user = await createTestUserWithPassword("old-password-1", { email });
    expect((await signInWithPassword(email, "old-password-1")).ok).toBe(true);

    expect((await post(email)).status).toBe(200);
    const sent = vi.mocked(sendEmail).mock.calls[0][0];
    expect(sent.to).toBe(email);
    const token = sent.text.match(/\/reset-password\?token=(\S+)/)![1];

    expect((await put(token, "new-password-1")).status).toBe(200);
    expect((await put(token, "third-password-1")).status).toBe(400);
    const active = { userId: user.id, revoked: null };
    expect(await prisma.oauthRefreshToken.count({ where: active })).toBe(0);
    expect(await prisma.oauthAccessToken.count({ where: active })).toBe(0);
    expect(await prisma.session.count()).toBe(0);
    expect((await signInWithPassword(email, "old-password-1")).ok).toBe(false);
    expect((await signInWithPassword(email, "new-password-1")).ok).toBe(true);
  });

  it("answers the same for an unknown email, without sending anything", async () => {
    const response = await post("nobody@example.com");
    expect(response.status).toBe(200);
    expect(sendEmail).not.toHaveBeenCalled();
  });
});
