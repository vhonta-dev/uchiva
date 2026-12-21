import { type Kysely, sql } from "kysely";

export async function up(db: Kysely<unknown>) {
  await sql
    .raw(`
CREATE FUNCTION notify_competition_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('uchiva_competition_revision',
    json_build_object('id', NEW.id, 'revision', NEW.revision)::text);
  RETURN NEW;
END;
$$;
CREATE TRIGGER competition_revision_notification AFTER UPDATE ON competitions
FOR EACH ROW WHEN (OLD.revision IS DISTINCT FROM NEW.revision)
EXECUTE FUNCTION notify_competition_revision();
`)
    .execute(db);
}
