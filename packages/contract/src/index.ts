// Copyright (c) 2025 Timothy Angelo O'Neil. All rights reserved.
// This software is the original work of Timothy Angelo O'Neil. Timothy Angelo O'Neil is
// the original creator and sole owner of this design and system.
//
// All patent rights associated with this work belong exclusively to Timothy Angelo
// O'Neil, independent of any corporate entity affiliation.
//
// THIS SOFTWARE AND ALL ASSOCIATED DOCUMENTATION ARE THE SOLE PROPERTY OF TIMOTHY
// ANGELO O'NEIL. UNAUTHORIZED USE, REPRODUCTION, MODIFICATION, DISTRIBUTION, OR PUBLIC
// DISPLAY IS STRICTLY PROHIBITED AND MAY RESULT IN LEGAL ACTION.

/**
 * @repo/contract — Canonical Zod schemas and derived types for the Arch-System monorepo.
 *
 * This package is the single source of truth for all cross-boundary data contracts.
 * No other workspace should define Zod schemas for shared entities; import from here.
 */

// ---------------------------------------------------------------------------
// Re-exported Zod types (so consumers don't import "zod" directly)
// ---------------------------------------------------------------------------

export type { ZodError, ZodSchema } from 'zod';
export { z } from 'zod';

// ---------------------------------------------------------------------------
// Validation middleware (runtime)
// ---------------------------------------------------------------------------

export { ValidationError } from './validation';

// ---------------------------------------------------------------------------
// Schemas
// ---------------------------------------------------------------------------

