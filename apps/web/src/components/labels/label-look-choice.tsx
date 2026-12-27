/** "What the label shows" (label-look.ts): everything, the QR code alone, or nothing. */
import { useLingui } from '@lingui/react/macro';
import { ChoiceCards } from '@/components/ui/segmented';
import { type LabelLook, setLabelLook, useLabelLook } from './label-look';

export function LabelLookChoice({ className }: { className?: string }) {
  const { t } = useLingui();
  return (
    <ChoiceCards<LabelLook>
      label={t`What the label shows`}
      value={useLabelLook()}
      onChange={setLabelLook}
      className={className ?? ''}
      options={[
        {
          id: 'standard',
          title: t`Everything`,
          body: t`QR code, short ID, name and place, as usual.`,
        },
        {
          id: 'qr',
          title: t`QR code and writing space`,
          body: t`Only the QR code; the rest stays free for handwriting.`,
        },
        {
          id: 'blank',
          title: t`Blank`,
          body: t`Nothing printed: empty labels to fill in by hand.`,
        },
      ]}
    />
  );
}
