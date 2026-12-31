import { Chapter, GlossaryTerm, Novel } from '../types';
import { createId, getSetting, saveNovelWithChapters, setSetting } from './db';
import { countWords } from './parsers';

const SEED_FLAG = 'initialSampleSeeded_v1';

export const COVER_CLOUD_SWORD = '/src/assets/images/cover_cloud_sword_1798684555809.jpg';
export const COVER_JADE_PAVILION = '/src/assets/images/cover_jade_pavilion_1798684555872.jpg';
export const BANNER_READING_STUDY = '/src/assets/images/banner_reading_study_1798684558017.jpg';

const SAMPLE_CLOUD_SWORD_CHAPTERS: Array<{ title: string; originalText: string }> = [
  {
    title: 'Chapter 1: Rain Over Northern Cloud Peak',
    originalText: `The rain fell without stopping on Northern Cloud Peak for three days and three nights.

Shen Yan stood under the eaves of the Broken Pine Courtyard, his clothes damp, staring at the jade token in his palm. This was the last thing Master Mu Qing left behind before he disappeared into the Abyssal Mist Gorge ten years ago.

"Senior Brother Shen, the Inner Sect Steward is already waiting at the hall," a girl in pale blue robes hurried over, shaking water from her umbrella. She was Lin Su, the only junior sister who still bothered to speak to him. He wiped her forehead and looked at the old bronze bell. "He said if you don't hand over the Azure Frost Sword Manual before sunset, they will erase your name from the Cloud Sword Sect."

Shen Yan's eyes narrowed slightly. A cold wind brushed past his cheek, carrying the smell of wet iron.

"The manual belongs to Master," Shen Yan replied calmly. "Even if the Grand Elder himself comes down from White Crane Peak, I will not give it away just because they demand it."

Lin Su bit her lip, worried. She knew his Qi Meridian had been crippled three years ago during the Blood River Tournament. Against the current inner disciples of the Cloud Sword Sect, he didn't even have the strength to trigger the first stance of Cloud Severing Slash.

"But Senior Brother, Zhou Ming reached the Peak of Qi Condensation last night! He even borrowed the Spirit-Cleaving Blade from his uncle."

Shen Yan slowly closed his fingers around the cracked jade token. To his surprise, the cold rain dripping onto the surface suddenly began to boil, emitting a faint silver mist.`,
  },
  {
    title: 'Chapter 2: The Voice Inside the Jade Token',
    originalText: `That night, the candle inside Broken Pine Courtyard flickered wildly even though every wooden window was shut tight.

Shen Yan placed the jade token on the low desk. Strange ancient characters glowed beneath the cracked surface, twisting like silver serpents swimming through shallow ink.

"Three hundred years... finally someone of the Northern Cloud lineage shed blood on this seal," a hoarse voice echoed straight inside Shen Yan's mind.

He jumped back and instinctively gripped the wooden practice sword beside his bed. "Who is there? Show yourself!"

"Lower your voice, boy. If I wanted you dead, you would have stopped breathing before you reached this courtyard." The voice laughed dryly, sounding tired yet undeniably arrogant. "You can call me Old Man Cang. Back when the Cloud Sword Sect was still a nameless hut on this mountain, I already taught the founder how to hold a blade."

Shen Yan stayed silent for a long moment before carefully inspecting his palm. There was indeed a thin cut from the sharp edge of the token. The drop of blood had vanished completely.

"If you are truly an ancestor of my sect, then why did our Jade Seal break? And why did Master Mu Qing never speak of you?"

"Because he was too cautious," Old Man Cang sighed. "The Azure Frost Sword Manual they are fighting over isn't even the complete scroll. It's only the outer key. Listen well, Shen Yan—before Zhou Ming knocks down your gate tomorrow morning, you have one night to mend your shattered meridian with the Frost Marrow Breathing Method."`,
  },
  {
    title: 'Chapter 3: Blade and Mist at Dawn',
    originalText: `At dawn, the stone courtyard of Northern Cloud Peak was covered in thin frost despite the late spring season.

Zhou Ming stepped through the mossy archway with six inner sect disciples behind him. He carried a heavy broadsword wrapped in dark cloth on his back, sneering as soon as he spotted Shen Yan sweeping dry pine needles by the steps.

"I heard you refused Steward Wang's kindness yesterday," Zhou Ming said loudly so the watching outer disciples could hear him. "A cripple holding onto a sect treasure only invites disaster. Kneel, hand over the scroll, and maybe I'll let you stay here as a water carrier."

Lin Su rushed forward from the side corridor, blocking halfway between them. "Zhou Ming, stop acting arrogant! The sect rules clearly state inner disciples cannot bully the Broken Pine lineage without a formal arena writ!"

"Rules?" Zhou Ming burst out laughing and unwrapped the cloth from his Spirit-Cleaving Blade. A harsh metallic glare swept across the wet stones. "In the Cloud Sword Sect, strength is the rule. If he wants to hide behind a woman's skirt, tell him to ring the challenge bell!"

Shen Yan set the bamboo broom carefully against the stone pillar. His expression was unusually quiet, almost peaceful. Inside his dantian, a thin thread of icy silver qi circled once, clear as mountain water.

"No need for the bell," Shen Yan said, picking up the plain iron sword from the rack. "You want to test the Frost Manual? Then step forward and try blocking a single strike."`,
  },
];

