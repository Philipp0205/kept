/** Account → Labels (#389): the account's own sheet templates and printer profiles, a sub-tab
 * each (`show`), on the list standard: search, filters, grouping, sort and pages in the URL. */
import { Trans } from '@lingui/react/macro';
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import * as z from 'zod/mini';
import { ChevronStartIcon } from '@/components/icons';
import { LabelSetup, type LabelSetupTab } from '@/components/labels/label-setup';
import { parsePrintReturn } from '@/components/labels/print-return';
import { LoadingRows } from '@/components/page';
import { useRequestedAccountScope } from '@/components/registries/api';
import { listSearch } from '@/lib/url-state';

export const Route = createFileRoute('/_app/settings/account/labels')({
  validateSearch: listSearch(['content', 'page', 'corrected'], {
    show: z.optional(z.enum(['sheets', 'printers'])),
    from: z.optional(z.string()),
  }),
  component: LabelsTab,
});

function LabelsTab() {
  const scope = useRequestedAccountScope();
  const search = Route.useSearch() as { show?: LabelSetupTab; from?: string };
  const navigate = useNavigate();
  if (scope.isPending || !scope.accountId) return <LoadingRows rows={3} />;
  const back = parsePrintReturn(search.from);
  return (
    <div className="grid gap-4">
      {back ? (
        <Link
          to="/labels"
          search={back}
          className="inline-flex min-h-11 items-center gap-1 justify-self-start rounded-md pe-2 text-small font-semibold text-ink-2 outline-none hover:text-ink focus-visible:outline-2 focus-visible:outline-info"
        >
          <ChevronStartIcon className="size-4" />
          <Trans>Print labels</Trans>
        </Link>
      ) : null}
      <LabelSetup
        key={scope.accountId}
        scope={scope}
        show={search.show ?? 'sheets'}
        onShow={(next) =>
          // Each sub-tab's list state is its own: switching keeps only the account.
          void navigate({
            to: '.',
            search: ((prev: Record<string, unknown>) => ({
              ...(prev.account ? { account: prev.account } : {}),
              ...(back && prev.from ? { from: prev.from } : {}),
              ...(next === 'printers' ? { show: 'printers' } : {}),
            })) as never,
          })
        }
      />
    </div>
  );
}
