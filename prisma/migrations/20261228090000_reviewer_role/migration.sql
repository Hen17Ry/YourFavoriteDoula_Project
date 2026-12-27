-- Étape 10 : le rôle de relecteur et ses messages.
-- Seul dans sa migration : PostgreSQL refuse d'utiliser une nouvelle valeur dans la transaction qui l'ajoute.
ALTER TYPE "account_notice_kind" ADD VALUE 'REVIEW_ASKED';
ALTER TYPE "account_notice_kind" ADD VALUE 'REVIEW_DONE';
ALTER TYPE "account_notice_kind" ADD VALUE 'REVIEW_OLD';
ALTER TYPE "account_notice_kind" ADD VALUE 'REVIEWER_ADDED';
ALTER TYPE "user_role" ADD VALUE 'REVIEWER';
