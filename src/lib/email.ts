/**
 * Send a plain-text email through Resend. Without RESEND_API_KEY and EMAIL_FROM
 * nothing is sent: development prints the message, production only warns, because
 * messages can carry sign-in links.
 */
export async function sendEmail(
  message: { to: string; subject: string; text: string },
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  if (!apiKey || !from) {
    if (process.env.NODE_ENV === "production") {
      console.warn("[email] not sent: RESEND_API_KEY or EMAIL_FROM is not set");
    } else {
      console.info(`[email] to ${message.to}: ${message.subject}\n${message.text}`);
    }
    return;
  }

  const res = await fetchImpl("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    signal: AbortSignal.timeout(10_000),
    body: JSON.stringify({
      from,
      to: [message.to],
      subject: message.subject,
      text: message.text,
    }),
  });
  if (!res.ok) throw new Error(`Resend request failed (${res.status})`);
}
