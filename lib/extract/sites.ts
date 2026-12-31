// Rules for sites where the general extractor needs help.
export type SiteRule = {
  host: RegExp;
  content?: string; // use this element as the article instead of guessing
  remove?: string; // clutter inside it
  fetchUrl?: (u: URL) => URL; // a better address for the same article
};

const RULES: SiteRule[] = [
  {
    host: /(^|\.)wikipedia\.org$/,
    content: '.mw-parser-output',
    remove:
      '.mw-editsection,.navbox,.reflist,.references,.metadata,.ambox,.hatnote,.toc,.sistersitebox,.mw-jump-link,.portal-bar,.infobox,.shortdescription,sup.reference,.noprint',
  },
  {
    host: /^github\.com$/,
    content: 'article.markdown-body',
    remove: 'a.anchor,.zeroclipboard-container,clipboard-copy',
  },
  {
    host: /(^|\.)substack\.com$/,
    content: '.available-content .body.markup',
    remove: '.subscription-widget-wrap,.subscription-widget-wrap-editor,.button-wrapper,.image-link-expand,.captioned-button-wrap',
  },
  {
    host: /^arxiv\.org$/,
    fetchUrl: (u) => (/^\/(abs|pdf)\//.test(u.pathname) ? new URL(u.pathname.replace(/^\/(abs|pdf)\//, '/html/').replace(/\.pdf$/, ''), u) : u),
    content: 'article.ltx_document',
    remove: '.ltx_bibliography,.ltx_page_footer,.ltx_role_footnote,.ltx_dates,.ltx_authors',
  },
  { host: /^(www\.)?theguardian\.com$/, remove: '[data-component="rich-link"],gu-island aside' },
];

export function ruleFor(url: URL): SiteRule | undefined {
  return RULES.find((r) => r.host.test(url.hostname));
}

// Clutter found on many sites. Kept narrow, because removing real content is worse than keeping clutter.
export const COMMON_CLUTTER = [
  'a.anchor[aria-hidden="true"]',
  'a.headerlink',
  'a.heading-anchor',
  'a.hash-link',
  '.sr-only',
  '.visually-hidden',
  '.screen-reader-text',
  '.sharedaddy',
  '.jp-relatedposts',
  '.addtoany_share_save_container',
  '[aria-label="Copy code"]',
  '.copy-button',
  '.copy-btn',
].join(',');
