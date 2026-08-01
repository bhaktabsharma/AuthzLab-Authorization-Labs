import { Router } from "express";
import { requireAuth } from "../middleware/currentUser";
import { registerLab } from "../engine/registry";
import { idorFundamentalsLabs } from "./beginner/idorFundamentals";
import { userProfileObjectsLabs } from "./beginner/userProfileObjects";
import { ordersTransactionsLabs } from "./beginner/ordersTransactions";
import { filesDocumentsLabs } from "./beginner/filesDocuments";
import { horizontalEscalationLabs } from "./intermediate/horizontalEscalation";
import { verticalEscalationLabs } from "./advanced/verticalEscalation";
import { functionLevelAuthzLabs } from "./advanced/functionLevelAuthz";
import { apiBolaLabs } from "./intermediate/apiBola";
import { httpMethodAuthzLabs } from "./advanced/httpMethodAuthz";
import { multiTenantAuthzLabs } from "./advanced/multiTenantAuthz";
import { nestedObjectAuthzLabs } from "./advanced/nestedObjectAuthz";
import { indirectReferencesLabs } from "./expert/indirectReferences";
import { batchAuthzLabs } from "./expert/batchAuthz";
import { propertyLevelAuthzLabs } from "./expert/propertyLevelAuthz";
import { graphqlAuthzLabs } from "./graphql/graphqlAuthz";
import { advancedChainedLabs } from "./pro/advancedChained";
import { realWorldScenarioLabs } from "./pro/realWorldScenarios";
import { bypassTechniquesLabs } from "./expert/bypassTechniques";

// Every lab module exports { definition, router }. This is the single place
// new categories get wired in as later phases build them.
const allLabModules = [
  ...idorFundamentalsLabs,
  ...userProfileObjectsLabs,
  ...ordersTransactionsLabs,
  ...filesDocumentsLabs,
  ...horizontalEscalationLabs,
  ...verticalEscalationLabs,
  ...functionLevelAuthzLabs,
  ...apiBolaLabs,
  ...httpMethodAuthzLabs,
  ...multiTenantAuthzLabs,
  ...nestedObjectAuthzLabs,
  ...indirectReferencesLabs,
  ...batchAuthzLabs,
  ...propertyLevelAuthzLabs,
  ...graphqlAuthzLabs,
  ...advancedChainedLabs,
  ...realWorldScenarioLabs,
  ...bypassTechniquesLabs,
];

export const labsRouter = Router();
labsRouter.use(requireAuth);

for (const mod of allLabModules) {
  registerLab(mod.definition);
  labsRouter.use(`/lab/${mod.definition.id}`, mod.router);
}

console.log(`[authzlab] ${allLabModules.length} lab(s) registered`);
