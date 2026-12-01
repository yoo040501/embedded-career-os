import { sqliteTable, text, integer } from 'drizzle-orm/sqlite-core';
export const jobs = sqliteTable('jobs', {
  id: text('id').primaryKey(),
  sourceUrl: text('source_url').unique(),
  research: text('research').notNull(),
  overrides: text('overrides').notNull(),
  status: text('status').notNull(),
  selected: integer('selected').notNull(),
  excluded: integer('excluded').notNull(),
  note: text('note').notNull(),
  revision: integer('revision').notNull(),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull()
});
export const syncRuns = sqliteTable('sync_runs', {
  id: text('id').primaryKey(),
  completedAt: text('completed_at').notNull(),
  count: integer('count').notNull(),
  summary: text('summary').notNull()
});
export const experiences = sqliteTable('experiences', {
  id:text('id').primaryKey(),
  repoId:text('repo_id').notNull().unique(),
  research:text('research').notNull(),
  overrides:text('overrides').notNull(),
  disposition:text('disposition').notNull(),
  note:text('note').notNull(),
  revision:integer('revision').notNull(),
  createdAt:text('created_at').notNull(),
  updatedAt:text('updated_at').notNull()
});
export const experienceSyncRuns = sqliteTable('experience_sync_runs', {
  id:text('id').primaryKey(),
  completedAt:text('completed_at').notNull(),
  count:integer('count').notNull(),
  summary:text('summary').notNull()
});
