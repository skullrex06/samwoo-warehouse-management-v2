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
import { HttpError, ensureSchema } from "./db.js";
import { importStock } from "./import.js";
import {
  listWarehouses,
  listStock,
  createItem,
  updateItem,
  deleteItem,
  updateLot,
  deleteLot,
} from "./items.js";
import {
  listMovements,
  createIncoming,
  createOutgoing,
  dispatchOutgoing,
  cancelOutgoing,
  finishOutgoingBatch,
  updateMovement,
  deleteMovement,
  createTransfer,
  createScrap,
} from "./movements.js";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

function jsonResponse(data, status = 200) {
  return Response.json(data, { status, headers: corsHeaders });
}

function errorResponse(error) {
  if (error instanceof HttpError) {
    return jsonResponse({ success: false, error: error.message }, error.status);
  }
  const duplicate = /UNIQUE constraint failed/i.test(error.message);
  return jsonResponse(
    { success: false, error: duplicate ? "Rekod sudah wujud." : error.message },
    duplicate ? 409 : 500
  );
}

async function created(promise) {
  return jsonResponse({ success: true, data: await promise }, 201);
}

const id = (params) => Number(params[0]);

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
  ["PUT", /^\/api\/users\/(\d+)$/, "admin", ({ env, request, user, params }) => updateUser(env, request, id(params), user)],

  ["GET", /^\/api\/warehouses$/, "user", ({ env }) => listWarehouses(env)],

  ["POST", /^\/api\/items$/, "admin", ({ env, request, user }) => created(createItem(env, request, user))],
  ["PUT", /^\/api\/items\/(\d+)$/, "admin", ({ env, request, params }) => updateItem(env, request, id(params))],
  ["DELETE", /^\/api\/items\/(\d+)$/, "admin", ({ env, user, params }) => deleteItem(env, id(params), user)],

  ["POST", /^\/api\/import\/preview$/, "admin", ({ env, request, user }) => importStock(env, request, user, { dryRun: true })],
  ["POST", /^\/api\/import$/, "admin", ({ env, request, user }) => importStock(env, request, user)],
  ["POST", /^\/api\/movements\/incoming-batch\/preview$/, "admin", ({ env, request, user }) =>
    importStock(env, request, user, { dryRun: true, mode: "receive" })],
  ["POST", /^\/api\/movements\/incoming-batch$/, "admin", ({ env, request, user }) =>
    importStock(env, request, user, { mode: "receive" })],

  ["GET", /^\/api\/stock$/, "user", ({ env }) => listStock(env)],
  ["PUT", /^\/api\/stock\/(\d+)$/, "admin", ({ env, request, user, params }) => updateLot(env, request, id(params), user)],
  ["DELETE", /^\/api\/stock\/(\d+)$/, "admin", ({ env, user, params }) => deleteLot(env, id(params), user)],

  ["GET", /^\/api\/counts$/, "user", ({ env }) => listCounts(env)],
  ["POST", /^\/api\/counts$/, "admin", ({ env, request, user }) => created(createCount(env, request, user))],
  ["GET", /^\/api\/counts\/(\d+)$/, "user", ({ env, params }) => getCountDetail(env, id(params))],
  ["PUT", /^\/api\/counts\/(\d+)\/lines$/, "admin", ({ env, request, user, params }) => saveCountLines(env, request, id(params), user)],
  ["POST", /^\/api\/counts\/(\d+)\/post$/, "admin", ({ env, user, params }) => postCount(env, id(params), user)],
  ["POST", /^\/api\/counts\/(\d+)\/cancel$/, "admin", ({ env, user, params }) => cancelCount(env, id(params), user)],

  ["GET", /^\/api\/movements$/, "user", ({ env, url }) => listMovements(env, url)],
  ["POST", /^\/api\/movements\/incoming$/, "admin", ({ env, request, user }) => created(createIncoming(env, request, user))],
  ["POST", /^\/api\/movements\/outgoing$/, "admin", ({ env, request, user }) => created(createOutgoing(env, request, user))],
  ["POST", /^\/api\/movements\/transfer$/, "admin", ({ env, request, user }) => created(createTransfer(env, request, user))],
  ["POST", /^\/api\/movements\/scrap$/, "admin", ({ env, request, user }) => created(createScrap(env, request, user))],
  ["PUT", /^\/api\/movements\/(\d+)$/, "admin", ({ env, request, user, params }) => updateMovement(env, request, id(params), user)],
  ["DELETE", /^\/api\/movements\/(\d+)$/, "admin", ({ env, user, params }) => deleteMovement(env, id(params), user)],
  ["POST", /^\/api\/movements\/dispatch$/, "admin", ({ env, request, user }) => finishOutgoingBatch(env, request, user, "dispatch")],
  ["POST", /^\/api\/movements\/cancel$/, "admin", ({ env, request, user }) => finishOutgoingBatch(env, request, user, "cancel")],
  ["POST", /^\/api\/movements\/(\d+)\/dispatch$/, "admin", ({ env, user, params }) => dispatchOutgoing(env, id(params), user)],
  ["POST", /^\/api\/movements\/(\d+)\/cancel$/, "admin", ({ env, user, params }) => cancelOutgoing(env, id(params), user)],
];

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (request.method === "GET" && url.pathname === "/api/health") {
      return jsonResponse({ status: "ok", service: "samwoo-warehouse-api", database: Boolean(env.DB) });
    }

    const pathMatches = routes.filter(([, pattern]) => pattern.test(url.pathname));
    const route = pathMatches.find(([method]) => method === request.method);

    if (!route) {
      if (pathMatches.length) {
        return jsonResponse({ success: false, error: "Method not allowed." }, 405);
      }
      return jsonResponse(
        { message: "Samwoo Warehouse API", health: "/api/health" },
        url.pathname === "/" ? 200 : 404
      );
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
