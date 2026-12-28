/**
 * "Select all" for a list that selects rows. It acts on the rows loaded and shown now, so a search
 * or filter narrows it, and reads "Select none" once they are all ticked, as the spreadsheet's does.
 */
import { Trans } from '@lingui/react/macro';
import { Button } from '@/components/ui/button';
import { NO_SELECTION, type RowSelection, selectAll } from '@/lib/selection';

export function SelectAllButton({
  order,
  ticked,
  onChange,
}: {
  /** The rows that can be ticked, in the list's order. */
  order: readonly string[];
  ticked: ReadonlySet<string>;
  onChange: (next: RowSelection) => void;
}) {
  const all = order.length > 0 && order.every((id) => ticked.has(id));
  return (
    <Button
      size="small"
      variant="secondary"
      isDisabled={order.length === 0}
      onPress={() => onChange(all ? NO_SELECTION : selectAll(order))}
    >
      {all ? <Trans>Select none</Trans> : <Trans>Select all</Trans>}
    </Button>
  );
}
