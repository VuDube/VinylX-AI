import React from 'react';
import { MapPin } from 'lucide-react';
import { useNavigate } from 'react-router';
import { COPY } from '../copy';
import { useDeliveryPrefs } from '../lib/prefs';

export const DeliveryPill: React.FC = () => {
  const navigate = useNavigate();
  const { currency, city } = useDeliveryPrefs();

  return (
    <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-xs text-muted-foreground">
      <MapPin className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
      <button
        type="button"
        onClick={() => navigate('/settings')}
        className="flex min-h-[44px] items-center gap-1 hover:text-foreground cursor-pointer"
      >
        <span>
          {COPY.home.deliveryPrefix} {currency} · {city}
        </span>
      </button>
    </div>
  );
};
