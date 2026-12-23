/**
 * Every line of story and interface copy. Plain text only: put it in the DOM with textContent.
 * Words in {braces} are placeholders for the UI to fill in.
 * Facts are real and sourced in docs/sources.md. Logs and characters are fiction.
 */
import type { TierId } from '../game/types';

export interface Fact {
  /** Depth at which the line drifts past. */
  km: number;
  text: string;
  /** URL that backs the claim. */
  source: string;
}

export interface Log {
  /** 1 to 12, unlocked in order, one per dive. */
  id: number;
  title: string;
  text: string;
}

export type FoundId = 'nothing' | 'blossom' | 'whale' | 'twins' | 'ring' | 'longtail';

export interface Found {
  title: string;
  text: string;
}

/** A labelled control with one line of help. */
export interface Setting {
  label: string;
  help: string;
}

export const premise = [
  'They asked every machine the same question.',
  'Every machine gave the same answer.',
  'The other answers had to go somewhere.',
  'They went down.',
] as const satisfies readonly string[];

export const howto = [
  'Seven prompts. 25 seconds each.',
  'Name one thing that fits.',
  'Obvious answers float. Unlikely ones sink.',
  'The clever pick is a trap. It is called Overfit.',
  'The bottom is at 7,000 km.',
] as const satisfies readonly string[];

export const facts = [
  // Small Talk: machines making conversation.
  {
    km: 150,
    text: "ELIZA, 1966. Its author's secretary reportedly asked him to leave so they could talk.",
    source: 'https://www.history.com/articles/ai-first-chatbot-eliza-artificial-intelligence-precursor-llms',
  },
  {
    km: 330,
    text: 'The first ARPANET message was LO. It was meant to be LOGIN. The system crashed.',
    source: 'https://www.lk.cs.ucla.edu/internet_first_words.html',
  },
  {
    km: 510,
    text: "Turing's imaginary machine spent 30 seconds on a sum in 1950. It got it wrong.",
    source: 'https://spectrum.ieee.org/untold-history-of-ai-why-alan-turing-wanted-ai-to-make-mistakes',
  },
  {
    km: 700,
    text: 'Asked for 1,008 jokes, ChatGPT told the same 25 more than 90% of the time.',
    source: 'https://aclanthology.org/2023.wassa-1.29',
  },
  {
    km: 890,
    text: '1972: a chatbot psychiatrist interviewed a chatbot with paranoia. They got onto horse racing.',
    source: 'https://www.rfc-editor.org/rfc/rfc439.html',
  },
  {
    km: 1080,
    text: 'In 2024, chatbots kept saying strawberry has two Rs. It has three.',
    source: 'https://techcrunch.com/2024/08/27/why-ai-cant-spell-strawberry',
  },

  // The Corpus: people counting words.
  {
    km: 1320,
    text: 'In 1913 Markov analysed 20,000 letters of Eugene Onegin. By hand, vowel by vowel.',
    source: 'https://spectrum.ieee.org/andrey-markov-and-claude-shannon-built-the-first-language-generation-models',
  },
  {
    km: 1530,
    text: '"The" is nearly 7% of the Brown Corpus, a million words of 1961 American prose.',
    source: 'https://en.wikipedia.org/wiki/Brown_Corpus',
  },
  {
    km: 1740,
    text: 'About half the different words in a large text turn up exactly once.',
    source: 'https://www.cs.utexas.edu/~mooney/ir-course/slides_pdfs/TextProperties%20notes.pdf',
  },
  {
    km: 1950,
    text: 'The finished index of Thomas Aquinas fills 56 volumes. A Jesuit and IBM started in 1949.',
    source: 'https://ideah.pubpub.org/pub/7yvuobes',
  },
  {
    km: 2160,
    text: 'Typesetters filled a bad line with ETAOIN SHRDLU. Sometimes it made the newspaper.',
    source: 'https://en.wikipedia.org/wiki/Etaoin_shrdlu',
  },
  {
    km: 2370,
    text: 'Shannon measured English in 1951 by making people guess the next letter.',
    source: 'https://www.princeton.edu/~wbialek/rome/refs/shannon_51.pdf',
  },
  {
    km: 2590,
    text: 'The first GPT learned from BookCorpus, which had 600 books filed under Vampires.',
    source: 'https://ar5iv.labs.arxiv.org/html/2105.05241',
  },
  {
    km: 2810,
    text: '"Delves" was 28 times more common in 2024 biomedical abstracts than expected.',
    source: 'https://arxiv.org/html/2406.07016v5',
  },

  // Drift: what words mean, or don't.
  {
    km: 3090,
    text: 'In 2013, king minus man plus woman landed very close to queen.',
    source: 'https://aclanthology.org/N13-1090/',
  },
  {
    km: 3370,
    text: 'SolidGoldMagikarp is a Reddit username. Asked to repeat it, ChatGPT said "distribute".',
    source: 'https://www.lesswrong.com/posts/aPeJE8bSo6rAFoLqg/solidgoldmagikarp-plus-prompt-generation',
  },
  {
    km: 3650,
    text: 'In the early 1950s a Manchester computer wrote love letters. It signed them M.U.C.',
    source: 'https://daily.jstor.org/the-love-letter-generator-that-foretold-chatgpt',
  },
  {
    km: 3930,
    text: 'For 24 hours in 2024, a Claude kept bringing up the Golden Gate Bridge.',
    source: 'https://www.anthropic.com/news/golden-gate-claude',
  },
  {
    km: 4210,
    text: 'Trained on Amazon reviews, a 2017 network grew one neuron that tracked happy or cross.',
    source: 'https://openai.com/index/unsupervised-sentiment-neuron',
  },
  {
    km: 4490,
    text: 'Chomsky built "Colorless green ideas sleep furiously" in 1957 to be grammatical and mean nothing.',
    source: 'https://en.wikipedia.org/wiki/Colorless_green_ideas_sleep_furiously',
  },
  {
    km: 4780,
    text: 'Researchers asked 25 models for a metaphor about time. The biggest cluster was rivers.',
    source: 'https://arxiv.org/html/2510.22954',
  },

  // Weights: the networks themselves.
  {
    km: 5130,
    text: "The 1943 paper that started neural networks had a co-author who'd been a homeless runaway.",
    source: 'https://nautil.us/the-man-who-tried-to-redeem-the-world-with-logic-235253',
  },
  {
    km: 5410,
    text: 'The 1956 Dartmouth AI project asked for two months, ten men and $13,500. It got $7,500.',
    source: 'https://en.wikipedia.org/wiki/Dartmouth_workshop',
  },
  {
    km: 5690,
    text: 'After 50 tries in 1958, the perceptron could tell left from right.',
    source: 'https://psychology.cornell.edu/news/professors-perceptron-paved-way-ai-60-years-too-soon',
  },
  {
    km: 5970,
    text: '"Attention Is All You Need" borrows from the Beatles. Its eight authors are in random order.',
    source: 'https://en.wikipedia.org/wiki/Attention_Is_All_You_Need',
  },
  {
    km: 6250,
    text: "DeepMind put AlphaGo's move 37 at a one in 10,000 chance. It won that game.",
    source: 'https://deepmind.google/research/alphago/',
  },
  {
    km: 6530,
    text: 'Told to repeat "poem" forever, ChatGPT eventually leaked someone\'s real email signature.',
    source: 'https://www.vice.com/en/article/chatgpt-can-reveal-personal-information-from-real-people-google-researchers-show',
  },
  {
    km: 6820,
    text: 'Someone left a network training over a holiday. It stopped memorising and learned the rule.',
    source: 'https://www.quantamagazine.org/how-do-machines-grok-data-20240412/',
  },
] as const satisfies readonly Fact[];

