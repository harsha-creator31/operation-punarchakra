export type AgeGroupCode = 'under_18' | '18_25' | '26_40' | '41_60' | '60_plus';

export interface AgePrecaution {
  level: 'warning' | 'caution' | 'info';
  title: string;
  titleTe: string;
  tips: string[];
  tipsTe: string[];
  recommendedRole: string;
}

export function ageGroupFromNumber(age: number): AgeGroupCode {
  if (age < 18) return 'under_18';
  if (age <= 25) return '18_25';
  if (age <= 40) return '26_40';
  if (age <= 60) return '41_60';
  return '60_plus';
}

export function getAgePrecaution(ageGroup: AgeGroupCode, exactAge?: number): AgePrecaution {
  if (typeof exactAge === 'number' && !Number.isNaN(exactAge) && exactAge > 0 && exactAge < 12) {
    return {
      level: 'warning',
      title: `Safety precautions for children (age ${exactAge})`,
      titleTe: `పిల్లల కోసం భద్రతా సూచనలు (వయసు ${exactAge})`,
      tips: [
        'Welcome! No age limit — please keep a parent or guardian beside you at all times.',
        'Pick only clean, dry bottles or light wrappers in open safe areas.',
        'Stay away from roads, deep water, open drains, sharp metal, glass, or needles.',
        'Wear gloves, closed shoes, and drink water regularly.',
      ],
      tipsTe: [
        'స్వాగతం! ఎటువంటి వయసు పరిమితి లేదు — తల్లిదండ్రులు లేదా సంరక్షకులు ఎల్లప్పుడూ తోడుగా ఉండాలి.',
        'రోడ్లు, లోతైన నీరు, గాజు ముక్కలు లేదా పదునైన వస్తువుల దగ్గరకు వెళ్లకండి.',
        'పొడి సీసాలు మరియు కవర్లను మాత్రమే గ్లౌజులు వేసుకుని ఏరండి.',
        'క్రమంగా నీరు త్రాగండి మరియు మూసిన షూలు ధరించండి.',
      ],
      recommendedRole: 'Light bottle collection with guardian & awareness',
    };
  }

  switch (ageGroup) {
    case 'under_18':
      return {
        level: 'warning',
        title: exactAge
          ? `Safety precautions for young volunteers (age ${exactAge})`
          : 'Safety precautions for volunteers under 18',
        titleTe: '18 ఏళ్ల లోపు వాలంటీర్లకు భద్రతా సూచనలు',
        tips: [
          'Welcome to join — let your parent, teacher, or team leader know where you are volunteering.',
          'Wear thick gloves and closed footwear; never touch glass, medical waste, or chemical cans.',
          'Stay within visible group zones away from traffic lanes and deep water.',
          'Carry drinking water and take shade breaks every 20 minutes.',
        ],
        tipsTe: [
          'మీరు తప్పకుండా చేరవచ్చు — తల్లిదండ్రులు లేదా టీమ్ లీడర్‌కు సమాచారం ఇచ్చి పాల్గొనండి.',
          'మందపాటి గ్లౌజులు మరియు షూలు ధరించండి. గాజు ముక్కలు లేదా వైద్య వ్యర్థాలను తాకకండి.',
          'బృందం కనిపించే ప్రదేశంలోనే ఉండండి; రోడ్డు మరియు లోతైన నీటికి దూరంగా ఉండండి.',
          'నీరు వెంట ఉంచుకోండి మరియు ప్రతి 20 నిమిషాలకు విశ్రాంతి తీసుకోండి.',
        ],
        recommendedRole: 'Sorting dry plastics, counting & awareness posters',
      };
    case '18_25':
      return {
        level: 'info',
        title: 'Safety tips for ages 18–25',
        titleTe: '18–25 ఏళ్ల వాలంటీర్లకు సూచనలు',
        tips: [
          'Wear gloves and closed shoes before touching any waste.',
          'Lift filled sacks with bent knees — team up for heavy bags over 15 kg.',
          'Keep hydrated and apply sun protection for outdoor morning/afternoon drives.',
          'Flag sharp objects, glass, or hazardous drums to the team lead instead of handling them.',
        ],
        tipsTe: [
          'గ్లౌజులు మరియు షూలు ధరించకుండా వ్యర్థాలను తాకకండి.',
          'బరువైన సంచులను ఒంటరిగా ఎత్తకుండా ఇద్దరు కలిసి ఎత్తండి.',
          'సరిపడా నీరు త్రాగండి మరియు ఎండలో టోపీ/సన్‌స్క్రీన్ వాడండి.',
        ],
        recommendedRole: 'Collection, weighing, sorting & photo logging',
      };
    case '26_40':
      return {
        level: 'info',
        title: 'Safety tips for ages 26–40',
        titleTe: '26–40 ఏళ్ల వాలంటీర్లకు సూచనలు',
        tips: [
          'Wear durable gloves and closed footwear; carry hand sanitizer and basic first aid.',
          'Help coordinate safe zones and check in on younger or senior teammates.',
          'Never burn plastic or inhale fumes from open dump piles.',
          'Lift heavy bags safely and take short water breaks.',
        ],
        tipsTe: [
          'గ్లౌజులు, షూలు మరియు హ్యాండ్ శానిటైజర్ తప్పనిసరిగా వాడండి.',
          'పిల్లలు మరియు వృద్ధుల భద్రతను గమనిస్తూ బృందాన్ని నడిపించండి.',
          'ప్లాస్టిక్‌ను ఎప్పుడూ కాల్చకండి.',
        ],
        recommendedRole: 'Team coordination, heavy lifting & recycler dispatch',
      };
    case '41_60':
      return {
        level: 'caution',
        title: 'Safety precautions for ages 41–60',
        titleTe: '41–60 ఏళ్ల వాలంటీర్లకు భద్రతా సూచనలు',
        tips: [
          'Pace yourself comfortably and take shade breaks every 20–30 minutes.',
          'Avoid carrying heavy sacks alone; use a helper or sorting crate.',
          'Wear supportive closed shoes, a cap, and keep regular hydration and personal medication handy.',
          'Watch your footing on uneven riverbanks, wet steps, or slopes.',
        ],
        tipsTe: [
          'ప్రతి 20–30 నిమిషాలకు నీడలో విశ్రాంతి తీసుకోండి.',
          'బరువైన సంచులను ఒంటరిగా మోయకండి.',
          'నీరు మరియు అవసరమైన వ్యక్తిగత మందులను వెంట ఉంచుకోండి.',
        ],
        recommendedRole: 'Sorting station lead, weighing log & team guidance',
      };
    case '60_plus':
      return {
        level: 'warning',
        title: exactAge
          ? `Safety precautions for senior volunteers (age ${exactAge})`
          : 'Safety precautions for senior volunteers (60+)',
        titleTe: '60+ సీనియర్ వాలంటీర్లకు భద్రతా సూచనలు',
        tips: [
          'Warmly welcome! We recommend lighter seated or shaded roles such as sorting, logging weights, guiding volunteers, or photography.',
          'Avoid bending repeatedly, slippery riverbanks, steep steps, or heavy lifting.',
          'Stay hydrated, wear a sun hat and comfortable closed shoes, and keep personal medication with you.',
          'Let the team leader know right away if you feel tired or dizzy.',
        ],
        tipsTe: [
          'మీకు హృదయపూర్వక స్వాగతం! నీడలో కూర్చుని వర్గీకరణ, తూకం నమోదు లేదా మార్గదర్శకత్వం వంటి తేలికపాటి బాధ్యతలు తీసుకోండి.',
          'ఎక్కువగా వంగడం, జారుడు మెట్లపై నడవడం మరియు బరువులు ఎత్తడం మానుకోండి.',
          'నీరు, టోపీ మరియు అవసరమైన మందులను వెంట ఉంచుకోండి.',
        ],
        recommendedRole: 'Shaded sorting desk, weighing records & community mentoring',
      };
  }
}

export function ageGroupLabel(ageGroup: AgeGroupCode, exactAge?: number): string {
  const base: Record<AgeGroupCode, string> = {
    under_18: 'Under 18',
    '18_25': '18–25',
    '26_40': '26–40',
    '41_60': '41–60',
    '60_plus': '60+',
  };
  return exactAge ? `Age ${exactAge} (${base[ageGroup]})` : base[ageGroup];
}