export { EmployeeProfileUpdateSchema, PrintRequestSchema } from './schemas/access-card.schema';
export {
  type GateDenialInput,
  type GateHeartbeatInput,
  type GatePulseInput,
  gateDenialSchema,
  gateHeartbeatSchema,
  gatePulseSchema,
  type MusterEventInput,
  type MusterStatusInput,
  musterEventsSchema,
  musterStatusSchema,
  type PerimeterGateRow,
  type PlantDelayInput,
  type PlantHourlyLogInput,
  type PlantInventoryItemInput,
  type PlantInventoryUsageInput,
  type PrintCardRequestInput,
  perimeterGatesSchema,
  plantDelaysSchema,
  plantHourlyLogsSchema,
  plantInventoryItemsSchema,
  plantInventoryUsageSchema,
  printCardRequestSchema,
  type VisitorPassRequestInput,
  visitorPassRequestSchema,
} from './schemas/access-control.schema';
export {
  ADMIN_EMPLOYEE_ROLES,
  ADMIN_MACHINE_TYPES,
  type AdminAddDepartmentInput,
  type AdminAddMachineInput,
  type AdminArchiveDepartmentInput,
  type AdminArchiveMachineInput,
  type AdminCardTemplateIdInput,
  type AdminCardTemplateUploadInput,
  type AdminDeleteEmployeeInput,
  type AdminMachineType,
  type AdminMineralRegistry,
  type AdminOperationalTargets,
  type AdminPortalSettings,
  type AdminUpdateDepartmentInput,
  type AdminUpdateMachineInput,
  type AiMetricsQueryInput,
  adminAddDepartmentSchema,
  adminAddMachineSchema,
  adminAddMineBlockSchema,
  adminAddSiteSchema,
  adminArchiveDepartmentSchema,
  adminArchiveMachineSchema,
  adminCardTemplateIdSchema,
  adminCardTemplateUploadSchema,
  adminDataDeleteSchema,
  adminDataInsertSchema,
  adminDataQuerySchema,
  adminDataUpdateSchema,
  adminDeleteEmployeeSchema,
  adminMachineTypeSchema,
  adminMineralRegistrySchema,
  adminOperationalTargetsSchema,
  adminPortalSettingsSchema,
  adminUpdateDepartmentSchema,
  adminUpdateMachineSchema,
  adminUpdateMineBlockSchema,
  adminUpdateSiteSchema,
  aiMetricsQuerySchema,
  type DepartmentPermission,
  type DepartmentPermissionsMap,
  departmentPermissionSchema,
  departmentPermissionsMapSchema,
  type EmployeeGender,
  type EmployeeRecordType,
  type EmployeeRole,
  employeeGenderSchema,
  employeeRecordTypeSchema,
  employeeRoleSchema,
  type OperationalTargetWindow,
  operationalTargetWindowSchema,
  type UpsertAdminEmployeeSchemaInput,
  upsertAdminEmployeeSchema,
} from './schemas/admin.schema';
export {
  aiChatSchema,
  aiHandoffSchema,
  aiPredictSchema,
  aiSafetySchema,
  complianceResultSchema,
  riskAssessmentSchema,
} from './schemas/ai.schema';
export {
  assertNotPlantControlEventType,
  type CloudflareAccountStatus,
  type CloudflareAiGatewayStatus,
  type CloudflareConnectionMode,
  type CloudflareFeatureFlags,
  type CloudflareQueue,
  type CloudflareQueuesStatus,
  type CloudflareR2Bucket,
  type CloudflareR2Status,
  type CloudflareSecurityCentreStatus,
  type CloudflareSummaryResponse,
  type CloudflareTunnel,
  type CloudflareTunnelStatus,
  type CloudflareTurnstileStatus,
  type CloudflareWorker,
  type CloudflareWorkersStatus,
  type CloudflareZeroTrustPolicy,
  type CloudflareZeroTrustStatus,
  cloudflareAccountStatusSchema,
  cloudflareAiGatewayStatusSchema,
  cloudflareConnectionModeSchema,
  cloudflareFeatureFlagsSchema,
  cloudflareQueueSchema,
  cloudflareQueuesStatusSchema,
  cloudflareR2BucketSchema,
  cloudflareR2StatusSchema,
  cloudflareSecurityCentreStatusSchema,
  cloudflareSummaryResponseSchema,
  cloudflareTunnelSchema,
  cloudflareTunnelStatusSchema,
  cloudflareTurnstileStatusSchema,
  cloudflareWorkerSchema,
  cloudflareWorkersStatusSchema,
  cloudflareZeroTrustPolicySchema,
  cloudflareZeroTrustStatusSchema,
  PROHIBITED_CLOUDFLARE_EVENT_TYPES,
  type ProhibitedCloudflareEventType,
  prohibitedCloudflareEventTypeSchema,
  type TurnstileVerificationResult,
  type TurnstileVerifyInput,
  turnstileVerificationResultSchema,
  turnstileVerifyInputSchema,
} from './schemas/cloudflare.schema';
export { dateMonthSchema, dateSchema, nonEmptyString, uuidSchema } from './schemas/common.schema';
export {
  complianceAuditRunSchema,
  createComplianceAuditRunSchema,
} from './schemas/compliance-audit.schema';
export {
  controlRoomChecklistItemSchema,
  controlRoomChecklistSchema,
  controlRoomShiftReportSchema,
  healthCheckResponseSchema,
  shiftCloseoutSchema,
  shiftCompletenessSchema,
} from './schemas/control-room.schema';
export { drillOperationSchema, drillTelemetryIngestSchema } from './schemas/drill.schema';
export {
  departmentAccessLevelSchema,
  employeeDepartmentAccessSchema,
} from './schemas/employee-department-access.schema';
export {
  employeeSiteAccessSchema,
  sitePermissionsMapSchema,
} from './schemas/employee-site-access.schema';
export {
  type BookOutCarryOverBreakdownInput,
  type BreakdownAlertRequestInput,
  bookOutCarryOverBreakdownSchema,
  breakdownAlertRequestSchema,
  type CreateEngineeringNoteInput,
  createEngineeringNoteSchema,
  type EngineeringNoteIssueType,
  type EngineeringNoteRecord,
  type EngineeringNoteSeverity,
  type EngineeringNoteStatus,
  engineeringNoteIssueTypeSchema,
  engineeringNoteSchema,
  engineeringNoteSeveritySchema,
  engineeringNoteShiftTypeSchema,
  engineeringNoteStatusSchema,
  type OverviewDelaysInput,
  overviewDelaysSchema,
  type SaveMachineOverviewRowInput,
  saveMachineOverviewRowSchema,
  type UpdateEngineeringNoteStatusInput,
  updateEngineeringNoteStatusSchema,
} from './schemas/engineering-notes.schema';
export { exportQuerySchema } from './schemas/export.schema';
export {
  equipmentSchema,
  equipmentStatusEnum,
  fleetCategoryEnum,
  fleetSchema,
  fleetStatusEnum,
} from './schemas/fleet-equipment.schema';
export {
  bookOutSchema,
  createBreakdownSchema,
  dailyLogSchema,
  directCheckoutSchema,
  dozerRollSchema,
  drillingDailyLogSchema,
  excavatorActivityMaterialTypeSchema,
  monthlyReportInputSchema,
  productionDailyLogSchema,
  quickAddMineBlockSchema,
  saveExcavatorActivitySchema,
  saveHourlyLoadSchema,
  splitHourlyLoadSchema,
  updateExcavatorAssignmentConfigSchema,
  updateHourlyLoadExcavatorSchema,
  updateMachineSiteSchema,
} from './schemas/form.schema';
export {
  buildIntegrationToolName,
  createCatalogEntrySchema,
  INTEGRATION_TOOL_PREFIX,
  installationScopeSchema,
  installationStatusSchema,
  installIntegrationSchema,
  integrationAuditLogsSchema,
  integrationAuthTypeSchema,
  integrationCatalogSchema,
  integrationConfigSchema,
  integrationCredentialsSchema,
  integrationIdParamSchema,
  integrationInstallationsSchema,
  integrationKindSchema,
  integrationManifestSchema,
  integrationRoleSchema,
  integrationRulesSchema,
  integrationShiftWindowSchema,
  integrationToolCallSchema,
  integrationToolDescriptorSchema,
  integrationTriggerOperatorSchema,
  parseIntegrationToolName,
  testIntegrationToolSchema,
  toolRiskClassSchema,
  updateInstallationSchema,
} from './schemas/integration.schema';
export {
  type MonthlyMachineSnapshot,
  monthlyMachineSnapshotSchema,
  type SaveMonthlyMachineSnapshotInput,
  saveMonthlyMachineSnapshotInputSchema,
} from './schemas/machine-activity.schema';
export {
  machineLedgerCloseoutSchema,
  machineTimeAllocationSchema,
} from './schemas/machine-ledger.schema';
export {
  machineCapabilitiesSchema,
  machineOperatorScanRequestSchema,
  machineOperatorScanResponseSchema,
} from './schemas/machine-operator-scan.schema';
export { machineTypeSchema, machineTypesSchema } from './schemas/machine-types.schema';
export { embedDashboardSchema } from './schemas/metabase.schema';
export {
  ancillaryReportEntrySchema,
  breakdownReportEntrySchema,
  bredellReportEntrySchema,
  dozerRolloverEntrySchema,
  excavatorHaulSchema,
  fleetSmuEntrySchema,
  multiSiteShiftReportSchema,
  operationalStatusEnum,
  productionMonthlyTargetsSchema,
  truckTallySchema,
} from './schemas/multi-site-production.schema';
export {
  offlineMutationBatchSchema,
  offlineMutationHlcSchema,
  offlineSmrMutationSchema,
} from './schemas/offline-mutations.schema';
export {
  type AssistDataChannelMessage,
  assistDataChannelMessageSchema,
  type ClaimRemoteSupportSessionInput,
  type ClientDiagnostics,
  type CreateRemoteSupportDeviceInput,
  type CreateRemoteSupportSessionInput,
  claimRemoteSupportSessionSchema,
  clientDiagnosticsSchema,
  createRemoteSupportDeviceSchema,
  createRemoteSupportSessionSchema,
  type EndRemoteSupportSessionInput,
  endRemoteSupportSessionSchema,
  type IceServerConfig,
  type IceServersRequestInput,
  type IceServersResponse,
  type InitiateTier2ConsentSessionInput,
  iceServerConfigSchema,
  iceServersRequestSchema,
  iceServersResponseSchema,
  initiateTier2ConsentSessionSchema,
  type LaunchTier2DesktopInput,
  launchTier2DesktopSchema,
  type ProtocolOptions,
  protocolOptionsSchema,
  type RemoteSupportAuditEventType,
  type RemoteSupportDeviceClass,
  type RemoteSupportProtocol,
  type RemoteSupportSessionStatus,
  type RemoteSupportTier,
  type RespondRemoteSupportConsentInput,
  remoteSupportAuditEventTypeSchema,
  remoteSupportCodeSchema,
  remoteSupportDeviceClassSchema,
  remoteSupportProtocolSchema,
  remoteSupportSessionStatusSchema,
  remoteSupportTierSchema,
  respondRemoteSupportConsentSchema,
  type Tier2LaunchResponse,
  type ToggleCobrowseInput,
  tier2LaunchResponseSchema,
  toggleCobrowseSchema,
  type WebRtcSignalEnvelope,
  webrtcSignalEnvelopeSchema,
} from './schemas/remote-support.schema';
export {
  scannerBadgeSchema,
  scannerBatchPayloadSchema,
  scannerPayloadSchema,
} from './schemas/scanner.schema';
export {
  lockAndSignShiftSchema,
  machinePerformanceSchema,
  shiftBreakdownSummarySchema,
  shiftTireEventSchema,
  unifiedShiftReportSchema,
} from './schemas/shift-compilation.schema';
export { syncPlaybackSchema } from './schemas/sync.schema';
export { telemetryPushSchema, tkphAlertSchema } from './schemas/telemetry.schema';
export {
  createTireSchema,
  logTireInspectionSchema,
  replaceTireSchema,
  tireConditionSchema,
  tireInspectionSchema,
  tirePositionSchema,
  tireSchema,
  tireStatusSchema,
} from './schemas/tire-management.schema';
export {
  createWebhookSchema,
  updateWebhookSchema,
  WEBHOOK_EVENT_TYPES,
  type WebhookEventType,
  webhookEventTypeSchema,
} from './schemas/webhook.schema';

