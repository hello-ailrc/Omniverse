// Formatting over part of a block's text. "math" holds TeX source in the text itself.
export type Span = {
  s: number;
  e: number;
  t: 'b' | 'i' | 's' | 'code' | 'sup' | 'sub' | 'a' | 'math';
  href?: string;
};

// An article is a flat list of blocks. Every block has plain text, and marks, RSVP and
// listening all work on that text, so formatting never disturbs them.
//   img:   text is the caption        code: text is the code, line breaks kept
//   table: rows are split by \n and cells by \t
//   math:  text is TeX                embed: text is the label of the link in href
export type Block = {
  type: 'h' | 'p' | 'li' | 'quote' | 'code' | 'img' | 'table' | 'math' | 'embed' | 'hr';
  text: string;
  spans?: Span[];
  ids?: string[]; // anchors that links inside the article can jump to
  level?: number; // heading level
  depth?: number; // list nesting, 0 is outermost
  n?: number; // number of an ordered list item
  cont?: boolean; // a further paragraph of the list item above
  lang?: string; // code language
  src?: string;
  alt?: string;
  head?: boolean; // the table's first row is a header
  href?: string;
};

// Something about a save that may be missing or wrong, shown to the reader.
export type Issue = { code: string; message: string };

// A copy of one of the article's images in private storage.
export type Asset = { path: string; w: number; h: number; bytes: number };

export type DocMeta = {
  id: string;
  title: string;
  url?: string;
  site?: string;
  byline?: string;
  savedAt: number;
  words: number;
  pos: number; // index of the word the reader has reached
  updatedAt?: number; // when this device last changed it, for sync
  excerpt?: string;
  image?: string;
  lang?: string;
  published?: string;
  issues?: Issue[];
  bytes?: number; // storage used by the page copy and images
  contentAt?: number; // when the text was last extracted
  archivedAt?: number; // when it was put away; 0 or missing means still to read
};

export type Doc = DocMeta & { blocks: Block[]; assets?: Record<string, Asset> };

export type MarkColor = 'neutral' | 'green' | 'red' | 'teal' | 'purple';
export type MarkStyle = 'underline' | 'highlight';

export type Mark = {
  id: string;
  docId: string;
  block: number; // -1 when the marked text is no longer in the article
  start: number;
  end: number;
  color: MarkColor;
  style: MarkStyle;
  flag: boolean;
  note?: string;
  text: string;
  before?: string; // text just before and after, to find the place again if the article is re-read
  after?: string;
  createdAt: number;
  updatedAt?: number; // when it was last changed, for sync
};

export type TextRange = { block: number; start: number; end: number };

export const COLORS: MarkColor[] = ['neutral', 'green', 'red', 'teal', 'purple'];

export const COLOR_LABEL: Record<MarkColor, string> = {
  neutral: 'Neutral: a point worth keeping',
  green: 'Green: solution, do this',
  red: 'Red: stop, avoid',
  teal: 'Teal: research further',
  purple: 'Purple: quote word for word',
};

// The tag every mark carries, from its colour and weight.
export function tagOf(color: MarkColor, style: MarkStyle): string {
  const hl = style === 'highlight';
  switch (color) {
    case 'neutral':
      return hl ? 'Key' : 'Solid';
    case 'green':
      return hl ? 'Must do' : 'Good to do';
    case 'red':
      return hl ? 'Stop' : 'Caution';
    case 'teal':
      return hl ? 'Research' : 'Look into';
    case 'purple':
      return 'Quote';
  }
}

export const TAG_ORDER = ['Key', 'Solid', 'Must do', 'Good to do', 'Stop', 'Caution', 'Research', 'Look into', 'Quote'];

// CSS variable holding the solid colour of a mark.
export function swatchVar(color: MarkColor, style: MarkStyle): string {
  if (color === 'neutral') return style === 'highlight' ? 'var(--sw-neutral-h)' : 'var(--sw-neutral-u)';
  return `var(--sw-${color})`;
}

export type ThemeName = 'charcoal' | 'gold' | 'light' | 'sepia' | 'custom';

// Which interface to show. Both work on the same library.
export type UiVersion = 'v1' | 'v2';

export type Settings = {
  ui: UiVersion;
  theme: ThemeName;
  customBg: string;
  customFg: string;
  accent: string;
  fontSize: number;
  wpm: number;
  chunk: 1 | 2 | 3;
  showContext: boolean;
  rate: number;
  voiceURI: string;
  penMode: boolean;
  armedColor: MarkColor;
  armedStyle: MarkStyle;
  notebook: boolean;
  rsvpVoice: boolean;
};

export const DEFAULT_SETTINGS: Settings = {
  ui: 'v2',
  theme: 'charcoal',
  customBg: '#1c1b19',
  customFg: '#ddbf73',
  accent: '#E8853A',
  fontSize: 19,
  wpm: 350,
  chunk: 1,
  showContext: true,
  rate: 1.2,
  voiceURI: '',
  penMode: false,
  armedColor: 'neutral',
  armedStyle: 'highlight',
  notebook: true,
  rsvpVoice: false,
};
