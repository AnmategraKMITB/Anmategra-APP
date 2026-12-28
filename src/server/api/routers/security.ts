import { TRPCError } from '@trpc/server';
import { and, count, desc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import {
  SecurityEventListInputSchema,
  SecurityIncidentIdSchema,
  SecurityIncidentListInputSchema,
  SecurityIncidentUpdateInputSchema,
} from '~/server/api/types/security.type';
import { securityEvent, securityIncident, users } from '~/server/db/schema';
import { RULES, runDetection } from '~/server/security/detection';
import { buildIncidentReport } from '~/server/security/incident-report';
import { notifyIncident } from '~/server/security/notify';

import { adminPermissionProcedure, createTRPCRouter } from '../trpc';

export const securityRouter = createTRPCRouter({
  /** Ringkasan untuk kartu di atas panel. */
  summary: adminPermissionProcedure('security.read').query(async ({ ctx }) => {
    const [open] = await ctx.db
      .select({ n: count() })
      .from(securityIncident)
      .where(sql`${securityIncident.status} <> 'closed'`);
    const bySeverity = await ctx.db
      .select({ severity: securityEvent.severity, n: count() })
      .from(securityEvent)
      .where(sql`${securityEvent.created_at} > now() - interval '24 hours'`)
      .groupBy(securityEvent.severity);
    const byType = await ctx.db
      .select({ type: securityEvent.type, n: count() })
      .from(securityEvent)
      .where(sql`${securityEvent.created_at} > now() - interval '24 hours'`)
      .groupBy(securityEvent.type)
      .orderBy(desc(count()));
    return {
      openIncidents: Number(open?.n ?? 0),
      eventsBySeverity: bySeverity.map((r) => ({
        severity: r.severity,
        n: Number(r.n),
      })),
      eventsByType: byType.map((r) => ({ type: r.type, n: Number(r.n) })),
      rules: RULES.map((r) => ({ id: r.id, name: r.name, attack: r.attack })),
    };
  }),

  eventList: adminPermissionProcedure('security.read')
    .input(SecurityEventListInputSchema)
    .query(async ({ ctx, input }) => {
      const where = and(
        input.type ? eq(securityEvent.type, input.type) : undefined,
        input.severity ? eq(securityEvent.severity, input.severity) : undefined,
        input.ip ? eq(securityEvent.ip, input.ip) : undefined,
        input.actorId ? eq(securityEvent.actorId, input.actorId) : undefined,
        input.requestId
          ? eq(securityEvent.requestId, input.requestId)
          : undefined,
        input.from ? gte(securityEvent.created_at, input.from) : undefined,
        input.to ? lte(securityEvent.created_at, input.to) : undefined,
      );
      const [rows, [total]] = await Promise.all([
        ctx.db
          .select()
          .from(securityEvent)
          .where(where)
          .orderBy(desc(securityEvent.created_at))
          .limit(input.pageSize)
          .offset((input.page - 1) * input.pageSize),
        ctx.db.select({ n: count() }).from(securityEvent).where(where),
      ]);
      return { rows, total: Number(total?.n ?? 0) };
    }),

  incidentList: adminPermissionProcedure('security.read')
    .input(SecurityIncidentListInputSchema)
    .query(async ({ ctx, input }) => {
      const where = and(
        input.status ? eq(securityIncident.status, input.status) : undefined,
        input.severity
          ? eq(securityIncident.severity, input.severity)
          : undefined,
        input.ruleId ? eq(securityIncident.ruleId, input.ruleId) : undefined,
      );
      const [rows, [total]] = await Promise.all([
        ctx.db
          .select({
            id: securityIncident.id,
            title: securityIncident.title,
            severity: securityIncident.severity,
            status: securityIncident.status,
            ruleId: securityIncident.ruleId,
            firstSeen: securityIncident.firstSeen,
            lastSeen: securityIncident.lastSeen,
            eventCount: sql<number>`jsonb_array_length(${securityIncident.relatedEvents})`,
            assigneeName: users.name,
            createdAt: securityIncident.created_at,
          })
          .from(securityIncident)
          .leftJoin(users, eq(users.id, securityIncident.assigneeId))
          .where(where)
          .orderBy(desc(securityIncident.created_at))
          .limit(input.pageSize)
          .offset((input.page - 1) * input.pageSize),
        ctx.db.select({ n: count() }).from(securityIncident).where(where),
      ]);
      return { rows, total: Number(total?.n ?? 0) };
    }),

  incidentGet: adminPermissionProcedure('security.read')
    .input(SecurityIncidentIdSchema)
    .query(async ({ ctx, input }) => {
      const [incident] = await ctx.db
        .select()
        .from(securityIncident)
        .where(eq(securityIncident.id, input.id))
        .limit(1);
      if (!incident) throw new TRPCError({ code: 'NOT_FOUND' });
      const events = incident.relatedEvents.length
        ? await ctx.db
            .select()
            .from(securityEvent)
            .where(
              inArray(securityEvent.id, incident.relatedEvents.slice(0, 200)),
            )
            .orderBy(securityEvent.created_at)
        : [];
      return { incident, events };
    }),

  incidentUpdate: adminPermissionProcedure('security.write')
    .input(SecurityIncidentUpdateInputSchema)
    .mutation(async ({ ctx, input }) => {
      const [current] = await ctx.db
        .select({
          status: securityIncident.status,
          triagedAt: securityIncident.triagedAt,
        })
        .from(securityIncident)
        .where(eq(securityIncident.id, input.id))
        .limit(1);
      if (!current) throw new TRPCError({ code: 'NOT_FOUND' });

      const patch: Partial<typeof securityIncident.$inferInsert> = {};
      if (input.notes !== undefined) patch.notes = input.notes;
      if (input.resolution !== undefined) patch.resolution = input.resolution;
      if (input.rootCause !== undefined) patch.rootCause = input.rootCause;
      if (input.assignToMe) patch.assigneeId = ctx.session.user.id;
      if (input.status !== undefined) {
        patch.status = input.status;
        if (input.status !== 'open' && !current.triagedAt)
          patch.triagedAt = new Date();
        patch.closedAt = input.status === 'closed' ? new Date() : null;
      }
      if (Object.keys(patch).length === 0) return { success: true };
      await ctx.db
        .update(securityIncident)
        .set(patch)
        .where(eq(securityIncident.id, input.id));
      return { success: true };
    }),

  /** Menjalankan deteksi sekarang (selain cron); berguna untuk latihan simulasi. */
  runDetection: adminPermissionProcedure('security.write').mutation(
    async ({ ctx }) => {
      const created = await runDetection(ctx.db);
      await Promise.all(created.map((i) => notifyIncident(i)));
      return { created: created.length };
    },
  ),

  /** Laporan insiden dalam Markdown, siap diunduh. */
  incidentReport: adminPermissionProcedure('security.read')
    .input(SecurityIncidentIdSchema)
    .query(async ({ ctx, input }) => {
      const [row] = await ctx.db
        .select({ incident: securityIncident, assigneeName: users.name })
        .from(securityIncident)
        .leftJoin(users, eq(users.id, securityIncident.assigneeId))
        .where(eq(securityIncident.id, input.id))
        .limit(1);
      if (!row) throw new TRPCError({ code: 'NOT_FOUND' });
      const events = row.incident.relatedEvents.length
        ? await ctx.db
            .select()
            .from(securityEvent)
            .where(
              inArray(
                securityEvent.id,
                row.incident.relatedEvents.slice(0, 500),
              ),
            )
        : [];
      return {
        filename: `laporan-insiden-${row.incident.id.slice(0, 8)}.md`,
        markdown: buildIncidentReport(
          { ...row.incident, assigneeName: row.assigneeName },
          events,
        ),
      };
    }),
});
