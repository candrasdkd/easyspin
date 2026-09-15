import { sqliteTable, text, integer, index } from 'drizzle-orm/sqlite-core';
export const wheelState = sqliteTable('wheel_state', {
  userId: text('user_id').primaryKey(),
  items: text('items').notNull(),
  count: integer('count').notNull(),
  revision: integer('revision').notNull().default(0),
  pending: text('pending'),
});
export const wheelHistory = sqliteTable('wheel_history', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull(),
  results: text('results').notNull(),
  createdAt: text('created_at').notNull(),
}, table => [index('idx_wheel_history_user_date').on(table.userId, table.createdAt)]);
