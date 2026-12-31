import { autofillProcedures } from './autofill';
import { closerecProcedures } from './closerec';
import { decisionProcedures } from './decisions';
import { overviewProcedures } from './overview';
import { seatProcedures } from './seats';
import { stateProcedures } from './state';
import { transferProcedures } from './transfers';
import { visibilityProcedures } from './visibility';

/** Procedure penempatan, digabung ke `oprecRouter` tanpa mengubah jalurnya. */
export const placementProcedures = {
  ...overviewProcedures,
  ...decisionProcedures,
  ...stateProcedures,
  ...autofillProcedures,
  ...seatProcedures,
  ...transferProcedures,
  ...closerecProcedures,
  ...visibilityProcedures,
};
