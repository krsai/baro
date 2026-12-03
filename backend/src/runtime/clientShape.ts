import { Prisma } from '@prisma/client';


export function assertGeneratedPrismaClientShape() {
  const modelByName = new Map(
    Prisma.dmmf.datamodel.models.map((model) => [model.name, model])
  );
  const hasField = (modelName: string, fieldName: string) =>
    Boolean(
      modelByName
        .get(modelName)
        ?.fields.some((field) => field.name === fieldName)
    );

  const staleSignals: string[] = [];
  if(!hasField("Organization","businessLegalForm"))staleSignals.push("Organization.businessLegalForm missing");
  for (const [model, fields] of Object.entries({
    ShippingChargeDraft:["chargeDate","quantityUnit","evidenceFiles","entryLines"],EvidenceSource:["id","orgId","path","currency","total","used"],EvidenceSourceUse:["sourceId","orgId","requestId","amount"],
    EvidenceAttachment:["id","orgId","storageKey","status"],EvidenceAttachmentLink:["attachmentId","expenseRequestId","ledgerDocumentId","changeRequestId"],
    ShippingRequestEvent:['sourceJobId'],Factory:['isActive','hasBeenUsed'],
    Employee:['departureScheduled'],
    AccountingCodeIndustry:['baseId','systemIndustryId'],
    ExpenseDeletionRequest:['id','requestId','version','requestedByEmployeeId','status'],
    ChangeApprovalRequest:['id','orgId','menu','operation','policy','status'],ChangeApprovalDecision:['id','requestId','orgId','position','employeeId'],
    CompanyNameCaseAudit:['organizationId','identityId','beforeOrganization','beforeIdentity','appliedAt'],
    CompanyIdentity:['id','anchorEntityId','code','country','businessNumber'],
    CompanyIdentityLink:['orgId','entityId','identityId','createdByEmployeeId'],
    CompanyPartnerLink:['orgId','entityId','targetOrgId','createdByEmployeeId','matchMethod'],
    PartnerClassification:['orgId','entityId','revision','updatedByEmployeeId'],
    PartnerClassificationIndustry:['orgId','entityId','systemIndustryId'],
    ExpenseRequest: ['evidenceFiles','payeeEmployeeId','id','managementNumber','orgId','partnerOrgId','createdByEmployeeId','requestDate','legacyTitle','remark','currency','clientKey','submissionHash'],
    ExpenseRequestApprovalStep: ['id','orgId','requestId','position','employeeId'],
    OrganizationBankAccount: ['id','orgId','entityId','currencyId','bankName','accountNumber','accountHolder','isDefault','isActive'],
    PartnerTransactionCost: ['payeeEmployeeId','expenseRequestId','expenseRequestLine'],
    AssignmentProgressSync:['assignmentPlanId','orgId','revision','syncedRevision','attempts','nextAttemptAt','lastError','updatedAt','syncedAt'],BankLedgerManagementNumber:['entryId','orgId','managementNumber','year','sequence','origin','originalRow','assignedAt'],ExpenseCodeLinkPolicy:['inputSettings'],ExpenseCodeLinkAudit:['inputSettings'],BankLedgerDocument:['id','orgId','changeRequestId','managementNumber','transactionDate','remark','evidenceFiles','createdBy','createdAt'],BankLedgerEntry:['documentId','documentPosition','expenseComparison','accountingCodeId','internalTransferSourceId','internalTransferAmount'],BankLedgerSettlementLine:['accountingCodeId'],
    EmployeeExpenseBankAccount:['id','orgId','employeeId','createdByEmployeeId','currencyCode','bankName','accountNumber','accountHolder'],
    Style: ["customerOrgId"],
    Organization: ["dataOwnerOrgId"],
    OutsourcingServiceType: ["systemDefaultId", "isOverridden"],
    TransactionCode: ["canBill", "systemDefaultId", "isOverridden", "taxTreatmentId", "baseId"],
    SettingServiceDefault: ["id", "orderInput", "requiredFields", "expenseTypeId"],
    SettingTransactionCodeDefault: ["id", "serviceTypeId", "vatEnabled", "baseId", "taxTreatmentId", "isEnabled"],
    TransactionCodeBase: ["id", "code", "serviceTypeId", "industryRevision"],
    TaxTreatment: ["id", "code", "suffix"],
    StyleProcess: ["sourceOrgId"],
    InvoiceDraft: ["id", "sellerOrgId", "buyerOrgId", "clientKey", "revision", "content", "createdBy", "updatedBy", "createdAt", "updatedAt", "revisionOfInvoiceId", "revisionReason", "bankAccountId2", "bankAccountId3"],
    InvoiceDraftOrder: ["id", "draftId", "workOrderId", "sourceOrderId", "sourceUpdatedAt"],
    InvoiceDraftLine: ["id", "draftId", "workOrderItemId", "sourceItemId", "lineKey"],
    Invoice: ["transactionCodeId", "deletedAt", "deletedBy", "deletionReason", "id", "documentKind", "sellerOrgId", "buyerOrgId", "invoiceNumber", "clientKey", "sequenceNumber", "status", "pricingBasis", "currencyCode", "subtotal", "total", "receivableAdded", "snapshot", "issuedBy", "issuedAt", "cancelledBy", "cancelledAt", "cancellationReason", "revisionOfInvoiceId", "rootInvoiceId", "revisionNumber", "revisionReason", "bankAccountId2", "bankAccountId3"],
    InvoiceGeneralLine:["currencyCode","unitId","materialItemId","materialItemSnapshot","id","invoiceId","sellerOrgId","lineKey","transactionCodeId","code","codeDescription","description","unit","quantity","unitPrice","vatRate","subtotal","vatAmount","amount","remark"],
    InvoiceOrder: ["id", "invoiceId", "workOrderId", "sourceOrderId", "sourceOrderNumber", "sourceUpdatedAt", "billingPercentage", "basisAmount", "billedAmount", "installmentNumber", "priorBilledAmount", "priorReceivedAmount", "defaultDeductionAmount", "appliedDeductionAmount", "deductionReason", "netAmount", "priorOutstandingAmount", "receivableAdded"],
    InvoiceLine: ["id", "invoiceId", "invoiceOrderId", "workOrderItemId", "sourceItemId", "lineKey", "styleId", "styleCode", "styleName", "description", "color", "gender", "size", "quantity", "bucketQuantity", "unitPrice", "amount", "priceId", "bucketVersionId", "remark", "adjustmentReason", "hsCode", "origin"],
    InvoicePayment: ["id", "invoiceId", "clientKey", "amount", "kind", "currencyCode", "receivedAt", "reference", "note", "createdBy", "createdAt", "voidedBy", "voidedAt", "voidReason"],
    InvoicePaymentAllocation: ["id", "paymentId", "invoiceOrderId", "invoiceId", "batchKey", "amount", "createdBy", "createdAt", "voidedBy", "voidedAt", "voidReason"],
    InvoiceCredit: ["id", "invoiceId", "invoiceOrderId", "clientKey", "amount", "reason", "snapshot", "createdBy", "createdAt", "voidedAt", "voidedBy", "voidReason"],
    OrderQuantityChange: ["id", "workOrderId", "reason", "actor", "createdAt", "snapshot"],
    InvoiceFinalLockEvent: ["id", "sellerOrgId", "workOrderId", "invoiceId", "clientKey", "action", "recognizedQuantity", "reason", "itemReview", "actor", "createdAt"],
  })) {
    for (const field of fields) {
      if (!hasField(model, field)) staleSignals.push(model + "." + field + " is missing");
    }
  }
  if (!hasField("WorkOrder", "workOrderItems")) {
    staleSignals.push("WorkOrder.workOrderItems missing");
  }
  if (!hasField("WorkOrderItem", "style")) {
    staleSignals.push("WorkOrderItem.style missing");
  }
  if (hasField("WorkOrderItem", "colorName")) {
    staleSignals.push("WorkOrderItem.colorName still present");
  }
  if (!hasField("WorkRecord", "styleId")) {
    staleSignals.push("WorkRecord.styleId missing");
  }
  if (!hasField("WorkRecord", "styleProcessId")) {
    staleSignals.push("WorkRecord.styleProcessId missing");
  }
  if (!hasField("Style", "id")) {
    staleSignals.push("Style.id missing");
  }
  if (!hasField("Style", "code")) {
    staleSignals.push("Style.code missing");
  }
  if (hasField("Style", "uid")) {
    staleSignals.push("Style.uid still present");
  }
  if (hasField("Style", "styleId")) {
    staleSignals.push("Style.styleId still present");
  }
  if (hasField("Style", "styleCode")) {
    staleSignals.push("Style.styleCode still present");
  }
  if (hasField("Style", "customer")) {
    staleSignals.push("Style.customer still present");
  }
  if (hasField("Style", "customerNameKo")) {
    staleSignals.push("Style.customerNameKo still present");
  }
  if (hasField("Style", "customerNameVi")) {
    staleSignals.push("Style.customerNameVi still present");
  }
  if (hasField("Employee", "factoryName")) {
    staleSignals.push("Employee.factoryName still present");
  }
  if (!hasField("Employee", "factoryId")) {
    staleSignals.push("Employee.factoryId missing");
  }
  if (hasField("Employee", "orgMembershipId")) {
    staleSignals.push("Employee.orgMembershipId still present");
  }
  if (!hasField("Employee", "email")) {
    staleSignals.push("Employee.email missing");
  }
  if (!hasField("Employee", "orgRole")) {
    staleSignals.push("Employee.orgRole missing");
  }
  if (!hasField("Employee", "status")) {
    staleSignals.push("Employee.status missing");
  }
  if (!hasField("Employee", "createdByEmployeeId")) {
    staleSignals.push("Employee.createdByEmployeeId missing");
  }
  if (hasField("WorkOrder", "buyerOrgName")) {
    staleSignals.push("WorkOrder.buyerOrgName still present");
  }
  if (hasField("WorkOrder", "buyerOrgNameKo")) {
    staleSignals.push("WorkOrder.buyerOrgNameKo still present");
  }
  if (hasField("WorkOrder", "buyerOrgNameVi")) {
    staleSignals.push("WorkOrder.buyerOrgNameVi still present");
  }
  if (hasField("WorkOrder", "sellerOrgName")) {
    staleSignals.push("WorkOrder.sellerOrgName still present");
  }
  if (hasField("WorkOrder", "customerName")) {
    staleSignals.push("WorkOrder.customerName still present");
  }
  if (hasField("WorkOrderItem", "colorCode")) {
    staleSignals.push("WorkOrderItem.colorCode still present");
  }
  if (hasField("WorkLog", "factoryName")) {
    staleSignals.push("WorkLog.factoryName still present");
  }
  if (!hasField("WorkRecord", "effectiveCoverageStartDate")) {
    staleSignals.push("WorkRecord.effectiveCoverageStartDate missing");
  }
  if (!hasField("WorkRecord", "effectiveCoverageEndDate")) {
    staleSignals.push("WorkRecord.effectiveCoverageEndDate missing");
  }
  if (!hasField("Organization", "assignmentCards")) {
    staleSignals.push("Organization.assignmentCards missing");
  }
  if (!hasField("Organization", "representativeEmployeeId")) {
    staleSignals.push("Organization.representativeEmployeeId missing");
  }
  if (!hasField("Organization", "defaultSizeSetCode")) {
    staleSignals.push("Organization.defaultSizeSetCode missing");
  }
  if (!hasField("OrgRelationship", "defaultSizeSetCode")) {
    staleSignals.push("OrgRelationship.defaultSizeSetCode missing");
  }
  if (!hasField("AssignmentCard", "payload")) {
    staleSignals.push("AssignmentCard.payload missing");
  }
  if (!hasField("AssignmentCard", "cardId")) {
    staleSignals.push("AssignmentCard.cardId missing");
  }
  if (!hasField("AssignmentCard", "styleId")) {
    staleSignals.push("AssignmentCard.styleId missing");
  }
  if (!hasField("AssignmentCard", "workOrderId")) {
    staleSignals.push("AssignmentCard.workOrderId missing");
  }
  if (!hasField("AssignmentCard", "buyerOrgId")) {
    staleSignals.push("AssignmentCard.buyerOrgId missing");
  }
  if (!hasField("AssignmentPlan", "externalId")) {
    staleSignals.push("AssignmentPlan.externalId missing");
  }
  if (!hasField("AssignmentPlan", "startIndex")) {
    staleSignals.push("AssignmentPlan.startIndex missing");
  }
  if (!hasField("AssignmentPlan", "endIndex")) {
    staleSignals.push("AssignmentPlan.endIndex missing");
  }
  if (!hasField("AssignmentPlan", "assignmentCardId")) {
    staleSignals.push("AssignmentPlan.assignmentCardId missing");
  }
  if (!hasField("AssignmentPlan", "buyerOrgId")) {
    staleSignals.push("AssignmentPlan.buyerOrgId missing");
  }
  if (!hasField("AssignmentPlan", "orgRelationshipId")) {
    staleSignals.push("AssignmentPlan.orgRelationshipId missing");
  }
  if (!hasField("OrgRelationship", "timeBucketSetVersionId")) {
    staleSignals.push("OrgRelationship.timeBucketSetVersionId missing");
  }
  if (!hasField("OrgRelationshipStyleTimeBucket", "quantityBucketSetVersionId")) {
    staleSignals.push("OrgRelationshipStyleTimeBucket.quantityBucketSetVersionId missing");
  }
  if (hasField("AssignmentPlan", "colorId")) {
    staleSignals.push("AssignmentPlan.colorId still present");
  }
  if (hasField("AssignmentPlan", "colorName")) {
    staleSignals.push("AssignmentPlan.colorName still present");
  }
  if (hasField("AssignmentPlan", "color")) {
    staleSignals.push("AssignmentPlan.color still present");
  }
  if (hasField("AssignmentPlan", "stripeColor")) {
    staleSignals.push("AssignmentPlan.stripeColor still present");
  }
  if (hasField("AssignmentPlan", "imageUrl")) {
    staleSignals.push("AssignmentPlan.imageUrl still present");
  }
  if (hasField("AssignmentPlan", "thumbnailUrl")) {
    staleSignals.push("AssignmentPlan.thumbnailUrl still present");
  }
  if (hasField("AssignmentPlan", "orderNo")) {
    staleSignals.push("AssignmentPlan.orderNo still present");
  }
  if (hasField("AssignmentPlan", "customer")) {
    staleSignals.push("AssignmentPlan.customer still present");
  }
  if (hasField("AssignmentPlan", "label")) {
    staleSignals.push("AssignmentPlan.label still present");
  }
  if (hasField("AssignmentPlan", "previewUrl")) {
    staleSignals.push("AssignmentPlan.previewUrl still present");
  }
  if (!modelByName.has("OrganizationHoliday")) {
    staleSignals.push("OrganizationHoliday model missing");
  }
  if (!modelByName.has("SystemSetting")) {
    staleSignals.push("SystemSetting model missing");
  }
  if (!modelByName.has("StyleProcessAtObservation")) {
    staleSignals.push("StyleProcessAtObservation model missing");
  }
  [
    "styleProcessId",
    "productionStage",
    "assignmentPlanId",
    "allocatedLaborInputSeconds",
    "sourceLaborInputSeconds",
    "unexplainedLaborInputSeconds",
    "perPieceObservedSeconds",
    "attendanceCoverage",
    "singleProcessLaborShare",
    "modelVersion",
    "trainedPeriod",
  ].forEach((fieldName) => {
    if (!hasField("StyleProcessAtObservation", fieldName)) {
      staleSignals.push(`StyleProcessAtObservation.${fieldName} missing`);
    }
  });
  if (!hasField("AtTrainingBucketProcess", "eventCount")) {
    staleSignals.push("AtTrainingBucketProcess.eventCount missing");
  }
  if (!hasField("AtTrainingBucketProcess", "assignmentPlanId")) {
    staleSignals.push("AtTrainingBucketProcess.assignmentPlanId missing");
  }
  if (!hasField("AtTrainingBucketProcess", "sourceGroupKey")) {
    staleSignals.push("AtTrainingBucketProcess.sourceGroupKey missing");
  }
  if (!hasField("AtTrainingBucket", "workerId")) {
    staleSignals.push("AtTrainingBucket.workerId missing");
  }
  if (!hasField("AtTrainingBucket", "productionStage")) {
    staleSignals.push("AtTrainingBucket.productionStage missing");
  }
  if (modelByName.has("OrgMembership")) {
    staleSignals.push("OrgMembership model still present");
  }
  if (hasField("WorkRecord", "processName")) {
    staleSignals.push("WorkRecord.processName still present");
  }
  if (hasField("WorkRecord", "colorName")) {
    staleSignals.push("WorkRecord.colorName still present");
  }
  if (hasField("WorkRecord", "workerName")) {
    staleSignals.push("WorkRecord.workerName still present");
  }
  if (hasField("WorkRecord", "customerName")) {
    staleSignals.push("WorkRecord.customerName still present");
  }
  if (hasField("WorkRecord", "orderNo")) {
    staleSignals.push("WorkRecord.orderNo still present");
  }
  if (hasField("WorkRecord", "styleName")) {
    staleSignals.push("WorkRecord.styleName still present");
  }
  if (hasField("WorkRecord", "processCode")) {
    staleSignals.push("WorkRecord.processCode still present");
  }
  if (hasField("WorkRecord", "colorId")) {
    staleSignals.push("WorkRecord.colorId still present");
  }
  if (hasField("WorkRecord", "colorCode")) {
    staleSignals.push("WorkRecord.colorCode still present");
  }
  if (hasField("WorkRecord", "isOutsourced")) {
    staleSignals.push("WorkRecord.isOutsourced still present");
  }
  if (hasField("WorkRecord", "outsourceVendorName")) {
    staleSignals.push("WorkRecord.outsourceVendorName still present");
  }
  if (hasField("WorkRecord", "outsourceUnitPrice")) {
    staleSignals.push("WorkRecord.outsourceUnitPrice still present");
  }
  if (hasField("WorkRecord", "outsourcingPartnerId")) {
    staleSignals.push("WorkRecord.outsourcingPartnerId still present");
  }
  if (!modelByName.has("OutsourcedWorkRecord")) {
    staleSignals.push("OutsourcedWorkRecord model missing");
  }
  [
    "outsourcingPartnerId",
    "outsourceVendorName",
    "outsourceUnitPrice",
    "styleId",
    "styleProcessId",
    "assignmentPlanId",
    "workLogId",
    "quantity",
  ].forEach((fieldName) => {
    if (!hasField("OutsourcedWorkRecord", fieldName)) {
      staleSignals.push(`OutsourcedWorkRecord.${fieldName} missing`);
    }
  });
  if (!hasField("WorkLog", "recordKind")) {
    staleSignals.push("WorkLog.recordKind missing");
  }

  if (staleSignals.length > 0) {
    throw new Error(
      `Stale Prisma client detected (${staleSignals.join(
        "; "
      )}). Run "npm run prisma:prepare-client" in backend and restart the server.`
    );
  }
}
