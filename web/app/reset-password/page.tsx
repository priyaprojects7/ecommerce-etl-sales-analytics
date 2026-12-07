"use client";

import { FormEvent, useEffect, useState } from "react";
import { Activity, ArrowRight, LockKeyhole, Eye, EyeOff } from "lucide-react";
import { authClient } from "../../lib/auth-client";

export default function ResetPasswordPage() {
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setToken(params.get("token") || "");
    if (params.get("error")) setError("This reset link is invalid or has expired. Request a new one from the sign-in screen.");
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    if (!token) { setError("This reset link is invalid or has expired. Request a new one."); return; }
    if (password !== confirmPassword) { setError("The passwords do not match."); return; }
    setBusy(true);
    try {
      const result = await authClient.resetPassword({ newPassword: password, token });
      if (result.error) throw new Error(result.error.message || "Could not reset your password. Request a new link.");
      setSuccess(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not reset your password. Request a new link.");
    } finally { setBusy(false); }
  }

  return <main className="auth-shell"><section className="auth-card">
    <div className="auth-brand"><div className="auth-brand-mark"><Activity size={20}/></div><div><div className="auth-brand-name">PULSE<span>.</span></div><small>DATA INTELLIGENCE</small></div></div>
    <div className="auth-intro"><div className="auth-eyebrow">ACCOUNT RECOVERY</div><h1>{success ? "Password updated." : "Choose a new password."}</h1><p>{success ? "Your PULSE password has been changed. You can now sign in with it." : "Use a new password with at least 10 characters."}</p></div>
    {success ? <a className="auth-submit" href="/" style={{textDecoration:"none"}}>Return to sign in <ArrowRight size={16}/></a> : <form className="auth-form" onSubmit={submit}>
      <label><span>New password</span><div className="auth-input"><LockKeyhole size={16}/><input type={showPassword?"text":"password"} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value)} minLength={10} maxLength={128} required placeholder="At least 10 characters"/><button type="button" aria-label={showPassword?"Hide password":"Show password"} onClick={()=>setShowPassword(v=>!v)}>{showPassword?<EyeOff size={16}/>:<Eye size={16}/>}</button></div></label>
      <label><span>Confirm new password</span><div className="auth-input"><LockKeyhole size={16}/><input type="password" autoComplete="new-password" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} minLength={10} maxLength={128} required placeholder="Enter the password again"/></div></label>
      {error && <div className="auth-error" role="alert">{error}</div>}
      <button className="auth-submit" type="submit" disabled={busy||!token}>{busy?"Updating…":"Save new password"} <ArrowRight size={16}/></button>
    </form>}
    {!success&&<p className="auth-terms">For your security, reset links expire after one hour and active sessions are signed out after a successful reset.</p>}
  </section><div className="auth-side-copy"><span>01 / ACCOUNT RECOVERY</span><h2>Secure access<br/>starts here.</h2><p>Choose a new password to get back to your private PULSE workspace.</p></div></main>;
}
