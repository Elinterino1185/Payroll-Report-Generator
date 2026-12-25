import { pgTable, serial, text, timestamp, jsonb } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const payrollWorkspace = pgTable('payroll_workspace', {
  id: serial('id').primaryKey(),
  userId: text('user_id').notNull().unique(),
  dataJson: jsonb('data_json').notNull(),
  updatedAt: timestamp('updated_at').defaultNow(),
});
