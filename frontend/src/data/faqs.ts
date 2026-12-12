export interface FAQItem {
  id: string;
  question: string;
  answer: string;
  actionText: string;
  actionHref: string;
}

export const FAQ_TITLE = 'ZIMOR – Frequently Asked Questions';

export const FAQS: FAQItem[] = [
  {
    id: 'shipping',
    question: 'When can I expect my ZIMOR order to arrive?',
    answer:
      'Orders are typically processed and dispatched within 24–48 hours, and generally take 3–7 working days to reach you across India. A live courier tracking link will be shared via email or WhatsApp as soon as your shipment is on its way.',
    actionText: 'View Shipping & Delivery Policy',
    actionHref: '/policy#shipping',
  },
  {
    id: 'returns',
    question: 'What is your return and exchange policy?',
    answer:
      'If you receive a damaged, defective, or incorrect item, or wish to request an exchange, please notify us within 24 hours of delivery. Products must remain unused, unwashed, and in their original packaging with tags intact.',
    actionText: 'View Return & Exchange Policy',
    actionHref: '/policy#returns',
  },
  {
    id: 'refunds',
    question: 'How and when are refunds processed?',
    answer:
      'Refunds are initiated within 48–72 hours after your returned product passes quality inspection. Prepaid orders are credited back in 5–7 working days, while COD orders receive a secure payout link via WhatsApp or email.',
    actionText: 'View Refund Policy',
    actionHref: '/policy#refund',
  },
  {
    id: 'cancellation',
    question: 'Can I cancel my order after placing it?',
    answer:
      'Orders can be cancelled upon request within 24 hours of placing the order, provided they have not yet been packed for dispatch. Once dispatched, you may refuse delivery at your doorstep for an eligible refund.',
    actionText: 'View Cancellation Policy',
    actionHref: '/policy#cancellation',
  },
  {
    id: 'warranty',
    question: 'Is my ZIMOR bag covered under warranty?',
    answer:
      'Yes, we offer a 6-month warranty on hardware components—such as zippers, clasps, buckles, locks, hooks, and rings—against manufacturing defects starting from the date of purchase.',
    actionText: 'View Warranty Policy',
    actionHref: '/policy#warranty',
  },
  {
    id: 'care',
    question: 'How can I keep my ZIMOR bag looking its best?',
    answer:
      'Gently clean faux leather with a soft damp cloth, wipe metal hardware with a dry cloth, and avoid direct heat or harsh chemicals. Clean spills immediately, use small pouches, and store inside your complimentary dust bag.',
    actionText: 'View Bag Care Guide',
    actionHref: '/policy#care',
  },
  {
    id: 'materials',
    question: 'What materials and craftsmanship go into ZIMOR pieces?',
    answer:
      'Every ZIMOR World piece is constructed from Superior Faux Leather with gold-tone hardware, structured bases, and organized interior pockets tailored for daily durability.',
    actionText: 'The Story Behind Zimor World',
    actionHref: '/about',
  },
  {
    id: 'laptop-fit',
    question: 'Which ZIMOR tote bag is best for carrying a laptop to the office?',
    answer:
      'Both of our structured work totes accommodate laptops up to 16 inches: the ZIMOR Delo Tote pairs organized interior compartments with front and back quick-access zip pockets plus a detachable wristlet pouch, while the ZIMOR Rabota Tote features a padded laptop compartment, adjustable detachable sling strap, and matching cosmetic pouch.',
    actionText: 'Compare Office & Laptop Totes',
    actionHref: '/category/tote-bags',
  },
  {
    id: 'tote-vs-shoulder',
    question: 'Should I choose a tote bag or a crescent shoulder bag for daily use?',
    answer:
      'Choose a structured tote bag (Delo or Rabota, 40 cm × 30 cm × 15 cm) when carrying a laptop, diary, and full workday essentials. Choose the ZIMOR Classic Shoulder Bag (27 cm × 25 cm × 8 cm) when you prefer a lightweight underarm silhouette for a smartphone, wallet, Kindle or iPad mini, and everyday outings.',
    actionText: 'Explore Classic Shoulder Bag',
    actionHref: '/product/zimor-classic-shoulder-bag',
  },
];
