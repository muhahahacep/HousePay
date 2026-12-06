import { ReactNode, useEffect, useRef, useState } from 'react';

type IconName = 'scan' | 'check' | 'close' | 'sparkle' | 'upload' | 'users' | 'alert' | 'bill' | 'arrow' | 'bell' | 'eye';

function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const p: Record<IconName, ReactNode> = {
    scan: <><path d="M3 7V4a1 1 0 0 1 1-1h3M17 3h3a1 1 0 0 1 1 1v3M21 17v3a1 1 0 0 1-1 1h-3M7 21H4a1 1 0 0 1-1-1v-3M7 12h10"/></>,
    check: <path d="m5 12 4 4L19 6"/>,
    close: <path d="m18 6-12 12M6 6l12 12"/>,
    sparkle: <><path d="m12 3 1.3 3.7L17 8l-3.7 1.3L12 13l-1.3-3.7L7 8l3.7-1.3L12 3Z"/><path d="m19 14 .7 2.3L22 17l-2.3.7L19 20l-.7-2.3L16 17l2.3-.7L19 14Z"/></>,
    upload: <><path d="M12 16V4m0 0L8 8m4-4 4 4"/><path d="M4 17v3h16v-3"/></>,
    users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></>,
    alert: <><path d="M10.3 3.7 2.6 17a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 3.7a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/></>,
    bill: <><path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z"/><path d="M9 8h6M9 12h6"/></>,
    arrow: <path d="m9 18 6-6-6-6"/>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></>,
    eye: <><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{p[name]}</svg>;
}

const rm = (n: number) => Math.round(n * 100) / 100;

export type ScannedBill = {
  name: string;
  category: string;
  amount: number;
  due: string; // ISO yyyy-mm-dd
  participants: string[]; // user ids
  splitEqual: boolean;
};

type HouseMemberLite = { user_id: string; full_name: string; role: string };

function Modal({ title, subtitle, close, children }: { title: string; subtitle: string; close: () => void; children: ReactNode }) {
  return <div className="fixed inset-0 z-50 grid place-items-end bg-slate-950/40 backdrop-blur-sm sm:place-items-center sm:p-5" onMouseDown={e => e.target === e.currentTarget && close()}><div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-6 shadow-2xl sm:max-w-xl sm:rounded-3xl"><div className="mb-6 flex items-start justify-between"><div><h2 className="text-xl font-bold tracking-[-.03em]">{title}</h2><p className="mt-1 text-xs text-slate-500">{subtitle}</p></div><button onClick={close} className="icon-btn"><Icon name="close" size={18}/></button></div>{children}</div></div>;
}

const CATEGORIES = ['Electricity', 'Water', 'Internet', 'House Rent', 'Household Supplies', 'Other Expenses'];
const ACCEPTED = /^image\/(png|jpe?g|webp)$/;
const MAX_MB = 10;
const AI_KEY = (import.meta.env.VITE_AI_API_KEY as string | undefined)?.trim() ?? '';

const EXTRACT_PROMPT = `You are a bill/extraction assistant for a Malaysian household bill-splitting app.
Read the bill document (image or PDF) and extract these fields.
Respond with ONLY a JSON object, no markdown fences, in exactly this shape:
{"provider":string,"category":"Electricity"|"Water"|"Internet"|"House Rent"|"Household Supplies"|"Other Expenses","amount":number,"due_date":"yyyy-mm-dd"}
Rules:
- "provider" is the issuing company or bill title exactly as printed (e.g. "Tenaga Nasional Berhad").
- "amount" is the TOTAL amount payable in RM as a number (no "RM", no commas). Use the current/final balance due, not previous charges.
- "due_date" is the payment due date in yyyy-mm-dd. If only a billing date exists, use it.
- If a field cannot be found with confidence, set it to null — do NOT guess.`;

type ExtractResult = { provider: string | null; category: string | null; amount: number | null; due_date: string | null };

