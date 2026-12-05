import React from 'react';

interface ShopCartLogoProps {
  className?: string;
  variant?: 'dark' | 'light';
  size?: 'sm' | 'md' | 'lg';
}

export const AmazonLogo: React.FC<ShopCartLogoProps> = ({
  className = '',
  variant = 'dark',
  size = 'md',
}) => {
  const isDarkText = variant === 'dark';
  const primaryTextColor = isDarkText ? '#0f172a' : '#ffffff';
  const accentColor = isDarkText ? '#e58400' : '#fbbf24';
  const swooshColor = isDarkText ? '#e58400' : '#fbbf24';
  const subColor = isDarkText ? '#64748b' : '#94a3b8';

  const heightMap = {
    sm: 'h-6',
    md: 'h-8 sm:h-9',
    lg: 'h-10 sm:h-12',
  };

  return (
    <div
      className={`inline-flex items-center gap-1.5 select-none cursor-pointer ${heightMap[size]} ${className}`}
      aria-label="Shopcart"
    >
      <svg
        viewBox="0 0 155 38"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-full w-auto"
      >
        {/* Shopping Cart Glyph */}
        <path
          d="M 6 12 L 11 12 L 15 26 L 27 26 L 30 15 L 13 15"
          stroke={accentColor}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="17" cy="29" r="2" fill={accentColor} />
        <circle cx="25" cy="29" r="2" fill={accentColor} />

        {/* "shop" text */}
        <text
          x="35"
          y="24"
          fill={primaryTextColor}
          fontSize="21"
          fontWeight="800"
          fontFamily="system-ui, -apple-system, sans-serif"
          letterSpacing="-0.5px"
        >
          shop
        </text>

        {/* "cart" text */}
        <text
          x="83"
          y="24"
          fill={accentColor}
          fontSize="21"
          fontWeight="900"
          fontFamily="system-ui, -apple-system, sans-serif"
          letterSpacing="-0.5px"
        >
          cart
        </text>

        {/* Curved upward smile / swoosh under "shopcart" */}
        <path
          d="M 40 31 C 70 37, 105 37, 126 29"
          stroke={swooshColor}
          strokeWidth="3"
          strokeLinecap="round"
        />
        <path
          d="M 122 26 L 129 29.5 L 125 34 Z"
          fill={swooshColor}
        />

        {/* .in subscript */}
        <text
          x="129"
          y="20"
          fill={subColor}
          fontSize="10"
          fontWeight="700"
          fontFamily="system-ui, -apple-system, sans-serif"
        >
          .in
        </text>
      </svg>
    </div>
  );
};

export const ShopCartLogo = AmazonLogo;
