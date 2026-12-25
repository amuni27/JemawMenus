import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { adminApi, type AdInput, type AgafariAd } from '../../api/adminApi';
import { errorMessage } from '../../utils/errorMessage';
import AdminDialog from './AdminDialog';
import AdResults from './AdResults';
import { AdminTable, Empty, Failed, Field, PageHead, Pill, Problem, Schedule, Waiting } from './AdminParts';

// AGF E4-M7: the Agafari ad inventory (E4-Q5 minimum policy). Schedules are entered as exact date and time in an explicitly
// chosen time zone and stored as UTC instants (D-M7-1): a time that occurs twice needs an offset, and an edit keeps the
// stored local time and offset so saving unchanged keeps the exact instant. "Served impressions" count deliveries with a
// guest menu, not confirmed visibility (C5). Ads are archived, never deleted. AGF-S2-51: one ad's results above the list.

const STATUS: Record<AgafariAd['status'], string> = { ACTIVE: 'Active', PAUSED: 'Paused', ARCHIVED: 'Archived' };
const SERVED_HELP = "Counted when the ad is delivered with a menu; this doesn't confirm the ad was seen on screen.";
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
const OFFSETS = /\(([+-]\d{2}:\d{2}) or ([+-]\d{2}:\d{2})\)/;

type Form = AdInput & { id?: string; rowVersion?: number; imageUrl?: string };
type Errors = Record<string, string>;
const empty = (): Form => ({ title: '', body: '', titleAm: '', bodyAm: '', linkUrl: 'https://', timeZone: browserZone(), startLocal: '', endLocal: '' });
const fromAd = (a: AgafariAd): Form => ({ id: a.id, title: a.title, body: a.body, titleAm: a.titleAm ?? '', bodyAm: a.bodyAm ?? '', linkUrl: a.linkUrl,
  timeZone: a.scheduleTimeZone, startLocal: a.startLocal, startOffset: a.startOffset, endLocal: a.endLocal ?? '', endOffset: a.endOffset,
  rowVersion: a.rowVersion, imageUrl: a.imageUrl });

function fieldErrors(err: unknown): Errors {
  const list = (err as { response?: { data?: { fieldErrors?: { field: string; message: string }[] } } })?.response?.data?.fieldErrors ?? [];
  return Object.fromEntries(list.map((f) => [f.field, f.message]));
}

