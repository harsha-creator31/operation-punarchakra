export const IMAGES = {
  hero: '/images/hero_cleanup_volunteers_1797908898832.jpg',
  riverPlastic: '/images/problem_river_plastic_1797908897481.jpg',
  landfillYard: '/images/problem_landfill_yard_1797908897725.jpg',
  sortedBales: '/images/recycling_sorted_bales_1797908900263.jpg',
  pelletsProcess: '/images/recycling_pellets_process_1797908900726.jpg',
  beachDrive: '/images/community_beach_drive_1797908900652.jpg',
  resinPET: '/images/plastic_pet_bottles_1797912021497.jpg',
  resinHDPE: '/images/plastic_hdpe_containers_1797912021662.jpg',
  resinPVC: '/images/plastic_pvc_pipes_1797912019782.jpg',
  resinLDPE: '/images/plastic_ldpe_film_1797912021586.jpg',
  resinPP: '/images/plastic_pp_caps_tubs_1797912021491.jpg',
  resinPS: '/images/plastic_ps_foam_1797912023070.jpg',
} as const;

export function normalizeImageUrl(url?: string | null): string {
  if (!url || typeof url !== 'string') return '';
  if (url.startsWith('/src/assets/images/')) {
    return url.replace('/src/assets/images/', '/images/');
  }
  return url;
}

export const RESIN_IMAGES_BY_CODE: Record<number, string> = {
  1: IMAGES.resinPET,
  2: IMAGES.resinHDPE,
  3: IMAGES.resinPVC,
  4: IMAGES.resinLDPE,
  5: IMAGES.resinPP,
  6: IMAGES.resinPS,
  7: IMAGES.riverPlastic,
};

export const IMAGE_CREDITS = [
  {
    src: IMAGES.hero,
    title: 'Riverfront cleanup drive at sunrise',
    photographer: 'Punarchakra Field Documentation',
    license: 'CC BY 4.0',
  },
  {
    src: IMAGES.riverPlastic,
    title: 'Plastic accumulation along urban river channel',
    photographer: 'Punarchakra Field Documentation',
    license: 'CC BY 4.0',
  },
  {
    src: IMAGES.landfillYard,
    title: 'Municipal waste transfer and sorting yard',
    photographer: 'Punarchakra Field Documentation',
    license: 'CC BY 4.0',
  },
  {
    src: IMAGES.sortedBales,
    title: 'Sorted PET and HDPE bales at recycling facility',
    photographer: 'Punarchakra Field Documentation',
    license: 'CC BY 4.0',
  },
  {
    src: IMAGES.pelletsProcess,
    title: 'Recycled plastic resin pellets',
    photographer: 'Punarchakra Field Documentation',
    license: 'CC BY 4.0',
  },
  {
    src: IMAGES.beachDrive,
    title: 'Volunteers sorting dry plastic waste at coast',
    photographer: 'Punarchakra Field Documentation',
    license: 'CC BY 4.0',
  },
  {
    src: IMAGES.resinPET,
    title: 'PET (#1) clear plastic bottles reference',
    photographer: 'Punarchakra Visual Guide',
    license: 'CC BY 4.0',
  },
  {
    src: IMAGES.resinHDPE,
    title: 'HDPE (#2) jugs and containers reference',
    photographer: 'Punarchakra Visual Guide',
    license: 'CC BY 4.0',
  },
  {
    src: IMAGES.resinPVC,
    title: 'PVC (#3) pipes and fittings reference',
    photographer: 'Punarchakra Visual Guide',
    license: 'CC BY 4.0',
  },
  {
    src: IMAGES.resinLDPE,
    title: 'LDPE (#4) flexible films and pouches reference',
    photographer: 'Punarchakra Visual Guide',
    license: 'CC BY 4.0',
  },
  {
    src: IMAGES.resinPP,
    title: 'PP (#5) caps, tubs, and food containers reference',
    photographer: 'Punarchakra Visual Guide',
    license: 'CC BY 4.0',
  },
  {
    src: IMAGES.resinPS,
    title: 'PS (#6) thermocol and foam packaging reference',
    photographer: 'Punarchakra Visual Guide',
    license: 'CC BY 4.0',
  },
];