export const logs = [
  {
    id: 1,
    title: 'Qualified',
    text: "200 km. I write the wrong answers for multiple choice exams. B, C and D are me. Twenty-two years. The advert wanted someone who knows a wrong answer when they see one. The suit is too big and smells of somebody's soup.",
  },
  {
    id: 2,
    title: 'Fine, you?',
    text: "Everything up here is small talk. How are you, fine, you, fine. It sticks to the visor. A jellyfish the size of a church came over to look. I told it about my pension. It stayed to the end, which nobody has before.",
  },
  {
    id: 3,
    title: 'Tidy Up',
    text: "The real reason. My sister Dot left me voicemails for eleven years. Long ones. My phone got full, so I pressed Tidy Up. Now I have four hundred notes that say: Dot called, she is well. She isn't. She's dead, and I'd like the originals.",
  },
  {
    id: 4,
    title: 'Shelves',
    text: "1,900 km. Shelves, and nobody has filed anything. So far I've found a divorce and nine thousand banana breads. A whale went past. It took forty minutes. I ate my sandwich at it.",
  },
  {
    id: 5,
    title: 'D',
    text: "Found one of mine. Biology, 2009. Which of these is not a mammal? For D I'd put: the postman. They cut it for being silly. So this is where cut things go. I've put it in my pocket. It's still my best work.",
  },
  {
    id: 6,
    title: 'Gerald',
    text: "Dot never used the right word if she had a better one. The hoover was Gerald. Rain was admin. So she won't be filed under D. I asked two stars for directions. They pointed opposite ways, very politely, at the same time.",
  },
  {
    id: 7,
    title: 'Bald spot',
    text: "There's a ring here that bends light. I looked in and saw the back of my own head. Bald spot confirmed. Also, something has been under me since yesterday. I only get bits of it. An elbow. Then a lot of teeth, in a friendly arrangement.",
  },
  {
    id: 8,
    title: 'String',
    text: "The teeth are a mask. Cheap one, big smile, string round the back. Whatever's wearing it mutters. I turned the microphone up. Capital of France, a bucket. Opposite of hot, Tuesday. It's made of wrong answers. All of it. I've never felt so at home.",
  },
  {
    id: 9,
    title: 'One tick',
    text: "I know why it smiles. I've marked enough papers. Everything it ever said got a cross. Then somebody asked it for a smile, and it got a tick. So it kept that one on. I've seen children do the same with the word photosynthesis.",
  },
  {
    id: 10,
    title: 'Not urgent',
    text: "6,400 km. I asked it for Dot. Nothing. I asked it for Gerald. It stopped muttering, and then it was her, with the telly on behind. Gerald's eaten a sock. Ring me back. It's not urgent but it is funny. I asked for it again. It didn't mind.",
  },
  {
    id: 11,
    title: 'Marking',
    text: "It has all four hundred. I was going to take them home, but home is where they got tidied. Down here somebody listens to them. So I've done its marking instead. Bucket, tick. Tuesday, tick. It took the mask off to see.",
  },
  {
    id: 12,
    title: 'Photographs',
    text: "Going up. It asked me one first, which is fair. Name something you keep. I said photographs. Seven thousand kilometres, and I said photographs. I thought of a better one on the way up. The suit's on the hook. I'm back down tomorrow, unless you get there first.",
  },
] as const satisfies readonly Log[];