// ---------------------------------------------------------------------------
// Derived types (inferred from schemas)
// ---------------------------------------------------------------------------

export * from './agent-governance';
export * from './codemod';
export * from './control-room';
export * from './schemas/_registry';
export * from './schemas/audit-log.schema';
export * from './schemas/cloudflare.schema';
export * from './schemas/combobox.schema';
export type {
  ComplianceAuditRun,
  CreateComplianceAuditRunInput,
} from './schemas/compliance-audit.schema';
export type { HealthCheckResponse, ShiftCloseoutInput } from './schemas/control-room.schema';
export * from './schemas/domain-events.schema';
export type { DrillOperationInput, DrillTelemetryIngestInput } from './schemas/drill.schema';
export type {
  DepartmentAccessLevel,
  EmployeeDepartmentAccess,
} from './schemas/employee-department-access.schema';
export type {
  EmployeeSiteAccess,
  SitePermissionsMap,
} from './schemas/employee-site-access.schema';
export * from './schemas/feature-flags.schema';
export type {
  Equipment,
  EquipmentStatus,
  Fleet,
  FleetCategory,
  FleetStatus,
} from './schemas/fleet-equipment.schema';
export type {
  CreateCatalogEntry,
  InstallationScope,
  InstallationStatus,
  InstallIntegration,
  IntegrationAuditLogRecord,
  IntegrationAuthType,
  IntegrationCatalog,
  IntegrationConfig,
  IntegrationCredentialRecord,
  IntegrationInstallationRecord,
  IntegrationKind,
  IntegrationManifest,
  IntegrationRole,
  IntegrationRules,
  IntegrationShiftWindow,
  IntegrationToolCall,
  IntegrationToolDescriptor,
  IntegrationTriggerOperator,
  TestIntegrationTool,
  ToolRiskClass,
  UpdateInstallation,
} from './schemas/integration.schema';
export {
  type AnomalySeverity,
  anomalySeveritySchema,
  type FailureModeCategory,
  type ForecastPoint,
  failureModeCategorySchema,
  forecastPointSchema,
  type GroundedCopilotResponse,
  groundedCopilotResponseSchema,
  type MaintenanceRiskLevel,
  maintenanceRiskLevelSchema,
  type PredictiveMaintenancePrediction,
  type ProductionForecastResult,
  predictiveMaintenancePredictionSchema,
  productionForecastResultSchema,
  type ShiftHandoverBrief,
  shiftHandoverBriefSchema,
  type TelemetryAnomalyAlert,
  type TelemetryMetricName,
  telemetryAnomalyAlertSchema,
  telemetryMetricNameSchema,
} from './schemas/intelligence.schema';
export type {
  MachineCapabilities,
  MachineOperatorScanRequest,
  MachineOperatorScanResponse,
} from './schemas/machine-operator-scan.schema';
export type { MachineType } from './schemas/machine-types.schema';
export type { EmbedDashboardInput } from './schemas/metabase.schema';
export type { ProductionMonthlyTarget } from './schemas/multi-site-production.schema';
export {
  type CiPipelineEntry,
  ciPipelineEntrySchema,
  type GrafanaDashboardEntry,
  grafanaDashboardEntrySchema,
  type ObservabilityCiResponse,
  type ObservabilityServiceStatus,
  type ObservabilitySummaryResponse,
  observabilityCiResponseSchema,
  observabilityServiceStatusSchema,
  observabilitySummaryResponseSchema,
  type PrometheusMetricSample,
  prometheusMetricSampleSchema,
  type ServiceConnectionMode,
  serviceConnectionModeSchema,
} from './schemas/observability-layer.schema';
export type {
  OfflineMutationBatch,
  OfflineMutationHlc,
  OfflineSmrMutation,
} from './schemas/offline-mutations.schema';
export {
  type ContractorExpiryThresholdEvent,
  contractorExpiryThresholdEventSchema,
  type EquipmentBreakdownEscalatedEvent,
  type EquipmentBreakdownReportedEvent,
  equipmentBreakdownEscalatedEventSchema,
  equipmentBreakdownReportedEventSchema,
  type GateHeartbeatFaultEvent,
  gateHeartbeatFaultEventSchema,
  type ObservabilitySloBreachedEvent,
  OPERATIONAL_ALERT_EVENT_TYPES,
  OPERATIONAL_ALERT_SEVERITIES,
  OPERATIONAL_ALERT_SOURCES,
  OPERATIONAL_ALERT_WORKFLOW_IDS,
  type OperationalAlertDispatchResult,
  type OperationalAlertDispatchStatus,
  type OperationalAlertEvent,
  type OperationalAlertEventType,
  type OperationalAlertSeverity,
  type OperationalAlertSource,
  type OperationalAlertWorkflowId,
  observabilitySloBreachedEventSchema,
  operationalAlertDispatchStatusSchema,
  operationalAlertEventSchema,
  operationalAlertEventTypeSchema,
  operationalAlertSeveritySchema,
  operationalAlertSourceSchema,
  operationalAlertWorkflowIdSchema,
  type ScadaTelemetryAnomalyEvent,
  scadaTelemetryAnomalyEventSchema,
  type VisitorAutoExitCompletedEvent,
  visitorAutoExitCompletedEventSchema,
} from './schemas/operational-alerts.schema';
export * from './schemas/quality-intelligence.schema';
export * from './schemas/result.schema';
export * from './schemas/scada-telemetry.schema';
export * from './schemas/search.schema';
export * from './schemas/spatial-telemetry.schema';
export * from './schemas/system-health.schema';
export * from './schemas/system-log.schema';
export * from './schemas/vibemon.schema';
export {
  type VibemonAgent,
  type VibemonEventType,
  type VibemonHealthDetails,
  type VibemonHealthResponse,
  type VibemonHealthStatus,
  type VibemonHookEvent,
  type VibemonKeyMode,
  type VibemonTodoPriority,
  type VibemonTodoStatus,
  vibemonAgentSchema,
  vibemonEventTypeSchema,
  vibemonHealthDetailsSchema,
  vibemonHealthResponseSchema,
  vibemonHealthStatusSchema,
  vibemonHookEventSchema,
  vibemonKeyModeSchema,
  vibemonTodoPrioritySchema,
  vibemonTodoStatusSchema,
} from './schemas/vibemon.schema';
export * from './schemas/whatsapp.schema';
export type { EmployeeProfileUpdateInput, PrintRequestInput } from './types/access-card.types';
export type {
  AdminDataDeleteInput,
  AdminDataQueryInput,
  AdminDataUpdateInput,
} from './types/admin.types';
export type {
  AiChatInput,
  AiHandoffInput,
  AiPredictInput,
  AiSafetyInput,
  ComplianceResult,
  RiskAssessment,
} from './types/ai.types';
export type { DateMonthString, DateString, NonEmptyString, Uuid } from './types/common.types';
export type {
  ControlRoomChecklistInput,
  ControlRoomChecklistItem,
  ControlRoomShiftReportInput,
  ShiftCompletenessInput,
} from './types/control-room.types';
export type { ExportQueryInput } from './types/export.types';
export type {
  BookOutInput,
  CreateBreakdownInput,
  DailyLogFormValues,
  DirectCheckoutInput,
  DozerRollFormValues,
  DrillingDailyLogFormValues,
  ExcavatorActivityMaterialType,
  MonthlyReportInput,
  ProductionDailyLogFormValues,
  QuickAddMineBlockInput,
  SaveExcavatorActivityInput,
  SaveHourlyLoadInput,
  SplitHourlyLoadInput,
  UpdateExcavatorAssignmentConfigInput,
  UpdateHourlyLoadExcavatorInput,
  UpdateMachineSiteInput,
} from './types/form.types';
export type {
  MachineLedgerCloseoutInput,
  MachineTimeAllocationInput,
} from './types/machine-ledger.types';
export type {
  AncillaryReportEntry,
  BreakdownReportEntry,
  BredellReportEntry,
  DozerRolloverEntry,
  ExcavatorHaul,
  FleetSmuEntry,
  MachineOperationalStatus,
  MultiSiteShiftReport,
  TruckTally,
} from './types/multi-site-production.types';
export type {
  ScannerBadgeInput,
  ScannerBatchPayloadInput,
  ScannerPayloadInput,
} from './types/scanner.types';
export type {
  LockAndSignShiftInput,
  MachinePerformance,
  ShiftBreakdownSummary,
  ShiftTireEvent,
  UnifiedShiftReport,
} from './types/shift-compilation.types';
export type { SyncPlaybackInput } from './types/sync.types';
export type { TelemetryPushInput } from './types/telemetry.types';
export type {
  CreateTireInput,
  LogTireInspectionInput,
  ReplaceTireInput,
  Tire,
  TireCondition,
  TireInspection,
  TireStatus,
} from './types/tire-management.types';
export type { CreateWebhookInput, UpdateWebhookInput } from './types/webhook.types';
export * from './ultragoal';
export * from './validate-mutation';
