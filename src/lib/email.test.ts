import { afterEach, describe, expect, it, vi } from "vitest";
import { sendEmail } from "@/lib/email";

const message = {
  to: "sam@example.com",
  subject: "Reset your Hungry password",
  text: "https://example.com/reset-password?token=secret",
};

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("sendEmail", () => {
  it("sends through Resend when it is set up", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test");
    vi.stubEnv("EMAIL_FROM", "Hungry <hello@example.com>");
    const fetchImpl = vi.fn().mockResolvedValue({ ok: true });
    await sendEmail(message, fetchImpl);
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.headers.Authorization).toBe("Bearer re_test");
    expect(JSON.parse(init.body)).toEqual({
      ...message,
      from: "Hungry <hello@example.com>",
      to: ["sam@example.com"],
    });
  });

  it("never logs the message in production when email is not set up", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    vi.stubEnv("NODE_ENV", "production");
    const fetchImpl = vi.fn();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    await sendEmail(message, fetchImpl);
    expect(fetchImpl).not.toHaveBeenCalled();
    expect(info).not.toHaveBeenCalled();
    expect(JSON.stringify(warn.mock.calls)).not.toContain("secret");
  });
});
