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

async function createStock(request, env) {
  let body;
  try {
    body = await request.json();
  } catch {
    return jsonResponse({ success: false, error: "Body mesti JSON yang sah." }, 400);
  }

  const { item, error } = validateStockPayload(body ?? {});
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
          .prepare("SELECT * FROM stock LIMIT 500")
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
        const duplicate = /UNIQUE constraint failed/i.test(error.message);
        return jsonResponse(
          {
            success: false,
            error: duplicate ? "Item code sudah wujud." : error.message,
          },
          duplicate ? 409 : 500
        );
      }
    }

    return jsonResponse({
      message: "Samwoo Warehouse API",
      health: "/api/health",
      stock: "/api/stock",
    });
  },
};
