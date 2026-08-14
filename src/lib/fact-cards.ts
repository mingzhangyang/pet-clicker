import type {Locale} from './i18n';
import type {FactCardCatalogEntry, FactCardId} from './fact-card-catalog';

export type {FactCardId} from './fact-card-catalog';

export interface LocalizedFactCopy {
  title: string;
  teaser: string;
  body: string;
}

export interface FactCardDefinition extends FactCardCatalogEntry {
  copy: Record<Locale, LocalizedFactCopy>;
  sourceTitle: string;
  sourceUrl: `https://${string}`;
}

/**
 * A deliberately small, fixed first edition. Stable IDs preserve a visitor's
 * collection when wording is corrected later; changing the membership or
 * order calls for a storage-version migration instead of silently swapping a
 * card somebody already earned.
 */
export const FACT_CARDS: readonly FactCardDefinition[] = [
  {
    id: 'cat-slow-blink',
    tier: 1,
    unlockLevel: 2,
    category: 'cat',
    icon: '😺',
    copy: {
      en: {
        title: 'Slow-Blink Hello',
        teaser: 'Cats may answer a person’s slow blink with one of their own.',
        body:
          'In two experiments, cats narrowed their eyes more after a person slow-blinked and were more likely to approach an experimenter afterward. The study suggests a positive signal, not a universal “cat kiss.”',
      },
      zh: {
        title: '慢眨眼问候',
        teaser: '人慢慢眨眼时，猫也可能用相似的动作回应。',
        body:
          '两项实验中，人慢眨眼后，猫更常缩窄眼睛，也更愿意接近实验者。研究认为这可能是积极信号，但不等于每只猫都会这样“亲吻”。',
      },
    },
    sourceTitle: 'The role of cat eye narrowing movements in cat–human communication',
    sourceUrl: 'https://www.nature.com/articles/s41598-020-73426-0',
  },
  {
    id: 'dog-follow-point',
    tier: 1,
    unlockLevel: 3,
    category: 'dog',
    icon: '🐶',
    copy: {
      en: {
        title: 'Follow the Finger',
        teaser: 'Dogs can use a human pointing gesture to help find a target.',
        body:
          'Dogs are skilled at following human points, but they do not read the hand in isolation. Experiments show that the surrounding context and a person’s tone of voice can change how readily they follow it.',
      },
      zh: {
        title: '跟着手指看',
        teaser: '狗可以利用人类的指向动作寻找目标。',
        body:
          '狗很擅长跟随人的指向，但它们不只是看手势。实验显示，周围情境和说话语气也会影响它们是否跟随。',
      },
    },
    sourceTitle: 'Domestic dogs use contextual information and tone of voice when following a human pointing gesture',
    sourceUrl: 'https://pubmed.ncbi.nlm.nih.gov/21765904/',
  },
  {
    id: 'cat-knows-name',
    tier: 1,
    unlockLevel: 4,
    category: 'cat',
    icon: '🐱',
    copy: {
      en: {
        title: 'A Name in the Noise',
        teaser: 'Cats can distinguish their own names from other similar words.',
        body:
          'Household cats reacted differently when their own names followed a series of ordinary words. That shows sound discrimination; it does not prove that a cat understands a name as an identity in the human sense.',
      },
      zh: {
        title: '它听得出名字',
        teaser: '猫能把自己的名字与其他相似词语区分开。',
        body:
          '在一连串普通词语之后听到自己的名字时，家猫的反应有所不同。这说明它们能区分声音，但不足以证明它们像人一样理解“名字”。',
      },
    },
    sourceTitle: 'Domestic cats discriminate their names from other words',
    sourceUrl: 'https://www.nature.com/articles/s41598-019-40616-4',
  },
  {
    id: 'dog-owner-voice',
    tier: 1,
    unlockLevel: 5,
    category: 'dog',
    icon: '🐕',
    copy: {
      en: {
        title: 'Who Said That?',
        teaser: 'Dogs can recognize their owner from a voice recording alone.',
        body:
          'When voices played from behind screens, dogs selected their owner’s location without seeing or smelling them. Pitch and voice noisiness were among the acoustic clues that helped.',
      },
      zh: {
        title: '是谁在说话？',
        teaser: '只听录音，狗也能识别主人的声音。',
        body:
          '当声音从挡板后播放时，狗在看不见、闻不到人的情况下仍能找到主人所在的方向。音高和声音的噪声特征都可能是线索。',
      },
    },
    sourceTitle: 'The acoustic bases of human voice identity processing in dogs',
    sourceUrl: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9334438/',
  },
  {
    id: 'dog-human-faces',
    tier: 1,
    unlockLevel: 6,
    category: 'dog',
    icon: '🐶',
    copy: {
      en: {
        title: 'Reading Human Faces',
        teaser: 'Dogs can learn to tell happy human faces from angry ones.',
        body:
          'After training on only part of each face, dogs transferred the happy-versus-angry distinction to unfamiliar faces and different face halves. The result shows discrimination, not that dogs experience human emotions themselves.',
      },
      zh: {
        title: '看懂人的表情',
        teaser: '狗可以学会区分开心和愤怒的人脸。',
        body:
          '只用半张脸训练后，狗仍能把“开心与愤怒”的区分迁移到陌生面孔和另半张脸上。这证明它们能区分表情，不代表它们会经历与人完全相同的情绪。',
      },
    },
    sourceTitle: 'Dogs can discriminate emotional expressions of human faces',
    sourceUrl: 'https://pubmed.ncbi.nlm.nih.gov/25683806/',
  },
  {
    id: 'cat-directed-speech',
    tier: 1,
    unlockLevel: 7,
    category: 'cat',
    icon: '😸',
    copy: {
      en: {
        title: 'The Voice Just for Cats',
        teaser: 'Some cats notice when their owner switches to cat-directed speech.',
        body:
          'In a small study of indoor companion cats, behavior changed when owners used the tone they direct at their cats rather than adult-directed speech. The same switch by a stranger did not produce that pattern.',
      },
      zh: {
        title: '专门对猫说的话',
        teaser: '一些猫会注意到主人换上了“对猫说话”的语气。',
        body:
          '在一项小规模室内家猫研究中，主人从对成人说话的语气切换为对猫的语气时，猫的行为会变化；陌生人做同样切换时没有出现这种模式。',
      },
    },
    sourceTitle: 'Discrimination of cat-directed speech from human-directed speech in indoor companion cats',
    sourceUrl: 'https://pubmed.ncbi.nlm.nih.gov/36280656/',
  },
  {
    id: 'human-reads-dog',
    tier: 1,
    unlockLevel: 8,
    category: 'dog',
    icon: '👀',
    copy: {
      en: {
        title: 'We Read Them Too',
        teaser: 'People can pick up emotional information from a dog’s face.',
        body:
          'Untrained observers rated photos of dogs in positive and negative situations more accurately than chance. Previous dog experience improved parts of the task, but was not required for every effect.',
      },
      zh: {
        title: '我们也在读懂它',
        teaser: '人也能从狗的脸上捕捉到情绪线索。',
        body:
          '没有受过训练的观察者，对正面和负面情境中狗的照片判断也高于随机水平。养狗经验会改善部分任务，但并非所有判断的必要条件。',
      },
    },
    sourceTitle: 'Humans process dog and human facial affect in similar ways',
    sourceUrl: 'https://pubmed.ncbi.nlm.nih.gov/24023954/',
  },
  {
    id: 'goat-happy-faces',
    tier: 1,
    unlockLevel: 9,
    category: 'other',
    icon: '🐐',
    copy: {
      en: {
        title: 'Goats Prefer a Smile',
        teaser: 'Goats in one study preferred positive human facial expressions.',
        body:
          'At a goat sanctuary, subjects were shown happy and angry photos of unfamiliar people. They generally interacted first and for longer with the positive faces, although position in the testing space also mattered.',
      },
      zh: {
        title: '山羊更喜欢笑脸',
        teaser: '一项研究中，山羊更偏好人类的积极面部表情。',
        body:
          '在山羊庇护所里，山羊同时看到陌生人开心和愤怒的照片。它们通常更早、也更久地与积极表情互动，但照片在测试空间中的位置也有影响。',
      },
    },
    sourceTitle: 'Goats prefer positive human emotional facial expressions',
    sourceUrl: 'https://doi.org/10.1098/rsos.180491',
  },
  {
    id: 'dog-matches-emotions',
    tier: 1,
    unlockLevel: 10,
    category: 'dog',
    icon: '🎭',
    copy: {
      en: {
        title: 'Matching Face and Voice',
        teaser: 'Dogs can match emotional information across faces and sounds.',
        body:
          'Dogs looked longer when a face matched the positive or negative tone of a vocalization. They did this with both dog and human signals, suggesting that they combine information from more than one sense.',
      },
      zh: {
        title: '表情和声音要对得上',
        teaser: '狗可以把脸和声音里的情绪信息匹配起来。',
        body:
          '当面部表情与发声的正面或负面语调匹配时，狗会看得更久。对狗和人的信号都会出现这种现象，说明它们会结合不止一种感官信息。',
      },
    },
    sourceTitle: 'Dogs recognize dog and human emotions',
    sourceUrl: 'https://pubmed.ncbi.nlm.nih.gov/26763220/',
  },
  {
    id: 'cat-owner-voice',
    tier: 1,
    unlockLevel: 11,
    category: 'cat',
    icon: '👂',
    copy: {
      en: {
        title: 'A Familiar Voice',
        teaser: 'Cats can pick their owner’s voice out from unfamiliar voices.',
        body:
          'Cats showed a stronger orienting response when an unseen owner called their name after several strangers did. Most turned their head or ears rather than walking toward the voice—recognition can be subtle.',
      },
      zh: {
        title: '熟悉的声音',
        teaser: '猫能从陌生人的声音中辨认出主人。',
        body:
          '几个陌生人之后，不在视线内的主人呼唤猫名时，猫表现出更强的定向反应。多数只是转头或转动耳朵，而不是走向声音——识别也可以很细微。',
      },
    },
    sourceTitle: 'Vocal recognition of owners by domestic cats',
    sourceUrl: 'https://doi.org/10.1007/s10071-013-0620-4',
  },
  {
    id: 'horse-remembers-expression',
    tier: 1,
    unlockLevel: 12,
    category: 'other',
    icon: '🐴',
    copy: {
      en: {
        title: 'A Face Horses Remember',
        teaser: 'Horses can remember an emotional expression from a particular person.',
        body:
          'Hours after seeing a photo of a person looking happy or angry, horses responded differently when meeting that same person with a neutral face. The effect followed the individual, not a different person.',
      },
      zh: {
        title: '马会记住的表情',
        teaser: '马能记住某个特定的人曾经露出的情绪表情。',
        body:
          '看过某人开心或愤怒的照片几小时后，马在面对这个神情平静的人时反应不同。这种差异跟随的是特定个人，不会自动转移到另一个人身上。',
      },
    },
    sourceTitle: 'Animals remember previous facial expressions that specific humans have exhibited',
    sourceUrl: 'https://doi.org/10.1016/j.cub.2018.03.035',
  },
  {
    id: 'dog-gaze-oxytocin',
    tier: 1,
    unlockLevel: 13,
    category: 'dog',
    icon: '💞',
    copy: {
      en: {
        title: 'A Look That Bonds',
        teaser: 'A dog’s gaze may take part in the bond it shares with a person.',
        body:
          'In one interaction study, owners whose dogs gazed at them for longer showed larger changes in urinary oxytocin. The result is an association found in that study, not a promise that eye contact always changes a hormone.',
      },
      zh: {
        title: '让关系更近的一眼',
        teaser: '狗的凝视可能参与了它与人之间的联系。',
        body:
          '一项互动研究中，被狗凝视更久的主人，尿液中催产素的变化更大。这是该研究发现的关联，不代表每次对视都一定会改变激素水平。',
      },
    },
    sourceTitle: "Dog's gaze at its owner increases owner's urinary oxytocin during social interaction",
    sourceUrl: 'https://pubmed.ncbi.nlm.nih.gov/19124024/',
  },
  // Tier 2 -- a second, deliberately smaller-cadence edition for players who
  // levelled past the original 12. Same sourcing bar: every card cites a real,
  // checkable study, with the same careful "this is what the study found, not
  // more" hedging as tier 1.
  {
    id: 'cat-prefers-people',
    tier: 2,
    unlockLevel: 14,
    category: 'cat',
    icon: '🐈',
    copy: {
      en: {
        title: 'People Over Toys',
        teaser: 'Given a choice, many cats pick human company over food, toys, or scent.',
        body:
          'Offered a choice among human interaction, food, toys, and scent, most pet and shelter cats in one study spent the most time with a person. Preference still varied a lot between individuals, so this is a majority pattern, not a rule for every cat.',
      },
      zh: {
        title: '比玩具更想要你',
        teaser: '有得选时，不少猫会选人的陪伴，而不是食物、玩具或气味。',
        body:
          '研究给宠物猫和收容所的猫提供人类互动、食物、玩具、气味四种选择时，大多数猫花最多时间待在人身边。不同猫之间的偏好差异仍然很大，这只是多数情况，并非每只猫都适用的规则。',
      },
    },
    sourceTitle:
      'Social interaction, food, scent or toys? A formal assessment of domestic pet and shelter cat (Felis silvestris catus) preferences',
    sourceUrl: 'https://pubmed.ncbi.nlm.nih.gov/28343989/',
  },
  {
    id: 'dog-praise-over-treats',
    tier: 2,
    unlockLevel: 16,
    category: 'dog',
    icon: '🐾',
    copy: {
      en: {
        title: 'Praise Can Outscore Treats',
        teaser: 'Brain scans show some dogs’ reward circuits respond as strongly to praise as to food.',
        body:
          'In an fMRI study of awake dogs, a reward-linked brain region lit up as much or more for praise as for food in most subjects, and that pattern predicted which they chose afterward. A minority of dogs still leaned toward food, so the balance isn’t identical dog to dog.',
      },
      zh: {
        title: '夸奖有时比零食管用',
        teaser: '脑部扫描显示，一些狗的奖励脑区对夸奖的反应不输食物。',
        body:
          '一项对清醒犬只做的 fMRI 研究中，多数狗的奖励相关脑区对夸奖的反应和对食物一样强、甚至更强，这个反应还能预测它们随后的选择。但仍有部分狗更偏向食物，每只狗的天平并不完全一样。',
      },
    },
    sourceTitle: "Awake canine fMRI predicts dogs' preference for praise vs food",
    sourceUrl: 'https://pubmed.ncbi.nlm.nih.gov/27521302/',
  },
  {
    id: 'rat-tickle-laughter',
    tier: 2,
    unlockLevel: 18,
    category: 'other',
    icon: '🐀',
    copy: {
      en: {
        title: "A Rat's Ticklish Chirp",
        teaser: 'Rats produce a distinct high-pitched call when tickled by a familiar handler.',
        body:
          'Playful tickling by an experimenter reliably triggered 50-kHz ultrasonic chirps in young rats, a call otherwise heard during rough-and-tumble play. Researchers read it as a marker of positive affect; whether it counts as “laughter” in the human sense is still debated.',
      },
      zh: {
        title: '挠痒痒会“笑”的老鼠',
        teaser: '被熟悉的人挠痒痒时，老鼠会发出一种独特的高频叫声。',
        body:
          '实验者玩闹式地挠痒痒时，年幼老鼠会稳定发出 50 千赫兹的超声波叫声，这种叫声平时只在打闹嬉戏时出现。研究者认为它是积极情绪的标志，但这是否等同于人类意义上的“笑”，目前仍有争论。',
      },
    },
    sourceTitle:
      '50-kHz chirping (laughter?) in response to conditioned and unconditioned tickle-induced reward in rats: effects of social housing and genetic variables',
    sourceUrl: 'https://pubmed.ncbi.nlm.nih.gov/10996405/',
  },
  {
    id: 'cat-secure-base',
    tier: 2,
    unlockLevel: 21,
    category: 'cat',
    icon: '🧸',
    copy: {
      en: {
        title: 'You, As a Secure Base',
        teaser: 'Most cats show the same secure-attachment pattern to their owner as human infants do.',
        body:
          'Using a test built for measuring infant-caregiver bonds, researchers found about two-thirds of cats treated their owner as a secure base: calmer and more willing to explore once the person returned. The rest showed insecure patterns, a range similar to studies of human children.',
      },
      zh: {
        title: '你是它的安全基地',
        teaser: '多数猫对主人的依恋模式，和人类婴儿对养育者的一样。',
        body:
          '研究者用一套原本为测量婴儿与养育者关系设计的方法发现，约三分之二的猫把主人当作“安全基地”——主人回来后它们更平静、更愿意探索。其余的猫表现出不安全依恋模式，比例和人类儿童研究中的范围相近。',
      },
    },
    sourceTitle: 'Attachment bonds between domestic cats and humans',
    sourceUrl: 'https://pubmed.ncbi.nlm.nih.gov/31550468/',
  },
  {
    id: 'dog-yawn-contagion',
    tier: 2,
    unlockLevel: 24,
    category: 'dog',
    icon: '🥱',
    copy: {
      en: {
        title: 'Catching Your Yawn',
        teaser: 'Dogs yawn back more often for their own owner than for a stranger.',
        body:
          'Watching a person yawn triggered more yawns back from dogs when that person was their owner rather than an unfamiliar experimenter, with no spike in heart rate during the task. Researchers read the familiarity gap as a possible, rudimentary sign of empathy rather than plain stress.',
      },
      zh: {
        title: '会传染的哈欠',
        teaser: '看到主人打哈欠，狗回以哈欠的概率比看到陌生人时更高。',
        body:
          '看着一个人打哈欠时，如果那个人是主人，狗回以哈欠的次数比陌生实验者在场时更多，而且心率并没有随之升高。研究者认为，这种因熟悉程度而不同的反应，可能是某种初步的共情信号，而不只是单纯的压力反应。',
      },
    },
    sourceTitle:
      'Familiarity bias and physiological responses in contagious yawning by dogs support link to empathy',
    sourceUrl: 'https://pubmed.ncbi.nlm.nih.gov/23951146/',
  },
  {
    id: 'horse-heart-sync',
    tier: 2,
    unlockLevel: 27,
    category: 'other',
    icon: '💓',
    copy: {
      en: {
        title: 'Calmer Around a Familiar Hand',
        teaser: 'A horse’s heart rate variability shifts when a familiar person is grooming it.',
        body:
          'Horses groomed by someone they knew well showed heart-rate patterns linked to lower stress than the same task done by an unfamiliar handler. The shift showed up specifically during contact on one side of the body, suggesting it’s tied to the interaction itself, not just the setting.',
      },
      zh: {
        title: '熟悉的手更让它安心',
        teaser: '熟悉的人给马梳毛时，马的心率变化模式会不一样。',
        body:
          '由熟悉的人梳毛时，马表现出的心率变异模式对应更低的压力水平，同一动作换成陌生饲养员时则不然。这种变化具体出现在身体一侧的接触过程中，说明效应和具体互动有关，不只是环境本身。',
      },
    },
    sourceTitle:
      'Inside the Interaction: Contact With Familiar Humans Modulates Heart Rate Variability in Horses',
    sourceUrl: 'https://pubmed.ncbi.nlm.nih.gov/33330706/',
  },
  {
    id: 'cat-welcome-back',
    tier: 2,
    unlockLevel: 31,
    category: 'cat',
    icon: '🚪',
    copy: {
      en: {
        title: 'A Bigger Welcome Back',
        teaser: 'Cats purr and stretch more at reunion after a longer time alone.',
        body:
          'Comparing a 30-minute absence with a 4-hour one, researchers found cats purred and stretched more when their owner returned from the longer gap, and owners talked to their cats more too. The effect describes the reunion greeting, not how a cat felt during the separation itself.',
      },
      zh: {
        title: '分开越久，迎接越热情',
        teaser: '独自在家的时间越长，重逢时猫的呼噜和伸懒腰动作就越多。',
        body:
          '研究比较了主人离开 30 分钟和 4 小时两种情况，发现分开更久后，猫在重逢时呼噜和伸懒腰的次数更多，主人也更爱和猫说话。这描述的是重逢那一刻的表现，不能说明猫在独处期间的感受如何。',
      },
    },
    sourceTitle: 'Cats and owners interact more with each other after a longer duration of separation',
    sourceUrl: 'https://pubmed.ncbi.nlm.nih.gov/29045424/',
  },
  {
    id: 'dog-cortisol-mirror',
    tier: 2,
    unlockLevel: 35,
    category: 'dog',
    icon: '🔗',
    copy: {
      en: {
        title: 'Stress Levels, Mirrored',
        teaser: 'A dog’s long-term stress hormone levels tend to track its owner’s.',
        body:
          'Measuring cortisol built into hair over months, researchers found owners with higher long-term stress had dogs with higher long-term stress too, across two working breeds. The dog’s own personality shaped how strong the link was, so it isn’t identical in every pair.',
      },
      zh: {
        title: '压力水平会互相映照',
        teaser: '主人长期的压力激素水平，往往和狗的相互对应。',
        body:
          '研究者测量了数月间沉积在毛发里的皮质醇，发现在两个工作犬品种中，长期压力更高的主人，狗的长期压力水平也更高。狗自身的性格会影响这种关联的强弱，并非每一对都完全一致。',
      },
    },
    sourceTitle: 'Long-term stress levels are synchronized in dogs and their owners',
    sourceUrl: 'https://www.nature.com/articles/s41598-019-43851-x',
  },
  {
    id: 'rabbit-gentle-hands',
    tier: 2,
    unlockLevel: 40,
    unlockStreakDays: 7,
    category: 'other',
    icon: '🐇',
    copy: {
      en: {
        title: 'Why Gentle Hands Matter',
        teaser: 'An unfamiliar person’s touch can measurably stress a pet rabbit.',
        body:
          'Rabbits stroked by someone they didn’t know showed a sharp rise in a stress hormone along with tense posture and pinned-back ears. It’s a reminder that for a naturally cautious prey animal, who is doing the petting can matter as much as the petting itself.',
      },
      zh: {
        title: '为什么要轻一点、慢一点',
        teaser: '陌生人抚摸兔子，也能测出明显的压力反应。',
        body:
          '被不熟悉的人抚摸时，兔子体内的压力激素明显升高，还会出现身体紧绷、耳朵后贴等姿态。这提醒我们，对天生警惕的兔子来说，摸它的人是谁，可能和抚摸本身一样重要。',
      },
    },
    sourceTitle:
      'When touch is stressful: acute endocrine and behavioral responses of domestic rabbits to unfamiliar human handling',
    sourceUrl: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC13002407/',
  },
  {
    id: 'cat-knows-your-scent',
    tier: 2,
    unlockLevel: 45,
    unlockStreakDays: 14,
    category: 'cat',
    icon: '👃',
    copy: {
      en: {
        title: 'Knowing You By Smell',
        teaser: 'Cats spend less time sniffing their owner’s scent than a stranger’s.',
        body:
          'Offered swabs carrying a person’s scent, cats lingered longer over an unfamiliar person’s odor than their owner’s, treating the familiar smell as less worth investigating. That gap is read as evidence cats can tell people apart by scent alone, not proof of how they feel about either one.',
      },
      zh: {
        title: '闻一闻就认出你',
        teaser: '比起主人的气味，猫会花更长时间去嗅陌生人的气味。',
        body:
          '研究给猫闻主人和陌生人身上的气味样本，结果猫花更长时间嗅陌生人的气味，对熟悉的气味则不那么想继续研究。这说明猫仅凭气味就能分辨不同的人，但不代表这能反映它们对某个人的感情。',
      },
    },
    sourceTitle: 'Behavioral responses of domestic cats to human odor',
    sourceUrl: 'https://doi.org/10.1371/journal.pone.0324016',
  },
  {
    id: 'dog-guilty-look-myth',
    tier: 2,
    unlockLevel: 51,
    unlockStreakDays: 21,
    category: 'dog',
    icon: '😬',
    copy: {
      en: {
        title: 'That “Guilty” Look, Explained',
        teaser: 'A dog’s guilty look tracks being scolded, not whether it misbehaved.',
        body:
          'In a classic experiment, dogs that had done nothing wrong looked just as “guilty” as ones that had eaten a forbidden treat, whenever their owner scolded them. The look tracked the owner’s reaction, not the dog’s own awareness of wrongdoing.',
      },
      zh: {
        title: '“愧疚脸”其实是这么回事',
        teaser: '狗露出的“愧疚表情”，其实跟着主人的责备走，而不是它做没做错事。',
        body:
          '一项经典实验发现，只要主人开口责备，什么都没做错的狗也会露出和真正偷吃了零食的狗一样“愧疚”的表情。这种表情跟随的是主人的反应，而不是狗自己是否意识到做错了事。',
      },
    },
    sourceTitle: "Disambiguating the 'guilty look': salient prompts to a familiar dog behaviour",
    sourceUrl: 'https://pubmed.ncbi.nlm.nih.gov/19520245/',
  },
  {
    id: 'dog-comforts-crying',
    tier: 2,
    unlockLevel: 58,
    unlockStreakDays: 30,
    category: 'dog',
    icon: '🫂',
    copy: {
      en: {
        title: 'Drawn to Distress',
        teaser: 'Dogs approach a crying person faster than one who is talking calmly.',
        body:
          'Dogs oriented toward and approached a person pretending to cry more readily than the same person humming or chatting, whether it was their owner or a stranger. Researchers call this consistent with empathy, though it may also reflect dogs having simply learned that approaching a distressed person is often rewarded.',
      },
      zh: {
        title: '会被“难过”吸引过去',
        teaser: '遇到有人假装哭泣，狗靠近的速度比对方平静说话时更快。',
        body:
          '无论对方是主人还是陌生人，只要在假装哭泣，狗都比对方哼歌或闲聊时更愿意转向并靠近。研究者认为这与共情表现一致，但也可能只是狗学会了靠近难过的人常常能得到关注和回应。',
      },
    },
    sourceTitle:
      'Empathic-like responding by domestic dogs (Canis familiaris) to distress in humans: an exploratory study',
    sourceUrl: 'https://pubmed.ncbi.nlm.nih.gov/22644113/',
  },
];

export function factCardById(id: FactCardId): FactCardDefinition {
  const card = FACT_CARDS.find((candidate) => candidate.id === id);
  if (!card) throw new Error(`Unknown fact card: ${id}`);
  return card;
}
