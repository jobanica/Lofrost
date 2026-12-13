import "server-only";

/**
 * SMS is behind a small interface so a real Philippine SMS aggregator can be added later without
 * touching the rest of the app. v1 ships only the console provider: messages are written to the
 * server log (and to the sms_messages table by the dispatcher) — nothing is actually sent.
 */
export interface SmsProvider {
  readonly name: string;
  send(toE164: string, text: string): Promise<{ ok: true } | { ok: false; error: string }>;
}

export const consoleSmsProvider: SmsProvider = {
  name: "console",
  async send(toE164, text) {
    console.info(`[sms:console] to ${toE164}: ${text}`);
    return { ok: true };
  },
};

/** SMS_PROVIDER picks the provider; unknown or empty means console. */
export function getSmsProvider(): SmsProvider {
  switch (process.env.SMS_PROVIDER) {
    default:
      return consoleSmsProvider;
  }
}

/** One SMS for a notification: short, plain, under 2 text messages. */
export function smsText(title: string, body: string): string {
  const text = `LOFROST: ${title}. ${body}`;
  return text.length > 300 ? `${text.slice(0, 297)}...` : text;
}
