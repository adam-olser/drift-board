-- Lets the ops ledger record restoreCard (undo delete). Additive: safe to run before the deploy
-- that uses it, and safe to run twice. schema.sql already includes it for fresh databases.
alter table ops drop constraint if exists ops_type_check;
alter table ops add constraint ops_type_check check (
  type in ('createCard', 'updateCard', 'moveCard', 'deleteCard', 'restoreCard', 'addLabel', 'removeLabel')
);
