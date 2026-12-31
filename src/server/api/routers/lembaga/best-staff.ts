/** Best staff lembaga dan kegiatan, termasuk historinya. */
import { TRPCError } from '@trpc/server';
import { and, desc, eq, gte, lte } from 'drizzle-orm';
import { lembagaScopedProcedure, protectedProcedure } from '~/server/api/trpc';
import {
  bestStaffKegiatan,
  bestStaffLembaga,
  events,
  lembaga,
  mahasiswa,
  users,
} from '~/server/db/schema';

import {
  ChooseBestStaffKegiatanInputSchema,
  ChooseBestStaffKegiatanOutputSchema,
  ChooseBestStaffLembagaInputSchema,
  ChooseBestStaffLembagaOutputSchema,
  DeleteBestStaffPeriodeInputSchema,
  DeleteBestStaffPeriodeOutputSchema,
  GetAllHistoryBestStaffKegiatanInputSchema,
  GetAllHistoryBestStaffKegiatanOutputSchema,
  GetAllHistoryBestStaffLembagaInputSchema,
  GetAllHistoryBestStaffLembagaOutputSchema,
  GetAllHistoryBestStaffMahasiswaInputSchema,
  GetAllHistoryBestStaffMahasiswaOutputSchema,
  GetBestStaffLembagaOptionsInputSchema,
  GetBestStaffLembagaOptionsOutputSchema,
  GetBestStaffOptionsInputSchema,
  GetBestStaffOptionsOutputSchema,
  GetLatestBestStaffKegiatanInputSchema,
  GetLatestBestStaffKegiatanOutputSchema,
  GetLatestBestStaffLembagaInputSchema,
  GetLatestBestStaffLembagaOutputSchema,
} from '../../types/lembaga.type';
import { lembagaMembersSq, periodMembersSq } from '../organization/membership';

