export type PgSsl = false | { rejectUnauthorized: true };

export interface PgConnectionOptions {
  connectionString: string;
  ssl: PgSsl;
}

export function pgConnectionOptions(connectionString: string): PgConnectionOptions;
