/**
 * The notes of a box tracked only as a box, written right in its Contents: on a phone the edit
 * form has them below everything else. It sends the notes alone, on top of the version it opened
 * with, so notes someone else wrote meanwhile are never replaced unseen.
 */
import { Trans, useLingui } from '@lingui/react/macro';
import { useState } from 'react';
import { isApiError } from '@/api/client';
import { inventoryApi } from '@/api/inventory/queries';
import { useOfferUndo } from '@/components/history/undo';
import { MarkdownField } from '@/components/markdown/markdown-field';
import { useErrorText } from '@/components/page';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { useThingCtx } from './context';
import { NOTES_MAX } from './form-model';

export function ContentsNotesEditor({ onClose }: { onClose: () => void }) {
  const { thing, refresh } = useThingCtx();
  const { t } = useLingui();
  const errorText = useErrorText();
  const offerUndo = useOfferUndo();
  // As it was when the editor opened: the page may read a newer version while someone types.
  const [base] = useState(thing);
  const [text, setText] = useState(base.notes ?? '');
  const [saving, setSaving] = useState(false);
  const max = NOTES_MAX;
  const notes = text.trim() || null;
  const tooLong = (notes?.length ?? 0) > max;

  const write = async () => {
    try {
      return await inventoryApi.updateThing(base.id, { notes }, base.rowVersion);
    } catch (e) {
      if (!(isApiError(e) && e.status === 412)) throw e;
      // Something else about the box changed (a tag, a photo): the notes still go through.
      const latest = await inventoryApi.thing(base.id);
      if (latest.notes !== base.notes) throw e;
      return inventoryApi.updateThing(base.id, { notes }, latest.rowVersion);
    }
  };
  const save = async () => {
    if (saving || tooLong) return;
    if (notes === base.notes) return onClose();
    setSaving(true);
    try {
      const { auditEvents } = await write();
      await refresh();
      onClose();
      offerUndo({ title: t`Saved` }, auditEvents);
    } catch (e) {
      // Still open, with what was typed.
      toast({ title: t`Couldn't save`, description: errorText(e), tone: 'danger' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      noValidate
      className="grid gap-3.5 rounded-[10px] border border-line bg-surface p-3.5"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <MarkdownField
        id="contents-notes"
        label={t`Notes`}
        value={text}
        onChange={setText}
        autoFocus
        {...(tooLong ? { errorMessage: t`At most ${max} characters.` } : {})}
      />
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onPress={onClose} isDisabled={saving}>
          <Trans>Cancel</Trans>
        </Button>
        <Button type="submit" isPending={saving}>
          <Trans>Save</Trans>
        </Button>
      </div>
    </form>
  );
}
