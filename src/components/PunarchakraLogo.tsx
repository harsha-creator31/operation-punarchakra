import React from 'react';

interface PunarchakraMarkProps {
  size?: number;
  className?: string;
}

export const PunarchakraMark: React.FC<PunarchakraMarkProps> = ({ size = 32, className = '' }) => (
  <img
    src="/images/punarchakra-logo.png"
    alt="Punarchakra logo mark"
    width={size}
    height={size}
    className={`shrink-0 object-contain select-none ${className}`}
    style={{ width: size, height: size }}
    draggable={false}
  />
);

export const PunarchakraLogo: React.FC<{
  size?: number;
  label?: string;
  subtitle?: string;
  className?: string;
}> = ({ size = 34, label = 'Punarchakra', subtitle, className = '' }) => (
  <span className={`inline-flex items-center gap-2 ${className}`}>
    <PunarchakraMark size={size} />
    <span className="flex flex-col leading-none text-left">
      <span
        className="font-bold tracking-tight text-[#141414]"
        style={{ fontFamily: 'var(--font-display)', fontSize: size >= 38 ? '1.25rem' : '1.18rem' }}
      >
        {label}
      </span>
      {subtitle && (
        <span className="text-[11px] font-medium text-[#71717A] mt-0.5">{subtitle}</span>
      )}
    </span>
  </span>
);
