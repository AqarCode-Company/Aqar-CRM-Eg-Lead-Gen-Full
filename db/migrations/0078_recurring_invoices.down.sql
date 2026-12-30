-- Disposable databases only. Removes recurring invoices and their payment history.
drop table if exists crm.recurring_invoice_entries;
drop table if exists crm.recurring_invoices;
