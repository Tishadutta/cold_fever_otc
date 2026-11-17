import { pool } from "../db";

export interface RequestedLine {
  productId: string;
  quantity: number;
}

export async function checkCustomerInventory(storeId: string, items: RequestedLine[]) {
  const productIds = [...new Set(items.map((item) => item.productId))];
  const result = await pool.query<{
    product_id: string;
    name: string;
    price: string;
    available_stock: number;
  }>(
    `SELECT p.id AS product_id, p.name, p.price, si.available_stock
       FROM dark_stores ds
       JOIN store_inventory si ON si.store_id = ds.id
       JOIN products p ON p.id = si.product_id
      WHERE ds.id = $1
        AND ds.active_status = TRUE
        AND p.is_active = TRUE
        AND p.approval_status = 'published'
        AND p.id = ANY($2::uuid[])`,
    [storeId, productIds],
  );
  const byId = new Map(result.rows.map((row) => [row.product_id, row]));

  return items.map((item) => {
    const current = byId.get(item.productId);
    const availableQuantity = current ? Number(current.available_stock) : 0;
    return {
      productId: item.productId,
      name: current?.name ?? null,
      requestedQuantity: item.quantity,
      availableQuantity,
      unitPrice: current?.price ?? null,
      available: Boolean(current) && availableQuantity >= item.quantity,
    };
  });
}
