#!/bin/sh
# Premier démarrage seulement. Chaque programme a son propre compte, avec le strict nécessaire :
#   proprietaire : les migrations. site : lire et écrire des lignes, jamais changer une table.
#   sauvegarde : tout lire, et créer la base où chaque sauvegarde est vérifiée. mesures : des nombres. glitchtip : sa propre base.
set -eu
psql -v ON_ERROR_STOP=1 -q --username postgres --dbname postgres \
  -v proprietaire="$MDP_PROPRIETAIRE" -v site="$MDP_SITE" -v sauvegarde="$MDP_SAUVEGARDE" -v mesures="$MDP_MESURES" -v glitchtip="$MDP_GLITCHTIP" <<'SQL'
CREATE ROLE proprietaire LOGIN PASSWORD :'proprietaire';
CREATE ROLE site LOGIN PASSWORD :'site' CONNECTION LIMIT 40;
CREATE ROLE sauvegarde LOGIN CREATEDB PASSWORD :'sauvegarde' CONNECTION LIMIT 5;
CREATE ROLE mesures LOGIN PASSWORD :'mesures' CONNECTION LIMIT 5;
CREATE ROLE glitchtip LOGIN PASSWORD :'glitchtip' CONNECTION LIMIT 25;
GRANT pg_read_all_data TO sauvegarde;
GRANT pg_monitor TO mesures;
CREATE DATABASE site OWNER proprietaire;
CREATE DATABASE glitchtip OWNER glitchtip;
REVOKE CONNECT, TEMPORARY ON DATABASE site, glitchtip, postgres FROM PUBLIC;
GRANT CONNECT ON DATABASE site TO site, sauvegarde, mesures;
GRANT CONNECT ON DATABASE postgres TO sauvegarde, mesures;
SQL
psql -v ON_ERROR_STOP=1 -q --username postgres --dbname site <<'SQL'
ALTER SCHEMA public OWNER TO proprietaire;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO site;
ALTER DEFAULT PRIVILEGES FOR ROLE proprietaire IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO site;
ALTER DEFAULT PRIVILEGES FOR ROLE proprietaire IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO site;
SQL
