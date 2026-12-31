import { createTRPCRouter } from '~/server/api/trpc';

import { anggotaProcedures } from './anggota';
import { asosiasiProcedures } from './asosiasi';
import { bestStaffProcedures } from './best-staff';
import { profilProcedures } from './profil';
import { raporProcedures } from './rapor';

export const lembagaRouter = createTRPCRouter({
  ...profilProcedures,
  ...anggotaProcedures,
  ...asosiasiProcedures,
  ...bestStaffProcedures,
  ...raporProcedures,
});
