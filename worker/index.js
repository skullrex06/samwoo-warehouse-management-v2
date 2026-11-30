import {
  AUTH_SCHEMA,
  authenticate,
  requireAdmin,
  authStatus,
  setupAdmin,
  login,
  logout,
  me,
  changeOwnPassword,
  listUsers,
  createUser,
  updateUser,
} from "./auth.js";
import {
  COUNT_SCHEMA,
  listCounts,
  createCount,
  getCountDetail,
  saveCountLines,
  postCount,
  cancelCount,
} from "./counts.js";
import {
  HttpError,
  ensureSchema,
  listMovements,
  createIncoming,
  createOutgoing,
  dispatchOutgoing,
  cancelOutgoing,
  createTransfer,
  createScrap,
  logAdjustment,
  hasPendingOutgoing,
} from "./movements.js";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

function jsonResponse(data, status = 200) {
  return Response.json(data, {
    status,
    headers: corsHeaders,
  });
}

function cleanText(value) {
  if (value == null) return null;
  const text = String(value).trim();
  return text === "" ? null : text;
}

function cleanNumber(value, fallback) {
  if (value == null || value === "") return fallback;
  const number = Number(value);
  return Number.isFinite(number) ? number : NaN;
}

function validateStockPayload(body) {
  const item = {
    item_code: cleanText(body.item_code),
    item_name: cleanText(body.item_name),
    description: cleanText(body.description),
    unit: cleanText(body.unit),
    quantity: cleanNumber(body.quantity, NaN),
    reserved_quantity: cleanNumber(body.reserved_quantity, 0),
    min_stock: cleanNumber(body.min_stock, 0),
    location: cleanText(body.location),
  };

  if (!item.item_code || !item.item_name || !item.unit) {
    return { error: "item_code, item_name dan unit adalah wajib." };
  }

  for (const field of ["quantity", "reserved_quantity", "min_stock"]) {
    if (!Number.isFinite(item[field]) || item[field] < 0) {
      return { error: `${field} mesti nombor 0 atau lebih.` };
    }
  }

  if (item.reserved_quantity > item.quantity) {
    return { error: "reserved_quantity tidak boleh melebihi quantity." };
  }

  return { item };
}

async function readStockBody(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return { error: "Body mesti JSON yang sah." };
  }
  return validateStockPayload(body ?? {});
}

async function createStock(request, env, user) {
  const { item, error } = await readStockBody(request);
  if (error) {
    return jsonResponse({ success: false, error }, 400);
  }

  const existing = await env.DB
    .prepare("SELECT id FROM stock WHERE item_code = ?")
    .bind(item.item_code)
    .first();

  if (existing) {
    return jsonResponse(
      { success: false, error: `Item code ${item.item_code} sudah wujud.` },
      409
    );
  }

  const created = await env.DB
    .prepare(
      `INSERT INTO stock
        (item_code, item_name, description, unit, quantity, reserved_quantity, min_stock, location)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       RETURNING *`
    )
    .bind(
      item.item_code,
      item.item_name,
      item.description,
      item.unit,
      item.quantity,
      item.reserved_quantity,
      item.min_stock,
      item.location
    )
    .first();

  await logAdjustment(env, created.id, Number(created.quantity), "Stok permulaan", user.name);

  return jsonResponse({ success: true, data: created }, 201);
}

let stockColumnCache = null;

// Older databases may have a stock table without some columns (e.g. updated_at).
async function stockHasColumn(env, column) {
  if (!stockColumnCache) {
    const { results } = await env.DB.prepare("PRAGMA table_info(stock)").all();
    stockColumnCache = new Set(results.map((row) => row.name));
  }
  return stockColumnCache.has(column);
}

async function updateStock(id, request, env, user) {
  const { item, error } = await readStockBody(request);
  if (error) {
    return jsonResponse({ success: false, error }, 400);
  }

  const current = await env.DB
    .prepare("SELECT * FROM stock WHERE id = ?")
    .bind(id)
    .first();

  if (!current) {
    return jsonResponse({ success: false, error: "Rekod stok tidak dijumpai." }, 404);
  }

  // Reserved quantity is managed by pending outgoing orders, not by edits.
  item.reserved_quantity = Number(current.reserved_quantity) || 0;
  if (item.quantity < item.reserved_quantity) {
    return jsonResponse(
      {
        success: false,
        error: `Quantity tidak boleh kurang daripada kuantiti reserved (${item.reserved_quantity}).`,
      },
      400
    );
  }

  const duplicate = await env.DB
    .prepare("SELECT id FROM stock WHERE item_code = ? AND id != ?")
    .bind(item.item_code, id)
    .first();

  if (duplicate) {
    return jsonResponse(
      { success: false, error: `Item code ${item.item_code} sudah wujud.` },
      409
    );
  }

  const updated = await env.DB
    .prepare(
      `UPDATE stock SET
        item_code = ?, item_name = ?, description = ?, unit = ?,
        quantity = ?, reserved_quantity = ?, min_stock = ?, location = ?${
          (await stockHasColumn(env, "updated_at"))
            ? ", updated_at = datetime('now')"
            : ""
        }
       WHERE id = ?
       RETURNING *`
    )
    .bind(
      item.item_code,
      item.item_name,
      item.description,
      item.unit,
      item.quantity,
      item.reserved_quantity,
      item.min_stock,
      item.location,
      id
    )
    .first();

  if (!updated) {
    return jsonResponse({ success: false, error: "Rekod stok tidak dijumpai." }, 404);
  }

  await logAdjustment(
    env,
    id,
    Number(updated.quantity) - Number(current.quantity),
    "Pelarasan manual",
    user.name
  );

  return jsonResponse({ success: true, data: updated });
}