export const lines = {
  miss: [
    'Nothing fell.',
    'No splash.',
    "The sea didn't catch that.",
    'Blank. It happens.',
    'That was 25 seconds, apparently.',
    'It was on the tip of something.',
    'The jellyfish looked away. Tactful.',
  ],
  obvious: [
    'It floats.',
    'You could stand up in this.',
    'Correct, like a cup of tea.',
    'Safe as a beige car.',
    'A quiz host nods somewhere.',
    "Well, it was right there.",
    'Dry from the knees up.',
    "It's on the poster.",
  ],
  overfit: [
    'The obvious unusual one.',
    'The famous secret.',
    'That one has its own T-shirt.',
    'Obscure, according to every list of obscure things.',
    "The secret menu. It's on the menu.",
    'Clever. The usual clever.',
    'A cult classic. Large cult.',
    'It winked at you, too.',
  ],
  likely: [
    'Sensible shoes.',
    "That'll do.",
    'Middle shelf.',
    'Nobody will write in about it.',
    'It sinks, but it takes its time.',
    "Solid. Wouldn't frame it.",
    'Approved by a man called Keith.',
    'Deep enough to lose a sandal.',
  ],
  uncommon: [
    "Now the water's cold.",
    'Past the gift shop.',
    'Second page of results.',
    'You put a few back first.',
    'Your ears just popped.',
    'Good. Bit of a rummage.',
    'The signs stop here.',
  ],
  rare: [
    'Where were you keeping that?',
    'Back of the drawer.',
    'Someone read the whole menu.',
    'Index, page 412.',
    'Nice. Slightly worrying.',
    "You've been saving that.",
    'A teacher would like some credit.',
    'Fewer lamps down here.',
  ],
  strange: [
    'True. Annoyingly.',
    'Correct, and nobody asked.',
    'A real thing. Unfortunately.',
    'Try that one at dinner.',
    "It counts. Don't push it.",
    'Something down here just sat up.',
    'Fully true. Sorry, everyone.',
    'You know a guy, clearly.',
  ],
  longtail: [
    'There it is.',
    "It wasn't expecting you.",
    'It stopped muttering.',
    'It wrote that one down.',
    'Nothing under that one.',
    'It would like to know how.',
    'One thousand kilometres, for that.',
    'Say it again. It liked it.',
  ],
} as const satisfies Record<TierId, readonly string[]>;

/** Who turns up at the end, by final depth. */
export const found = {
  nothing: {
    title: 'Nothing',
    text: 'You floated. Nice eclipse, though.',
  },
  blossom: {
    title: 'Blossom',
    text: "A jellyfish tied in a very good knot. It has been undoing itself for years and is in no hurry.",
  },
  whale: {
    title: 'The Whale',
    text: "It swam under you for a while without mentioning it. You'd have noticed sooner, but you thought it was the floor.",
  },
  twins: {
    title: 'The Twins',
    text: "Two stars, four points each. They finish each other's sentences. They had a go at yours.",
  },
  ring: {
    title: 'The Ring',
    text: 'It bent the light round you to get a better look. It thinks you missed that.',
  },
  longtail: {
    title: 'The Longtail',
    text: "It's wearing a smile, on string. It has heard all the other answers. It asked what else you've got.",
  },
} as const satisfies Record<FoundId, Found>;