async function extractWithAI(file: File): Promise<ExtractResult> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error('Cannot read file'));
    r.readAsDataURL(file);
  });
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  const body = JSON.stringify({
    contents: [{ parts: [
      { text: EXTRACT_PROMPT },
      { inline_data: { mime_type: file.type || 'image/jpeg', data: base64 } },
    ] }],
    generationConfig: { temperature: 0, responseMimeType: 'application/json' },
  });
  // The free-tier Gemini endpoint intermittently returns 503 under load — retry a few
  // times before giving up and falling back to manual entry.
  let res!: Response;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-goog-api-key': AI_KEY },
        body,
      });
      if (res.ok) break;
    } catch { /* network error — count as a failed attempt and retry */ }
    if (attempt < 3) await new Promise(r => setTimeout(r, 1500 * attempt));
  }
  if (!res || !res.ok) throw new Error(`AI service error (${res?.status ?? 'network'})`);
  const json = await res.json();
  const text: string = json?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('') ?? '';
  const cleaned = text.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();
  const parsed = JSON.parse(cleaned) as ExtractResult;
  if (parsed && typeof parsed.amount === 'number' && !Number.isFinite(parsed.amount)) parsed.amount = null;
  return parsed;
}

/**
 * AI Bill Scanner (flowchart): upload -> validate -> AI processes -> extract -> verify/correct
 * -> confirm -> select members -> split -> review & save. (Notify is handled by publishBill.)
 *
 * When VITE_AI_API_KEY is configured, extraction runs for real against the uploaded document
 * (Google Gemini vision). Without a key, the scanner is honest about being manual entry:
 * it never invents amounts — the user types the details from their bill.
 */
