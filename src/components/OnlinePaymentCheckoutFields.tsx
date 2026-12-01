import React from 'react';
import { CreditCard, Smartphone } from 'lucide-react';
import type { OnlinePaymentMethod } from '../types.ts';

export interface PaymentMethodFormState {
  paymentMethod: OnlinePaymentMethod;
  mobileNumber: string;
  cardHolderName: string;
  cardNumber: string;
  cardExpiry: string;
  cardCvc: string;
}

export function validatePaymentMethodInput(
  state: PaymentMethodFormState,
  fallbackPhone?: string,
  liveHostedCardRedirect = false
): {
  valid: boolean;
  error?: string;
  payload?: {
    paymentMethod: OnlinePaymentMethod;
    mobileNumber?: string;
    cardLast4?: string;
    cardHolderName?: string;
  };
} {
  if (state.paymentMethod === 'airtel_money' || state.paymentMethod === 'mtn_momo') {
    const raw = (state.mobileNumber || fallbackPhone || '').trim();
    const digits = raw.replace(/\D/g, '');
    if (digits.length < 9 || digits.length > 15) {
      return {
        valid: false,
        error: `Enter a valid ${
          state.paymentMethod === 'airtel_money' ? 'Airtel Money' : 'MTN MoMo'
        } phone number (e.g. 097... or +260...).`,
      };
    }
    return {
      valid: true,
      payload: {
        paymentMethod: state.paymentMethod,
        mobileNumber: raw,
      },
    };
  }

  if (liveHostedCardRedirect) {
    return {
      valid: true,
      payload: {
        paymentMethod: 'card',
      },
    };
  }

  // Card validation happens locally; full PAN and CVC are NEVER transmitted to the server
  const cardDigits = state.cardNumber.replace(/\D/g, '');
  if (cardDigits.length < 13 || cardDigits.length > 19) {
    return { valid: false, error: 'Enter a valid 13 to 19 digit card number.' };
  }
  const expiryMatch = state.cardExpiry.trim().match(/^(\d{2})\s*\/\s*(\d{2})$/);
  if (!expiryMatch) {
    return { valid: false, error: 'Enter card expiry in MM/YY format.' };
  }
  const month = Number(expiryMatch[1]);
  if (month < 1 || month > 12) {
    return { valid: false, error: 'Enter a valid expiry month (01–12).' };
  }
  const cvcDigits = state.cardCvc.replace(/\D/g, '');
  if (cvcDigits.length < 3 || cvcDigits.length > 4) {
    return { valid: false, error: 'Enter a valid 3 or 4 digit security code (CVC).' };
  }
  const holder = state.cardHolderName.trim();
  if (!holder) {
    return { valid: false, error: 'Enter the cardholder name.' };
  }

  return {
    valid: true,
    payload: {
      paymentMethod: 'card',
      cardLast4: cardDigits.slice(-4),
      cardHolderName: holder.slice(0, 50),
    },
  };
}

function formatCardNumberDisplay(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 16);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ').trim();
}

