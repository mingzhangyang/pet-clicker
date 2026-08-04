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
];

export function factCardById(id: FactCardId): FactCardDefinition {
  const card = FACT_CARDS.find((candidate) => candidate.id === id);
  if (!card) throw new Error(`Unknown fact card: ${id}`);
  return card;
}
