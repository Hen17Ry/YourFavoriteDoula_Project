-- À part : une valeur ajoutée à une liste ne sert qu'après la fin de la migration qui l'ajoute.
-- Un seul rappel de chaque sorte, par personne et par heure. Le nouveau rappel et le mot après une absence aussi.
DROP INDEX "agenda_notices_one_reminder";
CREATE UNIQUE INDEX "agenda_notices_one_reminder" ON "agenda_notices" ("user_id", "kind", COALESCE("appointment_id", "session_id"), "for_start")
  WHERE "kind" IN ('DAY_BEFORE', 'HOUR_BEFORE', 'SOON', 'MISSED') AND "cancelled_at" IS NULL;
DROP INDEX "call_notices_one_reminder";
CREATE UNIQUE INDEX "call_notices_one_reminder" ON "call_notices" ("call_id", "party", "kind", "for_start")
  WHERE "kind" IN ('DAY_BEFORE', 'HOUR_BEFORE', 'SOON', 'MISSED') AND "cancelled_at" IS NULL;
