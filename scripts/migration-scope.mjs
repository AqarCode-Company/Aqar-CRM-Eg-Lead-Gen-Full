export function requireMigrationScope(migrations) {
  if (!Array.isArray(migrations) || migrations.length === 0) {
    throw new Error('migration scope matched no up migrations');
  }
}