async function deleteStock(id, env) {
  if (await hasPendingOutgoing(env, id)) {
    return jsonResponse(
      {
        success: false,
        error: "Item ini ada pesanan keluar yang masih pending. Hantar atau batalkan dahulu.",
      },
      409
    );
  }

  const deleted = await env.DB
    .prepare("DELETE FROM stock WHERE id = ? RETURNING id")
    .bind(id)
    .first();

  if (!deleted) {
    return jsonResponse({ success: false, error: "Rekod stok tidak dijumpai." }, 404);
  }

  return jsonResponse({ success: true, data: { id: deleted.id } });
}

function errorResponse(error) {
  if (error instanceof HttpError) {
    return jsonResponse({ success: false, error: error.message }, error.status);
  }
  const duplicate = /UNIQUE constraint failed/i.test(error.message);
  return jsonResponse(
    {
      success: false,
      error: duplicate ? "Item code sudah wujud." : error.message,
    },
    duplicate ? 409 : 500
  );
}

// Route table: [method, path pattern, access, handler(ctx)].
// access: "public" | "user" | "admin"
const routes = [
  ["GET", /^\/api\/auth\/status$/, "public", ({ env }) => authStatus(env)],
  ["POST", /^\/api\/auth\/setup$/, "public", ({ env, request }) => setupAdmin(env, request)],
  ["POST", /^\/api\/auth\/login$/, "public", ({ env, request }) => login(env, request)],
  ["POST", /^\/api\/auth\/logout$/, "public", ({ env, request }) => logout(env, request)],
  ["GET", /^\/api\/auth\/me$/, "user", ({ user }) => me(user)],
  ["POST", /^\/api\/auth\/password$/, "user", ({ env, request, user }) => changeOwnPassword(env, request, user)],

  ["GET", /^\/api\/users$/, "admin", ({ env }) => listUsers(env)],
  ["POST", /^\/api\/users$/, "admin", ({ env, request }) => createUser(env, request)],
  ["PUT", /^\/api\/users\/(\d+)$/, "admin", ({ env, request, user, params }) =>
    updateUser(env, request, Number(params[0]), user)],

  ["GET", /^\/api\/stock$/, "user", async ({ env }) =>
    (await env.DB.prepare("SELECT * FROM stock ORDER BY item_code LIMIT 2000").all()).results],
  ["POST", /^\/api\/stock$/, "user", ({ env, request, user }) => createStock(request, env, user)],
  ["PUT", /^\/api\/stock\/(\d+)$/, "user", ({ env, request, user, params }) =>
    updateStock(Number(params[0]), request, env, user)],
  ["DELETE", /^\/api\/stock\/(\d+)$/, "admin", ({ env, params }) => deleteStock(Number(params[0]), env)],

  ["GET", /^\/api\/counts$/, "user", ({ env }) => listCounts(env)],
  ["POST", /^\/api\/counts$/, "user", ({ env, request, user }) => created(createCount(env, request, user))],
  ["GET", /^\/api\/counts\/(\d+)$/, "user", ({ env, params }) => getCountDetail(env, Number(params[0]))],
  ["PUT", /^\/api\/counts\/(\d+)\/lines$/, "user", ({ env, request, user, params }) =>
    saveCountLines(env, request, Number(params[0]), user)],
  ["POST", /^\/api\/counts\/(\d+)\/post$/, "admin", ({ env, user, params }) => postCount(env, Number(params[0]), user)],
  ["POST", /^\/api\/counts\/(\d+)\/cancel$/, "user", ({ env, user, params }) => cancelCount(env, Number(params[0]), user)],

  ["GET", /^\/api\/movements$/, "user", ({ env, url }) => listMovements(env, url)],
  ["POST", /^\/api\/movements\/incoming$/, "user", ({ env, request, user }) => created(createIncoming(env, request, user))],
  ["POST", /^\/api\/movements\/outgoing$/, "user", ({ env, request, user }) => created(createOutgoing(env, request, user))],
  ["POST", /^\/api\/movements\/transfer$/, "user", ({ env, request, user }) => created(createTransfer(env, request, user))],
  ["POST", /^\/api\/movements\/scrap$/, "user", ({ env, request, user }) => created(createScrap(env, request, user))],
  ["POST", /^\/api\/movements\/(\d+)\/dispatch$/, "user", ({ env, user, params }) =>
    dispatchOutgoing(env, Number(params[0]), user)],
  ["POST", /^\/api\/movements\/(\d+)\/cancel$/, "user", ({ env, user, params }) =>
    cancelOutgoing(env, Number(params[0]), user)],
];

async function created(promise) {
  return jsonResponse({ success: true, data: await promise }, 201);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (request.method === "GET" && url.pathname === "/api/health") {
      return jsonResponse({
        status: "ok",
        service: "samwoo-warehouse-api",
        database: Boolean(env.DB),
      });
    }

    const pathMatches = routes.filter(([, pattern]) => pattern.test(url.pathname));
    const route = pathMatches.find(([method]) => method === request.method);

    if (!route) {
      if (pathMatches.length) {
        return jsonResponse({ success: false, error: "Method not allowed." }, 405);
      }
      return jsonResponse({ message: "Samwoo Warehouse API", health: "/api/health" }, url.pathname === "/" ? 200 : 404);
    }

    const [, pattern, access, handler] = route;
    try {
      await ensureSchema(env, [...AUTH_SCHEMA, ...COUNT_SCHEMA]);

      let user = null;
      if (access !== "public") {
        user = await authenticate(env, request);
        if (access === "admin") requireAdmin(user);
      }

      const params = url.pathname.match(pattern).slice(1);
      const result = await handler({ env, request, url, user, params });
      return result instanceof Response ? result : jsonResponse({ success: true, data: result });
    } catch (error) {
      return errorResponse(error);
    }
  },
};
