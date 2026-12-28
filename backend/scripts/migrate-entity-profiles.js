// The shared entity profile rollout path. Only immutable, versioned migration files execute.
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { assertSafeApplicationDatabaseEnv } = require('../src/config/databaseTargetGuard');
const versions = ['20261020200000_entity_bank_accounts','20261020210000_industry_expense_type','20261021230000_partner_industry_roles','20261022200000_partner_industry_canonical','20261023090000_industry_production_policy','20261023100000_logistics_vendor_enum','20261023100100_logistics_partner_role','20261023110000_customer_industry_categories','20261023140000_expense_code_link_policy','20261023140100_baro_expense_code_links','20261025100000_localized_name_primary_english','20261025160000_pay_type_constraints','20261027160000_service_tenant_enum','20261027160100_bank_ledger','20261027190000_business_accounts_order','20261027210000_ledger_evidence','20261027210100_ledger_evidence_delete','20261027220000_ledger_batch','20261028090000_expense_approval_settings','20261028140000_document_management_numbers','20261029160000_code_base_rename','20261029170000_partner_industry_code_rename','20261029190000_expense_link_hierarchy','20261029200000_expense_multiline_remark','20261030090000_expense_units_references','20261030120000_expense_approval_rejection','20261030150000_ledger_settlement_lines','20261030170000_admin_drafter_final_authority','20261030190000_ledger_entry_revisions','20261030210000_employee_expense_payees','20261030220000_ledger_accounting_codes','20261030230000_industry_management_category','20261030233000_retire_other_accounting_type','20261031010000_accounting_input_defaults','20261031010100_accounting_tax_variants','20261031190000_ledger_change_acknowledgement','20261031210000_partner_classification','20261031220000_accounting_code_industries','20261031230000_remove_empty_management_role','20261101230000_company_partner_links','20261101231000_company_links_self_owned_tenants','20261102110000_editable_account_identity','20261102130000_partner_party_kind','20261102150000_linked_partner_identity','20261103140000_configurable_expense_approvals','20261103190000_common_company_identity','20261103210000_expense_deletion_requests','20261103220000_approved_expense_deletion','20261104140000_service_customer_relationship_owner','20261104150000_service_partner_data_owner','20261104160000_ledger_parties_and_change_approvals','20261105010000_accounting_cash_direction','20261105020000_highest_expense_deletion_authority','20261105030000_freight_operations','20261105040000_company_industries_and_billing','20261105050000_distribution_category_name','20261105060000_industry_groups_and_open_billing','20261105060000_ledger_registration_approvals','20261105070000_business_legal_form','20261105110000_employee_tenure_recognition','20261105140000_job_bills','20261106110000_cash_schedule_dates','20261106150000_approval_vacancy_delegation','20261106160000_final_drafter_approval','20261106170000_order_shipments','20261106200000_paid_holiday_calendar','20261106210000_employee_leave_calendar','20261106220000_retire_legacy_logistics_customer','20261106230000_system_entity_management','20261107010000_linked_payee_accounts','20261107020000_cash_direction_anomalies','20261107030000_current_expense_inputs','20261107040000_transport_exchange','20261108010000_style_product_ownership','20261108020000_connected_style_product_edit','20261108030000_shipping_request_jobs','20261110010000_expense_payment_schedule','20261110020000_general_invoices','20261110030000_internal_ledger_transfers','20261110040000_uppercase_company_names','20261111010000_dashboard_work_requests','20261111020000_bank_fee_without_evidence','20261111030000_invoice_cancellation_approval','20261111040000_accounting_compact_defaults','20261111050000_accounting_opening_balances','20261111060000_payroll_payables','20261112010000_work_time_requests','20261112010000_dashboard_work_request_edit','20261112020000_opening_bill_replacement','20261113010000_ledger_vat_breakdown','20261113020000_accounting_dimensions','20261113030000_bank_fee_bnf_link','20261113040000_payroll_payable_management','20261113050000_independent_management_targets','20261113060000_change_request_reason_required','20261113070000_shipping_editor_presets','20261113080000_shipping_port_catalog','20261114010000_shipping_port_management','20261114020000_shipping_port_restore','20261114030000_shipping_route_locations','20261114040000_shipping_oog_dimensions','20261114060000_shipping_address_contacts','20261114070000_shipping_party_company_name','20261114080000_shipping_party_addressbook','20261114090000_shipping_general_customer','20261115010000_partner_local_contacts','20261115020000_company_profile_defaults','20261117060000_paid_expense_correction','20261117070000_invoice_deletion','20261117080000_order_target_admin','20261117090000_unified_payroll_payment_targets','20261117100000_industry_retirement','20261117110000_code_item_attributes','20261117120000_partner_handled_items','20261117130000_material_code_settings','20261117140000_material_industry_selection','20261118010000_material_owner','20261119120000_material_item_master','20261119150000_material_master_inputs','20261119190000_material_master_no_customer','20261119200000_invoice_accounting_and_hard_delete','20261119210000_invoice_voided_ar_purge','20261119220000_invoice_target_issued_guard','20261119230000_independent_accounting_inputs','20261120010000_material_master_without_movement_attributes','20261120020000_material_master_without_color','20261120030000_inventory_movements','20261120040000_material_code_counting_unit','20261120050000_inventory_approvals','20261120060000_inventory_purchase_expense','20261120070000_inventory_role_grade_approvals','20261120080000_system_approval_defaults','20261120090000_inventory_final_drafter','20261120100000_inventory_variant_management','20261120110000_inventory_movement_user','20261121010000_expense_material_payment_checks','20261121020000_paid_material_selection','20261121030000_material_registration_approval','20261122010000_shipping_location_country','20261122020000_shipping_requester_presets','20261122030000_inventory_stock_colors','20261123010000_shipping_trade_documents','20261123020000_shipping_bill_charges','20261123030000_shipping_master_documents','20261124010000_shipping_optional_documents','20261124020000_shipping_operation_snapshot','20261124030000_shared_shipment_masters','20261125010000_global_volume_formulas','20261125020000_general_invoice_material_selection','20261125030000_invoice_payment_accounts','20261125040000_general_invoice_currencies','20261125050000_shipping_rejection_delete','20261125060000_invoice_payment_accounts_three','20261125070000_ledger_management_numbers','20261126010000_assignment_progress_retry','20261126020000_document_evidence','20261127010000_leave_request_business_trip','20261127020000_used_material_type_correction','20261127030000_text_acronym_meanings','20261127040000_invoice_detail_edit','20261127060000_freight_house_numbers','20261127070000_shipping_customer_correction','20261127080000_shipping_shared_data','20261215010000_paid_material_unit_correction','20261215020000_paid_expense_amount_correction'];
versions.push('20261127040000_shipping_charge_financial_links','20261128010000_nas_evidence_attachments');
versions.push('20261128020000_daily_work_log_roster');
versions.push('20261129010000_evidence_split_usage');
versions.push('20261129020000_shipping_charge_entry_fields');
versions.push('20261128030000_employee_feedback_preparation');
versions.push('20261128040000_employee_feedback_delivery');
versions.push('20261128050000_task_reports');
versions.push('20261129030000_leave_policy_medical');
versions.push('20261129040000_company_document_numbers');
versions.push('20261129050000_document_number_continuity');
versions.push('20261129060000_existing_document_number_changes');
versions.push('20261130010000_person_master_names');
versions.push('20261130020000_order_shipment_recording');
versions.push('20261130030000_local_ai_remarks');
versions.push('20261201010000_system_local_ai');
versions.push('20261201060000_all_approval_translations');
versions.push('20261130040000_factory_lifecycle');
versions.push('20261130050000_unused_record_deletion');
versions.push('20261130060000_order_shipment_dimensions');
versions.push('20261202010000_order_shipping_targets');
versions.push('20261215010000_order_final_shipment_settlement');
versions.push('20261215020000_order_shipment_controls');
versions.push('20261215030000_material_multiple_units');
versions.push('20261202020000_shipping_port_audit_ownership');
versions.push('20261203010000_shipping_party_references');
versions.push('20261203020000_shipping_contact_snapshots');
versions.push('20261202030000_inventory_variant_audit_ownership');
versions.push('20261202040000_opening_cash_schedule');
versions.push('20261222010000_opening_balance_corrections');
versions.push('20261202050000_invoice_cash_schedule');
versions.push('20261202060000_order_billing_completion');
versions.push('20261202070000_shipping_party_acronyms');
versions.push('20261203030000_shipping_cy_acronym');
versions.push('20261208010000_nas_acronym');
versions.push('20261204010000_employee_scheduled_departure');
versions.push('20261204020000_expense_evidence_names');
versions.push('20261204030000_expense_evidence_approval');
versions.push('20261204040000_expense_evidence_maintenance');
versions.push('20261205010000_expense_evidence_publication');
versions.push('20261205020000_approval_drafter_scope');
versions.push('20261206010000_invoice_registration_approval');
versions.push('20261206020000_leave_approval_required');
versions.push('20261206030000_shipping_charge_line_currencies');
versions.push('20261206040000_shipping_settlements');
versions.push('20261206050000_shipping_settlement_issue');
versions.push('20261206060000_shipping_settlement_codes_remark');
versions.push('20261130070000_business_quotations');
versions.push('20261201010000_shared_approval_settings');
versions.push('20261201020000_admin_drafter_roles');
versions.push('20261201030000_admin_role_inheritance');
versions.push('20261201070000_approval_participation');
versions.push('20261202080000_missing_measurement_units');
versions.push('20261207010000_financial_remark_translations');
versions.push('20261208020000_shipping_settlement_vat');
versions.push('20261208030000_shipping_deletion_approval');
versions.push('20261208040000_shipping_charge_draft_delete');
versions.push('20261208050000_shipping_unit_catalog');
versions.push('20261209010000_unit_categories');
versions.push('20261209010000_material_item_requirements');
versions.push('20261210010000_payroll_payment_lock');
versions.push('20261210020000_payroll_payment_usage');
versions.push('20261210030000_all_company_approval_defaults');
versions.push('20261210060000_personal_document_drafts');
versions.push('20261214010000_approval_translation_ownership');
versions.push('20261214010000_local_ai_bill_import');
versions.push('20261210040000_payroll_next_day_relock');
versions.push('20261210040000_payroll_excluded_approvers');
versions.push('20261214020000_material_optional_approval');
versions.push('20261214030000_shipping_optional_approval');
versions.push('20261214040000_shipping_admin_deletion');
versions.push('20261214050000_shared_approval_authority');
versions.push('20261214060000_shipping_create_update_approval');
versions.push('20261214070000_inventory_update_approval');
versions.push('20261214080000_leave_configured_approval');
versions.push('20261216010000_leave_request_actions');
versions.push('20261216020000_ledger_industry_no_evidence');
versions.push('20261216030000_ledger_no_evidence_entry_guard');
versions.push('20261216020000_cone_winding_category');
versions.push('20261216040000_material_unit_categories');
versions.push('20261216050000_material_winding_specs');
versions.push('20261216060000_inventory_unit_selection');
versions.push('20261216070000_material_representative_units');
versions.push('20261216090000_material_package_reporting');
versions.push('20261216100000_material_metric_reporting');
versions.push('20261217010000_material_cross_measure_reporting');
versions.push('20261217020000_material_conversion_direction');
versions.push('20261217030000_material_document_input_units');
versions.push('20261217040000_material_owner_correction');
versions.push('20261217050000_material_variant_color_unit_edit');
versions.push('20261217060000_unused_material_variant_deletion');
versions.push('20261217070000_material_unit_owner_preservation');
versions.push('20261218010000_partner_optional_business_number');
versions.push('20261221010000_shipping_terminal_catalog');
versions.push('20261222010000_shipping_location_owners');
versions.push('20261222030000_drafter_only_submission');
versions.push('20261222040000_shipping_bill_ai_registration');
versions.push('20261222050000_shipping_document_review_queue');
versions.push('20261222060000_invoice_bank_full_names');
versions.push('20261222070000_invoice_standalone_writeoff');
versions.push('20261223010000_shipping_document_removal');
versions.push('20261223020000_shipping_document_operations');
versions.push('20261223020000_invoice_reissue_authority');
versions.push('20261223030000_shipping_document_forms');
versions.push('20261223040000_shipping_review_runs');
versions.push('20261225010000_ledger_expense_vat');
versions.push('20261225020000_salary_allowance_group');
versions.push('20261225030000_bank_address');
versions.push('20261225040000_attendance_half_leave');
versions.push('20261225050000_started_leave_admin');
versions.push('20261225060000_ledger_discount');
versions.push('20261227010000_sr_analysis');
versions.push('20261228010000_approval_request_reason');
versions.push('20261228020000_sr_source_documents');
const literal = s => `'${s.replaceAll("'", "''")}'`;
const migrations = () => versions.map(version => {
  const sql = fs.readFileSync(path.join(__dirname,'../prisma/migrations',version,'migration.sql'),'utf8').replace(/\r\n/g,'\n');
  return {version,sql,checksum:createHash('sha256').update(sql).digest('hex')};
});
const migrationSql = () => migrations().map(m => `BEGIN; SET LOCAL lock_timeout='15s'; SET LOCAL statement_timeout='60s';
 SELECT pg_advisory_xact_lock(2026102002);
 CREATE TABLE IF NOT EXISTS "EntitySchemaMigration"(version TEXT PRIMARY KEY,checksum TEXT NOT NULL,"appliedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
 DO $step$ BEGIN
 IF EXISTS(SELECT 1 FROM "EntitySchemaMigration" WHERE version=${literal(m.version)} AND checksum<>${literal(m.checksum)}) THEN
 RAISE EXCEPTION 'ENTITY_MIGRATION_CHECKSUM_MISMATCH'; END IF;
 IF NOT EXISTS(SELECT 1 FROM "EntitySchemaMigration" WHERE version=${literal(m.version)}) THEN
 EXECUTE ${literal(m.sql)};
 INSERT INTO "EntitySchemaMigration"(version,checksum) VALUES(${literal(m.version)},${literal(m.checksum)});
 END IF; END $step$;
 COMMIT;`).join('\n');
