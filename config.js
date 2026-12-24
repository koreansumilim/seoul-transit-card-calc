/* ==========================================================================
   SeoulTap — T-money vs Climate Card Pass Calculator + Show This
   --------------------------------------------------------------------------
   Single source of truth for every fare, exclusion, tip, phrase and link.
   Edit this file only — no build step. GitHub Pages serves it as-is.

   Verified: 2026-12-24
   Official sources:
     - Seoul Metropolitan Government — Climate Card (short-term pass) intro
       https://news.seoul.go.kr/traffic/archives/510651  (modified 2026-12-15)
     - Seoul Metro / Visit Seoul — subway & bus fares (June 2026)
       https://korean.visitseoul.net/getting-around-seoul/1184
     - Seoul City fare table (1,550 / 1,500 / single 1,650)
       https://english.seoul.go.kr/policy/transportation/modes-of-transport/subway/
     - Foreign card payment from 2026-03-17 (avg 3.7% service fee)
       https://news.seoul.go.kr/traffic/archives/516544
     - AREX all-stop fares
       https://www.airportrailroad.com/train/normal/fare
   ========================================================================== */
window.SEOULTAP_CONFIG = {
  siteName: 'SeoulTap',
  publisherName: 'KJI Studio',
  siteUrl: 'https://koreansumilim.github.io/seoul-transit-card-calc/',
  verifiedDate: '2026-12-24',
  verifiedBadge: 'Fares verified Dec 24, 2026',
  themeColor: '#EAF6FF',

  /* Approximate currency conversion (show only as “≈”).
     Rates: Korea Eximbank trade base rate (매매기준율), Dec 23, 2026 — verified 2026-12-24. */
  exchangeRate: {
    krwPerUsd: 1337.6,
    note: 'Approx. ₩1,337.6 = US$1 (Korea Eximbank base rate, Dec 23, 2026). Actual card rates include bank fees.'
  },
  currencies: {
    verifiedDate: '2026-12-24',
    sourceLabel: 'Korea Eximbank trade base rate (매매기준율), Dec 23, 2026',
    sourceUrl: 'https://www.koreaexim.go.kr/',
    default: 'USD',
    note: 'Reference only — your bank or card rate includes fees and spreads.',
    list: [
      { code: 'USD', symbol: '$', label: 'USD', name: 'US dollar', krwPer: 1337.6, decimals: 2 },
      { code: 'EUR', symbol: '€', label: 'EUR', name: 'Euro', krwPer: 1431.37, decimals: 2 },
      { code: 'JPY', symbol: '¥', label: 'JPY', name: 'Japanese yen', krwPer: 8.2762, decimals: 0 }
    ]
  },

  /* ------------------------------------------------------------------------
     Emergency numbers — one-tap tel: links (Show This tab, top)
     ------------------------------------------------------------------------ */
  emergency: {
    kicker: 'Help · one tap',
    title: 'Emergency numbers',
    subtitle: 'Tap to call from any phone',
    note: '1330 is the Korea Travel Hotline (24h, English interpretation) — for directions, police help and complaints. 112 police · 119 fire & ambulance.',
    items: [
      { number: '1330', tel: 'tel:1330', icon: '☎️', label: 'Korea Travel Hotline', sub: '24h · English' },
      { number: '112', tel: 'tel:112', icon: '🚓', label: 'Police', sub: 'Emergency crime' },
      { number: '119', tel: 'tel:119', icon: '🚑', label: 'Fire / Ambulance', sub: 'Medical emergency' }
    ]
  },

  /* ------------------------------------------------------------------------
     Fares (KRW, adult, T-money card)
     ------------------------------------------------------------------------ */
  fares: {
    subwayBase: 1550,          // 10 km, transit card
    subwaySingle: 1650,        // single-journey ticket (+ ₩500 deposit, refunded)
    subwaySingleDeposit: 500,
    busBase: 1500,             // Seoul trunk / branch bus
    villageBus: 1200,
    nightBus: 2500,            // Owl bus (N)
    expressBus: 3000,          // Gwangyeok bus (not Climate Card)
    tmoneyCard: 3000,          // basic T-money card (designs ₩3,000–5,000)
    climateCard: 3000,         // physical Climate Card (separate, reusable)
    distanceNote: 'Subway: +₩100 every 5 km beyond 10 km (up to 50 km); +₩100 every 8 km beyond 50 km.',
    earlyBird: '20% off the first ride before 06:30 when you tap a card (subway).',
    transferNote: 'Subway ↔ Seoul bus transfers are free within 30 min (60 min from 21:00 to 07:00). Tap in and out every time; a single-journey ticket has no transfers.'
  },

  /* ------------------------------------------------------------------------
     Climate Card short-term passes (as of 2026-12-01; 30-day pass ended 2026-10-01)
     ------------------------------------------------------------------------ */
  passes: [
    { days: 1, price: 5000,  label: '1-day pass' },
    { days: 2, price: 8000,  label: '2-day pass' },
    { days: 3, price: 10000, label: '3-day pass' },
    { days: 5, price: 15000, label: '5-day pass' },
    { days: 7, price: 20000, label: '7-day pass' }
  ],
  youthPass: {
    days: 7,
    price: 13000,
    note: 'Youth (ages 13–18) 7-day pass ₩13,000 — temporary discount through Dec 31, 2026 (charge by Dec 25, 2026; age verification on the T-money Card&Pay site).'
  },

  /* Foreign-issued Visa / Mastercard (new Lines 1–8 machines, from 2026-03-17) */
  foreignCardFee: {
    rate: 0.037,
    shortLabel: 'Foreign card +3.7%',
    note: 'Paying for the Climate Card or single-journey ticket with a foreign-issued Visa/Mastercard or check card at the new Lines 1–8 station machines adds an average 3.7% service fee. T-money top-ups usually need cash.'
  },

  /* ------------------------------------------------------------------------
     Default calculator inputs
     ------------------------------------------------------------------------ */
  defaults: {
    days: 5,
    ridesPerDay: 4,
    fare: 1550,
    excluded: false,
    excludedRidesPerDay: 1,
    excludedFare: 4750,
    hasTmoney: false,
    foreignCard: true
  },

  presets: [
    { id: 'weekend', label: 'K-pop weekend', days: 2, ridesPerDay: 6, fare: 1550, excluded: false },
    { id: 'citybreak', label: 'City break', days: 4, ridesPerDay: 5, fare: 1550, excluded: false },
    { id: 'classic', label: '5-day classic', days: 5, ridesPerDay: 4, fare: 1550, excluded: false },
    { id: 'week', label: 'Full week', days: 7, ridesPerDay: 4, fare: 1550, excluded: false }
  ],

  /* ------------------------------------------------------------------------
     Climate Card short-term pass coverage (from 2026-10-01)
     ------------------------------------------------------------------------ */
  coverage: {
    included: [
      'Seoul-area subway stations (lines 1–9, Gyeongui–Jungang, Suin–Bundang, Sillim, Ui–Sinseol, etc. — inside Seoul only)',
      'Incheon Airport T1 / T2: tap OUT only on the AREX all-stop train after boarding inside the covered area',
      'Seoul-licensed city, village, night, circular and firefly buses — even outside Seoul city limits'
    ],
    excluded: [
      'Sinbundang Line (Gangnam ↔ Gwanggyo)',
      'GTX (A, B, C)',
      'Subway stations outside Seoul (e.g. Indeogwon, Jichuk, Jangam, Gwangmyeong, Gimpo Goldline, Gimpo / Goyang / Gwacheon / Guri / Seongnam / Hanam / Namyangju sections)',
      'Airport Railroad from Incheon Airport T1/T2 into Seoul (boarding at T1/T2 not allowed)',
      'Regional (gwangyeok) & airport limousine buses, buses licensed outside Seoul',
      'Ttareungyi public bikes and the Hangang Bus'
    ],
    notes: [
      'If you board inside Seoul and tap out at an excluded station, the pass is not valid — staff charge the standard fare from your boarding station.',
      'The 30-day resident Climate Card ended on Oct 1, 2026; visitors use the 1/2/3/5/7-day short-term passes.',
      'Validity runs from the first train (04:00) on the charge day to the last train (~04:00 the next day). Charging on the day you start sets day 1 — advance charging is not possible.',
      'No child or senior discount on short-term passes. Ttareungyi and the Hangang Bus are not included.'
    ]
  },

  /* Structured list of excluded lines/services (for quick edits / future features). */
  excludedLines: [
    { id: 'sinbundang', name: 'Sinbundang Line', note: 'Gangnam ↔ Gwanggyo — not covered', sampleFare: 2500 },
    { id: 'gtx', name: 'GTX (A, B, C)', note: 'Not covered', sampleFare: 3200 },
    { id: 'arex-airport', name: 'Airport Railroad from Incheon Airport T1/T2', note: 'Boarding at T1/T2 is not allowed; tap-out at T1/T2 from Seoul IS covered', sampleFare: 4750 },
    { id: 'outside-seoul', name: 'Subway stations outside Seoul', note: 'Gimpo, Goyang, Gwacheon, Guri, Seongnam, Hanam, Namyangju, Gimpo Goldline, Jichuk, Jangam, Gwangmyeong…', sampleFare: null },
    { id: 'regional-bus', name: 'Regional (gwangyeok) & airport limousine buses', note: 'And buses licensed outside Seoul', sampleFare: 3000 },
    { id: 'bikes-bus', name: 'Ttareungyi public bikes & Hangang Bus', note: 'Not included in short-term passes', sampleFare: 3000 }
  ],

  /* ------------------------------------------------------------------------
     Buying & recharging tips (cash vs foreign card)
     ------------------------------------------------------------------------ */
  tips: [
    {
      icon: '🎫',
      title: 'Where to buy the ₩3,000 card',
      lines: [
        'New transit-card vending machines inside Seoul Metro Lines 1–8 stations (440 machines at 273 stations) — passport not needed.',
        'Convenience stores near Line 9, Ui–Sinseol and Sillim stations (CU, GS25, 7-Eleven, emart24).',
        'One person = one card. A single physical card can be recharged again and again for later visits.'
      ]
    },
    {
      icon: '💳',
      title: 'Foreign card (Visa / Mastercard)',
      lines: [
        'From Mar 17, 2026, the new Lines 1–8 station machines accept foreign-issued Visa / Mastercard (credit or debit) and some QR pay services for the Climate Card and single-journey tickets.',
        'Average service fee: about 3.7% on top of the card + pass price.',
        'Ordinary T-money top-ups are usually cash only — keep some won (₩20,000–50,000) for your first day.'
      ]
    },
    {
      icon: '💵',
      title: 'Cash & machine tips',
      lines: [
        'Station machines take cash (₩1,000 notes) or Korean credit/debit cards (corporate cards not accepted); convenience-store T-money top-ups are cash only.',
        'Register the physical Climate Card on the T-money Card&Pay website (QR code on the back of the card) to check rides and request a refund.',
        'Refund = balance − used rides − ₩500 fee; request it within the pass validity period. Foreigners without a Korean bank account can get a cash refund at the T-money headquarters.'
      ]
    },
    {
      icon: '📱',
      title: 'iPhone vs Android',
      lines: [
        'iPhone (iOS): use the physical Climate Card — mobile short-term passes are Android only.',
        'Android 12+: you can issue a mobile Climate Card in the Mobile T-money or Samsung Wallet app (pay by bank transfer or your own-name card).',
        'Charge on the morning you start sightseeing: a 1-day pass charged at 18:00 covers only that evening.'
      ]
    }
  ],

  /* ------------------------------------------------------------------------
     Show This — full-screen Korean phrase cards
     ko = Korean, rom = romanized pronunciation, en = English
     ------------------------------------------------------------------------ */
  showThis: {
    intro: 'Tap a card to show it full-screen to a driver, shopkeeper, pharmacist or waiter. Works offline after your first visit.',
    categories: [
      {
        id: 'food',
        icon: '🍜',
        title: 'Food / Dining',
        subtitle: 'Restaurants, cafés, street stalls',
        cards: [
          { id: 'not-spicy', ko: '안 맵게 해주세요', rom: 'An maepge haejuseyo', en: 'Not spicy, please.' },
          { id: 'no-cilantro', ko: '고수 빼주세요', rom: 'Gosu ppaejuseyo', en: 'No cilantro, please.' },
          { id: 'takeout', ko: '포장해 주세요', rom: 'Pojanghae juseyo', en: 'Takeout, please.' },
          { id: 'pay', ko: '계산할게요', rom: 'Gyesanhalgeyo', en: "I'll pay now." },
          { id: 'allergy', special: 'allergy', ko: '알레르기 체크', rom: 'Allergy check', en: 'Pick allergens — show one combined card' }
        ]
      },
      {
        id: 'pharmacy',
        icon: '💊',
        title: 'Pharmacy / Urgent',
        subtitle: 'Pharmacies, clinics, emergencies',
        cards: [
          { id: 'stomach', ko: '배탈 났어요', rom: 'Baetal nasseoyo', en: 'I have an upset stomach / diarrhea.' },
          { id: 'fever', ko: '열이 나요', rom: 'Yeori nayo', en: 'I have a fever.' },
          { id: 'medicine', ko: '두통약이나 감기약 주세요', rom: 'Dutongyak-ina gamgiyak juseyo', en: 'Headache or cold medicine, please.' },
          { id: 'prescription', ko: '처방전 필요 없나요', rom: 'Cheobangjeon piryo eomnnayo', en: 'Does this need a prescription?' },
          { id: 'hospital', ko: '병원 가야 해요', rom: 'Byeongwon gaya haeyo', en: 'I need to go to a hospital / see a doctor.' }
        ]
      },
      {
        id: 'taxi',
        icon: '🚕',
        title: 'Taxi / Directions',
        subtitle: 'Taxis, drivers, asking the way',
        cards: [
          { id: 'destination', special: 'destination', ko: '여기로 가 주세요', rom: 'Yeogiro ga juseyo', en: 'Please take me here.' },
          { id: 'stop-here', ko: '여기서 세워 주세요', rom: 'Yeogiseo sewo juseyo', en: 'Please stop here.' },
          { id: 'pay-card', ko: '카드로 결제할게요', rom: 'Kadeuro gyeoljehalgeyo', en: "I'll pay by card." },
          { id: 'trunk', ko: '트렁크 열어 주세요', rom: 'Teureongkeu yeoreo juseyo', en: 'Please open the trunk.' }
        ]
      },
      {
        id: 'shopping',
        icon: '🛍️',
        title: 'Shopping / Basics',
        subtitle: 'Stores, markets, everyday requests',
        cards: [
          { id: 'tax-refund', ko: '면세 되나요?', rom: 'Myeonse doenayo?', en: 'Is tax refund available here?' },
          { id: 'bag', ko: '봉투 주세요', rom: 'Bongtu juseyo', en: 'A bag, please.' },
          { id: 'how-much', ko: '이거 얼마예요?', rom: 'Igeo eolmayeyo?', en: 'How much is this?' },
          { id: 'other-color-size', ko: '다른 색이나 사이즈 있나요?', rom: 'Dareun saegi-na saijeu innayo?', en: 'Do you have another color or size?' }
        ]
      }
    ],
    allergy: {
      key: 'allergy',
      label: 'Food allergies',
      hint: 'Select one or more — they combine into one Korean card.',
      items: [
        { key: 'nuts', ko: '견과류', rom: 'Gyeongwaryu', en: 'nuts' },
        { key: 'seafood', ko: '해산물', rom: 'Haesanmul', en: 'seafood' },
        { key: 'peanuts', ko: '땅콩', rom: 'Ttangkkong', en: 'peanuts' },
        { key: 'dairy', ko: '유제품', rom: 'Yujepum', en: 'dairy' },
        { key: 'gluten', ko: '글루텐', rom: 'Geulluten', en: 'gluten' },
        { key: 'pork', ko: '돼지고기', rom: 'Dwaejigogi', en: 'pork' }
      ],
      subKo: '알레르기가 있어요',
      subEn: 'I have a food allergy.'
    },
    destination: {
      label: 'Your taxi destinations in Korean (up to 3)',
      hint: 'Paste your hotel or address in Korean from your booking confirmation. Tap Show on a slot to display it big to the driver. Everything stays on this device only.',
      placeholder: 'e.g. 서울시 중구 명동길 14',
      subEn: 'Please take me to this address.',
      emptyHint: 'Add your Korean address above to show it to the driver.',
      savedText: '✓ Saved on this device',
      notSavedText: 'Not saved yet',
      showCta: 'Show ▸',
      clearCta: 'Clear',
      slots: [
        { id: 'hotel', label: 'Hotel' },
        { id: 'spot1', label: 'Spot 1' },
        { id: 'spot2', label: 'Spot 2' }
      ]
    },

    /* Custom big-text card + one-tap translation links (no translation API) */
    custom: {
      kicker: 'Anything else?',
      title: 'Custom big-text card',
      subtitle: 'Type or paste any Korean sentence and show it full-screen to the person in front of you. It never leaves this device.',
      placeholder: 'Paste or type any Korean sentence (or your own text)…',
      showCta: 'Show big text ▸',
      emptyHint: 'Type something above to show it in big letters.',
      overlayCat: '✍️ Custom big-text card',
      overlayHint: 'Show this screen to the person in front of you.',
      translateHint: 'Writing in English? Open your text in a translation app (opens a new tab):',
      translateEmptyHint: 'Type English above to fill the translation links.',
      google: { label: 'Open in Google Translate ↗', base: 'https://translate.google.com/?sl=en&tl=ko&text=' },
      papago: { label: 'Open in Papago ↗', base: 'https://papago.naver.com/?sk=en&tk=ko&st=' }
    }
  },

  /* ------------------------------------------------------------------------
     Seoul Local Lab guide PDFs (real live Ko-fi Shop links, verified 200)
     ------------------------------------------------------------------------ */
  guides: {
    kicker: 'Seoul Local Lab · Guides',
    title: 'Planning the rest of your Seoul trip?',
    subtitle: 'Hand-made English PDF guides by Seoul Local Lab — K-pop spots, shopping routes, travelling with a baby or toddler, and Korean postpartum care at home.',
    items: [
      {
        no: 'No. 01',
        title: 'K-Pop & K-Drama Seoul Holy Grounds Guide',
        desc: '50 pages · 58 places · NAVER Map links · 1-page checklist bonus',
        price: '$7.90',
        url: 'https://ko-fi.com/s/a59f1932cc',
        cta: 'View Guide No. 01'
      },
      {
        no: 'No. 02',
        title: 'Seoul Travel & Shopping Guide',
        desc: '63 pages · 135 NAVER Map links · A5 PDF, English',
        price: '$9.90',
        url: 'https://ko-fi.com/s/63d9e06591',
        cta: 'View Guide No. 02'
      },
      {
        no: 'No. 03',
        title: 'Seoul with Baby & Toddler Travel Guide',
        desc: '16-page A4 PDF · 10 stroller-friendly places · nursing rooms · phrase cards',
        price: '$5.90',
        url: 'https://ko-fi.com/s/ff4e318e78',
        cta: 'View Guide No. 03'
      },
      {
        no: 'No. 04',
        title: 'Korean Postpartum Care at Home',
        desc: '16-page A4 PDF · 21-day sanhujori meal plan · 5 mild recipes · grocery swaps',
        price: '$5.90',
        url: 'https://ko-fi.com/s/359d8b9151',
        cta: 'View Guide No. 04'
      }
    ]
  },

  /* ------------------------------------------------------------------------
     Quiet one-line coffee link (Seoul Local Lab · Ko-fi, verified 200 on 2026-12-24)
     ------------------------------------------------------------------------ */
  koFi: {
    text: 'Saved money on your Seoul trip?',
    cta: 'Buy us a coffee ☕',
    url: 'https://ko-fi.com/seoullocallab',
    note: 'Optional · Seoul Local Lab',
    verifiedDate: '2026-12-24'
  },

  /* ------------------------------------------------------------------------
     Official sources & FAQ
     ------------------------------------------------------------------------ */
  sources: [
    { label: 'Seoul Metropolitan Government — Climate Card (short-term pass) overview (modified Dec 15, 2026)', url: 'https://news.seoul.go.kr/traffic/archives/510651' },
    { label: 'Seoul Metropolitan Government — Short-term pass FAQ (Oct 1, 2026)', url: 'https://news.seoul.go.kr/traffic/public/climatecard-faq/faq-short' },
    { label: 'Seoul Metropolitan Government — Foreign card payment from Mar 17, 2026 (avg 3.7% fee)', url: 'https://news.seoul.go.kr/traffic/archives/516544' },
    { label: 'Visit Seoul — Subway & bus fares (June 2026)', url: 'https://korean.visitseoul.net/getting-around-seoul/1184' },
    { label: 'Seoul Metropolitan Government — Subway fares (English)', url: 'https://english.seoul.go.kr/policy/transportation/modes-of-transport/subway/' },
    { label: 'AREX — All-stop train fares (Seoul Station → Incheon Airport T1 ₩4,750)', url: 'https://www.airportrailroad.com/train/normal/fare' }
  ],

  faq: [
    {
      q: 'Which is cheaper in Seoul — T-money or the Climate Card short-term pass?',
      a: 'It depends on how many covered rides you take per day. T-money charges ₩1,550 per subway ride and ₩1,500 per Seoul bus ride (free transfers within 30 minutes), while the Climate Card short-term pass is unlimited for ₩5,000 (1 day), ₩8,000 (2 days), ₩10,000 (3 days), ₩15,000 (5 days) or ₩20,000 (7 days) plus a one-time ₩3,000 card. As a rule of thumb, the 5-day and 7-day passes pay off from about 3–4 covered rides a day; for 1–2 days you need 4–5 rides a day.'
    },
    {
      q: 'How much is the Climate Card short-term pass in 2026?',
      a: '1-day ₩5,000 · 2-day ₩8,000 · 3-day ₩10,000 · 5-day ₩15,000 · 7-day ₩20,000. The reusable plastic card costs ₩3,000 separately. A youth 7-day pass (ages 13–18) is ₩13,000 until Dec 31, 2026. The 30-day resident Climate Card ended on Oct 1, 2026.'
    },
    {
      q: 'What does the Climate Card short-term pass not cover?',
      a: 'Since Oct 1, 2026 it covers Seoul-area subway stations and Seoul-licensed city/village/night buses. Not covered: the Sinbundang Line, GTX, subway stations outside Seoul (including Gimpo, Goyang, Gwacheon, Guri, Seongnam, Hanam, Namyangju and the Gimpo Goldline), regional and airport limousine buses, and buses licensed outside Seoul. On the Airport Railroad you can tap out at Incheon Airport T1/T2 when coming from Seoul, but you cannot board there with the pass. Ttareungyi bikes and the Hangang Bus are not included.'
    },
    {
      q: 'Can I use a foreign Visa or Mastercard to buy the Climate Card?',
      a: 'Yes. Since Mar 17, 2026, foreign-issued Visa/Mastercard credit or debit cards are accepted at the new transit-card machines in Seoul Metro Lines 1–8 stations for the Climate Card (and the ₩3,000 card) and single-journey tickets. An average 3.7% service fee is added. Regular T-money top-ups at convenience stores are usually cash only, so carry some Korean won.'
    },
    {
      q: 'Where do I buy and recharge the Climate Card physical card?',
      a: 'Buy the ₩3,000 card at the new transit-card vending machines inside Seoul Metro Lines 1–8 stations (440 machines at 273 stations), at convenience stores near Line 9, Ui–Sinseol and Sillim stations, or at convenience stores. Recharge it at station machines, or with the Mobile T-money app (Android) / phone. Register the card on the T-money Card&Pay website (QR code on the back) to check rides and request a refund. One card per person.'
    },
    {
      q: 'When does the pass start and can I recharge it in advance?',
      a: 'No advance recharge. The day you charge the pass is day 1. A pass runs from the first train (04:00) on the start date to the last train on the final day (usually about 04:00 the next morning). Do not charge a 1-day pass at night — charge it in the morning you start sightseeing.'
    },
    {
      q: 'Do transfers count as separate rides with T-money?',
      a: 'No. With T-money, subway ↔ Seoul bus transfers are free within 30 minutes (60 minutes from 21:00 to 07:00) as long as you tap in and out. The calculator counts each paid ride; if you transfer a lot, enter the number of paid rides rather than every vehicle you board.'
    },
    {
      q: 'Is the Climate Card worth it for a 3-day or 5-day trip?',
      a: 'For a typical sightseeing trip with 4–6 subway or bus rides a day, yes. A 3-day pass is ₩10,000 (₩3,333/day) and a 5-day pass is ₩15,000 (₩3,000/day); with T-money that is the same as about 2.2 or 2.0 subway rides per day. Include the ₩3,000 card in your comparison, and remember the pass does not help on excluded lines such as the Sinbundang Line or GTX.'
    }
  ],

  disclaimer: 'SeoulTap is an independent travel tool and is not affiliated with the Seoul Metropolitan Government, Seoul Metro, T-money or AREX. Fares and rules were checked against official sources on Dec 24, 2026 and may change — confirm before you travel. Currency figures are rough reference estimates, not your card rate.'
};
