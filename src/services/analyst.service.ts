import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import bcrypt from "bcrypt";
import { pool } from "../db";
import type { AnalystPermission } from "../middleware/auth.middleware";

const imageDirectory = path.resolve(process.cwd(), "storage", "product-images");
const permissionKeys: AnalystPermission[] = ["catalog", "inventory", "imports", "reports"];
const categories = new Set(["cold", "fever", "combo", "general"]);
const productFields = ["name", "category", "description", "price", "stock", "brand", "manufacturer", "sku", "barcode", "dosage_form", "strength", "composition", "pack_size", "mrp", "storage_instructions", "expiry_date", "safety_information", "image_url"] as const;
type ProductInput = Partial<Record<(typeof productFields)[number], string | number | null>>;

function validateProduct(input: ProductInput, creating: boolean) {
  if (creating && (typeof input.name !== "string" || input.name.trim().length < 1 || !input.price)) throw new Error("Name and selling price are required");
  if (input.name !== undefined && (typeof input.name !== "string" || !input.name.trim() || input.name.length > 150)) throw new Error("Product name must be 1–150 characters");
  if (input.category !== undefined && !categories.has(String(input.category))) throw new Error("Invalid product category");
  for (const key of ["price", "mrp"] as const) {
    const value = input[key];
    if (value !== undefined && value !== null && (!/^\d+(\.\d{1,2})?$/.test(String(value)) || (key === "price" && Number(value) <= 0) || Number(value) > 99999999)) throw new Error(`Invalid ${key}`);
  }
  if (input.stock !== undefined && (!Number.isInteger(Number(input.stock)) || Number(input.stock) < 0)) throw new Error("Stock must be a non-negative whole number");
  if (input.expiry_date && !/^\d{4}-\d{2}-\d{2}$/.test(String(input.expiry_date))) throw new Error("Expiry date must use YYYY-MM-DD");
  if (input.image_url && !/^\/uploads\/products\/[0-9a-f-]{36}\.(png|jpg|webp)$/.test(String(input.image_url))) throw new Error("Product image must be uploaded through the secure image upload flow");
  for (const key of productFields) if (typeof input[key] === "string" && String(input[key]).length > 12000) throw new Error(`${key} is too long`);
}