export const bestStaffProcedures = {
  getBestStaffOptions: lembagaScopedProcedure
    .input(GetBestStaffOptionsInputSchema)
    .output(GetBestStaffOptionsOutputSchema)
    .query(async ({ ctx, input }) => {
      const orgId = await ctx.db.query.events.findFirst({
        where: eq(events.id, input.event_id),
        columns: { org_id: true },
      });

      if (!orgId) {
        throw new TRPCError({ code: 'NOT_FOUND', message: 'Event not found' });
      }

      if (orgId.org_id !== ctx.lembagaId) {
        throw new TRPCError({ code: 'FORBIDDEN' });
      }

      const members = periodMembersSq(ctx.db, input.event_id);
      const staffOptions = await ctx.db
        .select({
          user_id: users.id,
          name: users.name,
        })
        .from(members)
        .innerJoin(users, eq(members.userId, users.id))
        .where(eq(members.division, input.division));

      return {
        staff_options: staffOptions.map((staff) => ({
          user_id: staff.user_id,
          name: staff.name ?? 'Tidak Diketahui',
        })),
      };
    }),

  chooseBestStaffKegiatan: lembagaScopedProcedure
    .input(ChooseBestStaffKegiatanInputSchema)
    .output(ChooseBestStaffKegiatanOutputSchema)
    .mutation(async ({ ctx, input }) => {
      // Verify that the event belongs to the lembaga
      const eventOrg = await ctx.db.query.events.findFirst({
        where: eq(events.id, input.event_id),
        columns: { org_id: true },
      });

      if (ctx.lembagaId !== eventOrg?.org_id) {
        throw new TRPCError({ code: 'FORBIDDEN' });
      }

      // Verify the start date and end date is valid
      if (new Date(input.start_date) > new Date(input.end_date)) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: 'Start date tidak boleh lebih besar dari end date',
        });
      }

      await ctx.db
        .delete(bestStaffKegiatan)
        .where(
          and(
            eq(bestStaffKegiatan.eventId, input.event_id),
            lte(bestStaffKegiatan.startDate, new Date(input.end_date)),
            gte(bestStaffKegiatan.endDate, new Date(input.start_date)),
          ),
        );

      // insert to tabel bestStaffKegiatan
      await ctx.db.insert(bestStaffKegiatan).values(
        input.best_staff_list.map((staff) => ({
          id: crypto.randomUUID(),
          eventId: input.event_id,
          mahasiswaId: staff.user_id,
          division: staff.division,
          startDate: new Date(input.start_date),
          endDate: new Date(input.end_date),
        })),
      );

      return {
        success: true,
      };
    }),

  getBestStaffLembagaOptions: lembagaScopedProcedure
    .input(GetBestStaffLembagaOptionsInputSchema)
    .output(GetBestStaffLembagaOptionsOutputSchema)
    .query(async ({ ctx, input }) => {
      const members = await lembagaMembersSq(ctx.db, ctx.lembagaId);
      const staffOptions = await ctx.db
        .select({
          user_id: users.id,
          name: users.name,
        })
        .from(members)
        .innerJoin(users, eq(members.userId, users.id))
        .where(eq(members.division, input.division));

      return {
        staff_options: staffOptions.map((staff) => ({
          user_id: staff.user_id,
          name: staff.name ?? 'Tidak Diketahui',
        })),
      };
    }),

  chooseBestStaffLembaga: lembagaScopedProcedure
    .input(ChooseBestStaffLembagaInputSchema)
    .output(ChooseBestStaffLembagaOutputSchema)
    .mutation(async ({ ctx, input }) => {
      // Verify the start date and end date is valid
      if (new Date(input.start_date) > new Date(input.end_date)) {
        throw new TRPCError({
          code: 'BAD_REQUEST',
          message: 'Start date tidak boleh lebih besar dari end date',
        });
      }

      await ctx.db
        .delete(bestStaffLembaga)
        .where(
          and(
            eq(bestStaffLembaga.lembagaId, ctx.lembagaId),
            lte(bestStaffLembaga.startDate, new Date(input.end_date)),
            gte(bestStaffLembaga.endDate, new Date(input.start_date)),
          ),
        );

      // insert to tabel bestStaffKegiatan
      await ctx.db.insert(bestStaffLembaga).values(
        input.best_staff_list.map((staff) => ({
          id: crypto.randomUUID(),
          lembagaId: ctx.lembagaId,
          mahasiswaId: staff.user_id,
          division: staff.division,
          startDate: new Date(input.start_date),
          endDate: new Date(input.end_date),
        })),
      );

      return {
        success: true,
      };
    }),

  getLatestBestStaffKegiatan: protectedProcedure
    .input(GetLatestBestStaffKegiatanInputSchema)
    .output(GetLatestBestStaffKegiatanOutputSchema)
    .query(async ({ ctx, input }) => {
      const latestRecord = await ctx.db.query.bestStaffKegiatan.findFirst({
        where: eq(bestStaffKegiatan.eventId, input.event_id),
        orderBy: (bs, { desc }) => [desc(bs.startDate)],
      });

      if (!latestRecord) {
        throw new TRPCError({ code: 'NOT_FOUND' });
      }

      const staffList = await ctx.db
        .select({
          user_id: users.id,
          name: users.name,
          image: users.image,
          nim: mahasiswa.nim,
          jurusan: mahasiswa.jurusan,
          division: bestStaffKegiatan.division,
        })
        .from(bestStaffKegiatan)
        .innerJoin(
          mahasiswa,
          eq(bestStaffKegiatan.mahasiswaId, mahasiswa.userId),
        )
        .innerJoin(users, eq(mahasiswa.userId, users.id))
        .where(
          and(
            eq(bestStaffKegiatan.eventId, input.event_id),
            eq(bestStaffKegiatan.startDate, latestRecord.startDate),
            eq(bestStaffKegiatan.endDate, latestRecord.endDate),
          ),
        );

      return {
        start_date: latestRecord.startDate.toISOString(),
        end_date: latestRecord.endDate.toISOString(),
        best_staff_list: staffList.map((staff) => ({
          user_id: staff.user_id,
          name: staff.name ?? 'Tidak Diketahui',
          image: staff.image,
          nim: staff.nim ? staff.nim.toString() : '-',
          jurusan: staff.jurusan ?? 'Tidak Diketahui',
          division: staff.division ?? '',
        })),
      };
    }),

  getLatestBestStaffLembaga: protectedProcedure
    .input(GetLatestBestStaffLembagaInputSchema)
    .output(GetLatestBestStaffLembagaOutputSchema)
    .query(async ({ ctx, input }) => {
      const latestRecord = await ctx.db.query.bestStaffLembaga.findFirst({
        where: eq(bestStaffLembaga.lembagaId, input.lembaga_id),
        orderBy: (bs, { desc }) => [desc(bs.startDate)],
      });

      if (!latestRecord) {
        throw new TRPCError({ code: 'NOT_FOUND' });
      }

      const staffList = await ctx.db
        .select({
          user_id: users.id,
          name: users.name,
          image: users.image,
          nim: mahasiswa.nim,
          jurusan: mahasiswa.jurusan,
          division: bestStaffLembaga.division,
        })
        .from(bestStaffLembaga)
        .innerJoin(
          mahasiswa,
          eq(bestStaffLembaga.mahasiswaId, mahasiswa.userId),
        )
        .innerJoin(users, eq(mahasiswa.userId, users.id))
        .where(
          and(
            eq(bestStaffLembaga.lembagaId, input.lembaga_id),
            eq(bestStaffLembaga.startDate, latestRecord.startDate),
            eq(bestStaffLembaga.endDate, latestRecord.endDate),
          ),
        );

      return {
        start_date: latestRecord.startDate.toISOString(),
        end_date: latestRecord.endDate.toISOString(),
        best_staff_list: staffList.map((staff) => ({
          user_id: staff.user_id,
          name: staff.name ?? 'Tidak Diketahui',
          image: staff.image,
          nim: staff.nim ? staff.nim.toString() : '-',
          jurusan: staff.jurusan ?? 'Tidak Diketahui',
          division: staff.division ?? '',
        })),
      };
    }),

  getAllHistoryBestStaffKegiatan: protectedProcedure
    .input(GetAllHistoryBestStaffKegiatanInputSchema)
    .output(GetAllHistoryBestStaffKegiatanOutputSchema)
    .query(async ({ ctx, input }) => {
      const records = await ctx.db
        .select({
          id: bestStaffKegiatan.id,
          startDate: bestStaffKegiatan.startDate,
          endDate: bestStaffKegiatan.endDate,
          user_id: users.id,
          name: users.name,
          image: users.image,
          nim: mahasiswa.nim,
          jurusan: mahasiswa.jurusan,
          division: bestStaffKegiatan.division,
        })
        .from(bestStaffKegiatan)
        .innerJoin(
          mahasiswa,
          eq(bestStaffKegiatan.mahasiswaId, mahasiswa.userId),
        )
        .innerJoin(users, eq(mahasiswa.userId, users.id))
        .where(eq(bestStaffKegiatan.eventId, input.event_id))
        .orderBy(desc(bestStaffKegiatan.startDate));

      const grouped = new Map<
        string,
        {
          startDate: Date;
          endDate: Date;
          staffList: {
            user_id: string;
            name: string;
            image: string | null;
            nim: string;
            jurusan: string;
            division: string;
          }[];
        }
      >();

      for (const record of records) {
        const key =
          record.startDate.toISOString() + '_' + record.endDate.toISOString();

        if (!grouped.has(key)) {
          grouped.set(key, {
            startDate: record.startDate,
            endDate: record.endDate,
            staffList: [],
          });
        }

        grouped.get(key)!.staffList.push({
          user_id: record.user_id,
          name: record.name ?? 'Tidak Diketahui',
          image: record.image,
          nim: record.nim ? record.nim.toString() : '-',
          jurusan: record.jurusan ?? 'Tidak Diketahui',
          division: record.division ?? '',
        });
      }

      return {
        periode: Array.from(grouped.values()).map((group) => ({
          start_date: group.startDate.toISOString(),
          end_date: group.endDate.toISOString(),
          best_staff_list: group.staffList,
        })),
      };
    }),

  getAllHistoryBestStaffLembaga: protectedProcedure
    .input(GetAllHistoryBestStaffLembagaInputSchema)
    .output(GetAllHistoryBestStaffLembagaOutputSchema)
    .query(async ({ ctx, input }) => {
      const records = await ctx.db
        .select({
          id: bestStaffLembaga.id,
          startDate: bestStaffLembaga.startDate,
          endDate: bestStaffLembaga.endDate,
          user_id: users.id,
          name: users.name,
          image: users.image,
          nim: mahasiswa.nim,
          jurusan: mahasiswa.jurusan,
          division: bestStaffLembaga.division,
        })
        .from(bestStaffLembaga)
        .innerJoin(
          mahasiswa,
          eq(bestStaffLembaga.mahasiswaId, mahasiswa.userId),
        )
        .innerJoin(users, eq(mahasiswa.userId, users.id))
        .where(eq(bestStaffLembaga.lembagaId, input.lembaga_id))
        .orderBy(desc(bestStaffLembaga.startDate));

      const grouped = new Map<
        string,
        {
          startDate: Date;
          endDate: Date;
          staffList: {
            user_id: string;
            name: string;
            image: string | null;
            nim: string;
            jurusan: string;
            division: string;
          }[];
        }
      >();

      for (const record of records) {
        const key =
          record.startDate.toISOString() + '_' + record.endDate.toISOString();

        if (!grouped.has(key)) {
          grouped.set(key, {
            startDate: record.startDate,
            endDate: record.endDate,
            staffList: [],
          });
        }

        grouped.get(key)!.staffList.push({
          user_id: record.user_id,
          name: record.name ?? 'Tidak Diketahui',
          image: record.image,
          nim: record.nim ? record.nim.toString() : '-',
          jurusan: record.jurusan ?? 'Tidak Diketahui',
          division: record.division ?? '',
        });
      }

      return {
        periode: Array.from(grouped.values()).map((group) => ({
          start_date: group.startDate.toISOString(),
          end_date: group.endDate.toISOString(),
          best_staff_list: group.staffList,
        })),
      };
    }),

  getAllHistoryBestStaffMahasiswa: protectedProcedure
    .input(GetAllHistoryBestStaffMahasiswaInputSchema)
    .output(GetAllHistoryBestStaffMahasiswaOutputSchema)
    .query(async ({ ctx, input }) => {
      const kegiatanRecords = await ctx.db
        .select({
          event_id: events.id,
          name: events.name,
          start_date: bestStaffKegiatan.startDate,
          end_date: bestStaffKegiatan.endDate,
          division: bestStaffKegiatan.division,
        })
        .from(bestStaffKegiatan)
        .innerJoin(events, eq(bestStaffKegiatan.eventId, events.id))
        .where(eq(bestStaffKegiatan.mahasiswaId, input.mahasiswa_id))
        .orderBy(desc(bestStaffKegiatan.startDate));

      const lembagaRecords = await ctx.db
        .select({
          lembaga_id: lembaga.id,
          lembaga_name: lembaga.name,
          start_date: bestStaffLembaga.startDate,
          end_date: bestStaffLembaga.endDate,
          division: bestStaffLembaga.division,
        })
        .from(bestStaffLembaga)
        .innerJoin(lembaga, eq(bestStaffLembaga.lembagaId, lembaga.id))
        .where(eq(bestStaffLembaga.mahasiswaId, input.mahasiswa_id))
        .orderBy(desc(bestStaffLembaga.startDate));

      return {
        best_staff_kegiatan: kegiatanRecords.map((record) => ({
          event_id: record.event_id ?? '',
          name: record.name ?? '',
          start_date: record.start_date.toISOString(),
          end_date: record.end_date.toISOString(),
          division: record.division ?? '',
        })),
        best_staff_lembaga: lembagaRecords.map((record) => ({
          lembaga_id: record.lembaga_id ?? '',
          lembaga_name: record.lembaga_name ?? '',
          start_date: record.start_date.toISOString(),
          end_date: record.end_date.toISOString(),
          division: record.division ?? '',
        })),
      };
    }),

  deleteBestStaffPeriode: lembagaScopedProcedure
    .input(DeleteBestStaffPeriodeInputSchema)
    .output(DeleteBestStaffPeriodeOutputSchema)
    .mutation(async ({ ctx, input }) => {
      if (!input.event_id) {
        await ctx.db
          .delete(bestStaffLembaga)
          .where(
            and(
              eq(bestStaffLembaga.lembagaId, ctx.lembagaId),
              eq(bestStaffLembaga.startDate, new Date(input.start_date)),
              eq(bestStaffLembaga.endDate, new Date(input.end_date)),
            ),
          );
      } else {
        const event = await ctx.db.query.events.findFirst({
          where: eq(events.id, input.event_id),
        });

        if (event?.org_id !== ctx.lembagaId) {
          throw new TRPCError({ code: 'FORBIDDEN' });
        }

        await ctx.db
          .delete(bestStaffKegiatan)
          .where(
            and(
              eq(bestStaffKegiatan.eventId, input.event_id),
              eq(bestStaffKegiatan.startDate, new Date(input.start_date)),
              eq(bestStaffKegiatan.endDate, new Date(input.end_date)),
            ),
          );
      }

      return {
        success: true,
      };
    }),
};
