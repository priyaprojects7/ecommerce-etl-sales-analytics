import "server-only";

type ResetEmail = { to: string; name?: string | null; resetUrl: string };

export async function sendPasswordResetEmail({ to, name, resetUrl }: ResetEmail) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL;
  if (!apiKey || !from) {
    throw new Error("Password reset email is not configured. Set RESEND_API_KEY and RESEND_FROM_EMAIL.");
  }

  const safeName = (name || "there").replace(/[<>]/g, "");
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from,
      to: [to],
      subject: "Reset your PULSE password",
      text: `Hi ${safeName},\n\nWe received a request to reset your PULSE password. Use this secure link within 1 hour:\n\n${resetUrl}\n\nIf you did not request this, you can ignore this email. Your password will not change.\n`,
      html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#202233"><h2>Reset your PULSE password</h2><p>Hi ${safeName},</p><p>We received a request to reset your PULSE password. This link expires in 1 hour.</p><p><a href="${resetUrl}" style="display:inline-block;padding:12px 20px;background:#a99aff;color:#18142b;text-decoration:none;border-radius:8px;font-weight:700">Reset password</a></p><p>If the button does not work, copy this link into your browser:</p><p>${resetUrl}</p><p>If you did not request this, you can ignore this email. Your password will not change.</p></div>`,
    }),
  });
  if (!response.ok) {
    const detail = await response.text();
    console.error("PULSE password reset email failed:", response.status, detail);
    throw new Error("Could not send the password reset email.");
  }
}
