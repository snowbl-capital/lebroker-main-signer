// The web's `fetchAccounts` (`apps/web/src/hooks/accounts/useAccountsQueryList/utils.ts`), its answer checked here against
// the list's schema: this repository's own, not checked by `mirror:check`.
import { ApiPath } from "../../../enums"
import { fetchApi } from "../../../helpers/fetchApi/fetchApi"
import { accountsList } from "./schema"
import type { z } from "zod"

/** The user's accounts, as the service lists them now, under the signing wallet's own session. */
function fetchAccounts(): Promise<z.output<typeof accountsList>> {
  return fetchApi({ path: ApiPath.ACCOUNTS, schema: accountsList })
}

export { fetchAccounts }
