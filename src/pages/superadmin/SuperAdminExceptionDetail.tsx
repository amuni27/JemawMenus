import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import { adminApi, type BillingExceptionHistoryItem, type BillingExceptionObligations, type BillingExceptionView } from '../../api/adminApi';
import ResolutionEvidenceFields from './ResolutionEvidenceFields';
import { EMPTY_EVIDENCE, evidencePayload, evidenceProblem, hasObligations, type EvidenceState } from './resolutionEvidence';
import { errorMessage, isNotFound } from '../../utils/errorMessage';
import AdminDialog from './AdminDialog';
import { dateTime } from './adminFormat';
import { Card, Done, Failed, Field, Pill, Problem, Waiting } from './AdminParts';
import { actionLabel, codeLabel, money, NO_RESTAURANT, RESOLUTION_LABELS, statusLabel, statusTone } from './exceptionText';

// AGF EX-F (register §91, PO F-3): one billing exception, its facts and history, and the existing audited actions. Each
// action sends the row version back; the backend decides. The escalation target is typed by the Super Admin, never
// prefilled or assigned automatically (G3-A). Nothing here charges, refunds or activates anything.
// AGF-S2-53: status, amount, deadline and restaurant with the actions come first, then the history and the other facts.

type Dialog = 'note' | 'escalate' | 'resolve' | 'replay' | null;

const CAN = {
  claim: ['OPEN'],
  note: ['AUTO_HANDLING', 'OPEN', 'IN_REVIEW', 'ESCALATED'],
  escalate: ['OPEN', 'IN_REVIEW'],
  resolve: ['OPEN', 'IN_REVIEW', 'ESCALATED'],
  replay: ['OPEN', 'IN_REVIEW', 'ESCALATED'],
};

