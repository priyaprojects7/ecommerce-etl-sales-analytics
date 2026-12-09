"use client";
import { FormEvent, useState } from "react";
import { Activity, ArrowRight, Eye, EyeOff, LockKeyhole, Mail, UserRound } from "lucide-react";
import { authClient } from "../lib/auth-client";

export default function AuthScreen() {
  const [mode, setMode] = useState<"sign-in" | "sign-up">("sign-up");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setBusy(true);
    try {
      const result = mode === "sign-up"
        ? await authClient.signUp.email({ name: name.trim(), email: email.trim(), password })
        : await authClient.signIn.email({ email: email.trim(), password });
      if (result.error) { setError(result.error.message || "Authentication failed. Check your details and try again."); return; }
      window.location.assign("/");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Authentication failed. Please try again.");
    } finally { setBusy(false); }
  }

  return <main className="auth-shell">
    <section className="auth-card">
      <div className="auth-brand"><div className="auth-brand-mark"><Activity size={20}/></div><div><div className="auth-brand-name">InsightPeer</div><small>YOUR DATA WORKSPACE</small></div></div>
      <div className="auth-intro"><div className="auth-eyebrow">YOUR PRIVATE ANALYTICS WORKSPACE</div><h1>{mode === "sign-up" ? "Make sense of your data." : "Welcome back."}</h1><p>{mode === "sign-up" ? "Create an account to keep your InsightPeer workspace private and separate." : "Sign in to return to your private workspace."}</p></div>
      <div className="auth-tabs"><button type="button" className={mode === "sign-up" ? "selected" : ""} onClick={() => {setMode("sign-up");setError("");}}>Create account</button><button type="button" className={mode === "sign-in" ? "selected" : ""} onClick={() => {setMode("sign-in");setError("");}}>Sign in</button></div>
      <form className="auth-form" onSubmit={submit}>
        {mode === "sign-up" && <label><span>Your name</span><div className="auth-input"><UserRound size={16}/><input autoComplete="name" value={name} onChange={e=>setName(e.target.value)} placeholder="Name" required maxLength={80}/></div></label>}
        <label><span>Email address</span><div className="auth-input"><Mail size={16}/><input type="email" autoComplete="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" required maxLength={254}/></div></label>
        <label><span>Password</span><div className="auth-input"><LockKeyhole size={16}/><input type={showPassword ? "text" : "password"} autoComplete={mode === "sign-up" ? "new-password" : "current-password"} value={password} onChange={e=>setPassword(e.target.value)} placeholder="At least 10 characters" required minLength={10} maxLength={128}/><button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={()=>setShowPassword(v=>!v)}>{showPassword ? <EyeOff size={16}/> : <Eye size={16}/>}</button></div></label>
        {error && <div className="auth-error" role="alert">{error}</div>}
        <button className="auth-submit" type="submit" disabled={busy}>{busy ? "Please wait…" : mode === "sign-up" ? "Create my workspace" : "Sign in"} <ArrowRight size={16}/></button>
      </form>
      <p className="auth-terms">Your account protects your workspace. Uploaded files and chat history remain in this browser until cloud storage is added.</p>
    </section>
    <div className="auth-side-copy"><span>01 / PRIVATE BY DEFAULT</span><h2>Your data.<br/>Your workspace.<br/>Your decisions.</h2><p>InsightPeer brings your data and analysis into one place, with clear evidence behind every answer.</p></div>
  </main>;
}
