import { BRIDGE_TYPES } from './config.js';

export const STATION_LETTERS = [
  {
    title: '第一封信 · 给尚未抵达的人',
    excerpt: '有些地方，只有在你放慢速度时才会出现。',
    body: [
      '你好，陌生的旅客。',
      '你也许没有目的地。这没有关系。列车本来就是为那些暂时不想抵达的人准备的。',
      '车窗外会经过山、湖、别人的屋顶，也会经过一段又一段并不属于你的黄昏。请不要急着把它们拍下来。让它们只是经过。',
      '如果你愿意，可以在下一站停一会儿。站台的时钟通常比别处慢半分钟。'
    ]
  },
  {
    title: '第二封信 · 风留下的形状',
    excerpt: '草伏下去的方向，就是今天风的方向。',
    body: [
      '清晨的白川很轻。雾从河谷里升起来，贴着轨道走，像一封没有写完的信。',
      '铁路工人会在第一班车之前巡线。他们知道哪一段钢轨在夏天会发出更长的回声。',
      '下一次经过这里时，请把窗户当作画框。风景不会等你，但它也不会催你。'
    ]
  },
  {
    title: '第三封信 · 山中天气',
    excerpt: '山的影子先于山抵达。',
    body: [
      '从这里开始，隧道和桥梁会变得多起来。山不打算给铁路让路，铁路也只好学着从山的肩头绕过去。',
      '如果正在下雨，请听一听雨点敲在车顶的声音。那比任何音乐都更知道怎样把时间拉长。',
      '我们在下一站等你。不急。'
    ]
  },
  {
    title: '第四封信 · 湖边没有地址',
    excerpt: '水把天空借走了一部分。',
    body: [
      '瑠璃湖的名字来自黄昏。风停的时候，湖面会同时拥有蓝色和橙色，像一张被反复修改的明信片。',
      '住在湖边的人不看列车时刻表。他们听声音就知道现在几点。',
      '你可以在桥上看见自己的倒影，但要小心：列车比你更快经过它。'
    ]
  },
  {
    title: '第五封信 · 给守桥人',
    excerpt: '桥不是为了让路通过，而是为了让路继续。',
    body: [
      '每一座桥都有一个不为人知的名字。铭牌上写的是编号，工人们叫它“第一次成功”或者“那年的秋天”。',
      '钢会热胀冷缩。设计者把一整年的温差都留在了伸缩缝里。听，那些细小的声响就是钢在呼吸。',
      '下次经过桥时，试着看一眼侧面的梁。它正在替你承担整片风。'
    ]
  },
  {
    title: '第六封信 · 雨停在半空',
    excerpt: '有些站，只是为了让人们相遇。',
    body: [
      '站台是这条线上最诚实的地方。每个人都在等，每个人都假装没有在等。',
      '广播会用两种语言念出站名。它听起来像一句只在这几分钟里成立的咒语。',
      '列车关门之前，请再看一眼窗外。总有人刚刚赶到，也总有人刚刚离开。'
    ]
  },
  {
    title: '第七封信 · 海洋在左边',
    excerpt: '你听见的雷声，可能是峡湾的回音。',
    body: [
      '峡湾把海藏了起来。它看起来很安静，但在水下，盐和淡水仍在缓慢地谈判。',
      '风经过这里会慢下来，像在确认方向。桥上的钢索因此发出很低的声音。',
      '如果你感到眩晕，请看看远处那条水平线。它并没有在移动，是我们在移动。'
    ]
  },
  {
    title: '第八封信 · 晚一点的日光',
    excerpt: '日光落在山脊上，先照亮最远的地方。',
    body: [
      '暮色并不急着到来。它先从山坡上退一步，再退一步，最后才轮到谷底。',
      '这个时候，列车的灯会亮起来。灯光在轨面上铺出一条窄窄的路，和白天的那条不一样。',
      '不要觉得遗憾。明天还有一次黄昏。'
    ]
  },
  {
    title: '第九封信 · 小站的时间',
    excerpt: '在这个站，时钟每天会走慢三十秒。',
    body: [
      '这里没有钟楼。时间靠一班慢车、一杯热茶和屋檐滴下的雨来计算。',
      '有人从很远的地方搬来一架旧钢琴。遇到好天气，琴声会顺着轨道传出去。',
      '我们无法把这里寄给你。你只能自己来。'
    ]
  },
  {
    title: '第十封信 · 继续前行',
    excerpt: '路没有尽头，这并不是一件伤心的事。',
    body: [
      '你已经经过了很多地方。也许你开始明白，旅行并不是把世界走完，而是允许世界经过你。',
      '前方的线还没有画完。地图会继续展开，桥会继续从河岸长出来。',
      '把窗边的位置留给自己。我们下一站再见。'
    ]
  },
  {
    title: '第十一封信 · 树的邮局',
    excerpt: '森林替所有经过的人保管秘密。',
    body: [
      '雾杉林的树龄比这条铁路长得多。修建铁路时，人们为一棵老树改了十二米线形。',
      '现在那棵树仍站在原来的地方。列车经过时，它会把影子投在最后三节车厢上。',
      '我想，这算是一种问候。'
    ]
  },
  {
    title: '第十二封信 · 光的方向',
    excerpt: '只要还在向前，就没有真正错过什么。',
    body: [
      '我们都被教导要尽快抵达，但很少有人在抵达后记得沿途的样子。',
      '所以这列火车不提供终点。它只提供一段很长、很亮的白天。',
      '你可以随时下车。也可以一直坐下去。两种选择都被允许。'
    ]
  }
];

