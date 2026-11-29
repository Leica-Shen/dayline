export const WORLD_SEED = 1867;
export const GAME_VERSION = '1.4.0';
export const START_Z = 0;
export const TRAIN_START_Z = 260;
export const MENU_TRAIN_Z = 770;
export const TRACK_GAUGE = 1.435;
export const LANE_OFFSET = 4.55;
export const LANES = [
  { id: 'A', offset: -LANE_OFFSET, label: '左线', side: 'left' },
  { id: 'B', offset: 0, label: '中线', side: 'center' },
  { id: 'C', offset: LANE_OFFSET, label: '右线', side: 'right' }
];
export const BRIDGE_INTERVAL = 1150;
export const BRIDGE_FIRST_Z = 700;
export const STATION_INTERVAL = 2400;
export const STATION_FIRST_Z = 0;
export const SWITCH_INTERVAL = 420;
export const SWITCH_FIRST_Z = 260;
export const INVITE_CODE = '2026456';

export const TIME_PRESETS = {
  dawn: {
    id: 'dawn',
    label: '晨光',
    en: 'FIRST LIGHT',
    clock: '06:18',
    sunElevation: 14,
    sunAzimuth: 76,
    sunColor: '#ffd6b0',
    skyTop: '#4a7290',
    skyHorizon: '#e5cdb9',
    skyLow: '#b19788',
    fogColor: '#b8c2bf',
    fogDensity: 0.00014,
    groundLight: '#5b5546',
    skyLight: '#b8ced9',
    hemiIntensity: 0.22,
    sunIntensity: 7.4,
    exposure: 0.9,
    cloudCover: 0.55,
    cloudColor: '#f7e2d2',
    shadowColor: '#607081',
    waterColor: '#54747b',
    saturation: 1.02
  },
  noon: {
    id: 'noon',
    label: '正午',
    en: 'HIGH NOON',
    clock: '12:42',
    sunElevation: 58,
    sunAzimuth: 172,
    sunColor: '#fff4da',
    skyTop: '#2f6b9d',
    skyHorizon: '#d2dfe0',
    skyLow: '#aabfb9',
    fogColor: '#c0cfcd',
    fogDensity: 0.00011,
    groundLight: '#5c624b',
    skyLight: '#c0d6df',
    hemiIntensity: 0.38,
    sunIntensity: 7.0,
    exposure: 0.84,
    cloudCover: 0.55,
    cloudColor: '#ffffff',
    shadowColor: '#4e5d58',
    waterColor: '#477a84',
    saturation: 0.96
  },
  dusk: {
    id: 'dusk',
    label: '暮色',
    en: 'LONG LIGHT',
    clock: '17:24',
    sunElevation: 19,
    sunAzimuth: 326,
    sunColor: '#ffdcbe',
    skyTop: '#163e5e',
    skyHorizon: '#e5b593',
    skyLow: '#98705f',
    fogColor: '#adb6b2',
    fogDensity: 0.00007,
    groundLight: '#5f503e',
    skyLight: '#a9c1cf',
    hemiIntensity: 0.3,
    sunIntensity: 6.8,
    exposure: 0.92,
    cloudCover: 0.55,
    cloudColor: '#efd2b7',
    shadowColor: '#5d514a',
    waterColor: '#4e6d74',
    saturation: 1.02
  }
};


