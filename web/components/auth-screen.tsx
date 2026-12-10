"use client";
import { FormEvent, useState } from "react";
import { Activity, ArrowRight, Eye, EyeOff, LockKeyhole, Mail, UserRound } from "lucide-react";
import { authClient } from "../lib/auth-client";

type Mode = "sign-in" | "sign-up" | "forgot-password";

export default function AuthScreen() {
  const [mode, setMode] = useState<Mode>("sign-in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  function changeMode(next: Mode) {
    setMode(next); setError(""); setNotice("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setNotice(""); setBusy(true);
    try {
      if (mode === "forgot-password") {
        const result = await authClient.requestPasswordReset({
          email: email.trim(),
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (result.error) throw new Error(result.error.message || "Could not request a password reset.");
        setNotice("If an account exists for that email, a password reset link will arrive shortly. Check your inbox and spam folder.");
        return;
      }
      const result = mode === "sign-up"
        ? await authClient.signUp.email({ name: name.trim(), email: email.trim(), password })
        : await authClient.signIn.email({ email: email.trim(), password, rememberMe: true });
      if (result.error) { setError(result.error.message || "Authentication failed. Check your details and try again."); return; }
      window.location.assign("/");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Authentication failed. Please try again.");
    } finally { setBusy(false); }
  }

  return <main className="auth-shell">
    <section className="auth-card">
      <div className="auth-brand"><div className="auth-brand-mark"><Activity size={20}/></div><div><div className="auth-brand-name">InsightPeer<span>.</span></div><small>DATA INTELLIGENCE</small></div></div>
      <div className="auth-intro"><div className="auth-eyebrow">YOUR PRIVATE ANALYTICS WORKSPACE</div><h1>{mode === "sign-up" ? "Make sense of your data." : mode === "forgot-password" ? "Reset your password." : "Welcome back."}</h1><p>{mode === "sign-up" ? "Create an account to keep your InsightPeer workspace private and separate." : mode === "forgot-password" ? "Enter your account email and we'll send you a secure reset link." : "Sign in to return to your private workspace."}</p></div>
      {mode !== "forgot-password" && <div className="auth-tabs"><button type="button" className={mode === "sign-up" ? "selected" : ""} onClick={() => changeMode("sign-up")}>Create account</button><button type="button" className={mode === "sign-in" ? "selected" : ""} onClick={() => changeMode("sign-in")}>Sign in</button></div>}
      <form className="auth-form" onSubmit={submit}>
        {mode === "sign-up" && <label><span>Your name</span><div className="auth-input"><UserRound size={16}/><input autoComplete="name" value={name} onChange={e=>setName(e.target.value)} placeholder="Name" required maxLength={80}/></div></label>}
        <label><span>Email address</span><div className="auth-input"><Mail size={16}/><input type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" required maxLength={254}/></div></label>
        {mode !== "forgot-password" && <label><span>Password</span><div className="auth-input"><LockKeyhole size={16}/><input type={showPassword ? "text" : "password"} autoComplete={mode === "sign-up" ? "new-password" : "current-password"} value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 10 characters" required minLength={10} maxLength={128}/><button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={()=>setShowPassword(v=>!v)}>{showPassword ? <EyeOff size={16}/> : <Eye size={16}/>}</button></div></label>}
        {error && <div className="auth-error" role="alert">{error}</div>}
        {notice && <div className="auth-notice" role="status">{notice}</div>}
        <button className="auth-submit" type="submit" disabled={busy}>{busy ? "Please wait…" : mode === "sign-up" ? "Create my workspace" : mode === "forgot-password" ? "Email reset link" : "Sign in"} <ArrowRight size={16}/></button>
      </form>
      <div style={{display:"flex",justifyContent:"space-between",gap:12,marginTop:14,fontSize:11}}>
        {mode === "forgot-password" ? <button type="button" className="auth-link" onClick={()=>changeMode("sign-in")}>Back to sign in</button> : <><span/>{mode === "sign-in" && <button type="button" className="auth-link" onClick={()=>changeMode("forgot-password")}>Forgot password?</button>}{mode === "sign-up" && <button type="button" className="auth-link" onClick={()=>changeMode("sign-in")}>Already have an account? Sign in</button>}</>}
      </div>
      <p className="auth-terms">Passwords are stored securely as hashes in the account database, never as readable text. Use “Forgot password?” if you cannot sign in.</p>
    </section>
    <div className="auth-side-copy"><span>01 / PRIVATE BY DEFAULT</span><h2>Your data.<br/>Your workspace.<br/>Your decisions.</h2><p>InsightPeer brings your data and analysis into one place, with clear evidence behind every answer.</p></div>
  </main>;
}
