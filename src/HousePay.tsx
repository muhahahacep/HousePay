import { FormEvent, ReactNode, useEffect, useState } from 'react';
import { signIn, signUp, signOut, createHousehold, joinHousehold, fetchMembership, sendPasswordResetEmail, updatePassword, fetchMyProfile } from './lib/auth';
import type { MyMembership } from './lib/supabase';
import { fetchBills, fetchSplits, fetchMySplits, createBillWithSplit, deleteBill as dbDeleteBill, resplitBillEqually } from './lib/bills';
import type { DbBill, DbSplit } from './lib/bills';
import { supabase as supabaseClient } from './lib/supabase';
import { createPendingPayment, fetchPayments, confirmPayment as confirmPaymentApi } from './lib/payments';
import { fetchMyNotifications, markNotificationRead, markAllNotificationsRead, createNotification, type DbNotification } from './lib/notifications';
import { fetchHouseMembersWithStatus } from './lib/members';
import type { HouseMember } from './lib/members';
import ScanModal from './ScanModal';

type Page =
  | 'landing'
  | 'login'
  | 'register'
  | 'forgot'
  | 'reset'
  | 'onboarding'
  | 'overview'
  | 'bills'
  | 'payments'
  | 'members'
  | 'reports'
  | 'notifications'
  | 'settings'
  | 'member'
  | 'myBills'
  | 'payBills'
  | 'history';

// All monetary values are rounded to sen (2 decimal places) to avoid float drift.
const rm = (n: number) => Math.round(n * 100) / 100;
/** Payment date formatting with invalid-date protection. */
const fmtPayDate = (iso: string) => {
  const d = new Date(iso.endsWith('Z') || iso.includes('+') ? iso : iso + 'Z');
  return isNaN(d.getTime()) ? '—' : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};

type ModalType = 'bill' | 'scan' | 'edit-bill' | 'receipt';
type Bill = { id?: string; name: string; category: string; amount: number; due: string; progress: number; status: string };
type MemberBill = { id:string; name:string; category:string; month:string; original:number; paid:number; due:string };
type PaymentRecord = { id:string; date:string; categories:string[]; amount:number; allocation:Record<string,number>; remaining:number; status:string; type:'Full'|'Partial'; member:string; source:'FPX'|'Receipt' };
type PendingPayment = { amount:number; allocation:Record<string,number>; categories:string[]; type:'Full'|'Partial'; reference:string; source:'FPX'|'Receipt'; aiExtracted?:number } | null;
type ReceiptSubmission = { fileName:string; amount:number; date:string; reference:string; submittedAt:string; status:'AI Extracted — Awaiting Treasurer Review' } | null;

type IconName =
  | 'home' | 'bill' | 'card' | 'users' | 'wallet' | 'chart' | 'bell' | 'settings'
  | 'plus' | 'scan' | 'arrow' | 'check' | 'clock' | 'alert' | 'download' | 'upload'
  | 'search' | 'more' | 'close' | 'sparkle' | 'shield' | 'split' | 'eye' | 'edit' | 'eyeoff' | 'lock'
  | 'trash' | 'copy' | 'logout' | 'calendar' | 'menu';

function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  const p: Record<IconName, ReactNode> = {
    home: <><path d="m3 11 9-8 9 8"/><path d="M5 10v10h14V10M9 20v-6h6v6"/></>,
    bill: <><path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Z"/><path d="M9 8h6M9 12h6"/></>,
    card: <><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18M7 15h2"/></>,
    users: <><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></>,
    wallet: <><path d="M20 7V5a2 2 0 0 0-2-2H5a3 3 0 0 0 0 6h16v10a2 2 0 0 1-2 2H5a3 3 0 0 1-3-3V6"/><path d="M16 14h2"/></>,
    chart: <><path d="M3 3v18h18"/><path d="m7 16 4-5 4 3 5-7"/></>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></>,
    settings: <><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .34 1.88l.06.06-2.83 2.83-.06-.06a1.7 1.7 0 0 0-2.91 1.2V21h-4v-.08a1.7 1.7 0 0 0-2.91-1.2l-.06.06-2.83-2.83.06-.06A1.7 1.7 0 0 0 3.08 14H3v-4h.08a1.7 1.7 0 0 0 1.2-2.91l-.06-.06L7.05 4.2l.06.06A1.7 1.7 0 0 0 10 3.08V3h4v.08a1.7 1.7 0 0 0 2.91 1.2l.06-.06 2.83 2.83-.06.06a1.7 1.7 0 0 0 1.2 2.91H21v4h-.08A1.7 1.7 0 0 0 19.4 15Z"/></>,
    plus: <path d="M12 5v14M5 12h14"/>,
    scan: <><path d="M3 7V4a1 1 0 0 1 1-1h3M17 3h3a1 1 0 0 1 1 1v3M21 17v3a1 1 0 0 1-1 1h-3M7 21H4a1 1 0 0 1-1-1v-3M7 12h10"/></>,
    arrow: <path d="m9 18 6-6-6-6"/>,
    check: <path d="m5 12 4 4L19 6"/>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
    alert: <><path d="M10.3 3.7 2.6 17a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 3.7a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/></>,
    download: <><path d="M12 3v12m0 0 4-4m-4 4-4-4"/><path d="M4 19v2h16v-2"/></>,
    upload: <><path d="M12 16V4m0 0L8 8m4-4 4 4"/><path d="M4 17v3h16v-3"/></>,
    search: <><circle cx="11" cy="11" r="8"/><path d="m21 21-4.4-4.4"/></>,
    more: <><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
    close: <path d="m18 6-12 12M6 6l12 12"/>,
    sparkle: <><path d="m12 3 1.3 3.7L17 8l-3.7 1.3L12 13l-1.3-3.7L7 8l3.7-1.3L12 3Z"/><path d="m19 14 .7 2.3L22 17l-2.3.7L19 20l-.7-2.3L16 17l2.3-.7L19 14Z"/></>,
    shield: <><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z"/><path d="m9 12 2 2 4-4"/></>,
    split: <><path d="M8 3H5a2 2 0 0 0-2 2v3M16 3h3a2 2 0 0 1 2 2v3M8 21H5a2 2 0 0 1-2-2v-3M16 21h3a2 2 0 0 0 2-2v-3"/><path d="M8 12h8"/></>,
    eye: <><path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z"/><circle cx="12" cy="12" r="2.5"/></>,
    eyeoff: <><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 10 8 10 8a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61C4.05 8.28 2 12 2 12s3 8 10 8a9.74 9.74 0 0 0 5.39-1.61"/><path d="m2 2 20 20"/><path d="M14.12 14.12a2.5 2.5 0 1 1-4.24-4.24"/></>,
    lock: <><rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></>,
    edit: <><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></>,
    trash: <><path d="M4 7h16M9 7V4h6v3M7 7l1 14h8l1-14M10 11v6M14 11v6"/></>,
    copy: <><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></>,
    logout: <><path d="M10 17l5-5-5-5M15 12H3"/><path d="M14 3h5a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-5"/></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></>,
    menu: <path d="M4 7h16M4 12h16M4 17h16"/>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{p[name]}</svg>;
}

function Logo({ inverse = false }: { inverse?: boolean }) {
  return <button className="flex items-center gap-2.5" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
    <span className="grid size-9 place-items-center rounded-xl bg-emerald-600 text-white shadow-[0_6px_16px_rgba(5,150,105,.22)]"><Icon name="home" size={18}/></span>
    <span className={`text-xl font-bold tracking-[-.04em] ${inverse ? 'text-white' : 'text-slate-900'}`}>House<span className="text-emerald-600">Pay</span></span>
  </button>;
}

const nav: { id: Page; label: string; icon: IconName }[] = [
  { id: 'overview', label: 'Overview', icon: 'home' },
  { id: 'bills', label: 'Monthly Bills', icon: 'bill' },
  { id: 'payments', label: 'Payments', icon: 'card' },
  { id: 'myBills', label: 'My Bills', icon: 'wallet' },
  { id: 'payBills', label: 'Pay Bills', icon: 'card' },
  { id: 'members', label: 'House Members', icon: 'users' },
  { id: 'reports', label: 'Financial Reports', icon: 'chart' },
  { id: 'notifications', label: 'Notifications', icon: 'bell' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
];

const memberNav: { id: Page; label: string; icon: IconName }[] = [
  { id: 'member', label: 'Overview', icon: 'home' },
  { id: 'myBills', label: 'My Bills', icon: 'bill' },
  { id: 'payBills', label: 'Pay Bills', icon: 'card' },
  { id: 'history', label: 'Payment History', icon: 'clock' },
  { id: 'notifications', label: 'Notifications', icon: 'bell' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
];

// ============================================================
// MOCK DATA — replaced by backend integration (approved plan).
// These are the ONLY data sources; every page reads from state
// initialised here. Integration points (use Member 3's services
// from feature/backend, do NOT invent new ones):
//   bills[]            -> bills.fetchBills(householdId)
//   members[]          -> members.fetchHouseMembersWithStatus(householdId)
//   memberBills state  -> bills.fetchMySplits(userId)
//   records/pending    -> payments.fetchPayments(householdId)
//   QrCard bank detail -> household_settings (service pending, ask M3)
//   AI extraction      -> Member 4's AI service (fields ready in schema)
//   Auth (names/roles) -> Member 2's auth.ts (fetchMembership)
// ============================================================
const bills = [
  { name: 'March House Rent', category: 'House Rent', amount: 750, due: '05 Mar 2025', progress: 100, status: 'Paid' },
  { name: 'TNB Electricity', category: 'Electricity', amount: 186.4, due: '18 Mar 2025', progress: 80, status: 'Collecting' },
  { name: 'Air Selangor', category: 'Water', amount: 62.3, due: '20 Mar 2025', progress: 60, status: 'Collecting' },
  { name: 'Unifi Internet', category: 'Internet', amount: 129, due: '22 Mar 2025', progress: 40, status: 'Pending' },
  { name: 'Cleaning Supplies', category: 'Household Supplies', amount: 122.3, due: '25 Mar 2025', progress: 20, status: 'Pending' },
];

function Status({ value }: { value: string }) {
  const style = value === 'Paid' ? 'bg-emerald-50 text-emerald-700 border-emerald-100'
    : value.includes('Pending') ? 'bg-blue-50 text-blue-700 border-blue-100'
    : value === 'Partially Paid' || value === 'Collecting' ? 'bg-orange-50 text-orange-700 border-orange-100'
    : value === 'Overdue' ? 'bg-red-50 text-red-700 border-red-100'
    : 'bg-rose-50 text-rose-700 border-rose-100';
  return <span className={`inline-flex rounded-full border px-2.5 py-1 text-[10px] font-semibold ${style}`}>{value}</span>;
}

function Landing({ go }: { go: (p: Page) => void }) {
  return <div className="min-h-screen bg-white">
    <header className="fixed inset-x-0 top-0 z-40 border-b border-slate-100 bg-white/90 backdrop-blur-xl">
      <div className="mx-auto flex h-18 max-w-7xl items-center justify-between px-5 lg:px-8">
        <Logo/>
        <nav className="hidden items-center gap-8 text-sm font-medium text-slate-600 md:flex">
          <a href="#features" className="hover:text-emerald-600">Features</a><a href="#how" className="hover:text-emerald-600">How it works</a><a href="#sdg" className="hover:text-emerald-600">SDG</a>
        </nav>
        <div className="flex items-center gap-2"><button onClick={() => go('login')} className="rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Log in</button><button onClick={() => go('register')} className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-emerald-600/20 hover:bg-emerald-700">Get started</button></div>
      </div>
    </header>

    <main className="overflow-hidden pt-18">
      <section className="relative bg-[#f8fafc] px-5 pb-20 pt-20 lg:pb-28 lg:pt-28">
        <div className="absolute left-1/2 top-0 h-[480px] w-[900px] -translate-x-1/2 rounded-full bg-emerald-100/50 blur-3xl"/>
        <div className="relative mx-auto max-w-7xl text-center">
          <div className="mx-auto mb-6 inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-700 shadow-sm"><Icon name="sparkle" size={14}/> AI-powered household finance</div>
          <h1 className="mx-auto max-w-4xl text-4xl font-bold leading-[1.08] tracking-[-.045em] text-slate-950 sm:text-6xl lg:text-[68px]">One House. One Platform.<br/><span className="text-emerald-600">Zero Confusion Over Bills.</span></h1>
          <p className="mx-auto mt-6 max-w-2xl text-base leading-7 text-slate-600 sm:text-lg">Split bills fairly, track every payment, pay securely through FPX, and keep your shared home finances transparent—without the awkward group chat reminders.</p>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row"><button onClick={() => go('register')} className="flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-6 py-3.5 text-sm font-semibold text-white shadow-xl shadow-emerald-600/20 hover:-translate-y-0.5 hover:bg-emerald-700">Start managing for free <Icon name="arrow" size={17}/></button><button onClick={() => go('login')} className="rounded-xl border border-slate-200 bg-white px-6 py-3.5 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50">View demo dashboard</button></div>
          <p className="mt-4 text-xs text-slate-400">No credit card required · Set up in under 2 minutes</p>

          <div className="mx-auto mt-16 max-w-5xl rounded-[26px] border border-slate-200 bg-white p-2 shadow-[0_30px_80px_rgba(15,23,42,.14)]">
            <div className="overflow-hidden rounded-[20px] border border-slate-100 bg-slate-50 text-left">
              <div className="flex h-12 items-center gap-2 border-b border-slate-200 bg-white px-4"><span className="size-2.5 rounded-full bg-rose-400"/><span className="size-2.5 rounded-full bg-amber-400"/><span className="size-2.5 rounded-full bg-emerald-400"/><span className="ml-4 h-6 w-44 rounded-md bg-slate-100"/></div>
              <div className="grid min-h-[360px] grid-cols-[150px_1fr]">
                <div className="hidden border-r border-slate-200 bg-slate-950 p-4 sm:block"><Logo inverse/><div className="mt-8 space-y-2">{['Overview','Monthly Bills','Payments','House Members'].map((x,i)=><div key={x} className={`rounded-lg px-3 py-2 text-[10px] ${i===0?'bg-emerald-600 text-white':'text-slate-400'}`}>{x}</div>)}</div></div>
                <div className="col-span-2 p-4 sm:col-span-1 sm:p-6"><p className="text-sm font-bold">Good morning, Amir</p><p className="text-[9px] text-slate-400">Here’s what’s happening at Rumah Harmoni.</p><div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">{[['Total Bills','RM 1,250'],['Collected','RM 750'],['Outstanding','RM 500'],['Members','5']].map(([a,b],i)=><div key={a} className="rounded-xl border border-slate-200 bg-white p-3"><span className={`mb-3 block size-6 rounded-md ${i===1?'bg-emerald-100':'bg-slate-100'}`}/><p className="text-[8px] text-slate-400">{a}</p><p className="mt-1 text-sm font-bold">{b}</p></div>)}</div><div className="mt-3 grid gap-3 md:grid-cols-[1.5fr_1fr]"><div className="h-36 rounded-xl border border-slate-200 bg-white p-4"><p className="text-[9px] font-bold">Monthly expenses</p><div className="flex h-20 items-end gap-3 pt-4">{[35,55,42,72,50,65].map((h,i)=><div key={i} className="flex-1 rounded-t bg-emerald-500/80" style={{height:`${h}%`}}/>)}</div></div><div className="h-36 rounded-xl border border-slate-200 bg-white p-4"><p className="text-[9px] font-bold">Collection progress</p><div className="mx-auto mt-3 grid size-20 place-items-center rounded-full" style={{background:'conic-gradient(#059669 0 60%,#e2e8f0 60%)'}}><div className="grid size-14 place-items-center rounded-full bg-white text-sm font-bold">60%</div></div></div></div></div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="features" className="px-5 py-20 lg:py-28"><div className="mx-auto max-w-7xl"><div className="text-center"><p className="text-xs font-bold uppercase tracking-[.18em] text-emerald-600">Everything in one place</p><h2 className="mt-3 text-3xl font-bold tracking-[-.035em] text-slate-950 sm:text-4xl">Built for better shared living</h2><p className="mx-auto mt-4 max-w-xl text-sm leading-6 text-slate-500">Spend less time chasing payments and more time enjoying your home.</p></div><div className="mt-12 grid gap-5 md:grid-cols-3">{[
        ['split','Smart bill splitting','Split expenses equally or set custom amounts for every housemate.'],
        ['scan','AI bill scanner','Upload any bill and let HousePay extract the important details instantly.'],
        ['shield','Complete transparency','Every bill and payment stays visible and accountable.'],
      ].map(([icon,title,text])=><div key={title} className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm transition hover:-translate-y-1 hover:shadow-xl"><div className="grid size-11 place-items-center rounded-xl bg-emerald-50 text-emerald-600"><Icon name={icon as IconName}/></div><h3 className="mt-5 text-lg font-bold text-slate-900">{title}</h3><p className="mt-2 text-sm leading-6 text-slate-500">{text}</p></div>)}</div></div></section>
      <section id="how" className="bg-slate-950 px-5 py-20 text-white"><div className="mx-auto max-w-7xl"><div className="grid gap-12 lg:grid-cols-2 lg:items-center"><div><p className="text-xs font-bold uppercase tracking-[.18em] text-emerald-400">Simple by design</p><h2 className="mt-3 max-w-lg text-3xl font-bold tracking-[-.035em] sm:text-4xl">From bill to paid in three easy steps.</h2><div className="mt-9 space-y-7">{[['01','Create your household','Invite housemates with a private code.'],['02','Add and split bills','Scan a bill or add the details manually.'],['03','Track every payment','Track FPX transactions and see who has paid.']].map(([n,t,d])=><div key={n} className="flex gap-4"><span className="grid size-9 shrink-0 place-items-center rounded-full border border-emerald-500/40 bg-emerald-500/10 text-xs font-bold text-emerald-400">{n}</span><div><p className="font-semibold">{t}</p><p className="mt-1 text-sm text-slate-400">{d}</p></div></div>)}</div></div><div id="security" className="rounded-3xl border border-white/10 bg-white/5 p-8"><Icon name="shield" size={38}/><h3 className="mt-6 text-2xl font-bold">Your household data stays private.</h3><p className="mt-3 text-sm leading-6 text-slate-400">Secure household access, transparent records, and role-based controls keep everyone informed without compromising privacy.</p><div className="mt-8 grid grid-cols-2 gap-3">{['Role-based access','FPX payment history','Secure records','Live notifications'].map(x=><div key={x} className="flex items-center gap-2 rounded-xl bg-white/5 p-3 text-xs text-slate-300"><span className="grid size-5 place-items-center rounded-full bg-emerald-500 text-white"><Icon name="check" size={12}/></span>{x}</div>)}</div></div></div></div></section>

      <section id="sdg" className="bg-white px-5 py-20 lg:py-24"><div className="mx-auto max-w-7xl">
        <div className="text-center">
          <p className="text-xs font-bold uppercase tracking-[.18em] text-emerald-600">Sustainable Development Goals</p>
          <h2 className="mt-3 text-3xl font-bold tracking-[-.035em] text-slate-950 sm:text-4xl">Our Commitment to Sustainable Development</h2>
          <p className="mx-auto mt-4 max-w-2xl text-sm leading-6 text-slate-500">HousePay contributes to the United Nations Sustainable Development Goals by promoting digital innovation, sustainable communities, and responsible household resource management.</p>
        </div>
        <div className="mt-12 grid gap-5 md:grid-cols-3">
          {/* SDG colours and goal numbers follow the official UN SDG guidelines; usage here is for illustration and does not imply UN endorsement. */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-xl">
            <div className="flex items-center gap-3 px-5 py-4 text-white" style={{background:'#FD6925'}}>
              <span className="text-2xl font-black tracking-tight">9</span>
              <div><p className="text-[9px] font-bold uppercase tracking-[.14em] opacity-90">SDG</p><p className="text-xs font-bold leading-tight">Industry, Innovation and Infrastructure</p></div>
            </div>
            <div className="p-6">
              <div className="grid size-11 place-items-center rounded-xl text-white" style={{background:'#FD6925'}}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20h16"/><path d="M6 20V9l6-5 6 5v11"/><path d="M9 20v-6h6v6"/><path d="M12 4v3"/></svg>
              </div>
              <h3 className="mt-4 text-lg font-bold text-slate-900">Building digital infrastructure</h3>
              <p className="mt-2 text-sm leading-6 text-slate-500">HousePay promotes digital innovation through AI-powered bill scanning, intelligent receipt review, and automated household financial management.</p>
            </div>
          </div>
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-xl">
            <div className="flex items-center gap-3 px-5 py-4 text-white" style={{background:'#FD9D24'}}>
              <span className="text-2xl font-black tracking-tight">11</span>
              <div><p className="text-[9px] font-bold uppercase tracking-[.14em] opacity-90">SDG</p><p className="text-xs font-bold leading-tight">Sustainable Cities and Communities</p></div>
            </div>
            <div className="p-6">
              <div className="grid size-11 place-items-center rounded-xl text-white" style={{background:'#FD9D24'}}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 21h18"/><path d="M6 21V8l6-4 6 4v13"/><path d="M10 21v-4h4v4"/><path d="M10 11h1M13 11h1M10 14h1M13 14h1"/></svg>
              </div>
              <h3 className="mt-4 text-lg font-bold text-slate-900">Stronger shared communities</h3>
              <p className="mt-2 text-sm leading-6 text-slate-500">HousePay supports more organised, transparent, and sustainable shared living communities by simplifying household financial responsibilities.</p>
            </div>
          </div>
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-1 hover:shadow-xl">
            <div className="flex items-center gap-3 px-5 py-4 text-white" style={{background:'#BF8B2E'}}>
              <span className="text-2xl font-black tracking-tight">12</span>
              <div><p className="text-[9px] font-bold uppercase tracking-[.14em] opacity-90">SDG</p><p className="text-xs font-bold leading-tight">Responsible Consumption and Production</p></div>
            </div>
            <div className="p-6">
              <div className="grid size-11 place-items-center rounded-xl text-white" style={{background:'#BF8B2E'}}>
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 8a9 9 0 1 0 2 5"/><path d="M21 3v5h-5"/><path d="M8 12h8"/></svg>
              </div>
              <h3 className="mt-4 text-lg font-bold text-slate-900">Responsible utility awareness</h3>
              <p className="mt-2 text-sm leading-6 text-slate-500">HousePay encourages responsible resource consumption by helping residents monitor household utility expenses and develop greater awareness of their electricity and water usage costs.</p>
            </div>
          </div>
        </div>
        <p className="mt-8 text-center text-[10px] text-slate-400">SDG icons and colours referenced from the United Nations Sustainable Development Goals for illustration purposes. HousePay is an independent project and is not officially endorsed by the United Nations.</p>
      </div></section>
    </main>
  </div>;
}

function Auth({ page, go }: { page: 'login' | 'register'; go: (p: Page) => void }) {
  const signup = page === 'register';
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      const form = new FormData(e.currentTarget as HTMLFormElement);
      if (signup) {
        await signUp(String(form.get('name')), String(form.get('email')), String(form.get('password')));
        go('onboarding');
      } else {
        await signIn(String(form.get('email')), String(form.get('password')));
        const membership = await fetchMembership();
        go(membership ? (membership.role === 'treasurer' ? 'overview' : 'member') : 'onboarding');
      }
    } catch (e2) { setErr(e2 instanceof Error ? e2.message : 'Something went wrong'); }
    finally { setBusy(false); }
  }
  return <div className="grid min-h-screen bg-slate-50 lg:grid-cols-[1fr_1.05fr]">
    <div className="flex flex-col px-5 py-7 sm:px-12 lg:px-16"><div onClick={() => go('landing')}><Logo/></div><div className="mx-auto my-auto w-full max-w-md py-12"><p className="text-sm font-semibold text-emerald-600">{signup ? 'Get started for free' : 'Welcome back'}</p><h1 className="mt-2 text-3xl font-bold tracking-[-.04em] text-slate-950">{signup ? 'Create your account' : 'Log in to HousePay'}</h1><p className="mt-2 text-sm text-slate-500">{signup ? 'Start managing your shared home in minutes.' : 'Enter your details to access your household.'}</p>
      <form onSubmit={submit} className="mt-8 space-y-4">{signup&&<label className="block text-xs font-semibold text-slate-700">Full name<input name="name" required placeholder="Amir Hakim" className="field"/></label>}<label className="block text-xs font-semibold text-slate-700">Email address<input name="email" required type="email" placeholder="you@email.com" className="field"/></label><PasswordField name="password" autoComplete={signup?'new-password':'current-password'}/>{!signup&&<div className="flex items-center justify-between text-xs"><label className="flex items-center gap-2 text-slate-500"><input type="checkbox" className="accent-emerald-600"/> Remember me</label><button type="button" onClick={()=>go('forgot')} className="font-semibold text-emerald-600">Forgot password?</button></div>}{err&&<p className="rounded-lg bg-rose-50 p-2.5 text-[11px] font-medium text-rose-700">{err}</p>}<button disabled={busy} className="mt-2 w-full rounded-xl bg-emerald-600 py-3.5 text-sm font-semibold text-white shadow-lg shadow-emerald-600/15 hover:bg-emerald-700 disabled:opacity-50">{busy?'Please wait…':signup?'Create account':'Log in'}</button></form>
      <p className="mt-6 text-center text-sm text-slate-500">{signup?'Already have an account? ':'New to HousePay? '}<button onClick={() => go(signup?'login':'register')} className="font-semibold text-emerald-600">{signup?'Log in':'Create an account'}</button></p>
    </div></div>
    <AuthAside/>
  </div>;
}


// Password input with independent show/hide toggle. Never submits the form.
function PasswordField({ name, placeholder, label, autoComplete, hint, value, onChange }: { name: string; placeholder?: string; label?: string; autoComplete?: string; hint?: string; value?: string; onChange?: (v: string) => void }) {
  const [show, setShow] = useState(false);
  return <label className="block text-xs font-semibold text-slate-700">{label || 'Password'}
    <span className="relative block mt-1">
      <input name={name} type={show ? 'text' : 'password'} required placeholder={placeholder || '\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022'} autoComplete={autoComplete} value={value} onChange={onChange ? e => onChange(e.target.value) : undefined} className="field pr-10" />
      <button type="button" onClick={() => setShow(v => !v)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}
        className="absolute right-2 top-1/2 -translate-y-1/2 grid size-7 place-items-center rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100">
        <Icon name={show ? 'eyeoff' : 'eye'} size={16} />
      </button>
    </span>
    {hint && <span className="mt-1 block text-[10px] font-normal text-slate-400">{hint}</span>}
  </label>;
}


function ForgotPassword({ go }: { go: (p: Page) => void }) {
  const [email, setEmail] = useState('');
  const [err, setErr] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setInterval(() => setCooldown(c => c - 1), 1000);
    return () => window.clearInterval(t);
  }, [cooldown]);
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid) { setErr('Please enter a valid email address.'); return; }
    setBusy(true); setErr('');
    try {
      await sendPasswordResetEmail(email.trim());
      setSent(true); setCooldown(60);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Could not send the reset email. Try again.');
    } finally { setBusy(false); }
  }
  return <div className="grid min-h-screen bg-slate-50 lg:grid-cols-[1fr_1.05fr]">
    <div className="flex flex-col px-5 py-7 sm:px-12 lg:px-16"><div onClick={() => go('landing')}><Logo/></div>
      <div className="mx-auto my-auto w-full max-w-md py-12">
        <div className="grid size-12 place-items-center rounded-2xl bg-emerald-50 text-emerald-600"><Icon name="lock"/></div>
        <p className="mt-5 text-sm font-semibold text-emerald-600">Password recovery</p>
        <h1 className="mt-2 text-3xl font-bold tracking-[-.04em] text-slate-950">Forgot your password?</h1>
        <p className="mt-2 text-sm text-slate-500">Enter your registered email and we will send you a secure reset link.</p>
        {!sent ? <form onSubmit={submit} className="mt-8 space-y-4">
          <label className="block text-xs font-semibold text-slate-700">Email address
            <input name="email" type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="you@email.com" className="field mt-1"/>
          </label>
          {err && <p className="rounded-lg bg-rose-50 p-2.5 text-[11px] font-medium text-rose-700">{err}</p>}
          <button disabled={busy || !valid} className="mt-2 w-full rounded-xl bg-emerald-600 py-3.5 text-sm font-semibold text-white shadow-lg shadow-emerald-600/15 hover:bg-emerald-700 disabled:opacity-50">{busy ? 'Sending reset link...' : 'Send reset link'}</button>
        </form>
        : <div className="mt-8 space-y-4">
          <div className="rounded-2xl border border-emerald-100 bg-emerald-50 p-4 text-xs leading-5 text-emerald-800">
            <b className="flex items-center gap-2"><Icon name="check" size={14}/> Check your inbox</b>
            <p className="mt-2">If an account exists for <b>{email}</b>, a password reset link has been sent. The link expires shortly for security.</p>
          </div>
          <button disabled={busy || cooldown > 0} onClick={submit} className="btn-secondary w-full justify-center disabled:opacity-50">{cooldown > 0 ? 'Resend available in ' + cooldown + 's' : busy ? 'Sending...' : 'Resend reset email'}</button>
        </div>}
        <button onClick={() => go('login')} className="mt-6 w-full py-2 text-center text-xs font-semibold text-slate-500 hover:text-emerald-600">&larr; Back to Login</button>
      </div></div>
    <AuthAside/>
  </div>;
}


