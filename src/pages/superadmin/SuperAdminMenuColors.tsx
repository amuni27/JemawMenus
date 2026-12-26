import { useCallback, useEffect, useState } from 'react';
import { adminApi, type MenuColorsState } from '../../api/adminApi';
import { errorMessage } from '../../utils/errorMessage';
import AdminDialog from './AdminDialog';
import { dateTime } from './adminFormat';
import { Card, Done, Failed, PageHead, Pill, Problem, Waiting } from './AdminParts';

// AGF-S2-62: menu colors (AGF-S2-41) on or off for all restaurants. The server setting releases the feature first; until then
// the switch is locked. A change works at once, so the confirmation says what guests will see.

const onOff = (on: boolean) => (on ? 'on' : 'off');

export default function SuperAdminMenuColors() {
  const [state, setState] = useState<MenuColorsState | null>(null);
  const [loadFailed, setLoadFailed] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');

  const load = useCallback(() => adminApi.menuColors().then(({ data }) => {
    setState(data);
    return data;
  }, (err: unknown) => {
    setState(null); // an old state isn't shown as the current one
    setLoadFailed(errorMessage(err, "Couldn't load the menu colors setting."));
    return null;
  }), []);
  useEffect(() => { void load(); }, [load]);

  const turn = async (on: boolean) => {
    setBusy(true);
    try {
      const { data } = await adminApi.turnMenuColors(on, state?.rowVersion ?? null);
      setState(data);
      setDone(`Menu colors are now ${onOff(data.enabled)}.`);
    } catch (err) {
      const now = await load(); // the answer may have been lost, or another admin was first
      const conflict = (err as { response?: { status?: number } }).response?.status === 409;
      if (now?.released && now.enabled === on) setDone(`Menu colors are now ${onOff(on)}.`);
      else if (now && conflict && now.released) setError(`Another admin changed this setting. Menu colors are ${onOff(now.enabled)}. Check below and try again if needed.`);
      else if (now) setError(errorMessage(err, `Couldn't turn menu colors ${onOff(on)}.`));
    } finally {
      setConfirming(false);
      setBusy(false);
    }
  };
  const ask = () => {
    setError('');
    setDone('');
    setConfirming(true);
  };

  const n = state?.restaurantsWithColors ?? 0;
  return (
    <div className="sa-stack">
      <PageHead title="Menu colors" lead="Owners can choose one of six approved color sets for their menus." />
      {error && <Problem>{error}</Problem>}
      {done && <Done>{done}</Done>}
      {!state ? (
        <section className="sa-card">{loadFailed ? <Failed text={loadFailed} onRetry={() => { setLoadFailed(''); void load(); }} /> : <Waiting />}</section>
      ) : (
        <Card title="For all restaurants">
          <p><Pill tone={state.released && state.enabled ? 'good' : 'none'}>{!state.released ? 'Not released' : state.enabled ? 'On' : 'Off'}</Pill></p>
          <p className="sa-quiet">
            {!state.released ? "Menu colors aren't released on this server, so every menu uses Agafari Classic. Whoever manages the server releases them first; then you can turn them on here."
              : state.enabled ? 'Owners choose their colors in the menu preview, and guests see what they publish.'
                : 'Every menu uses Agafari Classic, and owners see no color choice.'}
          </p>
          <dl className="sa-facts sa-gap">
            <div><dt>Restaurants with their own colors</dt><dd>{n.toLocaleString('en-US')}</dd></div>
            <div><dt>Last change</dt><dd>{state.changedAt ? `${dateTime(state.changedAt)} by ${state.changedBy}` : 'Never changed'}</dd></div>
          </dl>
          {state.released && <button type="button" className={state.enabled ? 'sa-btn' : 'sa-btn sa-primary'} onClick={ask}>Turn {onOff(!state.enabled)}</button>}
        </Card>
      )}
      {confirming && state && (
        <AdminDialog title={`Turn ${onOff(!state.enabled)} menu colors?`} action={`Turn ${onOff(!state.enabled)}`} busyText="Saving…" busy={busy} onConfirm={() => void turn(!state.enabled)} onClose={() => setConfirming(false)}>
          {state.enabled ? (
            <>
              <p>All menus return to Agafari Classic right away, and owners can't choose colors.</p>
              {n > 0 && <p>{n === 1 ? '1 restaurant has its own colors. The choice is kept and returns' : `${n.toLocaleString('en-US')} restaurants have their own colors. Their choices are kept and return`} when you turn this on again.</p>}
            </>
          ) : (
            <>
              <p>Owners of all restaurants can then choose and publish colors for their menus.</p>
              <p>{n === 0 ? 'No restaurant has its own colors yet, so no menu changes now.' : n === 1 ? '1 restaurant has its own colors saved. Its guests see them right away.' : `${n.toLocaleString('en-US')} restaurants have their own colors saved. Their guests see them right away.`}</p>
            </>
          )}
        </AdminDialog>
      )}
    </div>
  );
}
