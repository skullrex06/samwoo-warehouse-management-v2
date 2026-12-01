import { useState } from "react";
import { Eye, EyeOff, Lock, WifiOff } from "lucide-react";
import { useAuth } from "../auth.jsx";
import { Spinner } from "../components/ui.jsx";
import Logo from "../components/Logo.jsx";

function PasswordInput({ value, onChange, autoComplete, placeholder }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="input-group plain">
      <input
        type={visible ? "text" : "password"}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        autoComplete={autoComplete}
        placeholder={placeholder}
        required
      />
      <button
        type="button"
        className="input-icon-btn"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? "Hide password" : "Show password"}
      >
        {visible ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  );
}

export { PasswordInput };

export default function AuthScreen() {
  const auth = useAuth();
  const setupMode = auth.status === "setup";
  const [form, setForm] = useState({ name: "", username: "", password: "", confirm: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const update = (name) => (value) => setForm((current) => ({ ...current, [name]: value }));

  async function submit(event) {
    event.preventDefault();
    setError("");
    if (setupMode && form.password !== form.confirm) {
      setError("Passwords don't match.");
      return;
    }
    setBusy(true);
    try {
      if (setupMode) {
        await auth.setup({ name: form.name, username: form.username, password: form.password });
      } else {
        await auth.signIn(form.username, form.password);
      }
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  if (auth.status === "loading") {
    return (
      <div className="auth-page">
        <div className="auth-loading">
          <Logo size={72} />
          <span className="spinner spinner-dark" />
        </div>
      </div>
    );
  }

  if (auth.status === "offline") {
    return (
      <div className="auth-page">
        <div className="auth-card">
          <div className="auth-icon tone-red"><WifiOff size={22} /></div>
          <h1>Cannot reach the server</h1>
          <p className="auth-sub">{auth.error}</p>
          <button className="btn btn-primary btn-block" onClick={auth.retry}>Try again</button>
        </div>
      </div>
    );
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-brand">
          <Logo size={48} />
          <div>
            <strong>Samwoo Colorant</strong>
            <span>Warehouse Management</span>
          </div>
        </div>

        <h1>{setupMode ? "Create the admin account" : "Sign in"}</h1>
        <p className="auth-sub">
          {setupMode
            ? "First-time setup. This account can manage users and all warehouse data."
            : "Use the account your administrator gave you."}
        </p>

        {auth.notice && !setupMode && <div className="alert alert-info">{auth.notice}</div>}

        <form className="form" onSubmit={submit}>
          {setupMode && (
            <label className="field">
              <span className="field-label">Full name</span>
              <input value={form.name} onChange={(e) => update("name")(e.target.value)} autoComplete="name" required />
            </label>
          )}
          <label className="field">
            <span className="field-label">Username</span>
            <input
              value={form.username}
              onChange={(e) => update("username")(e.target.value)}
              autoComplete="username"
              autoCapitalize="none"
              spellCheck="false"
              required
              data-autofocus
              autoFocus
            />
            {setupMode && <span className="field-hint">3–32 characters: letters, numbers, . _ -</span>}
          </label>
          <label className="field">
            <span className="field-label">Password</span>
            <PasswordInput
              value={form.password}
              onChange={update("password")}
              autoComplete={setupMode ? "new-password" : "current-password"}
            />
            {setupMode && <span className="field-hint">At least 8 characters.</span>}
          </label>
          {setupMode && (
            <label className="field">
              <span className="field-label">Confirm password</span>
              <PasswordInput value={form.confirm} onChange={update("confirm")} autoComplete="new-password" />
            </label>
          )}

          {error && <div className="alert alert-error">{error}</div>}

          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
            {busy ? <Spinner /> : <Lock size={15} />}
            {setupMode ? "Create account & continue" : "Sign in"}
          </button>
        </form>
      </div>
      <p className="auth-foot">Samwoo Colorant · Secure sign-in</p>
    </div>
  );
}
