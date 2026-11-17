import { pool } from "../db";

export interface CreateNotificationInput {
  userId: string;
  title: string;
  message: string;
  type?: "general" | "order" | "payment" | "delivery" | "system";
  referenceId?: string;
}

export async function createNotification(input: CreateNotificationInput) {
  const result = await pool.query(
    `
    INSERT INTO notifications (
      user_id,
      title,
      message,
      type,
      reference_id
    )
    VALUES ($1, $2, $3, $4, $5)
    RETURNING *
    `,
    [
      input.userId,
      input.title,
      input.message,
      input.type ?? "general",
      input.referenceId ?? null,
    ],
  );

  return result.rows[0];
}

export async function getMyNotifications(
  userId: string,
  limit = 30,
  offset = 0,
) {
  const result = await pool.query(
    `
    SELECT *
    FROM notifications
    WHERE user_id = $1
    ORDER BY created_at DESC
    LIMIT $2 OFFSET $3
    `,
    [userId, limit, offset],
  );

  return result.rows;
}

export async function getUnreadNotificationCount(userId: string) {
  const result = await pool.query(
    `
    SELECT COUNT(*)::int AS unread_count
    FROM notifications
    WHERE user_id = $1
      AND is_read = FALSE
    `,
    [userId],
  );

  return result.rows[0].unread_count as number;
}

export async function markNotificationAsRead(
  notificationId: string,
  userId: string,
) {
  const result = await pool.query(
    `
    UPDATE notifications
    SET
      is_read = TRUE,
      read_at = COALESCE(read_at, NOW())
    WHERE id = $1
      AND user_id = $2
    RETURNING *
    `,
    [notificationId, userId],
  );

  if (result.rowCount === 0) {
    throw new Error("Notification not found");
  }

  return result.rows[0];
}

export async function markAllNotificationsAsRead(userId: string) {
  const result = await pool.query(
    `
    UPDATE notifications
    SET
      is_read = TRUE,
      read_at = NOW()
    WHERE user_id = $1
      AND is_read = FALSE
    `,
    [userId],
  );

  return result.rowCount ?? 0;
}

export async function deleteNotification(
  notificationId: string,
  userId: string,
) {
  const result = await pool.query(
    `
    DELETE FROM notifications
    WHERE id = $1
      AND user_id = $2
    RETURNING id
    `,
    [notificationId, userId],
  );

  if (result.rowCount === 0) {
    throw new Error("Notification not found");
  }

  return true;
}
