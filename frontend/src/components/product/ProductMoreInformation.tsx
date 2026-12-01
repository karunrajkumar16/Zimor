import React from 'react';

export const ZIMOR_PRODUCT_COMPLIANCE_INFO = {
  manufacturedAndMarketedBy: 'V.S. Creation',
  brand: 'ZIMOR',
  customerCareEmail: 'care@zimorworld.com',
  countryOfOrigin: 'India',
} as const;

interface ProductMoreInformationProps {
  careInstructions?: string[];
}

export const ProductMoreInformation: React.FC<ProductMoreInformationProps> = ({
  careInstructions,
}) => {
  return (
    <div className="pb-4 text-xs sm:text-[13px] text-ink-secondary leading-relaxed space-y-3">
      <div>
        <p className="font-medium text-ink uppercase tracking-wider text-[11px] mb-0.5">
          MANUFACTURED &amp; MARKETED BY
        </p>
        <p className="text-xs text-ink-muted">
          {ZIMOR_PRODUCT_COMPLIANCE_INFO.manufacturedAndMarketedBy}
        </p>
      </div>

      <div>
        <p className="font-medium text-ink uppercase tracking-wider text-[11px] mb-0.5">
          BRAND:
        </p>
        <p className="text-xs text-ink-muted">
          {ZIMOR_PRODUCT_COMPLIANCE_INFO.brand}
        </p>
      </div>

      <div>
        <p className="font-medium text-ink uppercase tracking-wider text-[11px] mb-0.5">
          CUSTOMER CARE:
        </p>
        <a
          href={`mailto:${ZIMOR_PRODUCT_COMPLIANCE_INFO.customerCareEmail}`}
          className="inline-block py-0.5 text-xs text-ink-muted underline decoration-line underline-offset-4 hover:text-ink hover:decoration-ink focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ink rounded-xs transition-colors"
        >
          {ZIMOR_PRODUCT_COMPLIANCE_INFO.customerCareEmail}
        </a>
      </div>

      <div>
        <p className="font-medium text-ink uppercase tracking-wider text-[11px] mb-0.5">
          COUNTRY OF ORIGIN:
        </p>
        <p className="text-xs text-ink-muted">
          {ZIMOR_PRODUCT_COMPLIANCE_INFO.countryOfOrigin}
        </p>
      </div>

      {careInstructions && careInstructions.length > 0 && (
        <div className="pt-2 border-t border-line">
          <p className="font-medium text-ink uppercase tracking-wider text-[11px] mb-1">
            Care Instructions
          </p>
          <ul className="list-disc pl-4 space-y-1 text-xs">
            {careInstructions.map((inst, idx) => (
              <li key={idx}>{inst}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};