export const TRAINS = [
  {
    id: 'cr400af',
    code: 'G01',
    serial: 'CR400AF',
    nameZh: '复兴号',
    nameEn: 'FUXING',
    operator: '中国铁路',
    country: '中国',
    countryEn: 'CHINA',
    accent: '#b4312c',
    accentSecondary: '#c9a45b',
    body: '#cfd2cf',
    roof: '#9ca3a0',
    window: '#0c1417',
    nose: '#d8dad6',
    maxSpeed: 350,
    power: 16800000,
    mass: 410000,
    dragArea: 10.6,
    cars: 6,
    shape: 'fuxing',
    trim: 'stroke',
    blurb: '海风与钢轨之间，最熟悉的白色身影。',
    spec: '8 编组 · 16.8 MW'
  },
  {
    id: 'n700s',
    code: 'N01',
    serial: 'N700S',
    nameZh: '希望号',
    nameEn: 'NOZOMI',
    operator: 'JR东海',
    country: '日本',
    countryEn: 'JAPAN',
    accent: '#1f5975',
    accentSecondary: '#b4c7ba',
    body: '#f0efe8',
    roof: '#c9d1d0',
    window: '#18272d',
    nose: '#e8e8e0',
    maxSpeed: 360,
    power: 17500000,
    mass: 395000,
    dragArea: 9.2,
    cars: 6,
    shape: 'shinkansen',
    trim: 'wing',
    blurb: '像一枚白色的箭，安静地切开风。',
    spec: '16 编组 · 17.5 MW'
  },
  {
    id: 'ice3',
    code: 'ICE',
    serial: 'ICE 3',
    nameZh: '城际快车',
    nameEn: 'INTERCITY',
    operator: 'Deutsche Bahn',
    country: '德国',
    countryEn: 'GERMANY',
    accent: '#982f2d',
    accentSecondary: '#bfb9ad',
    body: '#f2f0e8',
    roof: '#cfd1cd',
    window: '#1c2426',
    nose: '#dad9d2',
    maxSpeed: 330,
    power: 16000000,
    mass: 425000,
    dragArea: 10.1,
    cars: 6,
    shape: 'ice',
    trim: 'band',
    blurb: '在莱茵河与黑森林之间，白色的长途。',
    spec: '8 编组 · 16 MW'
  },
  {
    id: 'azuma',
    code: 'UK1',
    serial: 'CLASS 800',
    nameZh: '东岸风',
    nameEn: 'AZUMA',
    operator: 'LNER',
    country: '英国',
    countryEn: 'UNITED KINGDOM',
    accent: '#294e73',
    accentSecondary: '#b7c6d2',
    body: '#e6e6e0',
    roof: '#c4c8c7',
    window: '#1b2428',
    nose: '#d8d9d5',
    maxSpeed: 300,
    power: 15000000,
    mass: 438000,
    dragArea: 11.4,
    cars: 6,
    shape: 'azuma',
    trim: 'wave',
    blurb: '从北海的薄雾里出发，向东岸的日光。',
    spec: '9 编组 · 15 MW'
  }
];

export const STATION_TYPES = [
  { id: 'coast', name: '海岸极简', en: 'COASTLINE', ref: '北欧海岸车站' },
  { id: 'wing', name: '飞翼大屋面', en: 'THE WING', ref: '北京南站 / 上海虹桥站' },
  { id: 'brick', name: '红砖之门', en: 'THE GATE', ref: '东京站丸之内站舍' },
  { id: 'glass', name: '玻璃十字', en: 'GLASS CROSS', ref: '柏林中央车站' },
  { id: 'shed', name: '维多利亚拱棚', en: 'THE SHED', ref: '伦敦圣潘克拉斯站' },
  { id: 'wave', name: '白色波浪', en: 'THE WAVE', ref: '列日-吉耶曼车站' },
  { id: 'pine', name: '山间木构', en: 'TIMBER HALT', ref: '阿尔卑斯山地车站' },
  { id: 'garden', name: '温室花园', en: 'THE GARDEN', ref: '马德里阿托查站' },
  { id: 'stone', name: '石拱驿', en: 'STONE ARCH', ref: '南欧石砌车站' },
  { id: 'prism', name: '棱镜大殿', en: 'THE PRISM', ref: '京都站 / 苏州站' }
];