const SAMPLE_JADE_PAVILION_CHAPTERS: Array<{ title: string; originalText: string }> = [
  {
    title: '第一章 雾锁玉亭',
    originalText: `清晨的薄雾笼罩着青溪湖，远处的松影若隐若现。

苏砚提着一只旧竹箱，沿着湿润的石阶走上玉露亭。亭中早已坐着一位灰衣女子，她面前摆着一盏已经微凉的清茶，眼神却始终望向湖心那座孤岛。

"你迟到了半刻钟。"女子没有回头，声音像落入瓷碗的细雨。

苏砚将竹箱轻轻放在木栏旁，拱手道："城南的渡口昨夜涨水，船家直到卯时才肯开船。还望顾掌柜见谅。"

顾清寒这才转过身来。她眉目清冷，右手无名指上戴着一枚缺了角的碧玉扳指。她看着苏砚年轻却沉静的脸，微微点头："既然来了，就把你要卖的东西取出来吧。不过丑话说在前面，若是赝品，你连下山的路费都未必拿得回去。"

苏砚笑了笑，打开竹箱，取出一卷被油纸层层包裹的泛黄旧图。"是不是真迹，顾掌柜看过这幅《寒江夜泊图》上的半枚印章，自然心里有数。"`,
  },
  {
    title: '第二章 半枚旧印',
    originalText: `油纸徐徐展开，一股淡淡的松烟墨香在亭间散开。

顾清寒原本平静的神色，在看见画卷右下角那半枚残缺朱印的瞬间，轻轻颤了一下。她伸出修长的手指，悬在纸面上方半寸，却始终没有真正触碰。

"这枚印……"她低声喃喃，"二十年前就已经随先父沉入江底了。"

"沈家老宅去年修缮屋梁时，从暗格里掉出来的。"苏砚收起方才的轻松，目光坦然，"家父临终前曾嘱咐我，若有一日遇见戴着缺角玉扳指的人，便将这卷画亲手交到对方手里。他不求重金，只想知道当年青溪渡那场大火，究竟是谁放的。"

湖风穿过亭柱，吹得画卷一角微微作响。顾清寒沉默良久，终于端起桌上的冷茶，一饮而尽。

"你想知道真相，恐怕得先活过今晚。"她抬起眼，望向雾气深处缓缓逼近的一艘乌篷船，"从你踏上渡口的那一刻起，镇岳司的耳目就已经盯上这只竹箱了。"`,
  },
];

export async function seedSampleLibraryIfNeeded(): Promise<void> {
  const alreadySeeded = await getSetting<boolean>(SEED_FLAG);
  if (alreadySeeded) return;

  const now = Date.now();

  // Sample 1: WTR-Lab style English MTL (ready for Auto-Scan & Translation)
  const novel1Id = 'sample_cloud_sword';
  const novel1Chapters: Chapter[] = SAMPLE_CLOUD_SWORD_CHAPTERS.map((ch, idx) => ({
    id: `${novel1Id}_ch_${idx + 1}`,
    novelId: novel1Id,
    index: idx,
    title: ch.title,
    originalText: ch.originalText,
    isRead: false,
    wordCount: countWords(ch.originalText),
  }));

  const novel1: Novel = {
    id: novel1Id,
    title: 'Pedang Awan Utara',
    author: 'Contoh MTL Inggris',
    sourceLanguage: 'Inggris (MTL)',
    description:
      'Sampel 3 bab bergaya terjemahan mesin Inggris (WTR-Lab) dengan istilah kultivasi dan variasi kata ganti. Coba fitur Auto-Scan 3 Bab Awal atau langsung Terjemahkan ke Bahasa Indonesia.',
    coverUrl: COVER_CLOUD_SWORD,
    coverAccent: '#1E3A5F',
    fileType: 'sample',
    totalChapters: novel1Chapters.length,
    translatedCount: 0,
    createdAt: now - 1000 * 60 * 60,
    updatedAt: now - 1000 * 60 * 10,
  };

  const novel1Glossary: GlossaryTerm[] = [
    {
      id: createId('term'),
      novelId: novel1Id,
      sourceTerm: 'Shen Yan',
      targetTerm: 'Shen Yan',
      category: 'Karakter',
      note: 'Karakter utama, laki-laki, murid senior Halaman Pinus Patah.',
      autoAdded: false,
      updatedAt: now,
    },
    {
      id: createId('term'),
      novelId: novel1Id,
      sourceTerm: 'Cloud Sword Sect',
      targetTerm: 'Sekte Pedang Awan',
      category: 'Organisasi',
      note: 'Sekte utama tempat Shen Yan bernaung.',
      autoAdded: false,
      updatedAt: now,
    },
  ];

  // Sample 2: Raw Mandarin excerpt
  const novel2Id = 'sample_jade_pavilion';
  const novel2Chapters: Chapter[] = SAMPLE_JADE_PAVILION_CHAPTERS.map((ch, idx) => ({
    id: `${novel2Id}_ch_${idx + 1}`,
    novelId: novel2Id,
    index: idx,
    title: ch.title,
    originalText: ch.originalText,
    isRead: false,
    wordCount: countWords(ch.originalText),
  }));

  const novel2: Novel = {
    id: novel2Id,
    title: 'Paviliun Embun Giok',
    author: 'Contoh Teks Mandarin',
    sourceLanguage: 'Mandarin',
    description:
      'Sampel 2 bab novel misteri wuxia berbahasa Mandarin asli untuk menguji penerjemahan sastra dan ekstraksi glosarium otomatis dari aksara Hanzi.',
    coverUrl: COVER_JADE_PAVILION,
    coverAccent: '#3D5A4B',
    fileType: 'sample',
    totalChapters: novel2Chapters.length,
    translatedCount: 0,
    createdAt: now - 1000 * 60 * 120,
    updatedAt: now - 1000 * 60 * 30,
  };

  await saveNovelWithChapters(novel1, novel1Chapters, novel1Glossary);
  await saveNovelWithChapters(novel2, novel2Chapters, []);
  await setSetting(SEED_FLAG, true);
}
