import { pool } from "../db";

export interface CreateAuditLogInput {
  userId?: string | null;
  action: string;
  resource: string;
  resourceId?: string | null;
  method: string;
  path: string;
  statusCode: number;
  ipAddress?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown>;
}

export async function createAuditLog(input: CreateAuditLogInput) {
  const result = await pool.query(
    `
    INSERT INTO audit_logs (
      user_id,
      action,
      resource,
      resource_id,
      method,
      path,
      status_code,
      ip_address,
      user_agent,
      metadata
    )
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb)
    RETURNING *
    `,
    [
      input.userId ?? null,
      input.action,
      input.resource,
      input.resourceId ?? null,
      input.method,
      input.path,
      input.statusCode,
      input.ipAddress ?? null,
      input.userAgent ?? null,
      JSON.stringify(input.metadata ?? {}),
    ],
  );

  return result.rows[0];
}

export async function getAuditLogs(
  limit: number,
  offset: number,
  action?: string,
  resource?: string,
) {
  const result = await pool.query(
    `
    SELECT
      al.id,
      al.user_id,
      u.name AS user_name,
      u.email AS user_email,
      al.action,
      al.resource,
      al.resource_id,
      al.method,
      al.path,
      al.status_code,
      al.ip_address,
      al.user_agent,
      al.metadata,
      al.created_at
    FROM audit_logs al
    LEFT JOIN users u ON u.id = al.user_id
    WHERE ($1::varchar IS NULL OR al.action = $1)
      AND ($2::varchar IS NULL OR al.resource = $2)
    ORDER BY al.created_at DESC
    LIMIT $3 OFFSET $4
    `,
    [action || null, resource || null, limit, offset],
  );

  return result.rows;
}

export async function getAuditLogCount(action?: string, resource?: string) {
  const result = await pool.query(
    `
    SELECT COUNT(*)::int AS total
    FROM audit_logs
    WHERE ($1::varchar IS NULL OR action = $1)
      AND ($2::varchar IS NULL OR resource = $2)
    `,
    [action || null, resource || null],
  );

  return result.rows[0].total as number;
}