export const REGION_NOTES = {
  meadow: ['风从草尖上经过，整片原野向同一个方向倒伏。', '这里的天空很低，云影走得比列车还慢。'],
  forest: ['针叶林把日光切成细长的碎片。', '空气中有一点潮湿的木头气味。'],
  lake: ['湖面把远山收起来，又轻轻放回去。', '接下来的桥会贴着水面，为倒影让路。'],
  gorge: ['两岸靠得很近，风声被挤成一条细线。', '这里是整条线最安静、也最有力量的一段。'],
  autumn: ['树叶正在交出它们最后的颜色。', '每一阵风都像翻动一页旧书。'],
  wetland: ['白色的芦苇在浅水里摇。铁轨从它们的中间穿过去。', '水洼映出天空，像地上另有一扇窗。'],
  alpine: ['越过山脊之后，空气忽然变得很薄。', '苔原只在这个季节短暂地呈现出绿色。'],
  fjord: ['峡湾把海藏了起来，悬崖替它保守秘密。', '桥下的水是深蓝色的，深得没有倒影。'],
  valley: ['山谷中的屋舍升起细白的炊烟。', '铁路沿着谷底走，像一条不急的河。'],
  town: ['站前的钟响了两次，列车和黄昏同时到站。', '有人在等，有人只是路过。']
};

export const CONTROL_MESSAGES = [
  '按住 W 或 ↑ 加速，松开后列车会带着惯性继续滑行。',
  '按 A / D 预约换轨。列车会在下一个渡线缓缓滑入相邻轨道。',
  '沿线的来信会自动收进「旅行手记」，按 L 随时翻阅。'
];

export function stationLetter(station) {
  const base = STATION_LETTERS[((station.index % STATION_LETTERS.length) + STATION_LETTERS.length) % STATION_LETTERS.length];
  return {
    id: `letter-${station.index}`,
    title: base.title,
    excerpt: base.excerpt,
    body: base.body,
    station: station.name.zh,
    stationEn: station.name.en,
    code: station.code,
    receivedAt: Date.now(),
    type: 'letter'
  };
}

export function bridgeRadio(bridge) {
  const messages = {
    plate: '短促的钢板梁，像一句被稳稳钉住的低音。',
    warren: '三角桁架从两侧掠过，把天空切成连续的锯齿。',
    pratt: '普拉特桁架的竖杆一根根退向身后，像琴弦。',
    stone: '石拱一个接一个，桥的影子落在水面上，也成了桥。',
    concrete: '清水混凝土在地面上画了一道很轻的弧。',
    tied: '系杆拱在头顶展开，像为河流加了一个柔和的括号。',
    cable: '钢索把桥面提起来，也把风分成了很多细小的部分。',
    suspension: '主缆从塔顶垂下来，整座桥像一张正在被风读出的网。',
    extradosed: '矮塔与斜索都很克制，仿佛不想打扰河谷。',
    viaduct: '高架桥的拱洞一层层退远，像一条通往过去的走廊。',
    tallpier: '桥墩从谷底长上来。人类用很细的柱子，托住了很宽的风景。',
    cantilever: '悬臂桁架的剪刀形轮廓横在峡口，像一件巨大的工程遗物。',
    through: '钢拱从两侧合拢，列车从拱的肋骨之间穿过。',
    basket: '两道拱肋向内倾斜，托住整条线路。',
    timber: '木构廊桥带着旧时光的气味，列车的速度在这里显得有些不真实。'
  };
  return {
    id: `bridge-${bridge.index}`,
    title: `${bridge.type.name} · ${bridge.type.en}`,
    text: messages[bridge.type.id] || '一座桥从谷地上空经过。',
    meta: `全长 ${Math.round(bridge.length)} m · 净空 ${Math.round(bridge.clearance)} m`,
    tag: '过桥',
    type: 'radio'
  };
}

export function regionRadio(region) {
  const options = REGION_NOTES[region.biome] || REGION_NOTES.meadow;
  const text = options[Math.abs(region.index) % options.length];
  return {
    id: `region-${region.index}-${region.biome}`,
    title: `${region.name} · ${region.en}`,
    text,
    tag: '沿线',
    type: 'radio'
  };
}

export function stationArrivalRadio(station) {
  return {
    id: `station-${station.index}`,
    title: `${station.name.zh}站 · ${station.name.en}`,
    text: `列车通过 ${station.code}。${STATION_LETTERS[((station.index % STATION_LETTERS.length) + STATION_LETTERS.length) % STATION_LETTERS.length].excerpt}`,
    meta: station.type.name,
    tag: '到站',
    type: 'radio'
  };
}

export function bridgeTypeSummary() {
  return BRIDGE_TYPES.map((b) => `${b.name}／${b.en}`).join(' · ');
}
