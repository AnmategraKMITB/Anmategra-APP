import { z } from 'zod';

const page = z.object({
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(100).default(25),
});

export const SEVERITIES = [
  'info',
  'low',
  'medium',
  'high',
  'critical',
] as const;
export const INCIDENT_STATUSES = [
  'open',
  'triage',
  'contained',
  'closed',
] as const;

export const SecurityEventListInputSchema = page.extend({
  type: z.string().trim().max(64).optional(),
  severity: z.enum(SEVERITIES).optional(),
  ip: z.string().trim().max(64).optional(),
  actorId: z.string().trim().max(255).optional(),
  requestId: z.string().trim().max(64).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

export const SecurityIncidentListInputSchema = page.extend({
  status: z.enum(INCIDENT_STATUSES).optional(),
  severity: z.enum(SEVERITIES).optional(),
  ruleId: z.string().trim().max(16).optional(),
});

export const SecurityIncidentIdSchema = z.object({
  id: z.string().min(1).max(255),
});

export const SecurityIncidentUpdateInputSchema = z.object({
  id: z.string().min(1).max(255),
  status: z.enum(INCIDENT_STATUSES).optional(),
  assignToMe: z.boolean().optional(),
  notes: z.string().trim().max(4000).optional(),
  resolution: z.string().trim().max(4000).optional(),
  rootCause: z.string().trim().max(4000).optional(),
});