async function runEntityProfileMigrations({env=process.env,run=spawnSync,db,log=console.log}={}) {
  assertSafeApplicationDatabaseEnv(env);
  const url=String(env.DIRECT_URL||env.DATABASE_URL||'').trim();
  if(!url) throw Error('[entity-migrations] Application database URL is required.');
  if(db) {
    const exists=await db.$queryRawUnsafe(`SELECT to_regclass('"EntitySchemaMigration"') IS NOT NULL AS present`);
    if(exists[0]?.present) {
      const rows=await db.$queryRawUnsafe('SELECT version,checksum FROM "EntitySchemaMigration"');
      for(const m of migrations()) {
        const row=rows.find(r=>r.version===m.version);
        if(row&&row.checksum!==m.checksum) throw Error('[entity-migrations] Applied migration checksum mismatch.');
      }
      if(migrations().every(m=>rows.some(r=>r.version===m.version))) return;
    }
  }
  const result=await run(process.execPath,[require.resolve('prisma/build/index.js'),'db','execute','--stdin','--schema',path.join(__dirname,'../prisma/schema.prisma')],{
    cwd:path.resolve(__dirname,'..'),env:{...env,DATABASE_URL:url,DIRECT_URL:url},encoding:'utf8',stdio:'pipe',timeout:90000,input:migrationSql(),
  });
  if(result.error||result.signal||result.status!==0) throw Error('[entity-migrations] Migration failed; the failing step was rolled back. Earlier versioned steps may already be committed. Check connectivity, locks and entity scope and schema integrity.');
  log('[entity-migrations] Pending versioned entity migrations applied.');
}
if(require.main===module)runEntityProfileMigrations().catch(()=>{console.error('[entity-migrations] Migration failed; database details suppressed.');process.exitCode=1;});
module.exports={versions,migrations,migrationSql,runEntityProfileMigrations};