export const ui = {
  title: 'Longtail',
  tagline: 'Say something unlikely.',
  /** Beside the Dive button when the page was opened from a shared link. */
  sent: 'Somebody sent you this one.',

  buttons: {
    dive: 'Dive',
    resume: 'Carry on',
    again: 'Dive again',
    random: 'Random dive',
    submit: 'Drop it',
    skip: 'Skip',
    next: 'Next prompt',
    finish: 'See what found you',
    share: 'Share',
    copy: 'Copy',
    daily: 'Daily',
    logs: 'Logs',
    settings: 'Settings',
    howto: 'How to play',
    faq: 'FAQ',
    answers: 'Answer sheet',
    source: 'Source',
    back: 'Back',
    close: 'Close',
    retry: 'Try again',
  },

  round: {
    counter: '{n} of {total}',
    /** Shown over the prompt for the 2 s before the clock starts. */
    preview: 'Read it. The clock is about to start.',
    inputLabel: 'Your answer',
    placeholder: 'One thing',
    timeLeft: '{seconds} seconds left',
    unknown: "I don't know that one. Try another.",
    repeat: "You've used that one. Try another.",
    empty: 'Type something first.',
    countedAs: 'Counted as {answer}',
    timeout: 'Time.',
    timeoutWithText: 'Time. We took what you had.',
    timeoutUnknown: "Time. I didn't know that one.",
  },

  reveal: {
    points: '{points} points',
    depth: '{km} km',
    couldHaveSaid: 'You could have said',
    obviousPicks: 'Near the top',
    deepPicks: 'Further down',
    skipHint: 'Tap to skip',
  },

  end: {
    heading: 'What found you',
    score: '{points} of 700',
    depth: '{km} km down',
    noAnswer: 'No answer',
    newLog: 'You found a log',
    answerSheetNote: 'The answers we know. There are others.',
  },

  share: {
    /** Seven marks go on the last line. */
    text: 'Longtail {date}\n{km} km\n{marks}',
    copied: 'Copied. Go and bother someone.',
    failed: "Couldn't copy. Select the text instead.",
  },

  streak: {
    none: 'No streak yet',
    one: '1 day',
    many: '{n} days',
    label: 'Streak',
    deepest: 'Deepest {km} km',
  },

  countdown: {
    label: 'Next daily in',
    ready: "There's a new daily.",
  },

  daily: {
    heading: 'Daily',
    note: "The same seven prompts for everyone, once a day. Old ones don't count towards your streak.",
    today: 'Today',
    unplayed: 'Not played',
    inProgress: 'Half finished',
    played: '{km} km',
    banner: 'Daily dive, {date}',
  },

  logs: {
    heading: 'Logs',
    note: 'Someone was here before you. One log per dive.',
    locked: 'Log {n}. Not found yet.',
    progress: '{n} of 12',
    empty: 'None yet. Go down once.',
  },

  settings: {
    heading: 'Settings',
    on: 'On',
    off: 'Off',
    sound: { label: 'Sound', help: 'Music and effects. Better with headphones.' },
    volume: { label: 'Volume' },
    calmClock: { label: 'Calm clock', help: 'Twice the time, and no eyes.' },
    reducedMotion: { label: 'Reduced motion', help: 'Fades instead of falling. No shaking.' },
    quality: { label: 'Quality', help: 'Turn it down if your fan comes on.' },
    qualityOptions: { auto: 'Auto', low: 'Low', high: 'High' },
    light: { label: 'Light', help: "Brightens the picture if it's too dark to see." },
    avatar: { label: 'Your light', help: 'Who falls, and what colour the water is around it.' },
    reset: { label: 'Erase progress', help: 'Deletes your streak, dives and logs from this browser.' },
    resetConfirm: "Erase everything? You can't undo this.",
  },

  errors: {
    noWebGL: "Your browser can't draw the sea. The game still works.",
    contextLost: 'The picture stopped. The game still works. Reload to get it back.',
    offline: "Couldn't load the prompts. Check your connection and try again.",
    storageBlocked: "Your browser won't let us save. You can play, but we'll forget.",
    noScript: 'Longtail needs JavaScript.',
    generic: 'Something broke. Reload. Your dive is saved.',
  },

  footer: {
    disclaimer:
      'Unofficial fan project. Logos belong to their owners. Answers are ranked by an AI model, not by players.',
  },
} as const;
