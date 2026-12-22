import React, { useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  Clock,
  Copy,
  Check,
  HeartHandshake,
  ShieldCheck,
  Smartphone,
  CreditCard,
  AlertCircle,
  Phone,
  MessageCircle,
} from 'lucide-react';
import type { Lang } from '../lib/i18n';
import type { FundItem } from '../types';
import {
  DEFAULT_CONTACT_PHONE,
  buildWhatsAppDirectUrl,
  formatCurrencyINR,
  formatDateShort,
  suggestEmailFix,
} from '../lib/utils';

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

function loadRazorpayScript(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) {
      resolve(true);
      return;
    }
    const existing = document.querySelector('script[data-razorpay-checkout="true"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.Razorpay)));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.dataset['razorpayCheckout'] = 'true';
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

interface ReceiptData {
  receiptNumber: string;
  donorName: string;
  amountInr: number;
  frequency: string;
  fundTitle: string;
  paymentMethod?: string;
  paymentRef?: string;
  status: 'paid' | 'pending_verification';
  note: string;
}

export const FundsPage: React.FC<{
  lang: Lang;
  navigate: (to: string) => void;
}> = ({ lang, navigate }) => {
  const [funds, setFunds] = useState<FundItem[]>([]);
  const [donorWall, setDonorWall] = useState<
    Array<{ id: number; donorName: string; amountInr: number; frequency: string; createdAt: string }>
  >([]);
  const [enable80G, setEnable80G] = useState(false);
  const [razorpayConfigured, setRazorpayConfigured] = useState(false);
  const [upiConfigured, setUpiConfigured] = useState(false);
  const [upiId, setUpiId] = useState('');
  const [upiPayeeName, setUpiPayeeName] = useState('Punarchakra');
  const [bankDetailsNote, setBankDetailsNote] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState(DEFAULT_CONTACT_PHONE);
  const [loadingFunds, setLoadingFunds] = useState(true);

  const [selectedFund, setSelectedFund] = useState<FundItem | null>(null);
  const [paymentMode, setPaymentMode] = useState<'upi' | 'razorpay'>('upi');

  const [amount, setAmount] = useState(1000);
  const [frequency, setFrequency] = useState<'one_time' | 'monthly'>('one_time');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [emailHint, setEmailHint] = useState<string | null>(null);
  const [phone, setPhone] = useState('');
  const [pan, setPan] = useState('');
  const [utrRef, setUtrRef] = useState('');
  const [showOnWall, setShowOnWall] = useState(true);

  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);

  const loadFunds = () => {
    setLoadingFunds(true);
    fetch('/api/funds')
      .then((r) => r.json())
      .then((d) => {
        setFunds(d.funds || []);
        setDonorWall(d.donorWall || []);
        setEnable80G(Boolean(d.enableTaxReceipts80G));
        const hasRzp = Boolean(d.razorpayConfigured);
        const hasUpi = Boolean(d.upiConfigured && d.upiId);
        setRazorpayConfigured(hasRzp);
        setUpiConfigured(hasUpi);
        setUpiId(d.upiId || '');
        setUpiPayeeName(d.upiPayeeName || 'Punarchakra');
        setBankDetailsNote(d.bankDetailsNote || '');
        setContactEmail(d.contactEmail || '');
        const rawFundPhone = String(d.fundContactPhone || d.contactPhone || '').trim();
        setContactPhone(!rawFundPhone || rawFundPhone === '+91 90000 00000' ? DEFAULT_CONTACT_PHONE : rawFundPhone);
        if (!hasUpi && hasRzp) {
          setPaymentMode('razorpay');
        } else if (hasUpi) {
          setPaymentMode('upi');
        }
        setSelectedFund((prev) => prev || d.funds?.[0] || null);
      })
      .catch(() => undefined)
      .finally(() => setLoadingFunds(false));
  };

  useEffect(() => {
    loadFunds();
  }, []);

  const safeAmount = Math.max(1, Math.round(Number(amount) || 0));

  const upiDeepLink = useMemo(() => {
    if (!upiConfigured || !upiId) return '';
    const note = selectedFund
      ? `Punarchakra ${selectedFund.title}`.slice(0, 40)
      : 'Punarchakra Support';
    const params = new URLSearchParams({
      pa: upiId,
      pn: upiPayeeName || 'Punarchakra',
      am: String(safeAmount),
      cu: 'INR',
      tn: note,
    });
    return `upi://pay?${params.toString()}`;
  }, [upiConfigured, upiId, upiPayeeName, safeAmount, selectedFund]);

  useEffect(() => {
    if (!upiDeepLink) {
      setQrDataUrl('');
      return;
    }
    let cancelled = false;
    QRCode.toDataURL(upiDeepLink, {
      width: 220,
      margin: 1,
      color: { dark: '#141414', light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [upiDeepLink]);

  const handleCopyUpi = () => {
    if (!upiId) return;
    navigator.clipboard?.writeText(upiId).then(() => {
      setCopiedUpi(true);
      window.setTimeout(() => setCopiedUpi(false), 2000);
    });
  };

  const handleRazorpaySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFund) return;
    setError('');
    setSubmitting(true);

    try {
      const sdkLoaded = await loadRazorpayScript();
      if (!sdkLoaded || !window.Razorpay) {
        throw new Error('Could not load Razorpay checkout. Please check your internet connection or use Direct UPI Transfer.');
      }

      const orderRes = await fetch('/api/donations/razorpay/order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fundId: selectedFund.id,
          donorName: name,
          donorEmail: email,
          donorPhone: phone,
          amountInr: safeAmount,
          frequency,
          showOnWall,
          panNumber: pan,
        }),
      });
      const orderData = await orderRes.json();
      if (!orderRes.ok) {
        throw new Error(orderData.error || 'Could not start Razorpay checkout.');
      }

      const rzp = new window.Razorpay({
        key: orderData.keyId,
        amount: orderData.amountPaise,
        currency: 'INR',
        name: 'Punarchakra',
        description: orderData.fundTitle,
        order_id: orderData.orderId,
        prefill: {
          name,
          email,
          contact: phone,
        },
        theme: { color: '#D62828' },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            const verifyRes = await fetch('/api/donations/razorpay/verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                donationId: orderData.donationId,
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              }),
            });
            const verifyData = await verifyRes.json();
            if (!verifyRes.ok) {
              setError(verifyData.error || 'Payment verification failed.');
            } else {
              setReceipt(verifyData.receipt);
              setUtrRef('');
              loadFunds();
            }
          } catch {
            setError('Could not verify payment right now. Please contact our team with your payment ID.');
          } finally {
            setSubmitting(false);
          }
        },
        modal: {
          ondismiss: () => {
            setSubmitting(false);
          },
        },
      });
      rzp.open();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start payment.');
      setSubmitting(false);
    }
  };

  const handleUpiSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFund) return;
    setError('');
    setSubmitting(true);

    try {
      const res = await fetch('/api/donations/upi-submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fundId: selectedFund.id,
          donorName: name,
          donorEmail: email,
          donorPhone: phone,
          amountInr: safeAmount,
          frequency,
          showOnWall,
          panNumber: pan,
          utrRef: utrRef.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not submit your UPI transfer reference.');
      }
      setReceipt(data.receipt);
      setUtrRef('');
      loadFunds();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong.');
    } finally {
      setSubmitting(false);
    }
  };

  const anyPaymentLive = razorpayConfigured || upiConfigured;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
      <div className="max-w-2xl">
        <h1 className="text-3xl sm:text-4xl font-bold text-[#141414]">
          {lang === 'te' ? 'పునర్చక్రకు మద్దతు ఇవ్వండి' : 'Support Punarchakra'}
        </h1>
        <div className="w-12 h-1 bg-[#D62828] rounded-full mt-3" />
        <p className="mt-4 text-base text-[#52525B]">
          Every verified rupee goes directly into gloves, woven sacks, community sorting bins, recycler transport, and school kits.
        </p>
      </div>

      {/* Transparency bar */}
      <div className="mt-8 p-6 rounded-2xl bg-[#F7F7F8] border border-[#E5E7EB] flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap gap-6 text-sm">
          <div><strong className="text-[#D62828] tabular-nums">30%</strong> Gloves & sacks</div>
          <div><strong className="text-[#D62828] tabular-nums">25%</strong> Sorting bins</div>
          <div><strong className="text-[#D62828] tabular-nums">25%</strong> Transport & baling</div>
          <div><strong className="text-[#D62828] tabular-nums">20%</strong> School kits</div>
        </div>
        <button
          onClick={() => navigate('/about#how-donations-used')}
          className="text-sm font-semibold text-[#D62828] hover:underline whitespace-nowrap cursor-pointer"
        >
          How we use donations
        </button>
      </div>

      <div className="mt-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Fund categories */}
        <div className="lg:col-span-7 space-y-5">
          {funds.map((f) => {
            const pct = Math.min(100, Math.round((f.raisedInr / Math.max(1, f.goalInr)) * 100));
            const active = selectedFund?.id === f.id;
            return (
              <div
                key={f.id}
                onClick={() => setSelectedFund(f)}
                className={`p-6 rounded-2xl bg-white border transition-all cursor-pointer ${
                  active ? 'border-[#D62828] shadow-sm' : 'border-[#E5E7EB] hover:border-[#D62828]'
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <div className="text-xs font-medium text-[#D62828]">{f.category}</div>
                    <h2 className="text-xl font-semibold text-[#141414] mt-0.5">
                      {lang === 'te' && f.titleTe ? f.titleTe : f.title}
                    </h2>
                  </div>
                  <span className="text-xs font-semibold text-[#141414] tabular-nums">{pct}%</span>
                </div>
                <p className="mt-2 text-sm text-[#52525B]">
                  {lang === 'te' && f.descriptionTe ? f.descriptionTe : f.description}
                </p>
                <div className="mt-4">
                  <div className="h-2 rounded-full bg-[#F1F1F2] overflow-hidden">
                    <div className="h-full bg-[#D62828]" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="mt-2 flex justify-between text-xs text-[#52525B] tabular-nums">
                    <span className="font-semibold text-[#141414]">
                      {formatCurrencyINR(f.raisedInr)} verified
                    </span>
                    <span>Goal {formatCurrencyINR(f.goalInr)}</span>
                  </div>
                </div>
              </div>
            );
          })}

          {/* Verified Donor Wall */}
          <div className="pt-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-xl font-semibold text-[#141414]">Verified supporters (opt-in)</h2>
              <span className="inline-flex items-center gap-1 text-xs text-[#52525B]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#D62828]" /> Real transfers only
              </span>
            </div>
            {donorWall.length === 0 ? (
              <div className="mt-4 p-6 rounded-2xl bg-[#F7F7F8] border border-[#E5E7EB] text-sm text-[#52525B]">
                No verified contributions yet. Only confirmed bank/UPI or Razorpay payments appear on this wall.
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                {donorWall.map((d) => (
                  <div
                    key={d.id}
                    className="p-4 rounded-xl bg-[#F7F7F8] border border-[#E5E7EB] flex justify-between items-center text-sm"
                  >
                    <div>
                      <div className="font-medium text-[#141414]">{d.donorName}</div>
                      <div className="text-xs text-[#71717A]">{formatDateShort(d.createdAt)}</div>
                    </div>
                    <div className="font-semibold text-[#D62828] tabular-nums">
                      {formatCurrencyINR(d.amountInr)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Real Contribution Panel */}
        <div className="lg:col-span-5 lg:sticky lg:top-24">
          {receipt ? (
            <div className="p-7 rounded-2xl bg-white border border-[#D62828] shadow-sm text-center">
              {receipt.status === 'paid' ? (
                <CheckCircle2 className="w-11 h-11 text-[#D62828] mx-auto" />
              ) : (
                <Clock className="w-11 h-11 text-[#D62828] mx-auto" />
              )}
              <h3 className="text-2xl font-bold text-[#141414] mt-3">
                {receipt.status === 'paid'
                  ? `Thank you, ${receipt.donorName}`
                  : 'Transfer submitted'}
              </h3>
              <p className="text-sm text-[#52525B] mt-1">
                {formatCurrencyINR(receipt.amountInr)} ({receipt.frequency.replace('_', '-')}) for{' '}
                <strong>{receipt.fundTitle}</strong>
              </p>
              <div className="mt-4 p-3 rounded-xl bg-[#F7F7F8] text-xs font-mono text-[#141414] space-y-1">
                <div>Receipt: {receipt.receiptNumber}</div>
                {receipt.paymentRef && <div>Ref / UTR: {receipt.paymentRef}</div>}
                <div className="text-[#D62828] font-sans font-semibold">
                  {receipt.status === 'paid' ? 'Verified Paid' : 'Pending Admin Verification'}
                </div>
              </div>
              <p className="mt-3 text-xs text-[#52525B] leading-relaxed">{receipt.note}</p>
              <button
                onClick={() => setReceipt(null)}
                className="mt-5 px-5 py-2.5 rounded-xl bg-[#D62828] text-white text-sm font-semibold cursor-pointer"
              >
                Support another fund
              </button>
            </div>
          ) : loadingFunds ? (
            <div className="p-8 rounded-2xl bg-white border border-[#E5E7EB] text-sm text-[#71717A] text-center">
              Loading live payment options…
            </div>
          ) : !anyPaymentLive ? (
            <div className="p-7 rounded-2xl bg-white border border-[#E5E7EB] shadow-sm space-y-4">
              <div className="flex items-center gap-2 text-[#141414]">
                <AlertCircle className="w-5 h-5 text-[#D62828]" />
                <h2 className="text-lg font-bold">Live payments not set up yet</h2>
              </div>
              <p className="text-sm text-[#52525B] leading-relaxed">
                Punarchakra does not accept simulated or fake donations. To receive real funds, the admin must add their real UPI ID (or connect live Razorpay keys).
              </p>
              <div className="p-4 rounded-xl bg-[#F7F7F8] border border-[#E5E7EB] text-xs text-[#374151] space-y-2">
                <div className="font-semibold text-[#141414]">Fund support contact</div>
                {contactEmail && (
                  <a href={`mailto:${contactEmail}`} className="block hover:text-[#D62828] break-all">
                    Email: {contactEmail}
                  </a>
                )}
                <div className="flex flex-wrap items-center gap-3 pt-0.5">
                  <a
                    href={`tel:${contactPhone.replace(/[^\d+]/g, '')}`}
                    className="inline-flex items-center gap-1.5 font-semibold text-[#141414] hover:text-[#D62828]"
                  >
                    <Phone className="w-3.5 h-3.5 text-[#D62828]" /> {contactPhone}
                  </a>
                  <a
                    href={buildWhatsAppDirectUrl(
                      contactPhone,
                      'Hello Punarchakra, I would like to contribute to your cleanup drives.'
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-[#D62828] hover:underline"
                  >
                    <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                  </a>
                </div>
              </div>
              <button
                type="button"
                onClick={() => navigate('/admin?tab=settings')}
                className="w-full py-2.5 rounded-xl border border-[#D62828] text-[#D62828] hover:bg-[#FDECEC] text-sm font-semibold cursor-pointer"
              >
                Admin: Add real UPI ID in Settings
              </button>
            </div>
          ) : (
            <form
              onSubmit={paymentMode === 'razorpay' ? handleRazorpaySubmit : handleUpiSubmit}
              className="p-6 sm:p-7 rounded-2xl bg-white border border-[#E5E7EB] shadow-sm space-y-5"
            >
              <div className="flex items-center gap-2 text-[#141414]">
                <HeartHandshake className="w-5 h-5 text-[#D62828]" />
                <h2 className="text-lg font-bold">
                  {selectedFund ? selectedFund.title : 'Choose a fund'}
                </h2>
              </div>

              {upiConfigured && razorpayConfigured && (
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F7F7F8] border border-[#E5E7EB]">
                  <button
                    type="button"
                    onClick={() => setPaymentMode('upi')}
                    className={`py-2 text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                      paymentMode === 'upi' ? 'bg-white text-[#D62828] shadow-sm' : 'text-[#52525B]'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5" /> Direct UPI
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMode('razorpay')}
                    className={`py-2 text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                      paymentMode === 'razorpay' ? 'bg-white text-[#D62828] shadow-sm' : 'text-[#52525B]'
                    }`}
                  >
                    <CreditCard className="w-3.5 h-3.5" /> Card / Razorpay
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#F7F7F8] border border-[#E5E7EB]">
                <button
                  type="button"
                  onClick={() => setFrequency('one_time')}
                  className={`py-2 text-sm font-medium rounded-lg cursor-pointer ${
                    frequency === 'one_time' ? 'bg-white text-[#D62828] shadow-sm' : 'text-[#52525B]'
                  }`}
                >
                  One-time
                </button>
                <button
                  type="button"
                  onClick={() => setFrequency('monthly')}
                  className={`py-2 text-sm font-medium rounded-lg cursor-pointer ${
                    frequency === 'monthly' ? 'bg-white text-[#D62828] shadow-sm' : 'text-[#52525B]'
                  }`}
                >
                  Monthly
                </button>
              </div>

              <div className="grid grid-cols-4 gap-2">
                {[500, 1000, 2500, 5000].map((val) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setAmount(val)}
                    className={`py-2 text-sm font-semibold rounded-xl border cursor-pointer tabular-nums ${
                      amount === val
                        ? 'bg-[#D62828] text-white border-[#D62828]'
                        : 'bg-white text-[#141414] border-[#E5E7EB] hover:border-[#D62828]'
                    }`}
                  >
                    ₹{val}
                  </button>
                ))}
              </div>
              <input
                type="number"
                min={10}
                value={amount}
                onChange={(e) => setAmount(Number(e.target.value))}
                className="w-full px-4 py-2.5 rounded-xl border border-[#E5E7EB] text-sm tabular-nums"
                placeholder="Custom amount (INR)"
              />

              {/* Real Direct UPI Transfer Box */}
              {paymentMode === 'upi' && upiConfigured && (
                <div className="p-4 rounded-2xl bg-[#F7F7F8] border border-[#E5E7EB] space-y-3 text-center">
                  <div className="text-xs font-semibold text-[#141414]">
                    Step 1 — Pay real {formatCurrencyINR(safeAmount)} via any UPI app
                  </div>
                  {qrDataUrl && (
                    <div className="inline-block p-2.5 bg-white rounded-xl border border-[#E5E7EB]">
                      <img
                        src={qrDataUrl}
                        alt={`UPI QR code to pay ${upiPayeeName}`}
                        className="w-40 h-40 object-contain"
                      />
                    </div>
                  )}
                  <div className="text-xs text-[#52525B]">
                    Payee: <strong className="text-[#141414]">{upiPayeeName}</strong>
                  </div>
                  <div className="flex items-center justify-center gap-2">
                    <span className="px-3 py-1.5 rounded-lg bg-white border border-[#E5E7EB] font-mono text-xs text-[#141414]">
                      {upiId}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyUpi}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#E5E7EB] bg-white hover:border-[#D62828] text-xs font-medium text-[#141414] cursor-pointer"
                    >
                      {copiedUpi ? <Check className="w-3.5 h-3.5 text-[#D62828]" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedUpi ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  {upiDeepLink && (
                    <a
                      href={upiDeepLink}
                      className="inline-flex items-center justify-center gap-2 w-full py-2.5 rounded-xl bg-white border border-[#D62828] text-[#D62828] hover:bg-[#FDECEC] text-xs font-semibold"
                    >
                      <Smartphone className="w-4 h-4" /> Open UPI App (GPay / PhonePe / Paytm)
                    </a>
                  )}
                  {bankDetailsNote && (
                    <p className="text-[11px] text-[#52525B] whitespace-pre-line text-left pt-1">
                      {bankDetailsNote}
                    </p>
                  )}
                </div>
              )}

              <div className="space-y-3">
                {paymentMode === 'upi' && (
                  <div className="text-xs font-semibold text-[#141414]">
                    Step 2 — Enter your details & UPI UTR reference
                  </div>
                )}
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  className="w-full px-4 py-2.5 rounded-xl border border-[#E5E7EB] text-sm"
                />
                <div>
                  <input
                    required
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setEmailHint(suggestEmailFix(e.target.value));
                    }}
                    placeholder="Email for receipt"
                    className="w-full px-4 py-2.5 rounded-xl border border-[#E5E7EB] text-sm"
                  />
                  {emailHint && (
                    <button
                      type="button"
                      onClick={() => {
                        setEmail(emailHint);
                        setEmailHint(null);
                      }}
                      className="mt-1 text-xs text-[#D62828] hover:underline cursor-pointer"
                    >
                      Did you mean {emailHint}?
                    </button>
                  )}
                </div>
                <input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="Phone (optional)"
                  className="w-full px-4 py-2.5 rounded-xl border border-[#E5E7EB] text-sm"
                />
                {paymentMode === 'upi' && (
                  <input
                    required
                    value={utrRef}
                    onChange={(e) => setUtrRef(e.target.value)}
                    placeholder="12-digit UPI UTR / Transaction Ref ID"
                    className="w-full px-4 py-2.5 rounded-xl border border-[#D62828]/50 text-sm font-mono uppercase"
                  />
                )}
                {enable80G && (
                  <input
                    value={pan}
                    onChange={(e) => setPan(e.target.value)}
                    placeholder="PAN (optional for 80G receipt)"
                    className="w-full px-4 py-2.5 rounded-xl border border-[#E5E7EB] text-sm uppercase"
                  />
                )}
              </div>

              <label className="flex items-center gap-2.5 text-xs text-[#52525B] cursor-pointer">
                <input
                  type="checkbox"
                  checked={showOnWall}
                  onChange={(e) => setShowOnWall(e.target.checked)}
                  className="accent-[#D62828]"
                />
                Show my name on the public supporter wall after payment is verified
              </label>

              {error && <div className="p-3 rounded-xl bg-[#FDECEC] text-xs text-[#B01E1E]">{error}</div>}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3.5 rounded-xl bg-[#D62828] hover:bg-[#B01E1E] disabled:opacity-60 text-white font-semibold cursor-pointer tabular-nums"
              >
                {submitting
                  ? 'Please wait…'
                  : paymentMode === 'razorpay'
                  ? `Pay ${formatCurrencyINR(safeAmount)} via Razorpay`
                  : `Submit ${formatCurrencyINR(safeAmount)} Transfer Reference`}
              </button>
              <p className="text-[11px] text-center text-[#71717A] leading-relaxed">
                {paymentMode === 'razorpay'
                  ? 'Verified instantly on our server via Razorpay HMAC signature check.'
                  : 'Funds are counted & shown on the public wall only after the admin verifies real receipt in their UPI/bank app.'}
              </p>
              <div className="pt-3 border-t border-[#F1F1F2] flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs text-[#52525B]">
                <a
                  href={`tel:${contactPhone.replace(/[^\d+]/g, '')}`}
                  className="inline-flex items-center gap-1 font-semibold text-[#141414] hover:text-[#D62828]"
                >
                  <Phone className="w-3.5 h-3.5 text-[#D62828]" /> {contactPhone}
                </a>
                <a
                  href={buildWhatsAppDirectUrl(
                    contactPhone,
                    'Hello Punarchakra, I have a question about supporting your funds.'
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-semibold text-[#D62828] hover:underline"
                >
                  <MessageCircle className="w-3.5 h-3.5" /> WhatsApp fund support
                </a>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
