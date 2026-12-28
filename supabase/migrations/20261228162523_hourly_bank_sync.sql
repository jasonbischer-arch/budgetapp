-- Sync banks every hour (at :17) instead of once a day, so balances,
-- transactions and the "spend per day" amount stay current through the day.
select cron.alter_job(
  (select jobid from cron.job where jobname = 'bank-daily-sync'),
  schedule := '17 * * * *'
);