export const BRIDGE_TYPES = [
  { id: 'through', name: '下承式钢拱桥', en: 'THROUGH ARCH', ref: '悉尼海港大桥' },
  { id: 'stone', name: '石拱高架桥', en: 'STONE ARCH', ref: '蓬迪加尔 / 石拱高架' },
  { id: 'plate', name: '钢板梁桥', en: 'PLATE GIRDER', ref: '德国铁路标准梁桥' },
  { id: 'warren', name: '华伦桁架桥', en: 'WARREN TRUSS', ref: '日本新干线钢桁梁' },
  { id: 'pratt', name: '普拉特桁架桥', en: 'PRATT TRUSS', ref: '英国铁路桁架桥' },
  { id: 'concrete', name: '混凝土拱桥', en: 'CONCRETE ARCH', ref: '高速铁路混凝土拱桥' },
  { id: 'tied', name: '系杆拱桥', en: 'TIED ARCH', ref: '南京大胜关长江大桥' },
  { id: 'cable', name: '斜拉桥', en: 'CABLE STAYED', ref: '米约高架桥' },
  { id: 'suspension', name: '悬索桥', en: 'SUSPENSION', ref: '明石海峡大桥 / 青马大桥' },
  { id: 'extradosed', name: '矮塔斜拉桥', en: 'EXTRADOSED', ref: '日本矮塔斜拉桥' },
  { id: 'viaduct', name: '拱形高架桥', en: 'ARCHED VIADUCT', ref: '朗德瓦萨高架桥' },
  { id: 'tallpier', name: '高墩连续梁桥', en: 'TALL PIERS', ref: '格伦芬南高架桥' },
  { id: 'cantilever', name: '悬臂桁架桥', en: 'CANTILEVER', ref: '福斯桥' },
  { id: 'basket', name: '提篮拱桥', en: 'BASKET ARCH', ref: '提篮拱铁路桥' },
  { id: 'timber', name: '木构廊桥', en: 'TIMBER COVER', ref: '锦带桥 / 木构廊桥' }
];

export const STATION_NAMES = [
  { zh: '白川', en: 'SHIRAKAWA' },
  { zh: '青岚', en: 'SEIRAN' },
  { zh: '鹿野', en: 'KANO' },
  { zh: '朝凪', en: 'ASANAGI' },
  { zh: '星见', en: 'HOSHIMI' },
  { zh: '雾岛', en: 'KIRISHIMA' },
  { zh: '松原', en: 'MATSUBARA' },
  { zh: '灯坂', en: 'TŌSAKA' },
  { zh: '云雀', en: 'HIBARI' },
  { zh: '水无', en: 'MINASHI' },
  { zh: '花筏', en: 'HANAIKADA' },
  { zh: '夕凪', en: 'YŪNAGI' },
  { zh: '风早', en: 'KAZAHAYA' },
  { zh: '浅葱', en: 'ASAGI' },
  { zh: '月见', en: 'TSUKIMI' },
  { zh: '木灵', en: 'KODAMA' },
  { zh: '白露', en: 'SHIRATSUYU' },
  { zh: '远野', en: 'TŌNO' },
  { zh: '冰见', en: 'HIMI' },
  { zh: '常夜', en: 'TOKOYO' }
];

export const REGIONS = [
  { name: '白川原', en: 'SHIRAKAWA PLAIN', biome: 'meadow' },
  { name: '雾杉之森', en: 'KIRISUGI FOREST', biome: 'forest' },
  { name: '瑠璃湖', en: 'RURI LAKE', biome: 'lake' },
  { name: '风隙峡', en: 'KAZEMA GORGE', biome: 'gorge' },
  { name: '花见原', en: 'HANAMI HIGHLANDS', biome: 'meadow' },
  { name: '远音海岸', en: 'TŌNE COAST', biome: 'fjord' },
  { name: '暮色丘陵', en: 'YŪGURE HILLS', biome: 'autumn' },
  { name: '朝露湿原', en: 'ASASTSUYU MARSH', biome: 'wetland' },
  { name: '星屑台地', en: 'HOSHIKUZU PLATEAU', biome: 'alpine' },
  { name: '常盘谷', en: 'TOKIWA VALLEY', biome: 'valley' }
];

export const BIOME_NAMES = {
  meadow: '草原',
  forest: '针叶林',
  lake: '湖岸',
  gorge: '峡谷',
  autumn: '枫原',
  wetland: '湿原',
  alpine: '高山苔原',
  fjord: '峡湾',
  valley: '山谷',
  town: '站前町'
};

export const COLORS = {
  ink: '#17251f',
  cream: '#f4f0e6',
  paper: '#fbf8f0',
  forest: '#1f3d30',
  moss: '#637b5c',
  signal: '#c55438',
  gold: '#b9945f',
  line: 'rgba(23, 37, 31, 0.14)'
};
