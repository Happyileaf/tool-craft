export const HTTP_METHODS = [
  'get',
  'put',
  'post',
  'delete',
  'options',
  'head',
  'patch',
  'trace',
  'query',
] as const;

export type HttpMethod = (typeof HTTP_METHODS)[number];

export const PARAMETER_LOCATIONS = ['query', 'header', 'path', 'cookie'] as const;

export type ParameterLocation = (typeof PARAMETER_LOCATIONS)[number];

export type ChangeType =
  | 'endpoint-removed'
  | 'parameter-added-required'
  | 'parameter-became-required';

export interface ParameterDefinition {
  name: string;
  in: ParameterLocation;
  required: boolean;
  source: string;
  definition: Record<string, unknown>;
}

export interface OperationDefinition {
  path: string;
  method: HttpMethod;
  source: string;
  definition: Record<string, unknown>;
  parameters: ParameterDefinition[];
}

export interface ParsedOpenApiDocument {
  openapi: string;
  operations: OperationDefinition[];
}

export type InputSide = 'old' | 'new';

export type SideErrors = Partial<Record<InputSide, string>>;

export interface AnalysisSuccess {
  ok: true;
  report: ChangeReport;
}

export interface AnalysisFailure {
  ok: false;
  errors: SideErrors;
}

export type AnalysisOutcome = AnalysisSuccess | AnalysisFailure;

export interface BreakingChange {
  id: string;
  type: ChangeType;
  method: string;
  path: string;
  parameterName: string | null;
  parameterIn: ParameterLocation | null;
  oldRequired: boolean | null;
  newRequired: boolean | null;
  before: unknown;
  after: unknown;
  beforeSource: string | null;
  afterSource: string | null;
}

export interface ChangeSummary {
  oldEndpoints: number;
  newEndpoints: number;
  retainedEndpoints: number;
  endpointsRemoved: number;
  parametersAddedRequired: number;
  parametersBecameRequired: number;
  breakingChanges: number;
}

export interface ChangeReport {
  format: 'openapi-breaking-change-report';
  formatVersion: 1;
  openapi: {
    oldVersion: string;
    newVersion: string;
  };
  scope: {
    operations: string[];
    parameters: string[];
    note: string;
  };
  summary: ChangeSummary;
  findings: BreakingChange[];
}

export type ChangeTypeFilter = 'all' | ChangeType;