function ResetPassword({ go }: { go: (p: Page) => void }) {
  const [checking, setChecking] = useState(true);
  const [hasSession, setHasSession] = useState(false);
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [err, setErr] = useState('');
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    (async () => {
      for (let i = 0; i < 10; i++) {
        const { data: { session } } = await supabaseClient.auth.getSession();
        if (session) { setHasSession(true); break; }
        await new Promise(r => setTimeout(r, 300));
      }
      setChecking(false);
    })();
  }, []);
  const rules = [p1.length >= 8, /[A-Za-z]/.test(p1), /\d/.test(p1)];
  const strong = rules.every(Boolean);
  const match = p1 === p2 && p2.length > 0;
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!strong) { setErr('Password must be at least 8 characters with a letter and a number.'); return; }
    if (!match) { setErr('Passwords do not match.'); return; }
    setBusy(true); setErr('');
    try {
      await updatePassword(p1);
      setDone(true);
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : 'Reset failed. The link may have expired.');
    } finally { setBusy(false); }
  }
  return <div className="grid min-h-screen bg-slate-50 lg:grid-cols-[1fr_1.05fr]">
    <div className="flex flex-col px-5 py-7 sm:px-12 lg:px-16"><div onClick={() => go('landing')}><Logo/></div>
      <div className="mx-auto my-auto w-full max-w-md py-12">
        {checking ? <div className="space-y-3 py-12">
          <div className="h-8 w-2/3 animate-pulse rounded-lg bg-slate-200"/>
          <div className="h-4 w-full animate-pulse rounded bg-slate-100"/>
          <div className="h-4 w-4/5 animate-pulse rounded bg-slate-100"/>
          <p className="text-xs text-slate-400">Verifying your reset link...</p>
        </div>
        : done ? <div className="mt-4 space-y-5">
          <div className="grid size-12 place-items-center rounded-2xl bg-emerald-50 text-emerald-600"><Icon name="check"/></div>
          <h1 className="text-3xl font-bold tracking-[-.04em] text-slate-950">Password updated</h1>
          <p className="text-sm text-slate-500">Your password has been changed successfully. You can now log in with your new password.</p>
          <button onClick={() => go('login')} className="btn-primary w-full justify-center py-3">Go to Login</button>
        </div>
        : hasSession ? <div>
          <p className="text-sm font-semibold text-emerald-600">Secure reset</p>
          <h1 className="mt-2 text-3xl font-bold tracking-[-.04em] text-slate-950">Set a new password</h1>
          <form onSubmit={submit} className="mt-8 space-y-4">
            <PasswordField name="new_password" label="New password" autoComplete="new-password" hint="At least 8 characters, with a letter and a number." value={p1} onChange={setP1}/>
            <PasswordField name="confirm_password" label="Confirm new password" autoComplete="new-password" value={p2} onChange={setP2}/>
            {p1 && <div className="flex gap-2 text-[10px]">{['8+ characters','Has a letter','Has a number'].map((t, i) => <span key={t} className={'rounded-full px-2 py-1 font-semibold ' + (rules[i] ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-400')}>{rules[i] ? '\u2713 ' : ''}{t}</span>)}</div>}
            {p2 && !match && <p className="rounded-lg bg-amber-50 p-2.5 text-[11px] font-medium text-amber-700">Passwords do not match yet.</p>}
            {err && <p className="rounded-lg bg-rose-50 p-2.5 text-[11px] font-medium text-rose-700">{err}</p>}
            <button disabled={busy || !strong || !match} className="mt-2 w-full rounded-xl bg-emerald-600 py-3.5 text-sm font-semibold text-white shadow-lg shadow-emerald-600/15 hover:bg-emerald-700 disabled:opacity-50">{busy ? 'Updating password...' : 'Update password'}</button>
          </form>
        </div>
        : <div className="mt-4 space-y-5">
          <div className="grid size-12 place-items-center rounded-2xl bg-rose-50 text-rose-600"><Icon name="alert"/></div>
          <h1 className="text-3xl font-bold tracking-[-.04em] text-slate-950">Link invalid or expired</h1>
          <p className="text-sm leading-6 text-slate-500">This password reset link is invalid or has expired. Request a new one and try again within the time limit.</p>
          <button onClick={() => go('forgot')} className="btn-primary w-full justify-center py-3">Request a new reset link</button>
          <button onClick={() => go('login')} className="w-full py-2 text-center text-xs font-semibold text-slate-500 hover:text-emerald-600">Back to Login</button>
        </div>}
      </div></div>
    <AuthAside/>
  </div>;
}

function AuthAside() {
  return <div className="relative hidden overflow-hidden bg-slate-950 p-16 text-white lg:flex lg:flex-col lg:justify-between"><div className="absolute -right-24 -top-24 size-96 rounded-full bg-emerald-500/20 blur-3xl"/><div/><div className="relative"><div className="grid size-12 place-items-center rounded-2xl bg-emerald-500/15 text-emerald-400"><Icon name="sparkle" size={25}/></div><blockquote className="mt-7 max-w-xl text-3xl font-semibold leading-[1.35] tracking-[-.03em]">&ldquo;We stopped arguing about bills in the first month. Everyone knows exactly what they owe and when.&rdquo;</blockquote><div className="mt-7 flex items-center gap-3"><div className="grid size-10 place-items-center rounded-full bg-emerald-600 text-xs font-bold">HP</div><div><p className="text-sm font-semibold">Household treasurer, KL</p><p className="text-xs text-slate-400">HousePay community member</p></div></div></div><p className="relative text-xs text-slate-500">Trusted by shared households across Malaysia</p></div>;
}

function Onboarding({ go, onDone }: { go: (p: Page) => void; onDone: (role: 'treasurer' | 'member') => void }) {
  const [mode, setMode] = useState<'choose'|'create'|'join'>('choose');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [newCode, setNewCode] = useState('');
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      const form = new FormData(e.currentTarget);
      if (mode === 'create') {
        const code = await createHousehold(String(form.get('hname')), String(form.get('haddress')));
        setNewCode(code);
        onDone('treasurer');
        go('overview');
      } else {
        await joinHousehold(String(form.get('code')));
        onDone('member');
        go('member');
      }
    } catch (e2) { setErr(e2 instanceof Error ? e2.message : 'Something went wrong'); }
    finally { setBusy(false); }
  }
  return <div className="min-h-screen bg-slate-50 px-5 py-7"><div className="mx-auto max-w-5xl"><div onClick={async()=>{await signOut();go('landing')}} title="Log out" role="button" aria-label="Log out and return to home"><Logo/></div><div className="mx-auto mt-20 max-w-2xl text-center"><div className="mx-auto grid size-12 place-items-center rounded-2xl bg-emerald-100 text-emerald-600"><Icon name="home"/></div><h1 className="mt-5 text-3xl font-bold tracking-[-.04em] text-slate-950">{mode==='choose'?'Set up your household':mode==='create'?'Create a new household':'Join your household'}</h1><p className="mt-2 text-sm text-slate-500">{mode==='choose'?'Create a new shared space or join your housemates.':'You can update these details later in settings.'}</p></div>
    {mode==='choose'?<div className="mx-auto mt-10 grid max-w-2xl gap-4 sm:grid-cols-2"><button onClick={()=>setMode('create')} className="group rounded-2xl border-2 border-transparent bg-white p-7 text-left shadow-sm hover:border-emerald-500 hover:shadow-lg"><div className="grid size-11 place-items-center rounded-xl bg-emerald-50 text-emerald-600"><Icon name="plus"/></div><h2 className="mt-5 font-bold text-slate-900">Create a house</h2><p className="mt-2 text-xs leading-5 text-slate-500">Set up a new household and invite your housemates.</p><span className="mt-5 flex items-center gap-1 text-xs font-semibold text-emerald-600">Continue <Icon name="arrow" size={14}/></span></button><button onClick={()=>setMode('join')} className="group rounded-2xl border-2 border-transparent bg-white p-7 text-left shadow-sm hover:border-emerald-500 hover:shadow-lg"><div className="grid size-11 place-items-center rounded-xl bg-blue-50 text-blue-600"><Icon name="users"/></div><h2 className="mt-5 font-bold text-slate-900">Join a house</h2><p className="mt-2 text-xs leading-5 text-slate-500">Use an invite code shared by your house treasurer.</p><span className="mt-5 flex items-center gap-1 text-xs font-semibold text-emerald-600">Continue <Icon name="arrow" size={14}/></span></button></div>
    :<form onSubmit={submit} className="mx-auto mt-9 max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">{mode==='create'?<><label className="label">House name<input required name="hname" className="field" defaultValue="Rumah Harmoni"/></label><label className="label">House address<textarea required name="haddress" className="field h-24 py-3" defaultValue="12, Jalan Universiti, 50603 Kuala Lumpur"/></label><div className="rounded-xl bg-emerald-50 p-4"><p className="text-xs font-semibold text-emerald-800">{newCode?`Your invitation code is`:'A unique invitation code (HP-XXXXX) will be generated for you'}</p>{newCode&&<p className="mt-1 font-mono text-xl font-bold tracking-[.2em] text-emerald-700">{newCode}</p>}</div></>:<><label className="label">Invitation code<input required name="code" className="field text-center font-mono text-lg tracking-[.18em]" placeholder="HP-XXXXX"/></label><p className="rounded-xl bg-blue-50 p-3 text-xs leading-5 text-blue-700">Ask your house treasurer for the unique invitation code.</p></>}{err&&<p className="mt-3 rounded-lg bg-rose-50 p-2.5 text-[11px] font-medium text-rose-700">{err}</p>}<button disabled={busy} className="mt-5 w-full rounded-xl bg-emerald-600 py-3.5 text-sm font-semibold text-white disabled:opacity-50">{busy?'Please wait…':mode==='create'?'Create household':'Join household'}</button><button type="button" onClick={()=>setMode('choose')} className="mt-3 w-full py-2 text-xs font-semibold text-slate-500">Go back</button></form>}</div></div>;
}

function StatCard({ label, value, hint, icon, tone = 'emerald' }: { label:string;value:string;hint:string;icon:IconName;tone?:string }) {
  const colors:Record<string,string>={emerald:'bg-emerald-50 text-emerald-600',blue:'bg-blue-50 text-blue-600',amber:'bg-amber-50 text-amber-600',violet:'bg-violet-50 text-violet-600'};
  return <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-[0_2px_8px_rgba(15,23,42,.03)]"><div className="flex items-start justify-between"><div><p className="text-xs font-medium text-slate-500">{label}</p><p className="mt-2 text-2xl font-bold tracking-[-.035em] text-slate-900">{value}</p></div><div className={`grid size-10 place-items-center rounded-xl ${colors[tone]}`}><Icon name={icon} size={19}/></div></div><p className="mt-4 text-[11px] text-slate-400">{hint}</p></div>;
}

// ===== TASK 4: Real Monthly Expenses chart (no hardcoded values) =====
function MonthlyExpensesChart({ bills }: { bills: DbBill[] }) {
  const [range, setRange] = useState<'3'|'6'|'12'|'all'>('6');
  const [cat, setCat] = useState<'All'|'House Rent'|'Electricity'|'Water'>('All');
  const byMonth = new Map<string, { total: number; cats: Map<string, number> }>();
  for (const b of bills) {
    const ym = (b.billing_month || '').slice(0, 7);
    if (!ym) continue;
    if (cat !== 'All' && b.category !== cat) continue;
    const e = byMonth.get(ym) ?? { total: 0, cats: new Map() };
    e.total = rm(e.total + Number(b.amount));
    e.cats.set(b.category, rm((e.cats.get(b.category) ?? 0) + Number(b.amount)));
    byMonth.set(ym, e);
  }
  const months = [...byMonth.keys()].sort();
  const shown = range === 'all' ? months : months.slice(-Number(range));
  const maxTotal = Math.max(...shown.map(m => byMonth.get(m)!.total), 1);
  const COLORS: Record<string, string> = { 'House Rent': '#0ea5e9', 'Electricity': '#f59e0b', 'Water': '#10b981', 'Internet': '#8b5cf6', 'Household Supplies': '#f43f5e', 'Other Expenses': '#64748b' };
  const label = (ym: string) => new Date(ym + '-01T00:00:00').toLocaleDateString('en-GB', { month: 'short', year: '2-digit' });
  const totals = shown.map(m => byMonth.get(m)!.total);
  const current = totals[totals.length - 1] ?? 0;
  const prev = totals.length > 1 ? totals[totals.length - 2] : null;
  const changePct = prev !== null && prev > 0 ? Math.round((current - prev) / prev * 100) : null;
  const avg = totals.length ? rm(totals.reduce((a, v) => a + v, 0) / totals.length) : 0;
  const catTotals = new Map<string, number>();
  for (const m of shown) for (const [c, v] of byMonth.get(m)!.cats) catTotals.set(c, rm((catTotals.get(c) ?? 0) + v));
  const topCat = [...catTotals.entries()].sort((a, b) => b[1] - a[1])[0];
  return <div className="card">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div><h2 className="section-title">Monthly expenses</h2><p className="section-sub">Real household bills from the database</p></div>
      <div className="flex gap-2">
        <select value={range} onChange={e => setRange(e.target.value as typeof range)} className="select-small" aria-label="Month range">
          <option value="3">Last 3 months</option><option value="6">Last 6 months</option>
          <option value="12">Last 12 months</option><option value="all">All available months</option>
        </select>
        <select value={cat} onChange={e => setCat(e.target.value as typeof cat)} className="select-small" aria-label="Category">
          <option value="All">All categories</option><option value="House Rent">House Rent only</option>
          <option value="Electricity">Electricity only</option><option value="Water">Water only</option>
        </select>
      </div>
    </div>
    {shown.length === 0
      ? <div className="mt-8 rounded-2xl border border-dashed border-slate-200 p-10 text-center"><Icon name="chart" size={28}/><p className="mt-3 text-sm font-semibold text-slate-500">No expense records yet</p><p className="mt-1 text-xs text-slate-400">Create your first monthly bill to see the trend here.</p></div>
      : <>
    <div className="mt-8 flex h-56 items-end gap-3 sm:gap-6">
      {shown.map(m => {
        const e = byMonth.get(m)!;
        return <div key={m} className="flex h-full flex-1 flex-col justify-end" title={label(m) + ': RM ' + e.total.toFixed(2)}>
          <div className="flex flex-1 items-end justify-center">
            <div className="relative w-full max-w-[40px]" style={{ height: (e.total / maxTotal * 100) + '%' }}>
              {[...e.cats.entries()].map(([c, v]) => (
                <div key={c} className="absolute bottom-0 w-full rounded-t-sm" style={{ height: (v / e.total * 100) + '%', background: COLORS[c] ?? '#94a3b8', minHeight: 2 }} title={c + ': RM ' + v.toFixed(2)}/>
              ))}
            </div>
          </div>
          <p className="mt-3 text-center text-[10px] font-medium text-slate-400">{label(m)}</p>
          <p className="text-center text-[9px] font-semibold text-slate-500">RM {e.total.toFixed(2)}</p>
        </div>;
      })}
    </div>
    <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-[10px] sm:grid-cols-4">
      <div><p className="text-slate-400">This month</p><b className="mt-1 block text-sm text-slate-800">RM {current.toFixed(2)}</b></div>
      <div><p className="text-slate-400">vs previous month</p><b className={'mt-1 block text-sm ' + (changePct === null ? 'text-slate-400' : changePct > 0 ? 'text-rose-600' : 'text-emerald-600')}>{changePct === null ? 'n/a' : (changePct > 0 ? '+' : '') + changePct + '%'}</b></div>
      <div><p className="text-slate-400">Monthly average</p><b className="mt-1 block text-sm text-slate-800">RM {avg.toFixed(2)}</b></div>
      <div><p className="text-slate-400">Top category</p><b className="mt-1 block text-sm text-slate-800">{topCat ? topCat[0] : '—'}</b></div>
    </div>
    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-slate-100 pt-3 text-[10px] text-slate-500">
      {[...catTotals.entries()].map(([c, v]) => <span key={c} className="flex items-center gap-1.5"><i className="size-2 rounded-full" style={{ background: COLORS[c] ?? '#94a3b8' }}/>{c} · RM {v.toFixed(2)}</span>)}
    </div>
    </>}
  </div>;
}

function Overview({ openModal, householdBills, go, memberBills, pending, records, memberCount, houseMembers, firstName, monthlyDbBills }: { openModal:(x:ModalType)=>void; householdBills:Bill[];go:(p:Page)=>void;memberBills:MemberBill[];pending:PendingPayment;records:PaymentRecord[];memberCount:number;houseMembers:HouseMember[];firstName:string;monthlyDbBills:DbBill[] }) {
  const totalBilled=rm(householdBills.reduce((s,b)=>s+b.amount,0));
  const collected=rm(memberBills.reduce((s,b)=>s+b.paid,0));
  const outstanding=rm(Math.max(0,memberBills.reduce((s,b)=>s+Math.max(0,b.original-b.paid),0)));
  const collectionPct=totalBilled?Math.min(100,Math.round(collected/totalBilled*100)):0;
  return <><div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="text-sm text-slate-500">{new Date().toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</p><h1 className="mt-1 text-2xl font-bold tracking-[-.035em] text-slate-950">{firstName?`Good morning, ${firstName}`:'Welcome back'}</h1><p className="mt-1 text-xs text-slate-400">Here’s what’s happening at your household.</p></div><div className="flex flex-wrap gap-2"><button onClick={()=>go('payments')} className="btn-secondary">Review Payments</button><button onClick={()=>openModal('scan')} className="btn-secondary"><Icon name="sparkle" size={16}/> AI Scan Bill</button><button onClick={()=>openModal('bill')} className="btn-primary"><Icon name="plus" size={16}/> Add New Bill</button></div></div>
    <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><StatCard label="Total Monthly Bills" value={`RM ${totalBilled.toFixed(2)}`} hint={`${householdBills.length} bills this month`} icon="bill"/><StatCard label="Total Payment Collected" value={`RM ${collected.toFixed(2)}`} hint={`${collectionPct}% collection rate`} icon="wallet" tone="blue"/><StatCard label="Total Outstanding Balance" value={`RM ${outstanding.toFixed(2)}`} hint="Across unpaid member balances" icon="clock" tone="amber"/><StatCard label="Total House Members" value={String(memberCount)} hint="From your household roster" icon="users" tone="violet"/></div>
    {pending&&<button onClick={()=>go('payments')} className="mt-5 flex w-full items-center gap-4 rounded-2xl border border-blue-200 bg-blue-50 p-4 text-left"><span className="grid size-10 place-items-center rounded-xl bg-blue-600 text-white"><Icon name="sparkle" size={18}/></span><div className="flex-1"><p className="text-xs font-bold text-blue-950">1 payment pending AI-assisted verification</p><p className="mt-1 text-[10px] text-blue-700">Expected RM {pending.amount.toFixed(2)} from a house member</p></div><Icon name="arrow" size={16}/></button>}
    <div className="mt-5 grid gap-5 xl:grid-cols-[1.45fr_.8fr]">
      <MonthlyExpensesChart bills={monthlyDbBills}/>
      <div className="card"><div><h2 className="section-title">Monthly payment collection</h2><p className="section-sub">March 2025 · confirmed payments only</p></div><div className="mx-auto mt-7 grid size-40 place-items-center rounded-full" style={{background:`conic-gradient(#059669 0 ${collectionPct}%,#e2e8f0 ${collectionPct}%)`}}><div className="grid size-28 place-items-center rounded-full bg-white text-center"><div><p className="text-3xl font-bold text-slate-900">{collectionPct}%</p><p className="text-[10px] text-slate-400">collected</p></div></div></div><div className="mt-7 flex justify-between rounded-xl bg-slate-50 p-4"><div><p className="text-[10px] text-slate-400">Collected</p><p className="mt-1 text-sm font-bold text-emerald-600">RM {collected.toFixed(2)}</p></div><div className="text-right"><p className="text-[10px] text-slate-400">Remaining</p><p className="mt-1 text-sm font-bold text-slate-900">RM {outstanding.toFixed(2)}</p></div></div>{records[0]&&<p className="mt-3 text-center text-[9px] text-slate-400">Latest: RM {records[0].amount.toFixed(2)} · {records[0].status}</p>}</div>
    </div>
    <div className="mt-5 grid gap-5 xl:grid-cols-[1.15fr_1fr]">
      <div className="card"><div className="flex items-center justify-between"><div><h2 className="section-title">Member payment status</h2><p className="section-sub">Current collection overview</p></div><button onClick={()=>go('members')} className="link">View all</button></div><div className="mt-4 overflow-x-auto"><table><thead><tr><th>Member</th><th>Outstanding</th><th>Status</th></tr></thead><tbody>{houseMembers.slice(0,4).map(m=>{const status=m.outstanding<=0.005&&m.commitment>0?'Paid':m.paid>0?'Partially Paid':m.commitment>0?'Unpaid':'No bills';const initials=m.full_name.split(' ').map(w=>w[0]).slice(0,2).join('').toUpperCase()||'M';return <tr key={m.user_id}><td><div className="flex items-center gap-3"><span className="grid size-8 place-items-center rounded-full bg-slate-100 text-[10px] font-bold text-slate-600">{initials}</span><span className="font-medium text-slate-700">{m.full_name}</span></div></td><td>RM {m.outstanding.toFixed(2)}</td><td><Status value={status}/></td></tr>})}{houseMembers.length===0&&<tr><td colSpan={3}><p className="py-6 text-center text-xs text-slate-400">No members yet.</p></td></tr>}</tbody></table></div></div>
      <div className="card"><div className="flex items-center justify-between"><div><h2 className="section-title">Upcoming deadlines</h2><p className="section-sub">Bills due soon</p></div><button onClick={()=>go('bills')} className="link">View bills</button></div><div className="mt-4 space-y-2">{householdBills.slice(1,4).map((b,i)=><div key={b.name} className="flex items-center gap-3 rounded-xl border border-slate-100 p-3"><div className={`grid size-9 place-items-center rounded-lg ${i===0?'bg-amber-50 text-amber-600':'bg-slate-50 text-slate-500'}`}><Icon name="calendar" size={17}/></div><div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold text-slate-700">{b.name}</p><p className="mt-0.5 text-[10px] text-slate-400">Due {b.due}</p></div><p className="text-xs font-bold text-slate-800">RM {b.amount.toFixed(2)}</p></div>)}</div></div>
    </div></>;
}

function Bills({ openModal, toast, householdBills, deleteBill, editBill, memberBills }: { openModal:(x:ModalType)=>void;toast:(x:string)=>void;householdBills:Bill[];deleteBill:(name:string)=>void;editBill:(name:string)=>void;memberBills:MemberBill[] }) {
  const [search,setSearch]=useState('');
  const [statusFilter,setStatusFilter]=useState('All statuses');
  const shown=householdBills.filter(b=>b.name.toLowerCase().includes(search.toLowerCase())&&(statusFilter==='All statuses'||b.status===statusFilter));
  const collected=rm(memberBills.reduce((s,b)=>s+b.paid,0));
  const outstanding=rm(Math.max(0,memberBills.reduce((s,b)=>s+Math.max(0,b.original-b.paid),0)));
  const next=householdBills.filter(b=>b.status!=='Paid')[0];
  return <><PageHead title="Monthly Bills" subtitle="Create, split, and track all household bills." actions={<><button onClick={()=>openModal('scan')} className="btn-secondary"><Icon name="scan" size={16}/> AI Scan Bill</button><button onClick={()=>openModal('bill')} className="btn-primary"><Icon name="plus" size={16}/> Add New Bill</button></>}/><div className="mt-6 grid gap-4 sm:grid-cols-3"><StatCard label="Bills this month" value={`RM ${rm(householdBills.reduce((sum,b)=>sum+b.amount,0)).toFixed(2)}`} hint={`Across ${householdBills.length} active bills`} icon="bill"/><StatCard label="Collected" value={`RM ${collected.toFixed(2)}`} hint={`RM ${outstanding.toFixed(2)} outstanding`} icon="wallet" tone="blue"/><StatCard label="Next deadline" value={next?next.due.replace(/^\d{2} /,'').slice(0,6):'—'} hint={next?next.name:'No outstanding bills'} icon="calendar" tone="amber"/></div><div className="card mt-5"><div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div className="search"><Icon name="search" size={15}/><input placeholder="Search bills..." value={search} onChange={e=>setSearch(e.target.value)}/></div><div className="flex gap-2"><select className="select-small"><option>All months</option></select><select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)} className="select-small"><option>All statuses</option><option>Paid</option><option>Collecting</option><option>Pending</option></select></div></div>
    <div className="mt-4 hidden overflow-x-auto sm:block"><table className="min-w-[800px]"><thead><tr><th>Bill</th><th>Category</th><th>Amount</th><th>Due date</th><th>Payment progress</th><th>Status</th><th/></tr></thead><tbody>{shown.map(b=><tr key={b.name}><td className="font-semibold text-slate-800">{b.name}</td><td>{b.category}</td><td className="font-semibold">RM {b.amount.toFixed(2)}</td><td>{b.due}</td><td><div className="flex items-center gap-2"><div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500" style={{width:`${b.progress}%`}}/></div><span className="text-[10px]">{b.progress}%</span></div></td><td><Status value={b.status}/></td><td><div className="flex gap-1"><button title="View" className="icon-btn" onClick={()=>toast(`${b.name} — RM ${b.amount.toFixed(2)} due ${b.due}`)}><Icon name="eye" size={15}/></button><button title="Edit" className="icon-btn" onClick={()=>editBill(b.name)}><Icon name="edit" size={15}/></button><button onClick={()=>{deleteBill(b.name);toast(`${b.name} deleted`)}} title="Delete" className="icon-btn hover:text-rose-600"><Icon name="trash" size={15}/></button></div></td></tr>)}</tbody></table>{shown.length===0&&<p className="py-10 text-center text-xs text-slate-400">No bills match your search.</p>}</div>
    <div className="mt-4 space-y-3 sm:hidden">{shown.map(b=><div key={b.name} className="rounded-2xl border border-slate-100 bg-slate-50/70 p-4"><div className="flex items-start gap-3"><span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white text-emerald-600 shadow-sm"><Icon name="bill" size={18}/></span><div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold text-slate-900">{b.name}</p><p className="mt-1 text-[10px] text-slate-400">{b.category} · Due {b.due}</p></div><p className="text-xs font-bold">RM {b.amount.toFixed(2)}</p></div><div className="mt-4 flex items-center gap-3"><div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200"><div className="h-full bg-emerald-500" style={{width:`${b.progress}%`}}/></div><span className="text-[10px] font-semibold text-slate-500">{b.progress}%</span><Status value={b.status}/></div><div className="mt-3 flex justify-end gap-1"><button title="Edit" className="icon-btn" onClick={()=>editBill(b.name)}><Icon name="edit" size={15}/></button><button onClick={()=>{deleteBill(b.name);toast(`${b.name} deleted`)}} title="Delete" className="icon-btn hover:text-rose-600"><Icon name="trash" size={15}/></button></div></div>)}</div>
  </div></>;
}

function QrCard({ toast }: { toast:(x:string)=>void }) {
  return <div className="card"><div className="flex items-center justify-between"><div><h2 className="section-title">Payment account details</h2><p className="section-sub">Shown to members on the Pay Bills page.</p></div><span className="rounded-lg bg-emerald-50 px-2 py-1 text-[9px] font-bold text-emerald-700">FPX / Transfer</span></div>
    <div className="mt-4 space-y-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 text-[10px]"><div className="flex justify-between"><span className="text-slate-400">Account holder</span><b>Aisyah Noor</b></div><div className="flex justify-between"><span className="text-slate-400">Bank</span><b>Maybank</b></div><div className="flex justify-between"><span className="text-slate-400">Account number</span><b className="font-mono">1622 3344 5566</b></div><div className="flex justify-between"><span className="text-slate-400">Payment instructions</span><b className="text-right">Transfer the exact amount, keep the receipt</b></div></div>
    <p className="mt-2 rounded-lg bg-amber-50 p-2 text-[9px] font-semibold text-amber-700">⚠ Demo data — these bank details are placeholders. They will come from household_settings in the database (planned).</p>
    <button onClick={()=>toast('Payment details saved (simulated)')} className="btn-primary mt-4 w-full justify-center">Save changes</button>
  </div>;
}

function ReceiptReviewCard({ receipt, onReview, clearReceipt, go }: { receipt:NonNullable<ReceiptSubmission>;onReview:()=>void;clearReceipt:()=>void;go:(p:Page)=>void }) {
  return <div className="mt-5 flex flex-col justify-between gap-4 rounded-3xl border border-violet-200 bg-gradient-to-r from-violet-50 to-white p-5 sm:flex-row sm:items-center"><div className="flex items-center gap-4"><span className="grid size-11 place-items-center rounded-xl bg-violet-600 text-white"><Icon name="sparkle" size={20}/></span><div><div className="flex items-center gap-2"><p className="text-sm font-bold">Payment receipt awaiting AI review</p><Status value="AI Extracted"/></div><p className="mt-1 text-[10px] text-slate-500">{receipt.fileName} · AI extracted RM {receipt.amount.toFixed(2)} · Ref {receipt.reference}</p><p className="mt-1 text-[9px] text-amber-700">Simulated AI extraction — not proof of an actual bank transfer. Confirm the money received before approving.</p></div></div><div className="flex gap-2"><button onClick={clearReceipt} className="btn-secondary">Dismiss</button><button onClick={onReview} className="btn-primary justify-center">AI Receipt Review <Icon name="arrow" size={14}/></button></div></div>;
}

function ReceiptReviewModal({ receipt, close, onConfirm, toast }: { receipt:NonNullable<ReceiptSubmission>;close:()=>void;onConfirm:(actual:number)=>void;toast:(x:string)=>void }) {
  const [actual,setActual]=useState(receipt.amount);
  const [txDate,setTxDate]=useState(receipt.date);
  const [txRef,setTxRef]=useState(receipt.reference);
  return <Modal title="AI Receipt Review" subtitle="Compare the AI-extracted receipt with the amount you actually received." close={close}><div className="rounded-xl border border-violet-100 bg-violet-50 p-3"><div className="flex items-center justify-between text-[10px] font-semibold text-violet-800"><span className="flex items-center gap-2"><Icon name="sparkle" size={14}/> Simulated AI extraction complete</span><span>98% confidence</span></div><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-violet-100"><div className="h-full w-[98%] rounded-full bg-violet-600"/></div></div>
    <div className="mt-4 grid gap-4 sm:grid-cols-2"><div className="rounded-2xl bg-slate-50 p-4"><p className="text-[10px] font-semibold text-slate-500">Receipt file (simulated preview)</p><div className="mt-2 grid h-28 place-items-center rounded-xl border border-dashed border-slate-200 bg-white text-slate-300"><Icon name="bill" size={28}/></div><p className="mt-2 truncate text-[9px] text-slate-400">{receipt.fileName}</p></div><div className="grid gap-3"><div><p className="text-[10px] text-slate-400">AI extracted amount</p><p className="text-lg font-bold">RM {receipt.amount.toFixed(2)}</p></div><label className="label">Transaction date (editable)<input className="field" value={txDate} onChange={e=>setTxDate(e.target.value)}/></label><label className="label">Reference number (editable)<input className="field font-mono" value={txRef} onChange={e=>setTxRef(e.target.value)}/></label><div><p className="text-[10px] text-slate-400">Recipient</p><p className="text-sm font-semibold">AMIR HAKIM — Rumah Harmoni</p></div></div></div>
    <p className="mt-3 rounded-lg bg-amber-50 p-3 text-[9px] leading-4 text-amber-800"><b>Prototype notice:</b> AI extraction is simulated and is <b>not proof of an actual bank transaction</b>. Enter the amount you truly received, then confirm. Anything less than the outstanding balance is approved as a partial payment.</p>
    <label className="label mt-4">Amount actually received (RM)<input type="number" min="0" step="0.01" className="field" value={actual} onChange={e=>setActual(rm(Math.max(0,Number(e.target.value))))}/></label>
    <div className="mt-4 rounded-2xl bg-slate-950 p-4 text-white"><div className="grid grid-cols-3 gap-3 text-center"><div><p className="text-[9px] text-slate-400">AI extracted</p><p className="mt-1 text-sm font-bold">RM {receipt.amount.toFixed(2)}</p></div><div><p className="text-[9px] text-slate-400">Confirmed received</p><p className="mt-1 text-sm font-bold text-emerald-400">RM {actual.toFixed(2)}</p></div><div><p className="text-[9px] text-slate-400">Difference</p><p className="mt-1 text-sm font-bold">RM {rm(actual-receipt.amount).toFixed(2)}</p></div></div></div>
    <div className="mt-5 grid grid-cols-2 gap-2"><button onClick={()=>{toast('Kept for manual review — payment remains pending');close()}} className="btn-secondary justify-center">Request Manual Review</button><button disabled={actual<=0} onClick={()=>{onConfirm(actual);toast(`Payment of RM ${actual.toFixed(2)} confirmed`);close()}} className="btn-primary justify-center disabled:opacity-40"><Icon name="check" size={15}/> Confirm Payment</button></div></Modal>;
}

function Payments({ toast, pending, confirmPayment, records, outstanding, receipt, clearReceipt, pendingPaymentId }: { toast:(x:string)=>void;pending:PendingPayment;confirmPayment:(p:{paymentId:string;actual:number})=>void;records:PaymentRecord[];outstanding:number;receipt:ReceiptSubmission;clearReceipt:()=>void;pendingPaymentId?:string }) {
  const [reviewing,setReviewing]=useState(false);
  const [aiReviewing,setAiReviewing]=useState(false);
  const [actual,setActual]=useState(pending?.amount||100);
  return <><PageHead title="Payment Management" subtitle="FPX transaction verification, receipt review and household payment tracking." actions={<button onClick={()=>toast('Payments exported as CSV (simulated)')} className="btn-secondary"><Icon name="download" size={16}/> Export payments</button>}/><div className="mt-6 grid gap-4 sm:grid-cols-3"><StatCard label="Confirmed payments" value={`${records.filter(r=>r.status==='Paid'||r.status==='Partially Paid').length}`} hint="Transactions verified by Treasurer" icon="check"/><StatCard label="Pending verification" value={pending?'1':'0'} hint="FPX & receipts awaiting review" icon="clock" tone="blue"/><StatCard label="Outstanding" value={`RM ${outstanding.toFixed(2)}`} hint="Current resident balance" icon="alert" tone="amber"/></div>
    <div className="mt-5 grid gap-5 xl:grid-cols-[1fr_340px]"><div>
    {receipt&&<ReceiptReviewCard receipt={receipt} onReview={()=>setAiReviewing(true)} clearReceipt={clearReceipt} go={toast}/>}
    {pending&&pendingPaymentId&&<div className="mt-5 flex flex-col justify-between gap-4 rounded-3xl border border-blue-200 bg-gradient-to-r from-blue-50 to-white p-5 sm:flex-row sm:items-center"><div className="flex items-center gap-4"><span className="grid size-11 place-items-center rounded-xl bg-blue-600 text-white"><Icon name="sparkle" size={20}/></span><div><div className="flex items-center gap-2"><p className="text-sm font-bold">{pending.source} payment ready for verification</p><Status value="Pending Verification"/></div><p className="mt-1 text-[10px] text-slate-500">Reference {pending.reference} · Expected RM {pending.amount.toFixed(2)} · {pending.categories.join(', ')}</p></div></div><button onClick={()=>{setActual(pending.amount);setReviewing(true)}} className="btn-primary justify-center">Review {pending.source} Payment <Icon name="arrow" size={14}/></button></div>}
    <PaymentHistoryTable records={records}/>
    </div><div className="space-y-5"><QrCard toast={toast}/></div></div>
    {reviewing&&pending&&<Modal title="FPX Transaction Review" subtitle="Review the simulated FPX response before confirming the transaction." close={()=>setReviewing(false)}><div className="rounded-xl border border-blue-100 bg-blue-50 p-3"><div className="flex items-center justify-between text-[10px] font-semibold text-blue-800"><span className="flex items-center gap-2"><Icon name="sparkle" size={14}/> FPX response received</span><span>Gateway response</span></div><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-blue-100"><div className="h-full w-[96%] rounded-full bg-blue-600"/></div></div><p className="mt-3 rounded-lg bg-amber-50 p-3 text-[9px] leading-4 text-amber-800"><b>Prototype notice:</b> This is a simulated FPX response. No real banking transaction has been processed. Confirm the details before updating the household record.</p><div className="mt-4 grid gap-4 sm:grid-cols-[.75fr_1.25fr]"><div className="flex min-h-56 flex-col items-center justify-center rounded-2xl bg-slate-100 text-slate-400"><Icon name="bill" size={34}/><p className="mt-2 text-[10px]">Simulated FPX gateway response</p></div><div className="grid gap-3 sm:grid-cols-2"><label className="label">Transaction amount<input type="number" min=".01" step=".01" className="field" value={actual} onChange={e=>setActual(rm(Math.max(0,Number(e.target.value))))}/></label><label className="label">Transaction date<input className="field" defaultValue="19 Mar 2025"/></label><label className="label">Transaction time<input className="field" defaultValue="14:32:08"/></label><label className="label">Reference number<input className="field" defaultValue={pending.reference}/></label><label className="label">Sender name<input className="field" defaultValue="AISYAH NOOR"/></label><label className="label">Recipient name<input className="field" defaultValue="AMIR HAKIM"/></label><label className="label sm:col-span-2">Transaction status<select className="field"><option>Successful</option><option>Incomplete Response — Manual Review</option><option>Potential Duplicate Reference</option></select></label></div></div><div className="mt-4 rounded-2xl bg-slate-950 p-4 text-white"><div className="grid grid-cols-3 gap-3 text-center"><div><p className="text-[9px] text-slate-400">Expected</p><p className="mt-1 text-sm font-bold">RM {pending.amount.toFixed(2)}</p></div><div><p className="text-[9px] text-slate-400">Actual</p><p className="mt-1 text-sm font-bold text-emerald-400">RM {actual.toFixed(2)}</p></div><div><p className="text-[9px] text-slate-400">Difference</p><p className="mt-1 text-sm font-bold">RM {rm(actual-pending.amount).toFixed(2)}</p></div></div></div><div className="mt-4"><p className="text-xs font-semibold">Suggested allocation</p>{Object.entries(pending.allocation).map(([id,value])=><div key={id} className="mt-2 flex justify-between rounded-lg bg-slate-50 p-3 text-[10px]"><span>{id}</span><b>RM {Math.min(value,actual).toFixed(2)}</b></div>)}</div><div className="mt-5 grid grid-cols-2 gap-2"><button onClick={()=>{toast('FPX transaction retained for manual review');setReviewing(false)}} className="btn-secondary justify-center">Request Manual Review</button><button disabled={actual<=0} onClick={()=>{if(pendingPaymentId)confirmPayment({paymentId:pendingPaymentId,actual});setReviewing(false)}} className="btn-primary justify-center disabled:opacity-40"><Icon name="check" size={15}/> Confirm Transaction</button></div></Modal>}
    {aiReviewing&&receipt&&<ReceiptReviewModal receipt={receipt} close={()=>setAiReviewing(false)} onConfirm={a=>{if(pendingPaymentId)confirmPayment({paymentId:pendingPaymentId,actual:a})}} toast={toast}/>}
  </>;
}

function Members({ toast, membership, houseMembers }: { toast:(x:string)=>void;membership:MyMembership|null;houseMembers:HouseMember[] }) {
  const code = membership?.invite_code || '·········';
  const colors=['bg-emerald-100 text-emerald-700','bg-violet-100 text-violet-700','bg-blue-100 text-blue-700','bg-amber-100 text-amber-700','bg-rose-100 text-rose-700','bg-teal-100 text-teal-700'];
  return <><PageHead title="House Members" subtitle={`Manage the people in ${membership?.household_name || 'your household'}.`} /><div className="mt-6 flex flex-col justify-between gap-4 rounded-2xl bg-slate-950 p-5 text-white sm:flex-row sm:items-center"><div><p className="text-xs text-slate-400">Household invitation code</p><p className="mt-2 font-mono text-2xl font-bold tracking-[.18em]">{code}</p></div><button onClick={()=>{navigator.clipboard?.writeText(code);toast('Invitation code copied')}} className="flex items-center justify-center gap-2 rounded-xl bg-white/10 px-4 py-3 text-xs font-semibold hover:bg-white/15"><Icon name="copy" size={15}/> Copy invite code</button></div><div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{houseMembers.map((m,i)=>{const initials=m.full_name.split(' ').map(w=>w[0]).slice(0,2).join('').toUpperCase()||'M';const status=m.outstanding<=0.005?(m.commitment>0?'Paid':'No bills'):m.paid>0?'Partially Paid':'Unpaid';return <div key={m.user_id} className="card"><div className="flex items-start justify-between"><span className={`grid size-12 place-items-center rounded-full text-sm font-bold ${colors[i%colors.length]}`}>{initials}</span><span className="rounded-lg bg-slate-100 px-2 py-1 text-[9px] font-bold text-slate-600">{m.role==='treasurer'?'Treasurer':'Resident'}</span></div><h3 className="mt-4 font-bold text-slate-900">{m.full_name}</h3><p className="mt-1 text-xs text-slate-400">{m.email}</p><div className="mt-5 flex items-end justify-between border-t border-slate-100 pt-4"><div><p className="text-[10px] text-slate-400">Outstanding</p><p className="mt-1 text-sm font-bold">RM {m.outstanding.toFixed(2)}</p><p className="text-[9px] text-slate-400">of RM {m.commitment.toFixed(2)} assigned</p></div><Status value={status}/></div></div>})}{houseMembers.length===0&&<p className="py-10 text-center text-xs text-slate-400 col-span-full">No members yet — share the invitation code above.</p>}</div></>;
}

function billStatus(b:MemberBill){const remaining=Math.max(0,b.original-b.paid);return remaining===0?'Paid':b.paid>0?'Partially Paid':'Unpaid'}

function MyBills({ memberBills, go }: { memberBills:MemberBill[];go:(p:Page)=>void }) {
  const remaining=rm(memberBills.reduce((s,b)=>s+Math.max(0,b.original-b.paid),0));
  return <><PageHead title="My Bills" subtitle="Track your individual share of every household bill." actions={<button onClick={()=>go('payBills')} className="btn-primary"><Icon name="card" size={15}/> Pay outstanding bills</button>}/><div className="mt-6 grid gap-4 sm:grid-cols-3"><StatCard label="Monthly commitment" value={`RM ${rm(memberBills.reduce((s,b)=>s+b.original,0)).toFixed(2)}`} hint={`${memberBills.length} bills this month`} icon="bill"/><StatCard label="Amount paid" value={`RM ${rm(memberBills.reduce((s,b)=>s+b.paid,0)).toFixed(2)}`} hint="Confirmed payments" icon="check" tone="blue"/><StatCard label="Outstanding balance" value={`RM ${remaining.toFixed(2)}`} hint={`${memberBills.filter(b=>b.original>b.paid).length} bills remaining`} icon="alert" tone="amber"/></div><div className="mt-5 grid gap-4 lg:grid-cols-2">{memberBills.map(b=>{const left=Math.max(0,b.original-b.paid);const progress=b.original?b.paid/b.original*100:0;return <div key={b.id} className="card"><div className="flex items-start gap-3"><span className="grid size-11 place-items-center rounded-xl bg-emerald-50 text-emerald-600"><Icon name="bill" size={19}/></span><div className="min-w-0 flex-1"><p className="font-semibold text-slate-900">{b.name}</p><p className="mt-1 text-[10px] text-slate-400">{b.month} · Due {b.due}</p></div><Status value={billStatus(b)}/></div><div className="mt-5 flex justify-between text-[10px]"><span className="text-slate-400">RM {b.paid.toFixed(2)} paid of RM {b.original.toFixed(2)}</span><b>RM {left.toFixed(2)} left</b></div><div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500" style={{width:`${progress}%`}}/></div></div>})}</div></>;
}

function PayBills({ memberBills, submitPayment, openReceipt, toast }: { memberBills:MemberBill[];submitPayment:(p:NonNullable<PendingPayment>)=>void;openReceipt:(ids:string[])=>void;toast:(x:string)=>void }) {
  const SERVICE_TAX_RATE=0.02; // 2% service tax on the payment subtotal
  const [selected,setSelected]=useState<string[]>([]);
  const [mode,setMode]=useState<'Full'|'Partial'>('Full');
  const [allocations,setAllocations]=useState<Record<string,number>>({});
  const [checkout,setCheckout]=useState(false);
  const [bank,setBank]=useState('');
  const outstanding=memberBills.filter(b=>b.original>b.paid);
  const chosen=outstanding.filter(b=>selected.includes(b.id));
  // Partial mode: any custom amount per bill, capped at the bill's outstanding balance.
  const allocation=Object.fromEntries(chosen.map(b=>[b.id,mode==='Full'?rm(b.original-b.paid):rm(Math.min(Math.max(0,Number(allocations[b.id]||0)),b.original-b.paid))]));
  const fullTotal=rm(chosen.reduce((s,b)=>s+rm(b.original-b.paid),0));
  const subtotal=rm(Object.values(allocation).reduce((s,v)=>s+v,0));
  const serviceTax=rm(subtotal*SERVICE_TAX_RATE);
  const total=rm(subtotal+serviceTax);
  const valid=chosen.length>0&&subtotal>0&&chosen.every(b=>allocation[b.id]<=b.original-b.paid);
  const toggle=(id:string)=>setSelected(current=>current.includes(id)?current.filter(x=>x!==id):[...current,id]);
  function proceed(){
    if(!bank)return;
    // DB stores the bill subtotal as `amount` (allocations must sum to it);
    // service tax is shown to the payer but not applied to bill balances.
    submitPayment({amount:subtotal,allocation,categories:chosen.map(b=>b.category),type:mode,reference:`FPX-${Date.now().toString().slice(-8)}`,source:'FPX'});
    toast(`FPX payment initiated via ${bank}`);
  }
  if(checkout)return <><PageHead title="FPX Payment Checkout" subtitle="Review your bills and continue securely through FPX." actions={<button onClick={()=>setCheckout(false)} className="btn-secondary">Back to bills</button>}/><div className="mt-6 grid gap-5 xl:grid-cols-[1.1fr_.9fr]"><div className="space-y-5"><div className="card"><h2 className="section-title">Selected bill summary</h2><div className="mt-4 divide-y divide-slate-100">{chosen.map(b=><div key={b.id} className="flex justify-between py-3 text-xs"><div><p className="font-semibold">{b.name}</p><p className="mt-1 text-[10px] text-slate-400">Outstanding RM {(b.original-b.paid).toFixed(2)}</p></div><div className="text-right"><p className="font-bold">RM {allocation[b.id].toFixed(2)}</p><p className="mt-1 text-[10px] text-slate-400">RM {(b.original-b.paid-allocation[b.id]).toFixed(2)} remaining</p></div></div>)}</div><div className="mt-4 space-y-2 rounded-xl bg-slate-950 p-4 text-white"><div className="flex justify-between text-[10px] text-slate-400"><span>{mode} Payment</span><span>Subtotal</span></div><div className="flex justify-between text-[10px] text-slate-400"><span>Service tax (2%)</span><span>RM {serviceTax.toFixed(2)}</span></div><div className="flex justify-between"><span className="text-xs">Total payable</span><b className="text-xl">RM {total.toFixed(2)}</b></div></div></div><div className="rounded-2xl border border-blue-100 bg-blue-50 p-4 text-[10px] leading-5 text-blue-800"><b>FPX secure redirect:</b> You will be redirected to your selected bank to authorise this payment. HousePay does not collect or store your online banking credentials.</div></div><div className="card h-fit"><div className="flex items-center justify-between"><div><h2 className="section-title">Pay with FPX</h2><p className="section-sub">Online banking for Malaysian banks</p></div><span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-[9px] font-bold text-emerald-700">FPX</span></div><label className="label mt-6">Select your bank<select value={bank} onChange={e=>setBank(e.target.value)} className="field"><option value="">Choose a participating bank</option>{['Maybank2u','CIMB Clicks','Bank Islam','RHB Now','Public Bank','Hong Leong Connect','AmOnline'].map(x=><option key={x}>{x}</option>)}</select></label><div className="mt-5 space-y-3 rounded-2xl bg-slate-50 p-4 text-[10px] text-slate-600"><div className="flex justify-between"><span>Merchant</span><b>HousePay · Your household</b></div><div className="flex justify-between"><span>Subtotal</span><b>RM {subtotal.toFixed(2)}</b></div><div className="flex justify-between"><span>Service tax (2%)</span><b>RM {serviceTax.toFixed(2)}</b></div><div className="flex justify-between"><span>Amount</span><b>RM {total.toFixed(2)}</b></div></div><label className="mt-5 flex items-start gap-2 text-[9px] leading-4 text-slate-500"><input type="checkbox" required className="mt-0.5 accent-emerald-600"/> I understand that I will be redirected to my bank’s secure FPX page to complete this payment.</label><button disabled={!bank} onClick={proceed} className="btn-primary mt-5 w-full justify-center py-3 disabled:pointer-events-none disabled:opacity-40">Proceed with FPX <Icon name="arrow" size={15}/></button><div className="mt-4 flex items-center justify-center gap-2 text-[9px] text-slate-400"><Icon name="shield" size={13}/> Secure bank authorisation · Prototype simulation</div></div></div></>;
  return <><PageHead title="Pay Bills" subtitle="Select one or more bills, then pay via FPX or scan the Treasurer's QR and upload your receipt."/><div className="mt-6 grid gap-5 xl:grid-cols-[1fr_340px]"><div className="space-y-3"><label className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs font-semibold"><input type="checkbox" checked={selected.length===outstanding.length&&outstanding.length>0} onChange={e=>setSelected(e.target.checked?outstanding.map(b=>b.id):[])} className="size-4 accent-emerald-600"/> Select all outstanding bills <span className="ml-auto text-emerald-600">RM {outstanding.reduce((s,b)=>s+b.original-b.paid,0).toFixed(2)}</span></label>{outstanding.map(b=>{const left=b.original-b.paid;const checked=selected.includes(b.id);const amount=Number(allocations[b.id]||0);return <div key={b.id} className={`rounded-2xl border bg-white p-4 transition ${checked?'border-emerald-500 ring-2 ring-emerald-100':'border-slate-200'}`}><div className="flex items-start gap-3"><input type="checkbox" checked={checked} onChange={()=>toggle(b.id)} className="mt-1 size-4 accent-emerald-600"/><span className="grid size-10 place-items-center rounded-xl bg-emerald-50 text-emerald-600"><Icon name="bill" size={18}/></span><div className="min-w-0 flex-1"><p className="text-xs font-semibold">{b.name}</p><p className="mt-1 text-[10px] text-slate-400">{b.category} · {b.month} · Due {b.due}</p></div><div className="text-right"><p className="text-sm font-bold">RM {left.toFixed(2)}</p><Status value={billStatus(b)}/></div></div><div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-[10px]"><div><p className="text-slate-400">Original</p><b>RM {b.original.toFixed(2)}</b></div><div><p className="text-slate-400">Paid</p><b>RM {b.paid.toFixed(2)}</b></div><div><p className="text-slate-400">Outstanding</p><b>RM {left.toFixed(2)}</b></div></div>{checked&&mode==='Partial'&&<label className="label mt-3">Custom amount for this bill<input type="number" min=".01" max={left} step=".01" value={amount||''} onChange={e=>setAllocations({...allocations,[b.id]:Number(e.target.value)})} className="field" placeholder={`Any amount up to RM ${left.toFixed(2)}`}/>{amount>0&&<span className="mt-2 block text-[10px] text-slate-500">Remaining on this bill after payment: <b>RM {Math.max(0,left-amount).toFixed(2)}</b></span>}</label>}</div>})}</div><div className="card h-fit xl:sticky xl:top-24"><div className="flex items-center justify-between"><h2 className="section-title">Payment summary</h2><span className="rounded-lg bg-emerald-50 px-2 py-1 text-[9px] font-bold text-emerald-700">FPX</span></div><div className="mt-4 grid grid-cols-2 gap-2"><button onClick={()=>setMode('Full')} className={`rounded-xl border p-3 text-xs font-semibold ${mode==='Full'?'border-emerald-500 bg-emerald-50 text-emerald-700':'border-slate-200'}`}>Full Payment</button><button onClick={()=>setMode('Partial')} className={`rounded-xl border p-3 text-xs font-semibold ${mode==='Partial'?'border-orange-400 bg-orange-50 text-orange-700':'border-slate-200'}`}>Partial Payment</button></div>{mode==='Partial'&&chosen.length>0&&<p className="mt-3 rounded-lg bg-orange-50 p-2 text-[9px] text-orange-700">Partial mode: type your own amount for each selected bill (up to its outstanding balance).</p>}
  <div className="mt-5 space-y-3 text-xs"><div className="flex justify-between text-slate-500"><span>{chosen.length} bills selected</span><span>RM {fullTotal.toFixed(2)} outstanding</span></div><div className="flex items-end justify-between border-t border-slate-100 pt-4"><span className="font-semibold">Subtotal</span><b>RM {subtotal.toFixed(2)}</b></div><div className="flex justify-between text-[10px] text-slate-400"><span>Service tax (2%)</span><b>RM {serviceTax.toFixed(2)}</b></div><div className="flex items-end justify-between"><span className="font-semibold">Total payable</span><b className="text-2xl">RM {total.toFixed(2)}</b></div><div className="flex justify-between text-[10px] text-slate-400"><span>Remaining after payment</span><b>RM {Math.max(0,fullTotal-subtotal).toFixed(2)}</b></div></div>{!valid&&chosen.length>0&&<p className="mt-3 rounded-lg bg-rose-50 p-2 text-[9px] text-rose-700">Enter a valid amount for each selected bill (must be more than RM 0 and not exceed the bill balance).</p>}<button disabled={!valid} onClick={()=>setCheckout(true)} className="btn-primary mt-5 w-full justify-center disabled:pointer-events-none disabled:opacity-40"><Icon name="card" size={14}/> Continue to FPX <Icon name="arrow" size={14}/></button><button disabled={!valid} onClick={()=>openReceipt(selected)} className="btn-secondary mt-2 flex w-full items-center justify-center gap-2 disabled:pointer-events-none disabled:opacity-40"><Icon name="upload" size={14}/> Upload FPX transfer receipt</button></div></div></>;
}

function PaymentHistoryTable({ records }: { records:PaymentRecord[] }) {
  return <div className="card"><div className="flex flex-wrap gap-2"><select className="select-small"><option>March 2025</option></select><select className="select-small"><option>All bill categories</option></select><select className="select-small"><option>All statuses</option></select><select className="select-small"><option>Full & Partial</option></select></div><div className="mt-4 overflow-x-auto"><table className="min-w-[850px]"><thead><tr><th>Transaction ID</th><th>Date</th><th>Member</th><th>Selected bills</th><th>Amount</th><th>Allocation</th><th>Balance after</th><th>Type</th><th>Source</th><th>Status</th></tr></thead><tbody>{records.map(r=><tr key={r.id}><td className="font-mono font-semibold">{r.id}</td><td>{r.date}</td><td>{r.member}</td><td>{r.categories.join(', ')}</td><td className="font-semibold">RM {r.amount.toFixed(2)}</td><td>{Object.values(r.allocation).map(x=>`RM ${x.toFixed(2)}`).join(' / ')}</td><td>RM {r.remaining.toFixed(2)}</td><td>{r.type}</td><td><span className="inline-flex rounded-full border border-slate-100 bg-slate-50 px-2.5 py-1 text-[10px] font-semibold text-slate-600">{r.source}</span></td><td><Status value={r.status}/></td></tr>)}</tbody></table>{records.length===0&&<p className="py-10 text-center text-xs text-slate-400">No transactions match these filters.</p>}</div></div>;
}

function PaymentHistory({ records, memberOnly=false, memberName='' }: { records:PaymentRecord[];memberOnly?:boolean;memberName?:string }) {
  const shown=memberOnly?records.filter(r=>r.member===memberName||memberName===''||r.member==='Member'):records;
  return <><PageHead title="Payment History" subtitle={memberOnly?'Your confirmed and pending transactions.':'All household payment transactions.'}/><div className="mt-6"><PaymentHistoryTable records={shown}/></div></>;
}

function Reports({ householdBills, records, monthlyDbBills }: { householdBills:Bill[];records:PaymentRecord[];monthlyDbBills:DbBill[] }) {
  const confirmed=records.filter(r=>r.status==='Paid'||r.status==='Partially Paid');
  const totalConfirmed=rm(confirmed.reduce((s,r)=>s+r.amount,0));
  const totalBilled=rm(householdBills.reduce((s,b)=>s+b.amount,0));
  const byCategory=Object.entries(householdBills.reduce((acc,b)=>{acc[b.category]=rm((acc[b.category]||0)+b.amount);return acc},{} as Record<string,number>));
  const maxCat=Math.max(...byCategory.map(([,v])=>v),1);
  return <><PageHead title="Financial Reports" subtitle="Household spending and collection summary." actions={<button className="btn-secondary"><Icon name="download" size={16}/> Export report (simulated)</button>}/><p className="mt-3 rounded-xl bg-blue-50 p-3 text-[10px] leading-4 text-blue-800"><b>Prototype notice:</b> All report figures are simulated demo data — no real financial records.</p>
    <div className="mt-5 grid gap-4 sm:grid-cols-3"><StatCard label="Total billed (March)" value={`RM ${totalBilled.toFixed(2)}`} hint={`${householdBills.length} active bills`} icon="bill"/><StatCard label="Total confirmed collected" value={`RM ${totalConfirmed.toFixed(2)}`} hint={`${confirmed.length} confirmed transactions`} icon="check" tone="blue"/><StatCard label="Collection rate" value={`${totalBilled?Math.min(100,Math.round((750+confirmed.reduce((s,r)=>s+r.amount,0))/totalBilled*100)):0}%`} hint="Confirmed ÷ billed this month" icon="chart" tone="amber"/></div>
    <div className="mt-5 grid gap-5 xl:grid-cols-[1.2fr_.8fr]">
      <MonthlyExpensesChart bills={monthlyDbBills}/>
      <div className="card"><h2 className="section-title">Spending by category</h2><p className="section-sub">March 2025 · simulated</p><div className="mt-5 space-y-4">{byCategory.map(([cat,value])=><div key={cat}><div className="flex justify-between text-xs"><span className="font-medium text-slate-600">{cat}</span><b>RM {value.toFixed(2)}</b></div><div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500" style={{width:`${value/maxCat*100}%`}}/></div></div>)}</div></div>
    </div>
    <div className="card mt-5"><h2 className="section-title">Transaction summary</h2><p className="section-sub">All confirmed and pending payments</p><div className="mt-4 overflow-x-auto"><table className="min-w-[600px]"><thead><tr><th>Reference</th><th>Source</th><th>Type</th><th>Amount</th><th>Balance after</th><th>Status</th></tr></thead><tbody>{records.map(r=><tr key={r.id}><td className="font-mono font-semibold">{r.id}</td><td>{r.source}</td><td>{r.type}</td><td className="font-semibold">RM {r.amount.toFixed(2)}</td><td>RM {r.remaining.toFixed(2)}</td><td><Status value={r.status}/></td></tr>)}</tbody></table>{records.length===0&&<p className="py-10 text-center text-xs text-slate-400">No payment transactions recorded yet.</p>}</div></div></>;
}

function Notifications({ toast, items, onRead, onReadAll }: { toast:(x:string)=>void;items:DbNotification[];onRead:(id:string)=>void;onReadAll:()=>void }) {
  const [busy,setBusy]=useState(false);
  const toneFor=(t:DbNotification['type']):'emerald'|'blue'|'amber'|'rose'=>t==='payment_confirmed'?'emerald':t==='payment_pending'||t==='bill_published'?'blue':t==='manual_review'||t==='deadline_reminder'?'amber':'rose';
  const iconFor=(t:DbNotification['type'])=>t==='payment_confirmed'?'check':t==='bill_published'?'bill':t==='deadline_reminder'?'calendar':t==='manual_review'?'alert':'scan';
  const ago=(iso:string)=>{const d=(Date.now()-new Date(iso+'Z').getTime())/1000;if(d<60)return'Just now';if(d<3600)return`${Math.floor(d/60)} min ago`;if(d<86400)return`${Math.floor(d/3600)} h ago`;return`${Math.floor(d/86400)} d ago`};
  const unread=items.filter(x=>!x.is_read).length;
  return <><PageHead title="Notifications" subtitle="Keep up with household financial activity." actions={<button disabled={busy||unread===0} onClick={async()=>{setBusy(true);try{await onReadAll()}finally{setBusy(false)}}} className="btn-secondary disabled:opacity-40"><Icon name="check" size={15}/> Mark all as read{unread>0?` (${unread})`:''}</button>}/>
  <div className="card mt-6 !p-0"><div className="divide-y divide-slate-100">
    {items.length===0&&<p className="py-12 text-center text-xs text-slate-400">No notifications yet. Household activity will appear here.</p>}
    {items.map(x=><button key={x.id} onClick={()=>{if(!x.is_read)onRead(x.id)}} className={`flex w-full gap-4 p-5 text-left transition ${!x.is_read?'bg-emerald-50/20 hover:bg-emerald-50/40':'hover:bg-slate-50'}`}>
      <div className={`grid size-10 shrink-0 place-items-center rounded-xl ${toneFor(x.type)==='rose'?'bg-rose-50 text-rose-600':toneFor(x.type)==='amber'?'bg-amber-50 text-amber-600':toneFor(x.type)==='blue'?'bg-blue-50 text-blue-600':'bg-emerald-50 text-emerald-600'}`}><Icon name={iconFor(x.type) as IconName} size={18}/></div>
      <div className="flex-1"><div className="flex items-start justify-between gap-4"><p className={`text-sm ${x.is_read?'font-medium text-slate-600':'font-semibold text-slate-800'}`}>{x.title}</p><p className="whitespace-nowrap text-[10px] text-slate-400">{ago(x.created_at)}</p></div><p className="mt-1 text-xs text-slate-500">{x.message}</p></div>
      {!x.is_read&&<span className="mt-1 size-2 rounded-full bg-emerald-500"/>}
    </button>)}
  </div></div></>;
}

function Settings({ toast, profile, membership, onLogout }: { toast:(x:string)=>void; profile:{ id:string; full_name:string; email:string; avatar_url:string|null }|null; membership:MyMembership|null; onLogout:()=>void }) {
  const [tab,setTab]=useState('Household details');
  return <><PageHead title="Settings" subtitle="Manage your household and account preferences."/><div className="mt-6 grid gap-5 lg:grid-cols-[220px_1fr]"><div className="card h-fit !p-2">{['Household details','Account profile','Notifications','Security'].map((x,i)=><button key={x} onClick={()=>setTab(x)} className={`w-full rounded-lg px-3 py-2.5 text-left text-xs font-medium ${tab===x?'bg-emerald-50 text-emerald-700':'text-slate-500 hover:bg-slate-50'}`}>{x}</button>)}</div><div className="card"><h2 className="section-title">{tab}</h2><p className="section-sub">{tab==='Household details'?'Update your shared home information.':tab==='Account profile'?'Your personal details.':tab==='Notifications'?'Choose what HousePay tells you about.':'Protect your account.'}</p>
    {tab==='Household details'&&<form onSubmit={e=>{e.preventDefault();toast('Household details saved (simulated)')}} className="mt-6 grid gap-4 sm:grid-cols-2"><label className="label">House name<input className="field" defaultValue={membership?.household_name||''} placeholder="Not in a household"/></label><label className="label">Invitation code<input className="field font-mono" defaultValue={membership?.invite_code||''} readOnly/></label><label className="label sm:col-span-2">House address<textarea className="field h-24 py-3" defaultValue="Updating household details is handled by the treasurer via the backend." readOnly/></label><div className="sm:col-span-2"><p className="rounded-xl bg-blue-50 p-3 text-[10px] leading-4 text-blue-800"><b>Note:</b> house name and invitation code come from your household record in the database. Address editing requires a backend update service (planned).</p></div></form>}
    {tab==='Account profile'&&<form onSubmit={e=>{e.preventDefault();toast('Profile saved (simulated)')}} className="mt-6 grid gap-4 sm:grid-cols-2"><label className="label">Full name (from your account)<input className="field" defaultValue={profile?.full_name||''} readOnly/></label><label className="label">Email (from your account)<input className="field" type="email" defaultValue={profile?.email||''} readOnly/></label><label className="label">Phone number (not synced yet)<input className="field" placeholder="+60 12-345 6789"/></label><div className="sm:col-span-2"><button className="btn-primary">Save changes</button></div></form>}
    {tab==='Notifications'&&<div className="mt-6 space-y-3">{[['Bill published','When the treasurer publishes new monthly bills'],['Payment confirmed','When your payment is confirmed or needs review'],['Deadline reminders','Two days before each bill due date']].map(([t,d])=><label key={t} className="flex items-center justify-between rounded-xl border border-slate-200 p-4 text-xs"><span><b className="block">{t}</b><span className="text-[10px] text-slate-400">{d}</span></span><input type="checkbox" defaultChecked className="size-4 accent-emerald-600"/></label>)}</div>}
    {tab==='Security'&&<div className="mt-6 space-y-4"><form onSubmit={e=>{e.preventDefault();toast('Password updated (simulated)')}} className="grid gap-4"><label className="label">Current password<input type="password" required className="field" placeholder="••••••••"/></label><label className="label">New password<input type="password" required className="field" placeholder="••••••••"/></label><div><button className="btn-primary">Update password</button></div></form><p className="rounded-xl bg-blue-50 p-3 text-[10px] leading-4 text-blue-800"><b>Prototype notice:</b> Password changes are simulated here. Use the Forgot Password flow on the login page for a real, secure password reset (Supabase Auth).</p>
    <button onClick={onLogout} className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-rose-100 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-600 hover:bg-rose-100"><Icon name="logout" size={15}/> Log out of HousePay</button></div>}
  </div></div></>;
}

function MemberDashboardUpdated({ memberBills, records, pending, go, firstName, memberName='' }: { memberBills:MemberBill[];records:PaymentRecord[];pending:PendingPayment;go:(p:Page)=>void;firstName:string;memberName?:string }) {
  const total=rm(memberBills.reduce((s,b)=>s+b.original,0));
  const paid=rm(memberBills.reduce((s,b)=>s+b.paid,0));
  const remaining=Math.max(0,rm(total-paid));
  return <><div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><p className="text-sm text-slate-500">{new Date().toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long',year:'numeric'})}</p><h1 className="mt-1 text-2xl font-bold tracking-[-.035em] text-slate-950">{firstName?`Hello, ${firstName}`:'Welcome back'}</h1><p className="mt-1 text-xs text-slate-400">Your connected bill and payment overview.</p></div><div className="flex flex-wrap gap-2"><button onClick={()=>go('myBills')} className="btn-secondary">View Outstanding</button><button onClick={()=>go('history')} className="btn-secondary">Payment History</button><button onClick={()=>go('payBills')} className="btn-secondary"><Icon name="card" size={15}/> Pay with FPX</button><button onClick={()=>go('payBills')} className="btn-primary"><Icon name="card" size={15}/> Pay Bills</button></div></div><div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4"><StatCard label="Monthly commitment" value={`RM ${total.toFixed(2)}`} hint={`${memberBills.length} bills this month`} icon="bill"/><StatCard label="Total amount paid" value={`RM ${paid.toFixed(2)}`} hint="Confirmed payments only" icon="check" tone="blue"/><StatCard label="Outstanding balance" value={`RM ${remaining.toFixed(2)}`} hint="Updated after confirmation" icon="wallet" tone="amber"/><StatCard label="Unpaid bills" value={`${memberBills.filter(b=>b.paid<b.original).length}`} hint={memberBills.filter(b=>b.paid<b.original).sort((a,b)=>a.due.localeCompare(b.due))[0]?`Next deadline ${memberBills.filter(b=>b.paid<b.original).sort((a,b)=>a.due.localeCompare(b.due))[0].due}`:'All settled'} icon="clock" tone="violet"/></div>{pending&&<div className="mt-5 flex items-center gap-4 rounded-2xl border border-blue-200 bg-blue-50 p-4"><span className="grid size-10 place-items-center rounded-xl bg-blue-600 text-white"><Icon name="scan" size={18}/></span><div className="flex-1"><p className="text-xs font-bold text-blue-950">FPX payment pending verification</p><p className="mt-1 text-[10px] text-blue-700">RM {pending.amount.toFixed(2)} initiated through FPX and awaiting confirmation.</p></div><Status value="Pending Verification"/></div>}<div className="mt-5 grid gap-5 xl:grid-cols-[1.25fr_.75fr]"><div className="card"><div className="flex items-center justify-between"><div><h2 className="section-title">Individual bill progress</h2><p className="section-sub">Your share of each bill</p></div><button onClick={()=>go('payBills')} className="link">Pay bills</button></div><div className="mt-4 space-y-4">{memberBills.map(b=>{const pct=b.original?b.paid/b.original*100:0;return <div key={b.id}><div className="flex items-center gap-3"><span className="grid size-9 place-items-center rounded-lg bg-emerald-50 text-emerald-600"><Icon name="bill" size={16}/></span><div className="flex-1"><div className="flex justify-between text-xs"><b>{b.name}</b><span>RM {b.paid.toFixed(2)} / RM {b.original.toFixed(2)}</span></div><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500" style={{width:`${pct}%`}}/></div></div><Status value={billStatus(b)}/></div></div>})}{memberBills.length===0&&<p className="py-8 text-center text-xs text-slate-400">No bills assigned to you yet.</p>}</div></div><div className="space-y-5"><div className="card"><h2 className="section-title">Upcoming deadlines</h2><div className="mt-4 space-y-3">{memberBills.filter(b=>b.paid<b.original).slice(0,3).map(b=><div key={b.id} className="flex items-center gap-3"><span className="grid size-9 place-items-center rounded-lg bg-orange-50 text-orange-600"><Icon name="calendar" size={16}/></span><div className="flex-1"><p className="text-xs font-semibold">{b.name}</p><p className="text-[10px] text-slate-400">Due {b.due}</p></div><b className="text-xs">RM {(b.original-b.paid).toFixed(2)}</b></div>)}</div></div><div className="card"><div className="flex justify-between"><h2 className="section-title">Recent payments</h2><button onClick={()=>go('history')} className="link">Payment History</button></div>{records.filter(r=>r.member===memberName||memberName==='').slice(0,2).map(r=><div key={r.id} className="mt-4 flex items-center gap-3"><span className="grid size-9 place-items-center rounded-lg bg-emerald-50 text-emerald-600"><Icon name="check" size={15}/></span><div className="flex-1"><p className="text-xs font-semibold">RM {r.amount.toFixed(2)}</p><p className="text-[10px] text-slate-400">{r.date} · {r.type}</p></div><Status value={r.status}/></div>)}</div></div></div></>;}

function PageHead({ title, subtitle, actions }: { title:string;subtitle:string;actions?:ReactNode }) {
  return <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end"><div><h1 className="text-2xl font-bold tracking-[-.035em] text-slate-950">{title}</h1><p className="mt-1 text-xs text-slate-500">{subtitle}</p></div>{actions&&<div className="flex flex-wrap gap-2">{actions}</div>}</div>;
}

function AppShell({ page, go, openModal, toast, householdBills, deleteBill, memberBills, records, pending, submitPayment, openReceipt, confirmPayment, isMemberRole, receipt, clearReceipt, membership, memberCount, pendingDbId, houseMembers, profile, profileLoading, notifications, loadNotifications, unreadCount, monthlyDbBills }: { page:Page;go:(p:Page)=>void;openModal:(x:ModalType)=>void;toast:(x:string)=>void;householdBills:Bill[];deleteBill:(name:string)=>void;memberBills:MemberBill[];records:PaymentRecord[];pending:PendingPayment;submitPayment:(p:NonNullable<PendingPayment>)=>void;openReceipt:(ids:string[])=>void;confirmPayment:(p:{paymentId:string;actual:number})=>void;isMemberRole:boolean;receipt:ReceiptSubmission;clearReceipt:()=>void;membership:MyMembership|null;memberCount:number;pendingDbId?:string;houseMembers:HouseMember[];profile:{ id:string; full_name:string; email:string; avatar_url:string|null }|null;profileLoading:boolean;notifications:DbNotification[];loadNotifications:()=>void;unreadCount:number;monthlyDbBills:DbBill[] }) {
  const [mobileMore,setMobileMore]=useState(false);
  const isMember=isMemberRole;
  // TASK 2: logout with confirmation; clears state, then Supabase onAuthStateChange
  // handler resets profile/membership and navigates to the landing page.
  const [confirmLogout,setConfirmLogout]=useState(false);
  function doLogoutViaSettings(){ setConfirmLogout(true); }
  async function doLogout(){
    setConfirmLogout(false);
    await signOut();
  }
  const outstanding=rm(memberBills.reduce((s,b)=>s+Math.max(0,b.original-b.paid),0));
  // Real identity from the Supabase session — neutral fallbacks while loading or missing.
  const fullName=profile?.full_name?.trim()||'';
  const firstName=fullName?fullName.split(' ')[0]:'';
  const initials=fullName?fullName.split(' ').map(w=>w[0]).slice(0,2).join('').toUpperCase():'HP';
  const roleName=membership?.role==='treasurer'?'House Treasurer':'Resident';
  const content = page==='overview'?<Overview openModal={openModal} householdBills={householdBills} go={go} memberBills={memberBills} pending={pending} records={records} memberCount={memberCount} houseMembers={houseMembers} firstName={firstName} monthlyDbBills={monthlyDbBills}/>:page==='bills'?<Bills openModal={openModal} toast={toast} householdBills={householdBills} deleteBill={deleteBill} editBill={name=>openModal('edit-bill')} memberBills={memberBills}/>:page==='payments'?<Payments toast={toast} pending={pending} confirmPayment={confirmPayment} records={records} outstanding={outstanding} receipt={receipt} clearReceipt={clearReceipt} pendingPaymentId={pendingDbId}/>:page==='members'?<Members toast={toast} membership={membership} houseMembers={houseMembers}/>:page==='reports'?<Reports householdBills={householdBills} records={records} monthlyDbBills={monthlyDbBills}/>:page==='notifications'?<Notifications toast={toast} items={notifications} onRead={async id=>{try{await markNotificationRead(id);loadNotifications()}catch(e){toast('Could not update notification')}}} onReadAll={async()=>{try{await markAllNotificationsRead();loadNotifications();toast('All notifications marked as read')}catch(e){toast('Could not update notifications')}}}/>:page==='settings'?<Settings toast={toast} profile={profile} membership={membership} onLogout={()=>setConfirmLogout(true)}/>:page==='myBills'?<MyBills memberBills={memberBills} go={go}/>:page==='payBills'?<PayBills memberBills={memberBills} submitPayment={submitPayment} openReceipt={openReceipt} toast={toast}/>:page==='history'?<PaymentHistory records={records} memberOnly memberName={fullName}/>:<MemberDashboardUpdated memberBills={memberBills} records={records} pending={pending} go={go} firstName={firstName} memberName={fullName}/>;  const moreItems=(isMember?memberNav:nav).filter(x=>isMember?['myBills','history','notifications','settings'].includes(x.id):['myBills','payBills','members','reports','notifications','settings'].includes(x.id));
  return <div className="min-h-screen bg-[#f7f9fb] text-slate-900">
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-[264px] flex-col overflow-hidden border-r border-white/5 bg-[#0b1220] px-4 pb-4 pt-6 text-white lg:flex lg:h-[100dvh]"><div className="shrink-0 px-2" onClick={()=>go('overview')}><Logo inverse/></div><div className="mt-6 shrink-0 rounded-2xl border border-white/8 bg-gradient-to-br from-white/8 to-white/[.03] p-3.5 shadow-inner"><div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-400/10"><Icon name="home" size={18}/></span><div className="min-w-0"><p className="truncate text-xs font-semibold">{membership?.household_name||'My household'}</p><p className="mt-0.5 text-[9px] text-slate-500">{isMember?'Resident account':'Treasurer account'}</p></div></div></div>
      <p className="mb-2 mt-5 shrink-0 px-3 text-[9px] font-semibold uppercase tracking-[.16em] text-slate-600">Workspace</p>
      <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-1"> {(isMember?memberNav:nav).map(x=><button key={x.id} onClick={()=>go(x.id)} className={`side-link ${page===x.id?'active':''}`}><Icon name={x.icon} size={17}/>{x.label}{x.id==='notifications'&&unreadCount>0&&<span className="ml-auto grid size-5 place-items-center rounded-full bg-emerald-500 text-[9px] font-bold">{unreadCount>9?'9+':unreadCount}</span>}</button>)}</nav>
      <div className="shrink-0 pt-3"><div className="flex items-center gap-3 border-t border-white/10 px-2 pt-4"><span className="grid size-9 place-items-center rounded-full bg-emerald-600 text-[10px] font-bold">{initials}</span><div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold">{fullName||'My account'}</p><p className="text-[9px] text-slate-500">{roleName}</p></div><button onClick={()=>setConfirmLogout(true)} className="text-slate-500 hover:text-white" title="Log out" aria-label="Log out"><Icon name="logout" size={16}/></button></div></div>
    </aside>
    <div className="lg:pl-[264px]"><header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200/80 bg-white/85 px-5 backdrop-blur-xl sm:px-7 lg:px-9"><div className="flex items-center gap-3"><div className="lg:hidden"><Logo/></div><div className="hidden lg:block"><p className="text-xs font-semibold text-slate-700">{isMember?'Resident Portal':'Treasurer Portal'}</p><p className="text-[9px] text-slate-400">{membership?.household_name||'Household'}</p></div></div><div className="flex items-center gap-2"><button onClick={()=>go('notifications')} className="relative grid size-9 place-items-center rounded-xl border border-slate-200 bg-white text-slate-500 shadow-sm hover:bg-slate-50"><Icon name="bell" size={17}/><i className="absolute right-2 top-2 size-1.5 rounded-full bg-emerald-500"/></button><button onClick={()=>go(isMember?'overview':'member')} className="ml-1 flex items-center gap-2 border-l border-slate-200 pl-3"><span className="grid size-8 place-items-center rounded-full bg-emerald-100 text-[10px] font-bold text-emerald-700">{initials}</span><span className="hidden text-xs font-semibold sm:block">{firstName||'Account'}</span></button></div></header><main className="mx-auto max-w-[1480px] p-5 pb-28 sm:p-7 sm:pb-28 lg:p-10">{content}</main></div>
    <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 px-2 pb-[max(8px,env(safe-area-inset-bottom))] pt-2 shadow-[0_-8px_28px_rgba(15,23,42,.08)] backdrop-blur-xl lg:hidden">
      <div className="mx-auto flex max-w-lg items-end justify-around">{isMember?<><MobileTab active={page==='member'} icon="home" label="Home" onClick={()=>go('member')}/><MobileTab active={page==='myBills'} icon="bill" label="My Bills" onClick={()=>go('myBills')}/><button onClick={()=>go('payBills')} className="-mt-7 grid size-14 place-items-center rounded-2xl bg-emerald-600 text-white shadow-lg shadow-emerald-600/30"><Icon name="card" size={22}/></button><MobileTab active={page==='history'} icon="clock" label="History" onClick={()=>go('history')}/><MobileTab active={mobileMore} icon="menu" label="More" onClick={()=>setMobileMore(true)}/></>:<><MobileTab active={page==='overview'} icon="home" label="Home" onClick={()=>go('overview')}/><MobileTab active={page==='bills'} icon="bill" label="Bills" onClick={()=>go('bills')}/><button onClick={()=>openModal('bill')} className="-mt-7 grid size-14 place-items-center rounded-2xl bg-emerald-600 text-white shadow-lg shadow-emerald-600/30"><Icon name="plus" size={23}/></button><MobileTab active={page==='payments'} icon="card" label="Payments" onClick={()=>go('payments')}/><MobileTab active={mobileMore||moreItems.some(x=>x.id===page)} icon="menu" label="More" onClick={()=>setMobileMore(true)}/></>}</div>
    </nav>
    {confirmLogout&&<div className="fixed inset-0 z-[80] grid place-items-center bg-slate-950/50 backdrop-blur-sm" onMouseDown={e=>e.target===e.currentTarget&&setConfirmLogout(false)}>
      <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl mx-4">
        <div className="grid size-12 place-items-center rounded-2xl bg-rose-50 text-rose-600"><Icon name="logout"/></div>
        <h2 className="mt-4 text-lg font-bold text-slate-900">Log out of HousePay?</h2>
        <p className="mt-2 text-xs leading-5 text-slate-500">You will need to log in again to view your household's bills and payments.</p>
        <div className="mt-5 grid grid-cols-2 gap-2">
          <button onClick={()=>setConfirmLogout(false)} className="btn-secondary justify-center">Cancel</button>
          <button onClick={doLogout} className="flex items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-rose-700"><Icon name="logout" size={15}/> Log out</button>
        </div>
      </div>
    </div>}
    {mobileMore&&<><button onClick={()=>setMobileMore(false)} className="fixed inset-0 z-40 bg-slate-950/30 backdrop-blur-sm lg:hidden" aria-label="Close menu"/><div className="fixed inset-x-3 bottom-24 z-50 rounded-3xl border border-slate-200 bg-white p-4 shadow-2xl lg:hidden"><div className="mb-3 flex items-center justify-between px-1"><div><p className="text-sm font-bold">More tools</p><p className="text-[10px] text-slate-400">Rumah Harmoni</p></div><button onClick={()=>setMobileMore(false)} className="icon-btn"><Icon name="close" size={17}/></button></div><div className="grid grid-cols-2 gap-2">{moreItems.map(x=><button key={x.id} onClick={()=>{go(x.id);setMobileMore(false)}} className="flex items-center gap-2 rounded-xl bg-slate-50 p-3 text-left text-[10px] font-semibold text-slate-700"><span className="text-emerald-600"><Icon name={x.icon} size={16}/></span>{x.label}</button>)}</div><button onClick={async()=>{setMobileMore(false);await doLogout()}} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-rose-50 border border-rose-100 py-3 text-[10px] font-semibold text-rose-600 hover:bg-rose-100"><Icon name="logout" size={15}/> Log out</button></div></>}
  </div>;
}

function MobileTab({ icon,label,onClick,active=false }:{icon:IconName;label:string;onClick:()=>void;active?:boolean}) {
  return <button onClick={onClick} className={`flex w-16 flex-col items-center gap-1 py-1 text-[9px] font-medium ${active?'text-emerald-600':'text-slate-400'}`}><Icon name={icon} size={19}/><span>{label}</span></button>;
}

// Bridge between the Add Bill form (uncontrolled inputs) and publishBill for custom splits.
let pendingCustomShares: Record<string, number> | null = null;

function BillModal({ type, close, toast, onCreate, onUpdate, householdBills, submitReceipt, receiptBillIds, houseMembers, creatingBill }: { type:ModalType;close:()=>void;toast:(x:string)=>void;onCreate:(bill:Bill,participantIds:string[])=>void;onUpdate:(name:string,patch:Partial<Bill>)=>void;householdBills:Bill[];submitReceipt:(fileName:string,amount:number,billIds:string[])=>void;receiptBillIds:string[];houseMembers:HouseMember[];creatingBill:boolean }) {
  const editing=type==='edit-bill'?householdBills[0]:null;
  const [split,setSplit]=useState<'equal'|'custom'>('equal');
  const [amount,setAmount]=useState(250);
  const [participants,setParticipants]=useState<string[]>(houseMembers.map(m=>m.user_id));
  const [customShares,setCustomShares]=useState<Record<string,number>>({});
  const [editingName,setEditingName]=useState('');
  const [editTarget,setEditTarget]=useState<string|null>(null);
  const [editAmount,setEditAmount]=useState(0);
  const [editCategory,setEditCategory]=useState('');
  const [editDue,setEditDue]=useState('');
  const [receiptFile,setReceiptFile]=useState('');
  const [receiptAmount,setReceiptAmount]=useState('');
  const [receiptScanning,setReceiptScanning]=useState(false);
  const [receiptError,setReceiptError]=useState('');
  const [uploadPct,setUploadPct]=useState(0);

  if(type==='edit-bill') return <Modal title="Edit Monthly Bill" subtitle="Update bill details. Member shares update automatically." close={close}>
    {!editTarget?<><p className="text-xs text-slate-500">Choose the bill you want to edit:</p><div className="mt-4 space-y-2">{householdBills.map(b=><button key={b.name} onClick={()=>{setEditTarget(b.name);setEditingName(b.name);setEditAmount(b.amount);setEditCategory(b.category);setEditDue(b.due)}} className="flex w-full items-center justify-between rounded-xl border border-slate-200 bg-white p-3 text-left hover:border-emerald-400"><span className="text-xs font-semibold text-slate-700">{b.name}</span><span className="text-xs font-bold">RM {b.amount.toFixed(2)}</span></button>)}</div></>
    :<form onSubmit={e=>{e.preventDefault();onUpdate(editTarget,{name:editingName,category:editCategory,amount:editAmount,due:editDue});toast(`${editingName} updated`);close()}} className="space-y-4">
      <label className="label">Bill name<input required className="field" value={editingName} onChange={e=>setEditingName(e.target.value)}/></label>
      <label className="label">Bill category<select className="field" value={editCategory} onChange={e=>setEditCategory(e.target.value)}>{['House Rent','Electricity','Water','Internet','Household Supplies','Other Expenses'].map(c=><option key={c}>{c}</option>)}</select></label>
      <label className="label">Total amount (RM)<input required type="number" min="0.01" step="0.01" className="field" value={editAmount} onChange={e=>setEditAmount(Number(e.target.value))}/></label>
      <label className="label">Due date<input type="date" className="field" value={editDue} onChange={e=>setEditDue(e.target.value)}/></label>
      <p className="rounded-xl bg-slate-50 p-3 text-[10px] text-slate-500">New member share: <b>RM {(editAmount/5).toFixed(2)}</b> per member (equal split across 5 participants).</p>
      <div className="grid grid-cols-2 gap-2"><button type="button" onClick={()=>setEditTarget(null)} className="btn-secondary justify-center">Back</button><button className="btn-primary justify-center"><Icon name="check" size={15}/> Save changes</button></div>
    </form>}</Modal>;

  if(type==='receipt') return <Modal title="Upload Payment Receipt" subtitle="Upload your bank transfer receipt. AI will extract the details for Treasurer review." close={close}>
    <label className="block cursor-pointer rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50 p-8 text-center hover:border-emerald-400"><div className="mx-auto grid size-12 place-items-center rounded-xl bg-emerald-50 text-emerald-600"><Icon name={receiptFile?'check':'upload'} size={22}/></div><p className="mt-3 text-sm font-semibold">{receiptFile||'Choose receipt image or PDF'}</p><p className="mt-1 text-[10px] text-slate-400">PNG, JPG or PDF up to 10MB · the file never leaves this prototype</p><input type="file" accept="image/*,.pdf" className="hidden" onChange={e=>{const f=e.target.files?.[0];if(!f)return;if(f.size>10*1024*1024){setReceiptError('File is too large. Maximum size is 10MB.');return}if(!/^image\/(png|jpe?g|webp)$/.test(f.type)&&f.type!=='application/pdf'){setReceiptError('Unsupported file type. Please upload PNG, JPG or PDF.');return}setReceiptError('');setReceiptFile(f.name);setReceiptScanning(true);setUploadPct(0);const t=window.setInterval(()=>setUploadPct(p=>{if(p>=100){window.clearInterval(t);return 100}return p+20}),120);window.setTimeout(()=>{setReceiptScanning(false);window.clearInterval(t)},1100)}}/></label>
    {receiptError&&<p className="mt-3 rounded-xl bg-rose-50 p-3 text-[10px] font-semibold text-rose-700"><b>Error:</b> {receiptError}</p>}
    {receiptScanning&&<div className="mt-4"><div className="flex items-center gap-2 rounded-xl bg-violet-50 p-3 text-[10px] font-semibold text-violet-700"><Icon name="sparkle" size={14}/> Uploading & analysing the receipt… {uploadPct}%</div><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-violet-100"><div className="h-full rounded-full bg-violet-600 transition-all" style={{width:`${uploadPct}%`}}/></div></div>}
    {receiptFile&&!receiptScanning&&<div className="mt-4"><div className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-3"><div className="flex min-w-0 items-center gap-3"><span className="grid size-9 shrink-0 place-items-center rounded-lg bg-slate-100 text-slate-500"><Icon name={receiptFile.toLowerCase().endsWith('.pdf')?'bill':'eye'} size={16}/></span><div className="min-w-0"><p className="truncate text-xs font-semibold">{receiptFile}</p><p className="text-[9px] text-slate-400">{receiptFile.toLowerCase().endsWith('.pdf')?'PDF document':'Image preview simulated'} · ready to submit</p></div></div><button type="button" onClick={()=>{setReceiptFile('');setReceiptAmount('');setReceiptError('')}} className="icon-btn hover:text-rose-600" title="Remove file"><Icon name="trash" size={15}/></button></div>
    <div className="flex items-center gap-2 rounded-xl bg-violet-50 p-3 mt-3 text-[10px] font-semibold text-violet-700"><Icon name="sparkle" size={14}/> Simulated AI extraction ready — enter/verify the amount shown on your receipt.</div><label className="label mt-3">Amount on receipt (RM)<input required type="number" min="0.01" step="0.01" className="field" value={receiptAmount} onChange={e=>setReceiptAmount(e.target.value)} placeholder="0.00"/></label></div>}
    <button type="button" onClick={()=>{setReceiptFile('demo-transfer-receipt.png');setReceiptError('');setReceiptScanning(true);window.setTimeout(()=>setReceiptScanning(false),800)}} className="mt-3 w-full py-2 text-[10px] font-semibold text-slate-500 hover:text-emerald-600">No image handy? Use a simulated demo receipt</button>
    <button disabled={!receiptFile||!receiptAmount||Number(receiptAmount)<=0} onClick={()=>submitReceipt(receiptFile,Number(receiptAmount),receiptBillIds)} className="btn-primary mt-5 w-full justify-center disabled:pointer-events-none disabled:opacity-40"><Icon name="check" size={15}/> Submit for Treasurer review</button>
    <p className="mt-3 text-center text-[9px] leading-4 text-slate-400">AI extraction is a simulation and is not proof of an actual bank transfer. The Treasurer must confirm the money received.</p>
  </Modal>;

  if(type==='scan') return <ScanModal houseMembers={houseMembers} creatingBill={creatingBill} close={close} toast={toast} onSave={(b,ids)=>onCreate({name:b.name,category:b.category,amount:b.amount,due:b.due,progress:0,status:'Pending'},ids)}/>;

  function create(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form=new FormData(e.currentTarget);
    const rawDate=String(form.get('due'));
    const due=rawDate ? new Date(`${rawDate}T00:00:00`).toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'}) : '25 Mar 2025';
    const name=String(form.get('name')).trim();
    if(!name||rm(amount)<=0)return;
    const bill:Bill={name,category:String(form.get('category')),amount:rm(amount),due,progress:0,status:'Pending'};
    // Custom split shares ride along via module-level bridge; publishBill reads them.
    pendingCustomShares=split==='custom'?{...customShares}:null;
    onCreate(bill,participants);
  }

  return <Modal title="Add New Bill" subtitle="Create and split a household expense." close={close}><form onSubmit={create} className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><label className="label sm:col-span-2">Bill name<input name="name" required className="field" placeholder="e.g. March electricity bill"/></label><label className="label">Bill category<select name="category" className="field"><option>House Rent</option><option>Electricity</option><option>Water</option><option>Internet</option><option>Household Supplies</option><option>Other Expenses</option></select></label><label className="label">Total amount<input required type="number" min="0.01" step="0.01" value={amount} onChange={e=>setAmount(Number(e.target.value))} className="field" placeholder="RM 0.00"/></label><label className="label">Billing month<input className="field" type="month" defaultValue="2025-03"/></label><label className="label">Due date<input name="due" className="field" type="date" defaultValue="2025-03-25"/></label></div><label className="block cursor-pointer rounded-xl border-2 border-dashed border-slate-200 p-4 text-center text-xs text-slate-500 hover:border-emerald-400"><Icon name="upload" size={18}/><span className="ml-2">Upload bill document</span><input type="file" className="hidden"/></label><div><div className="flex items-center justify-between"><p className="text-xs font-semibold text-slate-700">Participating members <span className="text-emerald-600">({participants.length}/{houseMembers.length} selected)</span></p>{houseMembers.length>0&&<label className="flex items-center gap-2 text-[10px] font-semibold text-emerald-600"><input type="checkbox" checked={participants.length===houseMembers.length} onChange={e=>setParticipants(e.target.checked?houseMembers.map(m=>m.user_id):[])} className="size-3.5 accent-emerald-600"/>Select all</label>}</div>
    {houseMembers.length===0?<p className="mt-2 rounded-lg bg-amber-50 p-2.5 text-[10px] text-amber-700">No members in your household yet. Share the invitation code first.</p>
    :<div className="mt-2 flex flex-wrap gap-2">{houseMembers.map(m=><label key={m.user_id} className={`flex items-center gap-2 rounded-lg px-3 py-2 text-[10px] ${participants.includes(m.user_id)?'bg-emerald-50 text-emerald-800':'bg-slate-50 text-slate-400'}`}><input type="checkbox" checked={participants.includes(m.user_id)} onChange={()=>setParticipants(cur=>cur.includes(m.user_id)?cur.filter(x=>x!==m.user_id):[...cur,m.user_id])} className="accent-emerald-600"/>{m.full_name}{m.role==='treasurer'&&' (you)'}</label>)}</div>}
    {participants.length===0&&<p className="mt-2 rounded-lg bg-rose-50 p-2 text-[10px] text-rose-700">Select at least one participating member.</p>}</div><div><p className="text-xs font-semibold text-slate-700">Split method</p><div className="mt-2 grid grid-cols-2 gap-2"><button type="button" onClick={()=>setSplit('equal')} className={`rounded-xl border p-3 text-xs font-semibold ${split==='equal'?'border-emerald-500 bg-emerald-50 text-emerald-700':'border-slate-200'}`}>Equal split</button><button type="button" onClick={()=>setSplit('custom')} className={`rounded-xl border p-3 text-xs font-semibold ${split==='custom'?'border-emerald-500 bg-emerald-50 text-emerald-700':'border-slate-200'}`}>Custom split</button></div></div>{split==='custom'&&<div className="rounded-xl border border-slate-200 p-4"><p className="text-[10px] text-slate-400">Enter each selected member's share. All amounts must add up exactly to the bill total.</p><div className="mt-3 space-y-2">{houseMembers.filter(m=>participants.includes(m.user_id)).map(m=><div key={m.user_id} className="flex items-center justify-between gap-3"><span className="text-[10px] font-medium text-slate-600">{m.full_name}</span><input type="number" min="0" step="0.01" value={customShares[m.user_id]??''} onChange={e=>setCustomShares({...customShares,[m.user_id]:Math.max(0,Number(e.target.value))})} placeholder="RM 0.00" className="field w-32 py-2"/></div>)}</div><p className="mt-3 text-[10px] text-slate-400">Total entered: <b>RM {rm(Object.values(customShares).reduce((a,v)=>a+Number(v||0),0)).toFixed(2)}</b> of <b>RM {amount.toFixed(2)}</b></p></div>}<div className="rounded-2xl bg-slate-950 p-4 text-white"><div className="flex justify-between"><div><p className="text-[10px] text-slate-400">{split==='equal'?'Calculated per member':'Custom shares'}</p><p className="mt-1 text-lg font-bold">{split==='equal'?`RM ${participants.length>0?rm(amount/participants.length).toFixed(2):'0.00'}`:`RM ${rm(Object.values(customShares).reduce((a,v)=>a+Number(v||0),0)).toFixed(2)}`}</p></div><div className="text-right"><p className="text-[10px] text-slate-400">{participants.length} participant{participants.length===1?'':'s'}</p><p className="mt-1 text-xs font-semibold text-emerald-400">RM {rm(amount).toFixed(2)} total</p></div></div>{split==='equal'&&participants.length>0&&<p className="mt-2 text-[9px] text-slate-400">Rounded to sen — the last participant absorbs any remainder so shares always sum to the total.</p>}</div>
  <button type="submit" disabled={participants.length===0||creatingBill||(split==='custom'&&rm(Object.values(customShares).reduce((a,v)=>a+Number(v||0),0))!==rm(amount))} className="btn-primary w-full justify-center disabled:pointer-events-none disabled:opacity-40"><Icon name="plus" size={16}/>{creatingBill?'Creating…':'Create and split bill'}</button></form></Modal>;
}

function Modal({title,subtitle,close,children}:{title:string;subtitle:string;close:()=>void;children:ReactNode}){
  return <div className="fixed inset-0 z-50 grid place-items-end bg-slate-950/40 backdrop-blur-sm sm:place-items-center sm:p-5" onMouseDown={e=>e.target===e.currentTarget&&close()}><div className="max-h-[92vh] w-full overflow-y-auto rounded-t-3xl bg-white p-6 shadow-2xl sm:max-w-xl sm:rounded-3xl"><div className="mb-6 flex items-start justify-between"><div><h2 className="text-xl font-bold tracking-[-.03em]">{title}</h2><p className="mt-1 text-xs text-slate-500">{subtitle}</p></div><button onClick={close} className="icon-btn"><Icon name="close" size={18}/></button></div>{children}</div></div>;
}

export default function App() {
  const [page,setPage]=useState<Page>('landing');
  const [role,setRole]=useState<'treasurer'|'member'>('treasurer');
  const [modal,setModal]=useState<ModalType|null>(null);
  const [notice,setNotice]=useState('');
  const [householdBills,setHouseholdBills]=useState<Bill[]>(bills);
  // Raw DB bills (with billing_month) for the real monthly expenses chart.
  const [monthlyDbBills,setMonthlyDbBills]=useState<DbBill[]>([]);
  const [memberBills,setMemberBills]=useState<MemberBill[]>([]);
  const [dbLoaded,setDbLoaded]=useState(false);
  const [records,setRecords]=useState<PaymentRecord[]>([]);
  const [pending,setPending]=useState<PendingPayment>(null);
  const [receipt,setReceipt]=useState<ReceiptSubmission>(null);
  const [receiptBillIds,setReceiptBillIds]=useState<string[]>([]);
  // Guard against duplicate confirmations (e.g. double-click) applying the same deduction twice.
  const [confirmingRef,setConfirmingRef]=useState<string|null>(null);
  const [membership,setMembership]=useState<MyMembership|null>(null);
  const [memberCount,setMemberCount]=useState(0);
  const [pendingDbId,setPendingDbId]=useState<string|undefined>(undefined);
  const [houseMembers,setHouseMembers]=useState<HouseMember[]>([]);
  const [notifications,setNotifications]=useState<DbNotification[]>([]);
  const [unreadCount,setUnreadCount]=useState(0);
  const loadNotifications=()=>{
    fetchMyNotifications().then(n=>{setNotifications(n);setUnreadCount(n.filter(x=>!x.is_read).length)}).catch(()=>{});
  };
  // Realtime subscription scoped to this user; cleaned up on unmount/logout.
  useEffect(()=>{
    loadNotifications();
    let channel: ReturnType<typeof supabaseClient.channel> | null = null;
    supabaseClient.auth.getUser().then(({ data: { user } }) => {
      if (!user) return;
      channel = supabaseClient.channel('notifications-'+user.id)
        .on('postgres_changes',{event:'*',schema:'public',table:'notifications',filter:'user_id=eq.'+user.id},
          ()=>loadNotifications())
        .subscribe();
    });
    return ()=>{ if(channel) supabaseClient.removeChannel(channel); };
  },[]);
  // The authenticated user's own identity, loaded from the Supabase session + profiles table.
  const [profile,setProfile]=useState<{ id:string; full_name:string; email:string; avatar_url:string|null }|null>(null);
  const [profileLoading,setProfileLoading]=useState(true);
  const loadProfile=()=>{
    setProfileLoading(true);
    fetchMyProfile().then(setProfile).catch(()=>setProfile(null)).finally(()=>setProfileLoading(false));
  };
  // Restore session on first load (refresh keeps you logged in) and react to login/logout.
  useEffect(()=>{
    loadProfile();
    const { data: sub } = supabaseClient.auth.onAuthStateChange((_event, session)=>{
      if(session){
        loadProfile();
        // A returning user with a valid session should land straight in their
        // dashboard — never on the login/signup page. The reset page is respected
        // (the user is mid password recovery).
        setPage(p=>{
          if((p==='landing'||p==='login'||p==='register') && !window.location.hash.includes('reset-password')) {
            fetchMembership().then(m=>{
              setMembership(m);
              if(m) setRole(m.role==='treasurer'?'treasurer':'member');
              setPage(m ? (m.role==='treasurer'?'overview':'member') : 'onboarding');
            }).catch(()=>{});
          }
          return p;
        });
      }
      else { setProfile(null); setMembership(null); setProfileLoading(false); setPage('landing'); }
    });
    return ()=>sub.subscription.unsubscribe();
  },[]);
  // Hash routing for the password-reset link that arrives by email (#reset-password).
  useEffect(()=>{
    if(window.location.hash.includes('reset-password')) setPage('reset');
    const onHash=()=>{ if(window.location.hash.includes('reset-password')) setPage('reset'); };
    window.addEventListener('hashchange',onHash);
    return ()=>window.removeEventListener('hashchange',onHash);
  },[]);
  useEffect(()=>{
    fetchMembership().then(setMembership).catch(()=>setMembership(null));
  },[page]);
  useEffect(()=>{
    if(!membership){setMemberCount(0);setHouseMembers([]);return}
    supabaseClient.from('household_members').select('id',{count:'exact'}).eq('household_id',membership.household_id)
      .then(async({count})=>{
        setMemberCount(count??0);
        // Roster with per-member payment status (uses the household's splits).
        try{
          const { data: allSplits } = await supabaseClient
            .from('bill_splits')
            .select('user_id, original_amount, paid_amount, bills!inner(household_id)')
            .eq('bills.household_id', membership.household_id);
          setHouseMembers(await fetchHouseMembersWithStatus(membership.household_id, (allSplits??[]) as never));
        }catch(e){console.warn('roster load failed',e)}
      });
  },[membership, dbLoaded]);
  // Load real bills + splits from the database whenever membership is known.
  useEffect(()=>{
    if(!membership){setDbLoaded(false);return}
    let alive=true;
    (async()=>{
      try{
        const [dbBills, splits] = await Promise.all([
          fetchBills(membership.household_id),
          membership.role==='treasurer' ? fetchSplits(membership.household_id) : fetchMySplits(membership.household_id),
        ]);
        if(!alive)return;
        // Backfill: any bill whose splits don't cover all members gets re-split
        // equally across the current roster (fixes members joining after creation).
        try{
          const { count } = await supabaseClient.from('household_members').select('id',{count:'exact'}).eq('household_id',membership.household_id).then(r=>r);
          const cover=new Map<string,number>();
          const allSplits = membership.role==='treasurer' ? splits : await fetchSplits(membership.household_id);
          for(const s of allSplits as DbSplit[]) cover.set(s.bill_id,(cover.get(s.bill_id)??0)+1);
          const stale=(dbBills as DbBill[]).filter(b=>(cover.get(b.id)??0)!==(count??0));
          // RLS: only the treasurer may insert/update bill_splits. Running the resplit
          // as a resident would fail silently, so it is deferred to the treasurer's
          // next app load (their own backfill pass below covers it).
          if(membership.role==='treasurer'){
            for(const b of stale){
              try{ await resplitBillEqually(b.id); }
              catch(re){ if(!(re instanceof Error && re.message==='RESPLIT_DEFERRED_PENDING')) throw re; }
            }
          } else if(stale.length){
            console.info('Resplit deferred to treasurer for', stale.length, 'bill(s)');
          }
          if(membership.role==='treasurer'&&stale.length){
            const [rb, rs] = await Promise.all([fetchBills(membership.household_id), fetchSplits(membership.household_id)]);
            dbBills.length=0; dbBills.push(...rb);
            splits.length=0; splits.push(...(membership.role==='treasurer'?rs:await fetchMySplits(membership.household_id)) as typeof splits);
          }
        }catch(be){console.warn('resplit check failed',be)}
        const fmt=(d:string)=>new Date(`${d}T00:00:00`).toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'});
        setMonthlyDbBills(dbBills);
    setMonthlyDbBills(dbBills);
      setMonthlyDbBills(dbBills);
        setHouseholdBills(dbBills.map(b=>({
          id:b.id,name:b.name,category:b.category,amount:Number(b.amount),
          due:fmt(b.due_date),
          progress:b.status==='paid'?100:0,
          status:b.status==='paid'?'Paid':b.status==='collecting'?'Collecting':'Pending',
        })));
        const nameById=new Map<string,string>();
        if(membership.role==='treasurer'){
          for(const s of splits as DbSplit[]) nameById.set(s.user_id,(s.profiles?.full_name)||'Member');
        }
        setMemberBills((splits as DbSplit[]).map(s=>{
          const dbBill=dbBills.find(b=>b.id===s.bill_id);
          return {
            id:s.id,
            name:dbBill?.name??'Bill',
            category:dbBill?.category??'Other Expenses',
            month:new Date(`${dbBill?.billing_month??'2025-03-01'}T00:00:00`).toLocaleDateString('en-GB',{month:'long',year:'numeric'}),
            original:Number(s.original_amount),
            paid:Number(s.paid_amount),
            due:dbBill?fmt(dbBill.due_date):'',
          };
        }));
        setDbLoaded(true);
      }catch(e){console.error('DB load failed',e);setDbLoaded(true)}
      // Load payment records too (history + dashboards need them on fresh page load).
      try{
        const pay = await fetchPayments(membership.household_id);
        if(!alive)return;
        setRecords(pay.map(p=>({
          id:p.reference,date:fmtPayDate(p.created_at),
          categories:[p.type==='full'?'Full payment':'Partial payment'],
          amount:Number(p.amount),allocation:{},remaining:0,
          status:p.status==='pending_verification'?'Pending Verification':p.status==='paid'?'Paid':p.status==='partially_paid'?'Partially Paid':p.status==='manual_review'?'Manual Review':'Rejected',
          type:p.type==='full'?'Full':'Partial',
          member:(p as {payer?:{full_name?:string}}).payer?.full_name ?? ((p as {payer_id?:string}).payer_id===profile?.id?(profile?.full_name||'You'):'Member'),
          source:p.source==='fpx'?'FPX':'Receipt',
        })));
      }catch(pe){console.warn('payments load failed',pe)}
    })();
    return ()=>{alive=false};
  },[membership]);
  function go(p:Page){
    // Role is derived from the authenticated household membership (TASK 3),
    // not from navigation. Both treasurer and member can visit all shared pages.
    setPage(p);window.scrollTo(0,0)
  }
  function toast(message:string){setNotice(message);window.setTimeout(()=>setNotice(''),2600)}
  async function submitPayment(payment:NonNullable<PendingPayment>){
    if(!membership){toast('Not connected to a household');return}
    try{
      // Persist payment + allocations. pending.allocation keys are split ids here
      // (memberBills ids ARE bill_splits ids since Phase 2).
      const allocations=Object.entries(payment.allocation).map(([bill_split_id,v])=>({bill_split_id,allocated_amount:rm(v)}));
      await createPendingPayment(membership.household_id,{
        amount:payment.amount,source:payment.source==='FPX'?'fpx':'receipt',
        type:payment.type==='Full'?'full':'partial',bankName:undefined,allocations,
      });
      setPending(payment);
      await refreshFromDb();
      toast('Payment submitted — awaiting treasurer verification');
      createNotification({userId:profile?.id??'',householdId:membership.household_id,type:'payment_pending',
        title:'Payment pending verification',
        message:`Your ${payment.source==='FPX'?'FPX payment':'receipt'} of RM ${payment.amount.toFixed(2)} was submitted and is awaiting Treasurer confirmation.`}).catch(()=>{});
      go('member');
    }catch(e){console.error('submitPayment failed',e);toast(e instanceof Error?e.message:'Payment failed')}
  }
  // Simulated AI receipt extraction: the member uploads a receipt, AI reads the amount.
  // The extracted value is a hint only — never treated as proof a bank transfer happened.
  async function submitReceipt(fileName:string,amount:number,billIds:string[]){
    if(!membership){toast('Not connected to a household');return}
    try{
      const chosen=memberBills.filter(b=>billIds.includes(b.id)&&b.original>b.paid);
      const outstanding=rm(chosen.reduce((s,b)=>s+Math.max(0,b.original-b.paid),0));
      const claimed=Math.min(rm(amount),outstanding);
      // Allocate across the member's selected bills, in the order they appear.
      const allocation:Record<string,number>={};
      let left=claimed;
      for(const b of chosen){
        if(left<=0)break;
        const balance=rm(b.original-b.paid);
        if(balance<=0)continue;
        const applied=Math.min(balance,left);
        allocation[b.id]=applied;left=rm(left-applied);
      }
      const allocations=Object.entries(allocation).map(([bill_split_id,v])=>({bill_split_id,allocated_amount:rm(v)}));
      await createPendingPayment(membership.household_id,{
        amount:claimed,source:'receipt',
        type:claimed>=outstanding?'full':'partial',allocations,
      });
      setModal(null);
      await refreshFromDb();
      createNotification({userId:profile?.id??'',householdId:membership.household_id,type:'payment_pending',
        title:'Receipt submitted for review',
        message:`A receipt of RM ${claimed.toFixed(2)} was uploaded for ${chosen.length} bill(s) and is awaiting Treasurer confirmation.`}).catch(()=>{});
      toast('Receipt uploaded — AI extraction complete, awaiting verification');
      go('payments');
    }catch(e){console.error('submitReceipt failed',e);toast(e instanceof Error?e.message:'Receipt submission failed')}
  }
  async function confirmPaymentDb(paymentId:string,actual:number){
    if(confirmingRef===paymentId)return;
    setConfirmingRef(paymentId);
    try{
      const outstandingBefore=rm(memberBills.reduce((s,b)=>s+Math.max(0,b.original-b.paid),0));
      const applied=await confirmPaymentApi(paymentId,actual);
      await refreshFromDb();
      setPending(null);
      setReceipt(null);
      if(applied>0){
        createNotification({userId:profile?.id??'',householdId:membership!.household_id,type:'payment_confirmed',
          title:'Payment confirmed',
          message:`Your payment of RM ${rm(applied).toFixed(2)} has been confirmed${outstandingBefore-applied>0.005?`. Your remaining outstanding balance is RM ${rm(outstandingBefore-applied).toFixed(2)}.`:'. All selected bills are fully paid.'}`}).catch(()=>{});
      } else {
        createNotification({userId:profile?.id??'',householdId:membership!.household_id,type:'manual_review',
          title:'Manual review required',message:'A payment could not be applied and was moved to manual review.'}).catch(()=>{});
      }
      loadNotifications();
      toast(applied>0?`Payment of RM ${rm(applied).toFixed(2)} confirmed & applied`:'Nothing to apply — moved to manual review');
    }catch(e){console.error('confirm failed',e);toast(e instanceof Error?e.message:'Confirmation failed')}
    finally{setConfirmingRef(null)}
  }
  /** Reload bills + splits + payments from the database into local state. */
  async function refreshFromDb(){
    if(!membership)return;
    const [dbBills, allSplits, pay] = await Promise.all([
      fetchBills(membership.household_id),
      membership.role==='treasurer' ? fetchSplits(membership.household_id) : fetchMySplits(membership.household_id),
      fetchPayments(membership.household_id),
    ]);
    const fmt=(d:string)=>new Date(`${d}T00:00:00`).toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'});
    setHouseholdBills(dbBills.map(b=>({id:b.id,name:b.name,category:b.category,amount:Number(b.amount),due:fmt(b.due_date),progress:b.status==='paid'?100:0,status:b.status==='paid'?'Paid':b.status==='collecting'?'Collecting':'Pending'})));
    setMemberBills((allSplits as DbSplit[]).map(s=>{
      const dbBill=dbBills.find(b=>b.id===s.bill_id);
      return {id:s.id,name:dbBill?.name??'Bill',category:dbBill?.category??'Other Expenses',month:new Date(`${dbBill?.billing_month??'2025-03-01'}T00:00:00`).toLocaleDateString('en-GB',{month:'long',year:'numeric'}),original:Number(s.original_amount),paid:Number(s.paid_amount),due:dbBill?fmt(dbBill.due_date):''};
    }));
    setRecords(pay.map(p=>({
      id:p.reference,date:fmtPayDate(p.created_at),
      categories:[p.type==='full'?'Full payment':'Partial payment'],
      amount:Number(p.amount),allocation:{},remaining:0,
      status:p.status==='pending_verification'?'Pending Verification':p.status==='paid'?'Paid':p.status==='partially_paid'?'Partially Paid':p.status==='manual_review'?'Manual Review':'Rejected',
      type:p.type==='full'?'Full':'Partial',member:(p as {payer?:{full_name?:string}}).payer?.full_name ?? ((p as {payer_id?:string}).payer_id===profile?.id?(profile?.full_name||'You'):'Member'),source:p.source==='fpx'?'FPX':'Receipt',
    })));
    // Track the DB id of the oldest pending payment (treasurer uses it to confirm).
    const pend=pay.find(p=>p.status==='pending_verification');
    setPendingDbId(pend?.id);
    if(pend){
      setPending({amount:Number(pend.amount),allocation:{},categories:[pend.type==='full'?'Full payment':'Partial payment'],type:pend.type==='full'?'Full':'Partial',reference:pend.reference,source:pend.source==='fpx'?'FPX':'Receipt'});
    } else setPending(null);
  }
  const [creatingBill,setCreatingBill]=useState(false);
  async function publishBill(bill:Bill,participantIds?:string[]){
    if(!membership){toast('Not connected to a household');return}
    if(creatingBill)return; // guard double-click: prevents duplicate bill rows
    setCreatingBill(true);
    try{
      // BillModal passes a display-formatted due date ("05 Mar 2025"); DB needs ISO.
      const dueISO=/^\d{4}-\d{2}-\d{2}$/.test(bill.due)?bill.due:(()=>{
        const [d,mon,y]=bill.due.split(' ');
        const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
        return `${y}-${String(months.indexOf(mon)+1).padStart(2,'0')}-${d}`;
      })();
      const now=new Date();
      const billingMonth=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-01`;
      await createBillWithSplit(membership.household_id,{
        name:bill.name,category:bill.category,amount:bill.amount,
        billingMonth,dueDate:dueISO,
      },participantIds);
      setModal(null);
      toast('✓ Bill added — "'+bill.name+'" has been split across '+(participantIds?.length??1)+' participant(s)');
      // Notification: bill published (actor = treasurer, RLS permits self-insert)
      createNotification({userId:profile?.id??'',householdId:membership.household_id,type:'bill_published',
        title:'New monthly bill published',message:`"${bill.name}" (RM ${bill.amount.toFixed(2)}) has been split across ${participantIds?.length??1} participant(s).`}).catch(()=>{});
      // Reload from DB so every screen reflects the real state.
      const [dbBills, splits] = await Promise.all([
        fetchBills(membership.household_id),
        membership.role==='treasurer' ? fetchSplits(membership.household_id) : fetchMySplits(membership.household_id),
      ]);
      const fmt=(d:string)=>new Date(`${d}T00:00:00`).toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric'});
      setHouseholdBills(dbBills.map(b=>({id:b.id,name:b.name,category:b.category,amount:Number(b.amount),due:fmt(b.due_date),progress:b.status==='paid'?100:0,status:b.status==='paid'?'Paid':b.status==='collecting'?'Collecting':'Pending'})));
      setMemberBills((splits as DbSplit[]).map(s=>{
        const dbBill=dbBills.find(b=>b.id===s.bill_id);
        return {id:s.id,name:dbBill?.name??'Bill',category:dbBill?.category??'Other Expenses',month:new Date(`${dbBill?.billing_month??'2025-03-01'}T00:00:00`).toLocaleDateString('en-GB',{month:'long',year:'numeric'}),original:Number(s.original_amount),paid:Number(s.paid_amount),due:dbBill?fmt(dbBill.due_date):''};
      }));
    }catch(e){
      console.error('createBill failed',e);
      toast(e instanceof Error?e.message:'Failed to create bill');
    }finally{setCreatingBill(false)}
  }
  async function removeBill(name:string){
    const target=householdBills.find(b=>b.name===name);
    setHouseholdBills(current=>current.filter(b=>b.name!==name));
    if(target?.id){
      const {error}=await dbDeleteBill(target.id);
      if(error){console.error('delete failed',error);toast('Failed to delete bill (check console)')}
      else toast(`${name} deleted`);
    }
  }
  function updateBill(name:string,patch:Partial<Bill>){
    setHouseholdBills(current=>current.map(b=>b.name===name?{...b,...patch}:b));
    setMemberBills(current=>current.map(b=>b.name===patch.name?{...b,name:patch.name,category:patch.category||b.category,original:patch.amount?rm(patch.amount/5):b.original,due:patch.due||b.due}:b));
  }
  return <>{page==='landing'?<Landing go={go}/>:page==='forgot'?<ForgotPassword go={go}/>:page==='reset'?<ResetPassword go={go}/>:page==='login'||page==='register'?<Auth page={page} go={go}/>:page==='onboarding'?<Onboarding go={go} onDone={r=>setRole(r)}/>:<AppShell page={page} go={go} openModal={setModal} toast={toast} householdBills={householdBills} deleteBill={removeBill} memberBills={memberBills} records={records} pending={pending} submitPayment={submitPayment} confirmPayment={p=>confirmPaymentDb(p.paymentId,p.actual)} isMemberRole={membership?.role==='resident'} receipt={receipt} clearReceipt={()=>setReceipt(null)} openReceipt={ids=>{setReceiptBillIds(ids);setModal('receipt')}} membership={membership} memberCount={memberCount} pendingDbId={pendingDbId} houseMembers={houseMembers} profile={profile} profileLoading={profileLoading} notifications={notifications} loadNotifications={loadNotifications} unreadCount={unreadCount} monthlyDbBills={monthlyDbBills}/>} {modal&&<BillModal type={modal} close={()=>setModal(null)} toast={toast} onCreate={publishBill} onUpdate={updateBill} householdBills={householdBills} submitReceipt={submitReceipt} receiptBillIds={receiptBillIds} houseMembers={houseMembers} creatingBill={creatingBill}/>} {notice&&<div className="fixed bottom-24 left-1/2 z-[70] flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-slate-950 px-4 py-3 text-xs font-semibold text-white shadow-2xl lg:bottom-6"><span className="grid size-5 place-items-center rounded-full bg-emerald-500"><Icon name="check" size={12}/></span>{notice}</div>}</>;}
