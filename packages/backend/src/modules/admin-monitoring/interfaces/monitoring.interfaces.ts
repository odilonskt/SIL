export type AiAlert = 'ok' | 'warning' | 'exceeded';
export type ServiceStatus = 'up' | 'down';

export interface AiMonitoringSummary {
  /** Mês corrente em America/Sao_Paulo, YYYY-MM. */
  month: string;
  calls: number;
  promptTokens: number;
  outputTokens: number;
  estimatedCostBrl: number;
  budgetBrl: number;
  usagePercent: number;
  alert: AiAlert;
}

export interface HealthSummary {
  version: string;
  uptimeSeconds: number;
  database: ServiceStatus;
  redis: ServiceStatus;
}
