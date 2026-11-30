import { useState } from "react";
import { apiRequest } from "../api.js";
import { PasswordInput } from "../pages/AuthScreen.jsx";
import Drawer from "./Drawer.jsx";
import { Spinner } from "./ui.jsx";
import { useFeedback } from "./Feedback.jsx";

const roleChoices = [
  { value: "STAFF", label: "Staff", hint: "Stock and movements" },
  { value: "ADMIN", label: "Admin", hint: "Everything, incl. users" },
];

function useSubmit(onDone) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(task) {
    setBusy(true);
    setError("");
    try {
      await task();
      onDone?.();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }
  return { busy, error, setError, run };
}

function Footer({ formId, busy, label, onClose }) {
  return (
    <>
      <button type="button" className="btn btn-secondary" onClick={onClose}>
        Cancel
      </button>
      <button type="submit" form={formId} className="btn btn-primary" disabled={busy}>
        {busy && <Spinner />}
        {label}
      </button>
    </>
  );
}

// Add a user, or edit name / role / status / password of an existing one.
export function UserFormDrawer({ user, currentUserId, onClose, onSaved }) {
  const editing = Boolean(user);
  const { notify } = useFeedback();
  const [form, setForm] = useState({
    name: user?.name ?? "",
    username: user?.username ?? "",
    role: user?.role ?? "STAFF",
    active: user?.active ?? true,
    password: "",
  });
  const { busy, error, setError, run } = useSubmit(() => {
    onSaved();
    onClose();
  });
  const set = (name, value) => setForm((current) => ({ ...current, [name]: value }));
  const self = editing && user.id === currentUserId;

  function submit(event) {
    event.preventDefault();
    if (!editing && form.password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    if (editing && form.password && form.password.length < 8) {
      setError("New password must be at least 8 characters.");
      return;
    }
    run(async () => {
      if (editing) {
        const body = { name: form.name, role: form.role, active: form.active };
        if (form.password) body.password = form.password;
        await apiRequest(`/api/users/${user.id}`, { method: "PUT", body });
        notify(`${form.name} updated.`);
      } else {
        await apiRequest("/api/users", { method: "POST", body: form });
        notify(`Account created for ${form.name}.`);
      }
    });
  }

  return (
    <Drawer
      title={editing ? `Edit ${user.name}` : "Add user"}
      subtitle={editing ? `@${user.username}` : "Give a team member their own sign-in."}
      onClose={onClose}
      footer={<Footer formId="user-form" busy={busy} label={editing ? "Save changes" : "Create user"} onClose={onClose} />}
    >
      <form id="user-form" className="form" onSubmit={submit}>
        <label className="field">
          <span className="field-label">Full name *</span>
          <input value={form.name} onChange={(e) => set("name", e.target.value)} required />
        </label>
        {!editing && (
          <label className="field">
            <span className="field-label">Username *</span>
            <input
              value={form.username}
              onChange={(e) => set("username", e.target.value)}
              autoCapitalize="none"
              spellCheck="false"
              required
            />
            <span className="field-hint">Used to sign in. 3–32 characters: letters, numbers, . _ -</span>
          </label>
        )}
        <div className="field">
          <span className="field-label">Role</span>
          <div className="choice-group">
            {roleChoices.map((choice) => (
              <button
                type="button"
                key={choice.value}
                className={`choice ${form.role === choice.value ? "active" : ""}`}
                onClick={() => set("role", choice.value)}
                disabled={self}
              >
                <strong>{choice.label}</strong>
                <span>{choice.hint}</span>
              </button>
            ))}
          </div>
          {self && <span className="field-hint">You can't change your own role.</span>}
        </div>
        <label className="field">
          <span className="field-label">
            {editing ? "Reset password" : "Temporary password *"}
            {editing && <em> (leave blank to keep)</em>}
          </span>
          <PasswordInput value={form.password} onChange={(v) => set("password", v)} autoComplete="new-password" />
          <span className="field-hint">
            {editing
              ? "Resetting signs this user out on all devices."
              : "At least 8 characters. Ask them to change it after signing in."}
          </span>
        </label>
        {editing && !self && (
          <label className="switch-row">
            <input type="checkbox" checked={form.active} onChange={(e) => set("active", e.target.checked)} />
            <span>
              <strong>Account active</strong>
              <small>Inactive users can't sign in and are signed out immediately.</small>
            </span>
          </label>
        )}
        {error && <div className="alert alert-error">{error}</div>}
      </form>
    </Drawer>
  );
}

export function ChangePasswordDrawer({ onClose }) {
  const { notify } = useFeedback();
  const [form, setForm] = useState({ current: "", next: "", confirm: "" });
  const { busy, error, setError, run } = useSubmit(onClose);
  const set = (name) => (value) => setForm((current) => ({ ...current, [name]: value }));

  function submit(event) {
    event.preventDefault();
    if (form.next.length < 8) return setError("New password must be at least 8 characters.");
    if (form.next !== form.confirm) return setError("New passwords don't match.");
    run(async () => {
      await apiRequest("/api/auth/password", {
        method: "POST",
        body: { current_password: form.current, new_password: form.next },
      });
      notify("Password changed. Other devices have been signed out.");
    });
  }

  return (
    <Drawer
      title="Change password"
      subtitle="You'll stay signed in on this device."
      onClose={onClose}
      width={420}
      footer={<Footer formId="password-form" busy={busy} label="Change password" onClose={onClose} />}
    >
      <form id="password-form" className="form" onSubmit={submit}>
        <label className="field">
          <span className="field-label">Current password</span>
          <PasswordInput value={form.current} onChange={set("current")} autoComplete="current-password" />
        </label>
        <label className="field">
          <span className="field-label">New password</span>
          <PasswordInput value={form.next} onChange={set("next")} autoComplete="new-password" />
          <span className="field-hint">At least 8 characters.</span>
        </label>
        <label className="field">
          <span className="field-label">Confirm new password</span>
          <PasswordInput value={form.confirm} onChange={set("confirm")} autoComplete="new-password" />
        </label>
        {error && <div className="alert alert-error">{error}</div>}
      </form>
    </Drawer>
  );
}
