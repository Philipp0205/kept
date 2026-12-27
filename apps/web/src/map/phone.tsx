/**
 * The map's own chrome on a phone (map-view.tsx, below the app's phone line, `WIDE`): what doesn't
 * fit the one bar along the top goes in a sheet behind "More", and tips and notices are a line that
 * can be put away, so the map stays in view. A wide map draws the same controls over itself.
 */
import { Trans, useLingui } from '@lingui/react/macro';
import type { ReactNode } from 'react';
import type { MapAttentionKind } from '@/api/map/types';
import { XIcon } from '@/components/icons';
import { Sheet } from '@/components/things/sheet';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';

/** Out to the four corners: the map over the whole screen again. */
export const FullScreenIcon = () => (
  <svg
    viewBox="0 0 24 24"
    width="20"
    height="20"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
  </svg>
);

/** A tip or a notice over the map, put away with its ×. */
export function PhoneNote({
  className = '',
  onDismiss,
  children,
}: {
  className?: string;
  onDismiss: () => void;
  children: ReactNode;
}) {
  const { t } = useLingui();
  return (
    <div className={`kmap-note ${className}`} data-map-obstacle>
      <div className="min-w-0 flex-1">{children}</div>
      <button type="button" aria-label={t`Dismiss`} onClick={onDismiss}>
        <XIcon className="size-4" />
      </button>
    </div>
  );
}

export type PhoneAction = {
  id: string;
  label: ReactNode;
  onPress: () => void;
  isDisabled?: boolean;
  /** Under the button: why it can't be used now. */
  note?: ReactNode;
};

/** "More": Arrange's other tools, then what the map shows. Tapping a tool closes the sheet. */
export function PhoneMore({
  isOpen,
  onOpenChange,
  actions,
  children,
  pins,
  pinWords,
  onPin,
  detailed,
  onDetailed,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  actions: readonly PhoneAction[];
  /** Between the tools and the switches: how Arrange works, things to put in place. */
  children?: ReactNode;
  pins: Record<MapAttentionKind, boolean>;
  pinWords: Record<MapAttentionKind, string>;
  onPin: (kind: MapAttentionKind, on: boolean) => void;
  detailed: boolean;
  onDetailed: (on: boolean) => void;
}) {
  const { t } = useLingui();
  return (
    <Sheet isOpen={isOpen} onOpenChange={onOpenChange} title={t`More`}>
      {({ close }) => (
        <>
          {actions.length ? (
            <div className="grid gap-2">
              {actions.map((a) => (
                <div key={a.id} className="grid gap-1">
                  <Button
                    variant="secondary"
                    isDisabled={a.isDisabled ?? false}
                    {...(a.note ? { 'aria-describedby': `kmap-more-${a.id}` } : {})}
                    onPress={() => {
                      close();
                      a.onPress();
                    }}
                  >
                    {a.label}
                  </Button>
                  {a.note ? <div id={`kmap-more-${a.id}`}>{a.note}</div> : null}
                </div>
              ))}
            </div>
          ) : null}
          {children}
          <fieldset className="m-0 grid min-w-0 border-0 p-0" aria-label={t`Pins`}>
            {(['low', 'lent', 'due'] as const).map((k) => (
              <Switch key={k} isSelected={pins[k]} onChange={(on) => onPin(k, on)}>
                <span className={`kmap-dot ${k}`} aria-hidden="true" />
                {pinWords[k]}
              </Switch>
            ))}
          </fieldset>
          <Switch isSelected={detailed} onChange={onDetailed}>
            <Trans>Detailed models</Trans>
          </Switch>
        </>
      )}
    </Sheet>
  );
}