export function ScanModal({ houseMembers, close, onSave, toast, creatingBill }: {
  houseMembers: HouseMemberLite[];
  close: () => void;
  onSave: (bill: ScannedBill, participantIds: string[]) => void;
  toast: (x: string) => void;
  creatingBill: boolean;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [stage, setStage] = useState<'upload' | 'processing' | 'extracted' | 'split' | 'review' | 'done'>('upload');
  const [progress, setProgress] = useState(0);
  const [aiUsed, setAiUsed] = useState(false);
  const [name, setName] = useState('');
  const [category, setCategory] = useState(CATEGORIES[0]);
  const [amount, setAmount] = useState(''); // keep as string; user-correctable
  const [due, setDue] = useState('');
  const [participants, setParticipants] = useState<string[]>(houseMembers.map(m => m.user_id));
  const [splitEqual, setSplitEqual] = useState(true);
  const [customShares, setCustomShares] = useState<Record<string, number>>({});
  const notifiedRef = useRef(false);

  // Clean up the object preview URL when leaving.
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const amountNum = rm(Math.max(0, Number(amount) || 0));
  const share = participants.length ? rm(amountNum / participants.length) : 0;
  // Sen-safe: the last selected member absorbs any rounding remainder (matches Add Bill behaviour).
  const shareFor = (userId: string) => participants.indexOf(userId) === participants.length - 1
    ? rm(amountNum - share * (participants.length - 1)) : share;
  const customTotal = rm(Object.values(customShares).reduce((a, v) => a + Number(v || 0), 0));
  const customBalanced = Math.abs(customTotal - amountNum) < 0.005;

  function pick(f: File | null) {
    setError('');
    if (!f) return;
    // Flowchart: "Valid file?" — No -> display error, stay on upload.
    if (!ACCEPTED.test(f.type) && f.type !== 'application/pdf') {
      setError(`Unsupported file type (${f.type || 'unknown'}). Please upload a PNG, JPG, WebP image or PDF.`);
      return;
    }
    if (f.size > MAX_MB * 1024 * 1024) {
      setError(`File is too large (${(f.size / 1024 / 1024).toFixed(1)}MB). Maximum size is ${MAX_MB}MB.`);
      return;
    }
    if (preview) URL.revokeObjectURL(preview);
    setFile(f);
    setPreview(f.type.startsWith('image/') ? URL.createObjectURL(f) : null);
    setStage('processing');
    setProgress(0);
    const timer = window.setInterval(() => setProgress(p => Math.min(100, p + 10)), 120);
    if (AI_KEY) {
      // Real extraction against the uploaded document.
      extractWithAI(f)
        .then(r => {
          window.clearInterval(timer);
          setAiUsed(true);
          setName(r.provider ?? '');
          setCategory(r.category && CATEGORIES.includes(r.category) ? r.category : 'Other Expenses');
          setAmount(r.amount != null ? String(r.amount) : '');
          setDue(r.due_date ?? '');
          setStage('extracted');
          if (r.amount == null || !r.provider) toast('AI could not read some fields clearly — please check and complete them');
        })
        .catch(e => {
          window.clearInterval(timer);
          setAiUsed(false);
          // Fall back to manual entry with the file still attached — never invent values.
          setName(''); setAmount(''); setDue('');
          setStage('extracted');
          toast('AI extraction failed — please enter the bill details manually');
          setError(e instanceof Error ? e.message : 'AI extraction failed');
        });
    } else {
      // No AI key configured: manual entry, clearly labelled. No placeholder amounts.
      window.setTimeout(() => { window.clearInterval(timer); setAiUsed(false); setStage('extracted'); }, 800);
    }
  }

  function save() {
    if (!name.trim() || amountNum <= 0 || !due || participants.length === 0) return;
    onSave({ name: name.trim(), category, amount: amountNum, due, participants, splitEqual }, participants);
    if (!notifiedRef.current) { notifiedRef.current = true; }
    setStage('done');
  }

  const canProceedExtract = name.trim().length > 0 && amountNum > 0 && /^\d{4}-\d{2}-\d{2}$/.test(due);

  return <Modal title="AI Bill Scanner" subtitle="Upload a bill image or PDF — AI extracts the details, you verify, split and save." close={close}>
    {stage === 'upload' && <>
      <label className="block cursor-pointer rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50 p-8 text-center hover:border-emerald-400">
        <div className="mx-auto grid size-12 place-items-center rounded-xl bg-emerald-50 text-emerald-600"><Icon name="scan" size={23}/></div>
        <p className="mt-4 text-sm font-semibold">Drop your bill here or click to upload</p>
        <p className="mt-1 text-[10px] text-slate-400">PNG, JPG, WebP or PDF up to {MAX_MB}MB</p>
        <input type="file" accept=".png,.jpg,.jpeg,.webp,.pdf,image/png,image/jpeg,image/webp,application/pdf" className="hidden" onChange={e => pick(e.target.files?.[0] ?? null)}/>
      </label>
      {error && <div className="mt-4 flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-[11px] font-medium text-rose-700"><Icon name="alert" size={15}/><span>{error}</span></div>}
      <p className="mt-3 text-center text-[9px] leading-4 text-slate-400">{AI_KEY ? 'AI extraction reads your document automatically — always double-check the extracted amounts.' : 'AI extraction is not configured yet (set VITE_AI_API_KEY). The scanner will let you enter the bill details manually — nothing is guessed.'}</p>
    </>}

    {stage === 'processing' && <div className="grid place-items-center py-10">
      <div className="grid size-14 place-items-center rounded-2xl bg-emerald-50 text-emerald-600"><span className="size-6 animate-spin rounded-full border-2 border-emerald-600 border-t-transparent"/></div>
      <p className="mt-5 text-sm font-semibold flex items-center gap-2"><Icon name="sparkle" size={15}/> {AI_KEY ? 'AI is reading your bill…' : 'Preparing your bill…'}</p>
      <p className="mt-1 max-w-[80%] truncate text-[10px] text-slate-400">{file?.name}</p>
      <div className="mt-4 h-1.5 w-56 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${progress}%` }}/></div>
    </div>}

    {stage === 'extracted' && <>
      {preview && <div className="mb-4 overflow-hidden rounded-xl border border-slate-200"><img src={preview} alt="Uploaded bill preview" className="max-h-48 w-full object-contain bg-slate-50"/></div>}
      {!preview && file && <div className="mb-4 flex items-center gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3"><span className="grid size-9 place-items-center rounded-lg bg-slate-100 text-slate-500"><Icon name="bill" size={16}/></span><div className="min-w-0"><p className="truncate text-xs font-semibold">{file.name}</p><p className="text-[9px] text-slate-400">PDF document</p></div></div>}
      <div className={`flex items-center gap-2 rounded-xl p-3 text-[10px] font-medium ${aiUsed ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>
        <Icon name="sparkle" size={14}/>
        {aiUsed
          ? 'AI extracted the fields below from your document. Please verify every value against the original bill before continuing — AI can misread amounts.'
          : error ? `AI extraction unavailable (${error}). Please enter the details manually from your bill.` : 'AI extraction is not configured. Enter the bill details manually from your document — nothing is auto-filled or guessed.'}
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="label sm:col-span-2">Bill provider / name<input className="field" value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Tenaga Nasional Berhad"/></label>
        <label className="label">Category<select className="field" value={category} onChange={e => setCategory(e.target.value)}>{CATEGORIES.map(c => <option key={c}>{c}</option>)}</select></label>
        <label className="label">Total amount (RM)<input required type="number" min="0.01" step="0.01" className="field" value={amount} onChange={e => setAmount(e.target.value)} placeholder="0.00"/></label>
        <label className="label sm:col-span-2">Payment due date<input type="date" className="field" value={due} onChange={e => setDue(e.target.value)}/></label>
      </div>
      <div className="mt-5 grid grid-cols-2 gap-2">
        <button onClick={() => { setStage('upload'); setFile(null); setError(''); }} className="btn-secondary justify-center">Re-scan</button>
        <button disabled={!canProceedExtract} onClick={() => setStage('split')} className="btn-primary justify-center disabled:opacity-40">Confirm details <Icon name="arrow" size={14}/></button>
      </div>
    </>}

    {stage === 'split' && <>
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px]"><div className="flex justify-between"><span className="text-slate-500">{name}</span><b>RM {amountNum.toFixed(2)}</b></div><div className="mt-1 flex justify-between text-[10px] text-slate-400"><span>Due {due}</span><span>{category}</span></div></div>
      <div className="mt-4"><div className="flex items-center justify-between"><p className="text-xs font-semibold text-slate-700">Select house members <span className="text-emerald-600">({participants.length}/{houseMembers.length})</span></p>{houseMembers.length > 0 && <label className="flex items-center gap-1.5 text-[10px] font-semibold text-emerald-600"><input type="checkbox" checked={participants.length === houseMembers.length} onChange={e => setParticipants(e.target.checked ? houseMembers.map(m => m.user_id) : [])} className="size-3.5 accent-emerald-600"/>Select all</label>}</div>
        {houseMembers.length === 0 ? <p className="mt-2 rounded-lg bg-amber-50 p-2.5 text-[10px] text-amber-700">No members in your household yet. Share the invitation code first.</p>
          : <div className="mt-2 flex flex-wrap gap-2">{houseMembers.map(m => { const on = participants.includes(m.user_id); return <label key={m.user_id} className={`flex items-center gap-2 rounded-lg px-3 py-2 text-[10px] font-medium ${on ? 'bg-emerald-50 text-emerald-800' : 'bg-slate-50 text-slate-400'}`}><input type="checkbox" checked={on} onChange={() => setParticipants(cur => cur.includes(m.user_id) ? cur.filter(x => x !== m.user_id) : [...cur, m.user_id])} className="accent-emerald-600"/>{m.full_name}{m.role === 'treasurer' && ' (you)'}</label>; })}</div>}
        {participants.length === 0 && <p className="mt-2 rounded-lg bg-rose-50 p-2 text-[10px] text-rose-700">Select at least one participating member.</p>}
      </div>
      <div className="mt-4"><p className="text-xs font-semibold text-slate-700">Split method</p>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <button type="button" onClick={() => setSplitEqual(true)} className={`rounded-xl border p-3 text-xs font-semibold ${splitEqual ? 'border-emerald-500 bg-emerald-50 text-emerald-700' : 'border-slate-200'}`}>Equal split</button>
          <button type="button" onClick={() => setSplitEqual(false)} className={`rounded-xl border p-3 text-xs font-semibold ${!splitEqual ? 'border-emerald-500 bg-emerald-50 text-emerald-700' : 'border-slate-200'}`}>Custom split</button>
        </div>
      </div>
      {splitEqual
        ? <div className="mt-3 rounded-2xl bg-slate-950 p-4 text-white"><div className="flex justify-between"><div><p className="text-[10px] text-slate-400">Calculated per member</p><p className="mt-1 text-lg font-bold">RM {share.toFixed(2)}</p></div><div className="text-right"><p className="text-[10px] text-slate-400">{participants.length} participant{participants.length === 1 ? '' : 's'}</p><p className="mt-1 text-xs font-semibold text-emerald-400">RM {amountNum.toFixed(2)} total</p></div></div>{participants.length > 0 && <p className="mt-2 text-[9px] text-slate-400">Rounded to sen — the last participant absorbs any remainder so shares always sum to the total.</p>}</div>
        : <div className="mt-3 rounded-xl border border-slate-200 p-4"><div className="space-y-2">{participants.map(id => { const m = houseMembers.find(x => x.user_id === id); return <div key={id} className="flex items-center justify-between gap-3"><span className="text-[10px] font-medium text-slate-600">{m?.full_name ?? id}</span><input type="number" min="0" step="0.01" placeholder="RM 0.00" className="field w-32 py-2" value={customShares[id] ?? ''} onChange={e => setCustomShares(s => ({ ...s, [id]: Math.max(0, Number(e.target.value)) }))}/></div>; })}</div><p className={`mt-3 text-[10px] ${customBalanced ? 'text-emerald-600' : 'text-rose-600'}`}>Total entered: RM {customTotal.toFixed(2)} of RM {amountNum.toFixed(2)} {customBalanced ? '✓' : '— must equal the total.'}</p></div>}
      <div className="mt-5 grid grid-cols-2 gap-2">
        <button onClick={() => setStage('extracted')} className="btn-secondary justify-center">Back</button>
        <button disabled={participants.length === 0 || (!splitEqual && !customBalanced)} onClick={() => setStage('review')} className="btn-primary justify-center disabled:opacity-40">Calculate bill splitting <Icon name="arrow" size={14}/></button>
      </div>
    </>}

    {stage === 'review' && <>
      <div className="rounded-2xl border border-emerald-100 bg-emerald-50/60 p-4">
        <div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-emerald-600 text-white"><Icon name="bill" size={18}/></span><div className="min-w-0"><p className="truncate text-sm font-bold text-slate-900">{name}</p><p className="text-[10px] text-slate-500">{category} · Due {due}</p></div><b className="ml-auto text-sm">RM {amountNum.toFixed(2)}</b></div>
      </div>
      {preview && <div className="mt-3 overflow-hidden rounded-xl border border-slate-200"><img src={preview} alt="Original bill" className="max-h-40 w-full object-contain bg-slate-50"/></div>}
      <p className="mt-4 text-xs font-semibold text-slate-700">Bill splitting</p>
      <div className="mt-2 space-y-2">{participants.map(id => { const m = houseMembers.find(x => x.user_id === id); return <div key={id} className="flex justify-between rounded-lg bg-slate-50 p-3 text-[11px]"><span className="text-slate-600">{m?.full_name ?? id}</span><b>{splitEqual ? `RM ${shareFor(id).toFixed(2)}` : `RM ${Number(customShares[id] || 0).toFixed(2)}`}</b></div>; })}</div>
      <p className="mt-3 rounded-lg bg-amber-50 p-3 text-[9px] leading-4 text-amber-800"><b>Before you save:</b> verify the amount against the original bill{aiUsed ? ' — AI extraction can misread numbers.' : '.'} Saving publishes the bill and splits it across the selected members; they are notified automatically.</p>
      <div className="mt-5 grid grid-cols-2 gap-2">
        <button onClick={() => setStage('split')} className="btn-secondary justify-center">Back</button>
        <button disabled={creatingBill} onClick={save} className="btn-primary justify-center disabled:opacity-40"><Icon name="check" size={15}/>{creatingBill ? 'Saving…' : 'Review & save bill'}</button>
      </div>
    </>}

    {stage === 'done' && <div className="grid place-items-center py-8 text-center">
      <div className="grid size-14 place-items-center rounded-2xl bg-emerald-50 text-emerald-600"><Icon name="check" size={26}/></div>
      <p className="mt-5 text-sm font-bold">Bill saved and split</p>
      <p className="mt-1 text-[11px] text-slate-500">{name} · RM {amountNum.toFixed(2)} across {participants.length} member{participants.length === 1 ? '' : 's'}</p>
      <div className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 p-3 text-[10px] font-semibold text-emerald-700"><Icon name="bell" size={14}/> House members have been notified of the new bill.</div>
      <button onClick={close} className="mt-4 py-2 text-[10px] font-semibold text-slate-500 hover:text-emerald-600">Close scanner</button>
    </div>}
  </Modal>;
}

export default ScanModal;
