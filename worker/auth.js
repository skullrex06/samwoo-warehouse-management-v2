// Users, sessions and access control.
//
// Passwords are hashed with PBKDF2-SHA256 and a per-user salt. Sessions use a
// random bearer token; only its SHA-256 hash is stored, so a database leak
// does not expose usable tokens.

import { HttpError } from "./movements.js";

export const ROLES = ["ADMIN", "STAFF"];
const SESSION_DAYS = 14;
const PBKDF2_ITERATIONS = 100000; // Workers' maximum for PBKDF2
const MAX_FAILED_LOGINS = 5;
const LOCK_MINUTES = 15;

export const AUTH_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'STAFF' CHECK (role IN ('ADMIN','STAFF')),
    password_hash TEXT NOT NULL,
    password_salt TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    failed_logins INTEGER NOT NULL DEFAULT 0,
    locked_until TEXT,
    last_login_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`,
  "CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions (user_id)",
];

const encoder = new TextEncoder();

function toHex(buffer) {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomHex(bytes) {
  return toHex(crypto.getRandomValues(new Uint8Array(bytes)));
}

async function sha256(text) {
  return toHex(await crypto.subtle.digest("SHA-256", encoder.encode(text)));
}

async function hashPassword(password, salt) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: encoder.encode(salt), iterations: PBKDF2_ITERATIONS },
    key,
    256
  );
  return toHex(bits);
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function publicUser(user) {
  return {
    id: user.id,
    username: user.username,
    name: user.name,
    role: user.role,
    active: Boolean(user.active),
    last_login_at: user.last_login_at ?? null,
    created_at: user.created_at,
  };
}

async function readJson(request) {
  try {
    return (await request.json()) ?? {};
  } catch {
    throw new HttpError(400, "Body mesti JSON yang sah.");
  }
}

function validateUsername(value) {
  const username = String(value ?? "").trim();
  if (!/^[a-zA-Z0-9._-]{3,32}$/.test(username)) {
    throw new HttpError(400, "Username mesti 3–32 aksara (huruf, nombor, . _ -).");
  }
  return username;
}

function validateName(value) {
  const name = String(value ?? "").trim();
  if (!name || name.length > 80) throw new HttpError(400, "Sila isi nama penuh.");
  return name;
}

function validatePassword(value) {
  const password = String(value ?? "");
  if (password.length < 8) throw new HttpError(400, "Kata laluan mesti sekurang-kurangnya 8 aksara.");
  if (password.length > 200) throw new HttpError(400, "Kata laluan terlalu panjang.");
  return password;
}

function validateRole(value) {
  const role = String(value ?? "STAFF").toUpperCase();
  if (!ROLES.includes(role)) throw new HttpError(400, "Peranan tidak sah.");
  return role;
}

async function countUsers(env) {
  const row = await env.DB.prepare("SELECT COUNT(*) AS count FROM users").first();
  return Number(row?.count ?? 0);
}

async function createSession(env, userId) {
  const token = randomHex(32);
  await env.DB
    .prepare(
      `INSERT INTO sessions (token_hash, user_id, expires_at)
       VALUES (?, ?, datetime('now', '+${SESSION_DAYS} days'))`
    )
    .bind(await sha256(token), userId)
    .run();
  return token;
}

async function insertUser(env, { username, name, role, password }) {
  const salt = randomHex(16);
  const hash = await hashPassword(password, salt);
  const existing = await env.DB
    .prepare("SELECT id FROM users WHERE username = ?")
    .bind(username)
    .first();
  if (existing) throw new HttpError(409, `Username ${username} sudah digunakan.`);
  return env.DB
    .prepare(
      `INSERT INTO users (username, name, role, password_hash, password_salt)
       VALUES (?, ?, ?, ?, ?) RETURNING *`
    )
    .bind(username, name, role, hash, salt)
    .first();
}

// Returns the signed-in user for this request, or throws 401.
export async function authenticate(env, request) {
  const header = request.headers.get("Authorization") || "";
  const match = header.match(/^Bearer\s+([a-f0-9]{64})$/i);
  if (!match) throw new HttpError(401, "Sila log masuk.");

  const user = await env.DB
    .prepare(
      `SELECT users.* FROM sessions
       JOIN users ON users.id = sessions.user_id
       WHERE sessions.token_hash = ? AND sessions.expires_at > datetime('now') AND users.active = 1`
    )
    .bind(await sha256(match[1].toLowerCase()))
    .first();

  if (!user) throw new HttpError(401, "Sesi tamat. Sila log masuk semula.");
  return user;
}

export function requireAdmin(user) {
  if (user.role !== "ADMIN") throw new HttpError(403, "Hanya admin boleh melakukan tindakan ini.");
}

export async function authStatus(env) {
  return { setup_required: (await countUsers(env)) === 0 };
}

// First-run: creates the first admin. Refused once any user exists.
export async function setupAdmin(env, request) {
  const body = await readJson(request);
  const fields = {
    username: validateUsername(body.username),
    name: validateName(body.name),
    password: validatePassword(body.password),
    role: "ADMIN",
  };
  if ((await countUsers(env)) > 0) {
    throw new HttpError(409, "Akaun admin sudah wujud. Sila log masuk.");
  }
  const created = await insertUser(env, fields);
  const user = await env.DB
    .prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ? RETURNING *")
    .bind(created.id)
    .first();
  return { token: await createSession(env, user.id), user: publicUser(user) };
}

export async function login(env, request) {
  const body = await readJson(request);
  const username = String(body.username ?? "").trim();
  const password = String(body.password ?? "");
  const invalid = new HttpError(401, "Username atau kata laluan salah.");
  if (!username || !password) throw invalid;

  const user = await env.DB
    .prepare(
      "SELECT *, (locked_until IS NOT NULL AND locked_until > datetime('now')) AS is_locked FROM users WHERE username = ?"
    )
    .bind(username)
    .first();
  if (!user || !user.active) {
    // Spend similar time as a real check so usernames can't be probed by timing.
    await hashPassword(password, "0000000000000000");
    throw invalid;
  }

  if (Number(user.is_locked)) {
    throw new HttpError(429, `Terlalu banyak cubaan. Cuba lagi selepas ${LOCK_MINUTES} minit.`);
  }

  const hash = await hashPassword(password, user.password_salt);
  if (!timingSafeEqual(hash, user.password_hash)) {
    const failed = Number(user.failed_logins) + 1;
    await env.DB
      .prepare(
        `UPDATE users SET failed_logins = ?,
           locked_until = CASE WHEN ? >= ? THEN datetime('now', '+${LOCK_MINUTES} minutes') ELSE NULL END
         WHERE id = ?`
      )
      .bind(failed >= MAX_FAILED_LOGINS ? 0 : failed, failed, MAX_FAILED_LOGINS, user.id)
      .run();
    throw invalid;
  }

  await env.DB
    .prepare(
      "UPDATE users SET failed_logins = 0, locked_until = NULL, last_login_at = datetime('now') WHERE id = ?"
    )
    .bind(user.id)
    .run();
  // Housekeeping: drop expired sessions.
  await env.DB.prepare("DELETE FROM sessions WHERE expires_at <= datetime('now')").run();

  return { token: await createSession(env, user.id), user: publicUser(user) };
}

export async function logout(env, request) {
  const header = request.headers.get("Authorization") || "";
  const match = header.match(/^Bearer\s+([a-f0-9]{64})$/i);
  if (match) {
    await env.DB
      .prepare("DELETE FROM sessions WHERE token_hash = ?")
      .bind(await sha256(match[1].toLowerCase()))
      .run();
  }
  return { ok: true };
}

export function me(user) {
  return publicUser(user);
}

export async function changeOwnPassword(env, request, user) {
  const body = await readJson(request);
  const current = String(body.current_password ?? "");
  const next = validatePassword(body.new_password);
  const hash = await hashPassword(current, user.password_salt);
  if (!timingSafeEqual(hash, user.password_hash)) {
    throw new HttpError(400, "Kata laluan semasa salah.");
  }
  await setPassword(env, user.id, next);
  // Sign out other devices; keep this session.
  const header = request.headers.get("Authorization") || "";
  const token = header.replace(/^Bearer\s+/i, "").toLowerCase();
  await env.DB
    .prepare("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?")
    .bind(user.id, await sha256(token))
    .run();
  return { ok: true };
}

async function setPassword(env, userId, password) {
  const salt = randomHex(16);
  const hash = await hashPassword(password, salt);
  await env.DB
    .prepare(
      "UPDATE users SET password_hash = ?, password_salt = ?, failed_logins = 0, locked_until = NULL WHERE id = ?"
    )
    .bind(hash, salt, userId)
    .run();
}

export async function listUsers(env) {
  const { results } = await env.DB.prepare("SELECT * FROM users ORDER BY active DESC, name").all();
  return results.map(publicUser);
}

export async function createUser(env, request) {
  const body = await readJson(request);
  const user = await insertUser(env, {
    username: validateUsername(body.username),
    name: validateName(body.name),
    role: validateRole(body.role),
    password: validatePassword(body.password),
  });
  return publicUser(user);
}

async function activeAdminCount(env, excludeId) {
  const row = await env.DB
    .prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'ADMIN' AND active = 1 AND id != ?")
    .bind(excludeId)
    .first();
  return Number(row?.count ?? 0);
}

export async function updateUser(env, request, id, actor) {
  const body = await readJson(request);
  const user = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(id).first();
  if (!user) throw new HttpError(404, "Pengguna tidak dijumpai.");

  const name = body.name !== undefined ? validateName(body.name) : user.name;
  const role = body.role !== undefined ? validateRole(body.role) : user.role;
  const active = body.active !== undefined ? (body.active ? 1 : 0) : user.active;

  const losesAdmin = user.role === "ADMIN" && user.active && (role !== "ADMIN" || !active);
  if (losesAdmin && (await activeAdminCount(env, id)) === 0) {
    throw new HttpError(409, "Mesti ada sekurang-kurangnya seorang admin aktif.");
  }
  if (id === actor.id && !active) {
    throw new HttpError(409, "Anda tidak boleh menyahaktifkan akaun sendiri.");
  }

  await env.DB
    .prepare("UPDATE users SET name = ?, role = ?, active = ? WHERE id = ?")
    .bind(name, role, active, id)
    .run();

  if (body.password) {
    await setPassword(env, id, validatePassword(body.password));
  }
  if (!active || body.password) {
    // Force sign-out for deactivated users and after an admin password reset.
    await env.DB.prepare("DELETE FROM sessions WHERE user_id = ?").bind(id).run();
  }

  const updated = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(id).first();
  return publicUser(updated);
}
