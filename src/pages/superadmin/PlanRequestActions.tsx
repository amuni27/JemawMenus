import { useState } from 'react';
import { adminApi } from '../../api/adminApi';
import { modelName } from './adminFormat';
import AdminDialog from './AdminDialog';

// AGF E4-M4: Fulfil (records the E4-M3 manual subscription for the requested plan, no payment verified) and Decline for one
// pending plan request, each after a confirmation. A request outside the current configuration can only be declined.

type Props = {
  request: { id: string; planCode: string; rowVersion: number; outsideCurrentConfiguration: boolean };
  restaurant: string;
  configVersion: number;
  onDone: (error?: unknown) => void;
};

export default function PlanRequestActions({ request, restaurant, configVersion, onDone }: Props) {
  const [dialog, setDialog] = useState<'fulfil' | 'decline' | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    let failure: unknown;
    try {
      await action();
    } catch (err) {
      failure = err;
    }
    setBusy(false);
    setDialog(null);
    onDone(failure);
  };

  return (
    <div className="sa-do-row">
      {!request.outsideCurrentConfiguration && (
        <button type="button" className="sa-btn" aria-label={`Fulfil request from ${restaurant}`} onClick={() => setDialog('fulfil')} disabled={busy}>Fulfil</button>
      )}
      <button type="button" className="sa-btn" aria-label={`Decline request from ${restaurant}`} onClick={() => setDialog('decline')} disabled={busy}>Decline</button>
      {dialog === 'fulfil' && (
        <AdminDialog title="Fulfil plan request" action="Fulfil" busyText="Saving…" busy={busy} onClose={() => setDialog(null)}
                     onConfirm={() => run(() => adminApi.fulfilPlanRequest(request.id, configVersion, request.rowVersion))}>
          <p>Records a {modelName(request.planCode)} subscription for {restaurant}.</p>
          <p className="sa-manual">Manual record. No payment is taken or verified.</p>
        </AdminDialog>
      )}
      {dialog === 'decline' && (
        <AdminDialog title="Decline plan request" action="Decline" busyText="Declining…" busy={busy} onClose={() => setDialog(null)}
                     onConfirm={() => run(() => adminApi.declinePlanRequest(request.id, request.rowVersion))}>
          <p>Decline the {modelName(request.planCode)} request from {restaurant}? The request is kept in the history.</p>
        </AdminDialog>
      )}
    </div>
  );
}
