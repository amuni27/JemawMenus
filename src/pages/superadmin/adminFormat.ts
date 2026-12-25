// AGF-S2-52: how the redesigned portal pages write plans, dates and statuses
export const modelName = (code: string | null | undefined) => (code ? `Model ${code.slice(-1)}` : '');
/** "Dec 25, 2026, 1:44 AM", in the reader's time zone */
export const dateTime = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) : '');
export const day = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString('en-US', { dateStyle: 'medium' }) : '');
/** "ACTIVE" is shown as "Active" */
export const statusWord = (code: string) => code[0] + code.slice(1).toLowerCase();
export const statusTone = (code: string) => (code === 'ACTIVE' ? 'good' as const : code === 'TRIAL' ? 'info' as const : 'none' as const);
