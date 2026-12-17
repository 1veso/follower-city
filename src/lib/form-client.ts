import { HONEYPOT_FIELD } from "./form-fields";

export async function formProof(): Promise<Record<string, string>> {
  const response = await fetch("/api/form-nonce", { cache: "no-store" });
  if (!response.ok) throw new Error("The form could not be prepared.");
  const body = (await response.json()) as { nonce?: string };
  if (!body.nonce) throw new Error("The form could not be prepared.");
  return { nonce: body.nonce, [HONEYPOT_FIELD]: "" };
}
