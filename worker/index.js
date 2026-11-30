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

async function createStock(request, env) {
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

async function updateStock(id, request, env) {
  const { item, error } = await readStockBody(request);
  if (error) {
    return jsonResponse({ success: false, error }, 400);
  }

  const current = await env.DB
    .prepare("SELECT id FROM stock WHERE id = ?")
    .bind(id)
    .first();

  if (!current) {
    return jsonResponse({ success: false, error: "Rekod stok tidak dijumpai." }, 404);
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

  return jsonResponse({ success: true, data: updated });
}

async function deleteStock(id, env) {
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
  const duplicate = /UNIQUE constraint failed/i.test(error.message);
  return jsonResponse(
    {
      success: false,
      error: duplicate ? "Item code sudah wujud." : error.message,
    },
    duplicate ? 409 : 500
  );
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders,
      });
    }

    if (request.method === "GET" && url.pathname === "/api/health") {
      return jsonResponse({
        status: "ok",
        service: "samwoo-warehouse-api",
        database: Boolean(env.DB),
      });
    }

    if (request.method === "GET" && url.pathname === "/api/stock") {
      try {
        const result = await env.DB
          .prepare("SELECT * FROM stock ORDER BY item_code LIMIT 500")
          .all();

        return jsonResponse({
          success: true,
          data: result.results,
        });
      } catch (error) {
        return jsonResponse(
          { success: false, error: error.message },
          500
        );
      }
    }

    if (request.method === "POST" && url.pathname === "/api/stock") {
      try {
        return await createStock(request, env);
      } catch (error) {
        return errorResponse(error);
      }
    }

    const stockItemMatch = url.pathname.match(/^\/api\/stock\/(\d+)$/);
    if (stockItemMatch && (request.method === "PUT" || request.method === "DELETE")) {
      const id = Number(stockItemMatch[1]);
      try {
        return request.method === "PUT"
          ? await updateStock(id, request, env)
          : await deleteStock(id, env);
      } catch (error) {
        return errorResponse(error);
      }
    }

    return jsonResponse({
      message: "Samwoo Warehouse API",
      health: "/api/health",
      stock: "/api/stock",
    });
  },
};