export default function SuperAdminExceptionDetail() {
  const { id = '' } = useParams();
  const [view, setView] = useState<BillingExceptionView | null>(null);
  const [history, setHistory] = useState<BillingExceptionHistoryItem[]>([]);
  const [loadError, setLoadError] = useState('');
  const [missing, setMissing] = useState(false);
  const [actionError, setActionError] = useState('');
  const [notice, setNotice] = useState('');
  const [dialog, setDialog] = useState<Dialog>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [reason, setReason] = useState('');
  const [target, setTarget] = useState('');
  const [resolution, setResolution] = useState('');
  const [formError, setFormError] = useState('');
  const [obligations, setObligations] = useState<BillingExceptionObligations | null>(null); // AGF D-4
  const [evidence, setEvidence] = useState<EvidenceState>(EMPTY_EVIDENCE);

  const load = useCallback(() => Promise.all([adminApi.exception(id), adminApi.exceptionHistory(id)]).then(([v, h]) => {
    setView(v.data);
    setHistory(h.data);
    setLoadError('');
    setMissing(false);
  }, (err: unknown) => {
    setMissing(isNotFound(err));
    setLoadError(isNotFound(err) ? "This exception wasn't found." : errorMessage(err, "Couldn't load the exception."));
  }), [id]);

  useEffect(() => { void load(); }, [load]);

  const open = (d: Dialog) => {
    setNote('');
    setReason('');
    setTarget(''); // never prefilled (G3-A)
    setResolution('');
    setFormError('');
    setEvidence(EMPTY_EVIDENCE);
    setObligations(null);
    setDialog(d);
    if (d === 'resolve') {
      adminApi.exceptionObligations(id).then((r) => setObligations(r.data), () => setFormError("Couldn't load what this resolution must account for. Reload and try again."));
    }
  };

  const run = async (action: () => Promise<unknown>, after?: (result: unknown) => void) => {
    setBusy(true);
    setActionError('');
    setNotice('');
    try {
      const result = await action();
      after?.(result);
      setDialog(null);
      await load();
    } catch (err) {
      setDialog(null);
      setActionError(errorMessage(err, "Couldn't complete the action. Reload and try again."));
    } finally {
      setBusy(false);
    }
  };

  const back = <Link to="/super-admin/exceptions" className="sa-link">Back to exceptions</Link>;
  if (loadError) {
    return (
      <div className="sa-stack">
        <div>{back}</div>
        <section className="sa-card">{missing ? <Problem>{loadError}</Problem> : <Failed text={loadError} onRetry={() => { setLoadError(''); void load(); }} />}</section>
      </div>
    );
  }
  if (!view) return <Waiting />;

  const v = view;
  const allowed = (k: keyof typeof CAN) => CAN[k].includes(v.status) && (k !== 'replay' || !!v.providerEventId);
  const anyAction = (Object.keys(CAN) as (keyof typeof CAN)[]).some(allowed);

  const saveNote = () => {
    if (!note.trim()) return setFormError('Write a note.');
    void run(() => adminApi.addExceptionNote(v.id, v.rowVersion, note.trim()));
  };
  const escalate = () => {
    if (!reason.trim()) return setFormError('Give a reason.');
    void run(() => adminApi.escalateException(v.id, v.rowVersion, reason.trim(), target.trim() || null));
  };
  const resolve = () => {
    if (!resolution || !note.trim()) return setFormError('Choose an outcome and write a note.');
    if (hasObligations(obligations) && obligations) {
      const problem = evidenceProblem(obligations, resolution, evidence);
      if (problem) return setFormError(problem);
      return void run(() => adminApi.resolveException(v.id, v.rowVersion, resolution, note.trim(), evidencePayload(obligations, resolution, evidence)));
    }
    void run(() => adminApi.resolveException(v.id, v.rowVersion, resolution, note.trim()));
  };
  const replay = () => void run(() => adminApi.replayException(v.id, v.rowVersion),
    (res) => setNotice(`Replay result: ${(res as { data: { eventResult: string } }).data.eventResult}`));

  const code = (text: string) => <code>{text}</code>;
  const facts: [string, ReactNode][] = [
    ['Paid at', dateTime(v.paidAt) || '–'],
    ['Opened', dateTime(v.createdAt)],
    ['Claimed', dateTime(v.claimedAt) || 'Not claimed'],
    ...(v.escalatedAt ? [['Escalated', `${dateTime(v.escalatedAt)}: ${v.escalationReason}${v.escalatedTo ? ` (to ${v.escalatedTo})` : ''}`] as [string, ReactNode]] : []),
    ...(v.resolution ? [['Resolution', `${RESOLUTION_LABELS[v.resolution] ?? v.resolution}${v.resolutionNote ? `: ${v.resolutionNote}` : ''}`] as [string, ReactNode]] : []),
    ...([['Provider event', v.providerEventId], ['Failed job', v.sourceJobId], ['Payment', v.paymentId], ['Checkout', v.checkoutId], ['Refund request', v.refundRequestId]] as const)
      .flatMap(([label, value]): [string, ReactNode][] => (value ? [[label, code(value)]] : [])),
  ];
  const button = (text: string, onClick: () => void, primary = false) => <button type="button" className={primary ? 'sa-btn sa-primary' : 'sa-btn'} disabled={busy} onClick={onClick}>{text}</button>;
  const shared = { busy, onClose: () => setDialog(null) };
  const problem = formError && <p role="alert" className="sa-err">{formError}</p>;

  return (
    <div className="sa-stack">
      <div className="sa-head"><div>{back}<h1>{codeLabel(v.code)}</h1></div></div>
      {actionError && <Problem>{actionError}</Problem>}
      {notice && <Done>{notice}</Done>}

      <section className="sa-card" aria-label="Summary">
        <dl className="sa-key-facts">
          <div><dt>Status</dt><dd><Pill tone={statusTone(v.status)}>{statusLabel(v.status)}</Pill></dd></div>
          <div><dt>Amount</dt><dd>{money(v.amountMinor, v.currency)}</dd></div>
          <div><dt>Due</dt><dd>{dateTime(v.dueAt) || '–'} {v.overdue && <Pill tone="bad">Overdue</Pill>}</dd></div>
          <div><dt>Restaurant</dt><dd>{v.businessId ?? NO_RESTAURANT}</dd></div>
        </dl>
        {anyAction && (
          <section aria-label="Actions" className="sa-do-row sa-gap2">
            {allowed('claim') && button('Claim', () => void run(() => adminApi.claimException(v.id, v.rowVersion)), true)}
            {allowed('note') && button('Add note', () => open('note'))}
            {allowed('escalate') && button('Escalate', () => open('escalate'))}
            {allowed('resolve') && button('Resolve', () => open('resolve'))}
            {allowed('replay') && button('Replay', () => open('replay'))}
          </section>
        )}
      </section>

      <div className="sa-split">
        <Card title="History">
          {history.length === 0 ? <p className="sa-quiet">No history yet.</p> : (
            <ol className="sa-time">
              {history.map((h) => <li key={h.id}><b>{actionLabel(h.action)}</b><span>{dateTime(h.occurredAt)} · {h.actorLabel}</span>{h.detail && <p>{h.detail}</p>}</li>)}
            </ol>
          )}
        </Card>
        <Card title="Facts"><dl className="sa-facts sa-gap">{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></Card>
      </div>

      {dialog === 'note' && (
        <AdminDialog {...shared} title="Add a note" action="Save note" busyText="Saving…" onConfirm={saveNote}>
          <Field label="Note">{(c) => <textarea {...c} rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={400} />}</Field>
          {problem}
        </AdminDialog>
      )}
      {dialog === 'escalate' && (
        <AdminDialog {...shared} title="Escalate this exception" action="Escalate" busyText="Escalating…" onConfirm={escalate}>
          <Field label="Reason">{(c) => <textarea {...c} rows={3} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={400} />}</Field>
          <Field label="Escalate to (optional)" help="Name the person or role. Nothing is assigned automatically.">{(c) => <input {...c} value={target} onChange={(e) => setTarget(e.target.value)} maxLength={255} autoComplete="off" />}</Field>
          {problem}
        </AdminDialog>
      )}
      {dialog === 'resolve' && (
        <AdminDialog {...shared} title="Resolve this exception" action="Resolve" busyText="Resolving…" disabled={!!obligations?.refundInProgress} onConfirm={resolve}>
          <p>Resolving records what happened. It doesn't move money.</p>
          <fieldset>
            <legend>Outcome</legend>
            {(['FUNDS_HANDLED_EXTERNALLY', 'NO_ACTION_REQUIRED'] as const).map((k) => (
              <label key={k} className="sa-pick"><input type="radio" name="exception-resolution" checked={resolution === k} onChange={() => setResolution(k)} />{RESOLUTION_LABELS[k]}</label>
            ))}
          </fieldset>
          <Field label="Note">{(c) => <textarea {...c} rows={3} value={note} onChange={(e) => setNote(e.target.value)} maxLength={400} />}</Field>
          {obligations && hasObligations(obligations) && (
            <ResolutionEvidenceFields o={obligations} resolution={resolution} e={evidence} set={(k, val) => setEvidence((s) => ({ ...s, [k]: val }))} />
          )}
          {problem}
        </AdminDialog>
      )}
      {dialog === 'replay' && (
        <AdminDialog {...shared} title="Replay the payment event?" action="Replay" busyText="Replaying…" onConfirm={replay}>
          <p>Agafari checks the payment with the provider again and applies the result only if the evidence is valid. Nothing is charged or refunded.</p>
        </AdminDialog>
      )}
    </div>
  );
}