export default function SuperAdminAds() {
  const [list, setList] = useState<AgafariAd[] | null>(null);
  const [chosen, setChosen] = useState<string | null>(null); // the ad whose results are shown; at first the active one
  const [form, setForm] = useState<Form | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [archiving, setArchiving] = useState<AgafariAd | null>(null);
  const [image, setImage] = useState<File | null>(null);
  const [imageAlt, setImageAlt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(''); // shown in the open dialog, or above the list
  const [loadError, setLoadError] = useState('');

  const load = useCallback(() => adminApi.ads().then((res) => { setList(res.data); setLoadError(''); },
    (err: unknown) => { setList(null); setLoadError(errorMessage(err, "Couldn't load the ads.")); }), []);
  useEffect(() => { void load(); }, [load]);

  const zones = useMemo(() => {
    const all = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? [];
    return Array.from(new Set(['UTC', ...all, ...(form ? [form.timeZone] : [])]));
  }, [form]);

  const set = (patch: Partial<Form>) => setForm((f) => (f ? { ...f, ...patch } : f));
  const open = (f: Form) => { setForm(f); setErrors({}); setImage(null); setImageAlt(''); setError(''); };

  const save = async () => {
    if (!form) return;
    setBusy(true);
    setErrors({});
    setError('');
    const input: AdInput = { title: form.title, body: form.body, titleAm: form.titleAm || undefined, bodyAm: form.bodyAm || undefined, linkUrl: form.linkUrl,
      timeZone: form.timeZone, startLocal: form.startLocal, endLocal: form.endLocal || undefined, startOffset: form.startOffset || undefined,
      endOffset: form.endLocal ? form.endOffset || undefined : undefined, ...(form.id ? { rowVersion: form.rowVersion } : {}) };
    try {
      if (form.id) await adminApi.updateAd(form.id, input); else await adminApi.createAd(input);
      setForm(null);
      await load();
    } catch (err) {
      const fields = fieldErrors(err);
      setErrors(fields);
      if (Object.keys(fields).length === 0) setError(errorMessage(err, "Couldn't save the ad."));
    } finally {
      setBusy(false);
    }
  };

  const act = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err, "Couldn't save the change."));
    } finally {
      setArchiving(null);
      setBusy(false);
      await load();
    }
  };

  const uploadImage = async () => {
    if (!form?.id || !image) return;
    setBusy(true);
    setErrors({});
    setError('');
    try {
      const presigned = (await adminApi.presignAdImage(form.id, image.type)).data;
      const put = await fetch(presigned.uploadUrl, { method: 'PUT', body: image, headers: { 'Content-Type': image.type } });
      if (!put.ok) throw new Error('upload failed');
      const saved = (await adminApi.confirmAdImage(form.id, presigned.objectKey, imageAlt, form.rowVersion ?? 0)).data;
      set({ rowVersion: saved.rowVersion, imageUrl: saved.imageUrl });
      setImage(null);
      await load();
    } catch (err) {
      const fields = fieldErrors(err);
      setErrors(fields);
      if (Object.keys(fields).length === 0) setError(errorMessage(err, "Couldn't upload the image."));
    } finally {
      setBusy(false);
    }
  };

  const removeImage = async () => {
    if (!form?.id) return;
    await act(async () => {
      const saved = (await adminApi.removeAdImage(form.id!, form.rowVersion ?? 0)).data;
      set({ rowVersion: saved.rowVersion, imageUrl: undefined });
    });
  };

  const offsetChoice = (field: 'startLocal' | 'endLocal') => errors[field]?.match(OFFSETS);

  const shown = list?.find((a) => a.id === chosen) ?? list?.find((a) => a.status === 'ACTIVE') ?? list?.[0];

  const button = (a: AgafariAd, text: string, onClick: () => void) => <button type="button" className="sa-btn" aria-label={`${text} ${a.title}`} onClick={onClick} disabled={busy}>{text}</button>;
  return (
    <div className="sa-stack">
      <PageHead title="Agafari ads" lead="Shown only on Model 2 restaurants' guest menus, one at a time, when ads are enabled.">
        <button type="button" className="sa-btn sa-primary" onClick={() => open(empty())}><Plus aria-hidden="true" />New ad</button>
      </PageHead>
      {shown && <AdResults key={shown.id} ad={shown} />}
      <section className="sa-card" aria-label="All ads">
        <h2>All ads</h2>
        {error && !form && <Problem>{error}</Problem>}
        {loadError ? <Failed text={loadError} onRetry={() => { setLoadError(''); void load(); }} /> : !list ? <Waiting /> : list.length === 0 ? <Empty>No ads yet.</Empty> : (
          <>
            <AdminTable label="Agafari ads" look="wide" cols={['Ad', 'Status', 'Schedule', 'Served impressions', '']} rows={list.map((a) => ({ id: a.id, on: a.id === shown?.id, cells: [
              <>{a.title}<p className="sa-sub">{a.linkUrl}</p></>, <Pill tone={a.status === 'ACTIVE' ? 'good' : 'none'}>{STATUS[a.status]}</Pill>, <Schedule ad={a} />, a.servedImpressions,
              <div className="sa-do-row">
                <button type="button" className="sa-btn" aria-label={`Results of ${a.title}`} aria-pressed={a.id === shown?.id} onClick={() => setChosen(a.id)}>Results</button>
                {a.status !== 'ARCHIVED' && (
                  <>
                    {button(a, 'Edit', () => open(fromAd(a)))}
                    {a.status === 'ACTIVE' ? button(a, 'Pause', () => void act(() => adminApi.pauseAd(a.id, a.rowVersion))) : button(a, 'Resume', () => void act(() => adminApi.resumeAd(a.id, a.rowVersion)))}
                    {button(a, 'Archive', () => setArchiving(a))}
                  </>
                )}
              </div>] }))} />
            <p className="sa-xs sa-gap">{SERVED_HELP}</p>
          </>
        )}
      </section>

      {form && (
        <AdminDialog title={form.id ? 'Edit ad' : 'New ad'} action="Save" busyText="Saving…" busy={busy} wide onConfirm={() => void save()} onClose={() => { setForm(null); setError(''); }}>
          <div className="sa-form">
            {([['title', 'Title', 60], ['body', 'Text', 200], ['titleAm', 'Title in Amharic (optional)', 60], ['bodyAm', 'Text in Amharic (optional)', 200]] as const).map(([key, label, max]) => (
              <Field key={key} label={label} error={errors[key]}>{(c) => <input {...c} value={form[key] ?? ''} maxLength={max} onChange={(e) => set({ [key]: e.target.value })} />}</Field>
            ))}
            <Field label="Link (https)" error={errors.linkUrl}>{(c) => <input {...c} value={form.linkUrl} onChange={(e) => set({ linkUrl: e.target.value })} />}</Field>
            <Field label="Time zone" error={errors.timeZone}>{(c) => (
              <select {...c} value={form.timeZone} onChange={(e) => set({ timeZone: e.target.value, startOffset: undefined, endOffset: undefined })}>{zones.map((z) => <option key={z} value={z}>{z}</option>)}</select>
            )}</Field>
            <div className="sa-pair">
              {(['start', 'end'] as const).map((which) => {
                const field = which === 'start' ? 'startLocal' : 'endLocal';
                const offsetField = which === 'start' ? 'startOffset' : 'endOffset';
                const choice = offsetChoice(field);
                return (
                  <div key={which} className="sa-form">
                    <Field label={`${which === 'start' ? 'Start' : 'End (optional)'} (${form.timeZone})`} error={errors[field]}>{(c) => (
                      <input {...c} type="datetime-local" value={form[field] ?? ''} onChange={(e) => set({ [field]: e.target.value, [offsetField]: undefined })} />
                    )}</Field>
                    {(choice || errors[offsetField]) && (
                      <Field label={which === 'start' ? 'Start offset' : 'End offset'} error={errors[offsetField]}>{(c) => (
                        <select {...c} value={form[offsetField] ?? ''} onChange={(e) => set({ [offsetField]: e.target.value || undefined })}>
                          <option value="">Choose…</option>
                          {(choice ? [choice[1], choice[2]] : []).map((o) => <option key={o} value={o}>{o}</option>)}
                        </select>
                      )}</Field>
                    )}
                  </div>
                );
              })}
            </div>
            {form.id && (
              <fieldset className="sa-choice sa-form">
                <legend>Image</legend>
                {form.imageUrl && <div className="sa-do-row"><img src={form.imageUrl} alt="" className="sa-thumb" /><button type="button" className="sa-btn" onClick={() => void removeImage()} disabled={busy}>Remove image</button></div>}
                <Field label="Image (JPEG, PNG or WebP, up to 8 MB)">{(c) => <input {...c} type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setImage(e.target.files?.[0] ?? null)} />}</Field>
                <Field label="Image description" error={errors.imageAlt}>{(c) => <input {...c} value={imageAlt} maxLength={200} onChange={(e) => setImageAlt(e.target.value)} />}</Field>
                <div><button type="button" className="sa-btn" onClick={() => void uploadImage()} disabled={busy || !image}>Upload image</button></div>
              </fieldset>
            )}
            {error && <p role="alert" className="sa-err">{error}</p>}
          </div>
        </AdminDialog>
      )}
      {archiving && (
        <AdminDialog title="Archive ad" action="Archive" busyText="Archiving…" busy={busy} onClose={() => setArchiving(null)} onConfirm={() => void act(() => adminApi.archiveAd(archiving.id, archiving.rowVersion))}>
          <p>{archiving.title}: it stops being shown and can't be changed afterwards. Its served impressions are kept.</p>
        </AdminDialog>
      )}
    </div>
  );
}
