export const defaultSchema = 'aeropack';

export function databaseConnection(connectionString: string, schemaOverride?: string) {
  const url = new URL(connectionString);
  const schema = schemaOverride ?? url.searchParams.get('schema') ?? defaultSchema;
  if (!/^[a-z][a-z0-9_]{0,62}$/.test(schema)) {
    throw new Error('The database schema must be a lowercase PostgreSQL identifier');
  }
  url.searchParams.delete('schema');
  return { url, schema };
}

export function migrationDatabaseUrl(connectionString: string, directUrl?: string) {
  const { schema } = databaseConnection(connectionString);
  const { url } = databaseConnection(directUrl || connectionString, schema);
  if (!directUrl && url.hostname.endsWith('.neon.tech')) {
    url.hostname = url.hostname.replace(/-pooler\./, '.');
  }
  url.searchParams.set('schema', schema);
  return url.toString();
}
