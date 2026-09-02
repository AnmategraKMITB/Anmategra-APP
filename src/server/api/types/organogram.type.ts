// PROTOTYPE (throwaway) — types for the organogram editor prototype.
import { z } from 'zod';
import {
  ORGANOGRAM_POSITION_TYPES,
  ORGANOGRAM_UNIT_CATEGORIES,
  ORGANOGRAM_UNIT_KINDS,
} from '~/server/db/schema';

export const OrganogramKindSchema = z.enum(ORGANOGRAM_UNIT_KINDS);
export const OrganogramPositionTypeSchema = z.enum(ORGANOGRAM_POSITION_TYPES);
export const OrganogramUnitCategorySchema = z.enum(
  ORGANOGRAM_UNIT_CATEGORIES,
);

export const GetTreeInputSchema = z.object({
  lembagaId: z.string().nonempty(),
});

export const OrganogramMemberSchema = z.object({
  membershipId: z.string(),
  userId: z.string(),
  name: z.string().nullable(),
  image: z.string().nullable(),
});

export const OrganogramNodeSchema = z.object({
  id: z.string(),
  parentId: z.string().nullable(),
  name: z.string(),
  kind: OrganogramKindSchema,
  positionType: OrganogramPositionTypeSchema.nullable(),
  unitCategory: OrganogramUnitCategorySchema.nullable(),
  level: z.number(),
  sortOrder: z.number(),
  members: z.array(OrganogramMemberSchema),
});

export const GetTreeOutputSchema = z.object({
  structureId: z.string().nullable(),
  nodes: z.array(OrganogramNodeSchema),
});

export const CreateUnitInputSchema = z.object({
  lembagaId: z.string().nonempty(),
  parentId: z.string().nullable(),
  name: z.string().min(1).max(255),
  kind: OrganogramKindSchema,
  positionType: OrganogramPositionTypeSchema.nullable().optional(),
  unitCategory: OrganogramUnitCategorySchema.nullable().optional(),
});

export const MoveUnitInputSchema = z.object({
  lembagaId: z.string().nonempty(),
  unitId: z.string().nonempty(),
  newParentId: z.string().nullable(),
  newSortOrder: z.number().int().min(0),
});

export const ChangeKindInputSchema = z.object({
  lembagaId: z.string().nonempty(),
  unitId: z.string().nonempty(),
  kind: OrganogramKindSchema,
  positionType: OrganogramPositionTypeSchema.nullable().optional(),
  unitCategory: OrganogramUnitCategorySchema.nullable().optional(),
});

export const DeleteUnitInputSchema = z.object({
  lembagaId: z.string().nonempty(),
  unitId: z.string().nonempty(),
});

export const ListLembagaMembersInputSchema = z.object({
  lembagaId: z.string().nonempty(),
});

export const ListLembagaMembersOutputSchema = z.array(
  z.object({
    userId: z.string(),
    name: z.string().nullable(),
    image: z.string().nullable(),
  }),
);

export const AssignMemberInputSchema = z.object({
  lembagaId: z.string().nonempty(),
  unitId: z.string().nonempty(),
  userId: z.string().nonempty(),
});

export const UnassignMemberInputSchema = z.object({
  lembagaId: z.string().nonempty(),
  membershipId: z.string().nonempty(),
});

export type OrganogramNode = z.infer<typeof OrganogramNodeSchema>;