function formatExpiryDisplay(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

interface OnlinePaymentCheckoutFieldsProps {
  value: PaymentMethodFormState;
  onChange: (next: PaymentMethodFormState) => void;
  disabled?: boolean;
  liveHostedCardRedirect?: boolean;
}

export const OnlinePaymentCheckoutFields: React.FC<OnlinePaymentCheckoutFieldsProps> = ({
  value,
  onChange,
  disabled = false,
  liveHostedCardRedirect = false,
}) => {
  const methods: Array<{
    id: OnlinePaymentMethod;
    label: string;
    sublabel: string;
    Icon: React.FC<{ className?: string }>;
  }> = [
    { id: 'airtel_money', label: 'Airtel Money', sublabel: 'Instant prompt', Icon: Smartphone },
    { id: 'mtn_momo', label: 'MTN MoMo', sublabel: 'Instant prompt', Icon: Smartphone },
    {
      id: 'card',
      label: 'Card',
      sublabel: liveHostedCardRedirect ? 'Secure checkout' : 'Visa / Mastercard',
      Icon: CreditCard,
    },
  ];

  return (
    <div className="space-y-3">
      <div>
        <p className="text-[11px] font-medium text-zinc-300 mb-1.5">Payment Method</p>
        <div className="grid grid-cols-3 gap-1.5">
          {methods.map((m) => {
            const active = value.paymentMethod === m.id;
            const Icon = m.Icon;
            return (
              <button
                key={m.id}
                type="button"
                disabled={disabled}
                onClick={() => onChange({ ...value, paymentMethod: m.id })}
                className={`border p-2 text-left transition-colors cursor-pointer disabled:opacity-50 ${
                  active
                    ? 'border-[#D4AF37] bg-[#D4AF37]/15 text-[#F3E5AB]'
                    : 'border-zinc-800 bg-[#09090B] text-zinc-300 hover:border-zinc-700'
                }`}
              >
                <Icon className={`h-3.5 w-3.5 mb-1 ${active ? 'text-[#D4AF37]' : 'text-zinc-400'}`} />
                <p className="text-[11px] font-semibold leading-tight">{m.label}</p>
                <p className="text-[10px] text-zinc-500 mt-0.5">{m.sublabel}</p>
              </button>
            );
          })}
        </div>
      </div>

      {value.paymentMethod === 'airtel_money' || value.paymentMethod === 'mtn_momo' ? (
        <div>
          <label className="block text-[11px] font-medium text-zinc-300 mb-1">
            {value.paymentMethod === 'airtel_money' ? 'Airtel Money Number *' : 'MTN MoMo Number *'}
          </label>
          <input
            type="tel"
            disabled={disabled}
            value={value.mobileNumber}
            onChange={(e) => onChange({ ...value, mobileNumber: e.target.value })}
            placeholder={value.paymentMethod === 'airtel_money' ? '+260 97 ...' : '+260 96 ...'}
            className="min-h-[38px] w-full border border-zinc-800 bg-[#09090B] px-3 py-1.5 font-mono-tabular text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none disabled:opacity-50"
          />
          <p className="text-[10px] text-zinc-500 mt-1">
            Approve the mobile money prompt on your phone to receive automatic payment confirmation.
          </p>
        </div>
      ) : liveHostedCardRedirect ? (
        <div className="border border-zinc-800 bg-[#09090B] px-3 py-2.5 space-y-1">
          <p className="text-[11px] font-medium text-zinc-200">
            Encrypted Hosted Card Checkout
          </p>
          <p className="text-[10px] text-zinc-400 leading-relaxed">
            Clicking Pay creates a verified Visa/Mastercard checkout session with our live payment
            processor. Your card details are entered on the provider&apos;s encrypted page and
            confirmed automatically here.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          <div>
            <label className="block text-[11px] font-medium text-zinc-300 mb-1">
              Cardholder Name *
            </label>
            <input
              type="text"
              disabled={disabled}
              value={value.cardHolderName}
              onChange={(e) => onChange({ ...value, cardHolderName: e.target.value })}
              placeholder="Name on card"
              className="min-h-[38px] w-full border border-zinc-800 bg-[#09090B] px-3 py-1.5 text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none disabled:opacity-50"
            />
          </div>

          <div>
            <label className="block text-[11px] font-medium text-zinc-300 mb-1">
              Card Number *
            </label>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="cc-number"
              disabled={disabled}
              value={value.cardNumber}
              onChange={(e) =>
                onChange({ ...value, cardNumber: formatCardNumberDisplay(e.target.value) })
              }
              placeholder="4000 0000 0000 0000"
              className="min-h-[38px] w-full border border-zinc-800 bg-[#09090B] px-3 py-1.5 font-mono-tabular text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none disabled:opacity-50"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-medium text-zinc-300 mb-1">
                Expiry (MM/YY) *
              </label>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="cc-exp"
                disabled={disabled}
                value={value.cardExpiry}
                onChange={(e) =>
                  onChange({ ...value, cardExpiry: formatExpiryDisplay(e.target.value) })
                }
                placeholder="MM/YY"
                className="min-h-[38px] w-full border border-zinc-800 bg-[#09090B] px-3 py-1.5 font-mono-tabular text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none disabled:opacity-50"
              />
            </div>

            <div>
              <label className="block text-[11px] font-medium text-zinc-300 mb-1">
                CVC *
              </label>
              <input
                type="password"
                inputMode="numeric"
                autoComplete="cc-csc"
                maxLength={4}
                disabled={disabled}
                value={value.cardCvc}
                onChange={(e) =>
                  onChange({ ...value, cardCvc: e.target.value.replace(/\D/g, '').slice(0, 4) })
                }
                placeholder="123"
                className="min-h-[38px] w-full border border-zinc-800 bg-[#09090B] px-3 py-1.5 font-mono-tabular text-xs text-zinc-100 focus:border-[#D4AF37] focus:outline-none disabled:opacity-50"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
