/**
 * A container's Contents tab. The list itself is task 25's `ContentsList` (places/contents-list),
 * the same one the Location and Place pages use, so a box lists, filters, selects and moves its
 * contents exactly like a room. Adding here opens the full create sheet with the box as the place.
 * A box tracked only as a box, with what is inside written in its notes, shows those instead,
 * and they are written here too (contents-notes.tsx).
 */
import { Trans, useLingui } from '@lingui/react/macro';
import { useState } from 'react';
import type { ThingView } from '@/api/inventory/types';
import { PlusIcon } from '@/components/icons';
import { Markdown } from '@/components/markdown/markdown';
import { EmptyState, Section } from '@/components/page';
import { ContentsList } from '@/components/places/contents-list';
import { Button } from '@/components/ui/button';
import { ContentsNotesEditor } from './contents-notes';
import { useThingCtx } from './context';
import { CreateThingSheet } from './create-sheet';

/** The notes that stand for a box's contents: nothing in it is tracked, and they say something. */
export const notesAsContents = (
  thing: Pick<ThingView, 'isContainer' | 'contentsCount' | 'notes'>,
): string | null =>
  thing.isContainer && thing.contentsCount === 0 && thing.notes?.trim() ? thing.notes : null;

export function ContentsSection({
  hideAddButton = false,
  formOpen = false,
}: {
  /** On a phone the page's quick actions have "Add a thing", so the section doesn't repeat it. */
  hideAddButton?: boolean;
  /** The thing's edit form is open: it has the notes too, so they aren't edited here as well. */
  formOpen?: boolean;
}) {
  const { thing, can } = useThingCtx();
  const { t } = useLingui();
  const [adding, setAdding] = useState(false);
  // The box whose notes are open, not just "open": Next shows another box in this same section.
  const [notesOf, setNotesOf] = useState<string | null>(null);
  const canEdit = can('things.edit');
  const canEditNotes = canEdit && !formOpen;
  const name = thing.name ?? t`Untitled`;
  const notes = notesAsContents(thing);
  // Closed for good, so it doesn't come back with older notes once the form is done.
  if (notesOf !== null && (!canEditNotes || notesOf !== thing.id)) setNotesOf(null);
  return (
    <Section
      title={<Trans>Contents</Trans>}
      action={
        canEdit && !hideAddButton ? (
          <Button size="small" onPress={() => setAdding(true)}>
            <PlusIcon className="size-4" />
            <Trans>Add a thing</Trans>
          </Button>
        ) : undefined
      }
    >
      {canEditNotes && notesOf === thing.id ? (
        <ContentsNotesEditor onClose={() => setNotesOf(null)} />
      ) : notes ? (
        // In place of the list: with nothing tracked there is nothing to search, sort or select.
        <div className="grid gap-2">
          <div className="flex min-h-5 items-center justify-between gap-2">
            <h3 className="m-0 font-semibold text-small text-ink-2">
              <Trans>What's inside</Trans>
            </h3>
            {canEditNotes ? (
              <Button variant="ghost" size="small" onPress={() => setNotesOf(thing.id)}>
                <Trans>Edit</Trans>
              </Button>
            ) : null}
          </div>
          <Markdown
            text={notes}
            className="rounded-[10px] border border-line bg-surface p-3.5 text-[15px] text-ink"
          />
        </div>
      ) : (
        <ContentsList
          parent={{ kind: 'container', id: thing.id, locationId: thing.locationId, name }}
          canEdit={canEdit}
          empty={
            <EmptyState
              title={<Trans>{name} is empty</Trans>}
              action={
                canEditNotes && thing.contentsCount === 0 ? (
                  <Button variant="secondary" size="small" onPress={() => setNotesOf(thing.id)}>
                    <Trans>Add notes</Trans>
                  </Button>
                ) : undefined
              }
            >
              {canEdit ? (
                <Trans>
                  Add what's inside, or write it in the notes if you don't track each thing.
                </Trans>
              ) : null}
            </EmptyState>
          }
        />
      )}
      {canEdit ? (
        <CreateThingSheet
          isOpen={adding}
          onClose={() => setAdding(false)}
          locationId={thing.locationId}
          target={{ containerId: thing.id }}
          openAfter={false}
        />
      ) : null}
    </Section>
  );
}