export async function analystDashboard() {
  const [counts, additions, categoryRows, inventory, topProducts, activity, replenishment] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS total_products,
      COUNT(*) FILTER (WHERE approval_status='published' AND is_active)::int AS published_products,
      COUNT(*) FILTER (WHERE approval_status='pending_approval')::int AS pending_approval,
      COUNT(*) FILTER (WHERE approval_status='rejected')::int AS rejected_products,
      COUNT(*) FILTER (WHERE approval_status='draft')::int AS draft_products,
      COUNT(*) FILTER (WHERE created_at >= date_trunc('month', NOW()))::int AS products_added_this_month,
      COUNT(DISTINCT category)::int AS total_categories FROM products`),
    pool.query(`SELECT to_char(date_trunc('week',created_at),'YYYY-MM-DD') AS week, COUNT(*)::int AS count
      FROM products WHERE created_at >= NOW()-INTERVAL '12 weeks' GROUP BY 1 ORDER BY 1`),
    pool.query(`SELECT category, COUNT(*)::int AS count FROM products GROUP BY category ORDER BY category`),
    pool.query(`WITH stock AS (SELECT p.id,COALESCE(SUM(i.available_stock),0)::int AS available_stock,
      COALESCE(SUM(i.reserved_stock),0)::int AS reserved_stock FROM products p LEFT JOIN store_inventory i ON i.product_id=p.id
      WHERE p.approval_status='published' AND p.is_active GROUP BY p.id)
      SELECT COUNT(*) FILTER (WHERE available_stock=0)::int AS out_of_stock,
      COUNT(*) FILTER (WHERE available_stock BETWEEN 1 AND 10)::int AS low_stock,
      COALESCE(SUM(available_stock),0)::int AS available_units, COALESCE(SUM(reserved_stock),0)::int AS reserved_units FROM stock`),
    pool.query(`SELECT p.id,p.name,p.category,COALESCE(SUM(oi.quantity),0)::int AS units_sold FROM products p
      LEFT JOIN order_items oi ON oi.product_id=p.id LEFT JOIN orders o ON o.id=oi.order_id AND o.payment_status='paid'
      WHERE p.approval_status='published' GROUP BY p.id ORDER BY units_sold DESC LIMIT 8`),
    pool.query(`SELECT h.id,h.product_id,h.actor_user_id,h.previous_status,h.new_status,h.note,h.created_at,p.name AS product_name,u.name AS actor_name
      FROM product_status_history h LEFT JOIN products p ON p.id=h.product_id LEFT JOIN users u ON u.id=h.actor_user_id
      ORDER BY h.created_at DESC LIMIT 10`),
    pool.query(`SELECT p.id,p.name,p.sku,s.name AS store_name,SUM(i.available_stock)::int AS available_stock,SUM(i.reserved_stock)::int AS reserved_stock
      FROM store_inventory i JOIN products p ON p.id=i.product_id JOIN dark_stores s ON s.id=i.store_id
      WHERE p.approval_status='published' AND p.is_active GROUP BY p.id,s.id HAVING SUM(i.available_stock)<=10
      ORDER BY SUM(i.available_stock),p.name LIMIT 12`),
  ]);
  return { ...counts.rows[0], inventory: inventory.rows[0], additions: additions.rows, categories: categoryRows.rows, topProducts: topProducts.rows, recentActivity: activity.rows, replenishment: replenishment.rows };
}

export async function listAnalystProducts(ownerId: string, filters: { limit: number; offset: number; search?: string; category?: string; status?: string; sort?: string; direction?: string }) {
  const sortColumns: Record<string, string> = { name: "name", price: "price", created: "created_at", updated: "updated_at", status: "approval_status" };
  const sort = sortColumns[filters.sort || "created"] || "created_at";
  const direction = filters.direction === "asc" ? "ASC" : "DESC";
  const params = [filters.search ? `%${filters.search}%` : null, filters.category || null, filters.status || null, filters.limit, filters.offset, ownerId];
  const rows = await pool.query(`SELECT p.*, u.name AS analyst_name FROM products p LEFT JOIN users u ON u.id=p.submitted_by
    WHERE ($1::text IS NULL OR p.name ILIKE $1 OR p.brand ILIKE $1 OR p.sku ILIKE $1)
      AND ($2::text IS NULL OR p.category::text=$2) AND ($3::text IS NULL OR p.approval_status=$3) AND p.submitted_by=$6::uuid
    ORDER BY ${sort} ${direction} NULLS LAST LIMIT $4 OFFSET $5`, params);
  const total = await pool.query(`SELECT COUNT(*)::int AS count FROM products p
    WHERE ($1::text IS NULL OR p.name ILIKE $1 OR p.brand ILIKE $1 OR p.sku ILIKE $1)
      AND ($2::text IS NULL OR p.category::text=$2) AND ($3::text IS NULL OR p.approval_status=$3) AND p.submitted_by=$4::uuid`, [...params.slice(0, 3), ownerId]);
  return { data: rows.rows, total: total.rows[0].count, limit: filters.limit, offset: filters.offset };
}

export async function getAnalystProduct(id: string, ownerId: string) {
  const result = await pool.query("SELECT * FROM products WHERE id=$1::uuid AND submitted_by=$2::uuid", [id, ownerId]);
  if (!result.rowCount) throw new Error("Product not found");
  const history = await pool.query(`SELECT h.*,u.name AS actor_name FROM product_status_history h LEFT JOIN users u ON u.id=h.actor_user_id WHERE h.product_id=$1::uuid ORDER BY h.created_at DESC`, [id]);
  return { product: result.rows[0], history: history.rows };
}

export async function createAnalystProduct(actorId: string, input: ProductInput) {
  validateProduct(input, true);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const columns = productFields.filter(k => input[k] !== undefined);
    const values: unknown[] = columns.map(k => k === "name" ? String(input[k]).trim() : input[k]);
    const insertColumns = [...columns, "approval_status", "is_active", "submitted_by", "updated_at"];
    values.push("draft", false, actorId, new Date() as unknown as string);
    const placeholders = values.map((_, i) => `$${i + 1}`);
    const result = await client.query(`INSERT INTO products (${insertColumns.join(",")}) VALUES (${placeholders.join(",")}) RETURNING *`, values);
    await client.query("INSERT INTO product_status_history(product_id,actor_user_id,new_status,note,snapshot) VALUES($1,$2,'draft','Product created', $3::jsonb)", [result.rows[0].id, actorId, JSON.stringify(result.rows[0])]);
    await client.query("COMMIT");
    return result.rows[0];
  } catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); }
}

export async function updateAnalystProduct(actorId: string, id: string, input: ProductInput) {
  validateProduct(input, false);
  const columns = productFields.filter(k => input[k] !== undefined);
  if (!columns.length) throw new Error("At least one editable field is required");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const current = await client.query("SELECT * FROM products WHERE id=$1::uuid FOR UPDATE", [id]);
    if (!current.rowCount) throw new Error("Product not found");
    if (current.rows[0].submitted_by !== actorId) throw new Error("You can only edit products you submitted");
    if (!["draft", "rejected"].includes(current.rows[0].approval_status)) throw new Error("Only draft or rejected products can be edited");
    const values = columns.map(k => k === "name" && input[k] ? String(input[k]).trim() : input[k]);
    values.push(id);
    const result = await client.query(`UPDATE products SET ${columns.map((k, i) => `${k}=$${i+1}`).join(",")}, updated_at=NOW(), rejection_reason=NULL WHERE id=$${values.length}::uuid RETURNING *`, values);
    await client.query("INSERT INTO product_status_history(product_id,actor_user_id,previous_status,new_status,note,snapshot) VALUES($1,$2,$3,$3,'Product details updated',$4::jsonb)", [id, actorId, current.rows[0].approval_status, JSON.stringify(result.rows[0])]);
    await client.query("COMMIT");
    return result.rows[0];
  } catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); }
}

export async function submitAnalystProduct(actorId: string, id: string) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const current = await client.query("SELECT * FROM products WHERE id=$1::uuid FOR UPDATE", [id]);
    if (!current.rowCount || current.rows[0].submitted_by !== actorId) throw new Error("Product not found");
    if (!["draft", "rejected"].includes(current.rows[0].approval_status)) throw new Error("Product cannot be submitted from its current state");
    const p = current.rows[0];
    if (!p.name || !p.category || !p.price || !p.brand || !p.sku) throw new Error("Name, category, brand, SKU and price are required before submission");
    const updated = await client.query("UPDATE products SET approval_status='pending_approval',is_active=false,rejection_reason=NULL,reviewed_by=NULL,reviewed_at=NULL,updated_at=NOW() WHERE id=$1::uuid RETURNING *", [id]);
    await client.query("INSERT INTO product_status_history(product_id,actor_user_id,previous_status,new_status,note,snapshot) VALUES($1,$2,$3,'pending_approval','Submitted for review',$4::jsonb)", [id, actorId, p.approval_status, JSON.stringify(updated.rows[0])]);
    await client.query("COMMIT");
    return updated.rows[0];
  } catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); }
}

export async function reviewProduct(actorId: string, id: string, action: "approve" | "reject" | "corrections" | "publish", note?: string) {
  if (["reject", "corrections"].includes(action) && !note?.trim()) throw new Error("A review reason is required");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const current = await client.query("SELECT * FROM products WHERE id=$1::uuid FOR UPDATE", [id]);
    if (!current.rowCount) throw new Error("Product not found");
    const p = current.rows[0];
    const transition: Record<string, { from: string[]; to: string; active: boolean }> = {
      approve: { from: ["pending_approval"], to: "approved", active: false },
      reject: { from: ["pending_approval"], to: "rejected", active: false },
      corrections: { from: ["pending_approval"], to: "draft", active: false },
      publish: { from: ["approved"], to: "published", active: true },
    };
    const next = transition[action];
    if (!next.from.includes(p.approval_status)) throw new Error(`Cannot ${action} a ${p.approval_status} product`);
    if (["approve", "publish"].includes(action) && p.submitted_by === actorId) throw new Error("Reviewers cannot approve or publish their own submission");
    const updated = await client.query(`UPDATE products SET approval_status=$1,is_active=$2,rejection_reason=$3,reviewed_by=$4,reviewed_at=NOW(),updated_at=NOW() WHERE id=$5::uuid RETURNING *`, [next.to, next.active, ["reject", "corrections"].includes(action) ? note!.trim() : null, actorId, id]);
    await client.query("INSERT INTO product_status_history(product_id,actor_user_id,previous_status,new_status,note,snapshot) VALUES($1,$2,$3,$4,$5,$6::jsonb)", [id, actorId, p.approval_status, next.to, note?.trim() || action, JSON.stringify(updated.rows[0])]);
    await client.query("INSERT INTO notifications(user_id,title,message,type,reference_id) VALUES($1,$2,$3,'product',$4)", [p.submitted_by, `Product ${action === "corrections" ? "needs changes" : action === "publish" ? "published" : action === "approve" ? "approved" : "rejected"}`, note?.trim() || `Product ${p.name} moved to ${next.to}.`, id]);
    await client.query("COMMIT");
    return updated.rows[0];
  } catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); }
}

export async function listReviewProducts(status = "pending_approval") {
  const result = await pool.query(`SELECT p.*,u.name AS analyst_name FROM products p LEFT JOIN users u ON u.id=p.submitted_by WHERE p.approval_status=$1 ORDER BY p.updated_at ASC`, [status]);
  return result.rows;
}

export async function listMySubmissions(actorId: string) {
  const result = await pool.query("SELECT id,name,sku,brand,category,approval_status,rejection_reason,created_at,updated_at,reviewed_at FROM products WHERE submitted_by=$1::uuid ORDER BY updated_at DESC LIMIT 100", [actorId]);
  return result.rows;
}

export async function createAnalystAccount(input: { name: string; email: string; phone: string; password: string }) {
  if (input.name.trim().length < 2 || !/^\S+@\S+\.\S+$/.test(input.email) || !/^\d{10,15}$/.test(input.phone) || Buffer.byteLength(input.password) < 8 || Buffer.byteLength(input.password) > 72) throw new Error("Enter valid name, email, phone and a password of 8–72 bytes");
  const passwordHash = await bcrypt.hash(input.password, 12);
  const result = await pool.query(`INSERT INTO users(name,email,phone,password_hash,role,analyst_permissions) VALUES($1,$2,$3,$4,'analyst',$5::jsonb) RETURNING id,name,email,phone,role,is_active,analyst_permissions,created_at`, [input.name.trim(), input.email.trim().toLowerCase(), input.phone, passwordHash, JSON.stringify({ catalog: true, inventory: true, imports: true, reports: true })]);
  return result.rows[0];
}

export async function listAnalystAccounts() {
  const result = await pool.query("SELECT id,name,email,phone,is_active,analyst_permissions,created_at FROM users WHERE role='analyst' ORDER BY created_at DESC");
  return result.rows;
}

export async function updateAnalystAccount(id: string, input: { isActive?: boolean; permissions?: Partial<Record<AnalystPermission, boolean>> }) {
  if (input.isActive === undefined && !input.permissions) throw new Error("No account changes provided");
  const perms = input.permissions;
  if (perms && Object.keys(perms).some(key => !permissionKeys.includes(key as AnalystPermission) || typeof perms[key as AnalystPermission] !== "boolean")) throw new Error("Invalid analyst permission update");
  const sets: string[] = [];
  const values: unknown[] = [];
  if (input.isActive !== undefined) { values.push(input.isActive); sets.push(`is_active=$${values.length}`); }
  if (perms) { values.push(JSON.stringify(perms)); sets.push(`analyst_permissions=analyst_permissions || $${values.length}::jsonb`); }
  values.push(id);
  const result = await pool.query(`UPDATE users SET ${sets.join(",")} WHERE id=$${values.length}::uuid AND role='analyst' RETURNING id,name,email,phone,role,is_active,analyst_permissions,created_at`, values);
  if (!result.rowCount) throw new Error("Analyst not found");
  return result.rows[0];
}

export async function analystProfile(id: string) {
  const result = await pool.query("SELECT id,name,email,phone,role,analyst_permissions FROM users WHERE id=$1::uuid AND role='analyst' AND is_active", [id]);
  return result.rows[0] ?? null;
}

export async function listInventory(storeId: string) {
  const result = await pool.query(`SELECT i.id,i.store_id,i.product_id,i.available_stock,i.reserved_stock,i.updated_at,
    p.name,p.sku,p.category,p.expiry_date,p.approval_status FROM store_inventory i JOIN products p ON p.id=i.product_id
    WHERE i.store_id=$1::uuid ORDER BY p.name`, [storeId]);
  return result.rows;
}

export async function adjustAnalystInventory(actorId: string, storeId: string, productId: string, delta: number, note?: string) {
  if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > 100000) throw new Error("Stock adjustment must be a non-zero whole number");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(`UPDATE store_inventory SET available_stock=available_stock+$1,updated_at=NOW()
      WHERE store_id=$2::uuid AND product_id=$3::uuid AND available_stock+$1>=0 RETURNING *`, [delta, storeId, productId]);
    if (!result.rowCount) throw new Error("Inventory not found or adjustment would reduce stock below zero");
    await client.query("INSERT INTO inventory_movements(store_id,product_id,actor_user_id,quantity_change,available_after,note) VALUES($1,$2,$3,$4,$5,$6)", [storeId, productId, actorId, delta, result.rows[0].available_stock, note?.trim() || null]);
    await client.query("COMMIT");
    return result.rows[0];
  } catch (error) { await client.query("ROLLBACK"); throw error; } finally { client.release(); }
}

export async function inventoryHistory(limit: number, offset: number) {
  const result = await pool.query(`SELECT m.*,p.name AS product_name,p.sku,s.name AS store_name,u.name AS actor_name FROM inventory_movements m
    JOIN products p ON p.id=m.product_id JOIN dark_stores s ON s.id=m.store_id LEFT JOIN users u ON u.id=m.actor_user_id
    ORDER BY m.created_at DESC LIMIT $1 OFFSET $2`, [limit, offset]);
  return result.rows;
}

function parseCSV(source: string) {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (char === '"' && quoted && source[i + 1] === '"') { cell += '"'; i++; }
    else if (char === '"') quoted = !quoted;
    else if (char === "," && !quoted) { row.push(cell); cell = ""; }
    else if ((char === "\n" || char === "\r") && !quoted) { if (char === "\r" && source[i + 1] === "\n") i++; row.push(cell); if (row.some(v => v.trim())) rows.push(row); row = []; cell = ""; }
    else cell += char;
  }
  if (quoted) throw new Error("CSV contains an unclosed quoted field");
  row.push(cell); if (row.some(v => v.trim())) rows.push(row);
  if (rows.length < 2) throw new Error("CSV must include a header and at least one row");
  const aliases: Record<string, string> = { product_name: "name", medicine_name: "name", selling_price: "price", brand_name: "brand", product_category: "category", manufacturer_name: "manufacturer", dosage: "dosage_form", pack: "pack_size", warnings: "safety_information", image: "image_url" };
  const headers = rows[0].map(v => { const normalized = v.trim().toLowerCase().replaceAll(" ", "_"); return aliases[normalized] || normalized; });
  return rows.slice(1).map((cells, idx) => ({ rowNumber: idx + 2, data: Object.fromEntries(headers.map((h, i) => [h, cells[i]?.trim() ?? ""])) as Record<string, string> }));
}

export async function previewCSV(source: string) {
  if (source.length > 2_000_000) throw new Error("CSV file must be 2 MB or smaller");
  const parsed = parseCSV(source);
  const skus = new Set<string>();
  const errors: { rowNumber: number; reason: string }[] = [];
  for (const row of parsed) {
    const d = row.data;
    if (!d.name || !d.price || !d.category || !d.brand || !d.sku) errors.push({ rowNumber: row.rowNumber, reason: "name, price, category, brand and sku are required" });
    if (d.category && !categories.has(d.category)) errors.push({ rowNumber: row.rowNumber, reason: "category must be cold, fever, combo or general" });
    if (d.price && (!/^\d+(\.\d{1,2})?$/.test(d.price) || Number(d.price) <= 0)) errors.push({ rowNumber: row.rowNumber, reason: "price must be positive with up to 2 decimals" });
    if (d.mrp && (!/^\d+(\.\d{1,2})?$/.test(d.mrp) || Number(d.mrp) <= 0)) errors.push({ rowNumber: row.rowNumber, reason: "mrp must be positive with up to 2 decimals" });
    if (d.mrp && d.price && Number(d.price) > Number(d.mrp)) errors.push({ rowNumber: row.rowNumber, reason: "selling price cannot exceed MRP" });
    if (d.expiry_date && (!/^\d{4}-\d{2}-\d{2}$/.test(d.expiry_date) || Number.isNaN(Date.parse(`${d.expiry_date}T00:00:00Z`)) || new Date(`${d.expiry_date}T00:00:00Z`).toISOString().slice(0,10) !== d.expiry_date)) errors.push({ rowNumber: row.rowNumber, reason: "expiry_date must be a real date in YYYY-MM-DD format" });
    if (d.sku && skus.has(d.sku.toLowerCase())) errors.push({ rowNumber: row.rowNumber, reason: "duplicate SKU in uploaded file" });
    if (d.sku) skus.add(d.sku.toLowerCase());
  }
  const existing = await pool.query("SELECT lower(sku) AS sku FROM products WHERE lower(sku)=ANY($1::text[])", [[...skus]]);
  const existingSet = new Set(existing.rows.map(r => r.sku));
  for (const row of parsed) if (row.data.sku && existingSet.has(row.data.sku.toLowerCase())) errors.push({ rowNumber: row.rowNumber, reason: "SKU already exists in catalog" });
  const rows: Array<{ rowNumber: number; data: Record<string, string> }> = parsed;
  return { rows, errors, validCount: parsed.length - new Set(errors.map(e => e.rowNumber)).size, totalRows: parsed.length };
}

export async function commitCSV(actorId: string, source: string, filename?: string) {
  const preview = await previewCSV(source);
  if (preview.errors.length) {
    await pool.query("INSERT INTO product_import_runs(analyst_user_id,filename,total_rows,imported_rows,error_rows,status) VALUES($1,$2,$3,0,$4::jsonb,'rejected')", [actorId, filename || null, preview.totalRows, JSON.stringify(preview.errors)]);
    throw new Error(`Import has ${preview.errors.length} validation error(s); correct them before importing`);
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const row of preview.rows) {
      const created = await client.query(`INSERT INTO products(name,category,description,price,stock,brand,manufacturer,sku,barcode,dosage_form,strength,composition,pack_size,mrp,storage_instructions,expiry_date,safety_information,approval_status,is_active,submitted_by,updated_at)
        VALUES($1,$2::product_category,$3,$4,0,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,NULLIF($15,'')::date,$16,'draft',false,$17,NOW()) RETURNING *`,
        [row.data.name,row.data.category,row.data.description||null,row.data.price,row.data.brand,row.data.manufacturer||null,row.data.sku,row.data.barcode||null,row.data.dosage_form||null,row.data.strength||null,row.data.composition||null,row.data.pack_size||null,row.data.mrp||null,row.data.storage_instructions||null,row.data.expiry_date||"",row.data.safety_information||null,actorId]);
      await client.query("INSERT INTO product_status_history(product_id,actor_user_id,new_status,note,snapshot) VALUES($1,$2,'draft','Imported from CSV',$3::jsonb)", [created.rows[0].id, actorId, JSON.stringify(created.rows[0])]);
    }
    await client.query("INSERT INTO product_import_runs(analyst_user_id,filename,total_rows,imported_rows,status) VALUES($1,$2,$3,$3,'completed')", [actorId, filename || null, preview.totalRows]);
    await client.query("COMMIT");
    return { imported: preview.validCount };
  } catch (error) {
    await client.query("ROLLBACK");
    await pool.query("INSERT INTO product_import_runs(analyst_user_id,filename,total_rows,imported_rows,error_rows,status) VALUES($1,$2,$3,0,$4::jsonb,'rejected')", [actorId, filename || null, preview.totalRows, JSON.stringify([{ reason: error instanceof Error ? error.message : "Import failed" }])]);
    throw error;
  } finally { client.release(); }
}

export async function listImportRuns(actorId: string) {
  const result = await pool.query("SELECT id,filename,total_rows,imported_rows,error_rows,status,created_at FROM product_import_runs WHERE analyst_user_id=$1::uuid ORDER BY created_at DESC LIMIT 50", [actorId]);
  return result.rows;
}

export async function adminAnalystActivity(limit: number, offset: number) {
  const result = await pool.query(`SELECT h.id,h.product_id,p.name AS product_name,h.actor_user_id AS analyst_id,u.name AS analyst_name,
    h.previous_status,h.new_status,h.note,h.created_at FROM product_status_history h JOIN users u ON u.id=h.actor_user_id
    LEFT JOIN products p ON p.id=h.product_id WHERE u.role='analyst' ORDER BY h.created_at DESC LIMIT $1 OFFSET $2`, [limit, offset]);
  return result.rows;
}

export async function saveProductImage(dataUrl: string) {
  const match = /^data:image\/(png|jpeg|webp);base64,([a-zA-Z0-9+/=]+)$/.exec(dataUrl);
  if (!match) throw new Error("Upload a PNG, JPEG or WebP image");
  const bytes = Buffer.from(match[2], "base64");
  if (bytes.length < 12 || bytes.length > 5 * 1024 * 1024) throw new Error("Image must be between 12 bytes and 5 MB");
  const valid = match[1] === "png" ? bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])) : match[1] === "jpeg" ? bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff : bytes.subarray(0,4).toString() === "RIFF" && bytes.subarray(8,12).toString() === "WEBP";
  if (!valid) throw new Error("Image content does not match its declared file type");
  await mkdir(imageDirectory, { recursive: true });
  const filename = `${randomUUID()}.${match[1] === "jpeg" ? "jpg" : match[1]}`;
  await writeFile(path.join(imageDirectory, filename), bytes, { flag: "wx", mode: 0o640 });
  return { imageUrl: `/uploads/products/${filename}` };
}

export async function readProductImage(filename: string) {
  if (!/^[0-9a-f-]{36}\.(png|jpg|webp)$/.test(filename)) throw new Error("Image not found");
  const bytes = await readFile(path.join(imageDirectory, filename));
  return { bytes, type: filename.endsWith(".png") ? "image/png" : filename.endsWith(".webp") ? "image/webp" : "image/jpeg" };
}

export async function analystReports(dateFrom?: string, dateTo?: string, analystId?: string, category?: string) {
  const params = [dateFrom || null, dateTo || null, analystId || null, category || null];
  const activity = await pool.query(`SELECT u.id AS analyst_id,u.name AS analyst_name,
    COUNT(*) FILTER (WHERE h.new_status='draft' AND h.note IN ('Product created','Imported from CSV'))::int AS products_added,
    COUNT(*) FILTER (WHERE h.note='Product details updated')::int AS products_updated,
    COUNT(*) FILTER (WHERE h.new_status='approved')::int AS approvals,
    COUNT(*) FILTER (WHERE h.new_status='rejected')::int AS rejections
    FROM product_status_history h JOIN users u ON u.id=h.actor_user_id
    WHERE ($1::date IS NULL OR h.created_at >= $1::date) AND ($2::date IS NULL OR h.created_at < $2::date + INTERVAL '1 day')
      AND ($3::uuid IS NULL OR u.id=$3::uuid) AND ($4::text IS NULL OR p.category::text=$4) GROUP BY u.id,u.name ORDER BY products_added DESC`, params);
  return activity.rows;
}

export function csvCell(value: unknown) {
  let text = String(value ?? "");
  if (/^[=+@\-\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll('"', '""')}"`;
}
